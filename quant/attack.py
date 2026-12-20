"""Opponent-adjusted scoring rates. Fit only to previously completed games."""
import numpy as np
import pandas as pd
from scipy.optimize import minimize


def strength(frame, clubs, now):
    games = frame[(frame.kick + pd.Timedelta(hours=3) <= now)
                  & (frame.kick > now - pd.Timedelta(days=550))].dropna(subset=['FTHG', 'FTAG'])
    if len(games) < 70:
        return None
    ids, names = pd.factorize(pd.concat([games.home, games.away]))
    n = len(names)
    home, away = np.split(ids, 2)
    opponent = np.r_[away, home]
    venue = np.repeat([1., -1.], len(games))
    age = (now - games.kick).dt.total_seconds().to_numpy() / 86400
    weights = np.tile(np.exp2(-age / 130), 2)
    goals = np.minimum(np.r_[games.FTHG, games.FTAG], 6)
    # League pace and home advantage, plus attack, concession and two venue deviations.
    # Quadratic shrinkage is stronger on venue-specific terms.
    penalty = np.r_[1., 6., np.repeat([9., 9., 44., 44.], n)]
    prior = np.zeros_like(penalty)
    prior[:2] = [.25, .10]

    def loss(x):
        att, con, av, cv = x[2:].reshape(4, n)
        eta = (x[0] + att[ids] + con[opponent]
               + venue * (x[1] + av[ids] - cv[opponent]))
        rate = np.exp(eta)
        resid = (rate - goals) * weights
        value = (rate - goals * eta) @ weights + .5 * penalty @ ((x - prior) ** 2)
        gradient = np.r_[resid.sum(), resid @ venue,
                         np.bincount(ids, resid, minlength=n),
                         np.bincount(opponent, resid, minlength=n),
                         np.bincount(ids, resid * venue, minlength=n),
                         np.bincount(opponent, -resid * venue, minlength=n)]
        return value, gradient + penalty * (x - prior)

    fit = minimize(loss, prior, jac=True, method="L-BFGS-B", bounds=[(-1., 1.)] * len(prior))
    if not fit.success or not np.isfinite(fit.x).all():
        return None
    effects = dict(zip(names, fit.x[2:].reshape(4, n).T.round(5).tolist()))
    games_played = dict(zip(names, np.bincount(ids, weights, minlength=n)))
    return dict(base=fit.x[:2].round(5).tolist(), through=games.kick.max().isoformat(),
                teams={k: effects[v] + [round(float(games_played[v]), 2)]
                       for k, v in clubs.items() if games_played.get(v, 0) >= 3})

