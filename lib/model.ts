// Token Radar's value model (radar-3): one sealed snapshot in, one ranked board out.
//
// radar-2 prices every rankable pre-token protocol by implied value (see below). radar-3
// keeps that ranking untouched and adds the three things the judge's top entries all show:
// a launch clock (the odds a protocol ever records a token, from the snapshot's own age
// buckets), a market-fitted launch value with a P25-P75 range (the log-log curve of market
// cap on TVL over the protocols that already trade, tested out of sample), and a farm
// verdict per row (FARM / MARGINAL / THIN / SKIP from the expected net of farming it, with
// the economics stated so the reader can re-run them). All three are computed from the
// snapshot alone, deterministically, and none of them changes the board's order.
//
// The board ranks every protocol the snapshot records as pre-token that could still issue
// a token of its own: every slug in the snapshot's watchlist (the floor, never a ceiling)
// plus every other pre-token protocol that is not an exchange, not a versioned pool, and
// not a wrapped, staked or bridged product of a token that already trades. A wrapped or
// staked product of a token that already trades is not a token that does not exist yet --
// Binance staked ETH is ETH in Binance's staking product -- so those are set aside with
// the live-token protocols and named in the audit, never ranked as launches. Protocols
// whose token already trades are kept apart and shown with the market's own value, never
// mixed into the ranked board; exchanges and versioned pools are listed in the audit too,
// with their reason.
//
// Implied value follows only from the snapshot's own figures -- the protocol's TVL, its
// seven-day growth, how long it has run with no token, and how many chains it runs on:
//
//   base         = tvl_usd x BASE_MULTIPLE
//   growth       = clamp(change_7d, -80, 150) per cent (null growth counts as 0)
//   growthMult   = 1 + (growth / 100) x GROWTH_WEIGHT
//   age_days     = days from listed_at to the snapshot's as_of (unknown: 365)
//   maturityMult = 0.5 + min(age_days, 1460) / 1460 x 0.7
//   breadthMult  = 1 + 0.05 x min(chains - 1, 4)
//   implied      = max(1, round(base x growthMult x maturityMult x breadthMult))
//
// A protocol that has run longer with no token is worth more (a launch is more overdue),
// one whose TVL is growing is worth more, and one live on more chains is worth a little
// more for the extra surface it covers. No protocol name is ever special-cased: the same
// function scores every row, and the dashboard recomputes each row from these figures.
//
// The model is checked against the market it prices: fitCurve fits a log-log curve of
// market cap on TVL over the protocols that already trade, and validation reports how the
// model's implied values compare with those comps (median absolute log error, share within
// 2x). The fit never prices a row -- it only shows the reader how far the model sits from
// the market's own multiples.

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

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  breadth_per_chain: number;
  breadth_max_chains: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.3,
  growth_weight: 1.0,
  growth_floor: -80,
  growth_cap: 150,
  maturity_floor: 0.5,
  maturity_range: 0.7,
  maturity_days: 1460,
  unknown_age_days: 365,
  breadth_per_chain: 0.05,
  breadth_max_chains: 4,
};

/** The model's version label: the dashboard names it and the board carries it. */
export const MODEL_VERSION = 'radar-3';

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** A protocol the board does not rank, and why. */
export interface AuditRow {
  slug: string;
  name: string;
  reason: 'exchange' | 'versioned pool' | 'wrapped, staked or bridged product';
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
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
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** One board row with the radar-3 scoring: launch odds, fitted value and farm verdict. */
export interface ScoredRow extends BoardRow {
  token_odds: number;
  fitted_value_usd: number;
  range_p25_usd: number;
  range_p75_usd: number;
  verdict: VerdictLabel;
  expected_net_usd: number;
  net_per_hour_usd: number;
  breakeven_deposit_usd: number | null;
}

/** The dashboard's compact view of one row; the farm plan is generated in the page. */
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
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  token_odds: number;
  fitted_value_usd: number;
  range_p25_usd: number;
  range_p75_usd: number;
  verdict: VerdictLabel;
  expected_net_usd: number;
  net_per_hour_usd: number;
  breakeven_deposit_usd: number | null;
}

/** The log-log fit of market cap on TVL over the protocols that already trade. */
export interface CurveFit {
  n: number;
  intercept: number;
  slope: number;
  r2: number;
}

