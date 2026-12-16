# Cohort

A full-screen dashboard of every YC company since 2005, with companies sorted into stable groups of the same buyer and product. Each group has a line on why its companies belong together.

Live: https://wrjodjana.github.io/yc-dashboard/

## How it works

- `scripts/build-data.ts` fetches the [yc-oss](https://github.com/yc-oss/api) copy of the YC directory, takes every batch that has started plus the next one, and embeds each company with a local model (`bge-base-en-v1.5`, no API key).
- The page loads `companies.json` first and `descriptions.json` after it, so the first view is fast. `dataset.json` holds both, for the chat server.
- Year filters live in the URL: `years=2022-` (since 2022), `years=2015-2019`, `years=2021`, and `batch=W21,S21` for single batches. Charts show years for long ranges and batches for short ones.
- `data/taxonomy.json` holds the industries and groups. `data/assignments.json` puts each company in a group and gives its form (Agent, Copilot, Infra / API, ...). Both are reviewed like code, so builds never rename or reshuffle groups.
- A company that is not in `assignments.json` yet gets the group it is most similar to and is marked "auto" in the UI. If it matches no group well, or YC does not say what it does, it goes to "Needs review".
- The **Propose taxonomy changes** workflow (run it by hand in the Actions tab) opens a pull request that adds new companies to `assignments.json`, with the three closest groups for each one, for a person to check.

## Ask (chat)

The Ask page lets people with the password research and compare companies with Claude (Opus 4.6 on Amazon Bedrock). Claude gets an overview of every batch, industry and group, and looks up the rest itself:

- `find_companies`, `read_companies` and `rank_groups` read the same `dataset.json` as the live site, reloaded every hour.
- `read_yc_profile` reads a company's YC page live: founders, year founded, news, jobs and launch posts.
- `read_website` reads pages on a company's own website. It opens only public addresses.

Claude does not search the rest of the web: no search service is connected, so funding numbers come only from YC news and company websites. Records of companies added by the user go into the next question, so the chat history only grows. The chat and its companies stay in the browser.

The page calls one AWS Lambda (`server/`), which checks the password and streams the answer. Without `VITE_CHAT_URL` at build time, the page says the chat is not set up.

Claude Opus 4.6 on Bedrock does not accept API version `2026-10-21`, so `@anthropic-ai/sdk` and `@anthropic-ai/bedrock-sdk` stay pinned to their last 0.x releases. Moving to Claude Opus 4.7 or later lifts this.

Set it up once, in `us-west-2`:

1. In the Bedrock console, open Claude Opus 4.6 in the playground and send one message. This turns the model on for the account (Anthropic may ask for use-case details first).
2. Install the AWS CLI and SAM CLI (`brew install awscli aws-sam-cli`) and sign in to AWS.
3. `npm run chat:hash -- "<password>"` prints the password hash.
4. `npm run chat:deploy -- --guided --region us-west-2` and give the hash and an email for budget alerts. Later deploys are `npm run chat:deploy`.
5. Set the `ChatUrl` output as the `VITE_CHAT_URL` repository variable (Settings > Secrets and variables > Actions > Variables), then run the Deploy workflow.

To change the password, deploy again with a new hash. Anyone who has it must enter the new one.

## Deploys

GitHub Actions deploys to GitHub Pages on every push to `main` and every day at 14:00 UTC, after lint, typecheck, unit tests and end-to-end tests pass. Pull requests run the same checks.

## Run it locally

```sh
npm ci
npm run data   # fetch and embed; about 4 minutes the first time, then seconds
npm run dev
```

To run the chat locally, sign in to AWS and start its server, then point the site at it. This uses the password of the live chat; without `PASSWORD_SHA256`, the password is `localhost`.

```sh
export AWS_REGION=us-west-2
export PASSWORD_SHA256=$(aws lambda get-function-configuration --function-name yc-chat-chat --query Environment.Variables.PASSWORD_SHA256 --output text)
npm run chat:dev
VITE_CHAT_URL=http://localhost:8787/ npm run dev   # in a second terminal
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e`.
