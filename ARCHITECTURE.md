# How an order works

```text
Browser ── /api/chat ── Genie ──────────┐
REST ───── /api/tools/{name} ───────────┼── commerce.run ── catalogue JSON
MCP ────── /mcp ── SDK + Zod ───────────┘       │
                                                ▼
Browser ◀── /api/events ◀── status(clock) ◀── PostgreSQL or SQLite
```

## Data and trust

Users have a random ID, unique optional email, scrypt digest salted with the random ID, and a JSON aggregate containing profile, basket, pending approval, chat context and order snapshots. Sessions map a token digest to one user and expiry. Request identity comes from that lookup. Callers cannot pass a user ID. The browser keeps a bearer token in local storage, so an XSS would expose it. Messages render through textContent. Restaurant descriptions never enter tools or chat.

All three entry points execute the same synchronous schema-validated functions. Genie avoids a loopback HTTP trip. The SDK transport is stateless. The server reads the latest user state, applies a synchronous operation, and saves only on success. PostgreSQL locks the user row with SELECT FOR UPDATE for the transaction. SQLite uses BEGIN IMMEDIATE. Failed writes roll back. Large order histories would benefit from normalized tables and pagination.

## Decision path

An exact affirmative reply requires a preview from this chat. Other turns clear chat readiness. Missing dish context triggers a question. Recognized requests become filters, then open restaurants and eligible dishes are ranked by rating and price. A swap lowers the spice ceiling. Travel uses a local planar distance approximation and 20 km/h. The slowest dish determines a single-restaurant basket ETA. The simulator advances every 15 seconds independently of the displayed estimate. SSE samples once per second.

A random preview ID is stored only in the authenticated aggregate for five minutes. Basket and profile changes invalidate it. Placement rechecks the basket, consumes approval and stores an immutable item snapshot. Above ₹2,000 the first call only records a challenge. A second flagged call completes the order. The server can enforce sequence and expiry but an external MCP client is responsible for asking a human.

## Walkthrough practice

1. Show a guest meal and trace, then explain the difference between chat, REST and MCP.
2. Trace D0001 through menu, price lookup, cart validation and preview.
3. Demonstrate failed confirmation reuse and cross-user tracking in test.js.
4. Explain why intent 5 stays rejected and how the independent high-value test covers the missing branch.
5. Discuss the missing local dishes. A future version could offer nearby cuisine alternatives and wait for consent. For broader language coverage add a structured language model planner behind the same validators.

## Optional planner
Chat → Groq tool call → validated search filters → local catalogue → ranked choices → user selection → server preview → explicit approval. No model-generated checkout commands are executed. The server checks for state changes after the network call and rejects stale choices.

## Failure handling and trust boundaries

The chat endpoint screens text before external processing. Only a single search tool is accepted from the model. A strict Zod schema rejects extra fields. Local checks validate numeric ranges and explicit quantity. A failed planner can use a local parser on a copy of the user state. Only the selected suggestion can change the real basket. A new search clears prior choices. A blocked message also invalidates pending checkout. Unavailable meals trigger a separately labelled alternative search with diet, allergen, price, timing and spice constraints preserved.

Text screening is heuristic. The authoritative controls are authenticated state, catalogue lookups, independent server-side filtering, preview expiry and single-use confirmation. The model never receives checkout tokens. Tests simulate a provider outage, blocked instructions, stale approval, a rejected extra tool field and an unavailable meal.

## Storage, suggestions and ranking

storage.js uses SQLite BEGIN IMMEDIATE or PostgreSQL SELECT FOR UPDATE inside a transaction. A state change is committed only after its synchronous callback succeeds. The planner runs outside this lock and checks for intervening state changes. PostgreSQL uses a separate pooled connection per transaction. The earlier single-process storage discussion applies to SQLite.

Group links use a random capability in the URL fragment. Only its digest is stored with the host. All guests need their own session. Suggestions validate a draft. In direct mode, the host transaction checks the link, expiry, restaurant, host constraints and per-guest dish key before committing the addition and invalidating approval. The guest menu is checked against their profile first. The response contains no host profile or cart. Only the host can preview and confirm the updated order.

concepts.js maps food terms to binary vectors. retrieval.js ranks alternatives and checks suggestions independently of model text. The evaluation page shows a historical snapshot and must be updated after changing the benchmark.

## Editing one line

The shared parser in edits.js normalizes known Hinglish expressions and recognizes quantity, removal and swap requests before optional Groq search. These edits run in the per-user transaction. An ambiguous target stores the proposed change, a list of dish IDs and quantities, and a two-minute deadline. A matching dish name or ID in the next turn resolves the question. Duplicate names can be disambiguated by ID.

For swaps, subtract the untouched lines from the spending limit and divide the remainder by the old quantity. Search the catalogue and restrict candidates to the same restaurant if other items remain. The retrieval critic checks price, diet, labelled allergens, ETA and spice. The commerce tool validates a draft before changing the saved bag. Failed swaps leave the items in place. Any successful change needs a new preview. The planner handles one target per turn and asks for clarification on ambiguous edits.

## Discovery and voice

The browser ranks dishes already returned by the authenticated search. It computes each score once and keeps explicit search and sort controls independent. Meal periods use India time. Breakfast starts at 05:00, lunch at 11:00, snacks at 16:00, dinner at 18:00 and late night at midnight. The order history supplies only a preference signal. Prices and authorization come from the server.

Speech recognition fills an editable draft. Only an explicit Send action submits the text to the existing chat route, which applies the same checks as typed requests.
