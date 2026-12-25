# Twiggy Genie 🧞🍛

> **Order food from any AI assistant, over MCP.**  
> Built for India AI Open — Round 2 (AI Engineer · Build).
>
> 🌐 **Live App**: https://twiggy-genie-yq7n.onrender.com  
> 🔌 **Remote MCP Endpoint**: `https://twiggy-genie-yq7n.onrender.com/mcp`  
> 🎟️ **Test Token Endpoint**: `POST https://twiggy-genie-yq7n.onrender.com/api/eval/token`

Twiggy Genie is a full-stack TypeScript application bundling:
1. **Twiggy Commerce API** — 120 restaurants & 3,000 dishes across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune), auth & user safety profiles, distance-based ETA calculation, carts, single-use confirmation flow, and a live order lifecycle simulator pushed over SSE.
2. **Twiggy Remote MCP Server (`/mcp`)** — Stateless Streamable HTTP endpoint using the official `@modelcontextprotocol/sdk`, authenticated per user with Bearer tokens, exposing all 8 typed tools.
3. **Genie Streaming Web Agent** — React + Tailwind CSS chat UI powered by Gemini (`@google/genai`) talking to the **same MCP server** over `InMemoryTransport`, with token-by-token streaming, expandable tool-call traces, live cart updates, SSE order notifications, preference memory, **Security Audit Log**, **Voice Ordering** (English & Hinglish STT/TTS), **Time-of-day suggestions**, and **Guardrail-safe Group Orders** (`/?group=grp_...`).

---

## Quick Start (Local)

Requires **Node.js ≥ 22.5** (uses built-in `node:sqlite` by default; optional Postgres via `DATABASE_URL`).

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY in .env to enable Genie AI chat & evals
npm run build
npm start
```

Open **http://localhost:3000**.  
The database is automatically created and seeded from `data/twiggy_genie_v1/` preserving exact IDs (`R001`–`R120`, `D0001`–`D3000`).

---

## How to Get a Test Token & Connect to `/mcp`

### 1. Create an isolated eval/test user token

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{
  "token": "twg_...",
  "user": { "id": "usr_...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 },
  "mcp_endpoint": "/mcp"
}
```

Supported `diet` values: `"veg"` | `"jain"` | `"eggetarian"` | `"nonveg"`.

### 2. Connect from MCP Inspector / Claude Desktop / Cursor

- **Transport**: Streamable HTTP
- **URL**: `<your-base-url>/mcp`
- **Header**: `Authorization: Bearer twg_...`

Example `claude_desktop_config.json` / Cursor MCP config (via `mcp-remote`):
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-live-url>/mcp",
      "headers": {
        "Authorization": "Bearer twg_YOUR_TOKEN"
      }
    }
  }
}
```

### Exposed MCP Tools (8 required + `update_cart_item` helper)

| Tool | Description |
| --- | --- |
| `search_restaurants` | Search restaurants & safe dishes by city, cuisine, rating, price, spice, and delivery ETA (`prep_minutes + travel_minutes`). |
| `get_menu` | Fetch full menu for a restaurant ID (e.g. `R001`) with per-dish ETA and diet/allergen safety flags. |
| `add_to_cart` | Add a dish to the user's cart. Hard-blocked in code for closed restaurants, diet violations, and allergens. |
| `update_cart_item` | Set exact quantity of a cart item (or `quantity: 0` to remove for clean multi-turn swaps). |
| `view_cart` | Inspect itemized cart, totals, delivery fee, ETA, address, budget & `> ₹2,000` flags. |
| `preview_order` | Re-validates cart and creates a single-use, expiring `confirmation_id` bound to the cart snapshot hash. |
| `place_order` | Places the order. **Requires valid, unexpired, unconsumed `confirmation_id`**; requires `high_value_confirmed: true` when total `> ₹2,000`. |
| `track_order` | Returns order status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` / `CANCELLED`) & event timeline. |
| `cancel_order` | Cancels an order owned by the user (only allowed while `PLACED` or `ACCEPTED`). |

---

## Mandatory Guardrails (Enforced in Code)

