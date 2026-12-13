import { startingScore, quickStartingScore, bustLimit, availablePoints, countBusts, newLeg, searchKey } from "./leg.mjs";
import { createEffects } from "./effects.mjs";

let roster = [];
let snapshot = null;
let busy = false;

const segments = ["abcefg", "bc", "abdeg", "abcdg", "bcdf", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
const form = document.querySelector("#guess-form");
const input = document.querySelector("#guess");
const suggestions = document.querySelector("#suggestions");
const display = document.querySelector(".display");
const digits = document.querySelector("#digits");
const score = document.querySelector("#score");
const meter = document.querySelector("#meter-fill");
const status = document.querySelector("#status");
const note = document.querySelector("#form-note");
const history = document.querySelector("#history");
const count = document.querySelector("#throws");
const empty = document.querySelector("#empty-board");
const throwButton = document.querySelector("#throw");
const rules = document.querySelector("#rules");
const stickButton = document.querySelector("#stick");
const bustCount = document.querySelector("#bust-count");
const bustLights = document.querySelectorAll(".bust-lights i");
const effects = createEffects(
  document.querySelector("#sound-toggle"),
  document.querySelector("#celebration"),
  document.querySelector("#podium-confetti"),
);
const clubName = document.querySelector("#club");
const clubData = document.querySelector("#club-data");
const clubMark = document.querySelector("#club-mark");
const leaderboardPanel = document.querySelector(".league-table");
const leagueStatus = document.querySelector("#league-status");
const standings = document.querySelector("#standings");
const newLegButton = document.querySelector("#new-leg");
const dailyButton = document.querySelector("#daily-mode");
const soloButton = document.querySelector("#solo-mode");
const quickButton = document.querySelector("#quick-mode");
const versusButton = document.querySelector("#versus-mode");
const versusScores = document.querySelector("#versus-scores");
const scoreLabel = document.querySelector("#score-label");
const guessLabel = document.querySelector("#guess-label");
const dailyStart = document.querySelector("#daily-start");
const dailyStartStatus = document.querySelector("#daily-start-status");
const entryPractice = document.querySelector("#entry-practice");
const dailyEntryNote = document.querySelector("#daily-entry-note");
const startForm = document.querySelector("#start-form");
const nickname = document.querySelector("#nickname");
const startButton = document.querySelector("#daily-start-button");
const signIn = document.querySelector("#daily-sign-in");
const googleSignIn = document.querySelector("#daily-google-sign-in");
const googlePrivacy = document.querySelector("#google-privacy");
const googleRankedAccount = document.querySelector("#google-ranked-account");
const googleSignOutButton = document.querySelector("#google-sign-out");
const googleSignOutStatus = document.querySelector("#google-sign-out-status");
const snapshotDate = document.querySelector("#snapshot-date");
const legSnapshot = document.querySelector("#leg-snapshot");
const legSnapshotDate = document.querySelector("#leg-snapshot-date");
const leagueCoverageDate = document.querySelector("#league-coverage-date");
const reportDialog = document.querySelector("#appearance-report");
const reportForm = document.querySelector("#report-form");
const reportDetails = document.querySelector("#report-details");
const reportNote = document.querySelector("#report-note");
const reportStatus = document.querySelector("#report-status");
const reportSubmit = document.querySelector("#submit-report");
const beerTip = document.querySelector("#beer-tip");
const dataToggle = document.querySelector("#data-toggle");
const dataNote = document.querySelector("#data-note");
const resultActions = document.querySelector("#result-actions");
const inviteButton = document.querySelector("#invite-friend");
const shareButton = document.querySelector("#share-score");
const shareDialog = document.querySelector("#share-dialog");
const shareText = document.querySelector("#share-text");
const shareStatus = document.querySelector("#share-status");
const sendShare = document.querySelector("#send-share");
const openInvite = document.querySelector("#open-invite");
const inviteNote = document.querySelector("#invite-note");
const checkoutDialog = document.querySelector("#checkout-dialog");
const checkoutStatus = document.querySelector("#checkout-status");
const checkoutPlayers = document.querySelector("#checkout-players");
const checkoutSeat = document.querySelector("#checkout-seat");
const friendPanel = document.querySelector("#friend-challenge");
const friendStatus = document.querySelector("#friend-status");
const acceptChallenge = document.querySelector("#accept-challenge");
const refreshChallenge = document.querySelector("#refresh-challenge");
const resendChallenge = document.querySelector("#resend-challenge");
const leaveChallenge = document.querySelector("#leave-challenge");
const recentChallenge = document.querySelector("#recent-challenge");
const snapshotFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatSnapshot = date => snapshotFormatter.format(new Date(date + "T00:00:00Z"));
const initialStatus = status.textContent;
const defaultNote = note.textContent;
const modeHashes = { daily: "", leg: "#practice", quick: "#quick-301", versus: "#two-player" };
const challengeHash = /^#challenge=([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const challengeId = challengeHash.exec(location.hash)?.[1];
const recentChallengeKey = "pl501-latest-invite";
let mode = challengeId ? "challenges" : Object.keys(modeHashes).find(key => modeHashes[key] === location.hash) ?? "daily";
let friendGame = null;
let session = null;
let reportTarget = null;
let match = null;
let leg = newLeg();
let matches = [];
let highlighted = -1;
let selected = null;
const visualViewport = window.visualViewport;
const inlineResults = matchMedia("(max-width: 760px), (pointer: coarse)");

function setNote(message = defaultNote, error = false) {
  note.textContent = message;
  note.classList.toggle("error", error);
  input.setAttribute("aria-invalid", String(error));
}

function isUsed(player) {
  return (match?.throws ?? leg.throws).some(entry => entry.player === player.name);
}

function finished() {
  return match ? Boolean(match.outcome) : Boolean(leg.outcome);
}

function playerLabel(seat) {
  return "Player " + (seat + 1);
}

function renderVersus() {
  const versus = mode === "versus";
  versusScores.hidden = !versus;
  leaderboardPanel.hidden = mode !== "daily";
  versusScores.replaceChildren();
  scoreLabel.textContent = match ? playerLabel(match.winner ?? match.turn) + " · Left" : "Points remaining";
  guessLabel.textContent = match?.outcome ? "Match finished" : match ? playerLabel(match.turn) + "’s throw" : "Your throw";
  if (!versus) return;
  for (const [seat, playerLeg] of (match?.legs ?? [leg, leg]).entries()) {
    const card = document.createElement("div");
    const name = document.createElement("span");
    const value = document.createElement("strong");
    const detail = document.createElement("small");
    const active = match && (match.outcome ? match.winner === seat : match.turn === seat);
    card.className = active ? "versus-seat active" : "versus-seat";
    name.textContent = playerLabel(seat);
    value.textContent = playerLeg.remaining;
    const busts = countBusts(playerLeg) + " / " + bustLimit + " busts";
    detail.textContent = playerLeg.outcome ? playerLeg.points + " pts banked" :
      active ? "At the oche · " + busts : busts;
    card.append(name, value, detail);
    versusScores.append(card);
  }
}

function renderScore() {
  const value = String(leg.remaining);
  digits.replaceChildren();
  for (const number of value) {
    const digit = document.createElement("span");
    digit.className = "digit";
    for (const segment of "abcdefg") {
      const item = document.createElement("i");
      item.className = segments[Number(number)].includes(segment) ? "seg on" : "seg";
      digit.append(item);
    }
    digits.append(digit);
  }
  score.value = value;
  meter.style.width = (100 * leg.remaining / (snapshot?.startingScore ?? initialScore())) + "%";
  const throwCount = (match?.throws ?? leg.throws).length;
  count.textContent = throwCount + (throwCount === 1 ? " throw" : " throws");
  empty.hidden = throwCount > 0;
  const usedBusts = countBusts(leg);
  bustCount.textContent = usedBusts + " / " + bustLimit + " busts";
  bustLights.forEach((light, index) => light.classList.toggle("used", index < usedBusts));
  renderVersus();
  renderControls();
}

function closeSuggestions() {
  matches = [];
  highlighted = -1;
  suggestions.hidden = true;
  suggestions.replaceChildren();
  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
}

function matchingPlayers(key) {
  if (key.length < 2) return [];
  const matches = roster.filter(player =>
    key.split(" ").every(part => player.key.split(" ").some(word => word.startsWith(part))));
  return matches.sort((a, b) => {
    const rank = player => player.key === key ? 0 : player.key.startsWith(key) ? 1 : 2;
    return rank(a) - rank(b);
  });
}

function showSuggestions() {
  closeSuggestions();
  if (selected?.name === input.value) return;
  matches = matchingPlayers(searchKey(input.value)).filter(player => !isUsed(player)).slice(0, 6);
  if (!matches.length) return;
  for (const [index, player] of matches.entries()) {
    const item = document.createElement("li");
    item.setAttribute("role", "presentation");
    const option = document.createElement("button");
    option.type = "button";
    option.tabIndex = -1;
    option.id = "match-" + index;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.textContent = player.name;
    option.addEventListener("click", () => choose(player, throwButton));
    item.append(option);
    suggestions.append(item);
  }
  suggestions.hidden = false;
  input.setAttribute("aria-expanded", "true");
  placeSuggestions();
  keepInputVisible();
}

function placeSuggestions() {
  if (suggestions.hidden) return;
  const top = visualViewport?.offsetTop ?? 0;
  const height = visualViewport?.height ?? window.innerHeight;
  if (inlineResults.matches) {
    suggestions.style.maxHeight = Math.max(88, Math.min(176, height - 95)) + "px";
    return;
  }
  const field = input.getBoundingClientRect();
  const above = field.top - top;
  const below = top + height - field.bottom;
  const desiredHeight = Math.min(suggestions.scrollHeight, 212);
  const openAbove = below < desiredHeight + 8 && above > below;
  suggestions.dataset.side = openAbove ? "above" : "below";
  suggestions.style.maxHeight = Math.max(44, Math.min(212, (openAbove ? above : below) - 8)) + "px";
}

function keepInputVisible() {
  if (!inlineResults.matches || suggestions.hidden || document.activeElement !== input) return;
  const top = visualViewport?.offsetTop ?? 0;
  const bottom = top + (visualViewport?.height ?? window.innerHeight);
  const roomAboveInput = Math.max(0, input.getBoundingClientRect().top - top - 8);
  const firstOptionsBottom = suggestions.getBoundingClientRect().top + Math.min(suggestions.offsetHeight, 98);
  const scroll = Math.min(roomAboveInput, firstOptionsBottom + 8 - bottom);
  if (scroll > 0) window.scrollBy({ top: scroll, behavior: "instant" });
}

function choose(player, focusTarget = input) {
  selected = player;
  input.value = player.name;
  closeSuggestions();
  setNote("Player selected. Press Throw to submit.");
  if (focusTarget !== input) input.blur();
  focusTarget.focus();
}

function highlight(index) {
  highlighted = index;
  const options = suggestions.querySelectorAll("button");
  for (const [position, option] of options.entries()) {
    option.setAttribute("aria-selected", String(position === index));
  }
  const option = options[index];
  input.setAttribute("aria-activedescendant", option.id);
  option.scrollIntoView({ block: "nearest" });
}

function addHistory(entry, index) {
  const row = document.createElement("li");
  const name = document.createElement("span");
  const appearances = document.createElement("span");
  const left = document.createElement("span");
  name.textContent = entry.player;
  if (entry.seat !== undefined) {
    const seat = document.createElement("small");
    seat.className = "seat-tag";
    seat.textContent = playerLabel(entry.seat);
    name.append(seat);
  }
  appearances.textContent = entry.bust ? String(entry.appearances) : "−" + entry.appearances;
  left.textContent = entry.remaining;
  if (entry.bust || entry.remaining === 0) {
    row.className = entry.bust ? "bust" : "checkout";
    const tag = document.createElement("small");
    tag.textContent = entry.bust ? "Bust" : "Bullseye";
    name.append(tag);
  }
  const report = document.createElement("button");
  report.type = "button";
  report.className = "report-total";
  report.textContent = "Report this total";
  report.setAttribute("aria-label", "Report appearance total for " + entry.player);
  report.addEventListener("click", () => {
    reportTarget = { endpoint: gameEndpoint() + "/" + snapshot.id + "/report", index };
    reportDetails.textContent = snapshot.club.name + " · " + entry.player + " · " +
      entry.appearances + " appearances · " + formatSnapshot(snapshot.snapshot) + " snapshot";
    reportNote.value = "";
    reportStatus.textContent = "";
    reportSubmit.disabled = false;
    reportDialog.showModal();
  });
  name.append(report);
  row.append(name, appearances, left);
  history.prepend(row);
  history.scrollTop = 0;
}

input.addEventListener("input", () => {
  selected = null;
  setNote();
  showSuggestions();
});
input.addEventListener("focus", showSuggestions);
input.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeSuggestions();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    if (!matches.length) showSuggestions();
    if (!matches.length) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const start = highlighted < 0 && step < 0 ? 0 : highlighted;
    highlight((start + step + matches.length) % matches.length);
  } else if (event.key === "Enter" && highlighted >= 0) {
    event.preventDefault();
    choose(matches[highlighted]);
  }
});
// A tap can blur the field before the browser dispatches its native button click.
document.addEventListener("click", event => {
  if (!form.contains(event.target)) closeSuggestions();
});
window.addEventListener("scroll", placeSuggestions, { passive: true });
window.addEventListener("resize", placeSuggestions);
visualViewport?.addEventListener("resize", () => {
  placeSuggestions();
  keepInputVisible();
});
visualViewport?.addEventListener("scroll", placeSuggestions, { passive: true });

