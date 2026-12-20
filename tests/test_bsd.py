import datetime as dt

import httpx
import pytest

from mercato.jobs import bsd_matches
from mercato.jobs.bsd_squads import plan
from mercato.sources.bsd import Bsd, BudgetExceeded, season_start, top5_leagues


def client(handler, **kw):
    return Bsd(key="test", transport=httpx.MockTransport(handler), min_interval=0, **kw)


def test_season_names():
    assert season_start("Premier League 26/27") == 2026
    assert season_start("Division 1 99/00") == 1999
    assert season_start("LaLiga 2025/2026") == 2025
    assert season_start("Africa Cup of Nations 2025") is None


def test_top5_exact_names_only():
    leagues = [{"id": 94, "name": "2. Bundesliga", "country": "Germany"},
               {"id": 2, "name": "Bundesliga", "country": "Germany"},
               {"id": 1, "name": "Premier League", "country": "England"},
               {"id": 70, "name": "Premier League", "country": "Russia"},
               {"id": 9, "name": "Premier League", "country": "England", "is_women": True},
               {"id": 3, "name": "La Liga", "country": "Spain"},
               {"id": 4, "name": "Serie A", "country": "Italy"},
               {"id": 6, "name": "Ligue 1", "country": "France"}]
    assert top5_leagues(leagues) == {"GB1": 1, "L1": 2, "ES1": 3, "IT1": 4, "FR1": 6}


def test_pages_follow_offset_and_send_token():
    seen = []

    def handler(req):
        seen.append(req)
        off = int(req.url.params["offset"])
        rows = [{"id": i} for i in range(off, min(off + 200, 450))]
        return httpx.Response(200, json={"count": 450, "results": rows,
                                         "next": "x" if off + 200 < 450 else None})
    api = client(handler)
    assert len(list(api.pages("players/", team_id=12))) == 450
    assert api.requests_made == 3
    assert seen[0].headers["authorization"] == "Token test"
    assert seen[0].url.params["team_id"] == "12"


def test_retry_then_404_is_empty(monkeypatch):
    monkeypatch.setattr("time.sleep", lambda s: None)
    calls = iter([httpx.Response(503), httpx.Response(404, json={"detail": "Not found"})])
    api = client(lambda req: next(calls))
    assert api.get("events/1/shotmap/") == {}
    assert api.requests_made == 2


def test_budget_and_daily_limit(monkeypatch):
    monkeypatch.setattr("time.sleep", lambda s: None)
    api = client(lambda req: httpx.Response(200, json={}), budget=1)
    api.get("coverage/")
    with pytest.raises(BudgetExceeded):
        api.get("coverage/")
    api = client(lambda req: httpx.Response(429, headers={"retry-after": "36000"}))
    with pytest.raises(BudgetExceeded):
        api.get("coverage/")


D = dt.date


def test_squad_linking_by_birth_date():
    # Man City (1). Haaland already linked; Guehi moved from Palace (2) and isn't linked yet;
    # a namesake shares nothing but a surname; a kid isn't in our data; Grealish left.
    squads = {1: [{"id": 852, "name": "Erling Haaland", "date_of_birth": "2000-07-21"},
                  {"id": 425, "name": "Marc Guéhi", "date_of_birth": "2000-07-13",
                   "availability": "injured", "injury_type": "Knee"},
                  {"id": 777, "name": "J. Silva", "date_of_birth": "2001-01-01"},
                  {"id": 999, "name": "Academy Kid", "date_of_birth": "2009-03-03"}]}
    pool = [{"mercato_id": 5, "name": "Marc Guehi", "birth_date": D(2000, 7, 13), "club_id": 2},
            {"mercato_id": 6, "name": "Bernardo Silva", "birth_date": D(1994, 8, 10), "club_id": 1}]
    p = plan(squads, {852: 1}, {1: {1, 7}, 2: {5}}, pool)
    assert p.new_ids == [(425, 5)]
    assert sorted(p.moves) == [(1, 1), (1, 5)]
    assert p.left == [7]                       # listed by nobody fetched
    assert [b["id"] for _, b in p.unmatched] == [777, 999]
    assert {m: b.get("availability") for m, b in p.status}[5] == "injured"


def test_same_birthday_needs_a_clear_name():
    squads = {1: [{"id": 1, "name": "A. Smith", "date_of_birth": "2001-05-05"}]}
    pool = [{"mercato_id": 10, "name": "Alex Smith", "birth_date": D(2001, 5, 5), "club_id": 3},
            {"mercato_id": 11, "name": "Adam Smith", "birth_date": D(2001, 5, 5), "club_id": 4}]
    assert plan(squads, {}, {}, pool).new_ids == []   # two fits, same birthday: review
    pool[1]["name"] = "Adam Jones"
    assert plan(squads, {}, {}, pool).new_ids == [(1, 10)]


