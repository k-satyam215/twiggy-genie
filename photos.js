// Fixed row-major photo order. Adding a new dish must never shift existing photos.
const photoNames = [
  "Mysore Masala Dosa",
  "Chettinad Chicken",
  "Rava Upma",
  "Idli Sambar",
  "Medu Vada",
  "Masala Dosa",
  "Lemon Rice",
  "Veg Manchurian",
  "Kung Pao Chicken",
  "Chilli Paneer",
  "Schezwan Fried Rice",
  "Egg Fried Rice",
  "Veg Hakka Noodles",
  "Paneer Biryani",
  "Egg Biryani",
  "Veg Dum Biryani",
  "Mutton Biryani",
  "Hyderabadi Chicken Biryani",
  "Pav Bhaji",
  "Vada Pav",
  "Pani Puri",
  "Dabeli",
  "Bhel Puri",
  "Chicken Kathi Roll",
  "Sprouts Chaat",
  "Paneer Tikka Salad",
  "Millet Khichdi",
  "Grilled Chicken Bowl",
  "Quinoa Salad",
  "Rasmalai",
  "Fruit Custard",
  "Peanut Chikki",
  "Gulab Jamun",
  "Chocolate Brownie",
  "Jeera Rice",
  "Chole Bhature",
  "Dal Makhani",
  "Aloo Paratha",
  "Rogan Josh",
  "Butter Chicken",
  "Paneer Butter Masala",
  "Kadai Paneer",
  "Veg Thali",
  "Fish Fry",
  "Crab Masala",
  "Prawn Curry",
];
function baseName(name) {
  return name.split(" (")[0].trim();
}
function variant(name) {
  return name.match(/\((Regular|Large|Combo|Special)\)$/)?.[1] || "";
}
function dishPhoto(name, restaurant = "", used = new Set()) {
  const index = photoNames.indexOf(name.split(" (")[0].trim());
  if (index < 0) return null;
  const tile = index % 16;
  const offset = ["Regular", "Large", "Special", "Combo"].indexOf(
    variant(name),
  );
  let style = (Number(restaurant.slice(1) || 0) + Math.max(0, offset)) % 4;
  if (used.size === 4) used.clear();
  while (used.has(style)) style = (style + 1) % 4;
  used.add(style);
  return {
    name: photoNames[index],
    file: "/dishes" + (style * 3 + Math.floor(index / 16)) + ".jpg",
    style,
    position:
      ((tile % 4) * 100) / 3 + "% " + (Math.floor(tile / 4) * 100) / 3 + "%",
  };
}
function diversify(rows) {
  const groups = new Map();
  for (const d of rows) {
    const key = baseName(d.name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }
  const result = [];
  for (let i = 0; result.length < rows.length; i++)
    for (const group of groups.values()) if (group[i]) result.push(group[i]);
  return result;
}
if (typeof module !== "undefined")
  module.exports = { dishPhoto, diversify, baseName };
