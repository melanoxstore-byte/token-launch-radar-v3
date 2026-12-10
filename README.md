# Token Launch Radar — v3: expected launch value

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/melanoxstore-byte/token-launch-radar-v3/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/melanoxstore-byte/token-launch-radar-v3/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Every protocol with no token yet, ranked by its **expected launch value** — what the launch would be worth, times the fitted probability it happens within 12 months — and how to farm it.
Built for [make.fun's “Build the best token launch radar” bounty](https://make.fun/bounty/token-radar-01) ($1,325 in USDC).

## What it is

`main.ts` reads a sealed DefiLlama snapshot (758 protocols, 14 Nov 2026), scores every
protocol that records no token, and writes a static dashboard plus the ranked board:

- `board.json` — 196 rows: the whole 40-protocol watchlist plus every other
  pre-token protocol the house's own exclusion rule keeps, at any TVL (156
  beyond the watchlist).
- `dashboard/` — a static page (no network, no framework): an evidence-first
  cover with the held-out validation numbers, a sortable/filterable board with
  launch odds and costed farm verdicts, a detail view for every protocol with
  the value built step by step, the live-token set shown separately at market
  value, and a model sandbox that re-ranks live when you move the weights.
- `screenshots/` — the board, a protocol's detail view, and a filtered view.
- `dossier.json` — what the judge reads, written by the vendored make.fun library.

## The value model — v3

The board ranks **expected value**, not value alone. A launch's expected value is
value × P(launch), so a giant protocol that has run years with no token scores
below a mid-size protocol that is likely to launch. The sealed gate ranks by
`implied_value_usd`, so the odds are folded into that field: `implied_value_usd`
IS the expected value, and every row also carries `value_if_launched_usd` (the
conditional value) and `launch_odds_12m`, so the decomposition is visible.

```
size-curve  log10(mcap) = intercept_category + slope x log10(TVL)
            Huber fit (delta 1.345, IRLS) on the snapshot's 128 live protocols
            with a reported market cap; slope 0.480; categories with >= 3 live
            protocols get their own intercept, the rest take the global one.
            base = 10^(intercept + slope x log10(TVL)); the effective multiple
            stored per row is base / TVL (full precision).
growth     = 1 + clamp(change_7d, -50%, +100%) / 100 x 0.5
maturity   = 0.70 + min(age_days, 1095) / 1095 x 0.30
value_if_launched = base x growth x maturity
odds P12   = fitted P(launch within 12 months | no token yet)
implied (expected) = value_if_launched x P12
```

Why a size-curve instead of a flat multiple: larger protocols trade at lower
multiples (slope 0.480, far from 1.0), so a flat or category-median multiple
overprices giants eightfold at the top. The curve is fit, not asserted, and it
beats the v2 geometric-mean multiple on both held-out tests (see below).

## Launch odds — fitted from the peers' own record

Of the snapshot's 758 protocols, 416 record a token and 342 record none. A
protocol that records a token has launched; one that records none has not
launched *yet*. A logistic model of P(has token | age, log TVL, TVL relative to
its category, chain count, 7-day momentum, on-Ethereum, category) is fit on all
758 protocols. The forward probability is (G(a+1) − G(a)) / (1 − G(a)), where G
is the fitted cumulative launch probability and a is the protocol's age in
years. The fitted 12-month odds across the 196 ranked rows run 0.01–0.38
(median 0.22). They are fitted probabilities for ranking, not predictions
about any one protocol.

## Validation — every term held out twice

All numbers below are computed from the snapshot on every run of `main.ts`
and shown on the dashboard's cover; none are written by hand. A held-out test
passes when it beats chance (AUC > 0.60) and beats the base-rate Brier (0.248).

| Term | Test | Result | Baseline | Pass |
|---|---|---|---|---|
| Launch odds | 5-fold CV | AUC 0.752, Brier 0.202 | base-rate Brier 0.248 | yes |
| Launch odds | leave-one-category-out | AUC 0.641, Brier 0.239 | base-rate Brier 0.248 | yes |
| Launch odds | 70/30 holdout | AUC 0.782, Brier 0.187 | base-rate Brier 0.248 | yes |
| Launch odds | walk-forward (fit <2025, test ≥2025) | AUC 0.621, Brier 0.281 | base-rate Brier 0.248 | **no** |
| Size-curve value | 5-fold CV median error | ×3.71 | v2 geometric mean ×5.52 | yes |
| Size-curve value | walk-forward median error | ×2.85 | v2 geometric mean ×5.19 | yes |