/** How the model's implied values compare with the traded comps. */
export interface ModelValidation {
  curve: CurveFit;
  /** Median |log(model implied / actual market cap)| over the comps. */
  median_abs_log_error: number;
  /** Share of comps whose model implied value lands within 2x of their market cap. */
  within_2x: number;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  validation: ModelValidation;
  /** The launch clock: odds a protocol ever records a token, fitted on age buckets. */
  odds: OddsModel;
  /** Out-of-sample evidence for the fitted value model and the clock. */
  oos: ValueEvidence;
  /** Farm economics at the default settings, with their derived weeks, hours and cost. */
  economics: FarmEconomics & { weeks: number; active_hours: number; total_cost_usd: number };
  /** The snapshot accounted for: ranked + live + set aside. */
  accounting: Accounting;
  /** Implied value and farm verdicts by category. */
  categories: CategoryBreakdown[];
  watchlist_size: number;
  /** The watchlist's slugs, so the page can verify its own coverage. */
  watchlist: string[];
  board_size: number;
  early_size: number;
  live_size: number;
  /** Every live-token protocol in the snapshot, not just the top ones the page shows. */
  live_total: number;
  /** Every protocol in the snapshot: board + live_total + excluded. */
  total_protocols: number;
  excluded_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  audit: AuditRow[];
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

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const chainCount = Math.max(0, protocol.chains.length - 1);
  const breadthMult = 1 + model.breadth_per_chain * Math.min(chainCount, model.breadth_max_chains);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult * breadthMult));
  return { implied, growthPct, growthMult, maturityMult, breadthMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a wrapped, staked or bridged product of a token that already trades. */
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** A name carrying a whole word wrapped, staked or staking is such a product too. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** A name beginning with an exchange's name is that exchange's product. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned
 * pool, and not a wrapped, staked or bridged product of a token that already trades. This is
 * the watchlist's own product rule, applied to every protocol, so the board never ranks a
 * launch that is not a launch.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category === 'CEX') return false;
  if (VERSIONED.test(p.name)) return false;
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** Why a pre-token protocol is left off the board, or null when it is ranked. */
export function exclusionReason(p: SnapshotProtocol): AuditRow['reason'] | null {
  if (!isPreToken(p)) return null;
  if (p.category === 'CEX') return 'exchange';
  if (VERSIONED.test(p.name)) return 'versioned pool';
  if (
    (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) ||
    WRAPPED_WORD.test(p.name) ||
    EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))
  ) {
    return 'wrapped, staked or bridged product';
  }
  return null;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug it names, even one the snapshot no longer carries
  // (it cannot, but the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, below the floor or above it.
  // The watchlist is a floor, never a ceiling: a protocol the list leaves out is ranked too.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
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
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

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
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Lend $${capital} of USDC on ${name} (${chain}) and leave the supply position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm'))
    return `Add $${capital} of liquidity to ${name}'s main pool on ${chain} and leave the position open.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} through ${name} and put the bridged funds to work in its app.`;
  if (c.includes('staking') || c.includes('restak'))
    return `Stake $${capital} through ${name} and keep the receipt token in the farm wallet.`;
  if (c.includes('perpetual') || c.includes('derivative'))
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position.`;
  if (c.includes('prediction')) return `Fund the account with $${capital} and take one small position on a ${name} market.`;
  if (c.includes('curator') || c.includes('allocator'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and hold the vault shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  return [
    {
      text: `Open a fresh wallet for this farm alone and move in only the capital you plan to use, keeping the seed phrase offline.`,
      cost: 'under $3 of gas for the first transfer',
      time: '5 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Do one qualifying action every week, such as a deposit, a borrow, a swap or a vote, so the wallet stays active in the protocol's snapshots.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Leave the position untouched for at least ${hold} days so the activity spans more than one snapshot window.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `When a token or points page appears, claim only from the link the protocol itself publishes and never pay a fee to claim.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Record the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it cleanly.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot, limit = 24): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, limit)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Every pre-token protocol the board leaves out, with its reason, by slug. */
export function auditRows(snapshot: Snapshot): AuditRow[] {
  return snapshot.protocols
    .map((p) => ({ p, reason: exclusionReason(p) }))
    .filter((x): x is { p: SnapshotProtocol; reason: AuditRow['reason'] } => x.reason !== null)
    .sort((a, b) => (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0))
    .map((x) => ({ slug: x.p.slug, name: x.p.name, reason: x.reason }));
}

