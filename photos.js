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
function dishPhoto(name) {
  const index = photoNames.indexOf(name.split(" (")[0].trim());
  if (index < 0) return null;
  const tile = index % 16;
  return {
    name: photoNames[index],
    file: "/dishes" + Math.floor(index / 16) + ".jpg",
    position:
      ((tile % 4) * 100) / 3 + "% " + (Math.floor(tile / 4) * 100) / 3 + "%",
  };
}
if (typeof module !== "undefined") module.exports = { dishPhoto };
