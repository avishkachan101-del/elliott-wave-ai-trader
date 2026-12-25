#!/usr/bin/env python3
"""WavePilot Telegram scanner — mirrors the browser's conservative Elliott + selector rules.
This is a deterministic research heuristic, not a probability model or trading advice.
"""
import json
import math
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

SYMBOL = os.getenv("WAVEPILOT_SYMBOL", "BTCUSDT").upper()
INTERVAL = os.getenv("WAVEPILOT_INTERVAL", "1h")
STATE_FILE = Path(".wavepilot-state/state.json")
DEPTHS = (2, 3, 5, 8)


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "WavePilot-AI-Alerts/2.0"})
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.loads(response.read().decode("utf-8"))


def mean(values):
    return sum(values) / len(values) if values else 0.0


def ema(values, period):
    out = [None] * len(values)
    if len(values) < period:
        return out
    value = mean(values[:period])
    out[period - 1] = value
    k = 2.0 / (period + 1)
    for i in range(period, len(values)):
        value = values[i] * k + value * (1.0 - k)
        out[i] = value
    return out


def rsi_series(closes, period=14):
    out = [None] * len(closes)
    if len(closes) <= period:
        return out
    gains = losses = 0.0
    for i in range(1, period + 1):
        change = closes[i] - closes[i - 1]
        gains += max(change, 0.0)
        losses += max(-change, 0.0)
    avg_gain, avg_loss = gains / period, losses / period
    out[period] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1.0 + avg_gain / avg_loss)
    for i in range(period + 1, len(closes)):
        change = closes[i] - closes[i - 1]
        avg_gain = (avg_gain * (period - 1) + max(change, 0.0)) / period
        avg_loss = (avg_loss * (period - 1) + max(-change, 0.0)) / period
        out[i] = 100.0 if avg_loss == 0 else 100.0 - 100.0 / (1.0 + avg_gain / avg_loss)
    return out


def true_ranges(bars):
    values = []
    for i, bar in enumerate(bars):
        if i == 0:
            values.append(bar["high"] - bar["low"])
        else:
            prev = bars[i - 1]["close"]
            values.append(max(bar["high"] - bar["low"], abs(bar["high"] - prev), abs(bar["low"] - prev)))
    return values


def atr_series(bars, period=14):
    tr = true_ranges(bars)
    out = [None] * len(bars)
    if len(bars) <= period:
        return out
    value = mean(tr[1:period + 1])
    out[period] = value
    for i in range(period + 1, len(bars)):
        value = (value * (period - 1) + tr[i]) / period
        out[i] = value
    return out


def adx_at(bars, period=14):
    if len(bars) < period * 2 + 2:
        return None
    tr, plus, minus = [], [], []
    for i in range(1, len(bars)):
        up = bars[i]["high"] - bars[i - 1]["high"]
        down = bars[i - 1]["low"] - bars[i]["low"]
        plus.append(up if up > down and up > 0 else 0.0)
        minus.append(down if down > up and down > 0 else 0.0)
        prev = bars[i - 1]["close"]
        tr.append(max(bars[i]["high"] - bars[i]["low"], abs(bars[i]["high"] - prev), abs(bars[i]["low"] - prev)))
    dx = []
    for i in range(period - 1, len(tr)):
        tr_mean = mean(tr[i - period + 1:i + 1])
        p_mean = mean(plus[i - period + 1:i + 1])
        m_mean = mean(minus[i - period + 1:i + 1])
        pdi = p_mean / tr_mean * 100 if tr_mean else 0.0
        mdi = m_mean / tr_mean * 100 if tr_mean else 0.0
        denom = pdi + mdi
        dx.append(abs(pdi - mdi) / denom * 100 if denom else 0.0)
    return mean(dx[-period:]) if len(dx) >= period else None


def pivots(bars, depth):
    raw = []
    for i in range(depth, len(bars) - depth):
        high = low = True
        for j in range(i - depth, i + depth + 1):
            if j == i:
                continue
            if bars[j]["high"] > bars[i]["high"]:
                high = False
            if bars[j]["low"] < bars[i]["low"]:
                low = False
        # An outside candle can be both a high and a low; skip the ambiguous ordering.
        if high and low:
            continue
        if high:
            raw.append({"index": i, "price": bars[i]["high"], "type": "H", "time": bars[i]["time"]})
        if low:
            raw.append({"index": i, "price": bars[i]["low"], "type": "L", "time": bars[i]["time"]})
    raw.sort(key=lambda p: p["index"])
    clean = []
    for point in raw:
        last = clean[-1] if clean else None
        if last and last["type"] == point["type"]:
            if ((point["type"] == "H" and point["price"] > last["price"]) or
                    (point["type"] == "L" and point["price"] < last["price"])):
                clean[-1] = point
        elif not last or last["index"] != point["index"]:
            clean.append(point)
    return clean


