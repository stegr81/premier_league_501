import { startingScore, bustLimit, availablePoints, countBusts, newLeg, searchKey } from "./leg.mjs";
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
const versusButton = document.querySelector("#versus-mode");
const versusScores = document.querySelector("#versus-scores");
const scoreLabel = document.querySelector("#score-label");
const guessLabel = document.querySelector("#guess-label");
const dailyStart = document.querySelector("#daily-start");
const startForm = document.querySelector("#start-form");
const nickname = document.querySelector("#nickname");
const startButton = document.querySelector("#daily-start-button");
const signIn = document.querySelector("#daily-sign-in");
const snapshotDate = document.querySelector("#snapshot-date");
const reportDialog = document.querySelector("#appearance-report");
const reportForm = document.querySelector("#report-form");
const reportDetails = document.querySelector("#report-details");
const reportNote = document.querySelector("#report-note");
const reportStatus = document.querySelector("#report-status");
const reportSubmit = document.querySelector("#submit-report");
const snapshotFormatter = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const initialStatus = status.textContent;
const defaultNote = note.textContent;
let mode = location.hash === "#two-player" ? "versus" : location.hash === "#practice" ? "leg" : "daily";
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
  meter.style.width = (100 * leg.remaining / startingScore) + "%";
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
  const bottom = (visualViewport?.offsetTop ?? 0) + (visualViewport?.height ?? window.innerHeight);
  const overflow = input.getBoundingClientRect().bottom + 12 - bottom;
  if (overflow > 0) window.scrollBy(0, overflow);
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
      entry.appearances + " appearances · " + snapshotDate.textContent + " snapshot";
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
  const points = availablePoints(leg.remaining);
  input.disabled = inactive;
  throwButton.disabled = inactive;
  stickButton.disabled = inactive || points === 0;
  stickButton.textContent = finished() || !points ? "Stick" : "Stick · " + points + " pts";
  newLegButton.hidden = mode === "daily";
  newLegButton.disabled = busy || !session;
  dailyStart.hidden = mode !== "daily" || !session || Boolean(snapshot);
  startForm.hidden = !session?.rankedEligible;
  signIn.hidden = Boolean(session?.rankedEligible);
  startButton.disabled = busy || !session?.rankedEligible;
  for (const [name, button] of [["daily", dailyButton], ["leg", soloButton], ["versus", versusButton]]) {
    button.disabled = !session || (name !== mode && busy);
    button.setAttribute("aria-pressed", String(name === mode));
  }
}

function gameEndpoint() {
  return "/api/" + mode;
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
  snapshotDate.dateTime = data.snapshot;
  snapshotDate.textContent = snapshotFormatter.format(new Date(data.snapshot + "T00:00:00Z"));
  if (data.roster) {
    roster = data.roster.map(name => ({ name, key: searchKey(name) }))
      .sort((a, b) => a.name.localeCompare(b.name, "en"));
    clubName.textContent = data.club.name;
    clubMark.dataset.club = data.club.id;
    clubMark.firstElementChild.textContent = data.club.mark;
    clubData.textContent = data.daily ? "Progress saved until midnight UK time" :
      data.club.provisional ? "Provisional club data" : "";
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
  renderControls();
  effects.clearCelebration();
  try {
    const endpoint = gameEndpoint();
    const current = restore && (mode !== "daily" || session.rankedEligible) ? await request(endpoint) : null;
    if (current) applySnapshot(current);
    else if (mode === "daily" && restore) resetBoard("Daily Leg");
    else applySnapshot(await request(endpoint, mode === "daily" ? { nickname: nickname.value.trim() } : {}));
  } catch (error) {
    if (!snapshot && mode !== "daily") clubName.textContent = "Club draw unavailable";
    setNote(error.message, true);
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
  } catch (error) {
    expired = mode === "daily" && error.status === 404;
    setNote(error.message, true);
  } finally {
    busy = false;
    renderControls();
    if (finished()) (mode === "daily" ? dailyButton : newLegButton).focus();
    else input.focus();
  }
  if (expired) {
    await drawClub(true);
    if (!snapshot) setNote("A new Daily Leg is available.");
  }
}

stickButton.addEventListener("click", () => void play("stick"));
form.addEventListener("submit", event => {
  event.preventDefault();
  if (busy || !snapshot || finished()) return;
  const key = searchKey(input.value);
  const exact = roster.filter(player => player.key === key);
  const available = matchingPlayers(key).filter(player => !isUsed(player));
  const player = selected ?? (exact.length === 1 ? exact[0] : available.length === 1 ? available[0] : null);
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
  input.focus();
});

startForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy || snapshot || !session?.rankedEligible) return;
  await drawClub();
  if (snapshot) input.focus();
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
  leg = newLeg();
  roster = [];
  selected = null;
  input.value = "";
  clubName.textContent = title;
  clubData.textContent = "";
  delete clubMark.dataset.club;
  clubMark.firstElementChild.textContent = "501";
  history.replaceChildren();
  closeSuggestions();
  setNote();
  renderScore();
  renderResult();
}

function setMode(nextMode) {
  if (busy || mode === nextMode) return;
  mode = nextMode;
  const hash = mode === "versus" ? "#two-player" : mode === "leg" ? "#practice" : "";
  window.history.replaceState(null, "", location.pathname + location.search + hash);
  resetBoard(mode === "daily" ? "Daily Leg" : "Drawing a club…");
  void drawClub(true);
}

dailyButton.addEventListener("click", () => setMode("daily"));
soloButton.addEventListener("click", () => setMode("leg"));
versusButton.addEventListener("click", () => setMode("versus"));

document.querySelector("#show-rules").addEventListener("click", () => rules.showModal());
rules.addEventListener("click", event => {
  if (event.target === rules) {
    const box = rules.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) rules.close();
  }
});

async function initialize() {
  resetBoard(mode === "daily" ? "Daily Leg" : "Drawing a club…");
  try {
    session = await request("/api/session");
    await drawClub(true);
    void loadLeaderboard();
  } catch (error) {
    setNote(error.message, true);
    leagueStatus.textContent = error.message;
  }
}

void initialize();

document.addEventListener("visibilitychange", async () => {
  if (document.hidden || busy || mode !== "daily" || !session) return;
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
