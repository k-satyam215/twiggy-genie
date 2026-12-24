const test = require("node:test"),
  assert = require("node:assert/strict");
const {
  discover,
  preferences,
  mealPeriod,
  transcript,
} = require("./discovery");
const { normalize } = require("./edits");
for (const [utc, expected] of Object.entries({
  "23:29": "late night",
  "23:30": "breakfast",
  "00:01": "breakfast",
  "05:29": "breakfast",
  "05:30": "lunch",
  "10:29": "lunch",
  "10:30": "snacks",
  "12:29": "snacks",
  "12:30": "dinner",
  "18:29": "dinner",
  "18:30": "late night",
  "20:15": "late night",
})) {
  test("IST " + utc, () =>
    assert.equal(mealPeriod(new Date("2026-12-24T" + utc + ":00Z")), expected),
  );
}
const row = (name, price = 200) => ({
  name,
  id: name,
  rating: 4.3,
  price,
  eta_minutes: 25,
});
const meal = (name, status = "DELIVERED") => ({ status, items: [row(name)] });
for (const [period, food] of [
  ["breakfast", "Idli"],
  ["breakfast", "Masala Dosa"],
  ["lunch", "Veg Thali"],
  ["lunch", "Jeera Rice"],
  ["snacks", "Pav Bhaji"],
  ["snacks", "Pani Puri"],
  ["dinner", "Chilli Paneer"],
  ["dinner", "Prawn Curry"],
  ["late night", "Millet Khichdi"],
  ["late night", "Quinoa Salad"],
]) {
  test(period + " " + food, () => {
    const picks = discover([row("Other"), row(food)], [], period, 300);
    assert.equal(picks[0].name, food);
    assert.equal(picks[0].reason, period + " pick");
  });
}
test("saved item wins tie", () =>
  assert.equal(
    discover([row("A"), row("B")], [meal("B")], "lunch", 300)[0].reason,
    "Ordered before",
  ));
test("cancellation removes preference", () =>
  assert.equal(preferences([meal("B", "CANCELLED")]).size, 0));
test("memory window", () =>
  assert.equal(
    preferences([...Array(5).fill(meal("B")), meal("A")]).has("A"),
    false,
  ));
test("memory never inserts excluded dishes", () =>
  assert.equal(discover([], [meal("B")], "lunch", 500).length, 0));
test("budget beats history", () =>
  assert.equal(
    discover([row("Rice", 500), row("A")], [meal("Rice")], "lunch", 300)[0]
      .name,
    "A",
  ));
test("does not change source ordering", () => {
  const rows = [row("A"), row("Rice")];
  discover(rows, [], "lunch", 300);
  assert.equal(rows[0].name, "A");
});
for (const [speech, text] of [
  ["दो प्लेट डोसा", "2 plates dosa"],
  ["तीन इडली", "3 plates idli"],
  ["वेज बिरयानी", "veg biryani"],
  ["कम तीखा", "less spicy"],
  ["बिरयानी ३०० रुपये के अंदर", "biryani under 300"],
  ["बैग दिखाओ", "view cart"],
  ["दूध नहीं", "without dairy"],
  ["मूंगफली नहीं", "without peanut"],
  ["डोसा की जगह उपमा", "dosa ki jagah upma"],
  ["इडली हटा दो", "idli hata do"],
  ["हाँ।", "haan"],
  ["नहीं।", "nahi"],
  ["  Jain   Lunch!", "jain lunch"],
]) {
  test("transcript " + speech, () =>
    assert.equal(normalize(transcript(speech)), text),
  );
}
process.env.DB = ":memory:";
delete process.env.DATABASE_URL;
const server = require("./server").listen(0, "127.0.0.1");
test.after(() => server.close());
async function request(token, route, body) {
  const res = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/" + route,
    {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
async function user(p = {}) {
  const { token } = await request("", "eval/token", {
    city: "Bengaluru",
    diet: "veg",
    budget: 1600,
    ...p,
  });
  return (route, data) => request(token, route, data);
}
async function setup({
  hostProfile = {},
  guestProfile = {},
  collaborative = true,
} = {}) {
  const host = await user(hostProfile),
    guest = await user(guestProfile);
  await host("tools/add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = await host("tools/preview_order", {});
  const { invite } = await host("group/create", { collaborative });
  const add = (dish_id = "D0005") => guest("group/add", { invite, dish_id });
  return { host, guest, invite, confirmation_id, add };
}
for (const [label, options, id] of [
  ["review only", { collaborative: false }],
  ["truthy text is not consent", { collaborative: "true" }],
  ["host budget", { hostProfile: { budget: 500 } }],
  ["guest allergy", { guestProfile: { allergens: ["gluten"] } }, "D0003"],
  ["host allergy", { hostProfile: { allergens: ["tree nut"] } }, "D0003"],
  ["wrong city", { guestProfile: { city: "Mumbai" } }],
  ["guest vegetarian", { hostProfile: { diet: "nonveg" } }, "D0002"],
  ["host vegetarian", { guestProfile: { diet: "nonveg" } }, "D0002"],
  ["unknown dish", {}, "D9999"],
])
  test("group rejects " + label, async () => {
    const { add, host } = await setup(options);
    await assert.rejects(add(id));
    assert.equal((await host("state")).cart.total, 343);
  });
test("guest write hides host data and revokes preview", async () => {
  const { add, host, guest, confirmation_id } = await setup();
  assert.deepEqual(await add(), { ok: true });
  assert.equal((await host("state")).cart.total, 629);
  assert.equal((await guest("state")).cart.total, 0);
  await assert.rejects(host("tools/place_order", { confirmation_id }));
  assert.equal((await host("state")).orders.length, 0);
});
test("concurrent duplicate guest writes", async () => {
  const { host, add } = await setup();
  const results = await Promise.allSettled([add(), add()]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await host("state")).group.added, 1);
});
test("rotating link invalidates old link", async () => {
  const { host, add } = await setup();
  await host("group/create", { collaborative: true });
  await assert.rejects(add());
});
test("closed shared bag denies writes", async () => {
  const { host, add } = await setup();
  await host("group/close", {});
  await assert.rejects(add());
});
test("guest cannot create a checkout on the host", async () => {
  const { guest, invite } = await setup();
  await assert.rejects(guest("tools/preview_order", { invite }));
});
test("host cannot use own guest link", async () => {
  const { host, invite } = await setup();
  await assert.rejects(host("group/add", { invite, dish_id: "D0005" }));
});
test("usual skips cancelled meals", () => {
  const u = {
    profile: require("./commerce").profile.parse({
      diet: "veg",
      city: "Bengaluru",
      budget: 500,
    }),
    items: [],
    orders: [
      { cancelled: true, items: [{ id: "D0001", quantity: 1 }] },
      { items: [{ id: "D0005", quantity: 1 }] },
    ],
  };
  require("./genie")(u, "my usual", () => {});
  assert.equal(u.items[0].id, "D0005");
});
