import importlib.util
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "telegram_alerts.py"
SPEC = importlib.util.spec_from_file_location("wavepilot_telegram", MODULE_PATH)
wavepilot = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(wavepilot)


def flat_bars(count=260):
    return [{"time": 1700000000000 + i * 60000, "open": 100.0, "high": 101.0,
             "low": 99.0, "close": 100.0, "volume": 1000.0} for i in range(count)]


def swing_points(prices, types):
    return [{"index": 10 + i * 10, "price": price, "type": types[i],
             "time": 1700000000000 + (10 + i * 10) * 60000}
            for i, price in enumerate(prices)]


class ElliottRuleTests(unittest.TestCase):
    def test_bearish_wave_four_must_stay_below_wave_one_low(self):
        bars = flat_bars()
        valid = swing_points([150, 130, 138, 110, 118, 100], ["H", "L", "H", "L", "H", "L"])
        overlap = swing_points([150, 130, 138, 102, 132, 90], ["H", "L", "H", "L", "H", "L"])
        self.assertIsNotNone(wavepilot.inspect(valid, "bearish", bars, 3))
        self.assertIsNone(wavepilot.inspect(overlap, "bearish", bars, 3))

    def test_tiny_fifth_wave_is_filtered(self):
        bars = flat_bars()
        tiny = swing_points([150, 130, 138, 110, 110.1, 109.9], ["H", "L", "H", "L", "H", "L"])
        self.assertIsNone(wavepilot.inspect(tiny, "bearish", bars, 3))

    def test_trade_invalidation_is_impulse_origin(self):
        bars = flat_bars()
        points = swing_points([150, 130, 138, 110, 118, 100], ["H", "L", "H", "L", "H", "L"])
        candidate = wavepilot.inspect(points, "bearish", bars, 3)
        self.assertIsNotNone(candidate)
        self.assertEqual(candidate["invalidation"], 150)

    def test_flat_market_does_not_create_strategy_entry(self):
        report = wavepilot.strategy_scan(flat_bars(), None)
        self.assertEqual(report["decision"], "WAIT")


if __name__ == "__main__":
    unittest.main()
