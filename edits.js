const { editLine, run } = require("./commerce");
const { critique } = require("./retrieval");
const words = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  ek: 1,
  do: 2,
  teen: 3,
  chaar: 4,
};
function normalize(text) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:haan ji|haan karo|ji haan|हाँ|हां)$/, "haan")
    .replace(/^(?:nahi chahiye|nahin|नहीं)$/, "nahi")
    .replace(
      /^(?:order ka status|mera order kahan hai|order kahan hai)$/,
      "track",
    )
    .replace(/^order cancel (?:karo|kar do)$/, "cancel")
    .replace(/^(?:cart|bag) dikhao$/, "view cart")
    .replace(/^(?:cart|bag) (?:khali|clear) (?:karo|kar do)$/, "clear")
    .replace(/(?:kam (?:teekha|tikha)|less spicy)/g, "less spicy")
    .replace(
      /(\d+)\s*(?:rupaye|rupees|rs)?\s*(?:ke andar|se kam|tak)\b/g,
      "under $1",
    )
    .replace(
      /\b(ek|do|teen|chaar) (?:plate[s]? )?(?=dosa|paneer|idli|biryani|chicken|pizza)/g,
      (_, n) => words[n] + " plates ",
    )
    .replace(
      /\b(bina|bagair) (dairy|milk|peanut|egg|soy|gluten|nuts?)\b/g,
      "without $2",
    )
    .replace(
      /\b(moongfali|mungfali|doodh) (?:nahi|mat daalna)/g,
      (_, a) => "without " + (a === "doodh" ? "dairy" : "peanut"),
    );
}
function plan(s) {
  let m =
    s.match(
      /^(?:make|change|set) (.+?) (?:to )?(\d+|zero|one|two|three|four)$/,
    ) || s.match(/^(?:(.+?) (?:ko )?)?(\d+|ek|do|teen|chaar) (?:kar do|karo)$/);
  if (m) return { target: m[1], quantity: words[m[2]] ?? Number(m[2]) };
  m =
    s.match(/^(?:remove|delete) (.+?)(?: from (?:my |the )?(?:cart|bag))?$/) ||
    s.match(/^(.+?) (?:hata do|hatao)$/);
  if (m) return { target: m[1], quantity: 0, remove: true };
  m =
    s.match(/^(?:swap|replace|change) (.+?) (?:with|for|to) (.+)$/) ||
    s.match(/^(.+?) (?:ki|ke) jagah (.+?)(?: de do| kar do| chahiye)?$/);
  if (m) return { target: m[1], replacement: m[2] };
  m = s.match(/^(?:make )?(?:(.+?) )?less spicy(?: karo| kar do)?$/);
  if (m) return { target: m[1], replacement: "less spicy" };
  if (/^(?:swap|replace|make it|change it)\b/.test(s)) return { unclear: true };
}
function key(u) {
  return JSON.stringify(u.items.map((d) => [d.id, d.quantity]));
}
function followup(u, s) {
  const last = u.editQuestion;
  if (!last || last.expires <= Date.now() || last.cart !== key(u)) return;
  if (
    !u.items.some(
      (d) =>
        d.id.toLowerCase() === s ||
        d.name
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .includes(s) ||
        d.name.toLowerCase() === s,
    )
  )
    return;
  return { ...last.change, target: s };
}
function execute(u, p, call, preview) {
  delete u.pending;
  if (p.target?.includes(" and ") || p.target?.includes(" aur "))
    return "Which one dish should I change first?";
  if (!u.items.length) return "Which dish should I start with?";
  if (p.unclear) return "Which dish and what change would you like?";
  const target = (p.target || "it").replace(/^(?:the|my) /, "");
  const matches = u.items.filter(
    (d) =>
      /^(it|this|that)$/.test(target) ||
      d.id.toLowerCase() === target ||
      d.name.toLowerCase() === target ||
      (target.length >= 3 && d.name.toLowerCase().includes(target)),
  );
  if (matches.length !== 1) {
    u.editQuestion = { change: p, cart: key(u), expires: Date.now() + 120000 };
    return (
      "Which item should I change? " +
      u.items.map((d) => d.name + " (" + d.id + ")").join(", ") +
      "."
    );
  }
  const old = matches[0];
  if (p.quantity != null) {
    if (!p.remove && p.quantity < 1)
      return "How many portions would you like? Use remove to delete a dish.";
    editLine(u, old.id, p.quantity - old.quantity);
    call("view_cart");
    return u.items.length ? preview() : "Your basket is empty.";
  }
  const remaining = u.items.filter((d) => d.id !== old.id);
  const limit = Math.min(u.profile.budget, u.limit ?? Infinity);
  const available =
    limit - remaining.reduce((sum, d) => sum + d.price * d.quantity, 0);
  const filters = {
    ...u.filters,
    min_spice: 1,
    max_price: Math.floor(available / old.quantity),
  };
  const mild = /^(?:something )?less spicy$/.test(p.replacement);
  if (mild && old.spice_level <= 1)
    return "This dish is already at the lowest spice level. Which dish would you prefer?";
  filters.query = mild
    ? undefined
    : p.replacement.replace(/^(?:the|a|an) /, "");
  if (mild)
    filters.max_spice = Math.min(filters.max_spice ?? 5, old.spice_level - 1);
  const results = call("search_restaurants", filters)
    .restaurants.flatMap((r) => r.dishes)
    .filter(
      (d) =>
        d.id !== old.id &&
        !remaining.some((item) => item.id === d.id) &&
        (!remaining.length || d.restaurant_id === old.restaurant_id) &&
        (mild || d.name.toLowerCase().includes(filters.query)),
    );
  const next = critique(u, results, filters, old.quantity, available).sort(
    (a, b) => b.rating - a.rating || a.price - b.price,
  )[0];
  if (!next)
    return "No matching swap fits your current order. Which other dish should I try?";
  // Validate a complete replacement on a draft before touching the saved basket.
  const draft = structuredClone(u);
  draft.items = remaining.map((d) => ({ ...d }));
  const args = { dish_id: next.id, quantity: old.quantity };
  const cart = run(draft, "add_to_cart", args);
  if (cart.total > limit) return "That exceeds your meal limit.";
  u.items = remaining;
  call("add_to_cart", args);
  u.filters = filters;
  u.limit = limit;
  return preview();
}
const names = [
  ...new Set(
    require("./data/dishes").map((d) => d.name.toLowerCase().split(" (")[0]),
  ),
].sort((a, b) => b.length - a.length);
function dishName(s) {
  return names.find((n) => s.includes(n));
}
module.exports = { plan, normalize, execute, dishName, followup };
