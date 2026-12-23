// Meridian Momentum Sleeve — live spot momentum rotation for predicted.gg.
// Long-only spot. Scores a coin universe on 1h/4h/12h momentum from public
// 15m candles, holds the strongest few names at high gross exposure in small
// tranches, rotates only on a clear score break, locks profit at the paid
// cutoff zone, stops out on a hard equity floor, and flattens before the
// split close. Every order is tagged mf1.<commit8>.<n>.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const API = process.env.PREDICTED_API_URL || "https://api.predicted.gg";
const KEY = process.env.CT_API_KEY;
const COMMIT8 = process.env.RACE_COMMIT8;
const STATE_PATH = process.env.BOT_STATE || "/tmp/momentum-sleeve-state.json";
const TICK_MS = Number(process.env.TICK_MS || 150000);
const FLATTEN_AT = Date.parse(process.env.FLATTEN_AT || "2026-12-23T11:35:00Z");
const PROFIT_LOCK = Number(process.env.PROFIT_LOCK || 102700);
const HARD_STOP = Number(process.env.HARD_STOP || 98100);
const GROSS = Number(process.env.GROSS || 0.92);
const TRANCHE = Number(process.env.TRANCHE || 110);
if (!KEY || !COMMIT8) { console.error("CT_API_KEY and RACE_COMMIT8 required"); process.exit(1); }

const UNIVERSE = ["AAVE","ADA","ALGO","AVAX","BTC","DOGE","ENA","ETH","HYPE","INJ",
  "LINK","LTC","NEAR","PEPE","QNT","SOL","STRK","SUI","TAO","UNI","VVV","XLM","XRP","ZEC"];

let state = { n: 1000, phase: "live", held: {}, lastRotate: 0, retries: 0, cooldownUntil: 0 };
if (existsSync(STATE_PATH)) {
  try { state = { ...state, ...JSON.parse(readFileSync(STATE_PATH, "utf8")) }; } catch {}
}
const save = () => writeFileSync(STATE_PATH, JSON.stringify(state, null, 1));
const log = (...a) => console.log(new Date().toISOString(), ...a);

async function api(path, opts = {}) {
  const r = await fetch(API + path, {
    ...opts,
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0", ...(opts.headers || {}) },
  });
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch {}
  return { status: r.status, body, text };
}

