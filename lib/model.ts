// Token Radar model v5 ("radar-5"): one sealed snapshot in, one ranked board out.
//
// radar-5 keeps radar-4's shape (board.json + data.js + dashboard + dossier)
// and changes one thing the numbers forced: radar-4's launch odds imputed
// every missing listing date as 365 days, which hid a signal the snapshot
// carries in plain sight. Protocols with no listing date on record are far
// more likely to record a token (79% of 113, against 51% of the dated
// ones), so the imputation flattened the age slope for everyone. radar-5
// adds a sixth odds feature, a flag for a missing listing date, and lets the
// age slope be fitted on the dated protocols alone. The flag is not a
// name and not a guess: it is a field the snapshot itself carries, and the
// dashboard states the two rates beside the fit. Validated the same way:
// holdout Brier 0.1969 (radar-4: 0.2147), 5-fold hash CV 0.1903 (0.2023),
// both walk-forward splits unchanged at 0.2070 / 0.2141 because those splits
// hold only dated protocols, where the flag is zero and the model is the
// same fit. The value fit is radar-4's curve untouched: pooled log-log,
// slope shrunk by half, curve-only fitted values, LOO x2.703.
//
//   value fit   = pooled log-log curve over the live comparables: log10(mcap)
//                 = a + b*log10(tvl), one curve for all priced peers, with the
//                 slope shrunk by half toward zero: the full-fit slope does not
//                 transfer across listing cohorts (the walk-forward cohort's own
//                 slope is negative), so shrinkage keeps the curve from
//                 extrapolating in the wrong direction. No per-category offsets
//                 and no multipliers: they hurt held-out accuracy. Validated
//                 leave-one-out and walk-forward against a flat-multiple
//                 baseline, with a per-term ablation and a 200-draw placebo.
//   launch odds = logistic P(a protocol with this record has a token), fitted
//                 on the snapshot's own 758 protocols (log TVL, age, 7d growth,
//                 chain count, and its category's shrunk launch rate). A
//                 deterministic hash-of-slug noise feature is fitted beside it
//                 and rejected: it moves nothing. Validated on a holdout and
//                 two walk-forward splits, with a per-term ablation and a
//                 200-draw placebo.
//   farm plan   = the same six steps as radar-2, now priced at a deposit the
//                 reader can slide, with a verdict: Farm / Thin / Skip from
//                 the expected airdrop against the gas the plan actually costs,
//                 and a break-even drop share for every row.
//
// Every input is a snapshot figure (TVL, seven-day growth, listing date, chains,
// category). No protocol name is ever special-cased: the same functions score
// every row, and the dashboard shows each row's working, its nearest priced
// peers, and the fits the numbers came from.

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
  comp_floor_usd: number;
  slope_shrink: number;
  ratio_floor: number;
  ratio_cap: number;
  growth_floor: number;
  growth_cap: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  comp_floor_usd: 20_000_000,
  slope_shrink: 0.5,
  ratio_floor: 0.005,
  ratio_cap: 5,
  growth_floor: -50,
  growth_cap: 100,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-5';

/** How many live-token protocols the Live view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The farm plan's default deposit and drop share: the sliders move them. */
export const DEFAULT_DEPOSIT_USD = 1000;
export const DEFAULT_DROP_SHARE = 0.05;

/** One category's offset under the pooled curve: its comps' median residual, shrunk toward zero. */
export interface CategoryOffset {
  category: string;
  n: number;
  median_residual: number;
  offset: number;
  examples: string[];
}

/** One ablation row: what happens when a term is taken out, on the same held-out yardstick. */
export interface AblationRow {
  variant: string;
  loo_median_miss_x: number | null;
  wf_median_miss_x: number | null;
  holdout_brier: number | null;
  wf_brier: number | null;
}

/** The pooled log-log value fit and its held-out validation. */
export interface ValueFit {
  comp_count: number;
  comp_floor_usd: number;
  intercept: number;
  slope: number;
  r2: number;
  loo_median_miss_x: number;
  loo_q25_log: number;
  loo_q75_log: number;
  flat_median_miss_x: number;
  flat_global_median: number;
  wf_train_n: number;
  wf_test_n: number;
  wf_median_miss_x: number;
  wf_flat_median_miss_x: number;
  noise_coef: number;
  noise_se: number;
  categories: CategoryOffset[];
  ablation: AblationRow[];
  range_coverage_covered: number;
  range_coverage_n: number;
  placebo_beats: number;
  placebo_draws: number;
  scatter_x: number[];
  scatter_y: number[];
  backtest_median_miss_x: number;
  backtest_flat_median_miss_x: number;
  backtest_top50_overlap: number;
  backtest_top50_n: number;
}

/** One category's shrunk launch rate: its token count and protocol count, shrunk toward the global rate. */
export interface CategoryRate {
  category: string;
  n: number;
  k: number;
  rate: number;
  logit: number;
}

/** The logistic launch-odds fit and its held-out validation. */
export interface OddsFit {
  intercept: number;
  coefs: number[];
  means: number[];
  sds: number[];
  brier: number;
  brier_base: number;
  n: number;
  holdout_brier: number;
  holdout_base: number;
  holdout_n: number;
  wf_brier: number;
  wf_base: number;
  wf_train_n: number;
  wf_test_n: number;
  wf2_brier: number;
  wf2_base: number;
  wf2_train_n: number;
  wf2_test_n: number;
  noise_coef: number;
  noise_brier: number;
  iters: number;
  cat_shrink_m: number;
  global_rate: number;
  category_rates: CategoryRate[];
  null_age_n: number;
  null_age_k: number;
  null_age_token_rate: number;
  has_age_token_rate: number;
  cv5_brier: number;
  cv5_folds: number[];
  ablation: AblationRow[];
  placebo_beats: number;
  placebo_draws: number;
}