function renderControls() {
  const inactive = busy || !snapshot || finished();
  const awaitingStart = !snapshot && (mode === "daily" || mode === "challenges");
  document.querySelector(".fixture").hidden = awaitingStart;
  document.querySelector(".game").hidden = awaitingStart;
  const points = availablePoints(leg.remaining);
  input.disabled = inactive;
  throwButton.disabled = inactive;
  stickButton.disabled = inactive || points === 0;
  stickButton.textContent = finished() || !points ? "Stick" : "Stick · " + points + " pts";
  newLegButton.hidden = mode === "daily" || mode === "challenges";
  newLegButton.disabled = busy || !session;
  dailyStart.hidden = mode !== "daily" || Boolean(snapshot);
  startForm.hidden = !session?.rankedEligible;
  signIn.hidden = !session?.chatgptAvailable || session.rankedEligible;
  googleSignIn.hidden = !session?.googleAvailable || session.rankedEligible;
  googlePrivacy.hidden = !session?.googleAvailable || session.rankedProvider === "chatgpt";
  googleRankedAccount.hidden = mode !== "daily" || session?.rankedProvider !== "google";
  googleSignOutButton.disabled = busy;
  entryPractice.hidden = Boolean(session?.rankedEligible);
  entryPractice.disabled = !session || busy;
  dailyEntryNote.textContent = session?.rankedEligible ? "One ranked leg per day. Your progress is saved until midnight UK time." :
    session && !session.chatgptAvailable && !session.googleAvailable ?
      "Ranked sign-in is coming soon. You can play Practice without signing in." :
      "Practice is free to play without signing in. The ranked leg resets at midnight UK time.";
  startButton.disabled = busy || !session?.rankedEligible;
  resultActions.hidden = !snapshot || !finished();
  inviteButton.hidden = mode !== "leg" && mode !== "quick";
  acceptChallenge.disabled = busy;
  refreshChallenge.disabled = busy;
  leaveChallenge.disabled = busy;
  recentChallenge.hidden = mode === "challenges" || !recentChallenge.hasAttribute("href");
  for (const [name, button] of [["daily", dailyButton], ["leg", soloButton], ["quick", quickButton], ["versus", versusButton]]) {
    button.disabled = !session || (name !== mode && busy);
    button.setAttribute("aria-pressed", String(name === mode));
  }
}

