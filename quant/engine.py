"""One engine per league. In-memory fitted snapshot and single-writer audit log."""

import hashlib
import json
import tomllib
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import RLock

import duckdb
import pandas as pd
from loguru import logger
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from features import CONTEXT, matrix
from feeds import fixture_lines, fixtures, live_odds, match_prices, read
from markets import Price, compare
from models import Ensemble, anchored, consensus


def utc():
    return datetime.now(UTC)


def config(path="settings.toml"):
    cfg = tomllib.loads(Path(path).read_text())
    if not (
        0 < cfg["cap"] <= 1 and 0 <= cfg["kelly_fraction"] <= 1 and cfg["min_ev"] >= 0
    ):
        raise ValueError("risk settings")
    return cfg


class Fixture(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    home: str = Field(min_length=1, max_length=100)
    away: str = Field(min_length=1, max_length=100)
    kick: AwareDatetime
    prices: list[Price] = Field(default_factory=list, max_length=500)
    observed: AwareDatetime | None = None
    context: dict[str, float] = Field(default_factory=dict)

    @model_validator(mode="after")
    def check(self):
        if (
            self.home == self.away
            or set(self.context) - set(CONTEXT)
            or (self.context and not self.observed)
        ):
            raise ValueError("check teams, context keys and timestamp")
        return self


class Engine:
    def __init__(self, cfg):
        self.lock = RLock()
        self.cfg = cfg
        self.loaded = utc()
        self.df = read(cfg, self.loaded)
        self.x, self.history = matrix(self.df)
        self.latest = self.df.kick.max()
        self.teams = set(self.df[self.df.season == self.df.season.max()].home) | set(
            self.df[self.df.season == self.df.season.max()].away
        )
        self.model = Ensemble(self.x, self.df, cfg["books"])
        digest = hashlib.sha256(
            self.df.to_csv(index=False).encode()
            + json.dumps(cfg, sort_keys=True).encode()
        )
        for path in sorted(Path(__file__).parent.glob("*.py")):
            digest.update(path.read_bytes())
        self.version = digest.hexdigest()[:16]
        Path(cfg["database"]).parent.mkdir(exist_ok=True, parents=True)
        self.db = duckdb.connect(cfg["database"])
        self.db.register("archive", self.df)
        self.db.execute("create or replace table results as select * from archive")
        self.db.execute(
            "create table if not exists log_predictions (created timestamptz, version varchar, home varchar, away varchar, kick timestamptz, request json, report json)"
        )
        self.db.execute("""create or replace view settled as
   select p.*,r.FTHG,r.FTAG,r.corners,r.yellow,r.sot from log_predictions p
   left join results r on p.home=r.home and p.away=r.away and p.kick=r.kick""")

    def report(self, event, prior=()):
        with self.lock:
            return self._report(event, prior)

    def _report(self, event, prior):
        now = utc()
        if not now < event.kick <= now + timedelta(days=14):
            raise ValueError("Pre-match only, horizon 14 days")
        if not {event.home, event.away} <= self.teams:
            raise ValueError("Unknown team or season")
        if any(p.at > now for p in event.prices):
            raise ValueError("Future prices")
        row = dict(
            home=event.home,
            away=event.away,
            kick=event.kick,
            observed=event.observed,
            **event.context,
        )
        x = self.history.one(row, now)
        pred = self.model.predict(pd.DataFrame([x]))
        raw = {k: v[0] for k, v in pred.items()}
        current = {}
        changes = {}
        for q in sorted(event.prices, key=lambda a: a.at):
            key = (q.market, q.book)
            if key in current:
                changes["/".join(key)] = [
                    a - b for a, b in zip(q.odds, current[key].odds)
                ]
            current[key] = q
        valid = [q for q in current.values() if now - q.at <= timedelta(minutes=15)]
        probs = raw.copy()
        used = []
        indicative = []
        for key, params in self.model.anchor.items():
            lines = [q.odds for q in valid if q.market == key]
            if len(lines) >= 2:
                probs[key] = anchored(raw[key], consensus(lines), params)
                used.append(key)
            elif prior:
                lines = [o for m, b, o in prior if m == key]
                if len(lines) >= 2:
                    probs[key] = anchored(raw[key], consensus(lines), params)
                    indicative.append(key)
        report = compare(probs, valid, self.cfg)
        # No timestamps on Football-Data fixture quotes: expose comparison only.
        for market, book, odds in prior:
            for outcome, price in zip(report[market].values(), odds):
                outcome.setdefault("indicative_odds", {})[book] = price
        stale = now - self.latest > timedelta(days=8) or now - self.loaded > timedelta(
            hours=24
        )
        candidates = []
        for market, sides in report.items():
            for side, v in sides.items():
                if v.get("paper_fraction", 0) > 0 and market in used and not stale:
                    candidates.append(dict(market=market, side=side, **v))
        candidates.sort(key=lambda i: i["ev"], reverse=True)
        if candidates:
            best = candidates[0]
            if self.cfg["enabled"]:
                best["stake"] = best["paper_fraction"]
            logger.warning(
                "Research alert {} vs {} {} {} EV={:.2%}",
                event.home,
                event.away,
                best["market"],
                best["side"],
                best["ev"],
            )
        reasons = []
        for key, name in [("home", event.home), ("away", event.away)]:
            if x[key + "_n"]:
                reasons.append(
                    f"{name} · последние {x[key + '_n']} игр лиги с затуханием: {x[key + '_g10']:.2f} забито, {x[key + '_c10']:.2f} пропущено за игру."
                )
            else:
                reasons.append(f"{name} · нет истории, используется среднее лиги.")
        reasons.append(
            f"Базовая интенсивность голов с поправкой на соперника и поле: {x['lh']:.2f} / {x['la']:.2f}."
        )
        result = dict(
            version=self.version,
            home=event.home,
            away=event.away,
            kick=event.kick.isoformat(),
            asof=now.isoformat(),
            data_through=self.latest.isoformat(),
            stale=stale,
            explanation=reasons,
            markets=report,
            anchored=used,
            indicative_prior=indicative,
            independent={
                k: v.tolist() for k, v in raw.items() if k in indicative + used
            },
            price_changes=changes,
            ignored_prices=len(current) - len(valid),
            alerts=candidates[:3],
            decision="paper_only"
            if not self.cfg["enabled"]
            else ("skip" if not candidates else "review"),
            recommended_fraction=candidates[0]["stake"] if candidates else 0,
        )
        self.db.execute(
            "insert into log_predictions values (?,?,?,?,?,?,?)",
            [
                now,
                self.version,
                event.home,
                event.away,
                event.kick,
                event.model_dump_json(),
                json.dumps(result, allow_nan=False),
            ],
        )
        return result


def export(engine, dest, use_odds=False):
    if engine.cfg["league"] != "E0":
        raise ValueError("ESPN mapping is for E0")
    now = utc()
    games = fixtures(now)
    odds = live_odds(engine.cfg["cache"] + "/odds") if use_odds else []
    try:
        feed = fixture_lines(engine.cfg)
    except Exception as exc:
        logger.warning("No indicative fixture feed: {}", type(exc).__name__)
        feed = {}
    output = {}
    for ident, row in games.items():
        if not {row["home"], row["away"]} <= engine.teams or row["kick"] <= utc():
            continue
        prices = list(match_prices(odds, **row))
        result = engine.report(
            Fixture(**row, prices=prices),
            feed.get((row["home"], row["away"], row["kick"]), ()),
        )
        if result["stale"]:
            continue
        output[ident] = dict(
            prior=result["indicative_prior"] + result["anchored"],
            kick=result["kick"],
            home=row["home"],
            away=row["away"],
            markets={
                k: {s: round(v["p"], 8) for s, v in sides.items()}
                for k, sides in result["markets"].items()
            },
        )
    if not output:
        raise ValueError("No fresh upcoming fixtures; keep previous export")
    data = dict(
        created=now.isoformat(),
        through=engine.latest.isoformat(),
        version=engine.version,
        events=output,
    )
    path = Path(dest)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2))
    tmp.replace(path)
    return len(output)
