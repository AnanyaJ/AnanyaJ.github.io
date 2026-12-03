# Plantnight MCP connector

Plantnight as a connector for Claude and other AI apps that support MCP. People answer the questionnaire in conversation, get their plan, check in weekly and add next changes, with the same rules as the [browser version](../kind-eating-questionnaire/) (it imports `score.js` and `backup.js` from there).

- **Endpoint:** `https://plantnight.<account>.workers.dev/mcp` (Streamable HTTP, JSON responses, stateless).
- **Tools:** `get_questionnaire`, `recommend_plan`, `adjust_plan`, `check_in`, `next_change`, `progress`, `explain`. Prompts: Start Plantnight, Weekly check-in, What should I order? Resources: `plantnight://method`, `plantnight://questionnaire`, `plantnight://guidelines`.
- **State:** none on the server. Each tool returns a `plan_code`, which is the browser version's progress code, so `#restore=<code>` opens the same plan on the web page and a web progress link works as a plan code. The code is compressed, not encrypted.
- **Interactive view (optional):** `ui://plantnight/app` (MCP Apps, spec 2026-01-26) draws the plan card, check-in form and feedback, next-change steps and progress, and calls the tools itself. Apps without MCP Apps get the same results as text.
- **Rate limit:** 60 requests a minute per IP (`[[ratelimits]] PER_IP` in `wrangler.toml`), approximate and per Cloudflare location.
- **Shared rules:** the scoring, change, check-in and next-change rules (including the check-in feedback wording) live in `kind-eating-questionnaire/score.js`, used by both this connector and the web page.
- **No dependencies.** The MCP handler is hand-written, so there is nothing to install.

## Test

```
node --test plantnight-mcp/test/*.test.mjs
```

## Deploy

Either connect this repo in the Cloudflare dashboard (Workers & Pages → Create → Import a repository, root directory `plantnight-mcp`, deploy command `npx wrangler deploy`), or run `npx wrangler deploy` from this folder after `npx wrangler login`.

Then add the `/mcp` URL in Claude as a custom connector. It isn't listed in any connector directory. Once you have the URL, set `CONNECTOR_URL` in `kind-eating-questionnaire/app.js` so the web page's "Continue in Claude" section says how to add it.