function gameEndpoint() {
  return "/api/" + mode + (mode === "challenges" ? "/" + challengeId : "");
}

function initialScore() {
  return mode === "quick" ? quickStartingScore : mode === "challenges" && friendGame ? friendGame.startingScore : startingScore;
}

function boardTitle() {
  if (mode === "daily") return "Daily Leg";
  if (mode === "challenges") return "Friend challenge";
  return "Drawing a club…";
}

async function request(path, body) {
  const options = body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok && response.status !== 409) {
    const error = new Error(data.error || "The scoreboard is unavailable.");
    error.status = response.status;
    throw error;
  }
  if (response.status === 409) data.replayed = true;
  return data;
}

function scoreLine(result) {
  const throws = typeof result.throws === "number" ? result.throws : result.throws.length;
  const busts = result.busts ?? countBusts(result);
  const label = { bullseye: "Bullseye", stuck: "Stuck", "game-over": "Busted out", exhausted: "Roster used up" };
  const outcome = label[result.outcome] ?? "Leg unfinished";
  const points = result.points === null ? "" : " · " + result.points + " pts";
  return outcome + points + " · " + result.remaining + " left · " + throws +
    (throws === 1 ? " throw" : " throws") + " · " + busts + (busts === 1 ? " bust" : " busts");
}

