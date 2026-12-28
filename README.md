# WavePilot AI — Trading Intelligence Research Workspace

WavePilot AI is a browser-based market-research prototype. It reads public Binance Spot and USDⓈ-M Futures candles and evaluates only two independent pattern methods: Elliott Wave and Harmonic XABCD. It is not a broker, exchange execution platform, or a validated profitable trading system.

## Current workspace

- Live Binance Spot and USDⓈ-M Futures instrument discovery and candle analysis.
- TradingView chart preview with timeframe controls.
- Elliott structure chart with candlesticks, volume, wave labels and optional Fibonacci overlays only; no RSI, MACD or moving-average indicator overlays or scoring bonuses.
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
- Two-method pattern selector: Elliott Wave + Fibonacci and Harmonic XABCD only. Either method may qualify independently; opposite-direction confirmations return WAIT.
- Market Scanner and automatic pair scanner both use the same two-method selector; only confirmed BUY/SELL decisions are ranked, while conflicts remain WAIT.
- Local paper signal journal with automatic duplicate prevention, explicit MARKET/LIMIT labels, exportable JSON backup / restore, and imported examples excluded from performance statistics.
- Historical outcome review paginates closed Binance candles in batches (up to 100,000 candles per review) and prioritises SL when SL and a target share one candle.
- Signal Tracker separates periodic live-price snapshots from historical first-hit outcomes; snapshots do not prove fills or determine which level was first reached.
- Limit-entry candle touches are treated as fill estimates only; unconfirmed limit outcomes are excluded from win-rate statistics until the user confirms the actual fill and average price.
- Browser entry alerts, position-size calculator, manual limit-entry preview, two-method walk-forward backtest and Elliott structural validation workspace.
- Telegram alert workflow in GitHub Actions (currently configured for BTCUSDT 1h; requires user-managed GitHub secrets). Its Python scanner evaluates the same two method families: Elliott Wave and Harmonic XABCD; conflicting directions return WAIT.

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
- The live signal scan requests higher-timeframe Binance candles when available and checks them with the same Elliott Wave + Fibonacci structural rules. It does not use EMA or other indicator-based trend filters; the automatic pair scanner and historical backtest do not currently use higher-timeframe confirmation.
- The unified selector's evidence scores are rule-fit rankings, not calibrated probabilities or win probabilities.
- Fibonacci ranges and the minimum Wave 5 size are heuristics, not universal Elliott Wave laws.
- Structure scores are not win probabilities.
- The two-method historical backtest and Elliott structural audit support 500–5,000 completed Binance candles, fetched in rate-conscious pages of up to 1,000 candles. The backtest uses a chronological 70/30 in-sample / out-of-sample split, next-candle open entry, and the selected method's actual stop and target levels (including Harmonic XABCD pattern targets). Entries that gap beyond the planned stop or first target are skipped; TP3-only exits use stop-loss priority when stop and target occur in one candle, with estimated round-trip trading fees. Funding, spread, slippage, partial fills, latency, higher-timeframe context and contract-specific execution rules are not fully modelled.
- No strategy has a verified positive expectancy. Earlier prototype backtests were negative; do not interpret a better-looking sample as proof of an edge. Each market/timeframe/strategy needs larger fee-aware samples, out-of-sample and walk-forward testing, and paper trading.
- Public Binance data is used for crypto markets. Forex OHLC scanning is not connected; a licensed or otherwise suitable data provider and a secure server-side adapter are required.
- The current Cloudflare Worker serves static application assets; it is not yet a secure application backend.
- Authentication, server-side account entitlements, subscriptions/payments, two-device enforcement, cross-device journal persistence, and broker execution are not connected. The SQL file is a starter schema only and has not been applied or wired to the browser app.
- The Plans & Billing page is an informational placeholder; no payment provider or prices are configured.
- Forex charts are a TradingView display only. Forex OHLC scanning and alerts are disabled until a licensed data provider and secure server-side adapter are configured.
- Browser journal data is stored in this browser's localStorage. Clearing browser storage or using another device will not sync those records.

## Run locally

Open `index.html` in a modern browser with an internet connection. No build step is required for the static front end.

## Recommended production path

1. Continue regression-testing both analysis engines and the paper journal / outcome reviewer.
2. Expand fee-aware, out-of-sample and walk-forward testing across symbols, markets and timeframes; publish sample sizes and drawdowns.
3. Paper trade long enough to assess reliability without treating early wins as proof of an edge.
4. Provision and configure a secure server-side backend, database and authentication provider before enabling accounts or cross-device sync.
5. Connect a licensed Forex OHLC provider and payment provider through server-side secrets and verified webhooks before advertising those services.
6. Consider broker execution only after independent validation, explicit user controls and comprehensive risk safeguards.

## Safety

Trading involves substantial risk. Technical indicators and Elliott Wave interpretations can be wrong. WavePilot AI is educational research and decision support, not personalized financial advice or a source of guaranteed returns. Never use an unvalidated signal without independent review and risk controls.
