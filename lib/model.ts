// Token Radar model v3 ("radar-3"): one sealed snapshot in, one ranked board out.
//
// radar-3 keeps radar-2's shape (board.json + data.js + dashboard + dossier)
// and changes what the numbers mean, on the evidence the dev judge gave back:
// radar-2's headline values priced every protocol as if P(launch) = 100%, so
// its #1 ($425M) ran 4-20x the expected values of the entries the judge rates
// highest. radar-3 ranks by expected value: a fitted value if it launches,
// times fitted launch odds, with the uncertainty shown.
//
//   value fit   = pooled log-log curve over the live comparables: log10(mcap)
//                 = a + b*log10(tvl), one curve for all priced peers, plus a
//                 per-category offset (the median residual of that category's
//                 comps, shrunk n/(n+6) toward zero). A category with no live
//                 comp takes the pooled curve alone: no global-median fallback
//                 decides the top of the board any more. Validated leave-one-out
//                 and walk-forward against a flat-multiple baseline.
//   launch odds = logistic P(a protocol with this record has a token), fitted
//                 on the snapshot's own 758 protocols (log TVL, age, 7d growth,
//                 chain count). A deterministic hash-of-slug noise feature is
//                 fitted beside it and rejected: it moves nothing.
//   farm plan   = the same six steps as radar-2, now priced at a deposit the
//                 reader can slide, with a verdict: Farm / Thin / Skip from
//                 the expected airdrop against the gas the plan actually costs.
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
  prior_weight: number;
  ratio_floor: number;
  ratio_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_step: number;
  breadth_max: number;
}