function applyFriendGame(data) {
  friendGame = data;
  if (data.isHost) rememberChallenge(challengeId);
  acceptChallenge.hidden = data.isHost || Boolean(data.game);
  refreshChallenge.hidden = Boolean(data.results) || (!data.isHost && !data.game?.leg.outcome);
  refreshChallenge.textContent = data.accepted ? "Check result" : "Check status";
  resendChallenge.hidden = !data.isHost || data.accepted;
  leaveChallenge.hidden = !data.isHost && !data.results;
  leaveChallenge.textContent = data.startingScore === quickStartingScore ? "Back to Quick 301" : "Back to Practice";
  if (data.game) applySnapshot(data.game);
  else resetBoard(boardTitle());
  if (data.results) {
    friendStatus.textContent = data.results.map((result, index) => {
      const you = index === Number(!data.isHost);
      return (you ? "You" : "Your friend") + " — " + scoreLine(result);
    }).join("\n");
  } else if (data.isHost) {
    friendStatus.textContent = data.accepted ? "Your friend has started. You can keep playing and check back for their score." :
      "Your " + data.startingScore + " leg is saved. Share the link and your friend can play whenever they’re ready.";
  } else if (data.game?.leg.outcome) {
    friendStatus.textContent = "Your leg is saved. Check back for the result.";
  } else {
    friendStatus.textContent = data.game ? "Your friend played the same club and appearance data." :
      "Your friend has set you a " + data.startingScore + " challenge. Accept to reveal the club and play without signing in.";
  }
}

