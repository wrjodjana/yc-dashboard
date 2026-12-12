# YC Groups

A full-screen dashboard of the last eight YC batches, with companies sorted into stable groups of the same buyer and product. Each group has a line on why its companies belong together.

Live: https://wrjodjana.github.io/yc-dashboard/

## How it works

- `scripts/build-data.ts` fetches the [yc-oss](https://github.com/yc-oss/api) copy of the YC directory, takes the eight most recent batches that have started, and embeds each company with a local model (`bge-base-en-v1.5`, no API key).
- `data/taxonomy.json` holds the industries and groups. `data/assignments.json` puts each company in a group and gives its form (Agent, Copilot, Infra / API, ...). Both are reviewed like code, so builds never rename or reshuffle groups.
- A company that is not in `assignments.json` yet gets the group it is most similar to and is marked "auto" in the UI. If it matches no group well, it goes to "Needs review".
- The **Propose taxonomy changes** workflow (run it by hand in the Actions tab) opens a pull request that adds new companies to `assignments.json`, with the three closest groups for each one, for a person to check.

## Deploys

GitHub Actions deploys to GitHub Pages on every push to `main` and every day at 14:00 UTC, after lint, typecheck, unit tests and end-to-end tests pass. Pull requests run the same checks.

## Run it locally

```sh
npm ci
npm run data   # fetch and embed; about 3 minutes the first time, then seconds
npm run dev
```

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e`.
