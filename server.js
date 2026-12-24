const express = require("express"),
  crypto = require("crypto");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js"),
  {
    StreamableHTTPServerTransport,
  } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { run, tools, profile, status, check } = require("./commerce"),
  chat = require("./genie");
const app = express(),
  ai = require("./groq");
const pool =
  process.env.DB !== ":memory:" && process.env.DATABASE_URL
    ? new (require("pg").Pool)({
        connectionString: process.env.DATABASE_URL,
        max: 6,
        connectionTimeoutMillis: 6000,
      })
    : null;
const store = require("./storage")(pool),
  sql = store.sql;
const hash = (t) => crypto.createHash("sha256").update(t).digest("hex");
app.use(express.json({ limit: "32kb" }));
app.get("/", (_, res) => res.sendFile(__dirname + "/index.html"));
for (const file of [
  "photos.js",
  "discovery.js",
  ...Array.from({ length: 12 }, (_, i) => "dishes" + i + ".jpg"),
])
  app.get("/" + file, (_, r) => r.sendFile(__dirname + "/" + file));
app.get("/concepts.js", (_, r) => r.sendFile(__dirname + "/concepts.js"));
app.get("/quality", (_, r) => r.sendFile(__dirname + "/quality.html"));
app.use(async (q, r, next) => {
  await store.ready();
  next();
});
pool?.on("error", () => console.error("Idle PostgreSQL connection failed"));
app.get("/health", async (_, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await sql("SELECT 1 AS available").get();
    res.json({ ok: true, storage: pool ? "postgresql" : "sqlite" });
  } catch {
    res.status(503).json({ ok: false });
  }
});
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
    let row = await sql("SELECT id,password FROM users WHERE email=?").get(
      email,
    );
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
    await sql("INSERT INTO users VALUES(?,?,?,?)").run(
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
  await sql("INSERT INTO sessions VALUES(?,?,?)").run(
    hash(token),
    id,
    Date.now() + 86400000 * 7,
  );
  res.json({ token });
});
app.use(async (req, res, next) => {
  let t = hash(req.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1] || "");
  let row = await sql("SELECT id FROM sessions WHERE hash=? AND expires>?").get(
    t,
    Date.now(),
  );
  if (!row) return res.status(401).json({ error: "Sign in again" });
  req.loadUser = async () => {
    const user = await sql(
      "SELECT state, email IS NOT NULL AS registered FROM users WHERE id=?",
    ).get(row.id);
    req.registered = Boolean(user.registered);
    return JSON.parse(user.state);
  };
  req.owner = row.id;
  req.update = (fn) => store.update(row.id, fn);
  req.logout = () => sql("DELETE FROM sessions WHERE hash=?").run(t);
  next();
});
require("./group")(app, store, hash);
app.post("/api/logout", async (q, r) => {
  await q.logout();
  r.json({});
});
app.post("/api/profile", async (q, r) =>
  r.json(
    await q.update((u) => {
      u.items = [];
      delete u.group;
      delete u.editQuestion;
      delete u.ready;
      delete u.pending;
      delete u.filters;
      delete u.options;
      delete u.discovery;
      delete u.limit;
      return (u.profile = profile.parse(q.body));
    }),
  ),
);
app.get("/api/state", async (q, r) => {
  let u = await q.loadUser();
  r.json({
    registered: q.registered,
    profile: u.profile,
    group:
      u.group?.expires > Date.now() &&
      u.group.shop === u.items[0]?.restaurant_id
        ? {
            requests: u.group.requests,
            expires: u.group.expires,
            collaborative: !!u.group.collaborative,
            added: u.group.contributions?.length ?? 0,
          }
        : null,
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
app.get("/api/events", async (q, r) => {
  r.set("Content-Type", "text/event-stream");
  let prev = "";
  async function send() {
    try {
      let v = JSON.stringify(
        (await q.loadUser()).orders.slice(0, 3).map(status),
      );
      if (prev !== v) r.write("data: " + v + "\n\n");
      prev = v;
    } catch {
      r.end();
    }
  }
  send();
  let h = setInterval(send, 1000);
  r.on("close", () => clearInterval(h));
});
app.post("/api/tools/:name", async (q, r) =>
  r.json(await q.update((u) => run(u, q.params.name, q.body))),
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
    const raw = q.body.text.trim();
    const message = require("./edits").normalize(raw);
    const blocked = require("./guardrails").screen(raw);
    if (blocked) {
      await q.update((u) => {
        delete u.ready;
        delete u.pending;
        delete u.options;
        delete u.editQuestion;
      });
      emit({ mode: "Protected", part: blocked });
      return r.end();
    }
    const direct =
      require("./edits").plan(message) ||
      (q.body.ai === true &&
        require("./edits").followup(await q.loadUser(), message)) ||
      /^(yes|no|haan|ha|nahi|confirm|yes please|preview|checkout|view cart|clear( cart)?|quantity d\d{4} [+-]|add d\d+|pick .+|make it .+|swap .+|my usual|repeat|(?:track|cancel|status)(?: my)?(?: order)?)\W*$/i.test(
        message,
      );
    if (
      q.body.ai === true &&
      !direct &&
      !/^something (nice|good|tasty)[.!?]*$/i.test(message)
    ) {
      await q.update((u) => {
        delete u.ready;
        delete u.pending;
        delete u.options;
        delete u.editQuestion;
      });
      if (!process.env.GROQ_API_KEY)
        answer =
          "Groq is not configured. Turn off AI search for local ordering.";
      else if (!ai.allowed(hash(q.get("Authorization"))))
        answer = "AI search is busy. Try again in a minute.";
      else {
        const before = await q.loadUser();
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
          answer = await q.update((u) => {
            if (JSON.stringify(before) !== JSON.stringify(u))
              return "Your basket changed. Please search again.";
            return ai.recommend(u, plan, emit);
          });
        } catch {
          emit({ mode: "Local fallback", fallback: true });
          answer = await q.update((u) => {
            if (JSON.stringify(before) !== JSON.stringify(u))
              return "Your basket changed. Please search again.";
            const local = chat(structuredClone(u), message, () => {}, true);
            if (typeof local !== "object" || !local)
              return "Groq is unavailable. Please specify a dish or cuisine for local search.";
            return ai.recommend(u, ai.ground(message, local), emit, "local");
          });
        }
      }
    } else answer = await q.update((u) => chat(u, message, emit));
  } catch (e) {
    await q.update((u) => {
      delete u.ready;
      delete u.pending;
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
      async (args) => {
        let result = await q.update((u) => run(u, name, args));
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
    error: e.code ? "Database error" : e.message,
  }),
);
if (require.main === module) app.listen(process.env.PORT || 3000);
module.exports = app;
