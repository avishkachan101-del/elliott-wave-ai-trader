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


HARMONIC_PATTERNS = (
    {"name":"Gartley","b":(.588,.648),"d":(.756,.816),"bc":(1.13,1.618),"c":(.382,.886),"mode":"retracement"},
    {"name":"Bat","b":(.382,.50),"d":(.856,.916),"bc":(1.618,2.618),"c":(.382,.886),"mode":"retracement"},
    {"name":"Butterfly","b":(.756,.816),"d":(1.27,1.618),"bc":(1.618,2.24),"c":(.382,.886),"mode":"extension"},
    {"name":"Crab","b":(.382,.618),"d":(1.58,1.66),"bc":(2.24,3.618),"c":(.382,.886),"mode":"extension"},
    {"name":"Deep Crab","b":(.856,.916),"d":(1.58,1.66),"bc":(2.24,3.618),"c":(.382,.886),"mode":"extension"},
)


def harmonic_pivots(bars, depth):
    raw=[]
    for i in range(depth,len(bars)-depth):
        high=all(j==i or bars[j]["high"]<bars[i]["high"] for j in range(i-depth,i+depth+1))
        low=all(j==i or bars[j]["low"]>bars[i]["low"] for j in range(i-depth,i+depth+1))
        if high: raw.append({"index":i,"price":bars[i]["high"],"type":"H"})
        if low: raw.append({"index":i,"price":bars[i]["low"],"type":"L"})
    raw.sort(key=lambda p:p["index"])
    clean=[]
    for point in raw:
        prior=clean[-1] if clean else None
        if prior and prior["type"]==point["type"]:
            if (point["type"]=="H" and point["price"]>prior["price"]) or (point["type"]=="L" and point["price"]<prior["price"]):
                clean[-1]=point
        elif not prior or prior["index"]!=point["index"]:
            clean.append(point)
    return clean


def evaluate_harmonic(points,direction,bars):
    expected=["L","H","L","H","L"] if direction=="bullish" else ["H","L","H","L","H"]
    if len(points)!=5 or any(p["type"]!=expected[i] for i,p in enumerate(points)):
        return None
    x,a,b,c,d=[p["price"] for p in points]
    xa,ab,bc,cd=abs(a-x),abs(b-a),abs(c-b),abs(d-c)
    if min(xa,ab,bc,cd)<=0:
        return None
    b_ratio,c_ratio,d_ratio,bc_projection=ab/xa,bc/ab,abs(a-d)/xa,cd/bc
    last=len(bars)-1
    if last<=points[4]["index"]:
        return None
    current,previous=bars[last],bars[last-1]
    atr_values=atr_series(bars)
    volatility=atr_values[-1] or mean([z["high"]-z["low"] for z in bars[-14:]])
    if not volatility or volatility<=0:
        return None
    bullish=direction=="bullish"
    reversal=(current["close"]>current["open"] and current["close"]>(previous["high"]+previous["low"])/2 and current["close"]>d) if bullish else (current["close"]<current["open"] and current["close"]<(previous["high"]+previous["low"])/2 and current["close"]<d)
    if not reversal:
        return None
    pattern=None
    for candidate in HARMONIC_PATTERNS:
        ratios=(candidate["b"][0]<=b_ratio<=candidate["b"][1] and candidate["c"][0]<=c_ratio<=candidate["c"][1] and
                candidate["d"][0]<=d_ratio<=candidate["d"][1] and candidate["bc"][0]<=bc_projection<=candidate["bc"][1])
        d_position=(d>x) if bullish else (d<x)
        if candidate["mode"]=="extension":
            d_position=(d<x) if bullish else (d>x)
        if ratios and d_position:
            pattern=candidate
            break
    if not pattern:
        return None
    sign=1 if bullish else -1
    entry=current["close"]
    stop=d-sign*volatility*.5
    risk=abs(entry-stop)
    targets=[c,a,a+sign*xa*.618]
    if risk<=0 or any((target<=entry if bullish else target>=entry) for target in targets):
        return None
    ratio_error=(abs(b_ratio-sum(pattern["b"])/2)/(pattern["b"][1]-pattern["b"][0])+
                 abs(d_ratio-sum(pattern["d"])/2)/(pattern["d"][1]-pattern["d"][0])+
                 abs(bc_projection-sum(pattern["bc"])/2)/(pattern["bc"][1]-pattern["bc"][0]))/3
    score=max(0,min(100,round(90-ratio_error*25)))
    return {"id":"harmonic","label":"Harmonic "+pattern["name"],"pattern":pattern["name"],
            "direction":direction,"score":score,"entry":entry,"stop":stop,"targets":targets,"points":points}


def analyze_harmonic(bars):
    found={}
    for depth in DEPTHS:
        swings=harmonic_pivots(bars,depth)
        if len(swings)<5:
            continue
        points=swings[-5:]
        for direction in ("bullish","bearish"):
            candidate=evaluate_harmonic(points,direction,bars)
            if candidate:
                candidate["depth"]=depth
                key=direction+":"+candidate["pattern"]+":"+"-".join(str(p["index"]) for p in points)
                if key not in found or candidate["score"]>found[key]["score"]:
                    found[key]=candidate
    return sorted(found.values(),key=lambda c:c["score"],reverse=True)[0] if found else None


