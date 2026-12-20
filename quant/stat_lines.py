"""Fit match-stat totals from completed games, export only compact pre-match logits."""

import argparse
import json
from collections import defaultdict, deque
from pathlib import Path

import httpx
import numpy as np
from engine import config, utc
from feeds import download, read, season
from loguru import logger
from scipy.special import logit
from sklearn.linear_model import LogisticRegression

LINES = {
    "corners": [8.5, 9.5, 10.5],
    "yellow": [2.5, 3.5, 4.5, 5.5],
    "sot": [7.5, 8.5, 9.5],
}


class History:
    """One league and one match statistic. Both participants affect match totals."""

    def __init__(self, lines):
        self.lines = np.asarray(lines)
        self.recent = deque(maxlen=200)
        self.clubs = defaultdict(lambda: deque(maxlen=24))
        self.latest = None

    def append(self, kick, home, away, value):
        if not np.isfinite(value) or value < 0:
            return
        self.latest = kick
        self.recent.append(value)
        for club, venue in [(home, 0), (away, 1)]:
            self.clubs[club].append((kick, venue, value))

    def baseline(self):
        if len(self.recent) < 80:
            return None
        values = np.asarray(self.recent)
        counts = (values[:, None] > self.lines).sum(axis=0)
        return logit((counts + 2) / (len(values) + 4)), values.mean()

    def effect(self, club, venue, day, mean):
        games = [(v, n) for kick, v, n in self.clubs[club] if (day - kick).days <= 365]
        if len(games) < 6:
            return None
        weighted = weight = local = at_venue = 0.0
        for i, (v, n) in enumerate(reversed(games)):
            w = 0.95**i
            weighted += w * (n - mean)
            weight += w
            if v == venue:
                local += w * (n - mean)
                at_venue += w
        return np.array([weighted / (weight + 4), local / (at_venue + 4)])

    def observe(self, frame, stat, samples):
        for day, games in frame.groupby(frame.kick.dt.normalize(), sort=True):
            # Score a whole matchday before ingesting any result from it.
            prior = self.baseline()
            rows = list(
                games[["kick", "home", "away", stat, "season"]].itertuples(
                    index=False, name=None
                )
            )
            for kick, h, a, total, year in rows:
                if prior is None or not np.isfinite(total) or total < 0:
                    continue
                odds, mean = prior
                home = self.effect(h, 0, day, mean)
                away = self.effect(a, 1, day, mean)
                if home is None or away is None:
                    continue
                for level, line in zip(odds, self.lines):
                    samples.append((year, level, *home, *away, int(total > line)))
            for kick, h, a, total, _ in rows:
                self.append(kick, h, a, total)

    def snapshot(self, clubs, model, now):
        prior = self.baseline()
        if prior is None or (now - self.latest).days >= 10:
            return None
        levels, mean = prior
        weights = model.coef_[0]
        base = (model.intercept_[0] + levels * weights[0]).round(6).tolist()
        teams, recent = {}, {}
        for ident, name in clubs.items():
            home = self.effect(name, 0, now, mean)
            away = self.effect(name, 1, now, mean)
            if home is not None and away is not None:
                # Match totals, not a team's individual counters. Keep the
                # latest five valid observations at each relevant venue.
                recent[ident] = [
                    [
                        int(n)
                        for kick, v, n in self.clubs[name]
                        if v == venue and kick < now and (now - kick).days <= 365
                    ][-5:]
                    for venue in (0, 1)
                ]
                teams[ident] = [
                    round(float(home @ weights[1:3]), 6),
                    round(float(away @ weights[3:5]), 6),
                ]
        if len(teams) < 2:
            return None
        return {
            "through": self.latest.isoformat(),
            "lines": self.lines.tolist(),
            "base": base,
            "teams": teams,
            "recent": recent,
        }