def inspect(points, direction, bars, depth):
    expected = ["L", "H", "L", "H", "L", "H"] if direction == "bullish" else ["H", "L", "H", "L", "H", "L"]
    if len(points) != 6 or any(p["type"] != expected[i] for i, p in enumerate(points)):
        return None
    p0, p1, p2, p3, p4, p5 = [p["price"] for p in points]
    w1, w2, w3, w4, w5 = abs(p1-p0), abs(p2-p1), abs(p3-p2), abs(p4-p3), abs(p5-p4)
    if min(w1, w2, w3, w4, w5) <= 0:
        return None
    bullish = direction == "bullish"
    w2_ratio, w3_ratio, w4_ratio, w5_ratio = w2/w1, w3/w1, w4/w3, w5/w1
    rules = {
        "wave2WithinStart": p2 > p0 if bullish else p2 < p0,
        "wave3NotShortest": w3 >= min(w1, w5),
        "noWave4Overlap": p4 > p1 if bullish else p4 < p1,
        "wave5ExtendsWave3": p5 > p3 if bullish else p5 < p3,
    }
    if not all(rules.values()) or w5_ratio < 0.236:
        return None
    fib = {
        "wave2Preferred": 0.382 <= w2_ratio <= 0.786,
        "wave3Preferred": 1.618 <= w3_ratio <= 2.618,
        "wave4Preferred": 0.236 <= w4_ratio <= 0.5,
        "wave5Preferred": 0.382 <= w5_ratio <= 1.618,
    }
    fib_passed = sum((fib["wave2Preferred"], fib["wave3Preferred"], fib["wave4Preferred"]))
    grade = "A" if fib_passed == 3 else "B" if fib_passed == 2 else "C"
    age = len(bars) - 1 - points[5]["index"]
    max_age = max(12, depth * 4)
    fresh = age <= max_age
    atr = atr_series(bars)[-1] or mean([b["high"] - b["low"] for b in bars[-14:]])
    closes = [b["close"] for b in bars]
    e50, e200 = ema(closes, 50)[-1], ema(closes, 200)[-1]
    price = closes[-1]
    trend = "mixed"
    if e50 is not None and e200 is not None:
        if price > e50 > e200:
            trend = "bullish"
        elif price < e50 < e200:
            trend = "bearish"
    trend_aligned = trend == direction
    leg_quality = [w1, w2, w3, w4, w5]
    shallow = sum(1 for leg in leg_quality if atr and leg / atr < 0.8)
    score = max(0, min(100, 45 + fib_passed * 7 + (5 if fib["wave3Preferred"] else 0)
                       + (7 if fresh else -18) + (5 if trend_aligned else 0)
                       - (3 if not fib["wave5Preferred"] else 0) - shallow * 4))
    return {
        "direction": direction, "points": points, "fib": {
            "wave2Retracement": w2_ratio, "wave3Extension": w3_ratio,
            "wave4Retracement": w4_ratio, "wave5Extension": w5_ratio
        },
        "fibGrade": grade, "fibPassed": fib_passed, "fibChecks": fib,
        "rules": rules, "score": score, "depth": depth, "age": age,
        "maxAge": max_age, "fresh": fresh,
        "invalidation": p0
    }


def analyze_elliott(bars, style="balanced"):
    allowed = {"conservative": (5, 8), "balanced": (3, 5, 8), "aggressive": DEPTHS}.get(style, (3, 5, 8))
    found = {}
    for depth in DEPTHS:
        swings = pivots(bars, depth)
        if depth not in allowed:
            continue
        for i in range(max(0, len(swings) - 40), len(swings) - 5):
            segment = swings[i:i + 6]
            for direction in ("bullish", "bearish"):
                candidate = inspect(segment, direction, bars, depth)
                if candidate:
                    key = direction + ":" + "-".join(str(p["index"]) for p in segment)
                    old = found.get(key)
                    if old is None or candidate["score"] > old["score"]:
                        found[key] = candidate
    candidates = sorted(found.values(), key=lambda c: (c["score"], c["points"][5]["index"]), reverse=True)
    return candidates[0] if candidates else None


