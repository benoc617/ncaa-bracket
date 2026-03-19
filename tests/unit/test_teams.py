"""Unit tests for teams.py data integrity."""
import pytest
from teams import TEAMS_BY_REGION, TEAM_LOOKUP


EXPECTED_REGIONS = {"East", "West", "Midwest", "South"}


class TestTeamsData:
    def test_all_four_regions_present(self):
        assert set(TEAMS_BY_REGION.keys()) == EXPECTED_REGIONS

    def test_each_region_has_16_teams(self):
        for region, teams in TEAMS_BY_REGION.items():
            assert len(teams) == 16, f"{region} has {len(teams)} teams, expected 16"

    def test_seeds_1_through_16_in_each_region(self):
        for region, teams in TEAMS_BY_REGION.items():
            seeds = {t["seed"] for t in teams}
            assert seeds == set(range(1, 17)), f"{region} has seeds {sorted(seeds)}"

    def test_no_duplicate_seeds_in_region(self):
        for region, teams in TEAMS_BY_REGION.items():
            seeds = [t["seed"] for t in teams]
            assert len(seeds) == len(set(seeds)), f"Duplicate seed in {region}"

    def test_each_team_has_required_fields(self):
        for region, teams in TEAMS_BY_REGION.items():
            for t in teams:
                assert "seed" in t, f"Missing seed: {t}"
                assert "name" in t, f"Missing name: {t}"
                assert "region" in t, f"Missing region: {t}"

    def test_region_field_matches_dict_key(self):
        for region, teams in TEAMS_BY_REGION.items():
            for t in teams:
                assert t["region"] == region, f"Team {t} has wrong region"

    def test_seed_is_integer(self):
        for teams in TEAMS_BY_REGION.values():
            for t in teams:
                assert isinstance(t["seed"], int)

    def test_name_is_nonempty_string(self):
        for teams in TEAMS_BY_REGION.values():
            for t in teams:
                assert isinstance(t["name"], str) and t["name"].strip()

    def test_team_lookup_covers_all_teams(self):
        expected = sum(len(v) for v in TEAMS_BY_REGION.values())
        assert len(TEAM_LOOKUP) == expected

    def test_team_lookup_key_format(self):
        for (region, seed), team in TEAM_LOOKUP.items():
            assert team["region"] == region
            assert team["seed"] == seed

    def test_no_duplicate_names_within_region(self):
        for region, teams in TEAMS_BY_REGION.items():
            names = [t["name"] for t in teams]
            assert len(names) == len(set(names)), f"Duplicate name in {region}: {names}"

    def test_total_64_teams(self):
        total = sum(len(v) for v in TEAMS_BY_REGION.values())
        assert total == 64