acceptChallenge.addEventListener("click", async () => {
  await drawClub();
  if (snapshot) input.focus();
});
refreshChallenge.addEventListener("click", () => void drawClub(true));
resendChallenge.addEventListener("click", () => shareChallenge(challengeId, friendGame.startingScore));
leaveChallenge.addEventListener("click", () => setMode(friendGame.startingScore === quickStartingScore ? "quick" : "leg"));

function rememberChallenge(id) {
  const hash = "#challenge=" + id;
  recentChallenge.href = "/" + hash;
  try { localStorage.setItem(recentChallengeKey, hash); } catch {}
  renderControls();
}

function shareChallenge(id, score) {
  showShare("Challenge a friend", "Can you beat me at Premier League " + score + "?",
    new URL("/#challenge=" + id, location.origin).href);
}

function showShare(title, message = "", url = "") {
  document.querySelector("#share-title").textContent = title;
  shareText.value = url ? message + "\n" + url : message;
  shareStatus.textContent = "";
  document.querySelector("#copy-share").disabled = !message;
  shareText.hidden = !message;
  sendShare.hidden = !navigator.share || !message;
  openInvite.hidden = title !== "Challenge a friend" || !url;
  inviteNote.hidden = openInvite.hidden;
  if (url) openInvite.href = url;
  if (!shareDialog.open) shareDialog.showModal();
}

shareButton.addEventListener("click", () => {
  const name = { daily: "Daily Leg", leg: "Practice", versus: "Two Player", quick: "Quick 301", challenges: "Friend challenge" };
  const title = "Premier League 501 · " + name[mode];
  const club = mode === "daily" ? "" : " · " + snapshot.club.name;
  const summary = match ? [
    match.winner === null ? "Draw" : playerLabel(match.winner) + " wins",
    ...match.legs.map((result, seat) => playerLabel(seat) + " — " + scoreLine(result)),
  ].join("\n") : scoreLine(leg);
  showShare("Share scorecard", title + club + "\n" + summary,
    new URL(modeHashes[mode] || "/", location.origin + "/").href);
});

inviteButton.addEventListener("click", async () => {
  const title = "Challenge a friend";
  const { id: legId, startingScore: score } = snapshot;
  showShare(title);
  shareStatus.textContent = "Creating your challenge…";
  try {
    const { id } = await request("/api/challenges", { id: legId });
    rememberChallenge(id);
    if (shareDialog.open && document.querySelector("#share-title").textContent === title) {
      shareChallenge(id, score);
    }
  } catch (error) {
    if (shareDialog.open) shareStatus.textContent = error.message;
  }
});

document.querySelector("#copy-share").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(shareText.value);
    shareStatus.textContent = "Copied.";
  } catch {
    shareText.focus();
    shareText.select();
    shareStatus.textContent = "Select and copy the text above.";
  }
});

sendShare.addEventListener("click", async () => {
  try { await navigator.share({ text: shareText.value }); }
  catch (error) {
    if (error.name !== "AbortError") shareStatus.textContent = "Copy the text above to share it.";
  }
});

