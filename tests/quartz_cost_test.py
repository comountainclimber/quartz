from pathlib import Path
from decimal import Decimal
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from quartz_cost import estimate, BUCKET, TEAM


class CostTest(unittest.TestCase):
    def setUp(self):
        self.metrics = dict(bucket=BUCKET, peak_bytes=0, class_a=0, class_b=0)
        self.vercel = dict(teamSlug=TEAM, target=dict(scope="project", name="quartz", scopeId="p"),
                           spend=dict(currentSpend=0, unit="usd"),
                           budget=dict(scope="project", scopeId="p", status="active", amount=3,
                                       thresholds=[dict(percent=100, pauseUsage=True)]))

    def test_isolated(self):
        self.metrics["account_total"] = 999999999
        self.assertEqual(estimate(self.metrics, self.vercel), (0, 0, 0))
        with self.assertRaises(ValueError):
            estimate(dict(self.metrics, bucket="other"), self.vercel)
        self.vercel["target"]["scope"] = "team"
        with self.assertRaises(ValueError):
            estimate(self.metrics, self.vercel)

    def test_rounding(self):
        self.metrics.update(peak_bytes=477957, class_a=4, class_b=1000001)
        self.vercel["spend"]["currentSpend"] = 1.25
        host, raw, reserve = estimate(self.metrics, self.vercel)
        self.assertEqual(host, Decimal("1.25"))
        self.assertLess(raw, Decimal("0.361"))
        self.assertEqual(reserve, Decimal("5.2385"))

    def test_pause_required(self):
        self.vercel["budget"]["thresholds"][0]["pauseUsage"] = False
        with self.assertRaises(ValueError):
            estimate(self.metrics, self.vercel)


if __name__ == "__main__":
    unittest.main()
