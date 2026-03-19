"""Unit tests for bracket.py simulation logic."""
import random
import pytest
from unittest.mock import patch

from bracket import pick, simulate_tournament
from teams import TEAMS_BY_REGION


# ── pick() ────────────────────────────────────────────────────────────────────

class TestPick:
    def _t(self, seed, name="Team", region="East"):
        return {"seed": seed, "name": name, "region": region}

    def test_returns_one_of_two_teams(self):
        t1, t2 = self._t(1, "Duke"), self._t(16, "Siena")
        assert pick(t1, t2) in (t1, t2)

    def test_winner_is_full_team_dict(self):
        t1, t2 = self._t(1, "Duke"), self._t(16, "Siena")
        w = pick(t1, t2)
        assert "seed" in w and "name" in w and "region" in w

    def test_strong_seed_wins_more_often_standard(self):
        """1-seed should beat 16-seed ~94% of the time (16/17)."""
        t1, t2 = self._t(1, "Duke"), self._t(16, "Siena")
        wins = sum(1 for _ in range(2000) if pick(t1, t2) is t1)
        assert wins > 1700, f"Expected >1700/2000, got {wins}"

    def test_equal_seeds_roughly_even(self):
        """8 vs 9 should be close to 50/50."""
        t1, t2 = self._t(8), self._t(9)
        wins = sum(1 for _ in range(2000) if pick(t1, t2) is t1)
        assert 800 < wins < 1200, f"Expected ~1000/2000, got {wins}"

    def test_probability_formula_standard(self):
        """P(t1 wins) = s2/(s1+s2) — verified via mocked randint."""
        t1, t2 = self._t(3), self._t(5)
        # randint draws in [1, 8]; team1 wins if result > 3 → {4,5,6,7,8} = 5 wins
        with patch("bracket.random.randint", return_value=4):
            assert pick(t1, t2) is t1
        with patch("bracket.random.randint", return_value=3):
            assert pick(t1, t2) is t2  # result NOT > s1

    def test_insane_mode_increases_upsets(self):
        """Insane mode should produce more upsets for a heavy favourite."""
        t1, t2 = self._t(1, "Top"), self._t(16, "Bottom")
        std_wins = sum(1 for _ in range(1000) if pick(t1, t2, insane=False) is t1)
        ins_wins = sum(1 for _ in range(1000) if pick(t1, t2, insane=True) is t1)
        assert ins_wins < std_wins, "Insane mode should yield fewer wins for the favourite"

    def test_insane_mode_still_returns_valid_team(self):
        t1, t2 = self._t(2), self._t(15)
        assert pick(t1, t2, insane=True) in (t1, t2)

    def test_symmetric_seeds_standard(self):
        """For equal seeds the formula gives 50/50 — sanity check."""
        t1, t2 = self._t(5, "A"), self._t(5, "B")
        wins = sum(1 for _ in range(2000) if pick(t1, t2) is t1)
        assert 700 < wins < 1300


# ── simulate_tournament() ─────────────────────────────────────────────────────

class TestSimulateTournament:
    def test_returns_dict_with_rounds_and_champion(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        assert set(result.keys()) >= {"rounds", "champion"}

    def test_champion_is_valid_team(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        champ = result["champion"]
        assert "seed" in champ and "name" in champ and "region" in champ
        all_names = {t["name"] for teams in TEAMS_BY_REGION.values() for t in teams}
        assert champ["name"] in all_names

    def test_six_rounds(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        assert len(result["rounds"]) == 6

    def test_round_names(self):
        expected = ["Round of 64", "Round of 32", "Sweet 16", "Elite Eight", "Final Four", "Championship"]
        result = simulate_tournament(TEAMS_BY_REGION)
        assert [r["name"] for r in result["rounds"]] == expected

    def test_round_of_64_has_32_games(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        r64 = result["rounds"][0]
        assert len(r64["games"]) == 32

    def test_round_of_32_has_16_games(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        assert len(result["rounds"][1]["games"]) == 16

    def test_sweet_16_has_8_games(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        assert len(result["rounds"][2]["games"]) == 8

    def test_elite_eight_has_4_games(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        assert len(result["rounds"][3]["games"]) == 4

    def test_final_four_has_2_games(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        ff = result["rounds"][4]
        assert ff["name"] == "Final Four"
        assert len(ff["games"]) == 2

    def test_championship_has_1_game(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        champ_round = result["rounds"][5]
        assert champ_round["name"] == "Championship"
        assert len(champ_round["games"]) == 1

    def test_all_games_have_winner(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        for rnd in result["rounds"]:
            for game in rnd["games"]:
                assert game["winner"] is not None, f"Missing winner in {rnd['name']}"

    def test_winner_is_one_of_the_two_teams(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        for rnd in result["rounds"]:
            for game in rnd["games"]:
                assert game["winner"] in (game["team1"], game["team2"])

    def test_r64_seeding_matchups(self):
        """R64 should pair seeds as: 1v16, 8v9, 5v12, 4v13, 6v11, 3v14, 7v10, 2v15."""
        expected_pairs = [(1, 16), (8, 9), (5, 12), (4, 13), (6, 11), (3, 14), (7, 10), (2, 15)]
        result = simulate_tournament(TEAMS_BY_REGION)
        r64 = result["rounds"][0]
        east_games = [g for g in r64["games"] if g["region"] == "East"]
        actual_pairs = [(g["team1"]["seed"], g["team2"]["seed"]) for g in east_games]
        assert actual_pairs == expected_pairs

    def test_insane_mode_produces_valid_result(self):
        result = simulate_tournament(TEAMS_BY_REGION, insane=True)
        assert "champion" in result
        assert len(result["rounds"]) == 6

    def test_custom_team_names_used(self):
        """Picks dict should override team names in results."""
        custom = {
            region: [dict(t, name="Custom" if t["seed"] == 1 else t["name"]) for t in teams]
            for region, teams in TEAMS_BY_REGION.items()
        }
        result = simulate_tournament(custom)
        all_names = {g["team1"]["name"] for rnd in result["rounds"] for g in rnd["games"]}
        all_names |= {g["team2"]["name"] for rnd in result["rounds"] for g in rnd["games"]}
        assert "Custom" in all_names

    def test_total_63_games(self):
        result = simulate_tournament(TEAMS_BY_REGION)
        total = sum(len(r["games"]) for r in result["rounds"])
        assert total == 63
