import importlib.util
import unittest
from pathlib import Path

MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "telegram_alerts.py"
SPEC = importlib.util.spec_from_file_location("wavepilot_telegram", MODULE_PATH)
wavepilot = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(wavepilot)


def flat_bars(count=260):
    return [{"time":1700000000000+i*60000,"open":100.0,"high":101.0,
             "low":99.0,"close":100.0,"volume":1000.0} for i in range(count)]


def swing_points(prices, types):
    return [{"index":10+i*10,"price":price,"type":types[i],
             "time":1700000000000+(10+i*10)*60000} for i,price in enumerate(prices)]


class ElliottRuleTests(unittest.TestCase):
    def test_bearish_wave_four_must_stay_below_wave_one_low(self):
        bars=flat_bars()
        valid=swing_points([150,130,138,110,118,100],["H","L","H","L","H","L"])
        overlap=swing_points([150,130,138,102,132,90],["H","L","H","L","H","L"])
        self.assertIsNotNone(wavepilot.inspect(valid,"bearish",bars,3))
        self.assertIsNone(wavepilot.inspect(overlap,"bearish",bars,3))

    def test_tiny_fifth_wave_is_filtered(self):
        tiny=swing_points([150,130,138,110,110.1,109.9],["H","L","H","L","H","L"])
        self.assertIsNone(wavepilot.inspect(tiny,"bearish",flat_bars(),3))

    def test_trade_invalidation_is_impulse_origin(self):
        candidate=wavepilot.inspect(swing_points([150,130,138,110,118,100],["H","L","H","L","H","L"]),"bearish",flat_bars(),3)
        self.assertIsNotNone(candidate)
        self.assertEqual(candidate["invalidation"],150)


class HarmonicRuleTests(unittest.TestCase):
    def setUp(self):
        self.bars=flat_bars(100)
        self.bars[98]={"time":self.bars[98]["time"],"open":109.0,"high":110.0,"low":108.0,"close":109.5,"volume":1000.0}
        self.bars[99]={"time":self.bars[99]["time"],"open":109.5,"high":111.0,"low":109.0,"close":110.5,"volume":1000.0}
        self.points=swing_points([100,120,107.64,113.82,104.28],["L","H","L","H","L"])

    def test_confirmed_bullish_gartley_requires_closed_candle_reversal(self):
        result=wavepilot.evaluate_harmonic(self.points,"bullish",self.bars)
        self.assertIsNotNone(result)
        self.assertEqual(result["pattern"],"Gartley")
        self.assertEqual(result["direction"],"bullish")
        self.assertGreater(result["targets"][0],result["entry"])

    def test_harmonic_pattern_without_reversal_is_rejected(self):
        self.bars[-1]["close"]=109.0
        self.assertIsNone(wavepilot.evaluate_harmonic(self.points,"bullish",self.bars))


class TwoMethodSelectorTests(unittest.TestCase):
    def test_only_elliott_and_harmonic_are_eligible(self):
        wave={"fresh":True,"fibGrade":"A","score":84,"direction":"bullish","points":[]}
        harmonic={"id":"harmonic","label":"Harmonic Gartley","direction":"bullish","score":90,"points":[]}
        report=wavepilot.two_method_scan(wave,harmonic)
        self.assertEqual({item["id"] for item in report["strategies"]},{"elliott-wave","harmonic"})
        self.assertEqual(report["decision"],"BUY")
        self.assertEqual(report["selected"]["id"],"harmonic")

    def test_opposing_methods_return_wait(self):
        wave={"fresh":True,"fibGrade":"B","score":80,"direction":"bullish","points":[]}
        harmonic={"id":"harmonic","label":"Harmonic Bat","direction":"bearish","score":95,"points":[]}
        report=wavepilot.two_method_scan(wave,harmonic)
        self.assertEqual(report["decision"],"WAIT")
        self.assertIsNone(report["selected"])

    def test_grade_c_elliott_is_filtered_but_harmonic_remains_eligible(self):
        wave={"fresh":True,"fibGrade":"C","score":50,"direction":"bullish","points":[]}
        harmonic={"id":"harmonic","label":"Harmonic Bat","direction":"bearish","score":85,"points":[]}
        report=wavepilot.two_method_scan(wave,harmonic)
        self.assertEqual([x["id"] for x in report["strategies"]],["harmonic"])
        self.assertEqual(report["decision"],"SELL")


if __name__=="__main__":
    unittest.main()
