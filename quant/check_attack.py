"""Walk-forward league validation for the score component, without bookmaker inputs."""
import json
from pathlib import Path
import pandas as pd
from attack import strength
from feeds import read
from engine import config


def cases(start='2025-07-01', end='2026-07-01'):
    for league in json.loads(Path("clubs.json").read_text()):
        frame = read(dict(config(), league=league, first=2023), pd.Timestamp(end, tz="UTC"))
        clubs = {v: v for v in set(frame.home) | set(frame.away)}
        for date in pd.date_range(start, end, inclusive="left", freq="MS", tz="UTC"):
            model = strength(frame, clubs, date)
            if model is None:
                continue
            fixt = frame[(frame.kick >= date) & (frame.kick < date + pd.offsets.MonthBegin())]
            for r in fixt.itertuples():
                if not all(t in model['teams'] for t in (r.home, r.away)):
                    continue
                def team(t):
                    games = frame[(frame.kick < date - pd.Timedelta(hours=3)) &
                                  (frame.season == r.season) & ((frame.home == t) | (frame.away == t))]
                    scores = (games.FTHG - games.FTAG).where(games.home == t, games.FTAG - games.FTHG)
                    form = ''.join('W' if x > 0 else 'D' if x == 0 else 'L' for x in scores.iloc[-5:])
                    return dict(name=t, id=t, form=form, record=f"{(scores>0).sum()}-{(scores==0).sum()}-{(scores<0).sum()}")
                yield dict(home=team(r.home), away=team(r.away), score=[int(r.FTHG), int(r.FTAG)],
                           fit=dict(model, teams={k: model['teams'][k] for k in (r.home, r.away)}),
                           date=(r.kick+pd.Timedelta(seconds=1)).isoformat(), created=date.isoformat())


if __name__ == "__main__":
    import sys
    for game in cases(*sys.argv[1:]):
        print(json.dumps(game))

