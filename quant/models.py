"""Fit scoring distributions, learn mixing weights on later matches."""

import numpy as np
from lightgbm import LGBMRegressor
from scipy.optimize import minimize, minimize_scalar
from scipy.stats import nbinom, poisson

from markets import AUX, OUT, labels

N = 19
H, A = np.indices((N, N))
MASK = {m: np.eye(len(OUT[m]))[idx].reshape(N * N, -1) for m, idx in labels(H, A)}
EXPERTS = ["poisson", "dixon_coles", "bivariate", "negative_binomial", "lightgbm"]


def tree(x, y, loss="poisson"):
    return LGBMRegressor(
        objective=loss,
        n_estimators=80,
        num_leaves=8,
        min_child_samples=45,
        learning_rate=0.035,
        reg_lambda=4.0,
        n_jobs=1,
        verbosity=-1,
        random_state=11,
    ).fit(x, y)


def dc(h, a, u, v):
    return np.where(
        (h == 0) & (a == 0),
        -u * v,
        np.where(
            (h == 0) & (a == 1),
            u,
            np.where((h == 1) & (a == 0), v, np.where((h == 1) & (a == 1), -1, 0)),
        ),
    )


def independent(u, v, alpha=0):
    def pmf(t):
        if alpha <= 0.001:
            return poisson.pmf(np.arange(N), t[:, None])
        return nbinom.pmf(np.arange(N), 1 / alpha, 1 / (1 + alpha * t[:, None]))

    return pmf(u)[:, :, None] * pmf(v)[:, None, :]


class Experts:
    def __init__(self, x, y):
        u, v = x.lh.to_numpy(), x.la.to_numpy()
        h, a = y.FTHG.to_numpy(), y.FTAG.to_numpy()
        adjust = dc(h, a, u, v)
        self.rho = minimize_scalar(
            lambda r: -np.log1p(r * adjust).sum() + 20 * r * r,
            bounds=(-0.15, 0.06),
            method="bounded",
        ).x
        self.shared = np.clip(np.mean((h - u) * (a - v)), 0.01, 0.22)
        error = np.r_[h - u, a - v]
        mu = np.r_[u, v]
        self.alpha = np.clip((error**2 - mu).sum() / (mu**2).sum(), 0.005, 0.35)
        self.models = [tree(x, t) for t in [h, a]]
        self.aux = {}
        for k, line in AUX.items():
            t = y[k].dropna()
            if len(t) < 150:
                continue
            target = t if k != "home_possession" else (t > line).astype(float)
            if target.nunique() < 2:
                continue
            self.aux[k] = (
                tree(
                    x.loc[t.index],
                    target,
                    "poisson" if k != "home_possession" else "regression",
                ),
                target.mean(),
                max(0.001, (target.var() - target.mean()) / target.mean() ** 2),
            )

    def predict(self, x):
        u, v = x.lh.to_numpy().clip(0.15, 5), x.la.to_numpy().clip(0.15, 5)
        base = independent(u, v)
        corr = base * np.maximum(
            0.001, 1 + self.rho * dc(H, A, u[:, None, None], v[:, None, None])
        )
        shared = np.minimum(self.shared, 0.8 * np.minimum(u, v))
        private = independent(u - shared, v - shared)
        joint = np.zeros_like(base)
        for n in range(10):
            joint[:, n:, n:] += (
                private[:, : N - n, : N - n] * poisson.pmf(n, shared)[:, None, None]
            )
        ml = independent(*(t.predict(x).clip(0.15, 5) for t in self.models))
        scores = np.stack(
            [base, corr, joint, independent(u, v, self.alpha), ml], axis=1
        ).reshape(len(x), 5, -1)
        scores /= scores.sum(-1, keepdims=True)
        res = {m: scores @ mask for m, mask in MASK.items()}
        for k, (model, mean, alpha) in self.aux.items():
            line = AUX[k]
            y = model.predict(x)
            if k == "home_possession":
                p = np.column_stack([np.full(len(x), mean), y.clip(0.01, 0.99)])
            else:
                p = np.column_stack(
                    [
                        np.full(len(x), poisson.sf(line, mean)),
                        poisson.sf(line, y),
                        nbinom.sf(line, 1 / alpha, 1 / (1 + alpha * y)),
                    ]
                )
            res[f"{k}_{line}"] = np.stack([p, 1 - p], axis=2)
        return res


