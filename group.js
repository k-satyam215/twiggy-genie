const { run, check } = require("./commerce");
const crypto = require("crypto");
module.exports = function groups(app, store, hash) {
  app.post("/api/group/create", async (q, r) => {
    const code = crypto.randomBytes(24).toString("hex");
    const shop = await q.update((u) => {
      check(u.items.length, "Add your first dish before inviting friends.");
      u.group = {
        hash: hash(code),
        expires: Date.now() + 30 * 60000,
        shop: u.items[0].restaurant_id,
        requests: [],
        collaborative: q.body?.collaborative === true,
        contributions: [],
      };
      return u.group.shop;
    });
    r.json({
      invite: q.owner + "." + code,
      shop,
      collaborative: q.body?.collaborative === true,
    });
  });
  app.post("/api/group/close", async (q, r) => {
    await q.update((u) => {
      delete u.group;
    });
    r.json({});
  });
  app.post(["/api/group/suggest", "/api/group/add"], async (q, r) => {
    const direct = q.path === "/api/group/add";
    const { invite, dish_id } = q.body;
    check(
      typeof invite === "string" &&
        /^[a-f0-9-]{36}\.[a-f0-9]{48}$/.test(invite),
      "Invalid invitation",
    );
    const [owner, key] = invite.split(".");
    check(owner !== q.owner, "Use the host bag to edit your meal.");
    const guest = await q.loadUser();
    check(
      run(guest, "search_restaurants").restaurants.some((s) =>
        s.dishes.some((d) => d.id === dish_id),
      ),
      "Check your own meal preferences.",
    );
    await store
      .update(owner, (u) => {
        const g = u.group;
        check(
          g &&
            g.hash === hash(key) &&
            g.expires > Date.now() &&
            u.items[0]?.restaurant_id === g.shop,
          "Invite closed or expired",
        );
        if (direct) {
          check(g.collaborative === true, "Review only");
          const key = hash(q.owner + "." + dish_id);
          check(
            g.contributions.length < 12 && !g.contributions.includes(key),
            "Already contributed or group full",
          );
          const cart = run(u, "add_to_cart", { dish_id });
          check(
            cart.total <= Math.min(u.limit ?? Infinity, u.profile.budget),
            "Outside meal limit",
          );
          g.contributions.push(key);
          delete u.ready;
          delete u.options;
          return;
        }
        check(g.requests.length < 12, "Suggestion list full");
        const preview = run(structuredClone(u), "add_to_cart", { dish_id });
        check(
          preview.total <= (u.limit ?? u.profile.budget),
          "Outside meal limit",
        );
        const item = preview.items.find((d) => d.id === dish_id);
        check(
          !g.requests.some((x) => x.id === dish_id),
          "Dish already suggested",
        );
        g.requests.push({ id: item.id, name: item.name, price: item.price });
      })
      .catch(() => {
        throw Error(
          "Unavailable or already shared. Check the invitation, restaurant and meal limits.",
        );
      });
    r.json({ ok: true });
  });
};