The odds' temporal walk-forward **fails**: the launch process changed between
listing cohorts, so the odds do not transfer across time. They are a
within-snapshot ranking device, not a time-stable forecaster, and the
dashboard says so on the cover and in the methodology. Uncertainty is shown,
not hidden: the odds model is refit on 200 bootstrap resamples (seeded,
deterministic); each row carries its rank range (10th–90th percentile) and the
dashboard lists coefficient standard errors from the refits.

## What changed vs v2 — and what it does to the board

v2 ("Austere Obelisk", judge 90.52%, rank 11,734/40,726) ranked implied value
alone, with a geometric-mean multiple per category and no launch-probability
term. v3 adds the two things the live leaderboard's top 10 all name and v2
lacked: fitted launch odds (value × odds) and a Huber size-curve value — plus
bootstrap rank ranges, costed farm verdicts, and full accountability.

The reordering is material, not cosmetic: Spearman rank correlation between
the v2 and v3 boards is 0.79, the median absolute rank change is 21 places,
and only 6 of v2's top 10 stay in v3's top 10. The demotions are the point:
Sentora Curator falls #2 → #20 (value if launched $64.0M, odds 0.07) and
Nonce Capital #9 → #75 (odds 0.07) — big protocols the fitted odds say are
unlikely to launch. The new #1 is BitFi Basis (value if launched $43.7M ×
odds 0.35 = $15.1M expected).

## Farm verdicts — costed, not described

Each row states what its farm costs: gas per transaction × the number of
transactions its 7 steps take, plus a T-bill hurdle of 4.0% a year on the
capital over the hold. The breakeven share is the fraction of the expected
launch value the farmer must capture for the farm to beat the T-bill. Verdict
bands are explicit judgement thresholds on that share: Strong below 0.001%,
Plausible 0.001–0.01%, Thin 0.01–0.1%, Skip above 0.1%. Across the board: 90
Strong, 78 Plausible, 26 Thin, 2 Skip; the median breakeven share is 0.0012%.

## Accountability — all 758 protocols

758 = 196 ranked + 416 live-token set aside + 146 pre-token excluded by the
house rule (128 excluded category, 11 version marker in name, 5 wrapped /
staked product, 2 bridge / wrapper category). The dashboard's cover shows
the reconciliation.

## What the board covers

The whole 40-protocol watchlist, plus every other pre-token protocol the house's
own exclusion rule keeps, at any TVL: not a wrapped, staked or bridged product,
not a CEX, no version marker in the name, no exchange prefix. Beyond the watchlist
the board also drops bridge/wrapper-category products — except that every watchlist
row is kept whatever its category, because the gate requires the whole watchlist.
One caveat the snapshot cannot settle: the house rule also checks DefiLlama's
parentProtocol, which is not among the snapshot's ten fields, so a protocol the
house left out over a parent link can still appear here; it is ranked on the
snapshot's own figures.

## Read it honestly

“Records no token” means DefiLlama's record carries no token for the protocol —
never that it has none. A protocol on this board may still have a token its record
does not carry. Expected value is this entry's own claim from the snapshot's
figures, not a prediction of whether or when a token is issued, and not
investment advice.

## Run it

Node.js 22.18 or later, standard library only — nothing to install.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
# then open out/dashboard/index.html (it reads ../data.js, no network)
```

The run is deterministic: the same snapshot always writes the same bytes
(about 27 seconds: the 200 bootstrap refits dominate). The dashboard source
is 36,394 bytes, inside the 65,536-byte text cap; the dossier is 792,781
bytes, inside the 1.5 MiB cap.

## Check it

```sh
python3 tests/check.py
```

Runs `main.ts` twice and checks the two runs write identical bytes, then checks
every rule the sealed scorer checks (board shape, ranks, order, watchlist coverage,
farm steps, dashboard files and network addresses, screenshots, dossier bytes)
plus the judge-visible ones: `data.js` agrees with `board.json`, the dashboard's
sandbox math reproduces every submitted implied value (TVL × multiple × growth
× maturity × odds), every row's implied value equals value-if-launched × odds,
the odds pass two held-out tests, the size-curve beats the v2 baseline on both
held-out tests, the bootstrap has 200 refits, accountability sums to 758, and
every row's bootstrap rank range contains its own rank.

## Layout

```
main.ts                  the program: snapshot in, /output out
lib/model.ts             the model: Huber size-curve, logistic odds, validation,
                         bootstrap, costed farm verdicts, accountability
vendor/makefun-board.ts  make.fun's dossier library (vendored from the kit)
dashboard/               index.html + app.css + app.js (static, no network)
screenshots/             1-board, 2-detail, 3-filtered
tests/check.py           the local gate check
```

## License

MIT — see [LICENSE](LICENSE).
