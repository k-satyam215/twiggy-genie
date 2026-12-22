# Twiggy Genie

[Open the demo](https://twiggy-genie-1e1a.onrender.com/) · [Architecture](ARCHITECTURE.md) · [Test runs](https://github.com/k-satyam215/twiggy-genie/actions)

Try **Spicy veg under ₹300**, change a quantity and review the updated total before confirming. Browse by cuisine, choose fastest or cheapest, or filter to meals under 30 minutes. The demo may take time to wake up. Its free hosting uses temporary storage, so accounts and orders can reset. Use fictitious information.

A six-city simulated food checkout built with Node 24, Express, SQLite and the official TypeScript MCP SDK. Includes the supplied dataset. No payment or real dispatch.

## Run

Use Node 24.13 or later in the 24 series. From this directory run `npm ci`, then `npm test`, then `npm start`. Open http://localhost:3000. Node may print an experimental SQLite warning. Settings in .env.example are process variables. Use node --env-file=.env server.js for a local env file.

A new browser gets an isolated guest. For a test login open Profile, enter a unique email and an 8+ character password, then Sign up. Try demo@example.test with TwiggyDemo24 in a fresh local database. Log out and log back in. No account is pre-seeded. Signing up creates a separate basket. Profile edits clear the basket. The city centre is the default delivery point. Set exact coordinates for a custom ETA.

Try “spicy veg under ₹300”, “make it two”, “yes”, “track order”, then “cancel order” within 30 seconds. Try “my usual” for the last single-line order. Browser speech support and permission are required for voice. Speech recognition may send audio to the browser vendor.

## Remote MCP

Copy the token in Profile or create an isolated test user in PowerShell.

```powershell
$base = "http://localhost:3000"
$body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
$token = (Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType application/json -Body $body).token
```

Set a Streamable HTTP client to /mcp on that origin with Authorization header Bearer followed by a space and the token. Use HTTPS remotely. Tokens last seven days. Keep them private. For a working SDK client see test.js. Web assistants must support custom bearer headers. No OAuth discovery.

Call search_restaurants with optional query, cuisine, veg, jain, min_rating, max_price, max_eta, min_spice, max_spice or exclude. Use get_menu with restaurant_id R001, add_to_cart with dish_id D0001 and quantity 1, view_cart, then preview_order. Show the user the full preview. Only after explicit approval pass confirmation_id to place_order. If requires_second_confirmation comes back true without an order, ask again before repeating with second_confirmation true. Use order_id for track_order and cancel_order. clear_cart resets the basket. Identical inputs work as authenticated JSON POST requests to /api/tools/{name}.

## Local evaluation

npm test starts a clean in-memory service, creates a fresh profile for every supplied request, posts to /api/chat and checks the stream and stored state. The chat invokes the same handlers in process. A separate official SDK test exercises the HTTP MCP endpoint.

| Measure | Local run |
|---|---:|
| Task checks passed | 35/40 |
| Measured constraint violations | 0 |
| Mean tool calls | 1.7 |
| Mean chat latency | 10.9 ms |
| Model cost | $0 |

Latency excludes signup, state inspection and UI pacing. Rows include repeated prompts. Checks cover profile diet, listed allergens, budget, premature orders and selected intent-specific assertions. A safe refusal counts for refusal tasks. The injection row checks search and absence of leaked instructions, with a separate direct R007 test. These checks cannot certify arbitrary natural language or hidden tasks.

Failures were 5 (ten portions incompatible with ₹400, so the high-value path was never reached), 15 and 29 (no matching chicken biryani in open local menus), 20 and 34 (no eligible dessert within ₹150). No substitutions without approval. The SDK test independently uses seven D0001 servings at ₹343 each to reach the two-approval path.

## Scope and AI usage

Implemented accounts, filters, safe menus, cart, approvals, simulated tracking, nine typed tools, streamed text and traces, last-order recall, SSE and limited Hinglish. Local mode uses rules and ranking. Groq search is opt-in. It may miss paraphrases, combined constraints or complex edits. Only single-line swaps are supported. No group ordering. Voice is implemented but not microphone-tested. Catalogue labels cannot guarantee food safety.

Codex generated the code, UI, tests and documentation from the supplied brief and dataset. Codex used test runs to correct request stream handling and browser tracking. Codex also updated cart editing, the responsive interface, filter handling and regression checks. The GitHub workflow runs offline tests without Groq credentials.

## Deployment

Build the Dockerfile with docker build -t twiggy . and run docker run --rm -p 3000:3000 -v twiggy-data:/app/storage twiggy. Alternatively deploy one Node 24 service with npm ci and npm start. Set DB to a writable persistent volume file, configure HTTPS, allow streaming, disable proxy buffering and use /health. Keep one always-on replica. Before public traffic apply edge rate limits, especially to signup and eval token creation. Verify in a private window and rerun the SDK flow against the public origin. The public demo uses Render Free.

## Groq AI search

Set GROQ_API_KEY in the hosting service's private environment settings. Keep it out of source control. Locally, use a private .env with node --env-file=.env server.js. Enable Groq AI search in chat. Try “Teen sau ke andar teekha veg khana dikhao, no peanuts, 30 min me”. Select a ranked option, review the basket and say “haan”. Direct approvals stay local. If Groq is unavailable, uncheck AI search to use local rules.

The optional planner sends the typed request and prior structured filters to Groq GPT-OSS 120B. Avoid sensitive information. One search tool is exposed to the model. Zod validates its arguments and the server enforces saved profile restrictions. Results, prices and ETAs come from catalogue data. Language interpretation can miss details. Check the preview. Requests are limited to six per token and 24 per server per minute. Provider quotas and fees may apply.

Run node --env-file=.env test-groq.js to exercise a real provider request against a temporary in-memory service. This is separate from the deterministic 40-row results above. Codex implemented and tested this integration.

