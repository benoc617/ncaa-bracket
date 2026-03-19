"""
NCAA Bracket Web App — Flask backend
Serves the bracket UI and provides simulate + health endpoints.
"""
import os
import requests
from flask import Flask, render_template, jsonify, request
from werkzeug.middleware.proxy_fix import ProxyFix

from bracket import simulate_tournament
from teams import TEAMS_BY_REGION

app = Flask(__name__, static_folder="static", static_url_path="/bracket/static", template_folder="templates")
# Trust X-Forwarded-For from the ALB (1 proxy hop)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

RECAPTCHA_VERIFY_URL = "https://www.google.com/recaptcha/api/siteverify"
RECAPTCHA_SECRET_KEY = os.environ.get("RECAPTCHA_SECRET_KEY", "")
RECAPTCHA_SITE_KEY = os.environ.get("RECAPTCHA_SITE_KEY", "")


@app.route("/bracket/")
@app.route("/bracket")
def index():
    # Build a seed-keyed lookup per region for the template
    teams_for_template = {
        region: {str(t["seed"]): t["name"] for t in teams}
        for region, teams in TEAMS_BY_REGION.items()
    }
    return render_template(
        "index.html",
        teams=teams_for_template,
        recaptcha_site_key=RECAPTCHA_SITE_KEY,
    )


@app.route("/bracket/health")
def health():
    return jsonify({"status": "ok"})


@app.route("/bracket/api/simulate", methods=["POST"])
def simulate():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Invalid JSON request"}), 400

    token = data.get("token", "")
    picks = data.get("picks", {})  # {"East-1": "Duke", "West-2": "Purdue", ...}
    mode = data.get("mode", "standard")
    insane = mode == "insane"

    # Verify reCAPTCHA (skip if secret key not configured — dev mode)
    if RECAPTCHA_SECRET_KEY:
        try:
            resp = requests.post(
                RECAPTCHA_VERIFY_URL,
                data={"secret": RECAPTCHA_SECRET_KEY, "response": token},
                timeout=5,
            )
            result = resp.json()
        except requests.RequestException:
            return jsonify({"error": "reCAPTCHA verification unavailable"}), 503

        if not result.get("success") or result.get("score", 1.0) < 0.5:
            return jsonify({"error": "reCAPTCHA verification failed"}), 403

    # Build teams_by_region using user-supplied names where provided
    teams_by_region = {}
    for region, teams in TEAMS_BY_REGION.items():
        teams_by_region[region] = []
        for team in teams:
            slot_key = f"{region}-{team['seed']}"
            name = picks.get(slot_key, team["name"])
            teams_by_region[region].append({
                "seed": team["seed"],
                "name": name,
                "region": region,
            })

    result = simulate_tournament(teams_by_region, insane=insane)
    return jsonify(result)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=False)
