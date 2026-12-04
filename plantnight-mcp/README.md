# Plantnight MCP connector

Plantnight as a connector for Claude and other AI apps that support MCP. People answer the questionnaire in conversation, get their plan, check in weekly and add next changes, with the same rules as the [browser version](../kind-eating-questionnaire/) (it imports `score.js` and `backup.js` from there).

- **Endpoint:** `https://plantnight.ananyaj74-ai.workers.dev/mcp` (Streamable HTTP, JSON responses, stateless).
- **Tools:** `get_questionnaire`, `recommend_plan`, `adjust_plan`, `check_in`, `next_change`, `progress`, `explain`. Prompts: Start Plantnight, Weekly check-in, What should I order? Resources: `plantnight://method`, `plantnight://questionnaire`, `plantnight://guidelines`.
- **State:** none on the server. Each tool returns a `plan_code`, which is the browser version's progress code, so `#restore=<code>` opens the same plan on the web page and a web progress link works as a plan code. The code is compressed, not encrypted.
- **Interactive view (optional):** `ui://plantnight/app` (MCP Apps, spec 2026-01-26) draws the questionnaire as a form (tap-to-answer choices, one section at a time, with the browser version's conditions; submitting calls `recommend_plan`), the plan card, check-in form and feedback, next-change steps and progress, and calls the tools itself. Apps without MCP Apps get the same results as text.
- **Rate limit:** 60 requests a minute per IP (`[[ratelimits]] PER_IP` in `wrangler.toml`), approximate and per Cloudflare location.
- **Usage counts:** anonymous, in Workers Analytics Engine (`[[analytics_engine_datasets]] USAGE`, dataset `plantnight_usage`). One data point per connection or tool call: `blob1` event (`connect` or `tool`), `blob2` the app's self-reported name or the tool's name, `blob3` outcome (`ok`, `input_error`, `error`), `blob4` country. No answers, plan codes or IP addresses, and nothing links two calls. Kept 3 months.
- **Old plan codes keep working.** When the saved format changes, raise `BACKUP_VERSION` in `backup.js` and add an upgrade from the previous version to `UPGRADES`; every older code is upgraded step by step. Only codes from a newer version are refused, with a message.
- **Shared rules:** the scoring, change, check-in and next-change rules (including the check-in feedback wording) live in `kind-eating-questionnaire/score.js`, used by both this connector and the web page.
- **No dependencies.** The MCP handler is hand-written, so there is nothing to install.

## Test

```
node --test plantnight-mcp/test/*.test.mjs
```

## Deploy

Either connect this repo in the Cloudflare dashboard (Workers & Pages → Create → Import a repository, root directory `plantnight-mcp`, deploy command `npx wrangler deploy`), or run `npx wrangler deploy` from this folder after `npx wrangler login`.

Then add the `/mcp` URL in Claude as a custom connector. It isn't listed in any connector directory. `CONNECTOR_URL` in `kind-eating-questionnaire/app.js` holds this URL so the web page's "Continue in Claude" section says how to add it.

## Usage

Cloudflare's Worker metrics page shows request counts, errors and timing. For which tools and apps are used, query the `plantnight_usage` dataset with the [Analytics Engine SQL API](https://developers.cloudflare.com/analytics/analytics-engine/sql-api/) (an API token with Account Analytics Read) or a Grafana dashboard. Data points can be sampled, so count with `SUM(_sample_interval)`:

```sql
SELECT blob1 AS event, blob2 AS name, blob3 AS outcome, SUM(_sample_interval) AS n
FROM plantnight_usage
WHERE timestamp > NOW() - INTERVAL '7' DAY
GROUP BY event, name, outcome
ORDER BY n DESC
```

`connect` rows count conversations by app (Claude, ChatGPT and others name themselves when they connect); `tool` rows count plans started (`recommend_plan`), check-ins, next changes and so on. Tool calls made from the interactive view are counted too.