def bollinger(closes, period=20, mult=2):
    if len(closes) < period:
        return None
    window = closes[-period:]
    mid = mean(window)
    variance = mean([(x - mid) ** 2 for x in window])
    sd = math.sqrt(variance)
    return {"mid": mid, "upper": mid + mult * sd, "lower": mid - mult * sd}


def daily_vwap(bars):
    day, pv, volume, value = None, 0.0, 0.0, None
    for bar in bars:
        current_day = datetime.fromtimestamp(bar["time"] / 1000, timezone.utc).date()
        if current_day != day:
            day, pv, volume = current_day, 0.0, 0.0
        typical = (bar["high"] + bar["low"] + bar["close"]) / 3
        vol = max(0.0, bar["volume"])
        pv += typical * vol
        volume += vol
        value = pv / volume if volume else bar["close"]
    return value


def strategy_scan(bars, wave):
    if len(bars) < 220:
        return {"decision": "WAIT", "reason": "At least 220 completed candles are required.", "strategies": [], "agreement": 0}
    closes = [b["close"] for b in bars]
    last, price = len(bars) - 1, closes[-1]
    e20, e50, e200 = ema(closes, 20), ema(closes, 50), ema(closes, 200)
    rsi, atr, adx = rsi_series(closes), atr_series(bars), adx_at(bars)
    a, vwap, bb = atr[last], daily_vwap(bars), bollinger(closes)
    vol_avg = mean([b["volume"] for b in bars[-20:]])
    vol_ratio = bars[last]["volume"] / vol_avg if vol_avg > 0 else None
    prev_high = max(b["high"] for b in bars[-21:-1])
    prev_low = min(b["low"] for b in bars[-21:-1])
    cur, prev = bars[-1], bars[-2]
    trend = "TRENDING" if adx is not None and adx >= 25 else "RANGING" if adx is not None and adx <= 18 else "TRANSITION"
    atr_pct = (a / price * 100) if a and price else 0
    regime = "HIGH VOLATILITY" if atr_pct >= 2.5 else trend
    candidates = []

    def push(name, direction, score, reason):
        candidates.append({"id": name, "direction": direction, "score": score, "reason": reason})

    if e20[last] is not None and e50[last] is not None and e200[last] is not None and adx is not None and adx >= 20 and a:
        if e20[last] > e50[last] > e200[last] and price > e20[last] and cur["low"] <= e20[last] + a * 0.25:
            push("ema-trend", "bullish", 3, "EMA trend pullback")
        if e20[last] < e50[last] < e200[last] and price < e20[last] and cur["high"] >= e20[last] - a * 0.25:
            push("ema-trend", "bearish", 3, "EMA trend pullback")

    if adx is not None and adx >= 16 and vol_ratio is not None and vol_ratio >= 1.15:
        if cur["close"] > prev_high:
            push("donchian", "bullish", 4, "Donchian breakout with relative volume")
        if cur["close"] < prev_low:
            push("donchian", "bearish", 4, "Donchian breakdown with relative volume")

    if adx is not None and adx < 20 and bb and rsi[last] is not None:
        if cur["low"] <= bb["lower"] and cur["close"] > cur["open"] and rsi[last] <= 35:
            push("mean-reversion", "bullish", 3, "Bollinger lower-band rejection and RSI")
        if cur["high"] >= bb["upper"] and cur["close"] < cur["open"] and rsi[last] >= 65:
            push("mean-reversion", "bearish", 3, "Bollinger upper-band rejection and RSI")

    if a and e20[last] is not None and e50[last] is not None:
        if e20[last] > e50[last] and cur["low"] <= vwap + a * 0.12 and cur["close"] > vwap and cur["close"] > cur["open"]:
            push("vwap-pullback", "bullish", 3, "Bullish VWAP reclaim")
        if e20[last] < e50[last] and cur["high"] >= vwap - a * 0.12 and cur["close"] < vwap and cur["close"] < cur["open"]:
            push("vwap-pullback", "bearish", 3, "Bearish VWAP rejection")

    if a and rsi[last] is not None:
        if cur["low"] < prev_low and cur["close"] > prev_low and cur["close"] > cur["open"] and rsi[last] < 48:
            push("liquidity-sweep", "bullish", 3, "Prior-range low sweep and reclaim")
        if cur["high"] > prev_high and cur["close"] < prev_high and cur["close"] < cur["open"] and rsi[last] > 52:
            push("liquidity-sweep", "bearish", 3, "Prior-range high sweep and rejection")

    m12, m26 = ema(closes, 12), ema(closes, 26)
    macd = [m12[i] - m26[i] if m12[i] is not None and m26[i] is not None else None for i in range(len(closes))]
    first = next((i for i, v in enumerate(macd) if v is not None), None)
    hist = [None] * len(closes)
    if first is not None:
        signal_tail = ema(macd[first:], 9)
        for i, value in enumerate(signal_tail):
            if value is not None and macd[first + i] is not None:
                hist[first + i] = macd[first + i] - value
    if hist[last] is not None and hist[last - 1] is not None and rsi[last] is not None:
        if hist[last] > 0 and hist[last - 1] <= 0 and rsi[last] >= 52:
            push("macd-momentum", "bullish", 2, "MACD histogram cross and RSI")
        if hist[last] < 0 and hist[last - 1] >= 0 and rsi[last] <= 48:
            push("macd-momentum", "bearish", 2, "MACD histogram cross and RSI")

    if wave and wave["fresh"] and wave["fibGrade"] in ("A", "B"):
        push("elliott-wave", wave["direction"], 2, "Fresh Elliott impulse candidate · Grade " + wave["fibGrade"])

    ranked = sorted(candidates, key=lambda x: x["score"], reverse=True)
    best = ranked[0] if ranked else None
    aligned = [x for x in candidates if best and x["direction"] == best["direction"]]
    opposing = [x for x in candidates if best and x["direction"] != best["direction"]]
    decision, reason = "WAIT", "No strategy produced a qualifying closed-candle setup."
    if atr_pct >= 2.5:
        reason = "High-volatility filter."
    elif best and len(opposing) >= 2:
        reason = "Conflicting strategy directions."
    elif best and best["score"] >= 4 and not opposing:
        decision, reason = ("BUY" if best["direction"] == "bullish" else "SELL"), "High-strength rule passed without opposing signals."
    elif best and best["score"] >= 3 and len(aligned) >= 2 and not opposing:
        decision, reason = ("BUY" if best["direction"] == "bullish" else "SELL"), "Independent strategies agree without opposing signals."
    elif best:
        reason = "Only " + str(len(aligned)) + " aligned confirmation(s); stronger agreement required."
    return {"decision": decision, "reason": reason, "strategies": candidates,
            "agreement": len(aligned), "opposition": len(opposing), "regime": regime}