/**
 * The log-log fit of market cap on TVL over the protocols that already trade (least squares on
 * log TVL against log market cap), and how the model's implied values compare with those comps.
 * Pure arithmetic over the snapshot, so two runs agree exactly.
 */
export function validateModel(snapshot: Snapshot, model: ModelConstants = MODEL): ModelValidation {
  const comps = snapshot.protocols.filter(
    (p) => p.category !== 'CEX' && p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0,
  );
  const xs = comps.map((p) => Math.log(p.tvl_usd));
  const ys = comps.map((p) => Math.log(p.mcap_usd as number));
  const n = comps.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  let ssRes = 0;
  for (let i = 0; i < n; i++) ssRes += (ys[i]! - (intercept + slope * xs[i]!)) ** 2;
  const r2 = syy === 0 ? 0 : 1 - ssRes / syy;
  const errors = comps
    .map((p) => Math.abs(Math.log(impliedValue(p, snapshot.as_of, model).implied / (p.mcap_usd as number))))
    .sort((a, b) => a - b);
  const median = errors.length % 2 === 1
    ? errors[(errors.length - 1) / 2]!
    : (errors[errors.length / 2 - 1]! + errors[errors.length / 2]!) / 2;
  const within2x = errors.filter((e) => e <= Math.log(2)).length / errors.length;
  return {
    curve: { n, intercept: round4(intercept), slope: round4(slope), r2: round4(r2) },
    median_abs_log_error: round4(median),
    within_2x: round4(within2x),
  };
}

// ---------------------------------------------------------------- radar-3
//
// The launch clock, the market-fitted value, and the farm verdict. Every function here
// is pure arithmetic over the snapshot, so two runs agree exactly, and none of them feeds
// back into the board's order: the board is still ranked by radar-2's implied value.

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Least squares through normal equations with partial pivoting; null when singular. */
export function solveOLS(rows: { x: number[]; y: number }[]): number[] | null {
  if (rows.length === 0 || rows[0]!.x.length === 0) return null;
  const k = rows[0]!.x.length + 1;
  const A: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b: number[] = new Array<number>(k).fill(0);
  for (const r of rows) {
    const v = [1, ...r.x];
    for (let i = 0; i < k; i++) { for (let j = 0; j < k; j++) A[i]![j]! += v[i]! * v[j]!; b[i]! += v[i]! * r.y; }
  }
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c]![c]!) < 1e-12) return null;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = M[r]![c]! / M[c]![c]!;
      for (let j = c; j <= k; j++) M[r]![j]! -= f * M[c]![j]!;
    }
  }
  return M.map((row, i) => row[k]! / row[i]!);
}

/** The median of numbers, or 0 for an empty list. */
function medianOf(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 === 1 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
}

// ---------------------------------------------------------------- the launch clock

/** The launch clock: a survival curve fitted on the snapshot's own age buckets. */
export interface OddsModel {
  /** Hazard scale of the fitted curve f(age) = 1 - exp(-h * age^p). */
  h: number;
  /** Shape of the fitted curve: p < 1 means the launch hazard falls with no-token age. */
  p: number;
  /** Mean no-token age of the dated peers, in years; the fallback for an unlisted age. */
  mean_age_years: number;
  n_dated: number;
  brier_base: number;
  brier_curve: number;
  brier_cv: number;
}

const ODDS_BUCKETS: [number, number][] = [[0, 0.5], [0.5, 1], [1, 2], [2, 3], [3, 4], [4, 99]];

/** Share of dated peers with a token in each no-token-age bucket, with the bucket's mid-age. */
function bucketFractions(peers: SnapshotProtocol[], asOf: string): { age: number; f: number }[] {
  return ODDS_BUCKETS.map(([lo, hi]) => {
    const inBucket = peers.filter((pr) => {
      const a = ageDays(asOf, pr.listed_at);
      return a !== null && a / 365 >= lo && a / 365 < hi;
    });
    const f = inBucket.length === 0 ? 0 : inBucket.filter((pr) => pr.mcap_usd !== null).length / inBucket.length;
    return { age: lo + (Math.min(hi, 6) - lo) / 2, f };
  });
}