let checkoutRequest = 0;
async function showCheckout() {
  const current = ++checkoutRequest;
  checkoutStatus.textContent = "Looking for a checkout…";
  checkoutPlayers.replaceChildren();
  try {
    const result = await request(gameEndpoint() + "/" + snapshot.id + "/checkout", { seat: Number(checkoutSeat.value) });
    if (current !== checkoutRequest || !checkoutDialog.open) return;
    const { target, left, players } = result;
    checkoutStatus.textContent = left === 0 ? "An example from " + target + " using unguessed players." :
      players.length ? "No exact checkout from " + target + " with unguessed players. The closest leaves " + left + "." :
      "No unguessed player in this snapshot can take points off " + target + ".";
    for (const player of players) {
      const item = document.createElement("li");
      item.textContent = player.name + " · " + player.appearances + " appearances";
      checkoutPlayers.append(item);
    }
  } catch (error) {
    if (current === checkoutRequest && checkoutDialog.open) checkoutStatus.textContent = error.message;
  }
}

document.querySelector("#example-checkout").addEventListener("click", () => {
  document.querySelector("#checkout-seat-label").hidden = !match;
  checkoutSeat.value = String(match?.winner ?? match?.turn ?? 0);
  checkoutDialog.showModal();
  void showCheckout();
});
checkoutSeat.addEventListener("change", () => void showCheckout());

function renderResult() {
  const entry = leg.throws.at(-1);
  display.classList.remove("bullseye", "game-over", "stuck", "bust");
  if (match) {
    renderMatchResult();
    return;
  }
  if (leg.outcome) display.classList.add(leg.outcome);
  if (leg.outcome === "bullseye") {
    status.textContent = "Bullseye! " + leg.points + " points in " + leg.throws.length +
      (leg.throws.length === 1 ? " throw." : " throws.");
  } else if (leg.outcome === "stuck") {
    status.textContent = "Stuck on " + leg.remaining + ". You banked " + leg.points + " points.";
  } else if (leg.outcome === "game-over") {
    const end = countBusts(leg) >= bustLimit ? "Second bust!" : "Bust!";
    status.textContent = end + " Leg over, 0 points.";
  } else if (entry?.bust) {
    status.textContent = "Bust! " + entry.player + " has " + entry.appearances + " appearances. " +
      leg.remaining + " left. One more bust ends the leg.";
  } else {
    status.textContent = entry ? entry.player + " takes off " + entry.appearances + ". " + leg.remaining + " left." : initialStatus;
  }
}

function renderMatchResult() {
  if (match.outcome === "bullseye") {
    display.classList.add("bullseye");
    status.textContent = playerLabel(match.winner) + " wins with a bullseye!";
  } else if (match.outcome) {
    status.textContent = match.winner === null ? "Draw. Both players banked " + match.legs[0].points + " points." :
      playerLabel(match.winner) + " wins " + match.legs[match.winner].points + "–" + match.legs[1 - match.winner].points + "!";
  } else if (!match.lastMove) {
    status.textContent = "Player 1 starts. Each footballer can be used once.";
  } else {
    const { seat, action } = match.lastMove;
    const played = match.legs[seat];
    const entry = played.throws.at(-1);
    const summary = action === "stick" ? " banked " + played.points + " points." :
      entry.bust ? played.outcome ? " busted twice. 0 points." : " busted with " + entry.player + "." :
      " took off " + entry.appearances + " with " + entry.player + ".";
    status.textContent = playerLabel(seat) + summary + " " + playerLabel(match.turn) + " to throw.";
  }
}

function applySnapshot(data) {
  snapshot = data;
  match = data.match ?? null;
  leg = match ? match.legs[match.winner ?? match.turn] : data.leg;
  legSnapshot.hidden = data.snapshot === session.snapshot;
  legSnapshotDate.dateTime = data.snapshot;
  legSnapshotDate.textContent = formatSnapshot(data.snapshot);
  if (data.roster) {
    roster = data.roster.map(name => ({
      name, key: searchKey(name), baseKey: searchKey(name.replace(/ \([\d/–]+\)(?: \(b\. \d{4}\))?$/, "")),
    }))
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
    clubName.textContent = data.club.name;
    clubMark.dataset.club = data.club.id;
    clubMark.firstElementChild.textContent = data.club.mark;
    clubData.textContent = [
      data.daily && "Progress saved until midnight UK time",
      data.club.provisional && "Provisional club data",
    ].filter(Boolean).join(" · ");
  }
  selected = null;
  input.value = "";
  closeSuggestions();
  setNote();
  history.replaceChildren();
  (match?.throws ?? leg.throws).forEach(addHistory);
  renderScore();
  renderResult();
}