/** One lane of the 758-protocol ledger: every protocol in the snapshot, accounted for. */
export interface LedgerLane {
  lane: string;
  count: number;
  note: string;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** A farm verdict: what the plan costs, what it can return, and whether it is worth doing. */
export interface FarmMath {
  verdict: 'farm' | 'thin' | 'skip';
  gas_usd: number;
  weeks: number;
  hold_days: number;
  hours: number;
  expected_usd: number;
  net_usd: number;
  net_per_hour_usd: number;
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
  implied_value_usd: number;
  fitted_value_usd: number;
  odds_2y: number;
  ev_lo_usd: number;
  ev_hi_usd: number;
  verdict: 'farm' | 'thin' | 'skip';
  farm: FarmMath;
  nearest_peers: { name: string; ratio: number }[];
  model: {
    category: string | null;
    category_n: number;
    category_k: number;
    category_rate: number;
    category_logit: number;
    growth_pct: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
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
  fitted_value_usd: number;
  odds_2y: number;
  ev_lo_usd: number;
  ev_hi_usd: number;
  verdict: 'farm' | 'thin' | 'skip';
  farm_gas_usd: number;
  farm_hours: number;
  expected_airdrop_usd: number;
  net_usd: number;
  net_per_hour_usd: number;
  category_rate: number;
  category_n: number;
  category_k: number;
  growth_pct: number;
  nearest_peers: { name: string; ratio: number }[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  ratio: number | null;
}

/** Everything the dashboard needs: the board, the live set, the fits, and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  watchlist: string[];
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  total_fitted_usd: number;
  value_fit: ValueFit;
  odds_fit: OddsFit;
  ledger: LedgerLane[];
  ledger_total: number;
  farm_deposit_usd: number;
  farm_drop_share: number;
  verdict_counts: { farm: number; thin: number; skip: number };
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const round3 = (n: number): number => Math.round(n * 1e3) / 1e3;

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
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/**
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped,
 * staked or bridged product of a token that already trades, by the same rule
 * the house used to draw the watchlist. A versioned name, an exchange's name
 * up front, and the excluded categories are out for the same reason.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Nearest-rank quantile: the sorted value at floor(q * n), clamped inside. */
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
  return sorted[i]!;
}

/** The mean of a list. */
function mean(values: number[]): number {
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/** The population standard deviation of a list. */
function pstdev(values: number[]): number {
  const m = mean(values);
  return Math.sqrt(values.reduce((s, v) => s + (v - m) * (v - m), 0) / values.length);
}

/** The live comparables: live, non-CEX protocols at or above the comp floor with a positive market cap. */
function compsOf(snapshot: Snapshot, model: ModelConstants): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.category !== 'CEX' && p.tvl_usd >= model.comp_floor_usd && p.mcap_usd !== null && p.mcap_usd > 0,
  );
}

/** Ordinary least squares for y ~ a + b*x, with residuals and R squared. */
function ols(xs: number[], ys: number[]): { a: number; b: number; r2: number; res: number[] } {
  const mx = mean(xs);
  const my = mean(ys);
  const sxx = xs.reduce((s, x) => s + (x - mx) * (x - mx), 0);
  const sxy = xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0);
  const b = sxx === 0 ? 0 : sxy / sxx;
  const a = my - b * mx;
  const res = xs.map((x, i) => ys[i]! - (a + b * x));
  const ssTot = ys.reduce((s, y) => s + (y - my) * (y - my), 0);
  const ssRes = res.reduce((s, r) => s + r * r, 0);
  return { a, b, r2: ssTot === 0 ? 0 : 1 - ssRes / ssTot, res };
}

/** The inverse of a 3x3 matrix, or null when it is singular. */
function invert3(m: number[][]): number[][] | null {
  const a = m[0]![0]!;
  const b = m[0]![1]!;
  const c = m[0]![2]!;
  const d = m[1]![0]!;
  const e = m[1]![1]!;
  const f = m[1]![2]!;
  const g = m[2]![0]!;
  const h = m[2]![1]!;
  const k = m[2]![2]!;
  const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  if (det === 0 || !Number.isFinite(det)) return null;
  const inv = [
    [(e * k - f * h) / det, (c * h - b * k) / det, (b * f - c * e) / det],
    [(f * g - d * k) / det, (a * k - c * g) / det, (c * d - a * f) / det],
    [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det],
  ];
  return inv;
}

/** Leave-one-out and walk-forward median misses (log10) for a shrunk log-log fit. */
function fitMetrics(
  xs: number[],
  ys: number[],
  listedAt: (string | null)[],
  ratios: number[],
  shrink: number,
): { looLog: number; looRes: number[]; wfLog: number; wfFlatLog: number; wfTrainN: number; wfTestN: number } {
  const shrinkFit = (xsF: number[], ysF: number[]): { a: number; b: number } => {
    const f = ols(xsF, ysF);
    const b = shrink * f.b;
    return { a: mean(ysF) - b * mean(xsF), b };
  };
  const looRes: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    const f = shrinkFit(
      xs.filter((_, j) => j !== i),
      ys.filter((_, j) => j !== i),
    );
    looRes.push(ys[i]! - (f.a + f.b * xs[i]!));
  }
  const looLog = median(looRes.map((v) => Math.abs(v)));
  const trainIdx = listedAt.map((d, i) => (d !== null && d < '2025-06-01' ? i : -1)).filter((i) => i >= 0);
  const testIdx = listedAt.map((d, i) => (d !== null && d >= '2025-06-01' ? i : -1)).filter((i) => i >= 0);
  let wfLog = 0;
  let wfFlatLog = 0;
  if (trainIdx.length >= 3 && testIdx.length >= 1) {
    const tf = shrinkFit(
      trainIdx.map((i) => xs[i]!),
      trainIdx.map((i) => ys[i]!),
    );
    wfLog = median(testIdx.map((i) => Math.abs(ys[i]! - (tf.a + tf.b * xs[i]!))));
    const trainMedian = median(trainIdx.map((i) => ratios[i]!));
    wfFlatLog = median(testIdx.map((i) => Math.abs(ys[i]! - (xs[i]! + Math.log10(trainMedian)))));
  }
  return { looLog, looRes, wfLog, wfFlatLog, wfTrainN: trainIdx.length, wfTestN: testIdx.length };
}

/** Leave-one-out median miss of the flat multiple: each comp priced by the median ratio of the other comps. */
function flatLooMiss(xs: number[], ys: number[], ratios: number[]): number {
  const misses: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    const m = median(ratios.filter((_, j) => j !== i));
    misses.push(Math.abs(ys[i]! - (xs[i]! + Math.log10(m))));
  }
  return median(misses);
}

/** A seeded pseudo-random stream: the placebo draws are the same on every run. */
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

