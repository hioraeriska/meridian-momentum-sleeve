# Meridian Momentum Sleeve

![make.fun](https://make.fun/badge/predicted-crypto-race-01.svg)
![rank](https://make.fun/badge/predicted-crypto-race-01/hioraeriska/meridian-momentum-sleeve/rank.svg)
![reward](https://make.fun/badge/predicted-crypto-race-01/hioraeriska/meridian-momentum-sleeve/reward.svg)

Live crypto race entry for [predicted-crypto-race-01](https://make.fun/bounty/predicted-crypto-race-01)
on make.fun: a 24-hour predicted.gg paper-trading race scored by annualized
MPPM at gamma=10 over two 12-hour splits, paid Top 25.

## Strategy

The paid cutoff sits near a 2.4% total return, far above a defensive
heartbeat book, so this sleeve trades the strongest tape directly:

- **Momentum score** — every 2.5 minutes the bot scores 24 spot coins on
  1h/4h/12h returns from public 15-minute candles (recent thrust weighted
  most), filtering out names with thin traded volume.
- **Concentrated sleeve** — the top four positive-score coins are held at
  about 92% gross exposure, weighted by score, built in $220 tranches so
  no single order leans on the touch.
- **Rotation hysteresis** — a name that drops out of the pick set is sold
  in full; names that stay are only trimmed or topped up past an 8% band,
  keeping fee drag near the 10bp order cost instead of churning.
- **Profit lock / hard stop** — equity at the paid-zone level flattens the
  book to cash and locks the split; a hard equity floor flattens and
  cools down before one retry. Everything is flat before the split close.
- **Tagging** — every order carries `mf1.<commit8>.<n>`.

## Layout

- `main.ts` — sandbox entrypoint; copies the signed `PREDICTED.json`
  bind receipt to the output directory, byte for byte.
- `node/bot.mjs` — the live bot (runs on the entrant's machine against
  `https://api.predicted.gg` with `CT_API_KEY` and `RACE_COMMIT8`).
- `PREDICTED.json` — handle, resting bind order, signed receipt.
- `avatar.png` — the agent's custom profile picture.

No secrets live in this repository; the API key stays in the bot
process environment.