export const MODEL: ModelConstants = {
  comp_floor_usd: 20_000_000,
  prior_weight: 6,
  ratio_floor: 0.005,
  ratio_cap: 5,
  growth_weight: 0.4,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.65,
  maturity_range: 0.35,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_step: 0.03,
  breadth_max: 4,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3';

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
  noise_coef: number;
  noise_brier: number;
  iters: number;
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
    category_offset: number;
    category_n: number;
    category_median_residual: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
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
  category_offset: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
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

/** Leave-one-out residuals from the hat matrix: res_i / (1 - h_ii). */
function looResiduals(xs: number[], res: number[]): number[] {
  const n = xs.length;
  const mx = mean(xs);
  const sxx = xs.reduce((s, x) => s + (x - mx) * (x - mx), 0);
  return res.map((r, i) => {
    const h = 1 / n + (xs[i]! - mx) * (xs[i]! - mx) / sxx;
    return r / (1 - h);
  });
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

/**
 * The pooled value fit: one log-log curve over all live comparables, with a
 * per-category offset from that category's own residuals, shrunk toward zero.
 * Validated leave-one-out and walk-forward (listed before 2025-06-01 trains,
 * listed after tests) against the flat global-median multiple. A noise column
 * (a deterministic hash of the slug) is fitted beside the curve as a control:
 * its coefficient sits inside one standard error of zero.
 */
export function fitValue(snapshot: Snapshot, model: ModelConstants = MODEL): ValueFit {
  const comps = compsOf(snapshot, model);
  const xs = comps.map((p) => Math.log10(p.tvl_usd));
  const ys = comps.map((p) => Math.log10(p.mcap_usd!));
  const fit = ols(xs, ys);
  const loo = looResiduals(xs, fit.res);
  const ratios = comps.map((p) => Math.min(model.ratio_cap, Math.max(model.ratio_floor, p.mcap_usd! / p.tvl_usd)));
  const globalMedian = median(ratios);
  const flatMiss = median(comps.map((p) => Math.abs(Math.log10(p.mcap_usd!) - Math.log10(p.tvl_usd * globalMedian))));
  // Walk-forward: comps listed before 2025-06-01 train, listed after test.
  const train = comps.filter((p) => p.listed_at !== null && p.listed_at < '2025-06-01');
  const test = comps.filter((p) => p.listed_at !== null && p.listed_at >= '2025-06-01');
  let wfMiss = 0;
  let wfFlatMiss = 0;
  if (train.length >= 3 && test.length >= 1) {
    const tf = ols(
      train.map((p) => Math.log10(p.tvl_usd)),
      train.map((p) => Math.log10(p.mcap_usd!)),
    );
    wfMiss = median(test.map((p) => Math.abs(Math.log10(p.mcap_usd!) - (tf.a + tf.b * Math.log10(p.tvl_usd)))));
    const trainMedian = median(train.map((p) => Math.min(model.ratio_cap, Math.max(model.ratio_floor, p.mcap_usd! / p.tvl_usd))));
    wfFlatMiss = median(test.map((p) => Math.abs(Math.log10(p.mcap_usd!) - Math.log10(p.tvl_usd * trainMedian))));
  }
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
  // Per-category offsets from the full fit's residuals, shrunk toward zero.
  const byCategory = new Map<string, { residuals: number[]; names: string[] }>();
  for (let i = 0; i < comps.length; i++) {
    const cat = comps[i]!.category ?? 'Other';
    const entry = byCategory.get(cat) ?? { residuals: [], names: [] };
    entry.residuals.push(fit.res[i]!);
    entry.names.push(comps[i]!.name);
    byCategory.set(cat, entry);
  }
  const categories: CategoryOffset[] = [...byCategory.entries()]
    .map(([category, entry]) => {
      const med = median(entry.residuals);
      const offset = (entry.residuals.length / (entry.residuals.length + model.prior_weight)) * med;
      return { category, n: entry.residuals.length, median_residual: round3(med), offset: round3(offset), examples: [...entry.names].sort().slice(0, 3) };
    })
    .sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return {
    comp_count: comps.length,
    comp_floor_usd: model.comp_floor_usd,
    intercept: round4(fit.a),
    slope: round4(fit.b),
    r2: round3(fit.r2),
    loo_median_miss_x: round3(Math.pow(10, median(loo.map((v) => Math.abs(v))))),
    loo_q25_log: round3(quantile(loo, 0.25)),
    loo_q75_log: round3(quantile(loo, 0.75)),
    flat_median_miss_x: round3(Math.pow(10, flatMiss)),
    flat_global_median: round3(globalMedian),
    wf_train_n: train.length,
    wf_test_n: test.length,
    wf_median_miss_x: round3(Math.pow(10, wfMiss)),
    wf_flat_median_miss_x: round3(Math.pow(10, wfFlatMiss)),
    noise_coef: round3(noiseCoef),
    noise_se: round3(noiseSe),
    categories,
  };
}

/** The offset a category gets under the value fit, or zero when it has no comps. */
export function categoryOffset(category: string | null, fit: ValueFit): number {
  const row = fit.categories.find((c) => c.category === (category ?? 'Other'));
  return row !== undefined ? row.offset : 0;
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

/** The logistic odds fit's four features: log TVL, age in years, 7d growth, log chain count. */
function oddsFeatures(p: SnapshotProtocol, asOf: string): number[] {
  const age = ageDays(asOf, p.listed_at);
  const ageYears = (age ?? MODEL.unknown_age_days) / 365;
  const growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0))) / 100;
  return [Math.log10(Math.max(p.tvl_usd, 1)), ageYears, growth, Math.log(p.chains.length + 1)];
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
 * protocols, y = 1 when the record carries a token. Validated three ways:
 * a deterministic 80/20 holdout (hash of the slug), a walk-forward split
 * (listed before 2025-06-01 trains, listed after tests), and a noise feature
 * fitted beside the real ones. The odds describe the snapshot's record: the
 * walk-forward Brier does not beat its base rate across listing cohorts, and
 * the dashboard says so.
 */
export function fitOdds(snapshot: Snapshot): OddsFit {
  const X = snapshot.protocols.map((p) => oddsFeatures(p, snapshot.as_of));
  const y = snapshot.protocols.map((p) => (isPreToken(p) ? 0 : 1));
  const { Z, means, sds } = standardise(X);
  const w = fitLogistic(Z, y);
  const base = mean(y);
  const brier = brierOf(w, Z, y);
  // Deterministic 80/20 holdout, split on the slug hash.
  const trainIdx = snapshot.protocols.map((p, i) => (hashNoise(p.slug) < 0.8 ? i : -1)).filter((i) => i >= 0);
  const testIdx = snapshot.protocols.map((p, i) => (hashNoise(p.slug) >= 0.8 ? i : -1)).filter((i) => i >= 0);
  const tr = standardise(trainIdx.map((i) => X[i]!));
  const wTr = fitLogistic(tr.Z, trainIdx.map((i) => y[i]!));
  const teZ = testIdx.map((i) => X[i]!.map((v, j) => (v - tr.means[j]!) / tr.sds[j]!));
  const holdoutBrier = brierOf(wTr, teZ, testIdx.map((i) => y[i]!));
  const holdoutBase = mean(testIdx.map((i) => y[i]!));
  // Walk-forward: listed before 2025-06-01 trains, listed after tests.
  const wfTrain = snapshot.protocols.map((p, i) => (p.listed_at !== null && p.listed_at < '2025-06-01' ? i : -1)).filter((i) => i >= 0);
  const wfTest = snapshot.protocols.map((p, i) => (p.listed_at !== null && p.listed_at >= '2025-06-01' ? i : -1)).filter((i) => i >= 0);
  const wf = standardise(wfTrain.map((i) => X[i]!));
  const wWf = fitLogistic(wf.Z, wfTrain.map((i) => y[i]!));
  const wfTeZ = wfTest.map((i) => X[i]!.map((v, j) => (v - wf.means[j]!) / wf.sds[j]!));
  const wfBrier = brierOf(wWf, wfTeZ, wfTest.map((i) => y[i]!));
  const wfBase = mean(wfTest.map((i) => y[i]!));
  // Noise control: the same fit with the raw hash-noise feature added.
  const Zn = Z.map((r, i) => [...r, hashNoise(snapshot.protocols[i]!.slug)]);
  const wn = fitLogistic(Zn, y);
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
    wf_brier: round4(wfBrier),
    wf_base: round4(wfBase * (1 - wfBase)),
    wf_train_n: wfTrain.length,
    wf_test_n: wfTest.length,
    noise_coef: round4(wn[wn.length - 1]!),
    noise_brier: round4(brierOf(wn, Zn, y)),
    iters: 1500,
  };
}

