# Sprig MCP connector

Sprig as a connector for Claude and other AI apps that support MCP. People answer the questionnaire in conversation, get their plan, check in weekly and add next changes, with the same rules as the [browser version](../sprig/) (it imports `score.js` and `backup.js` from there).

- **Endpoint:** `https://sprigforward.com/mcp` (Streamable HTTP, JSON responses, stateless).
- **Tools:** `get_questionnaire`, `recommend_plan`, `adjust_plan`, `check_in`, `next_change`, `progress`, `explain`. Prompts: Start Sprig, Weekly check-in, What should I order? Resources: `sprig://method`, `sprig://questionnaire`, `sprig://guidelines` (the older `fortnight://` and `plantnight://` addresses still work).
- **State:** none on the server. Each tool returns a `plan_code`, which is the browser version's progress code, so `#restore=<code>` opens the same plan on the web page and a web progress link works as a plan code. The code is compressed, not encrypted.
- **Short questionnaire (default):** `get_questionnaire` returns the core questions (a1, d1, d2, c2 and a2 for the top 3 foods, which of 8 plant foods they like and which aren't for them, where they eat besides home, what might get in the way, one main reason, d4), and `recommend_plan` lists the follow-ups that apply (taste, where they eat, who cooks, past attempts), which go to `adjust_plan` as `add_answers` without changing the food. `version: "full"` returns sections A–D. Answers from either version work, so plan codes are unaffected.
- **Unfinished forms:** the view keeps a draft in the app's storage when it allows it (cleared once a plan is made, kept 14 days) and puts the answers so far in the assistant's context, so it can pass them back to `get_questionnaire` as `answers` to fill the form in again.
- **View updates:** the view's address (`ui://sprig/app-<hash>`) changes whenever the view's code does, so apps that cache views by address load the new one. The plain and older addresses still serve the current view, every choice question carries an `options` list (empty when the view fills it in), and a question the view can't draw is left out rather than blocking Next. Repeated tool results from the host are ignored, so a form in progress or a plan isn't redrawn over.
- **End-to-end check:** `npm run e2e` walks the short and full questionnaires in a sandboxed iframe with a stand-in host, through to the plan and an Ask next tap. It also runs with a host that re-sends results on every context update, and with the view from an earlier commit (`E2E_OLD_REF`, default `HEAD~1`) fed today's data.
- **Ask next:** each plan card carries up to 4 questions chosen for what's likely hardest for the person (their barrier, where they eat, a routine change, then the plan). The view shows them as buttons that send the question to the chat (`ui/message`); the text result lists them.
- **Interactive view (optional):** `ui://sprig/app` (MCP Apps, spec 2026-01-26) draws the questionnaire as a form (tap-to-answer choices, one section at a time, with the browser version's conditions; submitting calls `recommend_plan`), the plan card, check-in form and feedback, next-change steps and progress, and calls the tools itself. Apps without MCP Apps get the same results as text.
- **Rate limit:** 60 requests a minute per IP (`[[ratelimits]] PER_IP` in `wrangler.toml`), approximate and per Cloudflare location.
- **Usage counts:** anonymous, in Workers Analytics Engine (`[[analytics_engine_datasets]] USAGE`, dataset `plantnight_usage`). One data point per connection or tool call: `blob1` event (`connect` or `tool`), `blob2` the app's self-reported name or the tool's name, `blob3` outcome (`ok`, `input_error`, `error`), `blob4` country. No answers, plan codes or IP addresses, and nothing links two calls. Kept 3 months.
- **Old plan codes keep working.** When the saved format changes, raise `BACKUP_VERSION` in `backup.js` and add an upgrade from the previous version to `UPGRADES`; every older code is upgraded step by step. Only codes from a newer version are refused, with a message.
- **Shared rules:** the scoring, change, check-in and next-change rules (including the check-in feedback wording) live in `sprig/score.js`, used by both this connector and the web page.
- **No dependencies.** The MCP handler is hand-written, so there is nothing to install.

## Test

```
node --test plantnight-mcp/test/*.test.mjs
```

## Deploy

Either connect this repo in the Cloudflare dashboard (Workers & Pages → Create → Import a repository, root directory `plantnight-mcp`, deploy command `npx wrangler deploy`), or run `npx wrangler deploy` from this folder after `npx wrangler login`.

The worker also serves the website (the `sprig/` folder) and answers on `sprigforward.com` and `www.sprigforward.com` (`routes` in `wrangler.toml`; www redirects to the plain address). The `plantnight.ananyaj74-ai.workers.dev` address also still answers. The worker, this folder, the branch and the usage dataset keep their `plantnight` names, which the Cloudflare build settings depend on.

Then add the `/mcp` URL as a custom connector: in Claude, see [Get started with custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). Apps that don't show the interactive view (such as the Gemini app, as far as we know) ask the questions in the chat. It isn't listed in any connector directory. `CONNECTOR_URL` in `sprig/app.js` and the address in `sprig/connector.html` hold this URL so the web page's "Or use it in your AI assistant" and "Continue in a chat" sections say how to add it.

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

## Directory listing (draft)

- **Name:** Sprig
- **Tagline:** Sprig forward with one small, animal-friendly food swap.
- **Description:** Sprig helps you eat fewer animal products without going all-in. Answer a few quick questions about what you eat and what gets in the way, and get one change to try for two weeks, like skipping chicken at lunch, starting with the foods that affect the most animals. Weekly check-ins help you adjust, turn changes into habits and add the next step only when you're ready. Ask what to order or cook and your assistant follows your plan. No account, and nothing is stored on the server.
- **Categories:** Health and wellness; Food and drink; Lifestyle.
- **Example prompts:** "Help me eat less meat without going vegan." · "Start Sprig." · "It's time for my weekly Sprig check-in." · "What should I order at Chipotle on my Sprig plan?" · "Why did Sprig start me with chicken?"
- **Authentication:** none. **Test details:** no account needed; start with "Start Sprig" and answer a few questions.
- **Privacy policy:** https://sprigforward.com/privacy.html
- **Still needed:** screenshots of the interactive view.

## Listing pages

- **Documentation:** https://sprigforward.com/connector.html (`sprig/connector.html`): adding it, example prompts, what each tool does, plan codes, troubleshooting.
- **Privacy policy:** https://sprigforward.com/privacy.html (`sprig/privacy.html`). Update it if what the connector or the page collects changes (for example the usage counts above).
- **Support:** GitHub issues on this repository.
