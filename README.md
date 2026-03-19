# NCAA Bracket Simulator

A web-based NCAA March Madness bracket simulator for the 2026 tournament. No login required.

Live at:
- https://bracket.massaveunix.com/bracket/
- https://importanthuntpoll.org/bracket/

---

## What it does

- Renders the full 64-team bracket across four regions (East, West, Midwest, South)
- Simulates all games server-side using a seed-weighted probability model
- Lets you make manual picks by clicking seed numbers, or simulate everything automatically
- Persists your bracket in `localStorage` so it survives page refreshes
- Exports the completed bracket to CSV, PNG, or PDF — all client-side

---

## Features

**Simulation modes**

- **Standard**: `P(team1 wins) = seed2 / (seed1 + seed2)` — higher seeds win more often, upsets are possible but uncommon
- **Insane**: seeds are reduced via square root and perturbed with random offsets before the draw, dramatically increasing upset likelihood

**Manual picks**: click a team's seed number in any matchup to lock in your choice; the bracket propagates forward

**Editable team names**: double-click any team name to rename it (useful for First Four fill-ins)

**Simulate remaining**: keep your manual picks and simulate only the undecided games

**Re-simulate all**: clear all results and run a fresh full simulation

**Export**: download the current bracket as CSV, PNG, or PDF directly in the browser

---

## Architecture

```
Browser
  └── bracket.js (vanilla JS — all rendering, state, exports)
        │
        └── POST /bracket/api/simulate  ──→  Flask (main.py)
                                                ├── reCAPTCHA v3 verify (Google)
                                                └── bracket.py (simulate_tournament)

nginx (port 80)
  ├── /bracket/static/  →  served directly by nginx (5 min cache)
  ├── /bracket/health   →  proxied to gunicorn
  └── /bracket/...      →  proxied to gunicorn (port 8000, 2 workers)

gunicorn → Flask app (main.py)
```

**Backend** (`app/`):
- `main.py` — Flask app with 3 routes: `GET /bracket/`, `GET /bracket/health`, `POST /bracket/api/simulate`
- `bracket.py` — simulation logic; algorithm ported from [protovoltaic/ncaa](https://github.com/protovoltaic/ncaa)
- `teams.py` — hardcoded 2026 bracket (64 teams across 4 regions)

**Frontend** (`app/static/bracket.js`, `app/templates/index.html`):
- Vanilla JS, no framework
- Manages bracket state, manual picks, team name overrides, and all export logic
- State key in localStorage: `ncaaBracket2026v2`
- Calls `/bracket/api/simulate` with the current picks and mode; receives full round-by-round results

**Container**: python:3.12-slim base, nginx + gunicorn run together via `/start.sh`. Built for `linux/arm64` (AWS Graviton / ECS Fargate).

---

## Simulation API

`POST /bracket/api/simulate`

Request body (JSON):
```json
{
  "token": "<recaptcha_v3_token>",
  "mode": "standard",
  "picks": {
    "East-1": "Duke",
    "West-11": "My Team"
  }
}
```

- `token`: reCAPTCHA v3 token from the frontend (omit or send empty string in dev mode)
- `mode`: `"standard"` or `"insane"`
- `picks`: optional map of `"Region-Seed"` → team name overrides

Response:
```json
{
  "rounds": [
    {
      "name": "Round of 64",
      "games": [
        { "region": "East", "team1": {...}, "team2": {...}, "winner": {...} },
        ...
      ]
    },
    ...
  ],
  "champion": { "seed": 1, "name": "Duke", "region": "East" }
}
```

Rounds in order: Round of 64, Round of 32, Sweet 16, Elite Eight, Final Four, Championship.

reCAPTCHA threshold: score must be ≥ 0.5. Returns HTTP 403 on failure, 503 if Google is unreachable.

---

## Local development

```bash
cd app
pip install -r ../requirements.txt
flask --app main run --port 8000
```

Or with gunicorn:
```bash
gunicorn --bind 0.0.0.0:8000 main:app
```

Open http://localhost:8000/bracket/

**Dev mode** (no reCAPTCHA): just don't set `RECAPTCHA_SITE_KEY` / `RECAPTCHA_SECRET_KEY`. The server skips verification when the secret key is not configured.

---

## Docker

Build and run locally:
```bash
docker buildx build --platform linux/arm64 -t ncaa-bracket .
docker run -p 8080:80 ncaa-bracket
```

Open http://localhost:8080/bracket/

The container exposes port 80. nginx serves static files directly and proxies everything else to gunicorn on 127.0.0.1:8000.

Health check: `GET /bracket/health` → `{"status": "ok"}`

---

## Deploy to ECS

```bash
./deploy-ncaa.sh
```

The script:
1. Reads the ECR URL from Terraform state in `../puzzleboss2-infra/terraform` (override with `ECR_URL=...`)
2. Logs in to ECR and builds + pushes the `linux/arm64` image as `:latest`
3. Calls `aws ecs update-service --force-new-deployment` on the `ncaa` service in the `puzzleboss` cluster
4. Waits up to 5 minutes for the service to stabilize
5. Smoke-tests the health endpoint

**Prerequisites**: AWS CLI configured, Docker with buildx, either the `puzzleboss2-infra` repo checked out at `../puzzleboss2-infra` or `ECR_URL` set manually.

**Override defaults** via environment variables:
| Variable | Default | Description |
|----------|---------|-------------|
| `AWS_REGION` | `us-east-1` | AWS region |
| `CLUSTER` | `puzzleboss` | ECS cluster name |
| `SERVICE` | `ncaa` | ECS service name |
| `INFRA_DIR` | `../puzzleboss2-infra/terraform` | Path to Terraform directory |
| `ECR_URL` | (from Terraform output) | ECR repository URL |
| `HEALTH_URL` | `https://bracket.massaveunix.com/bracket/health` | URL for smoke test |

---

## Environment variables

| Variable | Required in prod | Description |
|----------|-----------------|-------------|
| `RECAPTCHA_SITE_KEY` | Yes | reCAPTCHA v3 site key (public; passed to the browser via the template) |
| `RECAPTCHA_SECRET_KEY` | Yes | reCAPTCHA v3 secret key (server-side verification). Injected from AWS Secrets Manager in ECS. |

Omit both to run in dev mode with no captcha enforcement.

---

## 2026 Teams

64 teams, 16 per region. Notable #1 seeds: Duke (East), Arizona (West), Michigan (Midwest), Florida (South).

See `app/teams.py` for the full bracket. Team names are editable in the UI without changing the source.

---

## Attribution

Simulation algorithm by protovoltaic (https://github.com/protovoltaic/ncaa), used with permission.
