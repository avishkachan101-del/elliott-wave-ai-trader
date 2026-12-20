#!/usr/bin/env python3
"""WavePilot Telegram background scanner. Heuristic only; not financial advice."""
import json
import os
import urllib.parse
import urllib.request
from pathlib import Path

SYMBOL = os.getenv("WAVEPILOT_SYMBOL", "BTCUSDT")
INTERVAL = os.getenv("WAVEPILOT_INTERVAL", "1h")
STATE_FILE = Path(".wavepilot-state/state.json")


def get_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "WavePilot-AI-Alerts/1.0"})
    with urllib.request.urlopen(req, timeout=20) as response:
        return json.loads(response.read().decode("utf-8"))


def pivots(bars, depth=3):
    out = []
    for i in range(depth, len(bars) - depth):
        high = low = True
        for j in range(i - depth, i + depth + 1):
            if j == i:
                continue
            if bars[j]["high"] >= bars[i]["high"]:
                high = False
            if bars[j]["low"] <= bars[i]["low"]:
                low = False
        if high:
            out.append({"index": i, "price": bars[i]["high"], "type": "H", "time": bars[i]["time"]})
        if low:
            out.append({"index": i, "price": bars[i]["low"], "type": "L", "time": bars[i]["time"]})
    out.sort(key=lambda p: p["index"])
    clean = []
    for p in out:
        last = clean[-1] if clean else None
        if last and last["type"] == p["type"]:
            if (p["type"] == "H" and p["price"] > last["price"]) or (p["type"] == "L" and p["price"] < last["price"]):
                clean[-1] = p
        else:
            clean.append(p)
    return clean


def inspect(points, direction):
    if len(points) != 6:
        return None
    types = ["L", "H", "L", "H", "L", "H"] if direction == "bullish" else ["H", "L", "H", "L", "H", "L"]
    if any(p["type"] != types[i] for i, p in enumerate(points)):
        return None
    p0, p1, p2, p3, p4, p5 = [p["price"] for p in points]
    w1, w2, w3, w4, w5 = abs(p1-p0), abs(p2-p1), abs(p3-p2), abs(p4-p3), abs(p5-p4)
    if not all([w1, w2, w3, w4, w5]):
        return None
    retrace2, retrace4 = w2/w1, w4/w3
    rules = {
        "wave2WithinStart": retrace2 < 1,
        "wave3NotShortest": w3 >= min(w1, w5),
        "noWave4Overlap": p4 > p1 if direction == "bullish" else p4 < p0,
        "wave5ExtendsWave3": p5 > p3 if direction == "bullish" else p5 < p3,
    }
    if not all(rules.values()):
        return None
    return {"direction": direction, "points": points, "score": 100,
            "fib": {"wave2Retracement": retrace2, "wave3Extension": w3/w1, "wave4Retracement": retrace4}}


def analyze(bars):
    swings = pivots(bars, 3)
    candidates = []
    for i in range(max(0, len(swings)-30), len(swings)-5):
        segment = swings[i:i+6]
        for direction in ("bullish", "bearish"):
            c = inspect(segment, direction)
            if c:
                candidates.append(c)
    candidates.sort(key=lambda c: c["points"][5]["index"], reverse=True)
    return candidates[0] if candidates else None


def fmt(n):
    return f"{n:,.2f}"


def telegram_send(text):
    token = os.environ["TELEGRAM_BOT_TOKEN"]
    chat_id = os.environ["TELEGRAM_CHAT_ID"]
    url = f"https://api.telegram.org/bot{token}/sendMessage"
    data = urllib.parse.urlencode({"chat_id": chat_id, "text": text, "disable_web_page_preview": "true"}).encode()
    req = urllib.request.Request(url, data=data, headers={"User-Agent": "WavePilot-AI-Alerts/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        details = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Telegram API rejected the request (HTTP {exc.code}): {details}") from None
    if not result.get("ok"):
        raise RuntimeError(f"Telegram did not accept the message: {result}")


def load_state():
    try:
        return json.loads(STATE_FILE.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_state(state):
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state))


