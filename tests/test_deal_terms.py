from datetime import date

from mercato.jobs import deal_terms as dt

DEAL = {"key": "tm:1:2022-06-14", "tm_id": 1, "name": "Darwin Núñez", "from_club": "SL Benfica",
        "to_club": "Liverpool FC", "date": date(2022, 6, 14), "headline_eur": 85e6}
ITEMS = [{"url": "https://record.pt/a", "title": "t", "summary": "s", "outlet": "Record"},
         {"url": "https://x.com/b", "title": "t", "summary": "s", "outlet": "X"}]


def test_queries_add_the_filing_search_for_listed_clubs():
    q = dt.queries(DEAL)
    assert q[0] == '"Darwin Núñez" Liverpool fee add-ons'
    assert '"Darwin Núñez" CMVM' in q
    assert not any("Juventus" in x for x in q)


def test_short_club_and_bing_links():
    assert dt.short_club("Chelsea Football Club") == "Chelsea"
    assert dt.short_club("Liverpool FC") == "Liverpool"
    assert dt.real_url("https://www.bing.com/news/apiclick.aspx?ref=x&url=https%3a%2f%2fa.com%2fn&c=1") == "https://a.com/n"


def test_parse_news_skips_blocked_sites():
    xml = """<rss><channel>
      <item><title>Núñez joins for €75m plus €25m</title><link>https://a.com/1</link><description>d</description></item>
      <item><title>BBC story</title><link>https://www.bbc.co.uk/sport/1</link></item>
      <item><title>Mbappé deal - The Guardian</title><link>https://news.google.com/rss/articles/x</link></item>
    </channel></rss>"""
    got = dt.parse_news(xml)
    assert [g["url"] for g in got] == ["https://a.com/1"]


def test_fee_sentences_keep_only_the_fee():
    page = ("<p>Núñez scored twice on Sunday.</p><script>var x = '€1m';</script>"
            "<p>Liverpool will pay €75m up front for Núñez, with €25m in add-ons.</p>")
    got = dt.fee_sentences(page, "Núñez")
    assert "€75m" in got and "scored" not in got and "var x" not in got


def test_to_row_splits_and_ranks():
    a = {"found": True, "split_given": True, "fixed_m": 75, "addons_m": 25, "addons_kind": "difficult", "instalment_years": None,
         "sell_on_pct": None, "currency": "EUR", "source_kind": "filing", "source_name": "Benfica CMVM",
         "evidence": [0]}
    row = dt.to_row(DEAL, a, ITEMS)
    assert row["found"] and row["fixed_eur"] == 75e6 and row["addons_eur"] == 25e6
    assert row["source_rank"] == 1 and row["url"] == "https://record.pt/a"
    assert row["effective_eur"] == 87.5e6


def test_to_row_rejects_a_split_that_does_not_fit_the_fee():
    a = {"found": True, "split_given": True, "fixed_m": 30, "addons_m": None, "currency": "EUR",
         "source_kind": "news", "evidence": []}
    assert not dt.to_row(DEAL, a, ITEMS)["found"]
    # a lone headline figure from the press isn't a split
    lone = {"found": True, "split_given": False, "fixed_m": 85, "addons_m": None, "currency": "EUR",
            "source_kind": "news", "evidence": []}
    assert not dt.to_row(DEAL, lone, ITEMS)["found"]
    assert dt.to_row(DEAL, {**lone, "source_kind": "filing"}, ITEMS)["found"]
    assert not dt.to_row(DEAL, {"found": False, "source_kind": "news", "evidence": []}, ITEMS)["found"]


def test_effective_discounts_instalments():
    assert dt.effective(100e6, None, None) == 100e6
    four = dt.effective(100e6, None, 4)
    assert 90e6 < four < 93e6
    assert dt.effective(100e6, 20e6, None) == 110e6


def test_gather_opens_fee_results_first_and_resolves_google(monkeypatch):
    results = [
        {"url": "https://news.google.com/rss/articles/A", "title": "Isak scores again", "summary": "", "outlet": "X"},
        {"url": "https://news.google.com/rss/articles/B", "title": "Isak joins for £125m plus £5m add-ons",
         "summary": "", "outlet": "Y"},
    ]
    monkeypatch.setattr(dt, "search", lambda client, q: results)
    monkeypatch.setattr(dt, "ARTICLES", 1)

    def fake_resolve(items):
        for it in items:
            it["url"] = it["url"].replace("https://news.google.com/rss/articles/", "https://site.com/")
    monkeypatch.setattr(dt, "resolve_google", fake_resolve)

    opened = []

    class Client:
        def get(self, url, **kw):
            opened.append(url)
            raise dt.httpx.ConnectError("offline")

    items = dt.gather(Client(), {**DEAL, "name": "Alexander Isak"})
    assert items[0]["title"].startswith("Isak joins") and opened == ["https://site.com/B"]


def test_near_drops_stories_from_another_year():
    d = date(2023, 9, 1)
    assert dt.near("Fri, 01 Sep 2023 10:00:00 GMT", d)
    assert not dt.near("Sun, 02 Aug 2026 10:00:00 GMT", d)
    assert dt.near(None, d) and dt.near("garbage", d)


def test_press_split_needs_add_ons():
    a = {"found": True, "split_given": True, "source_kind": "news", "fixed_m": 85, "addons_m": 0,
         "currency": "EUR", "evidence": [0]}
    assert not dt.to_row(DEAL, a, ITEMS)["found"]
    assert dt.to_row(DEAL, {**a, "source_kind": "club"}, ITEMS)["found"]