def venue_scores(frame, clubs, now):
    # Scores always stay in home / away order. Select the last five at
    # each venue before publication, never the fixture being forecast.
    games = defaultdict(lambda: [deque(maxlen=5), deque(maxlen=5)])
    columns = ["kick", "home", "away", "FTHG", "FTAG"]
    for kick, home, away, h, a in frame[columns].itertuples(index=False, name=None):
        if kick < now and (now - kick).days <= 365:
            pair = [int(h), int(a)]
            games[home][0].append(pair)
            games[away][1].append(pair)
    return {
        key: [list(matches) for matches in games[name]]
        for key, name in clubs.items()
        if name in games
    }


def fit(rows):
    return LogisticRegression(max_iter=300).fit(rows[:, 1:-1], rows[:, -1])


def evaluate(rows, stat, year):
    """Fixed earlier-season fit. One eligible line per family per held-out match."""
    training = rows[rows[:, 0] < year]
    test = rows[rows[:, 0] == year]
    if len(training) < 1000 or not len(test):
        return
    width = len(LINES[stat])
    prob = fit(training).predict_proba(test[:, 1:-1])[:, 1].reshape(-1, width)
    truth = test[:, -1].reshape(-1, width)
    strength = np.maximum(prob, 1 - prob)
    eligible = (strength >= 0.56) & (np.round(1 / strength, 2) > 1.5)
    valid = np.nonzero(eligible.any(axis=1))[0]
    choice = (valid, (strength * eligible).argmax(axis=1)[valid])
    if len(valid):
        hits = ((prob[choice] > 0.5) == truth[choice]).sum()
        logger.info(
            "{} {}: {}/{} ({:.1%}), predicted {:.1%}, available games {}",
            stat,
            year,
            hits,
            len(valid),
            hits / len(valid),
            strength[choice].mean(),
            len(prob),
        )


def build(refresh=False, holdout=None):
    now = utc()
    clubs = json.loads(Path(__file__).with_name("clubs.json").read_text())
    samples = defaultdict(list)
    from attack import strength
    histories, scores, attacks = {}, {}, {}
    data = {}
    for code, league in clubs.items():
        cfg = dict(config(), league=code, first=season(now) - 3)
        if refresh:
            try:
                download(cfg, now)
            except (httpx.HTTPError, OSError, ValueError) as exc:
                logger.warning("{}: trying cached data ({})", code, exc)
        try:
            frame = read(cfg, now)
        except (ValueError, KeyError, OSError) as exc:
            logger.warning("Skipping {}: {}", code, exc)
            continue
        scores[code] = venue_scores(frame, league['teams'], now)
        attacks[code] = strength(frame, league['teams'], now)
        histories[code] = {}
        for stat, lines in LINES.items():
            history = History(lines)
            history.observe(frame, stat, samples[stat])
            histories[code][stat] = history
        logger.info("{}: {} completed matches", code, len(frame))
    for stat, records in samples.items():
        if len(records) < 1000:
            continue
        rows = np.asarray(records)
        if holdout is not None:
            evaluate(rows, stat, holdout)
        model = fit(rows)
        if model.coef_[0, 0] <= 0:
            raise ValueError("Non-monotone totals")
        for code, history in histories.items():
            league = clubs[code]
            snap = history[stat].snapshot(league["teams"], model, now)
            if snap:
                entry = data.setdefault(
                    league["id"], {"slug": league["slug"], "markets": {}}
                )
                entry["scores"] = scores[code]
                entry["attack"] = attacks[code]
                entry["markets"][stat] = snap
    if not data:
        raise ValueError("No current statistics")
    logger.info("Prepared {} competitions", len(data))
    return {"created": now.isoformat(), "leagues": data}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--refresh", action="store_true")
    parser.add_argument("--holdout", type=int)
    parser.add_argument("--output", type=Path, default=Path("work/stats.json"))
    args = parser.parse_args()
    payload = build(args.refresh, args.holdout)
    tmp = args.output.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, allow_nan=False, separators=(",", ":")) + "\n")
    tmp.replace(args.output)
