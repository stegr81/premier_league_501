const challengePrefix = "challenge:";
const gameIdPattern = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const gameId = new RegExp("^" + gameIdPattern + "$");

function loadFriendChallenge(db, id) {
  return db.prepare("SELECT * FROM friend_challenge WHERE id = ?").bind(id).first();
}

function resultSummary(leg) {
  return {
    points: leg.points, outcome: leg.outcome, remaining: leg.remaining,
    throws: leg.throws.length, busts: countBusts(leg),
  };
}

async function inviteFriend(db, user, originId) {
  if (typeof originId !== "string" || !gameId.test(originId)) return json({ error: "Invalid leg." }, 400);
  const existing = await db.prepare("SELECT id FROM friend_challenge WHERE origin_leg_id = ? AND host_id = ?")
    .bind(originId, user.id).first();
  if (existing) return json(existing);
  const row = await db.prepare("SELECT * FROM leg WHERE id = ? AND user_id = ? AND (day_key IS NULL OR day_key = ?)")
    .bind(originId, user.id, quickKey).first();
  const state = row && JSON.parse(row.state);
  if (!state?.outcome) return json({ error: "Finish your Practice or Quick 301 leg before inviting a friend." }, 422);
  const pinned = await savedUnrankedRoster(db, row, state);
  const club = pinned ? JSON.parse(pinned.club_json) : clubForLeg(row, state);
  if (!club || !practiceClubs.has(club.id)) {
    return json({ error: "This leg's club data is no longer available for a challenge." }, 404);
  }
  const { appearances, ...roster } = club;
  const saved = await db.prepare(
    "INSERT INTO friend_challenge (id, origin_leg_id, host_id, club_id, snapshot_id, starting_score, club_json, host_result) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (origin_leg_id) DO UPDATE SET origin_leg_id = excluded.origin_leg_id RETURNING id"
  ).bind(crypto.randomUUID(), originId, user.id, club.id, state.snapshotId ?? betaSnapshot,
    row.day_key === quickKey ? quickStartingScore : startingScore, JSON.stringify(roster), JSON.stringify(resultSummary(state))).first();
  return json(saved);
}

async function friendGame(db, user, challenge, join = false) {
  const isHost = challenge.host_id === user.id;
  const key = challengePrefix + challenge.id;
  if (join && !isHost && !challenge.guest_id) {
    challenge = await db.prepare(
      "UPDATE friend_challenge SET guest_id = ? WHERE id = ? AND guest_id IS NULL RETURNING *"
    ).bind(user.id, challenge.id).first() ?? await loadFriendChallenge(db, challenge.id);
  }
  if (!isHost && challenge.guest_id && challenge.guest_id !== user.id) {
    return json({ error: "Another player has already accepted this challenge." }, 403);
  }
  let row = challenge.guest_id ? await latest(db, { id: challenge.guest_id }, key) : null;
  if (join && !isHost && !row) row = await start(db, user, key, challenge);
  const state = row && JSON.parse(row.state);
  return json({
    isHost,
    accepted: Boolean(challenge.guest_id),
    startingScore: challenge.starting_score,
    game: row && !isHost ? view(row, challenge) : null,
    results: state?.outcome ? [JSON.parse(challenge.host_result), resultSummary(state)] : null,
  });
}

function exampleCheckout(row, pinned, seat) {
  const state = JSON.parse(row.state);
  if (!state.outcome) return json({ error: "Finish the game to see an example checkout." }, 422);
  const leg = state.legs ? state.legs[seat] : state;
  if (!leg) return json({ error: "Choose a player." }, 400);
  const club = pinned ? JSON.parse(pinned.club_json) : clubForLeg(row, state);
  if (!club) return json({ error: "This leg's club data is no longer available." }, 404);
  const target = leg.remaining || pinned?.starting_score || (row.day_key === quickKey ? quickStartingScore : startingScore);
  return json(checkoutExample(club.players, state.throws, target));
}
