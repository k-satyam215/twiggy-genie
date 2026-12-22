const { run } = require("./commerce");
module.exports = function chat(u, text, emit, planOnly = false) {
  let s = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, "");
  function call(name, args = {}) {
    let v = run(u, name, args);
    emit({
      tool: name,
      args: { ...args, confirmation_id: undefined },
      result: v.restaurants
        ? v.restaurants.length + " restaurants"
        : v.total != null
          ? "₹" + v.total
          : v.status || v.order?.status || "Confirm again",
    });
    return v;
  }
  let last = u.orders[0];
  if (/^(yes|haan|ha|confirm|yes please)$/.test(s)) {
    if (!u.ready || u.ready !== u.pending?.confirmation_id)
      return "Please preview your cart first.";
    let r = call("place_order", {
      confirmation_id: u.ready,
      second_confirmation: !!u.pending.asked,
    });
    return r.order
      ? "Order placed • ₹" + r.order.total + ". Follow it live in your basket."
      : "This is above ₹2,000. Say yes again to approve ₹" +
          call("view_cart").total +
          ".";
  }
  delete u.ready;
  if (!/^pick /.test(s)) delete u.options;
  if (/^(track|status|cancel)( my)?( order)?$/.test(s))
    return last
      ? call(s.startsWith("cancel") ? "cancel_order" : "track_order", {
          order_id: last.order_id,
        }).status
      : "No orders yet.";
  if (/^(clear|clear cart|no|nahi)$/.test(s)) {
    call("clear_cart");
    return "Basket cleared. What would you like instead?";
  }
  function preview() {
    let c = call("preview_order");
    u.ready = c.confirmation_id;
    return (
      c.items.map((d) => d.quantity + " × " + d.name).join(", ") +
      " • ₹" +
      c.total +
      " • " +
      c.eta_minutes +
      " min to " +
      c.address +
      ". " +
      (c.requires_second_confirmation
        ? "Above ₹2,000. Two approvals required. "
        : "") +
      "Place this order? Say yes or no."
    );
  }
  if (/^(preview|checkout|view cart)$/.test(s)) return preview();
  const pick = s.match(/^pick ([123]) (d\d{4})$/);
  if (pick) {
    const item = u.options?.[Number(pick[1]) - 1];
    if (!item || item.id.toLowerCase() !== pick[2])
      return "Please choose from the latest suggestions.";
    const c = call("add_to_cart", {
      dish_id: item.id,
      quantity: item.quantity,
    });
    if (c.total > item.limit)
      throw Error(
        "This would exceed your meal limit. Clear your basket first.",
      );
    u.limit = item.limit;
    u.filters = item.filters;
    delete u.options;
    return preview();
  }
  const line = s.match(/^quantity (d[0-9]{4}) ([+-])$/);
  if (line) {
    require("./commerce").editLine(
      u,
      line[1].toUpperCase(),
      line[2] === "+" ? 1 : -1,
    );
    call("view_cart");
    return u.items.length ? preview() : "Your basket is empty.";
  }
  let old = u.items.at(-1),
    edit = /make it|swap|less spicy|change it|do kar/.test(s);
  if (edit && !old) return "Which dish should I start with?";
  if (edit && u.items.length > 1)
    return "Which item should we keep? Please clear the basket and choose one dish.";
  let quantity = Number(
    s.match(/make it (\d+)\b/)?.[1] ||
      s.match(
        /\b(\d+) (?:x |portions?|plates?|paneer|chicken|biryan|pizza|dosa)/,
      )?.[1] ||
      (/make it one/.test(s)
        ? 1
        : /two|do kar/.test(s)
          ? 2
          : /three/.test(s)
            ? 3
            : edit
              ? old.quantity
              : 1),
  );
  let dish_id = s.match(/^add (d\d{4})$/)?.[1].toUpperCase();
  if (/usual|repeat/.test(s)) {
    if (!last) return "What should I order for your first meal?";
    if (last.items.length > 1) return "Which previous dish would you like?";
    dish_id = last.items[0].id;
    quantity = last.items[0].quantity;
  }
  if (edit && !/swap|less spicy/.test(s)) dish_id = old.id;
  if (dish_id && !edit) {
    delete u.filters;
    delete u.limit;
  }
  if (!dish_id) {
    let query = s.match(
      /chicken biryani|paneer biryani|egg fried rice|prawn curry|paneer|biryani|dosa|pizza|burger|chicken|rice|dal\b|idli|chaat|salad|roll|noodles|thali|samosa|momos|pasta/,
    )?.[0];
    let cuisine = s.match(
      /south indian|north indian|chinese|dessert|healthy|seafood|street food/,
    )?.[0];
    let limit = Number(
      s.match(
        /(?:under|below|budget|within|₹|rs\.?)\s*₹?(\d+)(?!\d|\s*min)/,
      )?.[1] || u.profile.budget,
    );
    let eta = Number(s.match(/(\d+)\s*min/)?.[1]);
    let exclude = [
      "peanut",
      "dairy",
      "egg",
      "soy",
      "gluten",
      "shellfish",
      "tree nut",
      "milk",
      "nut",
    ].filter((a) => s.includes(a) && /no |without|allerg|free|avoid/.test(s));
    if (/non[- ]?veg/.test(s) && u.profile.diet !== "nonveg")
      return "Your saved diet excludes meat. Would you like a vegetarian option?";
    if (
      !edit &&
      !query &&
      !cuisine &&
      !/veg|jain|spicy|mild|tikha|teekha|lunch|dinner|breakfast|from |under|recommend|kuch|hungry/.test(
        s,
      )
    )
      return "What cuisine or budget do you have in mind?";
    let a = edit
      ? { max_spice: old.spice_level - 1 }
      : {
          query: s.match(/from (.+?)(?:,|$)/)?.[1] || query,
          cuisine,
          veg: !s.includes("non") && /veg|jain/.test(s),
          jain: s.includes("jain"),
          max_spice: /not spicy|mild/.test(s) ? 2 : 5,
          min_spice:
            /spicy|teekha|tikha/.test(s) && !/not spicy|less spicy/.test(s)
              ? 4
              : 1,
          exclude,
        };
    a.max_price = Math.floor(Math.min(limit, u.profile.budget) / quantity);
    if (eta) a.max_eta = eta;
    if (planOnly) return { ...a, max_price: limit, quantity };
    if (!edit) {
      u.filters = a;
      u.limit = limit;
    } else
      a = {
        ...u.filters,
        query: undefined,
        min_spice: 1,
        ...a,
        max_price: Math.min(u.filters?.max_price ?? Infinity, a.max_price),
      };
    let results = call("search_restaurants", a)
      .restaurants.flatMap((r) => r.dishes)
      .sort((a, b) => b.rating - a.rating || a.price - b.price);
    if (!results.length && !edit)
      return require("./groq").alternatives(
        u,
        a,
        quantity,
        Math.min(limit, u.profile.budget),
        emit,
      );
    if (!results.length)
      return "No matching meal within your diet, allergy and price limits. Would you like a different dish or smaller quantity?";
    dish_id = results[0].id;
  }
  let before = structuredClone(u.items);
  let cart = call("add_to_cart", { dish_id, quantity, replace: edit });
  if (
    u.limit &&
    cart.total > u.limit &&
    !s.startsWith("add ") &&
    !/usual|repeat/.test(s)
  ) {
    u.items = before;
    return "That exceeds your meal limit. Try a smaller quantity.";
  }
  return preview();
};