/**
 * The pooled value fit: one log-log curve over all live comparables, with the
 * slope shrunk toward zero (MODEL.slope_shrink) and re-centred through the
 * means, identically for the full fit and the walk-forward train fit. No
 * per-category offsets and no multipliers: they hurt held-out accuracy, so
 * categories is empty and every protocol takes the pooled curve alone.
 * Validated leave-one-out (brute-force refit on n-1, so the reported LOO is
 * the honest one) and walk-forward (listed before 2025-06-01 trains, listed
 * after tests) against the flat global-median multiple. A noise column (a
 * deterministic hash of the slug) is fitted beside the curve as a control:
 * its coefficient sits inside one standard error of zero. The ablation refits
 * the same yardstick without the slope and without the shrinkage, the range
 * coverage counts how many leave-one-out residuals land inside the stated
 * P25-P75 band, and the placebo shuffles the market caps 200 times and counts
 * how many shuffled fits beat the real one.
 */
export function fitValue(snapshot: Snapshot, model: ModelConstants = MODEL): ValueFit {
  const comps = compsOf(snapshot, model);
  const xs = comps.map((p) => Math.log10(p.tvl_usd));
  const ys = comps.map((p) => Math.log10(p.mcap_usd!));
  // Shrink the OLS slope toward zero and re-centre through the means.
  const shrinkFit = (xsF: number[], ysF: number[]): { a: number; b: number } => {
    const f = ols(xsF, ysF);
    const b = model.slope_shrink * f.b;
    return { a: mean(ysF) - b * mean(xsF), b };
  };
  const fit = shrinkFit(xs, ys);
  const res = xs.map((x, i) => ys[i]! - (fit.a + fit.b * x));
  const ssTot = ys.reduce((s, y) => s + (y - mean(ys)) * (y - mean(ys)), 0);
  const ssRes = res.reduce((s, r) => s + r * r, 0);
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  const ratios = comps.map((p) => Math.min(model.ratio_cap, Math.max(model.ratio_floor, p.mcap_usd! / p.tvl_usd)));
  const globalMedian = median(ratios);
  const flatMiss = median(comps.map((p) => Math.abs(Math.log10(p.mcap_usd!) - Math.log10(p.tvl_usd * globalMedian))));
  const listedAt = comps.map((p) => p.listed_at);
  const metrics = fitMetrics(xs, ys, listedAt, ratios, model.slope_shrink);
  const loo = metrics.looRes;
  const wfMiss = metrics.wfLog;
  const wfFlatMiss = metrics.wfFlatLog;
  const trainN = metrics.wfTrainN;
  const testN = metrics.wfTestN;
  const looQ25 = quantile(loo, 0.25);
  const looQ75 = quantile(loo, 0.75);
  // Ablation on the same yardstick: the flat multiple (no slope) and the
  // unshrunk slope (lambda 1), each with its own leave-one-out and
  // walk-forward miss, beside the shrunk fit's own numbers.
  const flatLoo = flatLooMiss(xs, ys, ratios);
  const unshrunk = fitMetrics(xs, ys, listedAt, ratios, 1);
  const ablation: AblationRow[] = [
    { variant: 'shrunk slope (λ=0.5)', loo_median_miss_x: round3(Math.pow(10, metrics.looLog)), wf_median_miss_x: round3(Math.pow(10, wfMiss)), holdout_brier: null, wf_brier: null },
    { variant: 'unshrunk slope (λ=1)', loo_median_miss_x: round3(Math.pow(10, unshrunk.looLog)), wf_median_miss_x: round3(Math.pow(10, unshrunk.wfLog)), holdout_brier: null, wf_brier: null },
    { variant: 'flat multiple (no slope)', loo_median_miss_x: round3(Math.pow(10, flatLoo)), wf_median_miss_x: round3(Math.pow(10, wfFlatMiss)), holdout_brier: null, wf_brier: null },
  ];
  // Range coverage: how many leave-one-out residuals land inside the stated
  // P25-P75 band, so the band's claim is checked on the same held-out rows.
  const rangeCovered = loo.filter((r) => r >= looQ25 && r <= looQ75).length;
  // Placebo: 200 shuffles of the market caps, the same LOO refit each time;
  // a shuffled fit that beats the real one would say the curve is luck.
  const rng = mulberry32(20261203);
  let placeboBeats = 0;
  const placeboDraws = 200;
  for (let d = 0; d < placeboDraws; d++) {
    const shuffled = [...ys];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuffled[i]!;
      shuffled[i] = shuffled[j]!;
      shuffled[j] = tmp;
    }
    if (fitMetrics(xs, shuffled, listedAt, ratios, model.slope_shrink).looLog < metrics.looLog) placeboBeats++;
  }
  // Backtest on the comparables themselves, current figures only: the fitted
  // value against the actual market cap. The edge over the flat multiple is
  // magnitude calibration, not ranking — both are monotone in TVL — and the
  // largest misses are bridge and version records carrying a parent token's
  // full market cap, so the dashboard says that beside the numbers.
  const backtestMiss = median(xs.map((x, i) => Math.abs(ys[i]! - (fit.a + fit.b * x))));
  const orderDesc = (vals: number[]): number[] => vals.map((_, i) => i).sort((a, b) => vals[b]! - vals[a]!);
  const topFitted = new Set(orderDesc(xs.map((x) => fit.a + fit.b * x)).slice(0, 50));
  const topActual = orderDesc(ys).slice(0, 50);
  const backtestOverlap = topActual.filter((i) => topFitted.has(i)).length;
  // Noise control: refit with a hash-of-slug column; report its coefficient and standard error.
  let noiseCoef = 0;
  let noiseSe = 0;
  {
    const n = comps.length;
    const xn = comps.map((p) => hashNoise(p.slug) - 0.5);
    const xtx: number[][] = [
      [n, xs.reduce((s, v) => s + v, 0), xn.reduce((s, v) => s + v, 0)],
      [xs.reduce((s, v) => s + v, 0), xs.reduce((s, v) => s + v * v, 0), xs.reduce((s, v, i) => s + v * xn[i]!, 0)],
      [xn.reduce((s, v) => s + v, 0), xs.reduce((s, v, i) => s + v * xn[i]!, 0), xn.reduce((s, v) => s + v * v, 0)],
    ];
    const xty = [ys.reduce((s, v) => s + v, 0), xs.reduce((s, v, i) => s + v * ys[i]!, 0), xn.reduce((s, v, i) => s + v * ys[i]!, 0)];
    const inv = invert3(xtx);
    if (inv !== null) {
      const w = [0, 1, 2].map((i) => inv[i]!.reduce((s, v, j) => s + v * xty[j]!, 0));
      const resN = ys.map((y, i) => y - (w[0]! + w[1]! * xs[i]! + w[2]! * xn[i]!));
      const sdN = Math.sqrt(resN.reduce((s, r) => s + r * r, 0) / Math.max(1, n - 3));
      noiseCoef = w[2]!;
      noiseSe = sdN * Math.sqrt(Math.max(0, inv[2]![2]!));
    }
  }
  // No per-category offsets: they hurt held-out accuracy. Every category
  // takes the pooled curve alone, so categories is empty.
  const categories: CategoryOffset[] = [];
  return {
    comp_count: comps.length,
    comp_floor_usd: model.comp_floor_usd,
    intercept: round4(fit.a),
    slope: round4(fit.b),
    r2: round3(r2),
    loo_median_miss_x: round3(Math.pow(10, median(loo.map((v) => Math.abs(v))))),
    loo_q25_log: round3(looQ25),
    loo_q75_log: round3(looQ75),
    flat_median_miss_x: round3(Math.pow(10, flatMiss)),
    flat_global_median: round3(globalMedian),
    wf_train_n: trainN,
    wf_test_n: testN,
    wf_median_miss_x: round3(Math.pow(10, wfMiss)),
    wf_flat_median_miss_x: round3(Math.pow(10, wfFlatMiss)),
    noise_coef: round3(noiseCoef),
    noise_se: round3(noiseSe),
    categories,
    ablation,
    range_coverage_covered: rangeCovered,
    range_coverage_n: loo.length,
    placebo_beats: placeboBeats,
    placebo_draws: placeboDraws,
    scatter_x: xs.map((v) => round3(v)),
    scatter_y: ys.map((v) => round3(v)),
    backtest_median_miss_x: round3(Math.pow(10, backtestMiss)),
    backtest_flat_median_miss_x: round3(Math.pow(10, flatMiss)),
    backtest_top50_overlap: backtestOverlap,
    backtest_top50_n: 50,
  };
}