def test_no_birth_date_only_within_the_club():
    squads = {1: [{"id": 1, "name": "Rodri", "date_of_birth": None}]}
    pool = [{"mercato_id": 10, "name": "Rodri", "birth_date": None, "club_id": 1}]
    assert plan(squads, {}, {}, pool).new_ids == [(1, 10)]
    pool[0]["club_id"] = 2
    assert plan(squads, {}, {}, pool).new_ids == []


PLAYER_STAT = {"player_id": 852, "team_id": 12, "minutes_played": 90, "rating": 7.5, "goals": 1,
               "goal_assist": 0, "expected_goals": 0.3586, "expected_assists": 0.103745,
               "expected_goals_on_target": 1.1531, "total_shots": 2, "key_pass": 2, "touches": 24}


def test_match_rows():
    e = {"id": 601023, "event_date": "2026-12-05T20:00:00Z", "home_team_id": 12, "away_team_id": 33,
         "home_score": 2, "away_score": 2}
    st = {"xg_estimated": False,
          "stats": {"home": {"xg": {"actual": 1.9, "estimated": False}}, "away": {"xg": {"actual": 0.7}}},
          "shotmap": [{"player_id": 852, "min": 34, "added": None, "home": True, "type": "goal",
                       "sit": "regular", "body": "left-foot", "xg": 0.31, "xgot": 0.8,
                       "xg_estimated": False, "pos": {"x": 88.1, "y": 45.0}, "gm": {"x": 50.5, "y": 30}}]}
    ev = bsd_matches.event_row(e, "GB1", 2026, {12: 101}, st)
    assert ev["home_club_id"] == 101 and ev["away_club_id"] is None and ev["home_xg"] == 1.9
    (pr,) = bsd_matches.player_rows(e["id"], [PLAYER_STAT, {"team_id": 12}], {852: 1}, {12: 101})
    assert (pr["mercato_id"], pr["club_id"], pr["minutes"], pr["xg"], pr["xgot"]) == (1, 101, 90, 0.3586, 1.1531)
    assert pr["touches"] == 24 and "stats" not in pr
    (sh,) = bsd_matches.shot_rows(e["id"], st["shotmap"], {852: 1})
    assert (sh["x"], sh["y"], sh["goal_x"], sh["result"], sh["mercato_id"]) == (88.1, 45.0, 50.5, "goal", 1)


def test_promotion_and_relegation():
    from mercato.jobs.bsd_squads import league_plan
    ours = [{"id": 1, "tm_id": 281, "name": "Manchester City"},
            {"id": 2, "tm_id": 1132, "name": "Burnley FC"}]
    others = [{"id": 3, "tm_id": 990, "name": "Coventry City"},
              {"id": 4, "tm_id": 5, "name": "AC Milan"}]
    teams = [{"id": 12, "name": "Manchester City"}, {"id": 70, "name": "Coventry City"},
             {"id": 71, "name": "Wrexham AFC"}]
    lp = league_plan(ours, others, teams, {})
    assert lp.links == {1: 12, 3: 70}
    assert lp.promoted == [3] and lp.relegated == [2]
    assert [t["id"] for t in lp.created] == [71]     # never seen: created from BSD
    # an override wins over the name
    assert league_plan(ours, others, teams, {1132: 71}).links[2] == 71


def test_profile_row():
    from mercato.jobs.bsd_profiles import profile_row
    b = {"rating": 92, "potential": "Can Polish Skills", "contract_until": "2034-06-30",
         "wage_eur_annual": 27612000, "height_cm": 195, "preferred_foot": "L",
         "attributes": {"attacking": 85}, "attributes_history": [{"year": 2025, "attacking": 85}],
         "strengths": ["Finishing"], "market_value_eur": 240000000}
    r = profile_row(852, 1, b)
    assert (r["rating"], r["wage_eur_annual"], r["height_cm"]) == (92.0, 27612000, 195)
    assert r["contract_until"] == D(2034, 6, 30)
    assert "market_value_eur" not in r   # their market value never enters Mercato


def test_paris_fc_and_psg_are_not_swapped():
    from mercato.jobs.bsd_squads import league_plan
    from mercato.mapping.names import club_similarity
    assert club_similarity("Paris FC", "Paris FC") > club_similarity("Paris FC", "Paris Saint-Germain")
    assert club_similarity("Inter", "Inter Milan") >= 95
    ours = [{"id": 1, "tm_id": 583, "name": "Paris Saint-Germain Football Club"},
            {"id": 2, "tm_id": 10004, "name": "Paris FC"}]
    teams = [{"id": 900, "name": "Paris FC"}, {"id": 901, "name": "Paris Saint-Germain"}]
    for order in (teams, teams[::-1]):
        lp = league_plan(ours, [], order, {})
        assert lp.links == {1: 901, 2: 900}
