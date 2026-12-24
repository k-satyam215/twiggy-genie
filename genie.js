const { run } = require("./commerce");
module.exports = function chat(u, text, emit, planOnly = false) {
  const edits = require("./edits");
  let s = edits.normalize(text);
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
  const followup = edits.followup(u, s);
  delete u.editQuestion;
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
  delete u.pending;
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
    if (c.total > Math.min(item.limit, u.limit ?? Infinity))
      throw Error(
        "This would exceed your meal limit. Clear your basket first.",
      );
    u.limit = Math.min(item.limit, u.limit ?? Infinity);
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
  const change = followup || edits.plan(s);
  if (change) return edits.execute(u, change, call, preview);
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
            : 1),
  );
  let nextFilters,
    nextLimit = u.limit;
  let dish_id = s.match(/^add (d\d{4})$/)?.[1].toUpperCase();
  if (/usual|repeat/.test(s)) {
    last = u.orders.find((o) => !o.cancelled);
    if (!last) return "What should I order for your first meal?";
    if (last.items.length > 1) return "Which previous dish would you like?";
    dish_id = last.items[0].id;
    quantity = last.items[0].quantity;
  }
  if (dish_id) {
    if (!u.items.length) {
      delete u.filters;
      delete u.limit;
    }
  }
  if (!dish_id) {
    let query =
      require("./edits").dishName(s) ||
      s.match(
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
      "cashew",
      "almond",
      "walnut",
      "groundnut",
      "soya",
      "shrimp",
      "prawn",
    ].filter((a) => s.includes(a) && /no |without|allerg|free|avoid/.test(s));
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100)
      return "How many portions (1–100) would you like?";
    if (/non[- ]?veg/.test(s) && u.profile.diet !== "nonveg")
      return "Your saved diet excludes meat. Would you like a vegetarian option?";
    if (
      !query &&
      !cuisine &&
      !/veg|jain|spicy|mild|tikha|teekha|lunch|dinner|breakfast|from |under|recommend|kuch|hungry/.test(
        s,
      )
    )
      return "What cuisine or budget do you have in mind?";
    let a = {
      query: s.match(/from (.+?)(?:,|$)/)?.[1] || query,
      cuisine,
      veg: !s.includes("non") && /veg|jain/.test(s),
      jain: s.includes("jain"),
      max_spice: /not spicy|less spicy|mild/.test(s) ? 2 : 5,
      min_spice:
        /spicy|teekha|tikha/.test(s) && !/not spicy|less spicy/.test(s) ? 4 : 1,
      exclude,
    };
    a.max_price = Math.floor(Math.min(limit, u.profile.budget) / quantity);
    if (a.max_price < 1) return "What budget should I use for those portions?";
    if (eta) a.max_eta = eta;
    if (planOnly) return { ...a, max_price: limit, quantity };
    let results = call("search_restaurants", a)
      .restaurants.flatMap((r) => r.dishes)
      .sort((a, b) => b.rating - a.rating || a.price - b.price);
    results = require("./retrieval").critique(u, results, a, quantity, limit);
    if (!results.length)
      return require("./groq").alternatives(
        u,
        a,
        quantity,
        Math.min(limit, u.profile.budget),
        emit,
      );
    nextFilters = a;
    nextLimit = u.items.length ? Math.min(u.limit ?? Infinity, limit) : limit;
    dish_id = results[0].id;
  }
  const args = { dish_id, quantity };
  if (
    nextLimit &&
    run(structuredClone(u), "add_to_cart", args).total > nextLimit
  )
    return "That exceeds your meal limit. Try a smaller quantity.";
  call("add_to_cart", args);
  if (nextFilters) {
    u.filters = nextFilters;
    u.limit = nextLimit;
  }
  return preview();
};