def truth(y):
    t = dict(labels(y.FTHG.to_numpy(), y.FTAG.to_numpy()))
    for k, line in AUX.items():
        t[f"{k}_{line}"] = np.where(y[k].isna(), -1, (y[k] < line).astype(int))
    return t


def blend(p, w, temp):
    probs = np.maximum(np.einsum("ijk,j->ik", p, w), 1e-8) ** (1 / temp)
    return probs / probs.sum(1, keepdims=True)


def family(m):
    return (
        "goals"
        if m.startswith(("home_", "away_", "total_")) and "possession" not in m
        else m
    )


class Ensemble:
    def __init__(self, x, y, books=()):
        # Last 380 examples for calibration, embargo simultaneous games.
        if len(y) < 900:
            raise ValueError("Need at least 900 finished matches")
        boundary = y.kick.iloc[-380]
        fit = y.kick < boundary - np.timedelta64(4, "h")
        valid = y.kick >= boundary
        oof = Experts(x[fit], y[fit]).predict(x[valid])
        outcomes = truth(y[valid])
        self.params = {}
        for f in sorted({family(m) for m in oof}):
            keys = [m for m in oof if family(m) == f]
            p = np.concatenate([oof[k] for k in keys])
            t = np.concatenate([outcomes[k] for k in keys])
            p, t = p[t >= 0], t[t >= 0]
            n = p.shape[1]
            if len(t) < 80:
                continue

            def loss(z):
                prob = blend(p, z[:-1], z[-1])[np.arange(len(t)), t]
                return (
                    -np.log(prob).mean()
                    + 0.004 * np.sum((z[:-1] - 1 / n) ** 2)
                    + 0.025 * (z[-1] - 1) ** 2
                )

            r = minimize(
                loss,
                np.r_[np.ones(n) / n, 1],
                method="SLSQP",
                bounds=[(0, 1)] * n + [(0.75, 1.4)],
                constraints={"type": "eq", "fun": lambda z: z[:-1].sum() - 1},
                tol=1e-9,
            )
            if not r.success:
                raise RuntimeError(r.message)
            self.params[f] = r.x
        self.anchor = {}
        from feeds import historical

        lines = [list(historical(row, books)) for row in y[valid].to_dict("records")]
        for market in ("1x2", "total_2.5"):
            # Estimate how strongly to trust prices using only the calibration fold.
            vectors = [[o for m, b, o in obs if m == market] for obs in lines]
            keep = [i for i, v in enumerate(vectors) if len(v) >= 2]
            if len(keep) < 150:
                continue
            market_p = np.array([consensus(vectors[i]) for i in keep])
            z = self.params[family(market)]
            raw = blend(oof[market][keep], z[:-1], z[-1])
            outcomes_m = outcomes[market][keep]

            def objective(params):
                p = anchored(raw, market_p, params)
                return -np.log(p[np.arange(len(keep)), outcomes_m]).mean() + 0.02 * (
                    (params[1] - 1) ** 2 + params[0] ** 2
                )

            fit_anchor = minimize(objective, [0.1, 1.0], bounds=[(0, 1), (0.8, 1.2)])
            if fit_anchor.success:
                self.anchor[market] = fit_anchor.x
        self.model = Experts(x, y)

    def predict(self, x):
        out = {}
        for m, p in self.model.predict(x).items():
            z = self.params.get(family(m))
            if z is not None and len(z) == p.shape[1] + 1:
                out[m] = blend(p, z[:-1], z[-1])
        return out


def consensus(lines):
    from markets import devig

    return np.mean([devig(o, "multiplicative") for o in lines], axis=0)


def anchored(raw, market, params):
    # Market is an additional expert, not a feature in the independent score model.
    weight, temp = params
    p = (weight * raw + (1 - weight) * market) ** (1 / temp)
    return p / p.sum(axis=-1, keepdims=True)