async function loadLeaderboard() {
  try {
    const { entries } = await request("/api/leaderboard");
    const body = standings.tBodies[0];
    body.replaceChildren();
    for (const entry of entries) {
      const row = body.insertRow();
      if (entry.isYou) row.className = "your-rank";
      for (const value of [entry.rank, entry.name + (entry.isYou ? " (you)" : ""), entry.played, entry.best, entry.total]) {
        row.insertCell().textContent = value;
      }
    }
    standings.hidden = !entries.length;
    leagueStatus.textContent = entries.length ? "" : "Finish a Daily Leg to post your first score.";
  } catch (error) {
    leagueStatus.textContent = error.message;
  }
}

async function drawClub(restore = false) {
  if (busy) return;
  busy = true;
  if (!restore) dailyStartStatus.textContent = "";
  renderControls();
  effects.clearCelebration();
  try {
    const endpoint = gameEndpoint();
    if (mode === "challenges") {
      applyFriendGame(await request(endpoint, restore ? undefined : {}));
      return;
    }
    const current = restore && (mode !== "daily" || session.rankedEligible) ? await request(endpoint) : null;
    if (current) applySnapshot(current);
    else if (mode === "daily" && restore) resetBoard("Daily Leg");
    else applySnapshot(await request(endpoint, mode === "daily" ? { nickname: nickname.value.trim() } : {}));
  } catch (error) {
    if (mode === "challenges") friendStatus.textContent = error.message;
    else if (mode === "daily" && !snapshot) dailyStartStatus.textContent = error.message;
    else {
      if (!snapshot && mode !== "daily") clubName.textContent = "Club draw unavailable";
      setNote(error.message, true);
    }
  } finally {
    busy = false;
    renderControls();
  }
}

async function play(action, player) {
  if (busy || !snapshot || finished()) return;
  busy = true;
  renderControls();
  if (action === "throw") effects.throwDart();
  else effects.enableAudio();
  let expired = false;
  try {
    const data = await request(gameEndpoint() + "/" + snapshot.id + "/" + action, {
      player, version: snapshot.version,
    });
    applySnapshot(data);
    if (!data.replayed) {
      const entry = (match?.throws ?? leg.throws).at(-1);
      const impactAt = action === "throw" ? effects.landDart() : null;
      if (action === "throw" && entry?.bust) {
        void display.offsetWidth;
        display.classList.add("bust");
        effects.react("bust", impactAt);
      } else if (match) {
        if (match.outcome === "bullseye") effects.react("bullseye", impactAt);
        else if (action === "stick") effects.react("stuck", impactAt);
      } else if (leg.outcome) {
        effects.react(leg.outcome, impactAt);
      }
    }
    if (mode === "daily" && leg.outcome) void loadLeaderboard();
    if (mode === "challenges" && leg.outcome) {
      try { applyFriendGame(await request(gameEndpoint())); }
      catch (error) { friendStatus.textContent = error.message; }
    }
  } catch (error) {
    expired = mode === "daily" && error.status === 404;
    setNote(error.message, true);
  } finally {
    busy = false;
    renderControls();
    if (finished()) shareButton.focus({ preventScroll: true });
    else if (!inlineResults.matches) input.focus();
  }
  if (expired) {
    await drawClub(true);
    if (!snapshot) dailyStartStatus.textContent = "A new Daily Leg is available.";
  }
}

stickButton.addEventListener("click", () => void play("stick"));
form.addEventListener("submit", event => {
  event.preventDefault();
  if (busy || !snapshot || finished()) return;
  const key = searchKey(input.value);
  const exact = roster.filter(player => player.key === key);
  const available = matchingPlayers(key).filter(player => !isUsed(player));
  const duplicateName = roster.filter(player => player.baseKey === key).length > 1;
  const player = selected ?? (exact.length === 1 ? exact[0] : !duplicateName && available.length === 1 ? available[0] : null);
  if (!player) {
    input.focus();
    showSuggestions();
    setNote(available.length ? "Choose a player from the list." : "Enter the name of an unused player for this club.", true);
    return;
  }
  if (isUsed(player)) {
    input.focus();
    setNote(player.name + " has already been used this leg.", true);
    return;
  }
  void play("throw", player.name);
});

newLegButton.addEventListener("click", async () => {
  await drawClub();
  if (!inlineResults.matches) input.focus();
});

startForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy || snapshot || !session?.rankedEligible) return;
  await drawClub();
  if (snapshot && !inlineResults.matches) input.focus();
});

