# WavePilot AI — Trading Intelligence Prototype

A browser-based trading research workspace with live public Binance market data, an experimental Elliott Wave scanner, and a rule-based multi-strategy selector.

## Current features
- Binance Spot and USDⓈ-M Futures instrument discovery and OHLC candle loading.
- Multiple chart timeframes and TradingView chart integration.
- Experimental Elliott Wave swing/pivot analysis, alternative bullish/bearish counts, Fibonacci preference grading, and invalidation references.
- Market-entry and optional pullback/limit-entry educational trade-plan estimates.
- Risk calculator, browser alerts, local paper-signal journal, and manual limit-order preview.
- Intelligent Multi-Strategy Engine v1:
  - EMA 20/50/200 trend pullback
  - Donchian 20-candle breakout with relative-volume confirmation
  - Bollinger Bands + RSI mean reversion (range regime only)
  - Daily UTC VWAP pullback
  - Prior-range liquidity sweep and reclaim/rejection
  - MACD histogram + RSI momentum
  - Existing Elliott Wave candidate as an independent confirmation input
- Market-regime diagnostics: trending, ranging, transition, and high volatility.
- Closed-candle-only strategy scan. The selector returns WAIT when evidence is weak, conflicting, or volatility is excessive.

## Important limitations
- This is an experimental, rule-based research prototype. The selector is not a trained AI model.
- No strategy has a verified win rate or demonstrated profitability from this release.
- Strategy scores are rule weights, not probabilities.
- The multi-strategy live scan is not yet a historical performance test. Each strategy and the combined selector require separate fee-aware backtests, out-of-sample testing, and walk-forward validation.
- Public Binance market data is used for supported crypto markets. Forex OHLC analysis is not connected; a licensed provider and server-side integration are required.
- Fees, slippage, funding, spread, latency, partial fills, and exchange contract rules are not fully modeled in the live strategy selector.
- The app does not connect to a broker, place exchange orders, or move funds.
- Authentication, payments, subscription entitlements, and server-side device enforcement are not connected.

## Run locally
Open `index.html` in a modern browser with an internet connection. No build tools are required for the static front end.

## Suggested production architecture
- Front end: static app hosted on a secure platform.
- Authentication/database: Supabase Auth + PostgreSQL with row-level security.
- Market data: verify provider terms and permitted use; keep secret API keys on a server.
- Analysis service: versioned deterministic strategy engines, reproducible historical data, and audit logs.
- Validation: fee-aware backtests, out-of-sample datasets, walk-forward tests, paper trading, and published sample sizes.
- Payments and account/device controls: secure server-side integrations only.

## Safety
Trading involves substantial risk. Technical indicators and Elliott Wave interpretations can be wrong. This software is educational research and decision support, not a source of guaranteed returns or personalized financial advice. Never use an unvalidated signal without independent review and risk controls.
