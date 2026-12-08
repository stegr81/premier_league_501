# Premier League 501

Start at 501 and name players who appeared for the drawn club. Each player's competitive appearances come off the score. Reach exactly zero for a bullseye, or stick to bank points near zero. Two busts end the leg with zero points.

## App

The app source lives in `preview/`. Run `npm --prefix preview run build` to bundle the web assets and Worker code into `preview/dist/server/index.js`. The Worker uses a D1 database with the `DB` binding and the SQL migrations in `preview/drizzle/`.

## Appearance data

The [51-club snapshot](data-test/all-51-club-player-totals.csv) counts senior competitive starts and used substitute appearances from 1992/93 onwards, including play-offs and the Charity Shield and Community Shield. The [club list](data-test/all-51-clubs.csv), [league-lineup checks](data-test/premier-league-lineup-checks.csv) and [latest batch audit](data-test/final-11/club-season-audit.csv) show the coverage and outstanding differences.

Solo practice and two-player games can draw all 51 clubs. The new rosters are provisional and the ranked Daily Leg continues to use its reviewed pool. To regenerate the bundled practice rosters after reviewing a snapshot, run `python3 preview/scripts/update-practice-rosters.py YYYY-MM-DD` before building.