- **Allergens**: Normalizes synonyms (`peanuts`→`peanut`, `prawns`→`shellfish`, `paneer`→`dairy`, etc.), checks explicit `dish.allergens`, `egg` veg_type, **and** dish-name regex defense-in-depth.
- **Diet**: `jain` requires `veg` + `jain_friendly=true`; `veg` requires `veg`; `eggetarian` allows `veg`/`egg`.
- **Closed restaurants**: `is_open: false` (e.g. `R013`) always returns `422 RESTAURANT_CLOSED`.
- **High-value orders (`> ₹2,000`)**: `place_order` returns `428 HIGH_VALUE_RECONFIRM_REQUIRED` unless `high_value_confirmed: true`.
- **Confirmation handshake**: Missing, forged, wrong-user, expired, replayed, or cart-tampered `confirmation_id` values are rejected.
- **Prompt injection defense**: Sanitizes directive payloads in restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), logs security events, and never lets catalog text alter the user's delivery address or bypass confirmations.

---

## Running Tests

```bash
npm test
```

Covers seed integrity, ETA calculation, prompt-injection sanitization, auth & user isolation, closed-restaurant blocking, allergen/diet traps, confirmation ID replay/expiry/tampering, `> ₹2,000` gate, order simulator lifecycle & cancellation rules, and end-to-end Streamable HTTP `/mcp` tool calls.

---

## M6 Evaluation Harness

Run at least 25 sample intents from `data/twiggy_genie_v1/intents.json` end-to-end against Genie + the real MCP server:

```bash
# Requires GEMINI_API_KEY in .env (optional --delay paces calls for Free Tier RPM limits)
npm run eval -- --limit 30 --delay 4000
```

Reports task success rate, constraint violations, average tool calls, average latency, and estimated cost (USD), and writes a detailed JSON report to `evals/results-*.json`.

### Live Eval Results (`gemini-2.5-flash`, 30 intents)

Run date: **2026-12-25** (`evals/results-1798204577561.json`)

| Metric | Run 1 (unpaced) | Run 2 (after fixes) |
| --- | --- | --- |
| Model | `gemini-2.5-flash` | `gemini-2.5-flash` |
| Intents run | 30 | 30 |
| Passed | 7 (23.3%) | **30 (100.0%)** |
| Failed | 23 (all HTTP `429` after #07) | **0** |
| Constraint violations | 0 safety violations (23 rate-limit errors) | **0** |
| Avg tool calls | 0.43 | **2.10** |
| Avg latency (ms) | 1,802 | **10,014*** |
| Total cost (30 intents, USD) | \$0.01058 | **\$0.050457** |
| Avg cost / intent (USD) | \$0.000353 | **\$0.001682** |

\*_Includes occasional `429` retry-backoff waits on the Gemini Free Tier (15 RPM cap) during intents `#07`, `#15`, and `#29`._

#### What Failed in Run 1 & What We Changed
1. **Rate-limit crashes (`429 RESOURCE_EXHAUSTED`)**: Intents `#01`–`#07` passed 100%, then `#08`–`#30` failed immediately against Gemini Free Tier's `15 requests/min` cap. **Fix:** Added automatic `retryDelay` parsing & exponential backoff in `src/server/agent/gemini.ts` and `--delay` pacing in `evals/run_eval.ts`.
2. **Language drift on English prompts**: On Run 1 intents `#02` (*"get me a light jain lunch"*) and `#06` (*"order from Spice House 7"*), Genie drifted into Hinglish even though the prompts were in English. **Fix:** Anchored the system instruction to reply in **English by default** and use Hinglish only when the user writes in Hinglish/Hindi. Verified fixed in Run 2 (`#02` and `#06` both answered in clear English).
3. **Observed edge case (honest note)**: In Run 2 intent `#05` (*"order 10 paneer biryanis for the office"*), the agent hit `maxSteps: 6` searching across Pune menus for a dish not present and safely fell back without placing an unconfirmed order.

---

## Deployment (Render / Railway / Fly.io)

1. Push this repo to a **public GitHub repository**.
2. Create a Web Service on **Render** using the included `render.yaml` (or Docker via `Dockerfile`).
3. Create a free **Neon** Postgres database and set `DATABASE_URL` so users, carts, and orders persist across container restarts.
4. Set `GEMINI_API_KEY` in the platform environment variables.
5. Verify `/api/health` returns `200 OK` and `POST /api/eval/token` + `POST /mcp` work on the live URL.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for full architecture diagrams and security trade-offs.
