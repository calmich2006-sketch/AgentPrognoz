import unittest
from datetime import timedelta
from pathlib import Path
import tempfile
import numpy as np
import pandas as pd
from fastapi.testclient import TestClient
from unittest.mock import patch
from main import app
from engine import utc, config
from features import matrix, History
from feeds import read
from markets import devig, value, Price
from pydantic import ValidationError


class Quant(unittest.TestCase):
    def test_prices(self):
        for method in ("additive", "multiplicative", "power", "shin"):
            p = devig([2, 3.3, 3.9], method)
            self.assertAlmostEqual(sum(p), 1)
            self.assertTrue(np.all(p > 0))
        v = value(0.6, 2.0, config())
        self.assertAlmostEqual(v["ev"], 0.2)
        self.assertAlmostEqual(v["full_kelly"], 0.2)
        self.assertEqual(v["paper_fraction"], 0.005)
        with self.assertRaises(ValidationError):
            Price(book="test", at=utc(), market="1x2", odds=[2, 2])

    def test_leakage(self):
        now = utc()
        r = dict(home="X", away="Y", kick=now, FTHG=5, FTAG=0)
        df = pd.DataFrame(
            [
                r,
                {**r, "kick": now + timedelta(hours=1)},
                {**r, "kick": now + timedelta(days=3)},
            ]
        )
        before, _ = matrix(df)
        df.loc[0, "FTHG"] = 0
        after, _ = matrix(df)
        pd.testing.assert_frame_equal(before.iloc[:2], after.iloc[:2])
        self.assertNotEqual(before.iloc[2].lh, after.iloc[2].lh)
        with self.assertRaises(ValueError):
            History().one({**r, "observed": now}, now - timedelta(seconds=1))

    @unittest.skipUnless(Path("work/raw/E0").exists(), "fetch archive first")
    def test_api(self):
        cfg = config()
        df = read(cfg, utc())
        with (
            tempfile.TemporaryDirectory() as d,
            patch("main.config", return_value={**cfg, "database": d + "/test.db"}),
            TestClient(app) as client,
        ):
            now = utc()
            teams = df[df.season == df.season.max()].home.unique()
            payload = dict(
                home=teams[0],
                away=teams[1],
                kick=(now + timedelta(days=1)).isoformat(),
                prices=[
                    dict(at=now.isoformat(), book=b, market="1x2", odds=[2, 3.5, 3.7])
                    for b in ["a", "b"]
                ],
            )
            report = client.post("/predict", json=payload).json()
            self.assertIn("1x2", report["anchored"])
            self.assertEqual(report["recommended_fraction"], 0)
            for market in report["markets"].values():
                self.assertAlmostEqual(sum(v["p"] for v in market.values()), 1)
            self.assertEqual(
                client.post(
                    "/predict", json={**payload, "kick": now.isoformat()}
                ).status_code,
                422,
            )
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertEqual(
                app.state.engine.db.execute("select count(*) from settled").fetchone()[
                    0
                ],
                1,
            )
