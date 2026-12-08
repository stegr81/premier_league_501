export const startingScore = 501;
export const quickStartingScore = 301;
export const bullseyePoints = 50;
export const bustLimit = 2;

export function searchKey(name) {
  return name.normalize("NFD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[’']/g, "").replace(/[^\p{Letter}\p{Number}]+/gu, " ").trim();
}

export function newLeg(score = startingScore) {
  return { remaining: score, throws: [], outcome: null, points: null };
}

export function checkoutExample(players, throws, target) {
  const used = new Set(throws.map(entry => entry.player));
  const routes = Array(target + 1).fill(null);
  routes[0] = [];
  for (const [name, appearances] of players) {
    if (used.has(name) || appearances < 1 || appearances > target) continue;
    for (let sum = target; sum >= appearances; sum--) {
      const previous = routes[sum - appearances];
      if (previous && (!routes[sum] || previous.length + 1 < routes[sum].length)) {
        routes[sum] = [...previous, { name, appearances }];
      }
    }
  }
  const total = routes.findLastIndex(Boolean);
  return { target, left: target - total, players: routes[total] };
}

export function availablePoints(remaining) {
  return Math.max(0, bullseyePoints - remaining);
}

export function countBusts(leg) {
  return leg.throws.filter(entry => entry.bust).length;
}

export function stick(leg) {
  const points = availablePoints(leg.remaining);
  if (leg.outcome || points === 0) return null;
  return { ...leg, outcome: "stuck", points };
}

export function recordThrow(leg, player) {
  if (leg.outcome || leg.throws.some(entry => entry.player === player.name)) return null;
  const bust = player.appearances > leg.remaining;
  const remaining = bust ? leg.remaining : leg.remaining - player.appearances;
  const outOfThrows = bust && countBusts(leg) + 1 >= bustLimit;
  const outcome = outOfThrows ? "game-over" : remaining === 0 ? "bullseye" : null;
  const points = outOfThrows ? 0 : outcome === "bullseye" ? bullseyePoints : null;
  const entry = { player: player.name, appearances: player.appearances, remaining, bust };
  return { remaining, outcome, points, throws: [...leg.throws, entry] };
}

export function newVersus() {
  return { legs: [newLeg(), newLeg()], turn: 0, throws: [], lastMove: null, outcome: null, winner: null };
}

export function recordVersusMove(match, action, player, rosterSize) {
  if (match.outcome) return null;
  const { turn } = match;
  const current = match.legs[turn];
  if (action === "throw" && (!player || match.throws.some(entry => entry.player === player.name))) return null;
  const played = action === "stick" ? stick(current) : recordThrow(current, player);
  if (!played) return null;

  let legs = [...match.legs];
  legs[turn] = played;
  const entry = action === "throw" ? played.throws.at(-1) : null;
  const throws = entry ? [...match.throws, { ...entry, seat: turn }] : match.throws;
  const next = { ...match, legs, throws, lastMove: { seat: turn, action } };
  if (played.outcome === "bullseye") return { ...next, outcome: "bullseye", winner: turn };

  if (throws.length === rosterSize) {
    legs = legs.map(leg => leg.outcome ? leg : {
      ...leg, outcome: "exhausted", points: availablePoints(leg.remaining),
    });
    next.legs = legs;
  }
  if (legs.every(leg => leg.outcome)) {
    const difference = legs[0].points - legs[1].points;
    return { ...next, outcome: "points", winner: difference === 0 ? null : difference > 0 ? 0 : 1 };
  }
  if (!legs[1 - turn].outcome) next.turn = 1 - turn;
  return next;
}
