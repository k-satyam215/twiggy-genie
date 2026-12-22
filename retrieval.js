const { similarity } = require("./concepts");
function frequency(u) {
  const counts = new Map();
  for (const order of u.orders.filter((o) => !o.cancelled).slice(0, 10))
    for (const d of order.items) counts.set(d.id, (counts.get(d.id) || 0) + 1);
  return counts;
}
function critique(u, choices, filters, qty, limit) {
  const { safe } = require("./commerce");
  const dishes = require("./data/dishes"),
    shops = require("./data/restaurants");
  return choices.filter((d) => {
    const original = dishes.find((row) => row.id === d.id);
    if (
      !original ||
      original.price !== d.price ||
      !Number.isInteger(qty) ||
      qty < 1
    )
      return false;
    const shop = shops.find((r) => r.id === original.restaurant_id);
    return (
      shop?.city === u.profile.city &&
      shop.is_open &&
      safe(u.profile, original) &&
      safe(
        {
          diet: filters.jain ? "jain" : filters.veg ? "veg" : "nonveg",
          allergens: filters.exclude || [],
        },
        original,
      ) &&
      qty * original.price <= Math.min(u.profile.budget, limit) &&
      d.eta_minutes <= (filters.max_eta ?? Infinity) &&
      original.spice_level >= (filters.min_spice ?? 1) &&
      original.spice_level <= (filters.max_spice ?? 5)
    );
  });
}
module.exports = { similarity, frequency, critique };
