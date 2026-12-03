# Plantnight MCP connector

Plantnight as a connector for Claude and other AI apps that support MCP. People answer the questionnaire in conversation, get their plan, check in weekly and add next changes, with the same rules as the [browser version](../kind-eating-questionnaire/) (it imports `score.js` and `backup.js` from there).

- **Endpoint:** `https://plantnight.<account>.workers.dev/mcp` (Streamable HTTP, JSON responses, stateless).
- **Tools:** `get_questionnaire`, `recommend_plan`, `adjust_plan`, `check_in`, `next_change`, `progress`, `explain`. Prompts: Start Plantnight, Weekly check-in, What should I order? Resources: `plantnight://method`, `plantnight://questionnaire`, `plantnight://guidelines`.
- **State:** none on the server. Each tool returns a `plan_code`, which is the browser version's progress code, so `#restore=<code>` opens the same plan on the web page and a web progress link works as a plan code. The code is compressed, not encrypted.
- **No dependencies.** The MCP handler is hand-written, so there is nothing to install.

## Test

```
node --test plantnight-mcp/test/*.test.mjs
```

## Deploy

Either connect this repo in the Cloudflare dashboard (Workers & Pages → Create → Import a repository, root directory `plantnight-mcp`, deploy command `npx wrangler deploy`), or run `npx wrangler deploy` from this folder after `npx wrangler login`.

Then add the `/mcp` URL in Claude as a custom connector. It isn't listed in any connector directory.
