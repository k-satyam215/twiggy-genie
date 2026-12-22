const schema =
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,state TEXT); CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,id TEXT,expires BIGINT)";
function storage(pool) {
  const db = pool
    ? null
    : new (require("node:sqlite").DatabaseSync)(process.env.DB || "twiggy.db");
  let ready;
  function init() {
    if (db) return db.exec(schema);
    if (!ready)
      ready = pool.query(schema).catch((e) => {
        ready = null;
        throw e;
      });
    return ready;
  }
  if (db) init();
  function sql(statement) {
    if (db) return db.prepare(statement);
    let i = 0;
    const text = statement.replace(/\?/g, () => "$" + ++i);
    const run = (...args) => pool.query(text, args);
    return { run, get: async (...args) => (await run(...args)).rows[0] };
  }
  async function update(id, fn) {
    if (db) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const u = JSON.parse(
          sql("SELECT state FROM users WHERE id=?").get(id).state,
        );
        const value = fn(u);
        sql("UPDATE users SET state=? WHERE id=?").run(JSON.stringify(u), id);
        db.exec("COMMIT");
        return value;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const row = await c.query(
        "SELECT state FROM users WHERE id=$1 FOR UPDATE",
        [id],
      );
      const u = JSON.parse(row.rows[0].state);
      const value = fn(u);
      await c.query("UPDATE users SET state=$1 WHERE id=$2", [
        JSON.stringify(u),
        id,
      ]);
      await c.query("COMMIT");
      return value;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  return { sql, update, ready: () => (pool ? init() : undefined) };
}
module.exports = storage;
