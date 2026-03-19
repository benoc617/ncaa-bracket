# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

### Local Development
```bash
cd app
pip install -r ../requirements.txt
flask --app main run --port 8000
# App at http://localhost:8000/bracket/
```

### Running Tests
```bash
# Python unit tests
pytest tests/unit -v --tb=short

# Python API tests
pytest tests/api -v --tb=short

# Single test file
pytest tests/unit/test_bracket.py -v

# Playwright E2E tests (auto-starts Flask)
npx playwright test
npx playwright test --headed    # with browser UI
```

### Docker
```bash
docker buildx build --platform linux/arm64 -t ncaa-bracket .
docker run -p 8080:80 ncaa-bracket
# App at http://localhost:8080/bracket/
```

### Deploy to ECS
```bash
./deploy-ncaa.sh
```

## Architecture

**Request flow:** Browser → Nginx (port 80) → Gunicorn (port 8000) → Flask app

**Backend (`app/`):**
- `main.py` — Flask app with 3 routes: `GET /bracket/`, `GET /bracket/health`, `POST /bracket/api/simulate`
- `bracket.py` — Seed-weighted simulation logic (two modes: standard and insane)
- `teams.py` — Hardcoded 2026 bracket data (64 teams × 4 regions)

**Frontend:** Vanilla JS/CSS with no frameworks. All export functionality (CSV, PNG, PDF) is client-side using html2canvas and jsPDF. Bracket state persists to `localStorage` under key `ncaaBracket2026v2`.

**Simulation API** (`POST /bracket/api/simulate`):
- `mode: "standard"` — `P(team1 wins) = seed2 / (seed1 + seed2)`
- `mode: "insane"` — Seeds perturbed with random offsets to dramatically increase upsets
- Protected by reCAPTCHA v3 (score ≥ 0.5 required); skipped when `RECAPTCHA_SECRET_KEY` is not set (dev mode)

**Infrastructure:** ARM64/Graviton Docker image deployed to AWS ECS Fargate. CI runs Python tests then Playwright E2E on every push/PR to `main`.

## Environment Variables

| Variable | Description |
|----------|-------------|
| `RECAPTCHA_SITE_KEY` | Public reCAPTCHA key (passed to browser template) |
| `RECAPTCHA_SECRET_KEY` | Secret key for server-side verification; omit for dev mode |

Deployment vars for `deploy-ncaa.sh`: `AWS_REGION` (default: `us-east-1`), `CLUSTER` (default: `puzzleboss`), `SERVICE` (default: `ncaa`), `ECR_URL`, `HEALTH_URL`.

## Live URLs

- https://bracket.massaveunix.com/bracket/
- https://importanthuntpoll.org/bracket/
