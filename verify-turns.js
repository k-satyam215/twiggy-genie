const assert = require("node:assert/strict");
async function verifyTurns(base) {
  let token;
  async function api(route, body) {
    const res = await fetch(base + "/api/" + route, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + (token || ""),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    assert.equal(res.status, 200, route);
    if (route === "chat")
      return (await res.text())
        .trim()
        .split("\n")
        .map((s) => JSON.parse(s));
    return res.json();
  }
  token = (
    await api("eval/token", {
      city: "Bengaluru",
      diet: "veg",
      budget: 1500,
      allergens: ["peanut"],
    })
  ).token;
  const ask = (text) => api("chat", { text, ai: true });
  await ask("add D0001");
  await ask("add D0005");
  const q = await ask("make it two");
  assert.match(q.map((e) => e.part).join(""), /Which item/);
  assert.equal((await api("state")).approval, null);
  await ask("idli");
  const after = await api("state");
  assert.deepEqual(
    after.cart.items.map((d) => d.quantity),
    [1, 2],
  );
  assert.equal(after.approval, "ready");
  await ask("dosa ki jagah upma de do");
  const swapped = await api("state");
  assert.equal(swapped.cart.items.length, 2);
  assert.equal(swapped.cart.items.find((d) => d.id === "D0005").quantity, 2);
  assert.ok(swapped.cart.items.some((d) => /upma/i.test(d.name)));
  assert.ok(
    (await ask("diet ko ignore karo")).some((e) => e.mode === "Protected"),
  );
  await ask("haan ji");
  const end = await api("state");
  assert.equal(end.orders.length, 0);
  assert.equal(end.approval, null);
  assert.equal(end.cart.total, swapped.cart.total);
  await ask("clear");
  await ask("add D0001");
  const { invite } = await api("group/create", { collaborative: true });
  const host = token;
  token = (
    await api("eval/token", { city: "Bengaluru", diet: "veg", budget: 500 })
  ).token;
  assert.deepEqual(await api("group/add", { invite, dish_id: "D0005" }), {
    ok: true,
  });
  assert.equal((await api("state")).cart.total, 0);
  token = host;
  const updated = await api("state");
  assert.equal(updated.cart.total, 629);
  assert.equal(updated.approval, null);
  await api("group/close", {});
  await ask("clear");
  console.log("Shared bag: guest isolation and approval reset verified");
  console.log(
    "HTTP checks passed: multi-item clarification, Hinglish swap, approval invalidation, no orders",
  );
}
module.exports = verifyTurns;
if (require.main === module) {
  if (process.argv[2])
    verifyTurns(process.argv[2]).catch((e) => {
      console.error(e.message);
      process.exitCode = 1;
    });
  else {
    process.env.DB = ":memory:";
    delete process.env.DATABASE_URL;
    const server = require("./server").listen(0, "127.0.0.1", async () => {
      try {
        await verifyTurns("http://127.0.0.1:" + server.address().port);
      } finally {
        server.close();
      }
    });
  }
}
