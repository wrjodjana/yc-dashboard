# YC Groups

A full-screen dashboard of the last eight YC batches, with companies sorted into stable groups of the same buyer and product. Each group has a line on why its companies belong together.

Live: https://wrjodjana.github.io/yc-dashboard/

## How it works

- `scripts/build-data.ts` fetches the [yc-oss](https://github.com/yc-oss/api) copy of the YC directory, takes the eight most recent batches that have started, and embeds each company with a local model (`bge-base-en-v1.5`, no API key).
- `data/taxonomy.json` holds the industries and groups. `data/assignments.json` puts each company in a group and gives its form (Agent, Copilot, Infra / API, ...). Both are reviewed like code, so builds never rename or reshuffle groups.
- A company that is not in `assignments.json` yet gets the group it is most similar to and is marked "auto" in the UI. If it matches no group well, it goes to "Needs review".
- The **Propose taxonomy changes** workflow (run it by hand in the Actions tab) opens a pull request that adds new companies to `assignments.json`, with the three closest groups for each one, for a person to check.

## Ask (chat)

The Ask page lets people with the password chat with Claude (Opus 5.5, with web search) about the companies they add. Records of new companies go into the next question, so the chat history only grows. The chat and its companies stay in the browser.

The page calls one AWS Lambda (`server/`), which checks the password and streams the answer from Claude Platform on AWS. Without `VITE_CHAT_URL` at build time, the page says the chat is not set up.

Set it up once:

1. In the AWS Console, sign up for **Claude Platform on AWS**, create a workspace, and note its ID (`wrkspc_...`) and region.
2. Run `aws iam enable-outbound-web-identity-federation` once for the account.
3. In the Claude Console (opened from that AWS page), set a monthly spend limit for the workspace.
4. Install the AWS CLI and SAM CLI (`brew install awscli aws-sam-cli`) and sign in to AWS.
5. `npm run chat:hash -- "<password>"` prints the password hash.
6. `npm run chat:deploy -- --guided --region <workspace region>` and give the workspace ID, the hash and an email for budget alerts. Later deploys are `npm run chat:deploy`.
7. Set the `ChatUrl` output as the `VITE_CHAT_URL` repository variable (Settings > Secrets and variables > Actions > Variables), then run the Deploy workflow.

To change the password, deploy again with a new hash. Anyone who has it must enter the new one.

## Deploys

GitHub Actions deploys to GitHub Pages on every push to `main` and every day at 14:00 UTC, after lint, typecheck, unit tests and end-to-end tests pass. Pull requests run the same checks.

## Run it locally

```sh
npm ci
npm run data   # fetch and embed; about 3 minutes the first time, then seconds
npm run dev
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e`.