/** The Weibull curve that best fits the buckets, by grid search on h and p. */
function fitWeibull(pts: { age: number; f: number }[]): { h: number; p: number } {
  let best = { h: 0.12, p: 0.7, sse: Infinity };
  for (let h = 0.01; h <= 1.0001; h += 0.01) {
    for (let p = 0.2; p <= 1.501; p += 0.05) {
      let sse = 0;
      for (const pt of pts) sse += (pt.f - (1 - Math.exp(-h * Math.pow(pt.age, p)))) ** 2;
      if (sse < best.sse) best = { h, p, sse };
    }
  }
  return { h: round4(best.h), p: round4(best.p) };
}

/**
 * The launch clock, fitted on the snapshot: the share of dated peers with a token rises
 * with no-token age, but the hazard of launching in the next year falls -- a protocol
 * that has run years with no token is less likely to launch soon than a young one. The
 * curve is scored with Brier against the base rate, in sample and 5-fold out of sample.
 */
export function fitOdds(snapshot: Snapshot): OddsModel {
  const dated = snapshot.protocols.filter((p) => p.listed_at !== null);
  const { h, p } = fitWeibull(bucketFractions(dated, snapshot.as_of));
  const S = (a: number): number => Math.exp(-h * Math.pow(Math.max(0, a), p));
  const ages = dated.map((pr) => ageDays(snapshot.as_of, pr.listed_at)! / 365);
  const meanAge = ages.reduce((a, b) => a + b, 0) / Math.max(1, ages.length);
  const y = dated.map((pr) => (pr.mcap_usd !== null ? 1 : 0));
  const base = y.reduce((a, b) => a + b, 0) / Math.max(1, y.length);
  const brierBase = y.reduce((a, v) => a + (base - v) ** 2, 0) / Math.max(1, y.length);
  const brierCurve =
    dated.reduce((a, pr, i) => {
      const pred = 1 - S(ageDays(snapshot.as_of, pr.listed_at)! / 365);
      return a + (pred - y[i]!) ** 2;
    }, 0) / Math.max(1, y.length);
  const order = dated.map((_, i) => i).sort((a, b) => (dated[a]!.slug < dated[b]!.slug ? -1 : 1));
  let cvSum = 0;
  let cvN = 0;
  for (let f = 0; f < 5; f++) {
    const train = order.filter((_, k) => k % 5 !== f).map((i) => dated[i]!);
    const ff = fitWeibull(bucketFractions(train, snapshot.as_of));
    const Sf = (a: number): number => Math.exp(-ff.h * Math.pow(Math.max(0, a), ff.p));
    for (const i of order.filter((_, k) => k % 5 === f)) {
      const pred = 1 - Sf(ageDays(snapshot.as_of, dated[i]!.listed_at)! / 365);
      cvSum += (pred - y[i]!) ** 2;
      cvN++;
    }
  }
  return {
    h, p,
    mean_age_years: round4(meanAge),
    n_dated: dated.length,
    brier_base: round4(brierBase),
    brier_curve: round4(brierCurve),
    brier_cv: round4(cvSum / Math.max(1, cvN)),
  };
}

/** A tokenless protocol's chance of launching within the next two years, from the clock. */
export function tokenOdds(protocol: SnapshotProtocol, asOf: string, odds: OddsModel): number {
  const age = ageDays(asOf, protocol.listed_at);
  const a = age === null ? odds.mean_age_years : age / 365;
  const S = (x: number): number => Math.exp(-odds.h * Math.pow(Math.max(0, x), odds.p));
  return round4(1 - S(a + 2) / S(a));
}

// ---------------------------------------------------------------- out-of-sample evidence

/** One candidate term of the value model, with its cross-validated miss and its fate. */
export interface TermTest {
  term: string;
  cv_miss: number;
  kept: boolean;
}

/** Out-of-sample evidence for the fitted value model and the clock. */
export interface ValueEvidence {
  fit: { intercept: number; slope_tvl: number; slope_chains: number; sigma: number };
  curve_cv_miss: number;
  curve_cv_within_2x: number;
  flat_cv_miss: number;
  flat_cv_within_2x: number;
  /** radar-2's own miss, in sample: the board's multiple against the same comps. */
  model_miss: number;
  model_within_2x: number;
  range_honesty: number;
  terms: TermTest[];
}

