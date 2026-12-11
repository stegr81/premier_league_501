const betaSnapshot = "2026-12-02";
const dailyPrefix = "daily:";
const guestCookie = "__Host-pl501_guest";

function guestFrom(request) {
  const cookie = request.headers.get("Cookie") ?? "";
  return cookie.match(/(?:^|;\s*)__Host-pl501_guest=([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})(?:;|$)/)?.[1];
}

async function withinRate(db, subject, limit) {
  const minute = Math.floor(Date.now() / 60000);
  const row = await db.prepare(
    "INSERT INTO api_rate_window (subject, minute, requests) VALUES (?, ?, 1) " +
    "ON CONFLICT (subject) DO UPDATE SET requests = CASE WHEN minute = excluded.minute " +
    "THEN requests + 1 ELSE 1 END, minute = excluded.minute " +
    "WHERE minute <> excluded.minute OR requests < ? RETURNING requests"
  ).bind(subject, minute, limit).first();
  if (row && Math.random() < 1 / 128) {
    await db.prepare("DELETE FROM api_rate_window WHERE minute < ?").bind(minute - 10).run();
  }
  return Boolean(row);
}

async function limitRequest(db, request, account, user) {
  if (!account) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const minute = Math.floor(Date.now() / 60000);
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + ":" + minute));
    const network = Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
    if (!await withinRate(db, "network:" + network, 180)) return false;
  }
  return !user || withinRate(db, "player:" + user.id, 60);
}

function beerTipLink(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function sessionView(needsGuest, rankedProvider, env, day) {
  const headers = needsGuest ? {
    "Set-Cookie": guestCookie + "=" + crypto.randomUUID() + "; Path=/; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax",
  } : {};
  return json({
    rankedEligible: Boolean(rankedProvider), rankedProvider, day,
    chatgptAvailable: sitesIdentity, googleAvailable: googleConfigured(env),
    beerTipUrl: beerTipLink(env.BEER_TIP_URL),
    snapshot: practiceSnapshot, leagueThrough: practiceLeagueThrough,
  }, 200, headers);
}

function loadDaily(db, day) {
  return db.prepare("SELECT * FROM daily_challenge WHERE day_key = ?").bind(day).first();
}

async function dailyClubOrder(cycle) {
  const encoder = new TextEncoder();
  const clubs = await Promise.all(practiceClubData.map(async club => {
    const hash = await crypto.subtle.digest("SHA-256", encoder.encode("daily:" + cycle + ":" + club.id));
    return { club, order: new DataView(hash).getUint32(0) };
  }));
  return clubs.sort((a, b) => a.order - b.order || a.club.id.localeCompare(b.club.id)).map(entry => entry.club);
}

async function dailyChallenge(db, day) {
  const existing = await loadDaily(db, day);
  if (existing) return existing;
  const days = Date.parse(day.slice(dailyPrefix.length)) / 86400000;
  const count = practiceClubData.length;
  const cycle = Math.floor(days / count);
  const slot = days % count;
  const order = await dailyClubOrder(cycle);
  if (slot < 2 && count > 2) {
    const previousOrder = await dailyClubOrder(cycle - 1);
    if (order[0].id === previousOrder.at(-1).id) [order[0], order[1]] = [order[1], order[0]];
  }
  const club = order[slot];
  const inserted = await db.prepare(
    "INSERT INTO daily_challenge (day_key, snapshot_id, club_json) VALUES (?, ?, ?) " +
    "ON CONFLICT (day_key) DO NOTHING RETURNING *"
  ).bind(day, practiceSnapshot, JSON.stringify(club)).first();
  return inserted ?? loadDaily(db, day);
}

async function reportAppearance(db, user, id, submission) {
  const { index } = submission;
  const note = typeof submission.note === "string" ? submission.note.trim() : "";
  if (!Number.isInteger(index) || index < 0 || note.length > 400) {
    return json({ error: "Invalid appearance report." }, 400);
  }
  const row = await db.prepare("SELECT * FROM leg WHERE id = ? AND user_id = ?").bind(id, user.id).first();
  if (!row) return json({ error: "That guess is no longer available to report." }, 404);
  const state = JSON.parse(row.state);
  const entry = state.throws[index];
  if (!entry) return json({ error: "That guess is no longer available to report." }, 404);
  const daily = row.day_key?.startsWith(dailyPrefix) ? await loadDaily(db, row.day_key) : null;
  const snapshot = daily?.snapshot_id ?? state.snapshotId ?? betaSnapshot;
  await db.prepare(
    "INSERT INTO appearance_report (leg_id, throw_index, club_id, player, appearances, snapshot_id, note, created_at) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (leg_id, throw_index) DO NOTHING"
  ).bind(id, index, row.club_id, entry.player, entry.appearances, snapshot, note, Date.now()).run();
  return json({ reported: true });
}
