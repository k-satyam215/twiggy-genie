// Sparse cuisine concept vectors. Never used to override availability or dietary filters.
const concepts = [
  /dessert|sweet|meetha|mithai|brownie|rasmalai|jamun|custard|chikki/i,
  /chaat|street|snack|puri|dabeli|pav|kathi/i,
  /light|healthy|salad|sprout|quinoa|millet|grilled/i,
  /south indian|breakfast|nashta|idli|dosa|vada\b|upma/i,
  /rice|chawal|biryani|khichdi/i,
  /chinese|noodle|schezwan|manchurian|kung pao/i,
  /paneer|cottage cheese/i,
  /seafood|prawn|shrimp|fish|crab/i,
  /curry|gravy|masala|makhani|butter chicken|rogan josh/i,
  /chicken|murgh|murg/i,
  /thali|full meal|combo meal/i,
];
function vector(text) {
  return concepts.map((re) => Number(re.test(text)));
}
function similarity(query, name) {
  const a = vector(query),
    b = vector(name);
  const sum = (x) => x.reduce((s, n) => s + n, 0);
  return sum(a.map((n, i) => n * b[i])) / Math.sqrt(sum(a) * sum(b) || 1);
}
if (typeof module !== "undefined") module.exports = { similarity };
