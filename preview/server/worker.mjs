function indexClubs(roster) {
  return new Map(roster.map(club => [club.id, {
    ...club,
    appearances: new Map(club.players),
  }]));
}

const originalClubs = indexClubs(clubData);
const practiceClubs = indexClubs(practiceClubData);
const practiceClubIds = JSON.stringify([...practiceClubs.keys()]);
const dayFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
});
const versusKey = "versus";
const quickKey = "quick";

function londonDay(date = new Date()) {
  const parts = Object.fromEntries(dayFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function clubForLeg(row, state) {
  if (state.snapshotId === practiceSnapshot) return practiceClubs.get(row.club_id);
  if (!state.snapshotId || state.snapshotId === betaSnapshot) return originalClubs.get(row.club_id);
}

async function saveUnrankedRoster(db, club) {
  await db.prepare(
    "INSERT INTO unranked_roster (club_id, snapshot_id, club_json) VALUES (?, ?, ?) " +
    "ON CONFLICT (club_id, snapshot_id) DO NOTHING"
  ).bind(club.id, practiceSnapshot, JSON.stringify(club)).run();
}

async function savedUnrankedRoster(db, row, state) {
  if (clubForLeg(row, state)) return null;
  return db.prepare("SELECT * FROM unranked_roster WHERE club_id = ? AND snapshot_id = ?")
    .bind(row.club_id, state.snapshotId).first();
}

function view(row, challenge, includeRoster = true) {
  const state = JSON.parse(row.state);
  const club = challenge ? JSON.parse(challenge.club_json) : clubForLeg(row, state);
  const snapshot = {
    id: row.id,
    version: row.version,
    ...(row.day_key === versusKey ? { match: state } : { leg: state }),
    daily: Boolean(row.day_key?.startsWith(dailyPrefix)),
    startingScore: challenge?.starting_score ?? (row.day_key === quickKey ? quickStartingScore : startingScore),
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

async function drawUnrankedClub(db, user, previousClub) {
  const draw = await db.prepare(
    "WITH last AS (SELECT COALESCE(MAX(draw_order), 0) AS draw_order FROM unranked_draw WHERE user_id = ?) " +
    "INSERT INTO unranked_draw (user_id, club_id, draw_count, draw_order) " +
    "SELECT ?, pool.value, 1, last.draw_order + 1 " +
    "FROM json_each(?) AS pool CROSS JOIN last " +
    "LEFT JOIN unranked_draw AS past ON past.user_id = ? AND past.club_id = pool.value " +
    "ORDER BY COALESCE(past.draw_count, 0), COALESCE(past.draw_order = last.draw_order, 0), pool.value = ?, random() LIMIT 1 " +
    "ON CONFLICT (user_id, club_id) DO UPDATE SET draw_count = unranked_draw.draw_count + 1, draw_order = excluded.draw_order " +
    "RETURNING club_id"
  ).bind(user.id, user.id, practiceClubIds, user.id, previousClub ?? "").first();
  return practiceClubData.find(club => club.id === draw.club_id);
}

async function start(db, user, day, challenge, nickname = "Player") {
  const previous = await latest(db, user, day);
  if (day && previous) return previous;

  const club = challenge ? JSON.parse(challenge.club_json) : await drawUnrankedClub(db, user, previous?.club_id);
  if (!challenge) await saveUnrankedRoster(db, club);
  const id = crypto.randomUUID();
  await db.prepare(
    "INSERT INTO leg (id, user_id, display_name, club_id, day_key, created_at, state) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, day_key) DO NOTHING"
  ).bind(id, user.id, nickname, club.id, day, Date.now(),
    JSON.stringify({ ...newLeg(challenge?.starting_score), snapshotId: challenge?.snapshot_id ?? practiceSnapshot })).run();
  return day ? latest(db, user, day) : db.prepare("SELECT * FROM leg WHERE id = ?").bind(id).first();
}

async function startUnranked(db, user, key) {
  const previous = await latest(db, user, key);
  const club = await drawUnrankedClub(db, user, previous?.club_id);
  await saveUnrankedRoster(db, club);
  const state = key === versusKey ? newVersus() : newLeg(quickStartingScore);
  return db.prepare(
    "INSERT INTO leg (id, user_id, display_name, club_id, day_key, created_at, state) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, day_key) DO UPDATE SET " +
    "id = excluded.id, club_id = excluded.club_id, created_at = excluded.created_at, " +
    "state = excluded.state, version = 0 RETURNING *"
  ).bind(crypto.randomUUID(), user.id, "Player", club.id, key, Date.now(),
    JSON.stringify({ ...state, snapshotId: practiceSnapshot })).first();
}

async function play(db, user, day, id, action, submission, pinned = null) {
  const versus = day === versusKey;
  const row = await db.prepare("SELECT * FROM leg WHERE id = ? AND user_id = ? AND day_key IS ?")
    .bind(id, user.id, day).first();
  if (!row || !practiceClubs.has(row.club_id)) {
    return json({ error: "This leg is no longer available. Draw a new club to continue." }, 404);
  }
  const leg = JSON.parse(row.state);
  const challenge = pinned ?? (day?.startsWith(dailyPrefix) ? await loadDaily(db, day) : await savedUnrankedRoster(db, row, leg));
  const club = challenge ? JSON.parse(challenge.club_json) : clubForLeg(row, leg);
  if (!club) return json({ error: "This leg's club data is no longer available. Draw a new club." }, 404);
  if (action === "checkout") return exampleCheckout(row, challenge, submission.seat);
  if (!Number.isInteger(submission.version)) return json({ error: "Invalid throw." }, 400);
  if (submission.version !== row.version) return json(view(row, challenge, false), 409);
  const appearances = challenge ? club.players.find(([name]) => name === submission.player)?.[1] :
    club.appearances.get(submission.player);
  const player = appearances === undefined ? null : { name: submission.player, appearances };
  const next = versus ? recordVersusMove(leg, action, player, club.players.length) :
    action === "stick" ? stick(leg) : player && recordThrow(leg, player);
  if (!next) return json({ error: "That move is unavailable in this leg." }, 422);
  const updated = await db.prepare(
    "UPDATE leg SET state = ?, version = version + 1, points = ?, finished_at = ? " +
    "WHERE id = ? AND version = ? RETURNING *"
  ).bind(JSON.stringify({ ...next, snapshotId: challenge?.snapshot_id ?? leg.snapshotId ?? betaSnapshot }),
    day?.startsWith(dailyPrefix) ? next.points : null, day?.startsWith(dailyPrefix) && next.outcome ? Date.now() : null,
    id, row.version).first();
  if (updated) return json(view(updated, challenge, false));
  const current = await db.prepare("SELECT * FROM leg WHERE id = ?").bind(id).first();
  if (!current) return json({ error: "This leg is no longer available. Draw a new club." }, 404);
  return json(view(current, challenge, false), 409);
}

async function restoreUnranked(db, user, key) {
  const row = await latest(db, user, key);
  if (!row || !practiceClubs.has(row.club_id)) return json(null);
  const state = JSON.parse(row.state);
  const saved = await savedUnrankedRoster(db, row, state);
  return json(saved || clubForLeg(row, state) ? view(row, saved) : null);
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
  const platformAccount = sitesIdentity ? request.headers.get("oai-authenticated-user-id") : null;
  const guest = platformAccount ? null : guestFrom(request);
  const rankedRequest = path === "/api/session" || path === "/api/leaderboard" || path.startsWith("/api/daily");
  const google = rankedRequest ? await googleAccount(request, env) : null;
  const account = google ?? platformAccount;
  const user = account ? { id: account } : guest ? { id: "guest:" + guest } : null;
  const day = londonDay();
  const dailyKey = dailyPrefix + day;
  if (!await limitRequest(env.DB, request, account, user)) {
    return json({ error: "Too many requests. Try again in a minute." }, 429, { "Retry-After": "60" });
  }
  if (path.startsWith(googleAuthPath + "/")) {
    const url = new URL(request.url);
    if (request.method === "GET" && path === googleAuthPath + "/start") return beginGoogleSignIn(env, url);
    if (request.method === "GET" && path === googleAuthPath + "/callback") return finishGoogleSignIn(request, env, url);
    if (request.method === "POST" && path === googleAuthPath + "/logout") return googleSignOut(request, env, url);
  }
  if (path === "/api/session" && request.method === "GET") {
    const provider = google ? "google" : platformAccount ? "chatgpt" : null;
    return sessionView(!platformAccount && !guest, provider, env, day);
  }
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
    if (request.method === "GET") return restoreUnranked(env.DB, user, null);
    if (request.method === "POST") return json(view(await start(env.DB, user, null), null));
  }
  if (path === "/api/versus" || path === "/api/quick") {
    const key = path === "/api/versus" ? versusKey : quickKey;
    if (request.method === "GET") return restoreUnranked(env.DB, user, key);
    if (request.method === "POST") return json(view(await startUnranked(env.DB, user, key), null));
  }
  const actions = "(throw|stick|report|checkout)";
  if (path === "/api/challenges" && request.method === "POST") return inviteFriend(env.DB, user, submission.id);
  const invite = new RegExp("^/api/challenges/(" + gameIdPattern + ")(?:/(" + gameIdPattern + ")/" + actions + ")?$").exec(path);
  if (invite) {
    const [, challengeId, id, action] = invite;
    const challenge = await loadFriendChallenge(env.DB, challengeId);
    if (!challenge || !practiceClubs.has(challenge.club_id)) return json({ error: "This challenge is no longer available." }, 404);
    if (!action && ["GET", "POST"].includes(request.method)) {
      return friendGame(env.DB, user, challenge, request.method === "POST");
    }
    if (action && request.method === "POST" && challenge.guest_id === user.id) {
      if (action === "report") return reportAppearance(env.DB, user, id, submission);
      return play(env.DB, user, challengePrefix + challengeId, id, action, submission, challenge);
    }
  }
  const match = new RegExp("^/api/(daily|leg|versus|quick)/(" + gameIdPattern + ")/" + actions + "$").exec(path);
  if (match && request.method === "POST") {
    const [, mode, id, action] = match;
    if (action === "report") return reportAppearance(env.DB, user, id, submission);
    const key = mode === "daily" ? dailyKey : mode === "versus" ? versusKey : mode === "quick" ? quickKey : null;
    return play(env.DB, user, key, id, action, submission);
  }
  return json({ error: "Unknown game action." }, 404);
}

export default {
  async scheduled(controller, env) {
    await deleteInactiveGoogleAccounts(env.DB, controller.scheduledTime);
  },
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) {
      try { return await api(request, env, path); }
      catch (error) {
        console.error("Game API error", path, error.message);
        return json({ error: "The scoreboard is temporarily unavailable. Try again." }, 503);
      }
    }
    const asset = assets[path === "/" ? "/index.html" : path === "/privacy" ? "/privacy.html" : path];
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
