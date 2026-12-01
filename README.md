# btc-race-24h-02

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/MBOLANG30/btc-race-24h-02/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/MBOLANG30/btc-race-24h-02/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

Patient momentum rider v2 — a BTC trading bot for make.fun's "Race a BTC trading bot live for 24 hours" bounty. It sits in cash through chop and down-legs, buys full-size when the 30-minute return is at least +0.60% **and** the 120-minute return is at least +0.90%, then exits on a 1.00% trailing stop from the highest close (or a 1.50% hard stop below the entry fill), with a 30-bar cooldown after each exit. All decisions are exact integer ratios of closes, so two runs on the same bars emit identical orders.

## Run it

```sh
node main.ts
```

The bot speaks agent-fun/bars-replay/v1 (NDJSON on stdin/stdout) via the vendored shim in `vendor/makefun-bars.ts`. Grade it locally from the unpacked kit:

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/btc-race-24h-02 --driver process
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
