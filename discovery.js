// Service cities use India Standard Time. Rank only the authenticated menu.
function mealPeriod(date = new Date()) {
  const hour =
    (date.getUTCHours() + 5 + Number(date.getUTCMinutes() >= 30)) % 24;
  if (hour < 5) return "late night";
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour < 18) return "snacks";
  return "dinner";
}
const mealtime = {
  "late night": /upma|idli|salad|khichdi|soup/i,
  breakfast: /dosa|upma|idli|vada\b|paratha/i,
  lunch: /rice|thali|biryani|bhature|salad/i,
  snacks: /chaat|roll|pav|puri|dabeli|chikki|brownie/i,
  dinner: /curry|makhani|noodles|masala|paneer|biryani/i,
};
function preferences(orders) {
  const counts = new Map();
  for (const o of orders
    .filter((o) => !o.cancelled && o.status !== "CANCELLED")
    .slice(0, 5)) {
    for (const d of o.items) counts.set(d.id, 1 + (counts.get(d.id) || 0));
  }
  return counts;
}
function discover(rows, orders, period, budget) {
  const memory = preferences(orders);
  const score = (d) =>
    d.rating +
    Math.min(memory.get(d.id) || 0, 3) * 0.55 +
    (mealtime[period].test(d.name) ? 0.75 : 0) -
    d.eta_minutes / 300;
  return rows
    .map((d) => ({
      ...d,
      discoveryScore: score(d),
      reason: memory.has(d.id)
        ? "Ordered before"
        : mealtime[period].test(d.name)
          ? period + " pick"
          : "",
    }))
    .sort(
      (a, b) =>
        Number(b.price <= budget) - Number(a.price <= budget) ||
        b.discoveryScore - a.discoveryScore ||
        a.price - b.price,
    );
}
function transcript(raw) {
  const dict = {
    डोसा: "dosa",
    इडली: "idli",
    पनीर: "paneer",
    बिरयानी: "biryani",
    चिकन: "chicken",
    वेज: "veg",
    जैन: "jain",
    तीखा: "teekha",
    कम: "kam",
    एक: "ek",
    दो: "do",
    तीन: "teen",
    प्लेट: "plate",
    के: "ke",
    अंदर: "andar",
    रुपये: "rupaye",
    कर: "kar",
    हटा: "hata",
    की: "ki",
    जगह: "jagah",
    उपमा: "upma",
    मूंगफली: "moongfali",
    दूध: "doodh",
    नहीं: "nahi",
    काटो: "hatao",
    बैग: "bag",
    दिखाओ: "dikhao",
    चाहिए: "chahiye",
  };
  return raw
    .normalize("NFKC")
    .replace(/[।.!?]+$/, "")
    .replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 2406))
    .trim()
    .split(/\s+/)
    .map((w) => (Object.hasOwn(dict, w) ? dict[w] : w))
    .join(" ");
}
if (typeof module !== "undefined")
  module.exports = { mealPeriod, preferences, discover, transcript };