def main():
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    chat_id = os.getenv("TELEGRAM_CHAT_ID")
    if not token or not chat_id:
        raise RuntimeError("Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID repository secret")

    if os.getenv("WAVEPILOT_TEST_MESSAGE", "").lower() == "true":
        telegram_send("✅ WAVEPILOT TELEGRAM TEST SUCCESS\n\nYour Telegram bot connection is working. Market alerts will arrive when a new valid setup is detected.")
        print("Telegram test message sent successfully.")
        return

    # Binance's last kline may still be forming; analyze completed candles only.
    raw = get_json(f"https://data-api.binance.vision/api/v3/klines?symbol={SYMBOL}&interval={INTERVAL}&limit=200")
    bars = [{"time": int(k[0]), "open": float(k[1]), "high": float(k[2]),
             "low": float(k[3]), "close": float(k[4])} for k in raw[:-1]]
    if len(bars) < 80:
        raise RuntimeError("Not enough completed candles returned by Binance")

    candidate = analyze(bars)
    state = load_state()
    if not candidate:
        state["last_candidate_key"] = None
        state["last_status"] = "WAIT"
        save_state(state)
        print(f"No valid heuristic wave candidate for {SYMBOL} {INTERVAL}; no Telegram message sent.")
        return

    points = candidate["points"]
    direction = candidate["direction"]
    entry = bars[-1]["close"]
    recent = bars[-15:]
    tr = 0.0
    for i in range(1, len(recent)):
        b, prev = recent[i], recent[i-1]["close"]
        tr += max(b["high"]-b["low"], abs(b["high"]-prev), abs(b["low"]-prev))
    atr = tr / max(1, len(recent)-1)
    invalidation = points[5]["price"]
    buffer = max(atr*0.5, entry*0.001)
    bullish = direction == "bullish"
    key = SYMBOL + "|" + INTERVAL + "|" + direction + "|" + "|".join(str(p["time"]) for p in points)
    previous_key = state.get("last_candidate_key")
    previous_status = state.get("last_status")

    if (bullish and entry <= invalidation) or ((not bullish) and entry >= invalidation):
        if previous_key == key and previous_status == "ACTIVE":
            telegram_send(
                f"⚠️ WAVEPILOT SETUP INVALIDATED\n{SYMBOL} · {INTERVAL}\n"
                f"Price: {fmt(entry)}\nWave 5 invalidation: {fmt(invalidation)}\n"
                "The heuristic wave structure is no longer valid for this entry. Wait for a fresh setup."
            )
        state.update({"last_candidate_key": key, "last_status": "INVALID"})
        save_state(state)
        print("Candidate invalidated; notification sent only if this was a previously alerted active setup.")
        return

    if previous_key == key and previous_status == "ACTIVE":
        print("Same candidate already alerted; suppressing duplicate Telegram message.")
        return

    stop = invalidation-buffer if bullish else invalidation+buffer
    risk = abs(entry-stop)
    sign = 1 if bullish else -1
    side = "BUY / LONG" if bullish else "SELL / SHORT"
    message = (
        f"🔔 WAVEPILOT AI · {side} SETUP\n"
        f"Market: {SYMBOL} · {INTERVAL}\n"
        f"Estimated entry: {fmt(entry)}\n"
        f"Stop loss: {fmt(stop)}\n"
        f"Take profit 1: {fmt(entry+sign*risk):}\n"
        f"Take profit 2: {fmt(entry+sign*risk*2):}\n"
        f"Take profit 3: {fmt(entry+sign*risk*3):}\n"
        f"Wave 5 invalidation: {fmt(invalidation)}\n\n"
        "Heuristic Elliott Wave candidate, not a probability or guaranteed signal. "
        "Entry uses the latest completed candle close. Verify manually; manage risk."
    )
    telegram_send(message)
    state.update({"last_candidate_key": key, "last_status": "ACTIVE"})
    save_state(state)
    print(f"Telegram setup alert sent for {SYMBOL} {INTERVAL}.")


if __name__ == "__main__":
    main()