def fmt(value):
    return f"{value:,.8f}".rstrip("0").rstrip(".")


def telegram_send(message):
    token = os.environ["TELEGRAM_BOT_TOKEN"]
    chat_id = os.environ["TELEGRAM_CHAT_ID"]
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": message, "disable_web_page_preview": "true"}).encode()
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "WavePilot-AI-Alerts/2.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        details = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Telegram API rejected the request (HTTP {exc.code}): {details}") from None
    if not result.get("ok"):
        raise RuntimeError("Telegram did not accept the message.")
    

def load_state():
    try:
        return json.loads(STATE_FILE.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_state(state):
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state))


def main():
    token, chat_id = os.getenv("TELEGRAM_BOT_TOKEN"), os.getenv("TELEGRAM_CHAT_ID")
    if not token or not chat_id:
        raise RuntimeError("Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID repository secret")

    if os.getenv("WAVEPILOT_TEST_MESSAGE", "").lower() == "true":
        telegram_send("✅ WAVEPILOT TELEGRAM TEST SUCCESS\n\nYour Telegram bot connection is working. Market alerts require both a fresh Elliott structure and independent strategy agreement.")
        print("Telegram test message sent successfully.")
        return

    raw = get_json(f"https://data-api.binance.vision/api/v3/klines?symbol={SYMBOL}&interval={INTERVAL}&limit=500")
    now = int(datetime.now(timezone.utc).timestamp() * 1000)
    bars = [{
        "time": int(k[0]), "closeTime": int(k[6]), "open": float(k[1]),
        "high": float(k[2]), "low": float(k[3]), "close": float(k[4]),
        "volume": float(k[5])
    } for k in raw if int(k[6]) < now]
    if len(bars) < 220:
        raise RuntimeError("At least 220 completed Binance candles are required for the independent selector.")

    candidate = analyze_elliott(bars, "balanced")
    state = load_state()
    previous_key, previous_status = state.get("last_candidate_key"), state.get("last_status")

    if not candidate:
        state.update({"last_candidate_key": None, "last_status": "WAIT"})
        save_state(state)
        print(f"No fresh Grade A/B Elliott candidate for {SYMBOL} {INTERVAL}; no alert sent.")
        return

    points = candidate["points"]
    direction = candidate["direction"]
    entry = bars[-1]["close"]
    origin = candidate["invalidation"]
    atr = atr_series(bars)[-1] or mean([b["high"] - b["low"] for b in bars[-14:]])
    buffer = max(atr * 0.5, entry * 0.001)
    bullish = direction == "bullish"
    key = SYMBOL + "|" + INTERVAL + "|" + direction + "|" + "|".join(str(p["time"]) for p in points)

    # The impulse origin is the invalidation reference; the Wave 5 endpoint is not.
    invalidated = entry <= origin if bullish else entry >= origin
    if invalidated:
        if previous_key == key and previous_status == "ACTIVE":
            telegram_send(
                f"⚠️ WAVEPILOT SETUP INVALIDATED\n{SYMBOL} · {INTERVAL}\n"
                f"Price: {fmt(entry)}\nImpulse-origin invalidation: {fmt(origin)}\n"
                "The Elliott impulse count is no longer valid. Wait for a fresh structure."
            )
        state.update({"last_candidate_key": key, "last_status": "INVALID"})
        save_state(state)
        print("Impulse-origin invalidation checked; no new entry alert.")
        return

    if not candidate["fresh"] or candidate["fibGrade"] not in ("A", "B"):
        state.update({"last_candidate_key": key, "last_status": "WAIT"})
        save_state(state)
        print("Elliott freshness or Fibonacci quality filter returned WAIT.")
        return

    selector = strategy_scan(bars, candidate)
    expected = "BUY" if bullish else "SELL"
    has_elliott = any(x["id"] == "elliott-wave" and x["direction"] == direction for x in selector["strategies"])
    if selector["decision"] != expected or not has_elliott:
        state.update({"last_candidate_key": key, "last_status": "WAIT"})
        save_state(state)
        print("Independent selector returned WAIT/conflict; no Telegram entry alert.")
        return

    if previous_key == key and previous_status == "ACTIVE":
        print("Same Elliott + strategy-confirmed setup already alerted; suppressing duplicate.")
        return

    stop = origin - buffer if bullish else origin + buffer
    risk = abs(entry - stop)
    if not math.isfinite(risk) or risk <= 0:
        state.update({"last_candidate_key": key, "last_status": "WAIT"})
        save_state(state)
        print("Invalid risk distance; no Telegram alert.")
        return
    sign = 1 if bullish else -1
    side = "BUY / LONG" if bullish else "SELL / SHORT"
    message = (
        f"🔔 WAVEPILOT AI · {side} WATCH SETUP\n"
        f"Market: {SYMBOL} · {INTERVAL}\n"
        f"Estimated entry reference: {fmt(entry)}\n"
        f"Stop loss: {fmt(stop)}\n"
        f"Take profit 1: {fmt(entry + sign * risk)}\n"
        f"Take profit 2: {fmt(entry + sign * risk * 2)}\n"
        f"Take profit 3: {fmt(entry + sign * risk * 3)}\n"
        f"Impulse-origin invalidation: {fmt(origin)}\n"
        f"Elliott Fibonacci grade: {candidate['fibGrade']} · structure score: {candidate['score']}/100\n"
        f"Independent strategy agreement: {selector['agreement']} · regime: {selector['regime']}\n\n"
        "Experimental research alert only. Rule scores are not probabilities. Verify the live chart, execution costs and risk manually. No exchange order is placed."
    )
    telegram_send(message)
    state.update({"last_candidate_key": key, "last_status": "ACTIVE"})
    save_state(state)
    print(f"Telegram Elliott + independent-strategy watch alert sent for {SYMBOL} {INTERVAL}.")


if __name__ == "__main__":
    main()
