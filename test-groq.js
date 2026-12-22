process.env.DB = ":memory:";
const assert = require("node:assert/strict");
const app = require("./server");
const server = app.listen(0, "127.0.0.1", async () => {
  try {
    let token = "";
    async function post(path, body) {
      const res = await fetch(
        "http://127.0.0.1:" + server.address().port + "/api/" + path,
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
      );
      assert.equal(res.status, 200);
      return path === "chat"
        ? (await res.text())
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line))
        : res.json();
    }
    token = (
      await post("eval/token", {
        city: "Bengaluru",
        diet: "veg",
        budget: 500,
        allergens: ["peanut"],
      })
    ).token;
    let chat = (text) => post("chat", { text, ai: true });
    let results = await chat(
      "Teen sau ke andar teekha veg khana dikhao, no peanuts, 30 min me",
    );
    let search = results.find((x) => x.tool === "search_restaurants");
    assert.ok(search);
    console.log(search.args);
    assert.ok(
      search.args.max_price <= 300 &&
        search.args.max_eta <= 30 &&
        search.args.min_spice >= 4,
    );
    let options = results.find((v) => v.options).options;
    assert.ok(options.length);
    assert.equal((await post("tools/view_cart", {})).total, 0);
    assert.ok(!(await chat("yes")).some((v) => v.tool === "place_order"));
    assert.ok(
      (await chat(options[0].command)).some((v) => v.tool === "preview_order"),
    );
    let cart = await post("tools/view_cart", {});
    assert.ok(
      cart.total <= 300 &&
        cart.items.every(
          (i) => i.veg_type === "veg" && !i.allergens.includes("peanut"),
        ),
    );
    assert.ok((await chat("haan")).some((v) => v.tool === "place_order"));
    console.log("Groq search, selection, preview and explicit approval passed");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
