"""Football-Data archive, optional pre-match snapshots and ESPN fixture IDs."""

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np
import pandas as pd
from loguru import logger

from markets import Price

ALIASES = {
    "Manchester City": "Man City",
    "Manchester United": "Man United",
    "Tottenham Hotspur": "Tottenham",
    "Brighton & Hove Albion": "Brighton",
    "Newcastle United": "Newcastle",
    "Leeds United": "Leeds",
    "Ipswich Town": "Ipswich",
    "West Ham United": "West Ham",
    "Nottingham Forest": "Nott'm Forest",
    "Wolverhampton Wanderers": "Wolves",
    "Hull City": "Hull",
    "Coventry City": "Coventry",
    "AFC Bournemouth": "Bournemouth",
    "Leicester City": "Leicester",
    "Sheffield Utd": "Sheffield United",
}
BOOKS = {
    "pinnacle": "PS",
    "bet365": "B365",
    "bwin": "BW",
    "williamhill": "WH",
    "betvictor": "VC",
    "betfair": "BFD",
}


def season(now):
    return now.year - int(now.month < 7)


def download(cfg, now):
    root = Path(cfg["cache"]) / cfg["league"]
    root.mkdir(parents=True, exist_ok=True)

    def get(year):
        code = f"{year % 100:02}{(year + 1) % 100:02}"
        path = root / (code + ".csv")
        if path.exists() and (
            (year < season(now) and now.month != 7)
            or now.timestamp() - path.stat().st_mtime < 1800
        ):
            return
        url = f"https://www.football-data.co.uk/mmz4281/{code}/{cfg['league']}.csv"
        r = httpx.get(url, follow_redirects=True, timeout=30)
        if r.status_code == 404 and year == season(now):
            return
        r.raise_for_status()
        if b"HomeTeam" not in r.content[:250]:
            raise ValueError("unexpected archive")
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(r.content)
        tmp.replace(path)

    with ThreadPoolExecutor(4) as pool:
        list(pool.map(get, range(cfg["first"], season(now) + 1)))


def read(cfg, now):
    frames = []
    for path in sorted((Path(cfg["cache"]) / cfg["league"]).glob("????.csv")):
        year = 2000 + int(path.stem[:2])
        if year < cfg["first"]:
            continue
        try:
            d = pd.read_csv(path, encoding="utf-8-sig")
        except UnicodeDecodeError:
            d = pd.read_csv(path, encoding="cp1252")
        d = d.dropna(subset=["Date", "HomeTeam", "AwayTeam", "FTHG", "FTAG"]).copy()
        times = d["Time"].fillna("12:00") if "Time" in d else "12:00"
        d["kick"] = (
            pd.to_datetime(d.Date + " " + times, format="mixed", dayfirst=True)
            .dt.tz_localize(cfg["zone"])
            .dt.tz_convert("UTC")
        )
        d["season"] = year
        frames.append(d)
    if not frames:
        raise ValueError("No archive. Run fetch first.")
    df = pd.concat(frames, ignore_index=True).rename(
        columns={"HomeTeam": "home", "AwayTeam": "away"}
    )
    df = (
        df[df.kick + pd.Timedelta(hours=3) <= now]
        .sort_values("kick")
        .reset_index(drop=True)
    )
    if df.duplicated(["kick", "home", "away"]).any():
        raise ValueError("duplicate fixture")
    for col in ["FTHG", "FTAG"]:
        if not ((df[col] >= 0) & (df[col] % 1 == 0)).all():
            raise ValueError("bad score")
    # Optional enrichment, joined one-to-one. Never overwrite scores or odds.
    extra = Path(cfg["cache"]) / cfg["league"] / "features.csv"
    if extra.exists():
        from features import CONTEXT, STATS

        fields = {"home", "away", "kick", "observed", *CONTEXT}
        fields.update(side + k for side in "HA" for k in STATS)
        ext = pd.read_csv(extra)
        if set(ext) - fields:
            raise ValueError(f"Unknown enrichment columns {set(ext) - fields}")
        ext["kick"] = pd.to_datetime(ext.kick, utc=True)
        if set(ext) & set(CONTEXT):
            if "observed" not in ext or ext.observed.isna().any():
                raise ValueError("Missing context timestamp")
        df = df.merge(
            ext,
            how="left",
            on=["kick", "home", "away"],
            validate="1:1",
            suffixes=("", "_extra"),
        )
        for col in list(df):
            if col.endswith("_extra"):
                base = col[:-6]
                df[base] = df[base].fillna(df.pop(col))
    df["corners"] = df.HC + df.AC
    df["yellow"] = df.HY + df.AY
    df["sot"] = df.HST + df.AST
    df["home_possession"] = df.get("HPoss", np.nan)
    return df


