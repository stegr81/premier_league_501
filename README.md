# Premier League 501

Start at 501 and name players who appeared for the drawn club. Each player's competitive appearances come off the score. Reach exactly zero for a bullseye, or stick to bank points near zero. Two busts end the leg with zero points.

## App

The app source lives in `preview/`. Run `npm --prefix preview run build` to bundle the web assets and Worker code into `preview/dist/server/index.js`. The Worker uses a D1 database with the `DB` binding and the SQL migrations in `preview/drizzle/`.

## Appearance data

The [40-club snapshot](data-test/top-40-club-player-totals.csv) is a research dataset, separate from the roster bundled in the app. It counts senior competitive starts and used substitute appearances from 1992/93 onwards, including play-offs and the Charity Shield and Community Shield. The [latest batch audit](data-test/next-10-after-30/club-season-audit.csv) records gaps and disagreements between sources. Totals with unresolved coverage remain provisional.
