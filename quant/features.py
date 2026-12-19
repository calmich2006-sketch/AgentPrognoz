"""One chronological pass. Update history only when a game could have finished."""

import math
from collections import defaultdict, deque
from datetime import timedelta

import numpy as np
import pandas as pd

CONTEXT = [
    "temperature",
    "rain",
    "wind",
    "bad_pitch",
    "cup",
    "derby",
    "volume",
    "sharp_share",
    "line_move",
]
CONTEXT += [
    side + "_" + key
    for side in ["home", "away"]
    for key in [
        "travel_km",
        "injured_minutes",
        "bans",
        "transfers",
        "lineup_change",
        "rank",
        "stakes",
        "ppda",
        "counter_rate",
        "rest_all",
    ]
]
STATS = ["xG", "xGOT", "npxG", "ST", "C", "Y", "S", "Poss", "PPDA", "Counter"]


def weighted(rows, k, prior=np.nan, mass=0):
    total = amount = 0.0
    for i, r in enumerate(reversed(rows)):
        x = r[k]
        if math.isfinite(x):
            w = 0.5 ** (i / 4)
            total += w * x
            amount += w
    if not amount:
        return prior
    return (total + prior * mass) / (amount + mass) if mass else total / amount


class History:
    def __init__(self):
        self.clubs = defaultdict(list)
        self.league = deque(maxlen=760)

    def add(self, r):
        self.league.append((r["FTHG"], r["FTAG"]))
        for side, op, p, q in [("home", "away", "H", "A"), ("away", "home", "A", "H")]:
            g, c = r["FT" + p + "G"], r["FT" + q + "G"]
            stats = {col: r.get(p + col, np.nan) for col in STATS}
            self.clubs[r[side]].append(
                dict(
                    kick=r["kick"],
                    op=r[op],
                    side=side,
                    g=g,
                    c=c,
                    pts=3 if g > c else int(g == c),
                    xGA=r.get(q + "xG", np.nan),
                    **stats,
                )
            )

    def one(self, r, asof):
        x = {}
        if r["home"] == r["away"]:
            raise ValueError("identical teams")
        # Gamma prior with 100 matches of league-level exposure.
        league = [
            (sum(a[i] for a in self.league) + 100 * v) / (len(self.league) + 100)
            for i, v in enumerate([1.45, 1.15])
        ]
        avg = sum(league) / 2
        for i, side in enumerate(["home", "away"]):
            team = self.clubs.get(r[side], [])
            opp = r["home" if i else "away"]
            recent = team[-10:]
            venue = [t for t in team if t["side"] == side][-10:]
            h2h = [
                t
                for t in team
                if t["op"] == opp and r["kick"] - t["kick"] < timedelta(days=1461)
            ][-5:]
            z = {
                "n": len(recent),
                "rest": min(30, (r["kick"] - team[-1]["kick"]).total_seconds() / 86400)
                if team
                else np.nan,
                "congestion": sum(
                    r["kick"] - t["kick"] < timedelta(days=14) for t in recent
                ),
                "h2h": weighted(h2h, "pts", 1.35, 4),
            }
            for k in ["pts", "c", "g"]:
                for n in (5, 10):
                    z[k + str(n)] = weighted(recent[-n:], k)
                z["venue_" + k] = weighted(venue, k)
            for k in STATS + ["xGA"]:
                z[k] = weighted(recent, k)
            for k, j in [("g", i), ("c", 1 - i)]:
                z[k] = (
                    0.65 * weighted(team[-25:], k, avg, 4) / avg
                    + 0.35 * weighted(venue, k, league[j], 5) / league[j]
                )
            x.update({side + "_" + k: v for k, v in z.items()})
        x["lh"] = league[0] * x["home_g"] * x["away_c"]
        x["la"] = league[1] * x["away_g"] * x["home_c"]
        for key in CONTEXT:
            x[key] = np.nan
        if pd.notna(r.get("observed")):
            stamp = pd.Timestamp(r["observed"])
            if stamp.tz is None or stamp > asof:
                raise ValueError("context after decision time")
            for k in CONTEXT:
                x[k] = float(r.get(k, np.nan))
        return x


def matrix(df):
    h = History()
    queue = deque()
    rows = []
    for r in df.to_dict("records"):
        asof = r["kick"] - timedelta(hours=1)
        while queue and queue[0]["kick"] + timedelta(hours=3) <= asof:
            h.add(queue.popleft())
        rows.append(h.one(r, asof))
        queue.append(r)
    for r in queue:
        h.add(r)
    return pd.DataFrame(rows), h