def historical(row, books, closing=False):
    for book in books:
        if book not in BOOKS:
            continue
        for market, suffix in [("1x2", "HDA"), ("total_2.5", [">2.5", "<2.5"])]:
            pre = BOOKS[book]
            if market != "1x2" and book == "pinnacle":
                pre = "P"
            odds = [
                row.get(pre + ("C" if closing else "") + key, np.nan) for key in suffix
            ]
            if all(np.isfinite(v) and v > 1 for v in odds):
                yield market, book, odds


def fixtures(now):
    def day(i):
        key = (now + timedelta(days=i)).strftime("%Y%m%d")
        try:
            res = httpx.get(
                "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard",
                params={"dates": key},
                timeout=15,
            )
            res.raise_for_status()
            return res.json()["events"]
        except Exception as exc:
            logger.warning("No ESPN data for {}: {}", key, type(exc).__name__)
            return []

    out = {}
    with ThreadPoolExecutor(4) as pool:
        for events in pool.map(day, range(-1, 9)):
            for event in events:
                kick = pd.Timestamp(event["date"])
                if (
                    not now < kick < now + timedelta(days=8)
                    or event["status"]["type"]["state"] != "pre"
                ):
                    continue
                teams = {
                    t["homeAway"]: t["team"]["displayName"]
                    for t in event["competitions"][0]["competitors"]
                }
                out[event["id"]] = dict(
                    kick=kick, **{k: ALIASES.get(v, v) for k, v in teams.items()}
                )
    return out


def live_odds(cache):
    # Store only source data; never log a URL containing the API key.
    root = Path(cache)
    root.mkdir(parents=True, exist_ok=True)
    url = "https://api.the-odds-api.com/v4/sports/soccer_epl/odds/"
    try:
        r = httpx.get(
            url,
            params=dict(
                apiKey=os.environ["ODDS_API_KEY"],
                bookmakers="pinnacle,bwin,williamhill,betvictor,unibet_eu",
                markets="h2h,totals",
                oddsFormat="decimal",
            ),
            timeout=20,
        )
        r.raise_for_status()
    except httpx.HTTPError:
        raise RuntimeError("Odds feed unavailable; check key and quota") from None
    now = datetime.now(UTC)
    events = r.json()
    (root / now.strftime("%Y%m%dT%H%M%SZ.json")).write_bytes(r.content)
    return events


def match_prices(events, home, away, kick):
    for e in events:
        names = [e["home_team"], e["away_team"]]
        if [ALIASES.get(n, n) for n in names] != [home, away] or abs(
            (pd.Timestamp(e["commence_time"]) - kick).total_seconds()
        ) > 900:
            continue
        for b in e["bookmakers"]:
            for m in b["markets"]:
                if m["key"] not in ("h2h", "totals"):
                    continue
                odds = {o["name"]: o["price"] for o in m["outcomes"]}
                keys = (
                    [names[0], "Draw", names[1]]
                    if m["key"] == "h2h"
                    else ["Over", "Under"]
                )
                lines = {o.get("point") for o in m["outcomes"]}
                if len(lines) != 1 or not all(k in odds for k in keys):
                    continue
                market = "1x2" if m["key"] == "h2h" else f"total_{lines.pop()}"
                from markets import OUT

                if market in OUT:
                    yield Price(
                        market=market,
                        book=b["key"],
                        at=m.get("last_update") or b["last_update"],
                        odds=[odds[k] for k in keys],
                    )


def fixture_lines(cfg):
    """Undated quotes: usable as a pre-match prior, never an executable price."""
    from io import BytesIO

    response = httpx.get(
        "https://www.football-data.co.uk/fixtures.csv",
        follow_redirects=True,
        timeout=18,
    )
    response.raise_for_status()
    path = Path(cfg["cache"]) / "fixtures"
    path.mkdir(exist_ok=True, parents=True)
    (path / datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ.csv")).write_bytes(
        response.content
    )
    frame = pd.read_csv(
        BytesIO(response.content), encoding="utf-8-sig", encoding_errors="replace"
    )
    frame = frame[frame.Div == cfg["league"]]
    output = {}
    for row in frame.to_dict("records"):
        t = (
            pd.to_datetime(row["Date"] + " " + row["Time"], dayfirst=True)
            .tz_localize(cfg["zone"])
            .tz_convert("UTC")
        )
        key = (row["HomeTeam"], row["AwayTeam"], t)
        output[key] = [(market, b, o) for market, b, o in historical(row, cfg["books"])]
    return output
