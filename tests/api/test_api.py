"""API-level tests for the Flask endpoints."""
import json
import pytest
from unittest.mock import patch

import main as app_module
from main import app


@pytest.fixture
def client():
    app.config["TESTING"] = True
    # Ensure reCAPTCHA is disabled (dev mode) for all tests
    with patch.object(app_module, "RECAPTCHA_SECRET_KEY", ""):
        with app.test_client() as c:
            yield c


# ── /bracket/health ───────────────────────────────────────────────────────────

class TestHealth:
    def test_returns_200(self, client):
        resp = client.get("/bracket/health")
        assert resp.status_code == 200

    def test_returns_ok_json(self, client):
        resp = client.get("/bracket/health")
        assert resp.get_json() == {"status": "ok"}

    def test_content_type_json(self, client):
        resp = client.get("/bracket/health")
        assert "application/json" in resp.content_type


# ── GET /bracket/ ─────────────────────────────────────────────────────────────

class TestIndex:
    def test_returns_200(self, client):
        assert client.get("/bracket/").status_code == 200

    def test_no_trailing_slash_redirects_or_200(self, client):
        resp = client.get("/bracket")
        assert resp.status_code in (200, 301, 308)

    def test_html_content(self, client):
        resp = client.get("/bracket/")
        assert b"<!DOCTYPE html>" in resp.data or b"<html" in resp.data

    def test_contains_bracket_title(self, client):
        resp = client.get("/bracket/")
        assert b"NCAA Bracket" in resp.data

    def test_contains_initial_teams_json(self, client):
        resp = client.get("/bracket/")
        assert b"INITIAL_TEAMS" in resp.data

    def test_contains_team_names(self, client):
        resp = client.get("/bracket/")
        assert b"Duke" in resp.data
        assert b"Florida" in resp.data
        assert b"Arizona" in resp.data

    def test_no_recaptcha_key_shows_dev_notice(self, client):
        resp = client.get("/bracket/")
        assert b"dev mode" in resp.data or b"not configured" in resp.data


# ── POST /bracket/api/simulate ────────────────────────────────────────────────

class TestSimulate:
    def _post(self, client, body):
        return client.post(
            "/bracket/api/simulate",
            data=json.dumps(body),
            content_type="application/json",
        )

    def test_returns_200_standard(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "standard"})
        assert resp.status_code == 200

    def test_returns_200_insane(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "insane"})
        assert resp.status_code == 200

    def test_response_has_rounds_and_champion(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "standard"})
        data = resp.get_json()
        assert "rounds" in data
        assert "champion" in data

    def test_champion_has_required_fields(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "standard"})
        champ = resp.get_json()["champion"]
        assert "seed" in champ and "name" in champ and "region" in champ

    def test_six_rounds_returned(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "standard"})
        rounds = resp.get_json()["rounds"]
        assert len(rounds) == 6

    def test_round_names(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "standard"})
        names = [r["name"] for r in resp.get_json()["rounds"]]
        assert names == ["Round of 64", "Round of 32", "Sweet 16", "Elite Eight", "Final Four", "Championship"]

    def test_custom_picks_used(self, client):
        resp = self._post(client, {
            "token": "",
            "picks": {"East-1": "MyCustomTeam"},
            "mode": "standard",
        })
        data = json.dumps(resp.get_json())
        assert "MyCustomTeam" in data

    def test_empty_body_returns_400(self, client):
        resp = client.post("/bracket/api/simulate", data="", content_type="text/plain")
        assert resp.status_code == 400

    def test_invalid_json_returns_400(self, client):
        resp = client.post(
            "/bracket/api/simulate",
            data="not-json",
            content_type="application/json",
        )
        assert resp.status_code == 400

    def test_missing_token_field_still_works_in_dev(self, client):
        """When RECAPTCHA_SECRET_KEY is unset, missing token is fine."""
        resp = self._post(client, {"picks": {}, "mode": "standard"})
        assert resp.status_code == 200

    def test_captcha_failure_returns_403(self, client):
        """When reCAPTCHA key is configured and verification fails, expect 403."""
        bad_verify = {"success": False}
        with patch.object(app_module, "RECAPTCHA_SECRET_KEY", "fake-secret"):
            with patch("main.requests.post") as mock_post:
                mock_post.return_value.json.return_value = bad_verify
                resp = self._post(client, {"token": "bad-token", "picks": {}, "mode": "standard"})
                assert resp.status_code == 403

    def test_captcha_success_returns_200(self, client):
        """When reCAPTCHA key is configured and verification succeeds, expect 200."""
        with patch.object(app_module, "RECAPTCHA_SECRET_KEY", "fake-secret"):
            with patch("main.requests.post") as mock_post:
                mock_post.return_value.json.return_value = {"success": True}
                resp = self._post(client, {"token": "good-token", "picks": {}, "mode": "standard"})
                assert resp.status_code == 200

    def test_captcha_service_unavailable_returns_503(self, client):
        """When reCAPTCHA request throws, expect 503."""
        with patch.object(app_module, "RECAPTCHA_SECRET_KEY", "fake-secret"):
            with patch("main.requests.post", side_effect=Exception("timeout")):
                resp = self._post(client, {"token": "x", "picks": {}, "mode": "standard"})
                assert resp.status_code == 503

    def test_r64_has_32_games(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "standard"})
        r64 = resp.get_json()["rounds"][0]
        assert len(r64["games"]) == 32

    def test_all_games_have_winner(self, client):
        resp = self._post(client, {"token": "", "picks": {}, "mode": "standard"})
        for rnd in resp.get_json()["rounds"]:
            for game in rnd["games"]:
                assert game["winner"] is not None
