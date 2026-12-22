const express = require("express"),
  { DatabaseSync } = require("node:sqlite"),
  crypto = require("crypto");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js"),
  {
    StreamableHTTPServerTransport,
  } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { run, tools, profile, status, check } = require("./commerce"),
  chat = require("./genie");
const app = express(),
  db = new DatabaseSync(process.env.DB || "twiggy.db");
const ai = require("./groq");
db.exec(
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,state TEXT); CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,id TEXT,expires INTEGER)",
);
const sql = (s) => db.prepare(s),
  hash = (t) => crypto.createHash("sha256").update(t).digest("hex");
app.use(express.json({ limit: "32kb" }));
app.get("/", (_, res) => res.sendFile(__dirname + "/index.html"));
app.get("/health", (_, res) => res.json({ ok: true }));
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.post(["/api/eval/token", "/api/signup", "/api/login"], async (req, res) => {
  let { email, password } = req.body,
    id = crypto.randomUUID(),
    digest = null;
  if (req.path != "/api/eval/token") {
    check(
      typeof email === "string" &&
        /^.+@.+\..+$/.test(email) &&
        typeof password === "string" &&
        password.length >= 8,
      "Provide email and 8+ character password",
    );
    email = email.trim().toLowerCase();
    let row = sql("SELECT id,password FROM users WHERE email=?").get(email);
    if (req.path === "/api/login") {
      check(row, "Invalid credentials");
      id = row.id;
    } else check(!row, "Email already registered");
    digest = await new Promise((resolve, reject) =>
      crypto.scrypt(password, id, 64, (e, k) =>
        e ? reject(e) : resolve(k.toString("hex")),
      ),
    );
    if (req.path === "/api/login")
      check(
        crypto.timingSafeEqual(Buffer.from(row.password), Buffer.from(digest)),
        "Invalid credentials",
      );
  } else email = null;
  if (req.path != "/api/login")
    sql("INSERT INTO users VALUES(?,?,?,?)").run(
      id,
      email,
      digest,
      JSON.stringify({
        profile: profile.parse(req.body),
        items: [],
        orders: [],
      }),
    );
  let token = crypto.randomBytes(32).toString("hex");
  sql("INSERT INTO sessions VALUES(?,?,?)").run(
    hash(token),
    id,
    Date.now() + 86400000 * 7,
  );
  res.json({ token });
});
app.use((req, res, next) => {
  let t = hash(req.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1] || "");
  let row = sql("SELECT id FROM sessions WHERE hash=? AND expires>?").get(
    t,
    Date.now(),
  );
  if (!row) return res.status(401).json({ error: "Sign in again" });
  req.loadUser = () =>
    JSON.parse(sql("SELECT state FROM users WHERE id=?").get(row.id).state);
  req.update = (fn) => {
    let u = req.loadUser(),
      result = fn(u);
    sql("UPDATE users SET state=? WHERE id=?").run(JSON.stringify(u), row.id);
    return result;
  };
  req.logout = () => sql("DELETE FROM sessions WHERE hash=?").run(t);
  next();
});
app.post("/api/logout", (q, r) => {
  q.logout();
  r.json({});
});
app.post("/api/profile", (q, r) =>
  r.json(
    q.update((u) => {
      u.items = [];
      delete u.pending;
      delete u.filters;
      delete u.options;
      delete u.discovery;
      delete u.limit;
      return (u.profile = profile.parse(q.body));
    }),
  ),
);
app.get("/api/state", (q, r) => {
  let u = q.loadUser();
  r.json({
    profile: u.profile,
    approval:
      u.pending &&
      u.pending.expires_at > Date.now() &&
      u.ready === u.pending.confirmation_id
        ? u.pending.asked
          ? "again"
          : "ready"
        : null,
    cart: run(u, "view_cart"),
    orders: u.orders.slice(0, 5).map(status),
  });
});
app.get("/api/events", (q, r) => {
  r.set("Content-Type", "text/event-stream");
  let prev = "";
  function send() {
    let v = JSON.stringify(q.loadUser().orders.slice(0, 3).map(status));
    if (prev !== v) r.write("data: " + v + "\n\n");
    prev = v;
  }
  send();
  let h = setInterval(send, 1000);
  r.on("close", () => clearInterval(h));
});
app.post("/api/tools/:name", (q, r) =>
  r.json(q.update((u) => run(u, q.params.name, q.body))),
);
app.post("/api/chat", async (q, r) => {
  check(
    typeof q.body.text === "string" && q.body.text.length <= 600,
    "Short message required",
  );
  r.set("Content-Type", "application/x-ndjson");
  let emit = (v) => r.write(JSON.stringify(v) + "\n"),
    answer;
  try {
    const message = q.body.text.trim();
    const blocked = require("./guardrails").screen(message);
    if (blocked) {
      q.update((u) => {
        delete u.ready;
        delete u.pending;
        delete u.options;
      });
      emit({ mode: "Protected", part: blocked });
      return r.end();
    }
    const direct =
      /^(yes|no|haan|ha|nahi|confirm|yes please|preview|checkout|view cart|clear( cart)?|quantity d\d{4} [+-]|add d\d+|pick .+|make it .+|swap .+|my usual|repeat|(?:track|cancel|status)(?: my)?(?: order)?)\W*$/i.test(
        message,
      );
    if (
      q.body.ai === true &&
      !direct &&
      !/^something (nice|good|tasty)[.!?]*$/i.test(message)
    ) {
      q.update((u) => {
        delete u.ready;
        delete u.options;
      });
      if (!process.env.GROQ_API_KEY)
        answer =
          "Groq is not configured. Turn off AI search for local ordering.";
      else if (!ai.allowed(hash(q.get("Authorization"))))
        answer = "AI search is busy. Try again in a minute.";
      else {
        const before = q.loadUser();
        emit({ progress: "Finding matches with Groq…" });
        try {
          const plan = await ai.plan(message, before.discovery, (usage) => {
            if (process.env.DB === ":memory:" && usage)
              emit({
                usage: {
                  input: usage.prompt_tokens,
                  output: usage.completion_tokens,
                },
              });
          });
          answer = q.update((u) => {
            if (JSON.stringify(before) !== JSON.stringify(u))
              return "Your basket changed. Please search again.";
            return ai.recommend(u, plan, emit);
          });
        } catch {
          emit({ mode: "Local fallback", fallback: true });
          answer = q.update((u) => {
            if (JSON.stringify(before) !== JSON.stringify(u))
              return "Your basket changed. Please search again.";
            const local = chat(structuredClone(u), message, () => {}, true);
            if (typeof local !== "object" || !local)
              return "Groq is unavailable. Please specify a dish or cuisine for local search.";
            return ai.recommend(u, ai.ground(message, local), emit, "local");
          });
        }
      }
    } else answer = q.update((u) => chat(u, message, emit));
  } catch (e) {
    q.update((u) => {
      delete u.ready;
    });
    answer = e.message;
  }
  for (let part of answer.match(/.{1,12}/gs)) {
    emit({ part });
    if (process.env.DB !== ":memory:")
      await new Promise((done) => setTimeout(done, 25));
  }
  r.end();
});
app.post("/mcp", async (q, r) => {
  let server = new McpServer({ name: "twiggy", version: "1.0.0" });
  for (let [name, t] of Object.entries(tools))
    server.registerTool(
      name,
      {
        description: t.description,
        inputSchema: t.input,
        outputSchema: t.output,
      },
      (args) => {
        let result = q.update((u) => run(u, name, args));
        return {
          structuredContent: result,
          content: [{ type: "text", text: JSON.stringify(result) }],
        };
      },
    );
  let transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  r.on("close", () => server.close());
  await server.connect(transport);
  await transport.handleRequest(q, r, q.body);
});
app.all("/mcp", (_, r) => r.sendStatus(405));
app.use((e, q, r, next) =>
  r.status(400).json({
    error: e.code?.startsWith("ERR_SQLITE") ? "Database error" : e.message,
  }),
);
if (require.main === module) app.listen(process.env.PORT || 3000);
module.exports = app;
