import unittest

import pandas as pd
from stat_lines import History


class StatLines(unittest.TestCase):
    def test_matchday_and_missing_data(self):
        day = pd.Timestamp("2026-09-10", tz="UTC")
        history = History([8.5, 9.5])
        for i in range(80, 0, -1):
            history.append(day - pd.Timedelta(days=i), "A", "B", 9)
        history.append(day, "A", "C", float("nan"))
        self.assertIsNone(history.effect("C", 1, day, 9))
        self.assertIsNone(history.effect("A", 0, day + pd.Timedelta(days=366), 9))
        frame = pd.DataFrame(
            [
                {
                    "kick": day + pd.Timedelta(hours=h),
                    "home": "A",
                    "away": "B",
                    "corners": n,
                    "season": 2026,
                }
                for h, n in [(1, 15), (3, 5), (25, 8)]
            ]
        )
        samples = []
        history.observe(frame, "corners", samples)
        self.assertEqual(len(samples), 6)
        self.assertEqual(samples[0][:-1], samples[2][:-1])
        self.assertNotEqual(samples[0][-1], samples[2][-1])
        self.assertNotEqual(samples[0][:-1], samples[4][:-1])

    def test_venue_scores_are_prior_and_in_home_away_order(self):
        from stat_lines import venue_scores

        day = pd.Timestamp("2026-09-10", tz="UTC")
        frame = pd.DataFrame(
            [
                (day - pd.Timedelta(days=d), "A", "B", d, 1)
                for d in range(7, -2, -1)
            ],
            columns=["kick", "home", "away", "FTHG", "FTAG"],
        )
        scores = venue_scores(frame, {"1": "A", "2": "B"}, day)
        self.assertEqual(scores["1"][0], [[d, 1] for d in range(5, 0, -1)])
        self.assertEqual(scores["2"][1], scores["1"][0])
        self.assertEqual(scores["1"][1], [])


class TestAttack(unittest.TestCase):
    def test_future_and_unfinished_games_are_excluded(self):
        from attack import strength

        now = pd.Timestamp("2026-09-10", tz="UTC")
        names = {str(i): name for i, name in enumerate("ABCD")}
        rows = [(now - pd.Timedelta(days=i), "ABCD"[i%4], "BCDA"[i%4], 2, i%3)
                for i in range(1, 100)]
        frame = pd.DataFrame(rows, columns=["kick", "home", "away", "FTHG", "FTAG"])
        fit = strength(frame, names, now)
        self.assertEqual(len(fit["teams"]), 4)
        for hours in [-2, 1, 24]:
            frame.loc[len(frame)] = (now + pd.Timedelta(hours=hours), "A", "B", 8, 0)
        self.assertEqual(fit, strength(frame, names, now))