async function candles(coin) {
  const r = await fetch(
    `https://api.exchange.coinbase.com/products/${coin}-USD/candles?granularity=900`,
    { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!r.ok) return null;
  const rows = (await r.json()).sort((a, b) => a[0] - b[0]);
  if (rows.length < 60) return null;
  const closes = rows.map((x) => x[4]);
  const ret = (n) => closes[closes.length - 1] / closes[closes.length - 1 - n] - 1;
  const vol15 = rows.slice(-4).reduce((s, x) => s + x[5] * x[4], 0) / 4;
  // Momentum score in percent: recent thrust weighted most, 12h trend as base.
  const score = 100 * (0.45 * ret(4) + 0.35 * ret(16) + 0.20 * ret(48));
  return { coin, price: closes[closes.length - 1], score, vol15,
    r1h: 100 * ret(4), r4h: 100 * ret(16), r12h: 100 * ret(48) };
}

async function order(side, symbol, notional) {
  state.n += 1; save();
  const id = `mf1.${COMMIT8}.${state.n}`;
  for (let attempt = 0; attempt < 10; attempt++) {
    const { status, body } = await api("/v1/orders", {
      method: "POST",
      body: JSON.stringify({ client_order_id: id, symbol, asset_class: "crypto",
        side, type: "market", time_in_force: "day", notional: notional.toFixed(2) }),
    });
    if (status === 429) {
      const wait = 1000 * (Number(body?.details?.retry_after_seconds || 1) + 0.5);
      log("rate limited, backing off", wait, "ms");
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    const ok = status === 200 || status === 201 || status === 202;
    log("order", id, side, symbol, notional.toFixed(2), "http", status, ok ? "accepted" : JSON.stringify(body).slice(0, 160));
    return ok;
  }
  log("order gave up after retries", id);
  return false;
}

// Move a symbol's dollar exposure by delta in tranches. Sells are capped by
// the live position value passed in.
async function adjust(symbol, delta, positionValue) {
  let remaining = delta;
  let guard = 0;
  while (Math.abs(remaining) > 40 && guard++ < 600) {
    const step = Math.min(TRANCHE, Math.abs(remaining));
    if (remaining > 0) {
      if (!await order("buy", symbol, step)) break;
      remaining -= step;
    } else {
      const sell = Math.min(step, positionValue);
      if (sell < 5) break;
      if (!await order("sell", symbol, sell)) break;
      positionValue -= sell; remaining += sell;
    }
    await new Promise((r) => setTimeout(r, 380));
  }
}

async function snapshot() {
  const acct = await api("/v1/account");
  const pos = await api("/v1/positions");
  const equity = Number(acct.body?.equity || 0);
  const positions = {};
  for (const p of pos.body?.items || []) {
    if (p.asset_class === "crypto") positions[p.symbol] = Number(p.market_value || 0);
  }
  return { equity, positions };
}

async function flatten(reason) {
  const { equity, positions } = await snapshot();
  log("flatten", reason, "equity", equity.toFixed(2), JSON.stringify(positions));
  for (const [symbol, value] of Object.entries(positions)) {
    if (value > 5) await adjust(symbol, -value, value);
  }
  state.held = {}; save();
}

async function tick() {
  const now = Date.now();
  const { equity, positions } = await snapshot();
  log("tick equity", equity.toFixed(2), "phase", state.phase,
    "positions", JSON.stringify(Object.fromEntries(
      Object.entries(positions).map(([k, v]) => [k, Math.round(v)]))));
  if (state.phase === "locked" || state.phase === "stopped") return;
  if (now >= FLATTEN_AT) { await flatten("split-close"); state.phase = "locked"; save(); return; }
  if (equity >= PROFIT_LOCK) { await flatten("profit-lock"); state.phase = "locked"; save(); return; }
  if (equity > 0 && equity <= HARD_STOP) {
    await flatten("hard-stop");
    state.retries += 1;
    if (state.retries >= 2) { state.phase = "stopped"; }
    else state.cooldownUntil = now + 20 * 60000;
    save(); return;
  }
  if (now < state.cooldownUntil) { log("cooldown"); return; }

  const scored = (await Promise.all(UNIVERSE.map(candles))).filter(Boolean)
    .filter((x) => x.vol15 > 8000)
    .sort((a, b) => b.score - a.score);
  log("scores", scored.slice(0, 6).map((x) =>
    `${x.coin}:${x.score.toFixed(2)}(1h${x.r1h.toFixed(2)},4h${x.r4h.toFixed(2)},12h${x.r12h.toFixed(2)})`).join(" "));
  const picks = scored.filter((x) => x.score > 0.25).slice(0, 4);
  if (!picks.length) { log("no positive momentum; holding cash/positions"); return; }
  const weightSum = picks.reduce((s, x) => s + x.score, 0);
  const targets = {};
  for (const p of picks) targets[`${p.coin}-USD`] = equity * GROSS * (p.score / weightSum);

  // Rotation hysteresis: if current holdings are all still in the pick set,
  // only top up / trim toward targets; a name dropping out is sold fully.
  for (const [symbol, value] of Object.entries(positions)) {
    if (!(symbol in targets) && value > 5) await adjust(symbol, -value, value);
  }
  const fresh = await snapshot();
  for (const [symbol, target] of Object.entries(targets)) {
    const have = fresh.positions[symbol] || 0;
    const delta = target - have;
    if (Math.abs(delta) > Math.max(300, target * 0.08)) {
      await adjust(symbol, delta, have);
    }
  }
  state.held = targets; state.lastRotate = now; save();
}

log("start commit8", COMMIT8, "gross", GROSS, "tranche", TRANCHE,
  "lock", PROFIT_LOCK, "stop", HARD_STOP, "flatten", new Date(FLATTEN_AT).toISOString());
await tick();
setInterval(() => { tick().catch((e) => log("tick error", String(e).slice(0, 200))); }, TICK_MS);
