"""Settlement definitions and price arithmetic. All lines are half lines."""


import numpy as np
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from scipy.optimize import brentq

# The same predicates settle historical scores and integrate probability grids.
GOALS = {"1x2": ("home", "draw", "away"), "btts": ("yes", "no")}
for prefix, lines in [("total", range(5)), ("home", range(4)), ("away", range(4))]:
    for n in lines:
        GOALS[f"{prefix}_{n + 0.5}"] = ("over", "under")
AUX = {"corners": 9.5, "yellow": 3.5, "sot": 8.5, "home_possession": 50.5}
OUT = {**GOALS, **{f"{k}_{v}": ("over", "under") for k, v in AUX.items()}}


def labels(h, a):
    yield "1x2", np.where(h > a, 0, np.where(h == a, 1, 2))
    yield "btts", ((h == 0) | (a == 0)).astype(int)
    for m in list(GOALS)[2:]:
        side, line = m.split("_")
        yield (
            m,
            ({"total": h + a, "home": h, "away": a}[side] < float(line)).astype(int),
        )


class Price(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    market: str
    book: str = Field(min_length=1, max_length=64)
    at: AwareDatetime
    odds: list[float] = Field(min_length=2, max_length=3)

    @model_validator(mode="after")
    def valid(self):
        if (
            self.market not in OUT
            or len(self.odds) != len(OUT[self.market])
            or not all(1 < x < 10000 for x in self.odds)
        ):
            raise ValueError("Expected complete decimal market in OUT order")
        return self


def devig(odds, method="power"):
    q = 1 / np.asarray(odds, float)
    if not np.all((q > 0) & (q < 1)):
        raise ValueError("invalid prices")
    s = q.sum()
    if method == "multiplicative":
        return q / s
    if method == "additive":
        p = q - (s - 1) / len(q)
        if min(p) <= 0:
            raise ValueError("negative additive probability")
        return p
    if method == "power":
        return q ** brentq(lambda k: (q**k).sum() - 1, 0, 1e6)
    if method != "shin":
        raise ValueError(method)
    if s < 1 - 1e-10:
        raise ValueError("Shin requires positive margin")
    if abs(s - 1) < 1e-10:
        return q / s
    t = q * q / s

    def shin(z):
        return 2 * t / (np.sqrt(z * z + 4 * (1 - z) * t) + z)

    return shin(brentq(lambda z: shin(z).sum() - 1, 0, 1))


def value(p, price, cfg):
    ev = float(p * price - 1)
    full = max(0.0, ev / (price - 1))
    fraction = (
        min(cfg["cap"], cfg["kelly_fraction"] * full) if ev >= cfg["min_ev"] else 0.0
    )
    return dict(ev=ev, full_kelly=full, paper_fraction=fraction, stake=0.0)


def compare(probs, prices, cfg):
    # Take the latest complete snapshot per book before selecting a best price.
    latest = {}
    for q in sorted(prices, key=lambda x: x.at):
        latest[q.market, q.book] = q
    result = {}
    for m, ps in probs.items():
        result[m] = {}
        for i, key in enumerate(OUT[m]):
            quotes = []
            for (market, book), q in latest.items():
                if market != m:
                    continue
                try:
                    fair = devig(q.odds, cfg["method"])[i]
                except ValueError:
                    continue
                quotes.append(
                    dict(
                        book=book,
                        odds=q.odds[i],
                        at=q.at.isoformat(),
                        implied=1 / q.odds[i],
                        no_vig=float(fair),
                    )
                )
            result[m][key] = dict(p=float(ps[i]), fair=1 / float(ps[i]), quotes=quotes)
            if quotes:
                best = max(quotes, key=lambda x: x["odds"])
                result[m][key].update(best=best, **value(ps[i], best["odds"], cfg))
    return result
