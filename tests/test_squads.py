from mercato.jobs.squads import plan


def test_moves_departures_and_new_ids():
    # Barcelona (1) lists Yamal (api 10) and Gordon (api 20, mapped, was at Newcastle 2);
    # Lewandowski (mid 3) isn't listed any more. Newcastle (2) wasn't fetched.
    squads = {1: [{"id": 10, "name": "Lamine Yamal", "age": 19, "position": "Attacker"},
                  {"id": 20, "name": "A. Gordon", "age": 25, "position": "Attacker"},
                  {"id": 30, "name": "Jobe Newcomer", "age": 21, "position": "Midfielder"},
                  {"id": 40, "name": "Unknown Kid", "age": 17, "position": "Defender"}]}
    api_to_mid = {10: 1, 20: 2}
    current = {1: {1, 3}, 2: {2}}
    pool = [{"mercato_id": 9, "name": "Jobe Newcomer", "age": 21, "group": "CM"}]
    p = plan(squads, api_to_mid, current, pool)
    assert sorted(p.moves) == [(1, 1), (1, 2), (1, 9)]
    assert p.new_ids == [(30, 9)]
    assert p.left == [3]            # Lewandowski out of the top five
    assert [a["id"] for _, a in p.unmatched] == [40]


def test_unfetched_clubs_untouched():
    p = plan({}, {10: 1}, {1: {1, 3}}, [])
    assert p.moves == [] and p.left == []
