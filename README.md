# Classroom Seating Chart

A private, static classroom seating-chart maker for multiple class periods. Teachers can keep independent rosters and room layouts, drag desks, apply automatic arrangements, shuffle assignments around near/far rules, manage empty seats, print charts, and import or export backups.

## Privacy and storage

All app data is stored in the current browser under the versioned localStorage key `classroom-seating-chart-v1`. There are no analytics, trackers, accounts, remote databases, or roster uploads. An exported JSON backup is the only way data leaves the browser.

Browser storage is device- and browser-specific. It may be erased by clearing site data, private-browsing cleanup, browser policies, or device loss. Export a backup before clearing browser data or moving to another computer.

## Run locally

From this folder, run:

```bash
python3 -m http.server 8080
```

Then open <http://localhost:8080> in a modern browser. Opening `index.html` directly may work, but a local server best matches deployment behavior.

## Run tests

With the local server running, open <http://localhost:8080/tests.html>. The page runs the pure-function tests and shows a pass/fail summary. No packages or build step are required.

## Deploy with Netlify Drop

1. Sign in to Netlify and open Netlify Drop.
2. Drag the entire `classroom-seating-chart` folder into the drop area.
3. Netlify publishes the static files directly; there is no build command.
4. Open the provided site URL and create a test period.

To update a Netlify Drop site, open the site's **Deploys** page and drag the updated folder into the deploy area.

## Deploy from GitHub

1. Create a GitHub repository and add the contents of this folder.
2. In Netlify, choose **Add new site → Import an existing project** and connect the repository.
3. Leave the build command empty and set the publish directory to `.`.
4. Deploy. Future pushes to the configured production branch will update the site automatically.

The included `netlify.toml` already sets the publish directory and basic privacy/security headers. The app has no client-side routes, so no SPA redirect is needed.

## Backups and printing

Use **Export backup** to download every period in one versioned JSON file. Use **Import backup** to validate and replace the browser's current data after confirmation. Use **Print chart** for a clean landscape printout or PDF of the selected chart.

## Limitations

- Data does not sync between devices or browsers.
- Browser storage capacity and retention are controlled by the browser.
- Rule-aware shuffle uses randomized search. It preserves the current chart when it cannot find a valid result, but it cannot mathematically prove every complex rule set impossible.
- Printed desk scale depends on the browser's print settings; landscape orientation is recommended.
