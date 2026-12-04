/* Token Radar — live new-token launch radar (static, no backend, no API keys).
 * Data sources (all free public APIs, no key):
 *  - Dexscreener: token-profiles/latest/v1 + token-pairs/v1/{chain}/{token}
 *  - GeckoTerminal: /networks/{solana|base|eth}/new_pools
 *  - GoPlus: token_security/{1|8453|56} (EVM chains only; Solana has no GoPlus support)
 * Everything shown is live data. No mock / hardcoded token data anywhere.
 */

export const REFRESH_MS = 45_000;
const DEXSCREENER = 'https://api.dexscreener.com';
const GECKO = 'https://api.geckoterminal.com/api/v2';
const GOPLUS = 'https://api.gopluslabs.io/api/v1';
const GOPLUS_CHAIN = { ethereum: 1, base: 8453, bsc: 56 };
const CHAIN_LABEL = { solana: 'Solana', ethereum: 'Ethereum', base: 'Base', bsc: 'BSC' };

export function dexLabel(dexId) {
  const d = (dexId || '').toLowerCase();
  if (d.includes('pump')) return 'Pump.fun';
  if (d.includes('raydium')) return 'Raydium';
  if (d.includes('uniswap')) return 'Uniswap';
  if (d.includes('meteora')) return 'Meteora';
  if (d.includes('pancake')) return 'PancakeSwap';
  if (d.includes('orca')) return 'Orca';
  if (d.includes('aerodrome')) return 'Aerodrome';
  if (d.includes('baseswap')) return 'BaseSwap';
  if (d.includes('sushiswap')) return 'SushiSwap';
  return dexId ? dexId.charAt(0).toUpperCase() + dexId.slice(1) : 'Unknown DEX';
}
export function dexGroup(dexId) {
  const d = (dexId || '').toLowerCase();
  if (d.includes('pump')) return 'pump';
  if (d.includes('raydium')) return 'raydium';
  if (d.includes('uniswap')) return 'uniswap';
  if (d.includes('meteora')) return 'meteora';
  if (d.includes('pancake')) return 'pancakeswap';
  return 'other';
}

