# WavePilot AI — Elliott Wave Trading Intelligence

A responsive front-end prototype for an Elliott Wave analysis and risk-management SaaS.

## Included
- Responsive trading dashboard and simulated candlestick-style chart
- Instrument/timeframe selectors (BTCUSDT, ETHUSDT, EURUSD, NASDAQ, GOLD)
- Clearly labelled illustrative wave scenario generation
- Demo signal history for the current browser session
- Position sizing / risk amount calculator
- Monthly, yearly and lifetime plan presentation
- Settings and integration-readiness notes

## Important limitations
This is **not a live trading product**. Prices and scenario outputs are simulated in the browser. The confidence number is illustrative and is not statistically validated. There is no live market-data connection, real AI model, user authentication, payment processing, device enforcement, broker connection, or automatic order execution. Do not use demo output to place trades.

## Run locally
Open `index.html` in a modern browser. No build tools are required.

## Suggested production architecture
- Front end: this interface, deployed on a static host or app platform.
- Authentication/database: Supabase Auth + PostgreSQL with row-level security.
- Market data: licensed provider API; keep secret keys on a server, never in browser code.
- Analysis service: server-side Python service with deterministic Elliott Wave rule checks, alternate counts, Fibonacci measurements, and a separately evaluated ML/LLM explanation layer.
- Signal engine: store inputs, analysis version, timestamps, invalidation and expiry; never present unvalidated confidence as probability.
- Payments: integrate a supported payment processor after merchant eligibility, currency, tax and refund terms are confirmed.
- Device limit: enforce server-side using authenticated device sessions; browser-only limits are not secure.
- Admin: role-protected server-side management and audit logs.

## Production readiness checklist
1. Select and verify a market-data provider and its permitted use.
2. Build and backtest wave-count logic on historical datasets; include out-of-sample tests.
3. Add paper-trading mode and a transparent performance record.
4. Add Supabase authentication, database schema and RLS policies.
5. Add subscription entitlements and server-side two-device policy.
6. Connect a payment processor and test webhooks, renewals, cancellations and refunds.
7. Conduct security review, rate limiting, logging and recovery testing.
8. Add risk disclosures and obtain relevant legal/compliance advice before offering paid signals.

## Safety
Trading involves substantial risk. Elliott Wave interpretation is subjective and can be wrong. This software should provide educational analysis and decision-support, not guaranteed returns or personalized financial advice.
