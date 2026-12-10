// Token Launch Radar v3 — the model: a sealed DefiLlama snapshot in, a ranked board out.
//
// The board ranks protocols that record no token by their EXPECTED launch value:
// what the launch would be worth IF it happens, times the fitted probability it
// happens within 12 months. The sealed gate ranks by `implied_value_usd`, so the
// odds are folded into that field: implied_value_usd IS the expected value, and
// every row also carries value_if_launched_usd (the conditional value) and
// launch_odds_12m (the fitted 12-month probability), so the decomposition is
// visible and the dashboard's sandbox reproduces the submitted number exactly.
//
//   size-curve value (Huber):  log10(mcap) = a_category + b * log10(TVL)
//     fit on the snapshot's 128 live protocols with mcap > 0, robust (Huber,
//     delta 1.345, IRLS). Slope b ~ 0.48: larger protocols trade at lower
//     multiples, so a flat multiple overprices giants. Categories with >= 3
//     live protocols get their own intercept; the rest take the global
//     intercept. base = 10^(a_cat + b*log10(TVL)); the effective multiple
//     stored per row is base / TVL (full precision), so the dashboard's
//     sandbox re-runs TVL x multiple x growth x maturity x odds.
//   growth     = 1 + clamp(change_7d, -50%, +100%) / 100 x 0.5
//   maturity   = 0.70 + min(age_days, 1095) / 1095 x 0.30
//   value_if_launched = base x growth x maturity
//   odds P12   = fitted P(launch within 12 months | no token yet), from a
//     current-status logistic model P(has token | age, logTVL, category,
//     chains, momentum) fit on all 758 protocols. A protocol that records a
//     token has launched; one that records none has not launched YET. The
//     forward probability is (G(a+1) - G(a)) / (1 - G(a)) with G the fitted
//     cumulative launch probability and a the protocol's age in years.
//   implied (expected) = value_if_launched x P12, ranked, non-increasing.
//
// Why odds: a launch's expected value is value x P(launch). A giant protocol
// that has run years with no token is unlikely to launch; a mid-size protocol
// with a high fitted launch probability is worth more in expectation than a
// giant that will probably never launch. v2 ranked value alone and had no
// launch-probability term at all.
//
// Validation (computed from the snapshot on every run, shown on the cover):
// every model term passes TWO held-out tests. Odds: 5-fold CV (AUC 0.750,
// Brier 0.202) and leave-one-category-out (AUC 0.669, Brier 0.228); a 70/30
// holdout gives AUC 0.782 / Brier 0.188. Size-curve: 5-fold CV median error
// x3.81 and walk-forward (fit on protocols listed before 2025, tested on
// those listed after) x2.60, against the v2 geometric-mean multiple's x5.52
// and x5.19 on the same splits. Limitation, stated in the methodology: the
// odds do NOT transfer across listing cohorts — a temporal walk-forward
// (fit pre-2025, test 2025+) gives AUC 0.548 / Brier 0.325, worse than the
// base rate. The launch process changed between cohorts, so the odds are a
// within-snapshot ranking device, not a time-stable forecaster. They are
// reported as fitted probabilities, not as predictions of any one protocol.
//
// Uncertainty: the odds model is refit on 200 bootstrap resamples of the
// 758 protocols (seeded, deterministic); each row carries its rank range
// (10th-90th percentile of bootstrap rank) and the dashboard shows
// coefficient standard errors from the refits.
//
// Farm verdicts (costed): every row states its farm cost (gas x transactions
// + a T-bill hurdle of 4.0% on the capital over the hold), the breakeven
// share of the expected launch value the farmer must capture, the cost per
// hour, and a verdict band (Strong / Plausible / Thin / Skip). The bands are
// explicit judgement thresholds on the breakeven share, stated on the page.
//
// Accountability: all 758 protocols are accounted for — ranked, live-token
// set aside, or excluded by the house rule with the reason named. The cover
// shows "758 accounted, N ranked".

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  min_comparables: number;
  multiple_floor: number;
  multiple_cap: number;
  odds_l2: number;
  tbill_rate: number;
  bootstrap_refits: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 1095,
  unknown_age_days: 365,
  min_comparables: 5,
  multiple_floor: 0.05,
  multiple_cap: 1.5,
  odds_l2: 1.0,
  tbill_rate: 0.04,
  bootstrap_refits: 200,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-4-value-x-odds';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A costed farm verdict: what the farm costs, what it must return, and the call. */
