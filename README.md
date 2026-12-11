# Premier League 501

Start at 501 and name players who appeared for the drawn club. Each player's competitive appearances come off the score. Reach exactly zero for a bullseye, or stick to bank points near zero. Two busts end the leg with zero points.

## App

The app source lives in `preview/`. Run `npm --prefix preview run build` to bundle the web assets and Worker code into `preview/dist/server/index.js`. The Worker uses a D1 database with the `DB` binding and the SQL migrations in `preview/drizzle/`.

## Cloudflare Workers

The Cloudflare build uses a separate Worker entry point. It accepts Google sign-in for ranked play once configured. ChatGPT Sites sign-in is only available on the Sites build.

1. Use Node 22.12 or later. From `preview/`, run `npm ci`.
2. Create a D1 database called `premier-league-501` in your Cloudflare account. Add its UUID as `database_id` under the existing `DB` binding in [preview/wrangler.toml](preview/wrangler.toml). Keep that account-specific value in the checkout used for deployment.
3. From `preview/`, run `npx wrangler d1 migrations apply DB --remote`, then `npx wrangler deploy`. A fresh D1 database starts with an empty leaderboard, and existing games and challenge links stay on the original Site.
4. For GitHub deployment, push the reviewed source and Wrangler configuration. In **Workers Builds**, connect the repo, set **Root directory** to `preview`, **Build command** to `npm run build:cloudflare`, and **Deploy command** to `npx wrangler deploy`.

Set **Production branch** to `cloudflare-deploy` while deploying from this branch. Cloudflare's **Retry build** reuses the original branch and commit. After changing branches, start a fresh build from the selected branch. In the deployment log, confirm the Worker lists `env.DB` under its bindings.

After confirming the public hostname, add `https://<your-host>/api/auth/google/callback` to the Google OAuth client's authorized redirect URIs. In the Worker's runtime **Variables and Secrets**, set `GOOGLE_CLIENT_ID` and store `GOOGLE_CLIENT_SECRET` as a secret. Unranked modes work before either value is set.

For the optional **Buy us a beer** footer link, set the public checkout URL as the runtime variable `BEER_TIP_URL`. Use an HTTPS link for a checkout page in your own payment account.

## Appearance data

The [51-club snapshot](data-test/all-51-club-player-totals.csv) counts senior competitive starts and used substitute appearances from 1992/93 onwards, including play-offs and the Charity Shield and Community Shield. The [club list](data-test/all-51-clubs.csv), [league-lineup checks](data-test/premier-league-lineup-checks.csv) and [latest batch audit](data-test/final-11/club-season-audit.csv) show the coverage and outstanding differences.

Solo practice and two-player games draw from the [current 20-club game set](data-test/current-20/game-set.csv). The [refresh audit](data-test/current-20/season-refresh-audit.csv) records recent match coverage. New ranked Daily Legs use the refreshed Liverpool roster, and saved legs use their original snapshot. To regenerate the bundled rosters after reviewing the game set, run `python3 preview/scripts/update-practice-rosters.py` before building.
