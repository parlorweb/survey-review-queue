# Survey Review Queue (public view)

A read-only dashboard derived from the county's public status page. It is not an official county website. Approximated 30-calendar-day office targets are not statutory deadlines. The private queue and Access are unchanged.

This version does not accept manual imports. It includes the public record ID, recognized status, receipt date, surveyor and project/client label when present in the county's public Client Name column. The label is displayed and searchable alongside the record ID and surveyor. The snapshot excludes payment information, notes, credentials, and overrides. Do not add names from any private source. The workflow deploys generated snapshots as Pages artifacts, not Git commits. A failed import does not replace the last working deployment. The app loads the scheduled snapshot on open and flags it as stale after 36 hours.

## Deploy on GitHub Pages

In this repository, go to **Settings → Pages → Build and deployment → Source → GitHub Actions**. Run **Publish Survey Review Queue** from the Actions tab for the first deployment. It then refreshes on the workflow schedule. The URL from the deployment can be opened without a GitHub account.

## Live Refresh

Refresh makes a new request to the deployed `GET /api/county-status` Worker. The Worker fetches the fixed public county page without credentials, redirects or a cache, and returns only the same sanitized fields used by the scheduled GitHub Pages snapshot. Both use `scripts/county-snapshot.mjs`. No county-side state is changed. The Worker sends CORS headers for the public GitHub Pages origin only. Never add credentials to this repo or to the browser.

The page displays the successful check time in Pacific time, including on an unchanged result. A failed check keeps the previously displayed records and that check’s timestamp. If no live check has succeeded, the scheduled snapshot is still available independently of the Worker.

## Build locally

Run `npm ci`, `npm test`, and `node scripts/test-refresh.mjs`. Copy `site/.` into `dist/`, pipe a county response to `node scripts/snapshot.mjs dist/county-status.json`, and serve `dist` over HTTP to inspect the fallback. The live endpoint only allows the public Pages origin. `npm run build:worker` bundles the Worker for its separate runtime; GitHub Pages cannot execute it. The Worker runtime must be redeployed from the matching parser and Worker files when those sources change. The legacy Python parser is retained as a regression reference. Never commit a generated snapshot or a private export.

## Weekly report

**Weekly report** opens a printable summary of past-due, due-today, due-soon and flagged reviews. Its rolling 30-day history is based on the scheduled county snapshots. An ID only enters the likely-completed section after it is absent from checks at least three hours apart; a reappearance removes that inference. Off-list does not mean verified filed. History starts when the ledger first runs and has no synthetic backfill. The workflow retains the minimal ID-and-time ledger in a rolling Actions artifact; public history contains only disappeared IDs and the first observed date. No client or surveyor names are retained in history.

## Calendar view

The List / Calendar control switches views of the same current county snapshot. The rolling 30-day calendar groups active office targets by date, keeps past-due reviews visible, and separates returned, filing-prep, and unverified projects with no firm target. Clicking a project opens that ID in the existing searchable list. Calendar assets use explicit version query strings; increment those in index.html when changing the assets.
