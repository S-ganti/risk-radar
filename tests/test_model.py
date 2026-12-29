"""Checks on the maths behind data/model.json.   python -m unittest tests.test_model"""
import json
import math
import random
import sys
import unittest
from unittest.mock import patch
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from engine import budget, regress  # noqa: E402
import build_model  # noqa: E402
import validate  # noqa: E402


class Sheet(unittest.TestCase):
    def test_corrections_are_in_the_sheet(self):
        read = lambda f: json.loads((ROOT / "data" / f).read_text(encoding="utf-8"))  # noqa: E731
        rows = read("commodities.json")["commodities"]
        level = {"onshore": 4, "offshore": 3, "proxy": 2, "otc": 1, "none": 0}
        for c in read("corrections.json")["corrections"]:
            self.assertEqual(rows[c["id"]]["ind"]["hedge"], level[c["class"]], c["id"])


class MissingPrices(unittest.TestCase):
    def test_a_cut_short_history_is_asked_for_again(self):
        day = lambda i: f"{2000 + i // 336}-{i // 28 % 12 + 1:02d}-{i % 28 + 1:02d}"  # noqa: E731
        whole = [(day(i), 1.0 + i) for i in range(2500)]
        with patch.object(build_model, "yahoo", side_effect=[whole[-1:], whole[:1250], whole[1250:]]) as ask, patch("sys.stderr"):
            self.assertEqual(build_model.ask_again("CC=F", whole[-1:]), whole)
        self.assertEqual(ask.call_count, 3)

    def test_a_missing_price_is_not_a_missing_contract(self):
        contracts = json.loads((ROOT / "data" / "contracts.json").read_text(encoding="utf-8"))
        self.assertEqual(build_model.unpriced("cocoa", contracts), {"name": "ICE cocoa", "how": "untested", "status": "untested"})
        self.assertEqual(build_model.unpriced("no-such-input", contracts), {"status": "none"})


class Budget(unittest.TestCase):
    def test_same_seed_same_draw(self):
        self.assertEqual(budget.draw_index(100, 50), budget.draw_index(100, 50))

    def test_blocks_keep_months_together(self):
        rows = budget.draw_index(100, 2000)
        follow = sum(b == (a + 1) % 100 for r in rows for a, b in zip(r, r[1:])) / (2000 * 11)
        self.assertAlmostEqual(follow, 2 / 3, delta=.03)

    def test_flat_prices_carry_no_risk(self):
        self.assertEqual(set(budget.uplift([0.0] * 20, [1] * 12, budget.draw_index(20, 10))), {0.0})

    def test_uplift_is_the_average_of_twelve_prices(self):
        got = budget.uplift([.01] * 5, [1] * 12, [[0] * 12])[0]
        self.assertAlmostEqual(got, sum(math.exp(.01 * k) for k in range(1, 13)) / 12 - 1)

    def test_widening_acts_on_the_year_not_the_month(self):
        idx = budget.draw_index(5, 1)
        base = budget.uplift([.1, -.2, .3, 0, .05], [1] * 12, idx)[0]
        self.assertAlmostEqual(budget.uplift([.1, -.2, .3, 0, .05], [1] * 12, idx, widen=1.4)[0], (1 + base) ** 1.4 - 1)

    def test_one_shock_is_not_counted_twice(self):
        self.assertEqual(budget.vol_ratio(5, 1), 1.5)
        self.assertGreaterEqual(budget.stretch((1.0, .2), 3.0), 1.0)
        self.assertGreater(budget.stretch((1.0, .2), .1), budget.stretch((1.0, .2), .8))

    def test_fitted_stretch_covers_what_it_was_asked_to(self):
        r = random.Random(1)
        rows = [(r.gauss(0, .2), -.2, .2) for _ in range(3000)]
        inside, *_ = budget.score(rows, budget.fit_stretch(rows, .90))
        self.assertAlmostEqual(inside, .90, delta=.02)


class Regression(unittest.TestCase):
    def test_hedge_scored_on_unseen_months(self):
        r = random.Random(2)
        x = [r.gauss(0, 1) for _ in range(200)]
        good = regress.hedge_fit([.5 * v + r.gauss(0, .1) for v in x], x)
        noise = regress.hedge_fit([r.gauss(0, 1) for _ in x], x)
        self.assertAlmostEqual(good["ratio"], .5, delta=.05)
        self.assertGreater(good["oos"], .9)
        self.assertLess(noise["oos"], .15)


class Gate(unittest.TestCase):
    def test_validator_blocks_an_empty_model(self):
        from datetime import datetime, timezone
        g = validate.Gate()
        validate.validate_model(g, datetime.now(timezone.utc), {"companies": [{"id": "x"}], "markets": {}, "hedge": {"steel": {"how": "measured"}}, "built": "2020-01-01T00:00:00+00:00"})
        self.assertEqual(len(g.errors), 3)


if __name__ == "__main__":
    unittest.main()