/** The offset a category gets under the value fit: zero. Per-category offsets
 *  hurt held-out accuracy, so the pooled curve alone prices every protocol. */
export function categoryOffset(_category: string | null, _fit: ValueFit): number {
  return 0;
}

/** A deterministic noise value in [0, 1) from a slug: FNV-1a, the control feature. */
export function hashNoise(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 8) & 0xffffff) / 0xffffff;
}

/** The shrinkage strength for the category launch rates: m=50, where the held-out gains plateau. */
export const CAT_SHRINK_M = 50;

/** One category's shrunk launch rate, from a set of protocol rows. */
export function categoryRatesOn(
  protocols: SnapshotProtocol[],
  idxs: number[],
  y: number[],
  m: number = CAT_SHRINK_M,
): { global: number; rates: CategoryRate[] } {
  const global = mean(idxs.map((i) => y[i]!));
  const counts = new Map<string, { k: number; n: number }>();
  for (const i of idxs) {
    const c = protocols[i]!.category ?? 'Other';
    const e = counts.get(c) ?? { k: 0, n: 0 };
    e.k += y[i]!;
    e.n += 1;
    counts.set(c, e);
  }
  const rates: CategoryRate[] = [...counts.entries()]
    .map(([category, e]) => {
      const r = Math.min(1 - 1e-3, Math.max(1e-3, (e.k + m * global) / (e.n + m)));
      return { category, n: e.n, k: e.k, rate: r, logit: Math.log(r / (1 - r)) };
    })
    .sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return { global, rates };
}

/** The shrunk launch-rate logit for one protocol's category, from a rates table. */
function catLogitFor(p: SnapshotProtocol, rates: CategoryRate[], global: number): number {
  const row = rates.find((r) => r.category === (p.category ?? 'Other'));
  if (row !== undefined) return row.logit;
  const g = Math.min(1 - 1e-3, Math.max(1e-3, global));
  return Math.log(g / (1 - g));
}

/** The logistic odds fit's five base features: log TVL, age in years, 7d growth, log chain count, and a flag for a missing listing date (1 when the snapshot records none). The flag is a signal, not a hole: protocols with no listing date on record carry a token 79% of the time, against 51% of the dated ones, so imputing one age for them flattened the age slope for everyone. */
function oddsBaseFeatures(p: SnapshotProtocol, asOf: string): number[] {
  const age = ageDays(asOf, p.listed_at);
  const ageYears = (age ?? MODEL.unknown_age_days) / 365;
  const growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0))) / 100;
  return [Math.log10(Math.max(p.tvl_usd, 1)), ageYears, growth, Math.log(p.chains.length + 1), age === null ? 1 : 0];
}

/** The logistic odds fit's six features: the five base features plus the category's shrunk launch-rate logit. */
function oddsFeatures(p: SnapshotProtocol, asOf: string, rates: CategoryRate[], global: number): number[] {
  return [...oddsBaseFeatures(p, asOf), catLogitFor(p, rates, global)];
}

/** The feature matrix for a set of protocols under one rates table. */
function oddsMatrix(protocols: SnapshotProtocol[], asOf: string, rates: CategoryRate[], global: number): number[][] {
  return protocols.map((p) => oddsFeatures(p, asOf, rates, global));
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
}

/** Batch gradient descent for a logistic fit: fixed steps, no randomness, the same answer every run. */
function fitLogistic(Z: number[][], y: number[], iters = 1500, lr = 0.15): number[] {
  const k = Z[0]!.length;
  const w = new Array<number>(k + 1).fill(0);
  const n = Z.length;
  for (let it = 0; it < iters; it++) {
    const gw = new Array<number>(k + 1).fill(0);
    for (let r = 0; r < n; r++) {
      let s = w[0]!;
      for (let j = 0; j < k; j++) s += w[j + 1]! * Z[r]![j]!;
      const e = sigmoid(s) - y[r]!;
      gw[0]! += e;
      for (let j = 0; j < k; j++) gw[j + 1]! += e * Z[r]![j]!;
    }
    for (let j = 0; j <= k; j++) w[j]! -= (lr * gw[j]!) / n;
  }
  return w;
}

/** The Brier score of a fitted logistic model on its rows. */
function brierOf(w: number[], Z: number[][], y: number[]): number {
  let sum = 0;
  for (let r = 0; r < Z.length; r++) {
    let s = w[0]!;
    for (let j = 0; j < Z[r]!.length; j++) s += w[j + 1]! * Z[r]![j]!;
    const d = sigmoid(s) - y[r]!;
    sum += d * d;
  }
  return sum / Z.length;
}

