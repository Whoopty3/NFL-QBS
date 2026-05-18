const STORAGE_KEY = "qb-rank-votes-v1";
const ballotList = document.querySelector("#ballotList");
const consensusList = document.querySelector("#consensusList");
const submitButton = document.querySelector("#submitBallot");
const shuffleButton = document.querySelector("#shuffleBallot");
const resetButton = document.querySelector("#resetVotes");
const notice = document.querySelector("#notice");
const ballotCount = document.querySelector("#ballotCount");
const leaderName = document.querySelector("#leaderName");

let quarterbacks = [];
let ballot = [];
let dragId = null;
let apiOnline = false;

function getSeedVotes() {
  const base = [
    "kc-mahomes", "buf-allen", "bal-jackson", "cin-burrow", "phi-hurts", "lac-herbert", "hou-stroud", "det-goff",
    "was-daniels", "gb-love", "lar-stafford", "jax-lawrence", "sf-purdy", "tb-mayfield", "dal-prescott", "den-nix",
    "chi-williams", "ari-brissett", "car-young", "atl-penix", "ne-maye", "sea-darnold", "min-murray", "mia-willis",
    "lv-cousins", "nyg-dart", "ind-jones", "ten-ward", "cle-sanders", "no-shough", "nyj-smith", "pit-rudolph"
  ];

  return [
    base,
    move(base, "bal-jackson", 1),
    move(move(base, "was-daniels", 6), "den-nix", 12),
    move(move(base, "lac-herbert", 3), "gb-love", 7)
  ];
}

function move(list, id, targetIndex) {
  const next = list.filter((item) => item !== id);
  next.splice(targetIndex, 0, id);
  return next;
}

function getLocalVotes() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return getSeedVotes();

  try {
    const parsed = JSON.parse(stored);
    return parsed.filter(isCompleteBallot);
  } catch {
    return getSeedVotes();
  }
}

function saveLocalVotes(votes) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(votes));
}

function isCompleteBallot(vote) {
  return Array.isArray(vote) && vote.length === quarterbacks.length && new Set(vote).size === quarterbacks.length;
}

function byId(id) {
  return quarterbacks.find((player) => player.id === id);
}

function renderPlayerRow(player, index, options = {}) {
  const li = document.createElement("li");
  li.className = "qb-row";
  li.style.setProperty("--team-primary", player.primary);
  li.style.setProperty("--team-secondary", player.secondary);

  if (options.draggable) {
    li.draggable = true;
    li.dataset.id = player.id;
  }

  const rank = document.createElement("span");
  rank.className = "rank";
  rank.textContent = String(index + 1);

  const token = document.createElement("span");
  token.className = "team-token";
  token.textContent = player.abbr;

  const info = document.createElement("span");
  info.innerHTML = `<span class="qb-name">${player.name}</span><span class="qb-team">${player.team}</span>`;

  li.append(rank, token, info);

  if (Object.hasOwn(options, "score")) {
    const score = document.createElement("span");
    score.className = "score";
    score.textContent = options.score;
    li.append(score);
  }

  if (options.draggable) {
    const actions = document.createElement("span");
    actions.className = "row-actions";
    actions.innerHTML = `
      <button class="move-button" type="button" aria-label="Move ${player.name} up" data-move="up">^</button>
      <button class="move-button" type="button" aria-label="Move ${player.name} down" data-move="down">v</button>
    `;
    li.append(actions);
  }

  return li;
}

function renderBallot() {
  ballotList.replaceChildren();
  ballot.forEach((id, index) => {
    const player = byId(id);
    if (player) ballotList.append(renderPlayerRow(player, index, { draggable: true }));
  });
}

function calculateLocalConsensus(votes) {
  const totals = Object.fromEntries(quarterbacks.map((player) => [player.id, 0]));
  votes.forEach((vote) => {
    vote.forEach((id, index) => {
      totals[id] += index + 1;
    });
  });

  return quarterbacks
    .map((player) => ({
      ...player,
      average: votes.length ? totals[player.id] / votes.length : null
    }))
    .sort((a, b) => {
      if (a.average === null && b.average === null) return 0;
      if (a.average === null) return 1;
      if (b.average === null) return -1;
      return a.average - b.average || a.name.localeCompare(b.name);
    });
}