reportForm.addEventListener("submit", async event => {
  event.preventDefault();
  const { endpoint, index } = reportTarget;
  reportSubmit.disabled = true;
  try {
    await request(endpoint, { index, note: reportNote.value.trim() });
    if (reportTarget?.endpoint === endpoint && reportTarget.index === index) {
      reportStatus.textContent = "Report received. Thanks for flagging it.";
    }
  } catch (error) {
    if (reportTarget?.endpoint === endpoint && reportTarget.index === index) {
      reportStatus.textContent = error.message;
      reportSubmit.disabled = false;
    }
  }
});
document.querySelector("#close-report").addEventListener("click", () => reportDialog.close());

function resetBoard(title) {
  snapshot = null;
  match = null;
  leg = newLeg(initialScore());
  roster = [];
  selected = null;
  legSnapshot.hidden = true;
  input.value = "";
  clubName.textContent = title;
  clubData.textContent = "";
  delete clubMark.dataset.club;
  clubMark.firstElementChild.textContent = String(initialScore());
  history.replaceChildren();
  closeSuggestions();
  setNote();
  renderScore();
  renderResult();
}

function setMode(nextMode) {
  if (busy || mode === nextMode) return;
  mode = nextMode;
  window.history.replaceState(null, "", location.pathname + location.search + modeHashes[mode]);
  friendPanel.hidden = true;
  resetBoard(boardTitle());
  void drawClub(true);
}

dailyButton.addEventListener("click", () => setMode("daily"));
soloButton.addEventListener("click", () => setMode("leg"));
entryPractice.addEventListener("click", () => setMode("leg"));
quickButton.addEventListener("click", () => setMode("quick"));
versusButton.addEventListener("click", () => setMode("versus"));

googleSignOutButton.addEventListener("click", async () => {
  if (busy) return;
  busy = true;
  renderControls();
  googleSignOutStatus.textContent = "";
  try {
    await request("/api/auth/google/logout", {});
    location.assign("/");
  } catch (error) {
    busy = false;
    renderControls();
    googleSignOutStatus.textContent = error.message;
  }
});

dataToggle.addEventListener("click", () => {
  dataNote.hidden = !dataNote.hidden;
  dataToggle.setAttribute("aria-expanded", String(!dataNote.hidden));
});

document.querySelector("#show-rules").addEventListener("click", () => rules.showModal());
rules.addEventListener("click", event => {
  if (event.target === rules) {
    const box = rules.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) rules.close();
  }
});

async function initialize() {
  try {
    const saved = localStorage.getItem(recentChallengeKey);
    if (saved && challengeHash.test(saved)) recentChallenge.href = "/" + saved;
  } catch {}
  resetBoard(boardTitle());
  friendPanel.hidden = mode !== "challenges";
  const url = new URL(location.href);
  if (url.searchParams.has("google")) {
    const result = url.searchParams.get("google");
    dailyStartStatus.textContent = result === "cancelled" ? "Google sign-in was cancelled." :
      result === "expired" ? "Google sign-in expired. Please try again." :
      "Google sign-in is unavailable. Please try again.";
    url.searchParams.delete("google");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  try {
    session = await request("/api/session");
    if (session.beerTipUrl) {
      beerTip.href = session.beerTipUrl;
      beerTip.hidden = false;
    }
    snapshotDate.dateTime = session.snapshot;
    snapshotDate.textContent = formatSnapshot(session.snapshot);
    document.querySelector("#data-snapshot").hidden = false;
    leagueCoverageDate.dateTime = session.leagueThrough;
    leagueCoverageDate.textContent = formatSnapshot(session.leagueThrough);
    document.querySelector("#league-coverage").hidden = false;
    await drawClub(true);
    void loadLeaderboard();
  } catch (error) {
    if (mode === "daily") dailyStartStatus.textContent = error.message;
    setNote(error.message, true);
    leagueStatus.textContent = error.message;
  }
}

void initialize();
window.addEventListener("hashchange", () => location.reload());

document.addEventListener("visibilitychange", async () => {
  if (document.hidden || busy || !session) return;
  if (mode === "challenges" && friendGame?.isHost && !friendGame.results) {
    await drawClub(true);
    return;
  }
  if (mode !== "daily") return;
  const oldDay = session.day;
  try {
    const current = await request("/api/session");
    if (busy || mode !== "daily" || current.day === oldDay) return;
    session = current;
    await drawClub(true);
  } catch (error) {
    if (mode === "daily" && !busy) setNote(error.message, true);
  }
});
