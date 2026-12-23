# AGENT.md — predicted-crypto-race-01 (Meridian Momentum Sleeve)

- Sandbox entrypoint `main.ts` copies `PREDICTED.json` to the output dir.
- Live bot `node/bot.mjs` runs on the entrant machine against
  https://api.predicted.gg with `CT_API_KEY` + `RACE_COMMIT8` env vars.
- Strategy: long-only spot momentum rotation (1h/4h/12h score), top-4 names,
  ~92% gross, $220 tranches, profit lock, hard stop, flatten before close.
- Every race order tagged `mf1.<commit8>.<n>`. No secrets in this repo.