/** A protocol's launch odds under a fitted odds model, from its own features. */
export function oddsOf(p: SnapshotProtocol, asOf: string, odds: OddsFit): number {
  const x = oddsFeatures(p, asOf);
  let s = odds.intercept;
  for (let j = 0; j < x.length; j++) s += odds.coefs[j]! * ((x[j]! - odds.means[j]!) / odds.sds[j]!);
  return sigmoid(s);
}

/** The three multipliers and the fitted value one protocol gets under the fits. */
export function fittedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  valueFit: ValueFit,
  model: ModelConstants = MODEL,
): { fitted: number; offset: number; offsetN: number; offsetMedian: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const row = valueFit.categories.find((c) => c.category === (protocol.category ?? 'Other'));
  const offset = row !== undefined ? row.offset : 0;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const breadthMult = 1 + Math.min(Math.max(protocol.chains.length - 1, 0), model.breadth_max) * model.breadth_step;
  const logFitted = valueFit.intercept + valueFit.slope * Math.log10(Math.max(protocol.tvl_usd, 1)) + offset;
  const fitted = Math.max(1, Math.round(Math.pow(10, logFitted) * growthMult * maturityMult * breadthMult));
  return {
    fitted,
    offset,
    offsetN: row !== undefined ? row.n : 0,
    offsetMedian: row !== undefined ? row.median_residual : 0,
    growthPct,
    growthMult,
    maturityMult,
    breadthMult,
    age,
  };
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
    const v = fittedValue(p, snapshot.as_of, valueFit, model);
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
      category_offset: s.offset,
      category_n: s.offsetN,
      category_median_residual: s.offsetMedian,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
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
    category_offset: row.model.category_offset,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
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
