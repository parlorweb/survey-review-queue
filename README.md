# Survey Review Queue (public view)

A read-only dashboard derived from the county's public status page. It is not an official county website. Approximated 30-calendar-day office targets are not statutory deadlines. The private queue and Access are unchanged.

This version does not accept manual imports. It includes the public record ID, recognized status, receipt date, surveyor and project/client label when present in the county's public Client Name column. The label is displayed and searchable alongside the record ID and surveyor. The snapshot excludes payment information, notes, credentials, and overrides. Do not add names from any private source. The workflow deploys generated snapshots as Pages artifacts, not Git commits. A failed import does not replace the last working deployment. A stale warning appears after 36 hours.

## Deploy on GitHub Pages

In this repository, go to **Settings → Pages → Build and deployment → Source → GitHub Actions**. Run **Publish Survey Review Queue** from the Actions tab for the first deployment. It then refreshes on the workflow schedule. The URL from the deployment can be opened without a GitHub account.

## Build locally

Copy `site/index.html` to `dist/index.html` and run `python3 -m unittest discover -s scripts -p 'test_*.py'`. For live data, pipe the county's public status page HTML to `python3 scripts/snapshot.py dist/county-status.json` and serve `dist` through a local HTTP server. Never commit a generated snapshot or a private export.
