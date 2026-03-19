"""
NCAA bracket simulation logic.
Algorithm ported from protovoltaic/ncaa (used with permission).

Standard mode: P(team1 wins) = seed2 / (seed1 + seed2)
  — equivalent to drawing a number in [1, seed1+seed2]; team1 wins if result > seed1.
  Lower seed number = stronger team = higher win probability.

Insane mode: seeds are reduced via sqrt then perturbed with random offsets,
  dramatically increasing upset likelihood.
"""
import random

# Standard bracket seeding order (1v16, 8v9, 5v12, 4v13, 6v11, 3v14, 7v10, 2v15)
SEED_MATCHUP_ORDER = [1, 16, 8, 9, 5, 12, 4, 13, 6, 11, 3, 14, 7, 10, 2, 15]

REGION_ORDER = ["East", "West", "Midwest", "South"]

# Final Four pairings: East vs West, Midwest vs South
FINAL_FOUR_PAIRS = [("East", "West"), ("Midwest", "South")]


def pick(team1, team2, insane=False):
    """Pick a winner between two teams.

    Standard: draw uniformly from [1, s1+s2]; team1 wins if result > s1,
    so P(team1) = s2/(s1+s2).

    Insane: reduce seeds via sqrt and add random offsets before the draw,
    which shrinks differences and massively increases upset probability.
    """
    s1, s2 = team1["seed"], team2["seed"]
    if insane:
        adj1 = int(s1 ** 0.5)
        adj2 = int(s2 ** 0.5)
        f1 = adj1 + random.randint(1, max(1, adj2))
        f2 = adj2 + random.randint(1, max(1, adj1))
        return team1 if random.randint(1, f1 + f2) > f1 else team2
    return team1 if random.randint(1, s1 + s2) > s1 else team2


def simulate_tournament(teams_by_region, insane=False):
    """
    Simulate the full NCAA tournament.

    Args:
        teams_by_region: dict mapping region name -> list of 16 team dicts
                         Each team: {"seed": int, "name": str, "region": str}
        insane: bool — if True, upsets are much more likely

    Returns:
        {
            "rounds": [
                {
                    "name": "Round of 64",
                    "games": [
                        {
                            "region": "East",
                            "team1": {...},
                            "team2": {...},
                            "winner": {...}
                        },
                        ...
                    ]
                },
                ...  # Round of 32, Sweet 16, Elite Eight, Final Four, Championship
            ],
            "champion": {...}
        }
    """
    rounds_output = []

    # Build ordered bracket for each region
    region_brackets = {}
    for region_name, region_teams in teams_by_region.items():
        seed_to_team = {t["seed"]: t for t in region_teams}
        ordered = [seed_to_team[s] for s in SEED_MATCHUP_ORDER if s in seed_to_team]
        region_brackets[region_name] = ordered

    regional_round_names = ["Round of 64", "Round of 32", "Sweet 16", "Elite Eight"]

    for round_name in regional_round_names:
        round_games = []
        for region_name in REGION_ORDER:
            bracket = region_brackets[region_name]
            next_bracket = []
            for i in range(0, len(bracket), 2):
                t1 = bracket[i]
                t2 = bracket[i + 1]
                winner = pick(t1, t2, insane)
                round_games.append({
                    "region": region_name,
                    "team1": t1,
                    "team2": t2,
                    "winner": winner,
                })
                next_bracket.append(winner)
            region_brackets[region_name] = next_bracket
        rounds_output.append({"name": round_name, "games": round_games})

    # Final Four
    ff_games = []
    ff_winners = []
    for r1, r2 in FINAL_FOUR_PAIRS:
        t1 = region_brackets[r1][0]
        t2 = region_brackets[r2][0]
        winner = pick(t1, t2, insane)
        ff_games.append({
            "region": "Final Four",
            "team1": t1,
            "team2": t2,
            "winner": winner,
        })
        ff_winners.append(winner)
    rounds_output.append({"name": "Final Four", "games": ff_games})

    # Championship
    champion = pick(ff_winners[0], ff_winners[1], insane)
    rounds_output.append({
        "name": "Championship",
        "games": [{
            "region": "Championship",
            "team1": ff_winners[0],
            "team2": ff_winners[1],
            "winner": champion,
        }],
    })

    return {"rounds": rounds_output, "champion": champion}
