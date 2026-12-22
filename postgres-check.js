// CI only. Exercise the row lock using two independent transactions.
const { Pool } = require("pg"),
  assert = require("node:assert/strict");
async function verify() {
  const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const id = require("node:crypto").randomUUID();
  const db = require("./storage")(pool);
  try {
    await db.ready();
    await db
      .sql("INSERT INTO users VALUES(?,?,?,?)")
      .run(id, null, null, '{"count":0}');
    await Promise.all(
      Array.from({ length: 10 }, () => db.update(id, (u) => u.count++)),
    );
    await assert.rejects(
      db.update(id, (u) => {
        u.count++;
        throw Error("rollback");
      }),
      /rollback/,
    );
    const row = await db.sql("SELECT state FROM users WHERE id=?").get(id);
    assert.equal(JSON.parse(row.state).count, 10);
    console.log("PostgreSQL row locking and rollback passed");
  } finally {
    try {
      await db.sql("DELETE FROM users WHERE id=?").run(id);
    } finally {
      await pool.end();
    }
  }
}
if (!process.env.TEST_DATABASE_URL)
  throw Error("Use an isolated test database");
verify().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
