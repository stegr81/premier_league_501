function indexClubs(roster) {
  return new Map(roster.map(club => [club.id, {
    ...club,
    appearances: new Map(club.players),
  }]));
}

const originalClubs = indexClubs(clubData);
const practiceClubs = indexClubs(practiceClubData);
const dayFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
});
const versusKey = "versus";

function londonDay(date = new Date()) {
  const parts = Object.fromEntries(dayFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function clubForLeg(row, state) {
  const roster = state.snapshotId === practiceSnapshot ? practiceClubs : originalClubs;
  return roster.get(row.club_id);
}

function view(row, challenge, includeRoster = true) {
  const state = JSON.parse(row.state);
  const club = challenge ? JSON.parse(challenge.club_json) : clubForLeg(row, state);
  const snapshot = {
    id: row.id,
    version: row.version,
    ...(row.day_key === versusKey ? { match: state } : { leg: state }),
    daily: Boolean(challenge),
    snapshot: challenge?.snapshot_id ?? state.snapshotId ?? betaSnapshot,
    club: { id: club.id, name: club.name, mark: club.mark, provisional: club.provisional },
  };
  if (includeRoster) snapshot.roster = club.players.map(([name]) => name);
  return snapshot;
}

async function latest(db, user, day) {
  return db.prepare(
    "SELECT * FROM leg WHERE user_id = ? AND day_key IS ? ORDER BY created_at DESC, rowid DESC LIMIT 1"
  ).bind(user.id, day).first();
}

async function start(db, user, day, challenge, nickname = "Player") {
  const previous = await latest(db, user, day);
  if (day && previous) return previous;

  const pool = practiceClubData.filter(club => club.id !== previous?.club_id);
  const draw = new Uint32Array(1);
  crypto.getRandomValues(draw);
  const club = challenge ? JSON.parse(challenge.club_json) : pool[draw[0] % pool.length];
  const id = crypto.randomUUID();
  await db.prepare(
    "INSERT INTO leg (id, user_id, display_name, club_id, day_key, created_at, state) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, day_key) DO NOTHING"
  ).bind(id, user.id, nickname, club.id, day, Date.now(),
    JSON.stringify({ ...newLeg(), snapshotId: challenge?.snapshot_id ?? practiceSnapshot })).run();
  return day ? latest(db, user, day) : db.prepare("SELECT * FROM leg WHERE id = ?").bind(id).first();
}

async function startVersus(db, user) {
  const previous = await latest(db, user, versusKey);
  const pool = practiceClubData.filter(club => club.id !== previous?.club_id);
  const club = pool[crypto.getRandomValues(new Uint32Array(1))[0] % pool.length];
  return db.prepare(
    "INSERT INTO leg (id, user_id, display_name, club_id, day_key, created_at, state) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, day_key) DO UPDATE SET " +
    "id = excluded.id, club_id = excluded.club_id, created_at = excluded.created_at, " +
    "state = excluded.state, version = 0 RETURNING *"
  ).bind(crypto.randomUUID(), user.id, "Player", club.id, versusKey, Date.now(),
    JSON.stringify({ ...newVersus(), snapshotId: practiceSnapshot })).first();
}

async function play(db, user, day, id, action, submission) {
  const versus = day === versusKey;
  const row = await db.prepare("SELECT * FROM leg WHERE id = ? AND user_id = ? AND day_key IS ?")
    .bind(id, user.id, day).first();
  if (!row) return json({ error: "This leg is no longer available. Open the current leg to continue." }, 404);
  const challenge = day?.startsWith(dailyPrefix) ? await loadDaily(db, day) : null;
  if (!Number.isInteger(submission.version)) return json({ error: "Invalid throw." }, 400);
  if (submission.version !== row.version) return json(view(row, challenge, false), 409);
  const leg = JSON.parse(row.state);
  const club = clubForLeg(row, leg);
  const appearances = challenge ? JSON.parse(challenge.club_json).players.find(([name]) => name === submission.player)?.[1] :
    club.appearances.get(submission.player);
  const player = appearances === undefined ? null : { name: submission.player, appearances };
  const next = versus ? recordVersusMove(leg, action, player, club.players.length) :
    action === "stick" ? stick(leg) : player && recordThrow(leg, player);
  if (!next) return json({ error: "That move is unavailable in this leg." }, 422);
  const updated = await db.prepare(
    "UPDATE leg SET state = ?, version = version + 1, points = ?, finished_at = ? " +
    "WHERE id = ? AND version = ? RETURNING *"
  ).bind(JSON.stringify({ ...next, snapshotId: challenge?.snapshot_id ?? leg.snapshotId ?? betaSnapshot }),
    challenge ? next.points : null, challenge && next.outcome ? Date.now() : null, id, row.version).first();
  if (updated) return json(view(updated, challenge, false));
  const current = await db.prepare("SELECT * FROM leg WHERE id = ?").bind(id).first();
  if (!current) return json({ error: "This leg is no longer available. Draw a new club." }, 404);
  return json(view(current, challenge, false), 409);
}

async function leaderboard(db, user) {
  const tally = await db.prepare(
    "WITH finished AS (" +
    " SELECT user_id, display_name, points," +
    " ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY finished_at DESC, leg.rowid DESC) AS recent" +
    " FROM leg JOIN daily_challenge ON daily_challenge.day_key = leg.day_key WHERE finished_at IS NOT NULL" +
    "), standings AS (" +
    " SELECT user_id, MAX(CASE WHEN recent = 1 THEN display_name END) AS name," +
    " SUM(points) AS total, COUNT(*) AS played, MAX(points) AS best FROM finished GROUP BY user_id" +
    "), ranked AS (" +
    " SELECT *, RANK() OVER (ORDER BY total DESC, best DESC) AS rank FROM standings" +
    ") SELECT rank, name, total, played, best, user_id = ? AS isYou FROM ranked" +
    " WHERE rank <= 10 OR user_id = ? ORDER BY rank, isYou DESC, name LIMIT 50"
  ).bind(user?.id ?? "", user?.id ?? "").all();
  return json({ entries: tally.results });
}

async function api(request, env, path) {
  const account = request.headers.get("oai-authenticated-user-id");
  const guest = account ? null : guestFrom(request);
  const user = account ? { id: account } : guest ? { id: "guest:" + guest } : null;
  const day = londonDay();
  const dailyKey = dailyPrefix + day;
  if (!await limitRequest(env.DB, request, account, user)) {
    return json({ error: "Too many requests. Try again in a minute." }, 429, { "Retry-After": "60" });
  }
  if (path === "/api/session" && request.method === "GET") return sessionView(user, account, day);
  if (path === "/api/leaderboard" && request.method === "GET") return leaderboard(env.DB, user);
  if (path.startsWith("/api/daily") && !account) return json({ error: "Sign in to play the Daily Leg." }, 401);
  if (!user) return json({ error: "Enable cookies to save your game, then reload." }, 401);
  let submission = {};
  if (request.method === "POST") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== new URL(request.url).origin) return json({ error: "Invalid game origin." }, 403);
    if (!request.headers.get("Content-Type")?.startsWith("application/json")) {
      return json({ error: "Expected a JSON game action." }, 415);
    }
    try { submission = await request.json(); } catch { return json({ error: "Invalid game action." }, 400); }
    if (!submission || typeof submission !== "object" || Array.isArray(submission)) {
      return json({ error: "Invalid game action." }, 400);
    }
  }
  if (path === "/api/daily") {
    const row = await latest(env.DB, user, dailyKey);
    if (request.method === "GET") return json(row ? view(row, await loadDaily(env.DB, dailyKey)) : null);
    if (request.method === "POST") {
      if (row) return json(view(row, await loadDaily(env.DB, dailyKey)));
      const nickname = typeof submission.nickname === "string" ? submission.nickname.trim() : "";
      if (!nickname || nickname.length > 24 || /\p{C}/u.test(nickname)) {
        return json({ error: "Enter a leaderboard name of 1–24 characters." }, 400);
      }
      const challenge = await dailyChallenge(env.DB, dailyKey);
      return json(view(await start(env.DB, user, dailyKey, challenge, nickname), challenge));
    }
  }
  if (path === "/api/leg") {
    if (request.method === "GET") {
      const row = await latest(env.DB, user, null);
      return json(row ? view(row, null) : null);
    }
    if (request.method === "POST") return json(view(await start(env.DB, user, null), null));
  }
  if (path === "/api/versus") {
    if (request.method === "GET") {
      const row = await latest(env.DB, user, versusKey);
      return json(row ? view(row, null) : null);
    }
    if (request.method === "POST") return json(view(await startVersus(env.DB, user), null));
  }
  const match = /^\/api\/(daily|leg|versus)\/([\da-f-]{36})\/(throw|stick|report)$/.exec(path);
  if (match && request.method === "POST") {
    const [, mode, id, action] = match;
    if (action === "report") return reportAppearance(env.DB, user, id, submission);
    const key = mode === "daily" ? dailyKey : mode === "versus" ? versusKey : null;
    return play(env.DB, user, key, id, action, submission);
  }
  return json({ error: "Unknown game action." }, 404);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) {
      try { return await api(request, env, path); }
      catch (error) {
        console.error("Game API error", path, error.message);
        return json({ error: "The scoreboard is temporarily unavailable. Try again." }, 503);
      }
    }
    const asset = assets[path === "/" ? "/index.html" : path];
    if (!asset || !["GET", "HEAD"].includes(request.method)) return new Response("Not found", { status: 404 });
    const bytes = request.method === "HEAD" ? null : Uint8Array.from(atob(asset.data), code => code.charCodeAt(0));
    return new Response(bytes, {
      headers: {
        "Content-Type": asset.type,
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  },
};
