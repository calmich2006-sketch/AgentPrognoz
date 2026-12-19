"""Frozen seasonal folds. Historical prices are indicative, not execution logs."""

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.metrics import log_loss

from feeds import historical
from markets import OUT, devig, value
from models import Ensemble, anchored, truth


def metrics(ps, t):
    p = np.asarray(ps)
    return dict(
        n=len(t),
        logloss=log_loss(t, p, labels=np.arange(p.shape[1])),
        brier=((p - np.eye(p.shape[1])[t]) ** 2).sum(axis=1).mean(),
    )


def walk(df, x, cfg, db, folder):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    folder = Path(folder)
    folder.mkdir(exist_ok=True, parents=True)
    rows = []
    bets = []
    weights = {}
    for year in sorted(df.season.unique())[4:]:
        test = df.season == year
        train = (df.season < year) & (
            df.kick < df[test].kick.min() - pd.Timedelta(hours=4)
        )
        model = Ensemble(x[train], df[train], cfg["books"])
        weights[str(year)] = {k: v.tolist() for k, v in model.params.items()}
        weights[str(year)]["anchor"] = {k: v.tolist() for k, v in model.anchor.items()}
        ps = model.predict(x[test])
        actual = truth(df[test])
        for i, r in enumerate(df[test].to_dict("records")):
            quotes = list(historical(r, cfg["books"]))
            close = {(m, b): o for m, b, o in historical(r, cfg["books"], True)}
            meta = {k: r[k] for k in ["kick", "home", "away", "season"]}
            candidates = []
            for m, p in ps.items():
                t = int(actual[m][i])
                if t < 0:
                    continue
                obs = [(b, o) for mk, b, o in quotes if mk == m]
                consensus = (
                    np.mean(
                        [devig(o, "multiplicative") for b, o in obs], axis=0
                    ).tolist()
                    if obs
                    else None
                )
                final = (
                    anchored(p[i], np.array(consensus), model.anchor[m])
                    if m in model.anchor and len(obs) >= 2
                    else p[i]
                )
                rows.append(
                    dict(
                        **meta,
                        market=m,
                        independent=p[i].tolist(),
                        p=final.tolist(),
                        outcome=t,
                        baseline=consensus,
                    )
                )
                for book, odds in obs:
                    if m not in model.anchor or len(obs) < 2:
                        continue
                    for j, price in enumerate(odds):
                        v = value(final[j], price, cfg)
                        if not v["paper_fraction"]:
                            continue
                        closing = close.get((m, book))
                        clv = price / closing[j] - 1 if closing else None
                        candidates.append(
                            dict(
                                **meta,
                                market=m,
                                side=OUT[m][j],
                                book=book,
                                odds=price,
                                clv=clv,
                                ev=v["ev"],
                                fraction=v["paper_fraction"],
                                net=price * int(t == j) - 1,
                            )
                        )
            if candidates:
                bets.append(max(candidates, key=lambda b: b["ev"]))
    if not rows:
        raise ValueError("Need 5 seasons for walk-forward")
    forecasts = pd.DataFrame(rows)
    db.execute("create or replace table walk_predictions as select * from forecasts")
    trades = pd.DataFrame(
        bets,
        columns=[
            "kick",
            "home",
            "away",
            "season",
            "market",
            "side",
            "book",
            "odds",
            "clv",
            "ev",
            "fraction",
            "net",
        ],
    )
    db.execute("create or replace table walk_paper as select * from trades")
    fig, ax = plt.subplots(figsize=(6, 6))
    ax.plot([0, 1], [0, 1], "--", color="grey")
    summary = {"markets": {}, "weights": weights, "paper": {}}
    for m, g in forecasts.groupby("market"):
        record = metrics(g.p.tolist(), g.outcome.to_numpy())
        record["independent"] = metrics(g.independent.tolist(), g.outcome.to_numpy())
        q = g[g.baseline.notna()]
        if len(q):
            record["market"] = metrics(q.baseline.tolist(), q.outcome.to_numpy())
            record["matched"] = metrics(q.p.tolist(), q.outcome.to_numpy())
        summary["markets"][m] = record
        if m in ["1x2", "btts", "total_2.5"]:
            y, xp = calibration_curve(
                (g.outcome == 0).astype(int),
                [z[0] for z in g.p],
                n_bins=10,
                strategy="quantile",
            )
            ax.plot(xp, y, "o-", label=m + " / " + OUT[m][0])
    ax.set(xlabel="Forecast", ylabel="Observed", xlim=(0, 1), ylim=(0, 1))
    ax.legend()
    fig.savefig(folder / "calibration.png", dpi=150)
    plt.close(fig)
    for label, g in [("overall", trades), *trades.groupby("season")]:
        if g.empty:
            summary["paper"][str(label)] = {"bets": 0}
            continue
        # Settle the day's tickets together. Cap daily exposure at 5%.
        date = g.kick.dt.date
        stake = g.fraction / (g.fraction.groupby(date).transform("sum") / 0.05).clip(
            lower=1
        )
        pnl = stake * g.net
        curve = (1 + pnl.groupby(date).sum()).cumprod()
        summary["paper"][str(label)] = {
            "bets": len(g),
            "yield": pnl.sum() / stake.sum(),
            "roi": curve.iloc[-1] - 1,
            "flat_yield": float(g.net.mean()),
            "clv": float(g.clv.mean()) if g.clv.count() else None,
            "clv_n": int(g.clv.count()),
        }
    (folder / "metrics.json").write_text(json.dumps(summary, indent=2, allow_nan=False))
    return summary
