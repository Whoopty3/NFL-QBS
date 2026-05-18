const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const { Pool } = require("pg");

const app = express();
const port = process.env.PORT || 4174;
const listId = "starting-qbs";
const players = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "qbs.json"), "utf8"));
const playerIds = new Set(players.map((player) => player.id));
const memoryVotes = [];

let pool = null;

if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : false
  });
}

app.use(express.json({ limit: "50kb" }));
app.use(express.static(__dirname));

function isCompleteBallot(ranking) {
  return Array.isArray(ranking) && ranking.length === players.length && new Set(ranking).size === players.length && ranking.every((id) => playerIds.has(id));
}

function calculateConsensus(votes) {
  if (votes.length === 0) {
    return players.map((player) => ({ ...player, average: null }));
  }

  const totals = Object.fromEntries(players.map((player) => [player.id, 0]));
  votes.forEach((vote) => {
    vote.forEach((id, index) => {
      totals[id] += index + 1;
    });
  });

  return players
    .map((player) => ({
      ...player,
      average: totals[player.id] / votes.length
    }))
    .sort((a, b) => a.average - b.average || a.name.localeCompare(b.name));
}

async function initDatabase() {
  if (!pool) return;

  await pool.query(`
    create table if not exists ballots (
      id bigserial primary key,
      list_id text not null,
      ranking jsonb not null,
      created_at timestamptz not null default now()
    )
  `);

  await pool.query("create index if not exists ballots_list_id_created_at_idx on ballots (list_id, created_at desc)");
}

async function getVotes() {
  if (!pool) return memoryVotes;

  const result = await pool.query("select ranking from ballots where list_id = $1 order by created_at desc", [listId]);
  return result.rows.map((row) => row.ranking).filter(isCompleteBallot);
}

async function saveVote(ranking) {
  if (!pool) {
    memoryVotes.push(ranking);
    return;
  }

  await pool.query("insert into ballots (list_id, ranking) values ($1, $2)", [listId, JSON.stringify(ranking)]);
}

app.get("/api/rankings", async (req, res, next) => {
  try {
    const votes = await getVotes();
    const ranking = calculateConsensus(votes);

    res.json({
      players,
      ranking,
      ballotCount: votes.length,
      leaderName: ranking.find((player) => player.average !== null)?.name ?? "-",
      storage: pool ? "postgres" : "memory"
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/ballots", async (req, res, next) => {
  try {
    const ranking = req.body?.ranking;

    if (!isCompleteBallot(ranking)) {
      res.status(400).json({ error: "Ballot must include each quarterback exactly once." });
      return;
    }

    await saveVote(ranking);
    const votes = await getVotes();
    const consensus = calculateConsensus(votes);

    res.status(201).json({
      ranking: consensus,
      ballotCount: votes.length,
      leaderName: consensus.find((player) => player.average !== null)?.name ?? "-"
    });
  } catch (error) {
    next(error);
  }
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ error: "Something went wrong while handling that request." });
});

initDatabase()
  .then(() => {
    app.listen(port, () => {
      console.log(`NFL QBs is running on port ${port}`);
    });
  })
  .catch((error) => {
    console.error("Failed to initialize the app", error);
    process.exit(1);
  });
