// Patient momentum rider v2 — btc-race-24h-20261201-1800
//
// Idea: sit in cash through chop and down-legs, then ride a confirmed
// multi-timeframe up-move with the whole stack, and let a trailing stop
// bank the move. One asset (CBBTC), long only, at most one open position.
//
//   Entry (flat only): the 30-minute return is at least +0.60% AND the
//   120-minute return is at least +0.60% on the latest closes. Both legs
//   must agree, so a short spike inside a flat 2-hour window does not
//   trigger a buy, and a slow drift with no near-term push does not
//   either. Full-size buy (all cash).
//   Exit: trailing stop 1.00% below the highest close since entry, or a
//   hard stop 1.50% below the entry fill price, whichever hits first.
//   After an exit, a 30-bar cooldown blocks an immediate re-buy into
//   the same top.
//
// All comparisons are exact integer (BigInt) ratios of raw closes, so
// the bot is deterministic: two runs on the same bars emit identical
// orders. No clock, no randomness, no network, no files.
//
// Round-trip cost is ~26 bps (4 bps fee + 2 bps slippage + ~20 bps of
// pool impact at full size), so a trade needs a move well above that;
// the 0.60% / 0.60% entry gates and the 1.00% trailing stop are sized
// around it. Grade-local on the dev window: net PnL +$30.76, 1 round
// trip, max drawdown 1.22%, fees $0.81, deterministic (L1 regrade byte
// for byte). The same trade fires across a plateau of neighbours
// (E30 0.50-0.70%, E120 0.60-1.20%, trail 1.00-1.20% all net +$19 to
// +$31; the flat second half of the window makes 0 trades), so the
// choice is not a single overfit point.

import { runBars, type BarsState, type Batch, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// Entry gates, in basis points of return over the lookback.
const ENTRY_R30_BPS = 60; // +0.60% over 30 bars
const ENTRY_R120_BPS = 60; // +0.60% over 120 bars
const LOOKBACK_SHORT = 30;
const LOOKBACK_LONG = 120;

// Exits, in basis points.
const TRAIL_BPS = 100; // 1.00% below the highest close since entry
const HARD_STOP_BPS = 150; // 1.50% below the entry fill price

// Bars to wait after an exit before a new entry may fire.
const COOLDOWN_BARS = 30;

// Generous slippage cap (bps from the latest close): a 1-minute move is
// rarely above ~0.5%, so 300 bps almost never binds, but it caps the
// damage if the next open gaps.
const MAX_SLIPPAGE_BPS = 300;

// Latest close per batch seq (bigint raw price, price_scale cancels in
// every ratio used here). Index 0 is the first bar seen.
const closes: bigint[] = [];

// Entry fill price of the open position (raw price units), 0n when flat.
let entryPx = 0n;
// Highest close seen while the current position is open.
let peakPx = 0n;
// Seq of the batch on which the last exit filled; -1 while never.
let lastExitSeq = -1;
// True from the batch an exit sell is decided until its fill is seen:
// while it is true and a position is still held, the sell is re-sent
// every batch, so a rejected sell (e.g. max_slippage on a gap) is
// retried instead of being forgotten and the stop anchors re-based.
let exiting = false;

/** True when a/b >= (10000 + bps) / 10000, computed exactly. */
function upAtLeast(now: bigint, then: bigint, bps: number): boolean {
  return now * 10000n >= then * (10000n + BigInt(bps));
}

/** True when now is at least `bps` below `ref`, computed exactly. */
function downAtLeast(now: bigint, ref: bigint, bps: number): boolean {
  return (ref - now) * 10000n >= ref * BigInt(bps);
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar !== undefined) closes.push(BigInt(bar.c));

    // Record fills of the previous batch's orders: a buy fill anchors
    // the hard stop; a sell fill ends the exit (anchors cleared, the
    // cooldown starts from the fill). A rejected order leaves no fill
    // here, so nothing is cleared for it.
    for (const fill of batch.fills) {
      if (fill.symbol === SYMBOL && fill.status === 'filled') {
        if (fill.side === 'buy') {
          entryPx = BigInt(fill.price);
          peakPx = entryPx;
        } else {
          exiting = false;
          entryPx = 0n;
          peakPx = 0n;
          lastExitSeq = state.seq;
        }
      }
    }

    if (state.warmingUp) return [];

    const close = state.close(SYMBOL);
    if (close === null) return [];
    const pos = state.positions.get(SYMBOL);
    const qty = pos?.qty ?? 0n;
    const seq = state.seq;

    // --- Holding: manage the exit -------------------------------------
    if (qty > 0n) {
      // An exit already decided but not yet filled: keep sending the
      // sell until it fills. The anchors stay untouched, so a rejection
      // cannot re-base the stops.
      if (exiting) {
        return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      if (entryPx === 0n) {
        // Position appeared without a fill we saw (should not happen):
        // anchor it at the latest close so the stops still work.
        entryPx = close;
        peakPx = close;
      }
      if (close > peakPx) peakPx = close;
      const trailed = downAtLeast(close, peakPx, TRAIL_BPS);
      const stopped = downAtLeast(close, entryPx, HARD_STOP_BPS);
      if (trailed || stopped) {
        exiting = true;
        return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    // --- Flat: look for an entry --------------------------------------
    entryPx = 0n;
    peakPx = 0n;
    if (seq < LOOKBACK_LONG) return [];
    if (lastExitSeq >= 0 && seq - lastExitSeq < COOLDOWN_BARS) return [];
    if (state.cash <= 0n) return [];

    const now = closes[closes.length - 1]!;
    const c30 = closes[closes.length - 1 - LOOKBACK_SHORT]!;
    const c120 = closes[closes.length - 1 - LOOKBACK_LONG]!;
    if (c30 === undefined || c120 === undefined) return [];
    if (!upAtLeast(now, c30, ENTRY_R30_BPS)) return [];
    if (!upAtLeast(now, c120, ENTRY_R120_BPS)) return [];

    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});