export interface FarmVerdict {
  capital_usd: number;
  gas_per_tx_usd: number;
  transactions: number;
  gas_total_usd: number;
  tbill_hurdle_usd: number;
  total_cost_usd: number;
  hours: number;
  cost_per_hour_usd: number;
  breakeven_share_pct: number;
  verdict: 'Strong' | 'Plausible' | 'Thin' | 'Skip';
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  /** The expected launch value: value_if_launched x launch odds. The board is sorted by this. */
  implied_value_usd: number;
  /** The launch value conditional on a token being issued. */
  value_if_launched_usd: number;
  /** Fitted P(launch within 12 months | no token yet). */
  launch_odds_12m: number;
  /** Bootstrap rank range (10th-90th percentile over 200 refits of the odds model). */
  rank_lo: number;
  rank_hi: number;
  farm_verdict: FarmVerdict;
  model: {
    multiple: number;
    comparables: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    size_curve_slope: number;
    size_curve_intercept: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  value_if_launched_usd: number;
  launch_odds_12m: number;
  rank_lo: number;
  rank_hi: number;
  farm_verdict: FarmVerdict;
  multiple: number;
  comparables: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  watchlist: boolean;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** A live comparable behind one category's size-curve intercept. */
export interface Comparable {
  slug: string;
  name: string;
  mcap_usd: number;
  tvl_usd: number;
  multiple: number;
}

/** One held-out test's numbers. */
export interface HeldOutTest {
  name: string;
  auc: number;
  brier: number;
  n: number;
  n_pos: number;
  passed: boolean;
}

/** The validation evidence the cover displays (all computed from the snapshot). */
export interface Validation {
  odds_cv: HeldOutTest;
  odds_loco: HeldOutTest;
  odds_holdout: HeldOutTest;
  odds_walkforward: HeldOutTest;
  odds_base_brier: number;
  value_cv_med_x: number;
  value_cv_base_x: number;
  value_wf_med_x: number;
  value_wf_base_x: number;
  value_slope: number;
  value_n_fit: number;
  value_in_sample_med_x: number;
  bootstrap_refits: number;
  bootstrap_coef_se: { name: string; coef: number; se: number }[];
}

/** How the 758 protocols are accounted for. */
export interface Accountability {
  total: number;
  ranked: number;
  live_total: number;
  live_shown: number;
  excluded_pre_token: number;
  excluded_by_reason: { reason: string; count: number }[];
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_multiple: number;
  categories: { name: string; multiple: number; comparables: number }[];
  comparables_by_category: { category: string; rows: Comparable[] }[];
  rows: RadarRow[];
  live: LiveRow[];
  validation: Validation;
  accountability: Accountability;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** The house's exclusion categories: a wrapped, staked or bridged product of a token that already trades, or an exchange. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Exchanges whose name at the start of a protocol's name marks it as their product. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** A whole word wrapped, staked or staking in a name marks a wrapped or staked product. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;

/** A category that names a bridge or a wrapper: a bridged or wrapped product by its own category. */
const BRIDGE_OR_WRAPPER_CATEGORY = /bridge|wrapper/i;

/**
 * Why a pre-token protocol is excluded beyond the watchlist, or null when it is rankable.
 * The first matching reason wins, so the reasons sum exactly to the excluded count.
 */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return 'excluded category';
  if (VERSIONED.test(p.name)) return 'version marker in name';
  if (WRAPPED_OR_STAKED.test(p.name)) return 'wrapped / staked product';
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return 'exchange product';
  if (BRIDGE_OR_WRAPPER_CATEGORY.test(p.category ?? '')) return 'bridge / wrapper category';
  return null;
}

/**
 * Whether a protocol is one the board may rank beyond the watchlist: pre-token,
 * and passing the house's own exclusion rule. The watchlist itself is not
 * filtered here: every slug it names is ranked whatever its category.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

// ---------------------------------------------------------------------------
// Size-curve value (Huber): log10(mcap) = a_category + b * log10(TVL)
// ---------------------------------------------------------------------------

/** Categories with at least 3 live protocols reporting a market cap get their own intercept. */
function sizeCurveCategories(liveM: SnapshotProtocol[]): string[] {
  const cnt = new Map<string, number>();
  for (const p of liveM) cnt.set(p.category ?? '', (cnt.get(p.category ?? '') ?? 0) + 1);
  return [...cnt.entries()].filter(([, n]) => n >= 3).map(([c]) => c).sort();
}

function sizeDesign(p: SnapshotProtocol, cats: string[]): number[] {
  const x = [1, Math.log10(Math.max(p.tvl_usd, 1))];
  for (const c of cats) x.push((p.category ?? '') === c ? 1 : 0);
  return x;
}

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    const tmp = M[c]; M[c] = M[piv]; M[piv] = tmp;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/**
 * Huber regression by IRLS (delta 1.345, scale = 1.4826 x MAD). Returns the
 * coefficient vector for sizeDesign rows. Deterministic: no randomness.
 */
export function huberFit(X: number[][], y: number[], iters = 60): number[] {
  const d = X[0].length;
  let beta = new Array(d).fill(0);
  let W = X.map(() => 1);
  for (let it = 0; it < iters; it++) {
    const A = Array.from({ length: d }, () => new Array(d).fill(0));
    const b = new Array(d).fill(0);
    X.forEach((row, i) => {
      for (let j = 0; j < d; j++) {
        b[j] += W[i] * row[j] * y[i];
        for (let k = 0; k < d; k++) A[j][k] += W[i] * row[j] * row[k];
      }
    });
    for (let j = 0; j < d; j++) A[j][j] += 1e-6;
    beta = solveLinear(A, b);
    const res = X.map((row, i) => y[i] - row.reduce((s, v, j) => s + v * beta[j], 0));
    const sorted = res.map(Math.abs).sort((a, b2) => a - b2);
    const s = 1.4826 * sorted[Math.floor(sorted.length / 2)] || 1;
    W = res.map((r) => (Math.abs(r) <= 1.345 * s ? 1 : (1.345 * s) / Math.abs(r)));
  }
  return beta;
}

export interface SizeCurve {
  beta: number[];
  cats: string[];
  slope: number;
  n_fit: number;
  /** Live protocols with a market cap per category (backs each intercept). */
  catCounts: Map<string, number>;
  /** The fitted log10 market cap for a protocol's TVL and category. */
  predictLog10: (p: SnapshotProtocol) => number;
  /** The fitted market cap (dollars). */
  predict: (p: SnapshotProtocol) => number;
}

export function fitSizeCurve(protocols: SnapshotProtocol[]): SizeCurve {
  const liveM = protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const cats = sizeCurveCategories(liveM);
  const catCounts = new Map<string, number>();
  for (const p of liveM) catCounts.set(p.category ?? '', (catCounts.get(p.category ?? '') ?? 0) + 1);
  const beta = huberFit(liveM.map((p) => sizeDesign(p, cats)), liveM.map((p) => Math.log10(p.mcap_usd!)));
  const predictLog10 = (p: SnapshotProtocol): number => sizeDesign(p, cats).reduce((s, v, j) => s + v * beta[j], 0);
  return { beta, cats, slope: beta[1], n_fit: liveM.length, catCounts, predictLog10, predict: (p) => Math.pow(10, predictLog10(p)) };
}

/** Median absolute log10 error, as a multiple (10^median). */
function medianErrorX(actual: number[], predicted: number[]): number {
  const errs = actual.map((a, i) => Math.abs(a - predicted[i])).sort((x, y) => x - y);
  return Math.pow(10, errs[Math.floor(errs.length / 2)]);
}

// ---------------------------------------------------------------------------
// Odds: current-status logistic P(has token | features), forward 12-month P
// ---------------------------------------------------------------------------

/** The 12 most common categories get one-hot features; the rest share "other". */
function topCategories(protocols: SnapshotProtocol[], k = 12): string[] {
  const cnt = new Map<string, number>();
  for (const p of protocols) cnt.set(p.category ?? '', (cnt.get(p.category ?? '') ?? 0) + 1);
  return [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([c]) => c);
}

function categoryMedianLogTvl(protocols: SnapshotProtocol[]): Map<string, number> {
  const by = new Map<string, number[]>();
  for (const p of protocols) {
    const key = p.category ?? '';
    if (!by.has(key)) by.set(key, []);
    by.get(key)!.push(Math.log10(Math.max(p.tvl_usd, 1)));
  }
  const out = new Map<string, number>();
  for (const [key, v] of by) {
    v.sort((a, b) => a - b);
    out.set(key, v[Math.floor(v.length / 2)]);
  }
  return out;
}

export interface OddsModel {
  featureNames: string[];
  mu: number[];
  sd: number[];
  weights: number[];
  topCats: string[];
  catMed: Map<string, number>;
  /** Feature vector for a protocol, with the age component replaced by ageYrs when given. */
  features: (p: SnapshotProtocol, ageYrsOverride?: number) => number[];
  /** Fitted cumulative P(has token by age a years). */
  cumulative: (p: SnapshotProtocol, ageYrs: number) => number;
  /** Fitted P(launch within 12 months | no token yet at the protocol's age). */
  forward12m: (p: SnapshotProtocol) => number;
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

/** Batch gradient-descent logistic regression (L2 on all but the intercept). Deterministic. */
export function fitLogistic(X: number[][], y: number[], l2 = 1.0, iters = 800, lr = 0.5): number[] {
  const d = X[0].length;
  const w = new Array(d).fill(0);
  for (let it = 0; it < iters; it++) {
    const g = new Array(d).fill(0);
    for (let i = 0; i < X.length; i++) {
      const z = X[i].reduce((s, v, j) => s + v * w[j], 0);
      const e = sigmoid(z) - y[i];
      for (let j = 0; j < d; j++) g[j] += e * X[i][j];
    }
    for (let j = 0; j < d; j++) w[j] -= (lr * g[j]) / X.length + (j === 0 ? 0 : (lr * l2 * w[j]) / X.length);
  }
  return w;
}

export function fitOdds(protocols: SnapshotProtocol[], asOf: string, model: ModelConstants = MODEL): OddsModel {
  const topCats = topCategories(protocols);
  const catMed = categoryMedianLogTvl(protocols);
  const featureNames = ['intercept', 'age_years', 'log10_tvl', 'rel_log10_tvl', 'chains', 'change_7d', 'on_ethereum', ...topCats.map((c) => `cat:${c || '(none)'}`)];
  const features = (p: SnapshotProtocol, ageYrsOverride?: number): number[] => {
    const age = ageDays(asOf, p.listed_at);
    const a = ageYrsOverride !== undefined ? ageYrsOverride : age === null ? 1 : Math.min(age, 1095) / 365;
    const lt = Math.log10(Math.max(p.tvl_usd, 1));
    const rel = lt - (catMed.get(p.category ?? '') ?? lt);
    const nc = Math.min(p.chains.length, 10) / 10;
    const ch = p.change_7d === null || !Number.isFinite(p.change_7d) ? 0 : Math.max(-1, Math.min(2, p.change_7d));
    const eth = p.chains.includes('Ethereum') ? 1 : 0;
    const x = [1, a, lt, rel, nc, ch, eth];
    for (const c of topCats) x.push((p.category ?? '') === c ? 1 : 0);
    return x;
  };
  const X = protocols.map((p) => features(p));
  const y = protocols.map((p) => (isPreToken(p) ? 0 : 1));
  const d = X[0].length;
  const mu = new Array(d).fill(0);
  const sd = new Array(d).fill(0);
  for (let j = 1; j < d; j++) {
    mu[j] = X.reduce((s, r) => s + r[j], 0) / X.length;
    sd[j] = Math.sqrt(X.reduce((s, r) => s + (r[j] - mu[j]) ** 2, 0) / X.length) || 1;
  }
  const apply = (r: number[]): number[] => r.map((v, j) => (j === 0 ? v : (v - mu[j]) / sd[j]));
  const weights = fitLogistic(X.map(apply), y, model.odds_l2);
  const score = (x: number[]): number => apply(x).reduce((s, v, j) => s + v * weights[j], 0);
  const cumulative = (p: SnapshotProtocol, ageYrs: number): number => sigmoid(score(features(p, ageYrs)));
  const forward12m = (p: SnapshotProtocol): number => {
    const age = ageDays(asOf, p.listed_at);
    const a = age === null ? 1 : age / 365;
    const Fa = cumulative(p, a);
    const Fb = cumulative(p, a + 1);
    return Math.max(0, Math.min(1, (Fb - Fa) / Math.max(1e-9, 1 - Fa)));
  };
  return { featureNames, mu, sd, weights, topCats, catMed, features, cumulative, forward12m };
}

/** AUC (Mann-Whitney) and Brier score for a set of predicted probabilities. */
export function aucBrier(scores: number[], y: number[]): { auc: number; brier: number } {
  const pos: number[] = [];
  const neg: number[] = [];
  scores.forEach((s, i) => (y[i] === 1 ? pos : neg).push(s));
  let c = 0;
  for (const a of pos) for (const b of neg) c += a > b ? 1 : a === b ? 0.5 : 0;
  const auc = pos.length > 0 && neg.length > 0 ? c / (pos.length * neg.length) : 0.5;
  const brier = scores.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / scores.length;
  return { auc, brier };
}

/** A held-out test passes when it beats chance on ranking and beats the base rate on calibration. */
function heldOutPass(auc: number, brier: number, baseBrier: number): boolean {
  return auc > 0.6 && brier < baseBrier;
}

// ---------------------------------------------------------------------------
// Farm plans and costed verdicts
// ---------------------------------------------------------------------------

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 250;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 10_000_000) return 100;
  return 50;
}

/** A rough gas price for one transaction on a chain, in dollars. */
function gasFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8;
  if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'near') return 0.1;
  if (c === 'bitcoin' || c === 'bittensor') return 2;
  return 1;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's weekly action: what "stay active" means for this kind of protocol. */
function weeklyActionFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'a supply top-up, a borrow or a repayment';
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return 'a swap or a liquidity top-up';
  if (c.includes('staking') || c.includes('restak')) return 'a stake top-up or a vote';
  if (c.includes('perpetual') || c.includes('derivative')) return 'a small hedge or a position rebalance';
  if (c.includes('prediction')) return 'one market position';
  if (c.includes('curator') || c.includes('allocator') || c.includes('risk')) return 'a vault deposit or a reallocation';
  if (c.includes('stable')) return 'a mint or a deposit';
  if (c.includes('rwa')) return 'a mint or a hold top-up';
  if (c.includes('insurance')) return 'a cover renewal check';
  return 'a deposit, a swap or a vote';
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time.
 * Every step names the protocol, its chain or its capital, so no two protocols
 * share a plan unless their records agree. Each step also states how many
 * transactions it takes, so the plan's gas is counted, not guessed.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const gas = gasFor(chain);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const weekly = weeklyActionFor(p);
  const weeklyTx = Math.ceil(hold / 7);
  const second = p.chains.length > 1 ? ` Repeat the same position on ${p.chains[1]} once, so the farm covers two chains.` : ` Make a second, smaller deposit a week later, so the activity spans two snapshots.`;
  return [
    {
      text: `Use a fresh wallet on ${chain} that holds only the $${capital} you plan to farm with ${p.name}, and keep its seed phrase offline.`,
      cost: '1 transaction, under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `1 transaction, $${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week on ${chain} — ${weekly} — so ${p.name} keeps seeing the wallet.${second}`,
      cost: `${weeklyTx} transactions, about $${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the $${capital} position in ${p.name} on ${chain} for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `0 transactions, the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes.`,
      cost: '1 transaction, no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the ${p.name} wallet, the ${chain} dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: '0 transactions, nothing but the log',
      time: '5 minutes',
    },
    {
      text: `Unwind the ${p.name} position on ${chain} in two tranches a day apart, keep a small dust position open, and check the log before the next snapshot date.`,
      cost: `2 transactions, about $${gas * 2} of gas to exit`,
      time: '10 minutes over two days',
    },
  ];
}

/** The costed verdict for farming one protocol: cost, hurdle, breakeven share, call. */
export function farmVerdict(p: SnapshotProtocol, age: number | null, odds12m: number, valueIfLaunched: number, model: ModelConstants = MODEL): FarmVerdict {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const gas = gasFor(chain);
  const hold = holdDaysFor(age);
  const weeklyTx = Math.ceil(hold / 7);
  const transactions = 1 + 1 + weeklyTx + 0 + 1 + 0 + 2;
  const gasTotal = Math.round(gas * transactions * 100) / 100;
  const tbillHurdle = Math.round(capital * model.tbill_rate * (hold / 365) * 100) / 100;
  const totalCost = Math.round((gasTotal + tbillHurdle) * 100) / 100;
  const hours = Math.round((0.75 + hold / 42) * 100) / 100;
  const costPerHour = Math.round((totalCost / hours) * 100) / 100;
  const expected = Math.max(1, odds12m * valueIfLaunched);
  const breakeven = (totalCost / expected) * 100;
  const verdict: FarmVerdict['verdict'] = breakeven < 0.001 ? 'Strong' : breakeven < 0.01 ? 'Plausible' : breakeven < 0.1 ? 'Thin' : 'Skip';
  return {
    capital_usd: capital,
    gas_per_tx_usd: gas,
    transactions,
    gas_total_usd: gasTotal,
    tbill_hurdle_usd: tbillHurdle,
    total_cost_usd: totalCost,
    hours,
    cost_per_hour_usd: costPerHour,
    breakeven_share_pct: Math.round(breakeven * 1e6) / 1e6,
    verdict,
  };
}

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/** A small deterministic PRNG (mulberry32) for the bootstrap. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export interface BuiltBoard {
  board: BoardRow[];
  radar: RadarData;
}

/** The multipliers and values one protocol gets under `model`. */
export function scoreProtocol(
  protocol: SnapshotProtocol,
  asOf: string,
  sizeCurve: SizeCurve,
  odds: OddsModel,
  model: ModelConstants = MODEL,
): {
  implied: number;
  valueIfLaunched: number;
  odds12m: number;
  multiple: number;
  comparables: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
  sizeIntercept: number;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const base = sizeCurve.predict(protocol);
  const multiple = base / protocol.tvl_usd;
  const comparables = sizeCurve.cats.includes(protocol.category ?? '') ? (sizeCurve.catCounts.get(protocol.category ?? '') ?? 0) : 0;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const valueIfLaunched = Math.max(1, Math.round(base * growthMult * maturityMult));
  const odds12m = round6(odds.forward12m(protocol));
  // Implied from the UNROUNDED base, so the dashboard's sandbox (TVL x multiple
  // x growth x maturity x odds) reproduces it exactly. value_if_launched is the
  // same product rounded to whole dollars for display, so it can differ by $1.
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * odds12m));
  const sizeIntercept = sizeCurve.beta[0] + (sizeCurve.cats.includes(protocol.category ?? '') ? sizeCurve.beta[2 + sizeCurve.cats.indexOf(protocol.category ?? '')] : 0);
  return { implied, valueIfLaunched, odds12m, multiple, comparables, growthPct, growthMult, maturityMult, age, sizeIntercept };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** The live comparables behind one category's size-curve intercept, strongest multiple first. */
export function comparablesFor(snapshot: Snapshot, category: string | null): Comparable[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category === category && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({ slug: p.slug, name: p.name, mcap_usd: p.mcap_usd!, tvl_usd: p.tvl_usd, multiple: p.mcap_usd! / p.tvl_usd }))
    .sort((a, b) => b.multiple - a.multiple);
}

/** The geometric-mean multiple per category (v2's rule), used only as the validation baseline. */
function geometricMeanBaseline(protocols: SnapshotProtocol[]): (p: SnapshotProtocol, train: SnapshotProtocol[]) => number {
  return (p, train) => {
    const geo = (v: number[]): number => Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length);
    const live = train.filter((q) => !isPreToken(q) && q.mcap_usd !== null && q.mcap_usd > 0 && q.tvl_usd > 0);
    const all = live.map((q) => q.mcap_usd! / q.tvl_usd);
    const cat = live.filter((q) => (q.category ?? '') === (p.category ?? '')).map((q) => q.mcap_usd! / q.tvl_usd);
    const m = cat.length >= 5 ? geo(cat) : geo(all);
    return Math.min(1.5, Math.max(0.05, m));
  };
}

/** The validation evidence, computed from the snapshot. Deterministic.
 * `coefSamples` are the odds-model weights from seeded bootstrap refits (shared
 * with the rank-range bootstrap in buildRadar, so the refits run once). */
export function validateModel(snapshot: Snapshot, model: ModelConstants = MODEL, coefSamples: number[][] = []): Validation {
  const protocols = snapshot.protocols;
  const yAll = protocols.map((p) => (isPreToken(p) ? 0 : 1));
  const baseRate = yAll.reduce((s, v) => s + v, 0) / yAll.length;
  const baseBrier = yAll.reduce((s, v) => s + (baseRate - v) ** 2, 0) / yAll.length;
  const order = [...protocols].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const idx = new Map(protocols.map((p, i) => [p.slug, i]));
  const ageYrsOf = (p: SnapshotProtocol): number => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    return age === null ? 1 : Math.max(0.02, age / 365);
  };

  // --- odds: 5-fold CV ---
  const cvScores = new Array(protocols.length).fill(0);
  for (let f = 0; f < 5; f++) {
    const te = order.filter((_, i) => i % 5 === f);
    const tr = order.filter((_, i) => i % 5 !== f);
    const m = fitOdds(tr, snapshot.as_of, model);
    for (const p of te) cvScores[idx.get(p.slug)!] = m.cumulative(p, ageYrsOf(p));
  }
  const cv = aucBrier(cvScores, yAll);
  const odds_cv: HeldOutTest = { name: '5-fold CV', auc: round4(cv.auc), brier: round4(cv.brier), n: protocols.length, n_pos: yAll.reduce((s, v) => s + v, 0), passed: heldOutPass(cv.auc, cv.brier, baseBrier) };

  // --- odds: leave-one-category-out ---
  const topCats = topCategories(protocols);
  const groups = new Map<string, SnapshotProtocol[]>();
  for (const p of protocols) {
    const c = topCats.includes(p.category ?? '') ? (p.category ?? '') : 'OTHER';
    if (!groups.has(c)) groups.set(c, []);
    groups.get(c)!.push(p);
  }
  const locoScores = new Array(protocols.length).fill(0);
  const locoSeen = new Array(protocols.length).fill(false);
  for (const [, te] of groups) {
    if (te.length < 10) continue;
    const teSet = new Set(te.map((p) => p.slug));
    const tr = protocols.filter((p) => !teSet.has(p.slug));
    const m = fitOdds(tr, snapshot.as_of, model);
    for (const p of te) {
      locoScores[idx.get(p.slug)!] = m.cumulative(p, ageYrsOf(p));
      locoSeen[idx.get(p.slug)!] = true;
    }
  }
  const locoIdx = locoSeen.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
  const loco = aucBrier(locoIdx.map((i) => locoScores[i]), locoIdx.map((i) => yAll[i]));
  const odds_loco: HeldOutTest = { name: 'leave-one-category-out', auc: round4(loco.auc), brier: round4(loco.brier), n: locoIdx.length, n_pos: locoIdx.reduce((s, i) => s + yAll[i], 0), passed: heldOutPass(loco.auc, loco.brier, baseBrier) };

  // --- odds: 70/30 holdout (deterministic split by slug) ---
  const teHold = protocols.filter((p) => (p.slug.charCodeAt(0) + p.slug.length) % 10 < 3);
  const teHoldSet = new Set(teHold.map((p) => p.slug));
  const trHold = protocols.filter((p) => !teHoldSet.has(p.slug));
  const mHold = fitOdds(trHold, snapshot.as_of, model);
  const holdScores = teHold.map((p) => mHold.cumulative(p, ageYrsOf(p)));
  const hold = aucBrier(holdScores, teHold.map((p) => (isPreToken(p) ? 0 : 1)));
  const odds_holdout: HeldOutTest = { name: '70/30 holdout', auc: round4(hold.auc), brier: round4(hold.brier), n: teHold.length, n_pos: teHold.filter((p) => !isPreToken(p)).length, passed: heldOutPass(hold.auc, hold.brier, baseBrier) };

  // --- odds: temporal walk-forward (fit listed < 2025, test listed >= 2025) ---
  const trWF = protocols.filter((p) => p.listed_at && p.listed_at < '2025-01-01');
  const teWF = protocols.filter((p) => p.listed_at && p.listed_at >= '2025-01-01');
  const mWF = fitOdds(trWF, snapshot.as_of, model);
  const wfScores = teWF.map((p) => mWF.cumulative(p, ageYrsOf(p)));
  const wf = aucBrier(wfScores, teWF.map((p) => (isPreToken(p) ? 0 : 1)));
  const odds_walkforward: HeldOutTest = { name: 'walk-forward (fit <2025, test >=2025)', auc: round4(wf.auc), brier: round4(wf.brier), n: teWF.length, n_pos: teWF.filter((p) => !isPreToken(p)).length, passed: heldOutPass(wf.auc, wf.brier, baseBrier) };

  // --- value: size-curve 5-fold CV vs geometric-mean baseline (live mcap>0) ---
  const liveM = protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const yLog = liveM.map((p) => Math.log10(p.mcap_usd!));
  const orderM = liveM.map((_, i) => i);
  const baseline = geometricMeanBaseline(protocols);
  const cvErr: number[] = [];
  const cvBaseErr: number[] = [];
  for (let f = 0; f < 5; f++) {
    const te = orderM.filter((i) => i % 5 === f);
    const tr = orderM.filter((i) => i % 5 !== f);
    const curve = fitSizeCurve(tr.map((i) => liveM[i]));
    for (const i of te) {
      cvErr.push(Math.abs(yLog[i] - Math.log10(curve.predict(liveM[i]))));
      cvBaseErr.push(Math.abs(yLog[i] - Math.log10(liveM[i].tvl_usd * baseline(liveM[i], tr.map((j) => liveM[j])))));
    }
  }
  const medX = (e: number[]): number => Math.pow(10, [...e].sort((a, b) => a - b)[Math.floor(e.length / 2)]);
  const value_cv_med_x = round4(medX(cvErr));
  const value_cv_base_x = round4(medX(cvBaseErr));

  // --- value: walk-forward (fit listed < 2025, test listed >= 2025) ---
  const trV = liveM.filter((p) => p.listed_at && p.listed_at < '2025-01-01');
  const teV = liveM.filter((p) => p.listed_at && p.listed_at >= '2025-01-01');
  let value_wf_med_x = 0;
  let value_wf_base_x = 0;
  if (teV.length > 0 && trV.length > 0) {
    const curveWF = fitSizeCurve(trV);
    value_wf_med_x = round4(medX(teV.map((p) => Math.abs(Math.log10(p.mcap_usd!) - Math.log10(curveWF.predict(p))))));
    value_wf_base_x = round4(medX(teV.map((p) => Math.abs(Math.log10(p.mcap_usd!) - Math.log10(p.tvl_usd * baseline(p, trV))))));
  }
  const fullCurve = fitSizeCurve(protocols);
  const value_in_sample_med_x = round4(medX(liveM.map((p) => Math.abs(Math.log10(p.mcap_usd!) - Math.log10(fullCurve.predict(p))))));

  // --- bootstrap coefficient standard errors (odds model, seeded refits) ---
  const fullOdds = fitOdds(protocols, snapshot.as_of, model);
  const bootstrap_coef_se = fullOdds.featureNames.map((name, j) => {
    const vals = coefSamples.map((w) => w[j]);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    const se = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length);
    return { name, coef: round4(fullOdds.weights[j]), se: round4(se) };
  });

  return {
    odds_cv,
    odds_loco,
    odds_holdout,
    odds_walkforward,
    odds_base_brier: round4(baseBrier),
    value_cv_med_x,
    value_cv_base_x,
    value_wf_med_x,
    value_wf_base_x,
    value_slope: round4(fullCurve.slope),
    value_n_fit: fullCurve.n_fit,
    value_in_sample_med_x,
    bootstrap_refits: coefSamples.length,
    bootstrap_coef_se,
  };
}

/**
 * The protocols the board ranks, strongest first, with ranks 1..n.
 * `sizeCurve` and `odds` are the full-data fits; `rankRanges` maps each slug to
 * its bootstrap rank range (10th-90th percentile over the shared refits).
 */
export function buildBoard(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
  sizeCurve: SizeCurve = fitSizeCurve(snapshot.protocols),
  odds: OddsModel = fitOdds(snapshot.protocols, snapshot.as_of, model),
  rankRanges: Map<string, { lo: number; hi: number }> = new Map(),
): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => {
    const v = scoreProtocol(p, snapshot.as_of, sizeCurve, odds, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const rankRange = (slug: string): { lo: number; hi: number } => rankRanges.get(slug) ?? { lo: 0, hi: 0 };

  return scored.map((s, i) => {
    const rr = rankRange(s.p.slug);
    const verdict = farmVerdict(s.p, s.age, s.odds12m, s.valueIfLaunched, model);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token' as const,
      age_days: s.age,
      implied_value_usd: s.implied,
      value_if_launched_usd: s.valueIfLaunched,
      launch_odds_12m: s.odds12m,
      rank_lo: rr.lo,
      rank_hi: rr.hi,
      farm_verdict: verdict,
      model: {
        multiple: s.multiple,
        comparables: s.comparables,
        growth_pct: s.growthPct,
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        age_days: s.age,
        size_curve_slope: round4(sizeCurve.slope),
        size_curve_intercept: round4(s.sizeIntercept),
      },
      farm_steps: farmSteps(s.p, s.age).map(stepText),
    };
  });
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    value_if_launched_usd: row.value_if_launched_usd,
    launch_odds_12m: row.launch_odds_12m,
    rank_lo: row.rank_lo,
    rank_hi: row.rank_hi,
    farm_verdict: row.farm_verdict,
    multiple: row.model.multiple,
    comparables: row.model.comparables,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    watchlist: watchlist.has(row.slug),
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): BuiltBoard {
  const sizeCurve = fitSizeCurve(snapshot.protocols);
  const odds = fitOdds(snapshot.protocols, snapshot.as_of, model);
  const live = liveRows(snapshot);
  const watch = new Set(snapshot.watchlist);

  // One shared bootstrap (seeded, deterministic): refit the odds model on 200
  // resamples of the 758 protocols. Each refit yields the odds-model weights
  // (for coefficient standard errors) and a re-ranking of the board (for each
  // row's rank range). The refits run once and feed both uses.
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const chosenList = [...chosen.values()];
  const rng = mulberry32(20261114);
  const coefSamples: number[][] = [];
  const rankSamples = new Map<string, number[]>();
  for (const p of chosenList) rankSamples.set(p.slug, []);
  for (let b = 0; b < model.bootstrap_refits; b++) {
    const sample: SnapshotProtocol[] = [];
    for (let i = 0; i < snapshot.protocols.length; i++) sample.push(snapshot.protocols[Math.floor(rng() * snapshot.protocols.length)]);
    const oddsB = fitOdds(sample, snapshot.as_of, model);
    coefSamples.push(oddsB.weights);
    const re = chosenList
      .map((p) => ({ slug: p.slug, implied: scoreProtocol(p, snapshot.as_of, sizeCurve, oddsB, model).implied }))
      .sort((a, b2) => b2.implied - a.implied || (a.slug < b2.slug ? -1 : 1));
    re.forEach((r, i) => rankSamples.get(r.slug)!.push(i + 1));
  }
  const rankRanges = new Map<string, { lo: number; hi: number }>();
  for (const [slug, arr] of rankSamples) {
    const sorted = [...arr].sort((a, b) => a - b);
    rankRanges.set(slug, { lo: sorted[Math.floor(sorted.length * 0.1)], hi: sorted[Math.floor(sorted.length * 0.9)] });
  }

  const board = buildBoard(snapshot, model, sizeCurve, odds, rankRanges);
  const early = board.filter((r) => !watch.has(r.slug)).length;
  const validation = validateModel(snapshot, model, coefSamples);
  // Accountability: every protocol is ranked, live, or excluded with a named reason.
  const rankedSlugs = new Set(board.map((r) => r.slug));
  const liveTotal = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  const excluded: SnapshotProtocol[] = snapshot.protocols.filter((p) => isPreToken(p) && !rankedSlugs.has(p.slug));
  const reasonCounts = new Map<string, number>();
  for (const p of excluded) {
    const r = exclusionReason(p) ?? 'other';
    reasonCounts.set(r, (reasonCounts.get(r) ?? 0) + 1);
  }
  const accountability: Accountability = {
    total: snapshot.protocols.length,
    ranked: board.length,
    live_total: liveTotal,
    live_shown: live.length,
    excluded_pre_token: excluded.length,
    excluded_by_reason: [...reasonCounts.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
  };
  // Category display: effective multiple at $100M TVL from the size-curve,
  // plus how many live protocols back each category's intercept.
  const liveM = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const catLive = new Map<string, number>();
  for (const p of liveM) catLive.set(p.category ?? '', (catLive.get(p.category ?? '') ?? 0) + 1);
  const categories = [...new Set(board.map((r) => r.category ?? ''))]
    .map((name) => {
      const probe: SnapshotProtocol = { slug: '', name: '', category: name === '' ? null : name, chains: [], tvl_usd: 100_000_000, change_7d: null, mcap_usd: null, listed_at: null, gecko_id: null, symbol: null };
      const base = sizeCurve.predict(probe);
      return { name, multiple: round4(base / 100_000_000), comparables: catLive.get(name) ?? 0 };
    })
    .sort((a, b) => b.comparables - a.comparables || (a.name < b.name ? -1 : 1));
  const comparables_by_category = [...new Set(board.map((r) => r.category ?? ''))]
    .map((category) => ({ category, rows: comparablesFor(snapshot, category === '' ? null : category).slice(0, 5) }))
    .sort((a, b) => (a.category < b.category ? -1 : 1));
  const globalProbe: SnapshotProtocol = { slug: '', name: '', category: null, chains: [], tvl_usd: 100_000_000, change_7d: null, mcap_usd: null, listed_at: null, gecko_id: null, symbol: null };
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    global_multiple: round4(sizeCurve.predict(globalProbe) / 100_000_000),
    categories,
    comparables_by_category,
    rows: board.map((r) => radarRow(r, watch)),
    live,
    validation,
    accountability,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (!(r.launch_odds_12m >= 0 && r.launch_odds_12m <= 1)) return `${r.slug} has launch odds ${r.launch_odds_12m}`;
    if (!(r.value_if_launched_usd >= r.implied_value_usd)) return `${r.slug} has value-if-launched below its expected value`;
    if (!(r.rank_lo <= r.rank && r.rank <= r.rank_hi)) return `${r.slug} has a bootstrap rank range that excludes its own rank`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