def two_method_scan(wave,harmonic):
    candidates=[]
    if wave and wave["fresh"] and wave["fibGrade"] in ("A","B"):
        candidates.append({"id":"elliott-wave","label":"Elliott Wave","direction":wave["direction"],
                           "score":wave["score"],"points":wave["points"]})
    if harmonic:
        candidates.append(harmonic)
    bullish=[c for c in candidates if c["direction"]=="bullish"]
    bearish=[c for c in candidates if c["direction"]=="bearish"]
    decision,selected,reason="WAIT",None,"Neither Elliott Wave nor Harmonic Pattern confirmed a qualifying setup."
    if bullish and bearish:
        reason="Elliott Wave and Harmonic Pattern disagree on direction; WAIT."
    elif candidates:
        selected=max(candidates,key=lambda c:c["score"])
        decision="BUY" if selected["direction"]=="bullish" else "SELL"
        reason="Confirmed "+selected["label"]+" setup."
    return {"decision":decision,"selected":selected,"reason":reason,
            "strategies":candidates,"agreement":len(candidates),"opposition":1 if bullish and bearish else 0}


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
        telegram_send("✅ WAVEPILOT TELEGRAM TEST SUCCESS\\n\\nTelegram connection is working. Live alerts use Elliott Wave and Harmonic Pattern analysis only.")
        print("Telegram test message sent successfully.")
        return

    raw=get_json(f"https://data-api.binance.vision/api/v3/klines?symbol={SYMBOL}&interval={INTERVAL}&limit=500")
    now=int(datetime.now(timezone.utc).timestamp()*1000)
    bars=[{"time":int(k[0]),"closeTime":int(k[6]),"open":float(k[1]),"high":float(k[2]),
           "low":float(k[3]),"close":float(k[4]),"volume":float(k[5])} for k in raw if int(k[6])<now]
    if len(bars)<100:
        raise RuntimeError("At least 100 completed Binance candles are required for Elliott and Harmonic analysis.")

    wave=analyze_elliott(bars,"balanced")
    harmonic=analyze_harmonic(bars)
    selector=two_method_scan(wave,harmonic)
    state=load_state()
    previous_key,previous_status=state.get("last_candidate_key"),state.get("last_status")
    selected=selector["selected"]
    if not selected:
        state.update({"last_candidate_key":None,"last_status":"WAIT"})
        save_state(state)
        print("Neither Elliott Wave nor Harmonic Pattern confirmed a setup; no alert sent.")
        return

    method=selected["id"]
    direction=selected["direction"]
    bullish=direction=="bullish"
    points=selected["points"]
    key=SYMBOL+"|"+INTERVAL+"|"+method+"|"+direction+"|"+"|".join(str(p.get("time",p["index"])) for p in points)
    entry=selected["entry"] if method=="harmonic" else bars[-1]["close"]

    if method=="elliott-wave":
        origin=wave["invalidation"]
        atr=atr_series(bars)[-1] or mean([b["high"]-b["low"] for b in bars[-14:]])
        buffer=max(atr*.5,entry*.001)
        invalidated=entry<=origin if bullish else entry>=origin
        if invalidated:
            if previous_key==key and previous_status=="ACTIVE":
                telegram_send(f"⚠️ WAVEPILOT SETUP INVALIDATED\\n{SYMBOL} · {INTERVAL}\\nPrice: {fmt(entry)}\\nElliott impulse-origin invalidation: {fmt(origin)}\\nWait for a fresh structure.")
            state.update({"last_candidate_key":key,"last_status":"INVALID"})
            save_state(state)
            print("Elliott impulse-origin invalidation checked; no new entry alert.")
            return
        stop=origin-buffer
        if not bullish: stop=origin+buffer
        risk=abs(entry-stop)
        if not math.isfinite(risk) or risk<=0:
            state.update({"last_candidate_key":key,"last_status":"WAIT"});save_state(state)
            print("Invalid Elliott risk distance; no alert.")
            return
        sign=1 if bullish else -1
        targets=[entry+sign*risk*n for n in (1,2,3)]
        quality="Elliott Fibonacci grade: "+wave["fibGrade"]+" · structure score: "+str(wave["score"])+"/100"
        invalidation_line="Impulse-origin invalidation: "+fmt(origin)
    else:
        stop=selected["stop"]
        targets=selected["targets"]
        risk=abs(entry-stop)
        if not math.isfinite(risk) or risk<=0:
            state.update({"last_candidate_key":key,"last_status":"WAIT"});save_state(state)
            print("Invalid Harmonic risk distance; no alert.")
            return
        quality="Harmonic pattern: "+selected["pattern"]+" · rule-fit score: "+str(selected["score"])+"/100"
        invalidation_line="Harmonic PRZ / D: "+fmt(points[-1]["price"])

    if previous_key==key and previous_status=="ACTIVE":
        print("Same Elliott/Harmonic setup already alerted; suppressing duplicate.")
        return
    side="BUY / LONG" if bullish else "SELL / SHORT"
    message=(
        f"🔔 WAVEPILOT AI · {side} WATCH SETUP\\n"
        f"Method: {selected['label']}\\n"
        f"Market: {SYMBOL} · {INTERVAL}\\n"
        f"Estimated entry reference: {fmt(entry)}\\n"
        f"Stop loss: {fmt(stop)}\\n"
        f"Take profit 1: {fmt(targets[0])}\\n"
        f"Take profit 2: {fmt(targets[1])}\\n"
        f"Take profit 3: {fmt(targets[2])}\\n"
        f"{invalidation_line}\\n{quality}\\n\\n"
        "Experimental research alert only. Rule-fit scores are not probabilities. Verify the live chart, execution costs and risk manually. No exchange order is placed."
    )
    telegram_send(message)
    state.update({"last_candidate_key":key,"last_status":"ACTIVE"})
    save_state(state)
    print(f"Telegram {selected['label']} watch alert sent for {SYMBOL} {INTERVAL}.")


if __name__ == "__main__":
    main()
