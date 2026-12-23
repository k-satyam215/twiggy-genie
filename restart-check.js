// Run against an isolated PostgreSQL database or a disposable local SQLite file.
const { fork } = require("node:child_process");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs"),
  path = require("node:path");
const { randomUUID } = require("node:crypto");
if (process.argv.includes("--child")) {
  const server = require("./server").listen(0, "127.0.0.1", () =>
    process.send(server.address().port),
  );
  process.on("disconnect", () => process.exit(0));
} else
  verify().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });

async function verify() {
  const pg = process.env.TEST_DATABASE_URL || "";
  const dir = fs.mkdtempSync(
    path.join(require("node:os").tmpdir(), "twiggy-check-"),
  );
  const db = path.join(dir, "test.db");
  const user = {
    email: randomUUID() + "@example.invalid",
    password: randomUUID(),
    city: "Bengaluru",
    diet: "veg",
    budget: 900,
    allergens: ["peanut"],
  };
  let service,
    base,
    token = "";
  async function stop() {
    if (!service || service.exitCode !== null) return;
    const done = once(service, "exit");
    service.disconnect();
    await done;
  }
  async function restart() {
    await stop();
    service = fork(__filename, ["--child"], {
      env: { ...process.env, DB: db, DATABASE_URL: pg, GROQ_API_KEY: "" },
    });
    const [port] = await once(service, "message", {
      signal: AbortSignal.timeout(15000),
    });
    base = "http://127.0.0.1:" + port;
    assert.equal((await api("/health")).storage, pg ? "postgresql" : "sqlite");
  }
  async function api(route, body, expected = 200) {
    const response = await fetch(base + route, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    assert.equal(response.status, expected, route);
    return response.json();
  }
  try {
    await restart();
    token = (await api("/api/signup", user)).token;
    await api("/api/tools/add_to_cart", { dish_id: "D0001" });
    const { confirmation_id } = await api("/api/tools/preview_order", {});
    await restart();
    const saved = await api("/api/state");
    assert.equal(saved.registered, true);
    assert.equal(saved.cart.total, 343);
    assert.deepEqual(saved.profile.allergens, user.allergens);
    const { order } = await api("/api/tools/place_order", { confirmation_id });
    await api("/api/logout", {});
    await restart();
    await api("/api/state", null, 401);
    token = (await api("/api/login", user)).token;
    await api("/api/tools/place_order", { confirmation_id }, 400);
    const final = await api("/api/state");
    assert.equal(final.registered, true);
    assert.equal(final.orders.length, 1);
    assert.equal(final.orders[0].order_id, order.order_id);
    assert.equal(final.cart.total, 0);
    console.log(
      "Two restarts passed:",
      pg ? "PostgreSQL" : "SQLite",
      "profile, cart, session, logout, login, confirmation replay and order history",
    );
  } finally {
    await stop();
    if (pg) {
      const pool = new (require("pg").Pool)({ connectionString: pg });
      try {
        await pool.query(
          "DELETE FROM sessions WHERE id IN (SELECT id FROM users WHERE email=$1)",
          [user.email],
        );
        await pool.query("DELETE FROM users WHERE email=$1", [user.email]);
      } finally {
        await pool.end();
      }
    }
    fs.rmSync(db, { force: true });
    fs.rmdirSync(dir);
  }
}
