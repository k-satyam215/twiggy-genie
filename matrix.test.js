process.env.DB = ":memory:";
const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { run } = require("./commerce"),
  { critique, similarity } = require("./retrieval");
const shops = require("./data/restaurants"),
  catalogue = require("./data/dishes");
for (const city of new Set(shops.map((s) => s.city)))
  for (const diet of ["veg", "jain", "eggetarian", "nonveg"])
    for (const allergen of [
      "peanut",
      "tree_nut",
      "soy",
      "gluten",
      "dairy",
      "egg",
      "shellfish",
    ]) {
      test([city, diet, allergen].join(" / "), () => {
        const u = {
          profile: { city, diet, allergens: [allergen], budget: 500 },
          items: [],
          orders: [],
        };
        const list = run(u, "search_restaurants", {
          max_price: 400,
          max_eta: 60,
          min_rating: 3.5,
        }).restaurants;
        const matches = list.flatMap((r) => r.dishes);
        assert.ok(matches.length);
        for (const r of list) {
          assert.ok(r.is_open && r.city === city && r.rating >= 3.5);
          for (const d of r.dishes) {
            assert.ok(
              d.price <= 400 &&
                d.eta_minutes <= 60 &&
                d.eta_minutes >= d.prep_minutes,
            );
            assert.ok(!d.allergens.includes(allergen));
            if (diet === "jain") assert.ok(d.jain_friendly);
            if (["veg", "jain"].includes(diet)) assert.equal(d.veg_type, "veg");
            if (diet === "eggetarian") assert.notEqual(d.veg_type, "nonveg");
          }
        }
        const d = matches[0];
        assert.equal(run(u, "add_to_cart", { dish_id: d.id }).total, d.price);
        const preview = run(u, "preview_order");
        run(u, "clear_cart");
        assert.throws(() =>
          run(u, "place_order", { confirmation_id: preview.confirmation_id }),
        );
        const unsafe = catalogue.find(
          (d) =>
            d.allergens.includes(allergen) &&
            shops.some(
              (r) => r.id === d.restaurant_id && r.city === city && r.is_open,
            ),
        );
        if (unsafe)
          assert.throws(() => run(u, "add_to_cart", { dish_id: unsafe.id }));
        assert.equal(u.orders.length, 0);
      });
    }
test("PostgreSQL adapter round trip with pg-mem", async () => {
  const Pool = require("pg-mem").newDb().adapters.createPg().Pool;
  const pool = new Pool(),
    store = require("./storage")(pool);
  await store.ready();
  await store
    .sql("INSERT INTO users VALUES(?,?,?,?)")
    .run("abc", null, null, '{"n":0}');
  await store.update("abc", (u) => u.n++);
  assert.equal(
    (await store.sql("SELECT state FROM users WHERE id=?").get("abc")).state,
    '{"n":1}',
  );
  await pool.end();
});
test("Concept ranking and critic reject a forged price", () => {
  assert.ok(
    similarity("meetha", "Gulab Jamun") > similarity("meetha", "Masala Dosa"),
  );
  assert.deepEqual(
    critique(
      {
        profile: { city: "Bengaluru", budget: 500, diet: "veg", allergens: [] },
      },
      [{ ...catalogue[0], price: 1 }],
      {},
      1,
      500,
    ),
    [],
  );
});
test("Two users share only suggestions and revocation blocks reuse", async (t) => {
  const server = require("./server").listen(0, "127.0.0.1");
  await require("events").once(server, "listening");
  t.after(() => server.close());
  async function post(path, data, token = "") {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: data ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: data ? JSON.stringify(data) : undefined,
      },
    );
    if (!res.ok) throw Error((await res.json()).error);
    return res.json();
  }
  let profile = { city: "Bengaluru", diet: "veg", allergens: [], budget: 2000 };
  const host = (await post("eval/token", profile)).token,
    guest = (await post("eval/token", profile)).token;
  await post("tools/add_to_cart", { dish_id: "D0001" }, host);
  const { invite } = await post("group/create", {}, host);
  const item = { invite, dish_id: "D0001" };
  await post("group/suggest", item, guest);
  const state = await post("state", null, host);
  assert.equal(state.group.requests.length, 1);
  assert.equal(state.cart.total, 343);
  assert.equal((await post("state", null, guest)).cart.total, 0);
  await post("group/close", {}, host);
  await assert.rejects(post("group/suggest", item, guest));
});