/* ---------------- formatting helpers (pure) ---------------- */
export function formatUsd(n) {
  if (n == null || Number.isNaN(n)) return '—';
  if (n === 0) return '$0';
  if (n < 0.01) return '$' + n.toFixed(6);
  if (n < 1) return '$' + n.toFixed(4);
  if (n < 1000) return '$' + n.toFixed(2);
  const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [v, s] of units) if (n >= v) return '$' + (n / v).toFixed(2) + s;
  return '$' + n.toFixed(0);
}
export function formatNum(n) {
  if (n == null || Number.isNaN(n)) return '—';
  return Math.round(n).toLocaleString('en-US');
}
export function formatAge(ms) {
  if (!ms) return '—';
  const m = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ' + (m % 60) + 'm ago';
  return Math.floor(h / 24) + 'd ago';
}
export function formatTime(ts) {
  return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------------- normalizers (pure) ---------------- */
// Pick the most liquid pair for a token from Dexscreener token-pairs response.
export function normalizeDexscreenerPair(profile, pairs) {
  if (!pairs || !pairs.length) return null;
  const best = pairs.reduce((a, b) => ((b.liquidity?.usd || 0) > (a.liquidity?.usd || 0) ? b : a));
  const socials = best.info?.socials || profile.links || [];
  return {
    address: profile.tokenAddress,
    chainId: profile.chainId,
    dexId: best.dexId,
    pairAddress: best.pairAddress,
    url: best.url,
    name: best.baseToken?.name || profile.tokenAddress.slice(0, 8),
    symbol: best.baseToken?.symbol || '???',
    icon: best.info?.imageUrl || profile.icon || null,
    priceUsd: parseFloat(best.priceUsd) || 0,
    liquidityUsd: best.liquidity?.usd ?? 0,
    volumeH24: best.volume?.h24 ?? 0,
    fdv: best.fdv ?? null,
    marketCap: best.marketCap ?? null,
    priceChangeH24: best.priceChange?.h24 ?? 0,
    buysH24: best.txns?.h24?.buys ?? 0,
    sellsH24: best.txns?.h24?.sells ?? 0,
    createdAt: best.pairCreatedAt || null,
    hasSocials: socials.length > 0,
    hasDescription: Boolean(profile.description),
    source: 'dexscreener',
  };
}

// Normalize a GeckoTerminal new-pool entry.
export function normalizeGeckoPool(pool, included) {
  const a = pool.attributes;
  const rel = pool.relationships || {};
  const baseId = rel.base_token?.data?.id || '';
  const dexId = rel.dex?.data?.id || '';
  const tokenAddr = baseId.includes('_') ? baseId.split('_').slice(1).join('_') : '';
  const netId = baseId.split('_')[0] || pool.id.split('_')[0];
  // GeckoTerminal network slugs differ from our chain ids ('eth' -> 'ethereum')
  const chainId = { solana: 'solana', eth: 'ethereum', base: 'base', bsc: 'bsc' }[netId] || 'solana';
  const tokenMeta = (included || []).find(x => x.type === 'token' && x.id === baseId);
  const nameFromPool = (a.name || '').split('/')[0].trim();
  const symbol = tokenMeta?.attributes?.symbol || nameFromPool || '???';
  const name = tokenMeta?.attributes?.name || symbol;
  const createdAt = a.pool_created_at ? Date.parse(a.pool_created_at) : null;
  return {
    address: tokenAddr,
    chainId,
    dexId: dexId || 'unknown',
    pairAddress: a.address || pool.id,
    url: `https://www.geckoterminal.com/${netId}/pools/${a.address || ''}`,
    name, symbol,
    icon: tokenMeta?.attributes?.image_url || null,
    priceUsd: parseFloat(a.base_token_price_usd) || 0,
    liquidityUsd: parseFloat(a.reserve_in_usd) || 0,
    volumeH24: parseFloat(a.volume_usd?.h24) || 0,
    fdv: a.fdv_usd ? parseFloat(a.fdv_usd) : null,
    marketCap: a.market_cap_usd ? parseFloat(a.market_cap_usd) : null,
    priceChangeH24: a.price_change_percentage?.h24 ? parseFloat(a.price_change_percentage.h24) : 0,
    buysH24: a.transactions?.h24?.buys ?? 0,
    sellsH24: a.transactions?.h24?.sells ?? 0,
    createdAt,
    hasSocials: false,
    hasDescription: false,
    source: 'geckoterminal',
  };
}

/* ---------------- scoring (pure) ---------------- */
export function scoreToken(t) {
  const reasons = [];
  let score = 50;
  const add = (delta, text, kind) => { score += delta; reasons.push({ text, delta, kind: kind || (delta >= 0 ? 'plus' : 'minus') }); };
  const info = (text) => reasons.push({ text, delta: 0, kind: 'info' });

  // Liquidity
  const liq = t.liquidityUsd || 0;
  if (liq >= 100000) add(12, `High liquidity ${formatUsd(liq)}`);
  else if (liq >= 50000) add(10, `Good liquidity ${formatUsd(liq)}`);
  else if (liq >= 20000) add(7, `Decent liquidity ${formatUsd(liq)}`);
  else if (liq >= 10000) add(4, `Liquidity ${formatUsd(liq)}`);
  else if (liq >= 5000) add(2, `Low-ish liquidity ${formatUsd(liq)}`);
  else if (liq < 1000) add(-12, `Very low liquidity ${formatUsd(liq)} — easy to rug`);
  else add(-8, `Low liquidity ${formatUsd(liq)}`);

  // Volume
  const vol = t.volumeH24 || 0;
  if (vol >= 500000) add(10, `Huge 24h volume ${formatUsd(vol)}`);
  else if (vol >= 100000) add(8, `Strong 24h volume ${formatUsd(vol)}`);
  else if (vol >= 50000) add(5, `Good 24h volume ${formatUsd(vol)}`);
  else if (vol >= 10000) add(2, `24h volume ${formatUsd(vol)}`);
  else if (vol < 100) add(-8, `Almost no volume ${formatUsd(vol)} — likely dead`);
  else if (vol < 1000) add(-4, `Very low volume ${formatUsd(vol)}`);

  // Buy/sell pressure
  const buys = t.buysH24 || 0, sells = t.sellsH24 || 0, total = buys + sells;
  if (total === 0) add(-4, 'No trades in the last 24h');
  else {
    const r = buys / total;
    if (r >= 0.6) add(6, `Buy pressure ${(r * 100).toFixed(0)}% buys`);
    else if (r >= 0.55) add(3, `Slight buy pressure ${(r * 100).toFixed(0)}% buys`);
    else if (r <= 0.4) add(-6, `Sell pressure — only ${(r * 100).toFixed(0)}% buys`);
    else if (r <= 0.45) add(-3, `Weak buy pressure ${(r * 100).toFixed(0)}% buys`);
  }

  // Price action
  const chg = t.priceChangeH24 || 0;
  if (chg >= 50 && chg <= 500) add(4, `Momentum +${chg.toFixed(0)}% in 24h`);
  else if (chg > 1000) add(-6, `Parabolic +${chg.toFixed(0)}% — top may be in`);
  else if (chg < -60) add(-12, `Crashed ${chg.toFixed(0)}% in 24h`);
  else if (chg < -30) add(-8, `Down ${chg.toFixed(0)}% in 24h`);

  // Age / freshness
  if (t.createdAt) {
    const ageMin = (Date.now() - t.createdAt) / 60000;
    if (ageMin < 15) add(3, 'Brand new — under 15 min old');
    else if (ageMin <= 360) add(2, `Fresh launch (${formatAge(t.createdAt)})`);
    else if (ageMin > 60 * 24 * 7) add(-6, 'Not a fresh launch anymore');
    else if (ageMin > 60 * 24) add(-2, `Older launch (${formatAge(t.createdAt)})`);
  }

  // Valuation sweet spot
  const cap = t.marketCap ?? t.fdv;
  if (cap != null) {
    if (cap >= 50000 && cap <= 5000000) add(5, `Early valuation ${formatUsd(cap)}`);
    else if (cap < 10000) add(-6, `Micro-cap ${formatUsd(cap)} — high risk`);
    else if (cap > 50000000) add(-3, `Large cap ${formatUsd(cap)} — not early`);
  }

  // DEX context
  const dex = (t.dexId || '').toLowerCase();
  if (dex.includes('pump')) add(2, 'Fresh Pump.fun launch');
  else if (dex.includes('raydium')) add(2, 'Raydium pool');
  else if (dex.includes('uniswap')) add(2, 'Uniswap pool');

  // Socials / profile
  if (t.hasSocials) add(4, 'Has socials / website linked');
  if (t.hasDescription) add(2, 'Has a project description');

  // Holders (GoPlus, EVM only)
  if (t.holders != null && t.holders > 0) {
    if (t.holders >= 500) add(6, `${formatNum(t.holders)} holders`);
    else if (t.holders >= 100) add(4, `${formatNum(t.holders)} holders`);
    else if (t.holders < 20) add(-8, `Only ${formatNum(t.holders)} holders — concentrated`);
    if (t.topHolderPct != null && t.topHolderPct > 30) add(-8, `Top holder owns ${t.topHolderPct.toFixed(1)}% — dump risk`);
    else if (t.topHolderPct != null && t.topHolderPct > 15) add(-3, `Top holder owns ${t.topHolderPct.toFixed(1)}%`);
  } else if (t.holders === 0) {
    info('Holder count not yet indexed — too new to judge');
  } else if (t.chainId !== 'solana') {
    info('Holder data not available for this token');
  }

  // Contract security (GoPlus, EVM only)
  const sec = t.security;
  if (sec?.source === 'goplus') {
    if (sec.honeypot) { score = Math.min(score, 10); reasons.push({ text: '⚠ HONEYPOT detected — buys may never sell', delta: -40, kind: 'minus' }); }
    if (sec.mintable) add(-10, 'Mint function still open — supply can inflate');
    if (sec.buyTax != null && sec.buyTax > 5) add(-8, `High buy tax ${sec.buyTax}%`);
    if (sec.sellTax != null && sec.sellTax > 5) add(-10, `High sell tax ${sec.sellTax}%`);
    if (sec.canTakeBackOwnership) add(-8, 'Owner can take back ownership');
    if (sec.hiddenOwner) add(-8, 'Hidden owner detected');
    if (sec.ownerRenounced === false) add(-4, 'Contract ownership not renounced');
    if (sec.tradingCooldown) add(-5, 'Trading cooldown enabled');
    if (!sec.honeypot && sec.buyTax === 0 && sec.sellTax === 0) add(4, 'No buy/sell tax, no honeypot flag');
  } else if (t.chainId === 'solana') {
    info('Solana: contract check via on-chain heuristics (GoPlus has no Solana support)');
    if (liq < 2000 && vol < 100) add(-10, 'Likely dead: tiny liquidity and no volume');
    if (buys === 0 && sells > 0) add(-6, 'Only sells, no buys');
  } else {
    info('Contract security not verified (GoPlus unavailable for this token)');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const label = sec?.honeypot ? 'SCAM RISK' : score >= 70 ? 'HOT' : score >= 45 ? 'WATCH' : 'RISKY';
  return { score, label, reasons };
}

/* ---------------- filters / sort (pure) ---------------- */
export function applyFilters(tokens, f) {
  const q = (f.search || '').trim().toLowerCase();
  return tokens.filter(t => {
    if (f.chain !== 'all' && t.chainId !== f.chain) return false;
    if (f.dex !== 'all' && dexGroup(t.dexId) !== f.dex) return false;
    if ((t.liquidityUsd || 0) < (f.minLiq || 0)) return false;
    if ((t.volumeH24 || 0) < (f.minVol || 0)) return false;
    if ((t.score || 0) < (f.minScore || 0)) return false;
    if (q) {
      const hay = `${t.symbol} ${t.name} ${t.address}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
export function sortTokens(tokens, sort) {
  const arr = [...tokens];
  const by = {
    score: (a, b) => (b.score || 0) - (a.score || 0),
    volume: (a, b) => (b.volumeH24 || 0) - (a.volumeH24 || 0),
    liquidity: (a, b) => (b.liquidityUsd || 0) - (a.liquidityUsd || 0),
    newest: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    change: (a, b) => (b.priceChangeH24 || 0) - (a.priceChangeH24 || 0),
  };
  return arr.sort(by[sort] || by.score);
}
export function alertMatches(t, c) {
  if (!c.enabled) return false;
  if ((t.score || 0) < (c.minScore || 0)) return false;
  if ((t.liquidityUsd || 0) < (c.minLiq || 0)) return false;
  if ((t.volumeH24 || 0) < (c.minVol || 0)) return false;
  if (c.chain && c.chain !== 'all' && t.chainId !== c.chain) return false;
  return true;
}

/* ---------------- API fetching ---------------- */
async function fetchJson(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    return await res.json();
  } finally { clearTimeout(timer); }
}
async function mapLimit(items, limit, fn) {
  const out = [];
  for (let i = 0; i < items.length; i += limit) {
    const chunk = items.slice(i, i + limit);
    out.push(...await Promise.all(chunk.map(fn)));
  }
  return out;
}

async function fetchDexscreenerNew() {
  const profiles = await fetchJson(`${DEXSCREENER}/token-profiles/latest/v1`);
  const list = Array.isArray(profiles) ? profiles.slice(0, 25) : [];
  const enriched = await mapLimit(list, 5, async (p) => {
    try {
      const pairs = await fetchJson(`${DEXSCREENER}/token-pairs/v1/${p.chainId}/${p.tokenAddress}`);
      return normalizeDexscreenerPair(p, pairs);
    } catch { return null; }
  });
  return enriched.filter(Boolean);
}
async function fetchGeckoNew() {
  const out = [];
  for (const net of ['solana', 'base', 'eth']) {
    try {
      // GeckoTerminal free tier is 30 req/min and 429s on bursts: retry once after a pause.
      let json;
      try { json = await fetchJson(`${GECKO}/networks/${net}/new_pools?page=1`); }
      catch (e) {
        if (/429/.test(e.message)) { await new Promise(r => setTimeout(r, 2500)); json = await fetchJson(`${GECKO}/networks/${net}/new_pools?page=1`); }
        else throw e;
      }
      const data = json?.data || [];
      for (const pool of data.slice(0, 12)) {
        try { out.push(normalizeGeckoPool(pool, json.included || [])); } catch { /* skip bad pool */ }
      }
    } catch (e) { console.warn('GeckoTerminal', net, 'failed:', e.message); }
    await new Promise(r => setTimeout(r, 700)); // space out calls to stay under the rate limit
  }
  return out;
}
async function enrichGoPlus(tokens) {
  // EVM tokens without security data, batched per chain (max 20 per call).
  const byChain = {};
  for (const t of tokens) {
    const gid = GOPLUS_CHAIN[t.chainId];
    if (!gid || t.security) continue;
    (byChain[t.chainId] ||= []).push(t);
  }
  for (const [chainId, list] of Object.entries(byChain)) {
    const gid = GOPLUS_CHAIN[chainId];
    for (let i = 0; i < list.length; i += 20) {
      const batch = list.slice(i, i + 20);
      const addrs = batch.map(t => t.address.toLowerCase()).join(',');
      try {
        const json = await fetchJson(`${GOPLUS}/token_security/${gid}?contract_addresses=${encodeURIComponent(addrs)}`);
        const result = json?.result || {};
        for (const t of batch) {
          const s = result[t.address.toLowerCase()];
          if (!s) { t.security = { source: 'none' }; continue; }
          const numOrNull = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
          const intOrNull = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
          const top = (s.holders || [])[0];
          const topPctRaw = top?.percent != null ? numOrNull(top.percent) : null;
          t.holders = intOrNull(s.holder_count);
          t.topHolderPct = topPctRaw != null ? topPctRaw * 100 : null;
          const buyTax = numOrNull(s.buy_tax);
          const sellTax = numOrNull(s.sell_tax);
          t.security = {
            source: 'goplus',
            honeypot: s.is_honeypot === '1',
            mintable: s.is_mintable === '1',
            buyTax: buyTax != null ? buyTax * 100 : null,
            sellTax: sellTax != null ? sellTax * 100 : null,
            canTakeBackOwnership: s.can_take_back_ownership === '1',
            hiddenOwner: s.hidden_owner === '1',
            ownerRenounced: s.owner_address === '0x0000000000000000000000000000000000000000' ? true : (s.can_take_back_ownership === '0' ? null : false),
            tradingCooldown: s.trading_cooldown === '1',
          };
        }
      } catch (e) {
        console.warn('GoPlus', chainId, 'failed:', e.message);
        for (const t of batch) t.security = { source: 'none' };
      }
    }
  }
}

/* ---------------- app state & DOM (browser only) ---------------- */
const isBrowser = typeof document !== 'undefined';
const registry = new Map(); // key -> token
let filters = { search: '', chain: 'all', dex: 'all', sort: 'score', minLiq: 0, minVol: 0, minScore: 0 };
let alertCriteria = { enabled: false, minScore: 70, minLiq: 10000, minVol: 5000, chain: 'all' };
let alertLog = [];
let paused = false;
let lastFetchOk = false;
let lastCycleNew = 0;
let audioCtx = null;
let countdownLeft = REFRESH_MS / 1000;

function $(id) { return document.getElementById(id); }
function keyOf(t) { return `${t.chainId}:${t.address.toLowerCase()}`; }

function loadPrefs() {
  try {
    const a = JSON.parse(localStorage.getItem('tokenRadar.alerts.v1') || 'null');
    if (a) alertCriteria = { ...alertCriteria, ...a };
    const f = JSON.parse(localStorage.getItem('tokenRadar.filters.v1') || 'null');
    if (f) filters = { ...filters, ...f };
  } catch { /* ignore */ }
}
function savePrefs() {
  try {
    localStorage.setItem('tokenRadar.alerts.v1', JSON.stringify(alertCriteria));
    localStorage.setItem('tokenRadar.filters.v1', JSON.stringify(filters));
  } catch { /* ignore */ }
}

function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    [0, 0.22].forEach((delay, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.frequency.value = i === 0 ? 880 : 1174;
      gain.gain.setValueAtTime(0.18, audioCtx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + delay + 0.18);
      osc.start(audioCtx.currentTime + delay);
      osc.stop(audioCtx.currentTime + delay + 0.2);
    });
  } catch { /* audio not available */ }
}

function setStatus(state, text) {
  const pill = $('statusPill');
  pill.className = 'pill ' + (state === 'live' ? 'pill-live' : state === 'error' ? 'pill-error' : 'pill-loading');
  pill.textContent = text;
}
function showError(msg) {
  const b = $('errorBanner');
  if (!msg) { b.classList.add('hidden'); b.textContent = ''; return; }
  b.textContent = msg;
  b.classList.remove('hidden');
}
function pushAlert(t) {
  const li = document.createElement('li');
  li.innerHTML = `<b>${escapeHtml(t.symbol)}</b> (${escapeHtml(CHAIN_LABEL[t.chainId] || t.chainId)} · ${escapeHtml(dexLabel(t.dexId))}) — score <b>${t.score}</b>, liq ${formatUsd(t.liquidityUsd)}, 24h vol ${formatUsd(t.volumeH24)} <span class="alert-time">${formatTime(Date.now())}</span>`;
  const list = $('alertList');
  const empty = list.querySelector('.alert-empty');
  if (empty) empty.remove();
  list.prepend(li);
  while (list.children.length > 20) list.lastChild.remove();
  const toast = $('alertToast');
  toast.textContent = `🔔 New matching launch: ${t.symbol} — score ${t.score}, ${CHAIN_LABEL[t.chainId] || t.chainId} / ${dexLabel(t.dexId)}, liquidity ${formatUsd(t.liquidityUsd)}`;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 8000);
  beep();
}

function renderStats() {
  const tokens = [...registry.values()];
  const scores = tokens.map(t => t.score || 0);
  $('statTracked').textContent = tokens.length;
  $('statNew').textContent = lastCycleNew;
  $('statHot').textContent = tokens.filter(t => (t.score || 0) >= 70).length;
  $('statChains').textContent = [...new Set(tokens.map(t => t.chainId))].length;
  $('statAvg').textContent = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : '—';
}

function cardHtml(t) {
  const { score, label, reasons } = scoreToken(t);
  t.score = score; // cache for filters/sort
  const cls = label === 'SCAM RISK' ? 'scam' : score >= 70 ? 'hot' : '';
  const badgeCls = label === 'SCAM RISK' || score < 45 ? 'score-risky' : score >= 70 ? 'score-hot' : 'score-watch';
  const total = (t.buysH24 || 0) + (t.sellsH24 || 0);
  const buyPct = total ? Math.round((t.buysH24 / total) * 100) : 0;
  const chg = t.priceChangeH24 || 0;
  const chgCls = chg > 0 ? 'pos' : chg < 0 ? 'neg' : '';
  const reasonItems = reasons.map(r =>
    `<li><span class="r-${r.kind}">${r.kind === 'plus' ? '＋' : r.kind === 'minus' ? '－' : 'ℹ'}</span><span>${escapeHtml(r.text)}</span>${r.delta ? `<span class="r-delta">${r.delta > 0 ? '+' : ''}${r.delta}</span>` : ''}</li>`).join('');
  const icon = t.icon
    ? `<img class="token-icon" src="${escapeHtml(t.icon)}" alt="" loading="lazy" onerror="this.outerHTML='<span class=&quot;token-icon fallback&quot;>${escapeHtml((t.symbol || '?')[0])}</span>'">`
    : `<span class="token-icon fallback">${escapeHtml((t.symbol || '?')[0])}</span>`;
  return `
  <article class="card ${cls}">
    <div class="card-head">
      ${icon}
      <div class="token-id">
        <div class="token-name">${escapeHtml(t.name)}</div>
        <div class="token-sym">$${escapeHtml(t.symbol)} · ${escapeHtml(formatAge(t.createdAt))}</div>
      </div>
      <div class="score-badge ${badgeCls}"><span class="score-num">${score}</span><span class="score-label">${label}</span></div>
    </div>
    <div class="badges">
      <span class="badge chain-${t.chainId}">${escapeHtml(CHAIN_LABEL[t.chainId] || t.chainId)}</span>
      <span class="badge">${escapeHtml(dexLabel(t.dexId))}</span>
      <span class="badge">${escapeHtml(t.source === 'dexscreener' ? 'Dexscreener' : 'GeckoTerminal')}</span>
      ${t.security?.source === 'goplus' ? '<span class="badge">✓ GoPlus checked</span>' : ''}
    </div>
    <div class="metrics">
      <div><span>Price</span><b>${t.priceUsd ? '$' + t.priceUsd.toFixed(t.priceUsd < 0.01 ? 8 : 4) : '—'}</b></div>
      <div><span>24h change</span><b class="${chgCls}">${chg > 0 ? '+' : ''}${chg.toFixed(1)}%</b></div>
      <div><span>Liquidity</span><b>${formatUsd(t.liquidityUsd)}</b></div>
      <div><span>24h volume</span><b>${formatUsd(t.volumeH24)}</b></div>
      <div><span>Market cap</span><b>${formatUsd(t.marketCap ?? t.fdv)}</b></div>
      <div><span>Holders</span><b>${t.holders != null ? formatNum(t.holders) : '—'}</b></div>
    </div>
    <div>
      <div class="buybar-label"><span>Buys ${t.buysH24 || 0}</span><span>${buyPct}% buys</span><span>Sells ${t.sellsH24 || 0}</span></div>
      <div class="buybar"><div style="width:${buyPct}%"></div></div>
    </div>
    <details>
      <summary>Why this score (${reasons.length} signals)</summary>
      <ul class="reasons">${reasonItems}</ul>
    </details>
    <div class="card-foot">
      <a href="${escapeHtml(t.url)}" target="_blank" rel="noopener">View on ${escapeHtml(t.source === 'dexscreener' ? 'Dexscreener' : 'GeckoTerminal')} ↗</a>
      <button type="button" data-copy="${escapeHtml(t.address)}">Copy address</button>
      <span style="margin-left:auto">${escapeHtml(t.address.slice(0, 6))}…${escapeHtml(t.address.slice(-4))}</span>
    </div>
  </article>`;
}

function render() {
  const grid = $('tokenGrid');
  let tokens = [...registry.values()];
  // score all first (needed by filters/sort)
  tokens.forEach(t => { const s = scoreToken(t); t.score = s.score; });
  const filtered = sortTokens(applyFilters(tokens, filters), filters.sort);
  $('feedCount').textContent = filtered.length === tokens.length
    ? `${tokens.length} live launches tracked · sorted by ${filters.sort}`
    : `${filtered.length} of ${tokens.length} launches match your filters`;
  renderStats();
  if (!tokens.length) {
    grid.innerHTML = `<div class="empty-state">No live launches yet — check your connection and press Refresh.</div>`;
    return;
  }
  if (!filtered.length) {
    grid.innerHTML = `<div class="empty-state">No launches match your filters. Try lowering the minimums.</div>`;
    return;
  }
  grid.innerHTML = filtered.slice(0, 60).map(cardHtml).join('');
  grid.querySelectorAll('[data-copy]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(btn.dataset.copy); btn.textContent = 'Copied ✓'; setTimeout(() => { btn.textContent = 'Copy address'; }, 1500); }
      catch { btn.textContent = 'Copy failed'; }
    });
  });
}

async function refreshCycle() {
  if (paused) return;
  setStatus('loading', '● REFRESHING…');
  const cycleStart = Date.now();
  const seenBefore = new Set(registry.keys());
  const errors = [];
  let fresh = [];
  try { fresh.push(...await fetchDexscreenerNew()); }
  catch (e) { errors.push('Dexscreener: ' + e.message); }
  try { fresh.push(...await fetchGeckoNew()); }
  catch (e) { errors.push('GeckoTerminal: ' + e.message); }

  // merge into registry (prefer Dexscreener data when duplicated)
  let newCount = 0;
  for (const tok of fresh) {
    if (!tok.address) continue;
    const k = keyOf(tok);
    const existing = registry.get(k);
    if (!existing) {
      tok.firstSeenAt = cycleStart;
      tok.security = null;
      registry.set(k, tok);
      newCount++;
    } else {
      // update live metrics, keep first-seen + security
      Object.assign(existing, { ...tok, firstSeenAt: existing.firstSeenAt, security: existing.security, holders: existing.holders ?? tok.holders ?? null, topHolderPct: existing.topHolderPct ?? tok.topHolderPct ?? null });
    }
  }
  // prune tokens older than 48h to keep the list fresh
  for (const [k, t] of registry) {
    if (t.createdAt && Date.now() - t.createdAt > 48 * 3600 * 1000) registry.delete(k);
  }
  lastCycleNew = newCount;

  // GoPlus enrichment for EVM tokens missing security data
  const evmNew = [...registry.values()].filter(t => GOPLUS_CHAIN[t.chainId] && !t.security);
  if (evmNew.length) await enrichGoPlus(evmNew);

  // score + alert on newly seen tokens
  const newlySeen = [...registry.values()].filter(t => !seenBefore.has(keyOf(t)) && t.firstSeenAt >= cycleStart - 1000);
  for (const t of newlySeen) {
    const s = scoreToken(t); t.score = s.score;
    if (alertMatches(t, alertCriteria)) pushAlert(t);
  }

  if (!fresh.length && !registry.size) {
    lastFetchOk = false;
    setStatus('error', '● OFFLINE');
    showError('Could not reach Dexscreener or GeckoTerminal. Your connection may be down — retrying automatically in 45s. No data is faked; the list below is the last good data (if any).');
  } else {
    lastFetchOk = true;
    setStatus('live', '● LIVE');
    if (errors.length) showError('Partial data: ' + errors.join(' · ') + ' — showing launches from the sources that worked.');
    else showError(null);
    $('lastUpdated').textContent = formatTime(Date.now());
  }
  render();
}

function bindControls() {
  const syncFilterInputs = () => {
    $('searchInput').value = filters.search;
    $('chainFilter').value = filters.chain;
    $('dexFilter').value = filters.dex;
    $('sortSelect').value = filters.sort;
    $('minLiq').value = filters.minLiq;
    $('minVol').value = filters.minVol;
    $('minScore').value = filters.minScore;
  };
  const syncAlertInputs = () => {
    $('alertsEnabled').checked = alertCriteria.enabled;
    $('alertMinScore').value = alertCriteria.minScore;
    $('alertMinLiq').value = alertCriteria.minLiq;
    $('alertMinVol').value = alertCriteria.minVol;
    $('alertChain').value = alertCriteria.chain;
  };
  $('searchInput').addEventListener('input', e => { filters.search = e.target.value; savePrefs(); render(); });
  $('chainFilter').addEventListener('change', e => { filters.chain = e.target.value; savePrefs(); render(); });
  $('dexFilter').addEventListener('change', e => { filters.dex = e.target.value; savePrefs(); render(); });
  $('sortSelect').addEventListener('change', e => { filters.sort = e.target.value; savePrefs(); render(); });
  $('minLiq').addEventListener('input', e => { filters.minLiq = +e.target.value || 0; savePrefs(); render(); });
  $('minVol').addEventListener('input', e => { filters.minVol = +e.target.value || 0; savePrefs(); render(); });
  $('minScore').addEventListener('input', e => { filters.minScore = +e.target.value || 0; savePrefs(); render(); });
  $('resetBtn').addEventListener('click', () => {
    filters = { search: '', chain: 'all', dex: 'all', sort: 'score', minLiq: 0, minVol: 0, minScore: 0 };
    savePrefs(); syncFilterInputs(); render();
  });
  $('alertsEnabled').addEventListener('change', e => { alertCriteria.enabled = e.target.checked; savePrefs(); if (e.target.checked) beep(); });
  $('alertMinScore').addEventListener('input', e => { alertCriteria.minScore = +e.target.value || 0; savePrefs(); });
  $('alertMinLiq').addEventListener('input', e => { alertCriteria.minLiq = +e.target.value || 0; savePrefs(); });
  $('alertMinVol').addEventListener('input', e => { alertCriteria.minVol = +e.target.value || 0; savePrefs(); });
  $('alertChain').addEventListener('change', e => { alertCriteria.chain = e.target.value; savePrefs(); });
  $('testSoundBtn').addEventListener('click', beep);
  $('refreshBtn').addEventListener('click', () => { countdownLeft = REFRESH_MS / 1000; void refreshCycle(); });
  $('pauseBtn').addEventListener('click', () => {
    paused = !paused;
    $('pauseBtn').textContent = paused ? '▶ Resume' : '⏸ Pause';
    setStatus(paused ? 'loading' : 'live', paused ? '● PAUSED' : '● LIVE');
  });
  syncFilterInputs();
  syncAlertInputs();
}

if (isBrowser) {
  loadPrefs();
  bindControls();
  void refreshCycle();
  setInterval(() => {
    if (paused) return;
    countdownLeft -= 1;
    if (countdownLeft <= 0) { countdownLeft = REFRESH_MS / 1000; void refreshCycle(); }
    $('countdown').textContent = String(countdownLeft);
  }, 1000);
}

/* ---------------- Node mode (grader, offline) ---------------- */
// When this file runs under Node 22 there is no window or document: hand off to the
// offline grader pipeline in lib/node-run.ts, which reads the sealed snapshot and
// writes the ranked board, the dashboard data, the screenshots and the dossier to
// $MAKEFUN_OUTPUT_DIR. The browser build never takes this branch, and esbuild leaves
// the import external (see the build command in README.md).
const isNodeRuntime = typeof window === 'undefined' && typeof process !== 'undefined' && !!process.versions?.node;
if (isNodeRuntime) {
  void import('./lib/node-run.ts');
}
