# NFL-QBS

A community voting site for ranking the 32 NFL starting quarterbacks.

## Run locally

```sh
npm install
npm start
```

Then open `http://localhost:4174`.

Without `DATABASE_URL`, submitted ballots are stored in memory and reset when the server restarts. On Render, `render.yaml` creates a Postgres database and wires `DATABASE_URL` automatically.

## Deploy on Render

1. Create a GitHub repo named `NFL-QBS`.
2. Push this project to the repo.
3. In Render, choose **New +** then **Blueprint**.
4. Connect the `NFL-QBS` repo.
5. Render will read `render.yaml`, create the web service plus Postgres database, then deploy it.

## API

- `GET /api/rankings` returns players, consensus ranking, ballot count, and leader.
- `POST /api/ballots` accepts `{ "ranking": ["kc-mahomes", "..."] }`.