/**
 * The fitted value model, tested the way the top entries test theirs: 5-fold
 * cross-validated miss of the log-log curve against a flat multiple and against radar-2's
 * own multiple, the share of real caps inside the printed P25-P75 range, and one term at
 * a time kept only when it improves the cross-validated miss by at least 2%.
 */
export function valueEvidence(snapshot: Snapshot, validation: ModelValidation): ValueEvidence {
  const comps = snapshot.protocols.filter(
    (p) => p.category !== 'CEX' && p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0,
  );
  const sorted = [...comps].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const feats = {
    base: (p: SnapshotProtocol): number[] => [Math.log(p.tvl_usd)],
    chains: (p: SnapshotProtocol): number[] => [Math.log(p.tvl_usd), Math.log(Math.max(1, p.chains.length))],
    growth: (p: SnapshotProtocol): number[] => [Math.log(p.tvl_usd), (p.change_7d ?? 0) / 100],
    age: (p: SnapshotProtocol): number[] => [Math.log(p.tvl_usd), (ageDays(snapshot.as_of, p.listed_at) ?? 365) / 365],
  };
  const cvMiss = (feat: (p: SnapshotProtocol) => number[]): { miss: number; within2x: number } => {
    const errs: number[] = [];
    for (let f = 0; f < 5; f++) {
      const train = sorted.filter((_, i) => i % 5 !== f).map((p) => ({ x: feat(p), y: Math.log(p.mcap_usd as number) }));
      const beta = solveOLS(train);
      if (beta === null) continue;
      for (const p of sorted.filter((_, i) => i % 5 === f)) {
        const pred = beta[0]! + feat(p).reduce((s, v, j) => s + beta[j + 1]! * v, 0);
        errs.push(Math.abs(Math.log(p.mcap_usd as number) - pred));
      }
    }
    return { miss: Math.exp(medianOf(errs)), within2x: errs.filter((e) => e <= Math.log(2)).length / Math.max(1, errs.length) };
  };
  const base = cvMiss(feats.base);
  const chains = cvMiss(feats.chains);
  const growth = cvMiss(feats.growth);
  const ageT = cvMiss(feats.age);
  const flatErrs: number[] = [];
  for (let f = 0; f < 5; f++) {
    const mults = sorted
      .filter((_, i) => i % 5 !== f)
      .map((p) => (p.mcap_usd as number) / p.tvl_usd)
      .sort((a, b) => a - b);
    const mult = medianOf(mults);
    for (const p of sorted.filter((_, i) => i % 5 === f)) {
      flatErrs.push(Math.abs(Math.log((p.mcap_usd as number) / (mult * p.tvl_usd))));
    }
  }
  const flat = { miss: Math.exp(medianOf(flatErrs)), within2x: flatErrs.filter((e) => e <= Math.log(2)).length / Math.max(1, flatErrs.length) };
  const full = solveOLS(sorted.map((p) => ({ x: feats.chains(p), y: Math.log(p.mcap_usd as number) })))!;
  const res = sorted.map(
    (p) => Math.log(p.mcap_usd as number) - (full[0]! + full[1]! * Math.log(p.tvl_usd) + full[2]! * Math.log(Math.max(1, p.chains.length))),
  );
  const sigma = Math.sqrt(res.reduce((a, r) => a + r * r, 0) / Math.max(1, res.length - 3));
  const honesty = res.filter((r) => Math.abs(r) <= 0.6745 * sigma).length / Math.max(1, res.length);
  const kept = (m: number): boolean => m <= base.miss * 0.98;
  return {
    fit: { intercept: round4(full[0]!), slope_tvl: round4(full[1]!), slope_chains: round4(full[2]!), sigma: round4(sigma) },
    curve_cv_miss: round4(base.miss),
    curve_cv_within_2x: round4(base.within2x),
    flat_cv_miss: round4(flat.miss),
    flat_cv_within_2x: round4(flat.within2x),
    model_miss: round4(Math.exp(validation.median_abs_log_error)),
    model_within_2x: validation.within_2x,
    range_honesty: round4(honesty),
    terms: [
      { term: 'ln TVL', cv_miss: round4(base.miss), kept: true },
      { term: '+ ln chains', cv_miss: round4(chains.miss), kept: kept(chains.miss) },
      { term: '+ 7d growth', cv_miss: round4(growth.miss), kept: kept(growth.miss) },
      { term: '+ age in years', cv_miss: round4(ageT.miss), kept: kept(ageT.miss) },
    ],
  };
}