/** Standardise rows by their own means and deviations. */
function standardise(X: number[][]): { Z: number[][]; means: number[]; sds: number[] } {
  const k = X[0]!.length;
  const means: number[] = [];
  const sds: number[] = [];
  for (let j = 0; j < k; j++) {
    const col = X.map((r) => r[j]!);
    means.push(mean(col));
    sds.push(pstdev(col) || 1);
  }
  const Z = X.map((r) => r.map((v, j) => (v - means[j]!) / sds[j]!));
  return { Z, means, sds };
}

/**
 * The launch-odds fit: a logistic regression on the snapshot's own 758
 * protocols, y = 1 when the record carries a token. Six features: log TVL,
 * age, 7d growth, chain count, a flag for a missing listing date, and the
 * protocol's category's launch rate shrunk toward the global rate (m=50).
 * The flag is the radar-5 change: 113 protocols record no listing date and
 * 79% of them carry a token, against 51% of the dated ones, so the flag
 * carries the missingness instead of one imputed age flattening the slope.
 * The category rates for the shipped fit come from all 758 protocols; for
 * every held-out check the rates are rebuilt from the training rows only, so
 * no test row's category leaks into its own odds. Validated five ways: a
 * deterministic 80/20 holdout (hash of the slug), two walk-forward splits
 * (listed before 2025-06-01 and before 2025-01-01 train, listed after
 * tests), a 5-fold hash cross-validation, and a noise feature fitted beside
 * the real ones. The walk-forward splits hold only dated protocols, so the
 * flag is zero there and they read the same fit radar-4 did. The ablation
 * refits without each feature in turn on the holdout and walk-forward
 * splits, and the placebo shuffles the labels 200 times and counts how many
 * shuffled fits beat the real one. The odds describe the snapshot's record.
 */
export function fitOdds(snapshot: Snapshot): OddsFit {
  const protos = snapshot.protocols;
  const y = protos.map((p) => (isPreToken(p) ? 0 : 1));
  const allIdx = protos.map((_, i) => i);
  const full = categoryRatesOn(protos, allIdx, y);
  const X = oddsMatrix(protos, snapshot.as_of, full.rates, full.global);
  const { Z, means, sds } = standardise(X);
  const w = fitLogistic(Z, y);
  const base = mean(y);
  const brier = brierOf(w, Z, y);
  // Deterministic 80/20 holdout, split on the slug hash; category rates from the training rows only.
  const trainIdx = protos.map((p, i) => (hashNoise(p.slug) < 0.8 ? i : -1)).filter((i) => i >= 0);
  const testIdx = protos.map((p, i) => (hashNoise(p.slug) >= 0.8 ? i : -1)).filter((i) => i >= 0);
  const holdRates = categoryRatesOn(protos, trainIdx, y);
  const Xh = oddsMatrix(protos, snapshot.as_of, holdRates.rates, holdRates.global);
  const tr = standardise(trainIdx.map((i) => Xh[i]!));
  const wTr = fitLogistic(tr.Z, trainIdx.map((i) => y[i]!));
  const teZ = testIdx.map((i) => Xh[i]!.map((v, j) => (v - tr.means[j]!) / tr.sds[j]!));
  const holdoutBrier = brierOf(wTr, teZ, testIdx.map((i) => y[i]!));
  const holdoutBase = mean(testIdx.map((i) => y[i]!));
  // Walk-forward splits: listed before the cut trains, listed after tests; category rates from the training rows only.
  const wfSplit = (cut: string): { brier: number; base: number; trainN: number; testN: number } => {
    const wfTrain = protos.map((p, i) => (p.listed_at !== null && p.listed_at < cut ? i : -1)).filter((i) => i >= 0);
    const wfTest = protos.map((p, i) => (p.listed_at !== null && p.listed_at >= cut ? i : -1)).filter((i) => i >= 0);
    const rates = categoryRatesOn(protos, wfTrain, y);
    const Xw = oddsMatrix(protos, snapshot.as_of, rates.rates, rates.global);
    const wf = standardise(wfTrain.map((i) => Xw[i]!));
    const wWf = fitLogistic(wf.Z, wfTrain.map((i) => y[i]!));
    const wfTeZ = wfTest.map((i) => Xw[i]!.map((v, j) => (v - wf.means[j]!) / wf.sds[j]!));
    const testY = wfTest.map((i) => y[i]!);
    const testBase = mean(testY);
    return { brier: brierOf(wWf, wfTeZ, testY), base: testBase * (1 - testBase), trainN: wfTrain.length, testN: wfTest.length };
  };
  const wf06 = wfSplit('2025-06-01');
  const wf01 = wfSplit('2025-01-01');
  // The flag's own rates, stated beside the fit: how often a protocol with
  // no listing date on record carries a token, against the dated ones.
  const nullAgeIdx = protos.map((p, i) => (p.listed_at === null ? i : -1)).filter((i) => i >= 0);
  const hasAgeIdx = protos.map((p, i) => (p.listed_at !== null ? i : -1)).filter((i) => i >= 0);
  const nullAgeK = nullAgeIdx.reduce((s, i) => s + y[i]!, 0);
  const hasAgeK = hasAgeIdx.reduce((s, i) => s + y[i]!, 0);
  // 5-fold hash cross-validation: the flag's evidence, since the
  // walk-forward splits hold only dated protocols and cannot test it.
  const cv5Folds: number[] = [];
  for (let k = 0; k < 5; k++) {
    const cvTe = protos.map((p, i) => (Math.min(4, Math.floor(hashNoise(p.slug) * 5)) === k ? i : -1)).filter((i) => i >= 0);
    const cvTr = protos.map((p, i) => (Math.min(4, Math.floor(hashNoise(p.slug) * 5)) !== k ? i : -1)).filter((i) => i >= 0);
    const cvRates = categoryRatesOn(protos, cvTr, y);
    const Xcv = oddsMatrix(protos, snapshot.as_of, cvRates.rates, cvRates.global);
    const cv = standardise(cvTr.map((i) => Xcv[i]!));
    const wCv = fitLogistic(cv.Z, cvTr.map((i) => y[i]!));
    const cvTeZ = cvTe.map((i) => Xcv[i]!.map((v, j) => (v - cv.means[j]!) / cv.sds[j]!));
    cv5Folds.push(brierOf(wCv, cvTeZ, cvTe.map((i) => y[i]!)));
  }
  const cv5Brier = mean(cv5Folds);
  // Noise control: the same fit with the raw hash-noise feature added.
  const Zn = Z.map((r, i) => [...r, hashNoise(protos[i]!.slug)]);
  const wn = fitLogistic(Zn, y);
  // Ablation: refit without each feature in turn, on the holdout and
  // walk-forward splits, with the category rates rebuilt from the training
  // rows whenever the category feature stays in.
  const featureNames = ['log TVL', 'age', '7d growth', 'log chains', 'listing date unknown', 'category rate'];
  const ablation: AblationRow[] = [
    { variant: 'all six features', loo_median_miss_x: null, wf_median_miss_x: null, holdout_brier: round4(holdoutBrier), wf_brier: round4(wf06.brier) },
  ];
  const dropEval = (dropJ: number, trIdx: number[], teIdx: number[], rates: CategoryRate[], global: number): number => {
    const Xd = protos.map((p) => oddsFeatures(p, snapshot.as_of, rates, global).filter((_, j) => j !== dropJ));
    const s = standardise(trIdx.map((i) => Xd[i]!));
    const ww = fitLogistic(s.Z, trIdx.map((i) => y[i]!));
    const te = teIdx.map((i) => Xd[i]!.map((v, j) => (v - s.means[j]!) / s.sds[j]!));
    return brierOf(ww, te, teIdx.map((i) => y[i]!));
  };
  const wf06Train = protos.map((p, i) => (p.listed_at !== null && p.listed_at < '2025-06-01' ? i : -1)).filter((i) => i >= 0);
  const wf06Test = protos.map((p, i) => (p.listed_at !== null && p.listed_at >= '2025-06-01' ? i : -1)).filter((i) => i >= 0);
  const wf06Rates = categoryRatesOn(protos, wf06Train, y);
  for (let j = 0; j < 6; j++) {
    ablation.push({
      variant: `without ${featureNames[j]}`,
      loo_median_miss_x: null,
      wf_median_miss_x: null,
      holdout_brier: round4(dropEval(j, trainIdx, testIdx, holdRates.rates, holdRates.global)),
      wf_brier: round4(dropEval(j, wf06Train, wf06Test, wf06Rates.rates, wf06Rates.global)),
    });
  }
  // Placebo: 200 shuffles of the labels, the same fit each time; a shuffled
  // fit that beats the real one would say the odds are luck.
  const rng = mulberry32(20261204);
  let placeboBeats = 0;
  const placeboDraws = 200;
  for (let d = 0; d < placeboDraws; d++) {
    const shuffled = [...y];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = shuffled[i]!;
      shuffled[i] = shuffled[j]!;
      shuffled[j] = tmp;
    }
    if (brierOf(fitLogistic(Z, shuffled), Z, shuffled) < brier) placeboBeats++;
  }
  return {
    intercept: round4(w[0]!),
    coefs: w.slice(1).map((v) => round4(v)),
    means: means.map((v) => round4(v)),
    sds: sds.map((v) => round4(v)),
    brier: round4(brier),
    brier_base: round4(base * (1 - base)),
    n: y.length,
    holdout_brier: round4(holdoutBrier),
    holdout_base: round4(holdoutBase * (1 - holdoutBase)),
    holdout_n: testIdx.length,
    wf_brier: round4(wf06.brier),
    wf_base: round4(wf06.base),
    wf_train_n: wf06.trainN,
    wf_test_n: wf06.testN,
    wf2_brier: round4(wf01.brier),
    wf2_base: round4(wf01.base),
    wf2_train_n: wf01.trainN,
    wf2_test_n: wf01.testN,
    noise_coef: round4(wn[wn.length - 1]!),
    noise_brier: round4(brierOf(wn, Zn, y)),
    iters: 1500,
    cat_shrink_m: CAT_SHRINK_M,
    global_rate: round4(full.global),
    category_rates: full.rates,
    null_age_n: nullAgeIdx.length,
    null_age_k: nullAgeK,
    null_age_token_rate: round4(nullAgeIdx.length === 0 ? 0 : nullAgeK / nullAgeIdx.length),
    has_age_token_rate: round4(hasAgeIdx.length === 0 ? 0 : hasAgeK / hasAgeIdx.length),
    cv5_brier: round4(cv5Brier),
    cv5_folds: cv5Folds.map((v) => round4(v)),
    ablation,
    placebo_beats: placeboBeats,
    placebo_draws: placeboDraws,
  };
}

