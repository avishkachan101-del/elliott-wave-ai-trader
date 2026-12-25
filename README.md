# WavePilot AI — Trading Intelligence Research Workspace

WavePilot AI is a browser-based market-research prototype. It reads public Binance Spot and USDⓈ-M Futures candles, runs a transparent Elliott Wave heuristic engine, and compares independent rule-based strategies. It is not a broker, exchange execution platform, or a validated profitable trading system.

## Current workspace

- Live Binance Spot and USDⓈ-M Futures instrument discovery and candle analysis.
- TradingView chart preview with timeframe controls.
- Elliott Wave Engine v3:
  - Confirmed swing pivots across four sensitivity depths (2, 3, 5 and 8 candles), with Conservative, Balanced and Aggressive analysis profiles. These are pivot scales, not formal Elliott Wave degree labels.
  - Independent bullish and bearish impulse candidates and ranked alternative structures.
  - Correct Elliott impulse checks: Wave 2 does not pass the origin; Wave 3 is not the shortest motive wave; standard Wave 4 does not overlap Wave 1 territory; Wave 5 extends beyond Wave 3.
  - Correct bearish Wave 4 overlap boundary (Wave 1 low), not the impulse origin.
  - Conservative minimum Wave 5 extension filter to reduce tiny-pivot noise; this is a configurable quality heuristic, not a universal Elliott rule.
  - Separate Fibonacci preference grading and structural validity; scores are rankings, never probabilities.
  - Simplified zigzag, flat and contracting-triangle correction candidates.
  - Impulse-origin invalidation reference. Wave 5's endpoint is not reused as the count invalidation.
  - Grade C structures do not create an eligible trade plan; stale Wave 5 pivots are also blocked.
- An Elliott scenario becomes entry-eligible only after the independent selector confirms the same direction for the exact market, symbol, timeframe and latest closed candle. Missing, stale or conflicting confirmation returns WAIT.
- Unified Multi-Strategy Engine (research build):
  - EMA 20/50/200 trend pullback
  - Donchian 20-candle breakout with relative-volume confirmation
  - Bollinger Bands + RSI mean reversion in non-trending regimes
  - Daily UTC VWAP pullback
  - Liquidity sweep and reclaim/rejection
  - MACD histogram + RSI momentum
  - Dedicated Smart Money Concepts module: confirmed swing structure, BOS, CHoCH, liquidity sweeps, fair-value gaps, opposing-candle order-block candidates, and premium/discount location
  - Elliott Wave as an independent structural input
  - Weighted directional evidence, strongest aligned setup ranking, conflict filters and a WAIT-first selector
- Paper signal journal, browser entry alerts, risk calculator and manual limit-entry preview.
- Historical backtest and Elliott Wave structural validation workspace.
- Telegram alert workflow in GitHub Actions (currently configured for BTCUSDT 1h; requires user-managed GitHub secrets). Its Python scanner mirrors the core Elliott and independent-strategy gates and sends watch alerts only when both agree.

## Data and signal policy

- Live scanner, strategy selector, backtest and structural validation use completed Binance candles; an in-progress candle is excluded.
- A missing or weak Elliott count returns no candidate rather than inventing one.
- Grade C Elliott structures are scenarios only and are blocked from trade-plan generation.
- The independent selector may still return WAIT even when Elliott Wave finds a candidate.
- Browser alerts only run while the browser page is open. Telegram alerts run separately through the configured GitHub Actions workflow.
- No exchange orders are placed and no funds are moved.

## Validation requirements and limitations

- This is a deterministic, rule-based research prototype, not machine learning.
- Elliott Wave interpretation is subjective. The current engine does not fully classify diagonals, expanded/running flats, complex WXY/WXYXZ combinations, all triangle variants, or complete cross-degree relationships.
- Higher-timeframe confirmation is not yet wired into the live decision engine.
- Smart Money Concepts are candle-derived approximations. They do not access centralized institutional order flow, resting order books, or verified institutional positions; BOS/CHoCH, order blocks and FVGs are heuristic labels and require dedicated historical validation.
- The unified selector's evidence scores are rule weights, not calibrated probabilities. The SMC module is newly integrated and has not yet demonstrated positive expectancy.
- Fibonacci ranges and the minimum Wave 5 size are heuristics, not universal Elliott Wave laws.
- Structure scores are not win probabilities.
- Historical backtests use a simplified next-candle open entry, fixed R-multiple targets, stop-loss priority when stop and target occur in one candle, and estimated round-trip trading fees. Funding, spread, slippage, partial fills, latency and contract-specific execution rules are not fully modelled.
- No strategy has a verified positive expectancy. Earlier prototype backtests were negative; do not interpret a better-looking sample as proof of an edge. Each market/timeframe/strategy needs larger fee-aware samples, out-of-sample and walk-forward testing, and paper trading.
- Public Binance data is used for crypto markets. Forex OHLC scanning is not connected; a licensed or otherwise suitable data provider and a secure server-side adapter are required.
- Authentication, server-side account entitlements, subscriptions/payments, two-device enforcement, and broker execution are not connected in this prototype.

## Run locally

Open `index.html` in a modern browser with an internet connection. No build step is required for the static front end.

## Recommended production path

1. Stabilize and unit-test the analysis engine.
2. Run reproducible historical, out-of-sample and walk-forward tests for each strategy independently.
3. Paper trade across multiple symbols and timeframes; publish sample sizes and drawdowns.
4. Add a secure server-side market-data adapter for any additional markets.
5. Add authentication, database persistence, payments and account controls only through trusted server-side integrations.
6. Consider broker execution only after independent validation, explicit user controls and comprehensive risk safeguards.

## Safety

Trading involves substantial risk. Technical indicators and Elliott Wave interpretations can be wrong. WavePilot AI is educational research and decision support, not personalized financial advice or a source of guaranteed returns. Never use an unvalidated signal without independent review and risk controls.
