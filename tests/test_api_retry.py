import httpx

from mercato.sources import api_football
from mercato.sources.api_football import ApiFootball


def _api(responses, monkeypatch):
    monkeypatch.setattr(api_football.time, "sleep", lambda s: None)
    calls = iter(responses)
    return ApiFootball(key="k", budget=10, transport=httpx.MockTransport(lambda r: next(calls)))


def test_status_retries_a_passing_403(monkeypatch):
    ok = httpx.Response(200, json={"errors": [], "response": {"subscription": {"active": True}}})
    api = _api([httpx.Response(403), ok], monkeypatch)
    assert api.status()["subscription"]["active"]


def test_status_gives_up_after_three_403s(monkeypatch):
    api = _api([httpx.Response(403)] * 3, monkeypatch)
    try:
        api.status()
    except httpx.HTTPStatusError as e:
        assert e.response.status_code == 403
    else:
        raise AssertionError("should have raised")


def test_get_retries_once_and_counts_one_request(monkeypatch):
    api = _api([httpx.Response(503), httpx.Response(200, json={"errors": [], "response": []})], monkeypatch)
    assert api.get("fixtures", date="2026-11-30")["response"] == []
    assert api.requests_made == 1