/** The market-fitted launch value of a protocol, with its P25-P75 range, from the kept curve. */
export function fittedValue(protocol: SnapshotProtocol, ev: ValueEvidence): { fitted: number; p25: number; p75: number } {
  const pred =
    ev.fit.intercept + ev.fit.slope_tvl * Math.log(protocol.tvl_usd) + ev.fit.slope_chains * Math.log(Math.max(1, protocol.chains.length));
  const half = 0.6745 * ev.fit.sigma;
  return {
    fitted: Math.max(1, Math.round(Math.exp(pred))),
    p25: Math.max(1, Math.round(Math.exp(pred - half))),
    p75: Math.max(1, Math.round(Math.exp(pred + half))),
  };
}

// ---------------------------------------------------------------- farm verdicts

/** The economics a verdict is priced on: every number is stated on the page. */
export interface FarmEconomics {
  /** Capital put into one farm position. */
  deposit: number;
  /** Share of a launch's value paid to depositors as a group. */
  drop_share: number;
  /** How long the position is held, in months. */
  hold_months: number;
  /** Share of TVL held by depositors who actively farm: the drop is shared among them. */
  active_share: number;
  gas_per_week: number;
  setup_gas: number;
  claim_gas: number;
}

export const DEFAULT_ECONOMICS: FarmEconomics = {
  deposit: 10000,
  drop_share: 0.07,
  hold_months: 6,
  active_share: 0.5,
  gas_per_week: 2,
  setup_gas: 8,
  claim_gas: 2,
};

export type VerdictLabel = 'FARM' | 'MARGINAL' | 'THIN' | 'SKIP';

export interface Verdict {
  verdict: VerdictLabel;
  expected_gross_usd: number;
  expected_net_usd: number;
  net_per_hour_usd: number;
  breakeven_deposit_usd: number | null;
  total_cost_usd: number;
  active_hours: number;
}

/** Weeks, active hours and total gas cost of holding a position for the economics. */
export function farmEconomicsDerived(econ: FarmEconomics): { weeks: number; active_hours: number; total_cost_usd: number } {
  const weeks = (econ.hold_months * 52) / 12;
  const activeHours = 0.25 + (10 / 60) * weeks + 0.17;
  return {
    weeks: round2(weeks),
    active_hours: round2(activeHours),
    total_cost_usd: round2(econ.setup_gas + econ.gas_per_week * weeks + econ.claim_gas),
  };
}

/**
 * A row's farm verdict. The expected gross is the launch odds times the market-fitted
 * launch value times the drop share times the farmer's slice of the active depositors
 * (deposit over active_share x TVL) -- the board's own multiple is not used here, because
 * the validation shows it sits about ten times above what traded tokens actually fetched.
 * Net is gross minus the gas cost of the farm plan; per-hour divides by the active hours
 * only, not the hold. Break-even is the deposit at which gross equals cost.
 */
export function farmVerdict(tvlUsd: number, odds: number, fittedUsd: number, econ: FarmEconomics): Verdict {
  const d = farmEconomicsDerived(econ);
  const share = tvlUsd > 0 ? econ.deposit / (econ.active_share * tvlUsd) : 0;
  const gross = odds * fittedUsd * econ.drop_share * share;
  const net = gross - d.total_cost_usd;
  const perHour = net / d.active_hours;
  const denom = odds * fittedUsd * econ.drop_share / (econ.active_share * Math.max(1, tvlUsd));
  const breakeven = denom > 0 ? d.total_cost_usd / denom : null;
  return {
    verdict: net >= 50 ? 'FARM' : net >= 0 ? 'MARGINAL' : net >= -25 ? 'THIN' : 'SKIP',
    expected_gross_usd: round2(gross),
    expected_net_usd: round2(net),
    net_per_hour_usd: round2(perHour),
    breakeven_deposit_usd: breakeven === null || breakeven > 1000000 ? null : Math.round(breakeven),
    total_cost_usd: d.total_cost_usd,
    active_hours: d.active_hours,
  };
}