function renderConsensus(data) {
  const ranking = data.ranking ?? calculateLocalConsensus(getLocalVotes());
  consensusList.replaceChildren();

  ranking.forEach((player, index) => {
    const score = player.average === null ? "-" : player.average.toFixed(1);
    consensusList.append(renderPlayerRow(player, index, { score }));
  });

  ballotCount.textContent = String(data.ballotCount ?? getLocalVotes().length);
  leaderName.textContent = data.leaderName ?? ranking.find((player) => player.average !== null)?.name ?? "-";
}

function showNotice(message, error = false) {
  notice.textContent = message;
  notice.classList.toggle("error", error);
}

async function fetchRankings() {
  const response = await fetch("/api/rankings");
  if (!response.ok) throw new Error("Rankings request failed");
  return response.json();
}

async function submitRemoteBallot() {
  const response = await fetch("/api/ballots", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ranking: ballot })
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Ballot request failed");
  }

  return response.json();
}

async function submitBallot() {
  if (!isCompleteBallot(ballot)) {
    showNotice("This ballot needs all 32 quarterbacks before it can be submitted.", true);
    return;
  }

  submitButton.disabled = true;

  try {
    if (apiOnline) {
      const data = await submitRemoteBallot();
      renderConsensus(data);
      showNotice("Ballot submitted. The live consensus board updated.");
      return;
    }

    const votes = getLocalVotes();
    votes.push([...ballot]);
    saveLocalVotes(votes);
    renderConsensus({ ranking: calculateLocalConsensus(votes), ballotCount: votes.length });
    showNotice("Ballot submitted locally. Connect the API for shared visitor votes.");
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
}

function shuffleBallot() {
  ballot = [...ballot].sort(() => Math.random() - 0.5);
  renderBallot();
  showNotice("Ballot shuffled. Drag or tap arrows to fine-tune it.");
}

async function resetDemo() {
  if (apiOnline) {
    const data = await fetchRankings();
    renderConsensus(data);
    showNotice("Live board refreshed from the server.");
    return;
  }

  localStorage.removeItem(STORAGE_KEY);
  renderConsensus({ ranking: calculateLocalConsensus(getSeedVotes()), ballotCount: getSeedVotes().length });
  showNotice("Demo votes restored to the starter sample.");
}

function reorderBallot(fromId, toId) {
  if (fromId === toId) return;
  const next = ballot.filter((id) => id !== fromId);
  const targetIndex = next.indexOf(toId);
  next.splice(targetIndex, 0, fromId);
  ballot = next;
  renderBallot();
}

ballotList.addEventListener("dragstart", (event) => {
  const row = event.target.closest(".qb-row");
  if (!row) return;
  dragId = row.dataset.id;
  row.classList.add("dragging");
});

ballotList.addEventListener("dragend", () => {
  dragId = null;
  document.querySelectorAll(".dragging").forEach((row) => row.classList.remove("dragging"));
});

ballotList.addEventListener("dragover", (event) => {
  event.preventDefault();
  const row = event.target.closest(".qb-row");
  if (!row || !dragId) return;
  reorderBallot(dragId, row.dataset.id);
});

ballotList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-move]");
  if (!button) return;

  const row = event.target.closest(".qb-row");
  const currentIndex = ballot.indexOf(row.dataset.id);
  const direction = button.dataset.move === "up" ? -1 : 1;
  const targetIndex = currentIndex + direction;

  if (targetIndex < 0 || targetIndex >= ballot.length) return;
  const next = [...ballot];
  [next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]];
  ballot = next;
  renderBallot();
});

submitButton.addEventListener("click", submitBallot);
shuffleButton.addEventListener("click", shuffleBallot);
resetButton.addEventListener("click", resetDemo);

async function init() {
  try {
    const data = await fetchRankings();
    apiOnline = true;
    quarterbacks = data.players;
    ballot = quarterbacks.map((player) => player.id);
    resetButton.textContent = "Refresh board";
    renderBallot();
    renderConsensus(data);
    showNotice(data.storage === "postgres" ? "Live voting is connected to the database." : "Local server mode is active. Render will use Postgres.");
  } catch {
    apiOnline = false;
    const response = await fetch("data/qbs.json");
    quarterbacks = await response.json();
    ballot = quarterbacks.map((player) => player.id);
    resetButton.textContent = "Reset demo";
    renderBallot();
    renderConsensus({ ranking: calculateLocalConsensus(getLocalVotes()), ballotCount: getLocalVotes().length });
    showNotice("Demo mode is active. Start the Node server for shared API voting.");
  }
}

init();
