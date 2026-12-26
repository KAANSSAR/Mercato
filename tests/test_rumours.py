from mercato.jobs.rumours import (
    best_club,
    best_player,
    clean,
    fee_eur,
    looks_like_transfer,
    parse_feed,
    to_rows,
)

FEED = """<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>
<item><title><![CDATA[Arsenal ready to break record for Nusa &#8211; Exclusive]]></title>
<link>https://example.com/a</link><pubDate>Sun, 20 Dec 2026 11:23:45 +0000</pubDate>
<description><![CDATA[<p>Arsenal are prepared to pay &pound;70m.</p>]]></description></item>
<item><title>Kovac slams Dortmund display</title><link>https://example.com/b</link>
<description>Poor performance in Leipzig.</description></item>
</channel></rss>"""


def test_parse_feed_unescapes_and_strips():
    items = parse_feed(FEED, "Test")
    assert [i["url"] for i in items] == ["https://example.com/a", "https://example.com/b"]
    assert items[0]["title"] == "Arsenal ready to break record for Nusa – Exclusive"
    assert items[0]["summary"] == "Arsenal are prepared to pay £70m."
    assert items[0]["published"].year == 2026 and items[1]["published"] is None
    assert clean("a&amp;#8217;b") == "a’b"


def test_word_filter():
    _a, b = parse_feed(FEED, "Test")
    assert not looks_like_transfer(b)
    assert looks_like_transfer({"title": "Juventus eye move for Bernasconi", "summary": ""})


def test_fees():
    assert fee_eur({"fee_m": 70, "currency": "GBP"}) == 81_900_000
    assert fee_eur({"fee_m": 50, "currency": None}) == 50_000_000
    assert fee_eur({"fee_m": None}) is None
    assert fee_eur({"fee_m": 9000, "currency": "EUR"}) is None   # a misread


CLUBS = [(1, "Arsenal FC"), (2, "Paris Saint-Germain"), (3, "Paris FC"), (4, "Tottenham Hotspur"),
         (5, "Como 1907"), (6, "Juventus FC"), (7, "Atalanta BC")]


def test_clubs():
    assert best_club("Arsenal", CLUBS) == 1
    assert best_club("Paris Saint-Germain", CLUBS) == 2
    assert best_club("Paris FC", CLUBS) == 3
    assert best_club("Tottenham", CLUBS) == 4
    assert best_club("Real Betis", CLUBS) is None
    assert best_club(None, CLUBS) is None


def _players(rows):
    idx = {}
    for p in rows:
        for t in p["name"].lower().split():
            idx.setdefault(t, []).append(p)
    return idx


def test_players_and_namesakes():
    ps = _players([
        {"mercato_id": 10, "name": "Nico Paz", "club_id": 5, "current_top5": True},
        {"mercato_id": 11, "name": "Marcos Senesi", "club_id": 9, "current_top5": True},
        {"mercato_id": 20, "name": "Danilo", "club_id": 6, "current_top5": False},
        {"mercato_id": 21, "name": "Danilo", "club_id": 2, "current_top5": True},
    ])
    assert best_player("Nico Paz", None, ps) == 10
    assert best_player("Danilo", 6, ps) == 20      # the one at the club named
    assert best_player("Danilo", None, ps) == 21   # else the one still in the top five
    assert best_player("Someone Else", None, ps) is None


def test_rows_from_ai_moves():
    item = {"url": "u", "outlet": "Test", "published": None}
    ps = _players([{"mercato_id": 30, "name": "Lorenzo Bernasconi", "club_id": 7, "current_top5": True}])
    moves = [{"player": "Lorenzo Bernasconi", "from_club": "Atalanta", "to_club": "Juventus",
              "kind": "permanent", "stage": "interest", "fee_m": 25, "currency": "EUR"},
             {"player": "Lorenzo Bernasconi", "from_club": "Atalanta", "to_club": "Juventus",
              "kind": "permanent", "stage": "talks"},                      # duplicate: dropped
             {"player": "X Y", "from_club": "Atalanta", "to_club": "Atalanta",
              "kind": "permanent", "stage": "bid"},                        # same club: dropped
             {"player": "", "kind": "loan", "stage": "bid"},
             {"player": "Z", "to_club": "Juventus", "kind": "weird", "stage": "rumour"},
             {"player": "W", "from_club": "Atalanta", "kind": "permanent", "stage": "interest"}]  # nowhere: dropped
    rows = to_rows(item, moves, CLUBS, ps)
    assert len(rows) == 2
    r = rows[0]
    assert (r["mercato_id"], r["from_club_id"], r["to_club_id"], r["fee_eur"]) == (30, 7, 6, 25_000_000)
    assert (rows[1]["kind"], rows[1]["stage"]) == ("unknown", "interest")


def test_gemini_moves_to_another_model_when_busy_or_gone(monkeypatch):
    import httpx

    from mercato.jobs import rumours

    monkeypatch.setattr(rumours.time, "sleep", lambda s: None)
    seen = []

    def handler(req: httpx.Request):
        if req.method == "GET":
            return httpx.Response(200, json={"models": [
                {"name": "models/gemini-flash-latest", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-9-flash", "supportedGenerationMethods": ["generateContent"]}]})
        model = req.url.path.split("/")[-1].split(":")[0]
        seen.append(model)
        if model == "gemini-flash-latest":
            return httpx.Response(503)
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": '{"ok": true}'}]}}]})

    g = rumours.Gemini("k", httpx.Client(transport=httpx.MockTransport(handler)))
    assert g.json("hi", {}) == {"ok": True}
    assert seen == ["gemini-flash-latest", "gemini-flash-latest", "gemini-9-flash"]
    assert g.model == "gemini-9-flash"


def test_gemini_switches_straight_away_when_out_for_the_day(monkeypatch):
    import httpx

    from mercato.jobs import rumours

    monkeypatch.setattr(rumours.time, "sleep", lambda s: None)
    seen = []

    def handler(req: httpx.Request):
        if req.method == "GET":
            return httpx.Response(200, json={"models": [
                {"name": "models/gemini-flash-latest", "supportedGenerationMethods": ["generateContent"]},
                {"name": "models/gemini-9-flash", "supportedGenerationMethods": ["generateContent"]}]})
        model = req.url.path.split("/")[-1].split(":")[0]
        seen.append(model)
        if model == "gemini-flash-latest":
            return httpx.Response(429, text='{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}')
        return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": '{"ok": true}'}]}}]})

    g = rumours.Gemini("k", httpx.Client(transport=httpx.MockTransport(handler)))
    assert g.json("hi", {}) == {"ok": True}
    assert seen == ["gemini-flash-latest", "gemini-9-flash"]
