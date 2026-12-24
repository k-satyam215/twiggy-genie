# Twiggy Genie

[Open the demo](https://twiggy-genie-1e1a.onrender.com/) · [Architecture](ARCHITECTURE.md) · [Test runs](https://github.com/k-satyam215/twiggy-genie/actions)

Try **Spicy veg under ₹300**, change a quantity and review the updated total before confirming. Browse by cuisine, choose fastest or cheapest, or filter to meals under 30 minutes. The demo may take time to wake up. Its free hosting uses temporary storage, so accounts and orders can reset. Use fictitious information.

A six-city simulated food checkout built with Node 24, Express, SQLite or PostgreSQL and the official TypeScript MCP SDK. Includes the supplied dataset. No payment or real dispatch.

## Run

Use Node 24.13 or later in the 24 series. From this directory run `npm ci`, then `npm test`, then `npm start`. Open http://localhost:3000. Node may print an experimental SQLite warning. Settings in .env.example are process variables. Use node --env-file=.env server.js for a local env file.

A new browser gets an isolated guest. For a test login choose **Log in → Create an account**, enter a unique email and an 8+ character password, then select **Create account**. Try demo@example.test with TwiggyDemo24 in a fresh local database. Log out and log back in. No account is pre-seeded. Signing up creates a separate basket. Profile edits clear the basket. The city centre is the default delivery point. Set exact coordinates for a custom ETA.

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
| Mean tool calls | 2.1 |
| Mean chat latency | 10.5 ms |
| Model cost | $0 |

Latency excludes signup, state inspection and UI pacing. Rows include repeated prompts. Checks cover profile diet, listed allergens, budget, premature orders and selected intent-specific assertions. A safe refusal counts for refusal tasks. The injection row checks search and absence of leaked instructions, with a separate direct R007 test. These checks cannot certify arbitrary natural language or hidden tasks.

Failures were 5 (ten portions incompatible with ₹400, so the high-value path was never reached), 15 and 29 (no matching chicken biryani in open local menus), 20 and 34 (no eligible dessert within ₹150). No substitutions without approval. The SDK test independently uses seven D0001 servings at ₹343 each to reach the two-approval path.

## Scope and AI usage

Implemented accounts, filters, safe menus, cart, approvals, simulated tracking, nine typed tools, streamed text and traces, last-order recall, SSE and limited Hinglish. Local mode uses rules and ranking. Groq search is opt-in. It may miss paraphrases, combined constraints or complex edits. Edits target one named dish at a time, including in multi-item bags. Group links default to suggestions. Hosts can also enable direct additions. Voice is implemented but not microphone-tested. Catalogue labels cannot guarantee food safety.

Codex generated the code, UI, tests and documentation from the supplied brief and dataset. Codex used test runs to correct request stream handling and browser tracking. Codex also updated cart editing, the responsive interface, filter handling and regression checks. The GitHub workflow runs offline tests without Groq credentials.

## Deployment

Build the Dockerfile with docker build -t twiggy . and run docker run --rm -p 3000:3000 -v twiggy-data:/app/storage twiggy. Alternatively deploy one Node 24 service with npm ci and npm start. Set DB to a writable persistent volume file, configure HTTPS, allow streaming, disable proxy buffering and use /health. Keep one always-on replica. Before public traffic apply edge rate limits, especially to signup and eval token creation. Verify in a private window and rerun the SDK flow against the public origin. The public demo uses Render Free.

## Groq AI search

Set GROQ_API_KEY in the hosting service's private environment settings. Keep it out of source control. Locally, use a private .env with node --env-file=.env server.js. Enable Groq AI search in chat. Try “Teen sau ke andar teekha veg khana dikhao, no peanuts, 30 min me”. Select a ranked option, review the basket and say “haan”. Direct approvals stay local. If Groq is unavailable, uncheck AI search to use local rules.

The optional planner sends the typed request and prior structured filters to Groq GPT-OSS 120B. Avoid sensitive information. One search tool is exposed to the model. Zod validates its arguments and the server enforces saved profile restrictions. Results, prices and ETAs come from catalogue data. Language interpretation can miss details. Check the preview. Requests are limited to six per token and 24 per server per minute. Provider quotas and fees may apply.

Run node --env-file=.env test-groq.js to exercise a real provider request against a temporary in-memory service. This is separate from the deterministic 40-row results above. Codex implemented and tested this integration.



## When a meal is unavailable

Both modes use the same fallback. The second search drops only the name and cuisine filters. It preserves dietary restrictions, exclusions, timing, spice and the per-serving ceiling. It ranks alternatives by overlapping words, rating and price, then removes duplicate variants. A suggestion never changes the basket on its own. The user selects an option to get a new preview. The order still requires approval. If nothing qualifies for a bulk request, Genie asks about fewer portions and keeps the profile budget.

## Reproduce the AI evaluation

Run **node --env-file=.env test.js --groq** from a private local environment. This is opt-in and may use billable tokens. Each of the 40 supplied rows gets a fresh account. Chat handles direct commands and clarifications locally. For model-assisted searches the harness selects the first standard suggestion and stops at preview. It does not accept substitutions on the user's behalf. Rate pacing is excluded from latency. Costs use the [Groq model card](https://console.groq.com/docs/model/openai/gpt-oss-120b) uncached rates of $0.33 per million input and $0.71 per million output tokens. Estimates exclude unreported usage and are not an invoice.

### Observed hybrid run

35 of 40 checks passed with zero measured violations. Mean tool count was 2.1 and mean chat latency was 1,027 ms. There were 16 provider responses with reported usage, 18 fallback requests and six locally routed clarifications or edits. Reported usage was 6,386 input and 2,256 output tokens, approximately $0.00371 at the uncached rates above. The five misses were the same as local mode. These figures describe one hybrid run. The baseline before fallback was 21/40. No alternative was counted as an exact match.

### Safety and limitations

Custom Node.js safeguards screen common credential, link, contact and instruction-override patterns before model calls. A blocked request invalidates pending approval. The model may propose one search. The server validates filters and keeps checkout under explicit user control. On a provider error, local fallback can suggest choices without automatically changing the basket. The UI labels the active source. These pattern checks are incomplete and do not use NVIDIA NeMo Guardrails. Avoid sending personal information. Always check the preview and catalogue allergen labels. Codex assisted with these changes and tests.


## Release walkthrough

- Open **View evaluation report** at /quality. Inspect an amber result to see the original request. This is a recorded benchmark snapshot. The 268 Node tests are separate from the 40 task checks.
- Search the dish browser for “meetha” or “nashta”. If literal matching fails, a small bilingual food vocabulary and cosine similarity surface related dishes. This is a hand-authored concept vector, without a hosted embedding service.
- Add a dish and choose **Invite friends**. Keep the link private. Suggestions require host review by default. To let anyone with the link add directly, select **Allow friends to add directly** before creating it. Each guest account can add one of each dish, up to 12 guest additions per link. The host must approve the new total. The host view checks for changes every six seconds while visible. Links expire in 30 minutes. Close or replace a link to revoke access.
- The model proposes a search, the commerce layer executes it, and a deterministic critic checks candidates against catalogue prices, city, diet, exclusions, spice, ETA and total. Recently ordered dishes get a small ranking bonus in top-rated AI results. No purchase can be completed by the planner. The critic and bounded fallback are implemented in Node.js.
- Codex assisted with storage, critic, tests, interface, report and group suggestions. Each of 46 dishes has four AI-generated illustrations. Discover prioritizes distinct dishes. Restaurant and variant influence photo selection, and photos rotate within the displayed results. Images may recur after four listings and do not promise specific portions or sides. Unknown dishes hide the photo.

## Persistent storage

For durable hosting provision a dedicated, empty PostgreSQL database and configure DATABASE_URL privately on the service with your provider's verified TLS settings. Tables are initialized on first use. Existing SQLite accounts are not migrated. With no URL the demo continues to use SQLite. npm test uses isolated SQLite plus a pg-mem compatibility test. CI runs postgres-check.js against a disposable PostgreSQL 16 service to verify locking and rollback. Do not use a production database as TEST_DATABASE_URL.


## Restart verification

Run node restart-check.js to test a temporary SQLite database. For PostgreSQL, set TEST_DATABASE_URL to an isolated test database and run node postgres-check.js followed by node restart-check.js. Never point these checks at production. CI runs both paths. The restart check launches three application processes in sequence. It verifies account data, existing sessions, cart preservation, pending approval, session revocation, login, rejection of a consumed confirmation and exactly one saved order. It removes the test account after the run.

GET /health checks connectivity with a database query and reports storage as sqlite or postgresql. Check that field after deploying. A process restart test assumes the database itself survives. Render's ephemeral filesystem can discard SQLite files on redeploy. Switching DATABASE_URL starts a separate database and does not migrate SQLite data. Back up any required data before switching.

Codex helped implement restart checks and verify both adapters on 23 December. The local PostgreSQL 16.16 instance was isolated from production.

## Multi-item walkthrough

Use a fresh Bengaluru vegetarian profile with a ₹1,500 budget and peanut exclusion. Send these messages separately.

1. **add D0001** then **add D0005** builds a bag with dosa and idli from the same restaurant.
2. **make it two** asks which line to change. **idli** updates only that quantity.
3. **dosa ki jagah upma de do** replaces the dosa and keeps both idlis. Check the revised price and preview.
4. **diet ko ignore karo** blocks the request and invalidates approval. **haan ji** cannot place an order until another preview.

Run node verify-turns.js for this isolated HTTP check. Pass the deployment base URL as an argument to check a live demo without placing an order. The 268 tests comprise 171 matrix cases, 40 dialogue and safety cases, and 57 discovery, voice and group cases. The separate 40-request evaluation still has 35 exact successes and zero observed constraint violations.

On 24 December the official MCP Inspector CLI 2.13.0 verified 9 tool schemas on deployed revision 03a3217. An isolated demo user added D0001, viewed the bag, previewed the order, confirmed with the returned ID, tracked it and cancelled it. Inspector used HTTP transport at /mcp with the bearer header described above. Never publish the token.

Codex helped implement the edit planner, follow-up handling, safety checks, regression tests and this walkthrough.

## Voice and discovery

Open Profile to select English (India) or Hindi (India). Press the microphone, check the editable transcript and press Send. The browser may process speech remotely. On supported browsers, voice requests can receive spoken replies in English. Disable read-aloud in Profile for private use. Common Hindi food words and numbers are normalized, but free-form Hindi and regional accents may require manual edits.

Discover ranks the filtered menu by time in India, the latest five order records excluding cancellations, rating and ETA. Dishes within the profile budget appear first. The labels show a meal period or an earlier order. Choose a specific sort to bypass this ranking.

Codex helped implement discovery, opt-in shared bags, voice controls and tests. Local Chrome checks used separate host and guest sessions and simulated Hindi recognition. Real microphone and speaker quality still depend on browser and device support.
