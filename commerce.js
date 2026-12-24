const { z } = require("zod"),
  { randomUUID: uid } = require("crypto");
const cities = {
  Bengaluru: [12.97, 77.59],
  Mumbai: [19.076, 72.878],
  Delhi: [28.614, 77.209],
  Chennai: [13.083, 80.27],
  Pune: [18.52, 73.857],
  Hyderabad: [17.385, 78.487],
};
const R = require("./data/restaurants").map(({ description, ...r }) => r),
  D = require("./data/dishes");
const str = z.string().trim().min(1).max(200),
  num = z.number(),
  positive = num.int().positive(),
  bool = z.boolean();
const profile = z.object({
  city: z.enum(Object.keys(cities)),
  address: str.default("City centre"),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(str).default([]),
  budget: positive.default(500),
  lat: num.min(-90).max(90).optional(),
  lng: num.min(-180).max(180).optional(),
});
function norm(a) {
  return a
    .toLowerCase()
    .trim()
    .replace(/[ -]+/g, "_")
    .replace(/_allerg(?:y|ies)$/, "")
    .replace(/s$/, "")
    .replace(/^(milk|lactose|butter|cheese)$/, "dairy")
    .replace(/^(prawn|shrimp|crab)$/, "shellfish")
    .replace(/^soya$/, "soy")
    .replace(/^(nuts?|almond|cashew|walnut)$/, "tree_nut")
    .replace(/^groundnut$/, "peanut");
}
function safe(p, d) {
  return (
    (p.diet === "nonveg" ||
      (p.diet === "eggetarian" && d.veg_type === "egg") ||
      (d.veg_type === "veg" && (p.diet !== "jain" || d.jain_friendly))) &&
    !p.allergens.some(
      (a) =>
        (norm(a) === "egg" && d.veg_type === "egg") ||
        d.allergens.includes(norm(a)) ||
        (/^(nuts?|nut allergy)$/i.test(a.trim()) &&
          d.allergens.includes("peanut")),
    )
  );
}
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
function editLine(u, id, change) {
  const dish = u.items.find((d) => d.id === id);
  check(dish, "That item is no longer in your basket.");
  const next = dish.quantity + change;
  check(next >= 0 && next <= 100, "Quantity must be between 0 and 100.");
  const total =
    u.items.reduce((sum, d) => sum + d.quantity * d.price, 0) +
    change * dish.price;
  check(
    total <= Math.min(u.limit ?? Infinity, u.profile.budget),
    "That exceeds your meal limit.",
  );
  dish.quantity = next;
  u.items = u.items.filter((d) => d.quantity);
  delete u.pending;
  delete u.editQuestion;
  delete u.ready;
  if (!u.items.length) {
    delete u.group;
    delete u.limit;
    delete u.filters;
  }
}
const restaurant = z.object({
  id: str,
  name: str,
  cuisine: str,
  city: str,
  rating: num,
  is_open: bool,
});
const dish = z.object({
  id: str,
  name: str,
  price: num,
  restaurant_id: str,
  rating: num,
  veg_type: str,
  jain_friendly: bool,
  spice_level: num,
  allergens: z.array(str),
  prep_minutes: num,
  eta_minutes: num,
});
const cart = {
  items: z.array(dish.extend({ quantity: positive })),
  total: num,
  eta_minutes: num,
};
const order = {
  ...cart,
  order_id: str,
  status: str,
  created: num,
  address: str,
};
const tools = {};
function tool(name, description, input, out, fn) {
  tools[name] = {
    description,
    input: z.strictObject(input),
    output: z.object(out),
    fn,
  };
}
function run(u, name, args = {}) {
  let t = Object.hasOwn(tools, name) && tools[name];
  check(t, "Unknown tool");
  let p = u.profile,
    [lat, lng] = cities[p.city];
  function menu(r) {
    let travel = Math.ceil(
      3 *
        111 *
        Math.hypot(
          r.lat - (p.lat ?? lat),
          (r.lng - (p.lng ?? lng)) * Math.cos((lat * Math.PI) / 180),
        ),
    );
    return D.filter((d) => d.restaurant_id === r.id && safe(p, d)).map((d) => ({
      ...d,
      eta_minutes: travel + d.prep_minutes,
    }));
  }
  function view(items = u.items) {
    return {
      items,
      total: items.reduce((n, d) => n + d.price * d.quantity, 0),
      eta_minutes: Math.max(0, ...items.map((d) => d.eta_minutes)),
    };
  }
  function validate(items) {
    check(items.length, "Cart is empty");
    for (let d of items) {
      check(
        R.some(
          (r) => r.id === d.restaurant_id && r.is_open && r.city === p.city,
        ),
        "Restaurant closed or outside your city",
      );
      check(safe(p, d), "Diet or allergy conflict");
    }
    check(
      view(items).total <= p.budget,
      "Above your budget. Edit your limit in Profile or choose a cheaper meal.",
    );
  }
  return t.output.parse(
    t.fn({ u, p, menu, view, validate }, t.input.parse(args)),
  );
}
tool(
  "search_restaurants",
  "Open local restaurants and matching safe dishes. Prices in INR, ETA in minutes.",
  {
    query: str.optional(),
    cuisine: str.optional(),
    veg: bool.optional(),
    min_rating: num.optional(),
    max_price: num.optional(),
    max_eta: num.optional(),
    min_spice: num.optional(),
    max_spice: num.optional(),
    exclude: z.array(str).optional(),
    jain: bool.optional(),
  },
  { restaurants: z.array(restaurant.extend({ dishes: z.array(dish) })) },
  ({ p, menu }, a) => {
    let has = (s, q) => s.toLowerCase().includes((q || "").toLowerCase());
    const dishQuery = a.query && D.some((d) => has(d.name, a.query));
    return {
      restaurants: R.filter(
        (r) =>
          r.city === p.city &&
          r.is_open &&
          has(r.cuisine, a.cuisine) &&
          r.rating >= (a.min_rating || 0),
      )
        .map((r) => ({
          ...r,
          dishes: menu(r).filter(
            (d) =>
              (dishQuery
                ? has(d.name, a.query)
                : has(r.name + " " + r.cuisine + " " + d.name, a.query)) &&
              (!a.veg || d.veg_type === "veg") &&
              (!a.jain || (d.jain_friendly && d.veg_type === "veg")) &&
              safe({ diet: "nonveg", allergens: a.exclude || [] }, d) &&
              d.price <= Math.min(p.budget, a.max_price ?? Infinity) &&
              d.eta_minutes <= (a.max_eta ?? Infinity) &&
              d.spice_level >= (a.min_spice ?? 0) &&
              d.spice_level <= (a.max_spice ?? 5),
          ),
        }))
        .filter((r) => r.dishes.length),
    };
  },
);
tool(
  "get_menu",
  "Diet-filtered menu including availability",
  { restaurant_id: str },
  { restaurant, dishes: z.array(dish) },
  ({ menu }, { restaurant_id }) => {
    let r = R.find((r) => r.id === restaurant_id);
    check(r, "Unknown restaurant");
    return { restaurant: r, dishes: menu(r) };
  },
);
tool("view_cart", "Current basket", {}, cart, ({ view }) => view());
tool(
  "add_to_cart",
  "Add quantity, or replace entire basket when requested",
  {
    dish_id: str,
    quantity: positive.max(100).default(1),
    replace: bool.default(false),
  },
  cart,
  ({ u, menu, view, validate }, a) => {
    let r = R.find(
      (r) => r.id === D.find((d) => d.id === a.dish_id)?.restaurant_id,
    );
    check(r, "Unknown dish");
    let d = menu(r).find((d) => d.id === a.dish_id);
    check(d, "Diet or allergen conflict");
    let items = a.replace ? [] : structuredClone(u.items);
    check(
      !items.length || items[0].restaurant_id === r.id,
      "One restaurant per order. Clear cart first.",
    );
    let old = items.find((i) => i.id === d.id);
    if (old) old.quantity += a.quantity;
    else items.push({ ...d, quantity: a.quantity });
    validate(items);
    u.items = items;
    if (u.group) {
      if (u.group.shop !== r.id) delete u.group;
      else u.group.requests = u.group.requests.filter((x) => x.id !== d.id);
    }
    delete u.pending;
    delete u.editQuestion;
    return view();
  },
);
tool("clear_cart", "Remove all items", {}, cart, ({ u, view }) => {
  u.items = [];
  delete u.group;
  delete u.filters;
  delete u.limit;
  delete u.pending;
  delete u.editQuestion;
  return view();
});
tool(
  "preview_order",
  "Show total and address. Ask user before placing. Above INR 2000 ask twice.",
  {},
  {
    ...cart,
    address: str,
    confirmation_id: str,
    expires_at: num,
    requires_second_confirmation: bool,
  },
  ({ u, p, validate, view }) => {
    validate(u.items);
    u.pending = {
      confirmation_id: uid(),
      expires_at: Date.now() + 300000,
      requires_second_confirmation: view().total > 2000,
    };
    return { ...view(), ...u.pending, address: p.address + ", " + p.city };
  },
);
function status(o) {
  return {
    ...o,
    status: o.cancelled
      ? "CANCELLED"
      : ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"][
          Math.min(4, Math.floor((Date.now() - o.created) / 15000))
        ],
  };
}
tool(
  "place_order",
  "Only after explicit yes. For high totals repeat with second_confirmation after another yes.",
  { confirmation_id: str, second_confirmation: bool.optional() },
  { order: z.object(order).optional(), requires_second_confirmation: bool },
  ({ u, p, view, validate }, a) => {
    let c = u.pending;
    check(
      c && c.confirmation_id === a.confirmation_id && Date.now() < c.expires_at,
      "Preview expired or invalid. Preview again.",
    );
    validate(u.items);
    if (c.requires_second_confirmation && !(c.asked && a.second_confirmation)) {
      c.asked = true;
      return { requires_second_confirmation: true };
    }
    let o = {
      ...view(),
      created: Date.now(),
      order_id: uid(),
      address: p.address + ", " + p.city,
    };
    u.orders.unshift(o);
    delete u.filters;
    delete u.limit;
    u.items = [];
    delete u.group;
    delete u.pending;
    delete u.editQuestion;
    return { order: status(o), requires_second_confirmation: false };
  },
);
for (let name of ["track_order", "cancel_order"])
  tool(name, "Use your order ID", { order_id: str }, order, ({ u }, a) => {
    let o = u.orders.find((i) => i.order_id === a.order_id);
    check(o, "Order not found");
    if (name === "cancel_order") {
      check(
        ["PLACED", "ACCEPTED"].includes(status(o).status),
        "Cancellation window closed",
      );
      o.cancelled = true;
    }
    return status(o);
  });
module.exports = { run, tools, profile, status, safe, check };

module.exports.editLine = editLine;
