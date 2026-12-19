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