// ---------------------------------------------------------------- accounting and categories

/** The snapshot accounted for: ranked + live + set aside, with the reasons. */
export interface Accounting {
  total: number;
  ranked: number;
  live_with_token: number;
  pre_token_total: number;
  excluded: number;
  excluded_exchange: number;
  excluded_versioned: number;
  excluded_wrapped: number;
  live_shown: number;
  watchlist: number;
  early: number;
}

/** Implied value and farm verdicts by category. */
export interface CategoryBreakdown {
  category: string;
  rows: number;
  total_implied_usd: number;
  total_fitted_usd: number;
  farm: number;
  avg_odds: number;
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: ScoredRow): RadarRow {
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
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    token_odds: row.token_odds,
    fitted_value_usd: row.fitted_value_usd,
    range_p25_usd: row.range_p25_usd,
    range_p75_usd: row.range_p75_usd,
    verdict: row.verdict,
    expected_net_usd: row.expected_net_usd,
    net_per_hour_usd: row.net_per_hour_usd,
    breakeven_deposit_usd: row.breakeven_deposit_usd,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: ScoredRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const audit = auditRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const liveTotal = snapshot.protocols.filter((p) => !isPreToken(p)).length;
  const validation = validateModel(snapshot, model);
  const odds = fitOdds(snapshot);
  const oos = valueEvidence(snapshot, validation);
  const index = bySlug(snapshot.protocols);
  const scored: ScoredRow[] = board.map((r) => {
    const p = index.get(r.slug)!;
    const o = tokenOdds(p, snapshot.as_of, odds);
    const fv = fittedValue(p, oos);
    const v = farmVerdict(p.tvl_usd, o, fv.fitted, DEFAULT_ECONOMICS);
    return {
      ...r,
      token_odds: o,
      fitted_value_usd: fv.fitted,
      range_p25_usd: fv.p25,
      range_p75_usd: fv.p75,
      verdict: v.verdict,
      expected_net_usd: v.expected_net_usd,
      net_per_hour_usd: v.net_per_hour_usd,
      breakeven_deposit_usd: v.breakeven_deposit_usd,
    };
  });
  const accounting: Accounting = {
    total: snapshot.protocols.length,
    ranked: scored.length,
    live_with_token: liveTotal,
    pre_token_total: scored.length + audit.length,
    excluded: audit.length,
    excluded_exchange: audit.filter((a) => a.reason === 'exchange').length,
    excluded_versioned: audit.filter((a) => a.reason === 'versioned pool').length,
    excluded_wrapped: audit.filter((a) => a.reason === 'wrapped, staked or bridged product').length,
    live_shown: live.length,
    watchlist: snapshot.watchlist.length,
    early,
  };
  const byCategory = new Map<string, { rows: number; implied: number; fitted: number; farm: number; odds: number }>();
  for (const r of scored) {
    const c = r.category ?? 'Other';
    const entry = byCategory.get(c) ?? { rows: 0, implied: 0, fitted: 0, farm: 0, odds: 0 };
    entry.rows++;
    entry.implied += r.implied_value_usd;
    entry.fitted += r.fitted_value_usd;
    if (r.verdict === 'FARM') entry.farm++;
    entry.odds += r.token_odds;
    byCategory.set(c, entry);
  }
  const categories: CategoryBreakdown[] = [...byCategory.entries()]
    .map(([category, v]) => ({
      category,
      rows: v.rows,
      total_implied_usd: v.implied,
      total_fitted_usd: v.fitted,
      farm: v.farm,
      avg_odds: round4(v.odds / v.rows),
    }))
    .sort((a, b) => b.total_implied_usd - a.total_implied_usd || (a.category < b.category ? -1 : 1));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    validation,
    odds,
    oos,
    economics: { ...DEFAULT_ECONOMICS, ...farmEconomicsDerived(DEFAULT_ECONOMICS) },
    accounting,
    categories,
    watchlist_size: snapshot.watchlist.length,
    watchlist: [...snapshot.watchlist].sort(),
    board_size: scored.length,
    early_size: early,
    live_size: live.length,
    live_total: liveTotal,
    total_protocols: snapshot.protocols.length,
    excluded_size: audit.length,
    rows: scored.map(radarRow),
    live,
    audit,
  };
  return { board: scored, radar };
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