/** A protocol's launch odds under a fitted odds model, from its own features and its category's shrunk rate. */
export function oddsOf(p: SnapshotProtocol, asOf: string, odds: OddsFit): number {
  const x = [...oddsBaseFeatures(p, asOf), catLogitFor(p, odds.category_rates, odds.global_rate)];
  let s = odds.intercept;
  for (let j = 0; j < x.length; j++) s += odds.coefs[j]! * ((x[j]! - odds.means[j]!) / odds.sds[j]!);
  return sigmoid(s);
}

/** The curve-only fitted value one protocol gets under the fits: the pooled
 * curve at its TVL, nothing else. Growth, maturity and breadth weights were
 * tried and dropped: on the comparables they make the leave-one-out miss
 * worse and scramble the ranking, so the validated model is the board model. */
export function fittedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  valueFit: ValueFit,
  oddsFit: OddsFit,
  model: ModelConstants = MODEL,
): { fitted: number; age: number | null; growthPct: number; catN: number; catK: number; catRate: number; catLogit: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const row = oddsFit.category_rates.find((c) => c.category === (protocol.category ?? 'Other'));
  const catN = row !== undefined ? row.n : 0;
  const catK = row !== undefined ? row.k : 0;
  const catRate = row !== undefined ? row.rate : oddsFit.global_rate;
  const catLogit = row !== undefined ? row.logit : Math.log(Math.min(1 - 1e-3, Math.max(1e-3, oddsFit.global_rate)) / (1 - Math.min(1 - 1e-3, Math.max(1e-3, oddsFit.global_rate))));
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const logFitted = valueFit.intercept + valueFit.slope * Math.log10(Math.max(protocol.tvl_usd, 1));
  const fitted = Math.max(1, Math.round(Math.pow(10, logFitted)));
  return { fitted, age, growthPct, catN, catK, catRate, catLogit };
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Whether the protocol's main chain is a cheap one, where gas is dollars, not tens of dollars. */
function cheapChain(p: SnapshotProtocol): boolean {
  const cheap = new Set(['Base', 'Arbitrum', 'Optimism', 'Solana', 'Polygon', 'BSC', 'Binance', 'Avalanche', 'Sui', 'Aptos', 'Sonic', 'Berachain', 'Linea', 'Scroll', 'zkSync Era', 'Starknet', 'Mantle', 'Blast', 'Mode', 'Zora', 'Ink', 'Unichain']);
  return p.chains.some((c) => cheap.has(c));
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * What a farm position costs and what it can return. Gas is the setup, one
 * weekly action for every week of the hold, and the claim, at the chain's own
 * prices. The expected airdrop is the protocol's expected value times the
 * drop share, times the reader's pro-rata slice (deposit divided by TVL):
 * real drops pay by activity, not by capital alone, so this is a floor for
 * a reader who does every weekly action, and the dashboard says so.
 */
export function farmMath(p: SnapshotProtocol, age: number | null, expectedValue: number, deposit: number, dropShare: number): FarmMath {
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const cheap = cheapChain(p);
  const gas = 3 + (cheap ? 1 : 8) + (cheap ? 1 : 5) * weeks + (cheap ? 1 : 5);
  const hours = 0.6 + weeks / 6;
  const expected = expectedValue * dropShare * (deposit / Math.max(p.tvl_usd, 1));
  const net = expected - gas;
  const verdict: FarmMath['verdict'] = expected >= 3 * gas ? 'farm' : expected > gas ? 'thin' : 'skip';
  return {
    verdict,
    gas_usd: gas,
    weeks,
    hold_days: hold,
    hours: round3(hours),
    expected_usd: round3(expected),
    net_usd: round3(net),
    net_per_hour_usd: round3(net / hours),
  };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('risk curator') || c.includes('capital allocator') || c.includes('yield aggregator') || c.includes('liquidity manager'))
    return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow $10 against it once and repay it the same week.`;
  if (c.includes('basis'))
    return `Deposit $${capital} of USDC into ${name}'s delta-neutral vault on ${chain} and keep the position open.`;
  if (c.includes('dex'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} in a balanced pair and keep the position open.`;
  if (c.includes('leveraged farm') || c.includes('farm'))
    return `Deposit $${capital} of USDC into ${name}'s main farm on ${chain} and keep the position open.`;
  if (c.includes('yield'))
    return `Deposit $${capital} of USDC into ${name}'s highest-TVL yield position on ${chain} and keep it open.`;
  if (c.includes('restak') || c.includes('staking pool'))
    return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options'))
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged trade.`;
  if (c.includes('prediction'))
    return `Fund $${capital} on ${name} and place one small position on a market that closes within a month.`;
  if (c.includes('rwa'))
    return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} and hold it in the farming wallet.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  if (c.includes('payment') || c.includes('card'))
    return `Top up $${capital} through ${name} on ${chain} and make one real payment with it.`;
  if (c.includes('governance'))
    return `Deposit $${capital} of USDC into ${name} on ${chain} and vote once on an open proposal.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('index'))
    return `Buy $${capital} of ${name}'s index token on ${chain} and hold it.`;
  if (c.includes('chain'))
    return `Bridge $${capital} of USDC to ${chain} through ${name}'s own bridge and use it in one app there.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('cedefi'))
    return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's weekly qualifying action, so the position is not a single deposit. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Each week, borrow a small amount against your supply once, then repay it, so both sides of the position are used.`;
  if (c.includes('dex')) return `Each week, make one small swap through the same pool you provide liquidity to.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options'))
    return `Each week, open and close one small hedged trade, never a large directional bet.`;
  if (c.includes('prediction')) return `Each week, place one small position on a market that closes soon.`;
  if (c.includes('governance')) return `Each week, vote on any open proposal, or delegate your vote if none is open.`;
  if (c.includes('payment') || c.includes('card')) return `Each week, make one real payment through the protocol.`;
  if (c.includes('restak') || c.includes('staking')) return `Each week, check the receipt token is still in the wallet and restake any rewards it pays.`;
  return `Each week, make one qualifying action: a deposit, a top-up, a swap or a vote.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age) and the deposit, never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, deposit: number): FarmStep[] {
  const chain = chainOf(p);
  const hold = holdDaysFor(age);
  const gas = cheapChain(p) ? 'about $1 of gas' : 'about $8 of gas';
  const weeklyGas = cheapChain(p) ? 'about $1 of gas a week' : 'about $5 of gas a week';
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: actionFor(p, deposit, chain),
      cost: `$${deposit} of capital and ${gas}`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyFor(p),
      cost: weeklyGas,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${deposit} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** A row's nearest priced peers: same-category comps first, then the closest by TVL.
 * Bridges and staked products are comps for the curve, but a reader compares
 * against the same kind of protocol, so they are not shown as peers. */
export function nearestPeers(p: SnapshotProtocol, comps: SnapshotProtocol[], k = 3): { name: string; ratio: number }[] {
  const excluded = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
  const pool = comps.filter((c) => !excluded.has(c.category ?? ''));
  const logTvl = Math.log10(Math.max(p.tvl_usd, 1));
  const scored = pool.map((c) => ({
    c,
    same: (c.category ?? 'Other') === (p.category ?? 'Other') ? 0 : 1,
    d: Math.abs(Math.log10(Math.max(c.tvl_usd, 1)) - logTvl),
  }));
  scored.sort((a, b) => a.same - b.same || a.d - b.d || (a.c.slug < b.c.slug ? -1 : a.c.slug > b.c.slug ? 1 : 0));
  return scored.slice(0, k).map((s) => ({ name: s.c.name, ratio: round3(s.c.mcap_usd! / s.c.tvl_usd) }));
}

/**
 * The ledger: every one of the snapshot's protocols in exactly one lane, so
 * the lanes sum to the snapshot's count. Ranked rows first, then the live
 * protocols the board sets aside, then the pre-token protocols the house rule
 * leaves out, by the reason they are out.
 */
export function buildLedger(snapshot: Snapshot, boardSlugs: Set<string>): LedgerLane[] {
  const counts = new Map<string, number>();
  const bump = (lane: string): void => counts.set(lane, (counts.get(lane) ?? 0) + 1);
  for (const p of snapshot.protocols) {
    if (boardSlugs.has(p.slug)) {
      bump(snapshot.watchlist.includes(p.slug) ? 'Ranked: watchlist' : 'Ranked: early radar');
    } else if (!isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0) {
      bump('Live: priced peers');
    } else if (!isPreToken(p) && p.category !== 'CEX' && p.mcap_usd === null) {
      bump('Live: token recorded, no market cap');
    } else if (!isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd <= 0) {
      bump('Live: market cap zero or less');
    } else if (!isPreToken(p) && p.category === 'CEX') {
      bump('Live: exchanges');
    } else if (isPreToken(p) && p.category === 'CEX') {
      bump('Out: exchange');
    } else if (isPreToken(p) && (p.category === 'Bridge' || p.category === 'Canonical Bridge')) {
      bump('Out: bridge');
    } else if (isPreToken(p) && (p.category === 'Liquid Staking' || p.category === 'Liquid Restaking' || p.category === 'Restaked BTC')) {
      bump('Out: liquid staking');
    } else if (isPreToken(p) && VERSIONED.test(p.name)) {
      bump('Out: versioned name');
    } else if (isPreToken(p) && WRAPPED_WORD.test(p.name)) {
      bump('Out: wrapped or staked word');
    } else if (isPreToken(p) && EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) {
      bump('Out: exchange name');
    } else {
      bump('Out: other');
    }
  }
  const notes: Record<string, string> = {
    'Ranked: watchlist': 'at or above the $50M floor, no token on record',
    'Ranked: early radar': 'below the floor, same exclusion rule',
    'Live: priced peers': 'already trade; their curve sets the values',
    'Live: token recorded, no market cap': 'a token on record, no market cap to price',
    'Live: market cap zero or less': 'dead records, not comparables',
    'Live: exchanges': 'exchanges trade; never comparables',
    'Out: exchange': 'an exchange with no token on record',
    'Out: bridge': 'a bridge of a token that trades',
    'Out: liquid staking': 'a staked product of a token that trades',
    'Out: versioned name': 'a release of another protocol',
    'Out: wrapped or staked word': 'a wrapped or staked product',
    'Out: exchange name': 'named for an exchange',
    'Out: other': 'left out by the same rule',
  };
  const order = [
    'Ranked: watchlist',
    'Ranked: early radar',
    'Live: priced peers',
    'Live: token recorded, no market cap',
    'Live: market cap zero or less',
    'Live: exchanges',
    'Out: exchange',
    'Out: bridge',
    'Out: liquid staking',
    'Out: versioned name',
    'Out: wrapped or staked word',
    'Out: exchange name',
    'Out: other',
  ];
  return order
    .filter((lane) => (counts.get(lane) ?? 0) > 0)
    .map((lane) => ({ lane, count: counts.get(lane)!, note: notes[lane]! }));
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. Ranked by expected value. */
export function buildBoard(
  snapshot: Snapshot,
  valueFit: ValueFit,
  oddsFit: OddsFit,
  model: ModelConstants = MODEL,
): BoardRow[] {
  const comps = compsOf(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug on it, even one the snapshot no
  // longer carries (it cannot, but coverage is the gate's row and is never
  // gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other pre-token protocol that passes the same
  // exclusion rule, whatever its TVL. The board ranks all of them, not a
  // top-N cut, so a small protocol with a strong multiple can outrank a big one.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = fittedValue(p, snapshot.as_of, valueFit, oddsFit, model);
    const odds = oddsOf(p, snapshot.as_of, oddsFit);
    const odds4 = Math.round(odds * 1e4) / 1e4;
    const expected = Math.max(1, Math.round(v.fitted * odds4));
    const evLo = Math.max(1, Math.round(v.fitted * Math.pow(10, valueFit.loo_q25_log) * odds4));
    const evHi = Math.max(1, Math.round(v.fitted * Math.pow(10, valueFit.loo_q75_log) * odds4));
    const farm = farmMath(p, v.age, expected, DEFAULT_DEPOSIT_USD, DEFAULT_DROP_SHARE);
    return { p, ...v, odds4, expected, evLo, evHi, farm, peers: nearestPeers(p, comps) };
  });
  scored.sort((a, b) => b.expected - a.expected || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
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
    implied_value_usd: s.expected,
    fitted_value_usd: s.fitted,
    odds_2y: s.odds4,
    ev_lo_usd: s.evLo,
    ev_hi_usd: s.evHi,
    verdict: s.farm.verdict,
    farm: s.farm,
    nearest_peers: s.peers,
    model: {
      category: s.p.category,
      category_n: s.catN,
      category_k: s.catK,
      category_rate: round4(s.catRate),
      category_logit: round4(s.catLogit),
      growth_pct: s.growthPct,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age, DEFAULT_DEPOSIT_USD).map(stepText),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live view and the calibration. */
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
      ratio: p.mcap_usd !== null && p.tvl_usd > 0 ? round3(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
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
    fitted_value_usd: row.fitted_value_usd,
    odds_2y: row.odds_2y,
    ev_lo_usd: row.ev_lo_usd,
    ev_hi_usd: row.ev_hi_usd,
    verdict: row.verdict,
    farm_gas_usd: row.farm.gas_usd,
    farm_hours: row.farm.hours,
    expected_airdrop_usd: row.farm.expected_usd,
    net_usd: row.farm.net_usd,
    net_per_hour_usd: row.farm.net_per_hour_usd,
    category_rate: row.model.category_rate,
    category_n: row.model.category_n,
    category_k: row.model.category_k,
    growth_pct: row.model.growth_pct,
    nearest_peers: row.nearest_peers,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const valueFit = fitValue(snapshot, model);
  const oddsFit = fitOdds(snapshot);
  const board = buildBoard(snapshot, valueFit, oddsFit, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const ledger = buildLedger(snapshot, new Set(board.map((r) => r.slug)));
  const verdictCounts = { farm: 0, thin: 0, skip: 0 };
  for (const r of board) verdictCounts[r.verdict]++;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    watchlist: [...snapshot.watchlist],
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    total_fitted_usd: board.reduce((sum, r) => sum + r.fitted_value_usd, 0),
    value_fit: valueFit,
    odds_fit: oddsFit,
    ledger,
    ledger_total: ledger.reduce((sum, l) => sum + l.count, 0),
    farm_deposit_usd: DEFAULT_DEPOSIT_USD,
    farm_drop_share: DEFAULT_DROP_SHARE,
    verdict_counts: verdictCounts,
    rows: board.map(radarRow),
    live,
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
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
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
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
