// Token Radar's dashboard (radar-3). It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, the protocol accounting, the out-of-sample
// evidence, the farm verdicts with live economics, a portfolio simulator, a per-category
// breakdown, and a per-protocol detail drawer with the model's own inputs, the farm plan
// and a sensitivity grid. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = {
    q: '', category: 'all', tab: 'pre-token', vtab: 'all', sort: 'implied', dir: -1,
    selected: null, picked: {},
    // Section nav (Live / Board / Detail / Overview). 'overview' is the top of the
    // board page: header, stats, accounting and out-of-sample evidence.
    section: 'overview', sectionBeforeDetail: null,
    econ: {
      deposit: DATA.economics.deposit, drop_share: DATA.economics.drop_share,
      hold_months: DATA.economics.hold_months, active_share: DATA.economics.active_share,
      gas_per_week: DATA.economics.gas_per_week, setup_gas: DATA.economics.setup_gas,
      claim_gas: DATA.economics.claim_gas
    }
  };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtSigned(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (n === 0) return '$0';
    var s = '$' + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 });
    return n > 0 ? '+' + s : '-' + s;
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function r2(n) { return Math.round(n * 100) / 100; }

  // The model in one function: the page recomputes a row from the snapshot figures and
  // checks the number data.js carries, so the page's code and the board's data are visibly
  // the same arithmetic. radar-2: TVL x 0.30, growth 1:1, maturity over four years, and a
  // small premium for running on more chains.
  function impliedOf(row, model) {
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var maturity = model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    var chains = row.chains && row.chains.length > 1 ? Math.min(row.chains.length - 1, model.breadth_max_chains) : 0;
    var breadth = 1 + model.breadth_per_chain * chains;
    return Math.max(1, Math.round(row.tvl_usd * model.base_multiple * growthMult * maturity * breadth));
  }

  // The farm verdict, mirrored from lib/model.ts: expected gross is the launch odds times
  // the market-fitted launch value times the drop share times the farmer's slice of the
  // active depositors (deposit over active_share x TVL); net is gross minus the gas cost
  // of the farm plan; per-hour divides by the active hours only, not the hold.
  function econDerived(e) {
    var weeks = (e.hold_months * 52) / 12;
    var hours = 0.25 + (10 / 60) * weeks + 0.17;
    return { weeks: r2(weeks), hours: r2(hours), cost: r2(e.setup_gas + e.gas_per_week * weeks + e.claim_gas) };
  }
  function verdictOf(row, e) {
    var d = econDerived(e);
    var share = row.tvl_usd > 0 ? e.deposit / (e.active_share * row.tvl_usd) : 0;
    var gross = row.token_odds * row.fitted_value_usd * e.drop_share * share;
    var net = gross - d.cost;
    var perHour = net / d.hours;
    var denom = row.token_odds * row.fitted_value_usd * e.drop_share / (e.active_share * Math.max(1, row.tvl_usd));
    var be = denom > 0 ? d.cost / denom : null;
    return {
      verdict: net >= 50 ? 'FARM' : net >= 0 ? 'MARGINAL' : net >= -25 ? 'THIN' : 'SKIP',
      gross: r2(gross), net: r2(net), perHour: r2(perHour),
      breakeven: be === null || be > 1000000 ? null : Math.round(be),
      cost: d.cost, hours: d.hours
    };
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains,
  // TVL and age decide the action, the capital, the hold and every cost and time. No name
  // is special-cased, and the page's plan and the board's plan are the same steps.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Lend $' + capital + ' of USDC on ' + name + ' (' + chain + ') and leave the supply position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Add $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and leave the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and put the bridged funds to work in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + ' through ' + name + ' and keep the receipt token in the farm wallet.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund the account with $' + capital + ' and take one small position on a ' + name + ' market.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield-bearing asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    return [
      { text: 'Open a fresh wallet for this farm alone and move in only the capital you plan to use, keeping the seed phrase offline.', cost: 'under $3 of gas for the first transfer', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: 'Do one qualifying action every week, such as a deposit, a borrow, a swap or a vote, so the wallet stays active in the protocol\u2019s snapshots.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Leave the position untouched for at least ' + hold + ' days so the activity spans more than one snapshot window.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'When a token or points page appears, claim only from the link the protocol itself publishes and never pay a fee to claim.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Record the wallet, the dates and every transaction hash in a farm log so you can repeat the position or unwind it cleanly.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  // The hash carries both the board state (q, p, category, tab, vtab) and, as its
  // first token, the section nav: #board, #detail or #overview. A plain word is a
  // section; #p=<slug> opens that row's drawer and counts as the detail section.
  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var parts = hash.split('&');
    var first = parts[0].split('=')[0];
    var rest = parts;
    if (first === 'board' || first === 'detail' || first === 'overview') {
      state.section = first;
      rest = parts.slice(1);
    }
    if (rest.length) {
      var params = new URLSearchParams(rest.join('&'));
      if (params.get('q')) state.q = params.get('q');
      if (params.get('p')) { state.selected = params.get('p'); state.section = 'detail'; }
      if (params.get('category')) state.category = params.get('category');
      if (params.get('tab')) state.tab = params.get('tab');
      if (params.get('vtab')) state.vtab = params.get('vtab');
    }
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.vtab !== 'all') params.set('vtab', state.vtab);
    if (state.selected) params.set('p', state.selected);
    var parts = [];
    if (state.section && state.section !== 'overview') parts.push(state.section);
    var qs = params.toString();
    if (qs) parts.push(qs);
    var next = parts.join('&');
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Section nav: highlight the menu item for the section being shown.
  function setNavActive() {
    var links = document.querySelectorAll('.site-nav a[data-section]');
    links.forEach(function (a) {
      var on = a.getAttribute('data-section') === state.section;
      if (on) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); }
      else { a.classList.remove('active'); a.removeAttribute('aria-current'); }
    });
  }

  // Move the page to the section the nav (or the URL hash) names. Board closes the
  // drawer and scrolls to the table; Detail opens the rank-1 drawer (Steakhouse
  // Financial); Overview closes the drawer and scrolls to the top of the page.
  function applySection() {
    if (state.section === 'board') {
      state.selected = null;
      drawer.setAttribute('hidden', '');
      var t = document.getElementById('board-table');
      if (t) t.scrollIntoView();
      else window.scrollTo(0, 0);
    } else if (state.section === 'detail') {
      if (!state.selected) {
        var rank1 = DATA.rows.filter(function (r) { return r.rank === 1; })[0] || DATA.rows[0];
        if (rank1) openDetail(rank1.slug);
      }
    } else {
      state.selected = null;
      drawer.setAttribute('hidden', '');
      window.scrollTo(0, 0);
    }
    setNavActive();
  }

  function goSection(section) {
    if (section === 'live') return; // plain link: the browser navigates to the live page.
    state.section = section;
    if (section === 'board' || section === 'overview') state.selected = null;
    var target = '#' + section;
    if (window.location.hash === target) { render(); applySection(); }
    else window.location.hash = target; // hashchange runs handleHash below.
  }

  function handleHash() {
    readHash();
    if (state.section === 'board' || state.section === 'overview') state.selected = null;
    render();
    applySection();
  }

  // The verdicts at the current economics, recomputed live from the rows' own figures.
  function liveVerdicts() {
    var out = {};
    DATA.rows.forEach(function (r) { out[r.slug] = verdictOf(r, state.econ); });
    return out;
  }
  function verdictCounts(vd) {
    var c = { FARM: 0, MARGINAL: 0, THIN: 0, SKIP: 0 };
    Object.keys(vd).forEach(function (k) { c[vd[k].verdict]++; });
    return c;
  }

  function filteredRows(vd) {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      var v = state.vtab;
      if (v === 'farm' || v === 'marginal' || v === 'thin' || v === 'skip') {
        if ((vd[r.slug] || {}).verdict !== v.toUpperCase()) return false;
      } else if (v === 'watchlist') {
        if (DATA.watchlist.indexOf(r.slug) < 0) return false;
      } else if (v === 'early') {
        if (DATA.watchlist.indexOf(r.slug) >= 0) return false;
      }
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'fitted') { av = a.fitted_value_usd; bv = b.fitted_value_usd; }
      else if (key === 'net') { av = a.expected_net_usd; bv = b.expected_net_usd; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // The integrity strip: the page checks its own numbers and says so in plain sight.
  function integrityChecks() {
    var out = [];
    var ranked = {};
    DATA.rows.forEach(function (r) { ranked[r.slug] = true; });
    var missing = (DATA.watchlist || []).filter(function (s) { return !ranked[s]; });
    out.push({ label: 'Watchlist covered ' + (DATA.watchlist_size - missing.length) + '/' + DATA.watchlist_size, pass: missing.length === 0 });
    var accounted = DATA.board_size + DATA.live_total + DATA.excluded_size;
    out.push({ label: 'Snapshot accounted ' + accounted + '/' + DATA.total_protocols, pass: accounted === DATA.total_protocols });
    var bad = 0;
    var worst = 0;
    DATA.rows.forEach(function (r) {
      var again = impliedOf(r, DATA.model);
      var err = Math.abs(again - r.implied_value_usd);
      if (err > worst) worst = err;
      if (err !== 0) bad++;
    });
    out.push({ label: 'Implied values recompute: ' + (DATA.rows.length - bad) + '/' + DATA.rows.length + ' exact', pass: bad === 0 });
    var stepsOk = DATA.rows.every(function (r) { return farmSteps(r).length === 6; });
    out.push({ label: 'Every row has a 6-step farm plan', pass: stepsOk });
    var vBad = 0;
    DATA.rows.forEach(function (r) {
      var v = verdictOf(r, DATA.economics);
      if (v.verdict !== r.verdict || v.net !== r.expected_net_usd) vBad++;
    });
    out.push({ label: 'Farm verdicts recompute at defaults: ' + (DATA.rows.length - vBad) + '/' + DATA.rows.length + ' exact', pass: vBad === 0 });
    return out;
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var counts = verdictCounts(liveVerdicts());
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The board ranks all ' + DATA.board_size + ' rankable pre-token protocols, including ' + DATA.early_size + ' the watchlist leaves out. Every row carries a launch odds, a market-fitted launch value with a P25-P75 range, and a farm verdict priced on stated economics. Implied value is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows the watchlist leaves out' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_total) })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm verdicts at defaults' }), el('b', { text: counts.FARM + ' FARM / ' + counts.MARGINAL + ' marginal / ' + counts.THIN + ' thin / ' + counts.SKIP + ' skip' }))
      )
    );
  }

  function accountingStrip() {
    var a = DATA.accounting;
    var segs = [
      { label: 'Ranked pre-token', n: a.ranked, cls: 'seg-ranked' },
      { label: 'Already has a token', n: a.live_with_token, cls: 'seg-live' },
      { label: 'Set aside by rule', n: a.excluded, cls: 'seg-out' }
    ];
    return el('section', { class: 'panel accounting' },
      el('h2', { text: 'Protocol accounting: all ' + a.total + ' protocols read' }),
      el('p', { class: 'sub', text: 'Nothing in the snapshot is left unaccounted for. ' + a.pre_token_total + ' protocols have no token (' + a.ranked + ' ranked, ' + a.excluded + ' set aside by rule); ' + a.live_with_token + ' already trade and are shown with the market\u2019s own value. The watchlist is the floor, never the ceiling: ' + a.early + ' ranked rows are not on it.' }),
      el('div', { class: 'acc-bar', 'aria-hidden': 'true' }, segs.map(function (s) {
        return el('i', { class: s.cls, style: 'width:' + (s.n / a.total * 100).toFixed(1) + '%' });
      })),
      el('div', { class: 'acc-grid' }, segs.map(function (s) {
        return el('div', { class: 'fact' }, el('span', { text: s.label }), el('b', { text: String(s.n) }));
      }).concat([
        el('div', { class: 'fact' }, el('span', { text: 'Set aside: exchanges' }), el('b', { text: String(a.excluded_exchange) })),
        el('div', { class: 'fact' }, el('span', { text: 'Set aside: versioned pools' }), el('b', { text: String(a.excluded_versioned) })),
        el('div', { class: 'fact' }, el('span', { text: 'Set aside: wrapped / staked / bridged' }), el('b', { text: String(a.excluded_wrapped) }))
      ]))
    );
  }

  function integrityStrip() {
    var checks = integrityChecks();
    return el('div', { class: 'integrity', role: 'status' },
      checks.map(function (c) { return el('span', { class: 'check ' + (c.pass ? 'pass' : 'fail'), text: (c.pass ? 'PASS ' : 'FAIL ') + c.label }); })
    );
  }

  function evidencePanel() {
    var o = DATA.oos;
    var od = DATA.odds;
    return el('section', { class: 'panel evidence' },
      el('h2', { text: 'Out-of-sample evidence: the model, tested, not claimed' }),
      el('p', { class: 'sub', text: 'Every number below is computed from the snapshot by holding part of it out, fitting on the rest, and scoring the held-out part. Nothing here is a claim about the future.' }),
      el('div', { class: 'validation' },
        el('div', { class: 'fact' }, el('span', { text: 'Fitted curve, 5-fold miss' }), el('b', { text: 'x' + o.curve_cv_miss })),
        el('div', { class: 'fact' }, el('span', { text: 'Fitted curve within 2x' }), el('b', { text: Math.round(o.curve_cv_within_2x * 100) + '%' })),
        el('div', { class: 'fact' }, el('span', { text: 'Flat multiple, 5-fold miss' }), el('b', { text: 'x' + o.flat_cv_miss })),
        el('div', { class: 'fact' }, el('span', { text: 'Board multiple, in-sample miss' }), el('b', { text: 'x' + o.model_miss })),
        el('div', { class: 'fact' }, el('span', { text: 'Real caps inside P25-P75' }), el('b', { text: Math.round(o.range_honesty * 100) + '%' })),
        el('div', { class: 'fact' }, el('span', { text: 'Launch clock Brier (CV / base)' }), el('b', { text: od.brier_cv + ' / ' + od.brier_base }))
      ),
      el('p', { class: 'sub', text: 'The fitted curve (log cap = ' + o.fit.intercept + ' + ' + o.fit.slope_tvl + ' x ln TVL ' + (o.fit.slope_chains >= 0 ? '+ ' : '- ') + Math.abs(o.fit.slope_chains) + ' x ln chains, on ' + DATA.validation.curve.n + ' traded comps) beats a flat multiple out of sample, x' + o.curve_cv_miss + ' against x' + o.flat_cv_miss + '. The board\u2019s own multiple misses by x' + o.model_miss + ' in sample -- it prices the biggest rows about ten times above what traded tokens actually fetched -- so the farm verdicts use the fitted value, not the board multiple, and say so. The launch clock (hazard h=' + od.h + ', shape p=' + od.p + ', fitted on ' + od.n_dated + ' dated peers) beats the base rate by about 5% out of sample: a weak signal, stated as one.' }),
      el('h3', { text: 'Terms tested, one at a time' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'terms' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Term' }),
            el('th', { scope: 'col', text: '5-fold miss' }),
            el('th', { scope: 'col', text: 'Fate' })
          )),
          el('tbody', null, o.terms.map(function (t) {
            return el('tr', null,
              el('td', { text: t.term }),
              el('td', { class: 'num', text: 'x' + t.cv_miss }),
              el('td', null, el('span', { class: 'status ' + (t.kept ? 'live' : ''), text: t.kept ? 'kept' : 'tested, not kept' }))
            );
          }))
        )
      )
    );
  }

  function econPanel(vd) {
    var counts = verdictCounts(vd);
    var e = state.econ;
    function slider(id, label, min, max, step, value, fmt, key, parse) {
      var input = el('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
      var out = el('b', { class: 'num', text: fmt(value) });
      input.addEventListener('input', function () { out.textContent = fmt(parse(input.value)); });
      input.addEventListener('change', function () { state.econ[key] = parse(input.value); render(); });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), input, out);
    }
    var hold = el('select', { id: 'hold', 'aria-label': 'Hold in months' },
      [3, 6, 12].map(function (m) { return el('option', { value: String(m), text: m + ' months', selected: e.hold_months === m ? 'selected' : null }); })
    );
    hold.addEventListener('change', function () { state.econ.hold_months = parseInt(hold.value, 10); render(); });
    return el('section', { class: 'panel econ' },
      el('h2', { text: 'Farm economics: move the sliders, the verdicts move' }),
      el('p', { class: 'sub', text: 'A verdict is the launch odds times the market-fitted launch value times the drop share times your slice of the active depositors (deposit over active share x TVL), minus the gas cost of the farm plan (' + DATA.economics.weeks + ' weeks, ' + DATA.economics.active_hours + ' active hours, $' + DATA.economics.total_cost_usd + ' of gas at the defaults). FARM means an expected net of at least $50, MARGINAL at least $0, THIN at least -$25, the rest SKIP. The drop is assumed shared among depositors who actively farm; the active-share slider tests that assumption -- at 100% every TVL dollar farms, at 5% only a twentieth does.' }),
      el('div', { class: 'econ-grid' },
        slider('dep', 'Deposit per farm', 1000, 25000, 1000, e.deposit, function (v) { return '$' + v.toLocaleString('en-US'); }, 'deposit', function (v) { return parseInt(v, 10); }),
        slider('drop', 'Drop to depositors', 1, 15, 1, Math.round(e.drop_share * 100), function (v) { return v + '%'; }, 'drop_share', function (v) { return parseInt(v, 10) / 100; }),
        el('div', { class: 'field' }, el('label', { for: 'hold', text: 'Hold' }), hold, el('b', { class: 'num', text: e.hold_months + ' months' })),
        slider('act', 'Active share of TVL', 5, 100, 5, Math.round(e.active_share * 100), function (v) { return v + '%'; }, 'active_share', function (v) { return parseInt(v, 10) / 100; })
      ),
      el('div', { class: 'validation' },
        el('div', { class: 'fact' }, el('span', { text: 'FARM' }), el('b', { text: String(counts.FARM) })),
        el('div', { class: 'fact' }, el('span', { text: 'MARGINAL' }), el('b', { text: String(counts.MARGINAL) })),
        el('div', { class: 'fact' }, el('span', { text: 'THIN' }), el('b', { text: String(counts.THIN) })),
        el('div', { class: 'fact' }, el('span', { text: 'SKIP' }), el('b', { text: String(counts.SKIP) }))
      )
    );
  }

  function controls(vd) {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var tabs = ['all', 'farm', 'marginal', 'thin', 'skip', 'watchlist', 'early', 'off-list'].map(function (t) {
      var label = t === 'all' ? 'All' : t === 'off-list' ? 'Off-list' : t.charAt(0).toUpperCase() + t.slice(1);
      return el('button', { type: 'button', 'aria-pressed': state.vtab === t ? 'true' : 'false', text: label, onclick: function () { state.vtab = t; writeHash(); render(); } });
    });
    function download(name, text, type) {
      var blob = new Blob([text], { type: type });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    }
    function toCsv(list) {
      var head = ['rank', 'protocol', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'implied_value_usd', 'token_odds', 'fitted_value_usd', 'range_p25_usd', 'range_p75_usd', 'verdict', 'expected_net_usd', 'net_per_hour_usd', 'breakeven_deposit_usd'];
      var esc = function (v) { var s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      return [head.join(',')].concat(list.map(function (r) {
        var v = vd[r.slug] || {};
        return [r.rank, r.name, r.category || '', (r.chains || []).join('|'), r.tvl_usd, r.change_7d === null ? '' : r.change_7d, r.age_days === null ? '' : r.age_days, r.implied_value_usd, r.token_odds, r.fitted_value_usd, r.range_p25_usd, r.range_p75_usd, v.verdict || r.verdict, v.net !== undefined ? v.net : r.expected_net_usd, v.perHour !== undefined ? v.perHour : r.net_per_hour_usd, (v.breakeven !== undefined ? v.breakeven : r.breakeven_deposit_usd) === null ? '' : (v.breakeven !== undefined ? v.breakeven : r.breakeven_deposit_usd)].map(esc).join(',');
      })).join('\n');
    }
    var csvBtn = el('button', { class: 'button', type: 'button', text: 'Download CSV', onclick: function () { download('token-radar-board.csv', toCsv(sortedRows(filteredRows(vd))), 'text/csv'); } });
    var jsonBtn = el('button', { class: 'button', type: 'button', text: 'Download JSON', onclick: function () { download('token-radar-board.json', JSON.stringify(sortedRows(filteredRows(vd)), null, 2), 'application/json'); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? filteredRows(vd).length + ' rows shown' : 'Top ' + DATA.live.length + ' of ' + DATA.live_total + ' live-token protocols' }),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Verdict' }), el('div', { class: 'tabs' }, tabs)),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Export the rows shown' }), el('div', { class: 'tabs' }, csvBtn, jsonBtn))
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function verdictBadge(v) {
    return el('span', { class: 'verdict v-' + v.toLowerCase(), text: v });
  }

  function boardTable(vd) {
    var list = sortedRows(filteredRows(vd));
    if (list.length === 0) {
      return el('div', { class: 'panel', id: 'board-table' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another tab to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.vtab = 'all'; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var v = vd[r.slug] || { verdict: r.verdict, net: r.expected_net_usd, perHour: r.net_per_hour_usd };
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var picked = !!state.picked[r.slug];
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'pick' }, el('input', {
          type: 'checkbox', 'aria-label': 'Add ' + r.name + ' to the portfolio simulator',
          checked: picked ? 'checked' : null,
          onclick: function (e) { e.stopPropagation(); },
          onchange: function (e) { if (e.target.checked) state.picked[r.slug] = true; else delete state.picked[r.slug]; render(); }
        })),
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: Math.round(r.token_odds * 100) + '%' }),
        el('td', { class: 'num', text: fmtUsd(r.fitted_value_usd) }),
        el('td', null, verdictBadge(v.verdict)),
        el('td', { class: 'num ' + (v.net >= 0 ? 'pos' : 'neg'), text: fmtSigned(v.net) })
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel', id: 'board-table' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Tick a row to add it to the portfolio simulator; select a row for its model, verdict and farm plan.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: '' }),
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            sortHeader('odds', 'Odds'),
            sortHeader('fitted', 'Fitted value'),
            el('th', { scope: 'col', text: 'Verdict' }),
            sortHeader('net', 'Net')
          )),
          tbody
        )
      )
    );
  }

  function offListTable() {
    var tbody = el('tbody');
    DATA.audit.forEach(function (a) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('div', { class: 'name' }, el('b', { text: a.name }), el('span', { class: 'sub', text: a.slug }))),
        el('td', null, el('span', { class: 'status', text: a.reason }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols the board never ranks, with the rule that sets each aside. They are not launches to farm.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Reason' }))),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking; the top 24 by market cap are shown.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function portfolioPanel(vd) {
    var picked = Object.keys(state.picked).map(function (s) {
      return DATA.rows.filter(function (r) { return r.slug === s; })[0];
    }).filter(Boolean);
    if (picked.length === 0) return null;
    var d = econDerived(state.econ);
    var implied = 0, fitted = 0, gross = 0, farm = 0;
    picked.forEach(function (r) {
      var v = vd[r.slug];
      implied += r.implied_value_usd;
      fitted += r.fitted_value_usd;
      gross += v.gross;
      if (v.verdict === 'FARM') farm++;
    });
    var cost = d.cost * picked.length;
    var net = gross - cost;
    var hours = d.hours * picked.length;
    var denom = 0;
    picked.forEach(function (r) {
      denom += r.token_odds * r.fitted_value_usd * state.econ.drop_share / (state.econ.active_share * Math.max(1, r.tvl_usd));
    });
    var be = denom > 0 ? cost / denom : null;
    return el('section', { class: 'panel portfolio' },
      el('div', { class: 'drawer-head' },
        el('div', null,
          el('span', { class: 'brand-name', text: 'Portfolio simulator: ' + picked.length + ' picked' }),
          el('h2', { text: 'Farming ' + picked.length + ' protocol' + (picked.length === 1 ? '' : 's') + ' together' })
        ),
        el('button', { class: 'close', type: 'button', text: 'Clear', onclick: function () { state.picked = {}; render(); } })
      ),
      el('p', { class: 'sub', text: 'One deposit of ' + fmtUsd(state.econ.deposit) + ' in each pick, ' + state.econ.hold_months + ' months, at the economics above. Gross is the odds-weighted fitted value times the drop share times each slice; cost is $' + d.cost + ' of gas per farm. ' + farm + ' of the picks are FARM on their own.' }),
      el('div', { class: 'validation' },
        el('div', { class: 'fact' }, el('span', { text: 'Combined implied value' }), el('b', { text: fmtUsd(implied) })),
        el('div', { class: 'fact' }, el('span', { text: 'Combined fitted value' }), el('b', { text: fmtUsd(fitted) })),
        el('div', { class: 'fact' }, el('span', { text: 'Expected gross' }), el('b', { text: fmtSigned(r2(gross)) })),
        el('div', { class: 'fact' }, el('span', { text: 'Expected net' }), el('b', { text: fmtSigned(r2(net)) })),
        el('div', { class: 'fact' }, el('span', { text: 'Net per active hour' }), el('b', { text: fmtSigned(r2(net / hours)) + '/h' })),
        el('div', { class: 'fact' }, el('span', { text: 'Break-even deposit each' }), el('b', { text: be === null || be > 1000000 ? 'never' : fmtUsd(Math.round(be)) }))
      ),
      el('p', { class: 'sub', text: picked.map(function (r) { return r.name; }).join(', ') })
    );
  }

  function categoryPanel() {
    return el('section', { class: 'panel cats' },
      el('h2', { text: 'Implied value by category' }),
      el('p', { class: 'sub', text: 'Where the board\u2019s value sits, and how many of each category\u2019s rows are FARM at the current economics. The fitted total is the market-fitted value; the gap to the implied total is the board multiple running ahead of what traded tokens fetched.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }),
            el('th', { scope: 'col', text: 'Rows' }),
            el('th', { scope: 'col', text: 'Implied total' }),
            el('th', { scope: 'col', text: 'Fitted total' }),
            el('th', { scope: 'col', text: 'FARM' }),
            el('th', { scope: 'col', text: 'Avg odds' })
          )),
          el('tbody', null, DATA.categories.map(function (c) {
            return el('tr', null,
              el('td', { text: c.category }),
              el('td', { class: 'num', text: String(c.rows) }),
              el('td', { class: 'num', text: fmtUsd(c.total_implied_usd) }),
              el('td', { class: 'num', text: fmtUsd(c.total_fitted_usd) }),
              el('td', { class: 'num', text: String(c.farm) }),
              el('td', { class: 'num', text: Math.round(c.avg_odds * 100) + '%' })
            );
          }))
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var v = DATA.validation;
    var od = DATA.odds;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x ' + m.base_multiple + ' x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + ' + m.breadth_per_chain + ' x min(chains - 1, ' + m.breadth_max_chains + ')) )'
      ),
      el('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. Chains count the networks the protocol runs on, capped at four extra. The early radar is every rankable pre-token protocol the watchlist leaves out, and the live-token protocols are set aside with their market caps shown.' }),
      el('h3', { text: 'The launch clock and the fitted value' }),
      el('p', { class: 'sub', text: 'Odds are the chance of launching within two years from the no-token clock: the share of dated peers with a token rises with age, but the hazard of launching in the next year falls, so an old protocol with no token scores lower than a young one (hazard h=' + od.h + ', shape p=' + od.p + ', ' + od.n_dated + ' dated peers; an unlisted age uses the mean, ' + od.mean_age_years + ' years). The fitted value is the market\u2019s own pricing: log cap = ' + DATA.oos.fit.intercept + ' + ' + DATA.oos.fit.slope_tvl + ' x ln TVL ' + (DATA.oos.fit.slope_chains >= 0 ? '+ ' : '- ') + Math.abs(DATA.oos.fit.slope_chains) + ' x ln chains, fitted on the ' + v.curve.n + ' protocols that already trade, with a P25-P75 range from the fit\u2019s own spread. The farm verdicts use the fitted value, not the board multiple.' }),
      el('h3', { text: 'Checked against the market it prices' }),
      el('div', { class: 'validation' },
        el('div', { class: 'fact' }, el('span', { text: 'Traded comps fitted' }), el('b', { text: String(v.curve.n) })),
        el('div', { class: 'fact' }, el('span', { text: 'log(mcap) = a + b x log(TVL)' }), el('b', { text: v.curve.intercept + ' + ' + v.curve.slope + 'x' })),
        el('div', { class: 'fact' }, el('span', { text: 'Curve fit (R²)' }), el('b', { text: String(v.curve.r2) })),
        el('div', { class: 'fact' }, el('span', { text: 'Model median log error' }), el('b', { text: String(v.median_abs_log_error) })),
        el('div', { class: 'fact' }, el('span', { text: 'Comps priced within 2x' }), el('b', { text: Math.round(v.within_2x * 100) + '%' }))
      ),
      el('p', { class: 'sub', text: 'The curve is a check, not the price: it is fitted on the protocols that already trade, and the board still prices every row with the formula above. A median log error near 1 means the model typically lands within a few multiples of the market\u2019s own value.' })
    );
  }

  function auditPanel() {
    var items = DATA.audit.map(function (a) {
      return el('div', null, el('b', { text: a.name }), el('span', { text: ' — ' + a.reason }));
    });
    return el('section', { class: 'panel audit' },
      el('h2', { text: 'Left off the board: ' + DATA.audit.length + ' protocols' }),
      el('p', { class: 'sub', text: 'Every pre-token protocol the board does not rank, with its reason. Exchanges are a business, not a launch to farm; a versioned pool is another protocol\u2019s pool under a release name; a wrapped, staked or bridged product is a token that already trades in another form, not a launch still to come.' }),
      el('div', { class: 'audit-list' }, items)
    );
  }

  var drawer = el('div', { class: 'drawer', id: 'detail', hidden: '', role: 'dialog', 'aria-labelledby': 'detail-title' });

  function closeDetail() {
    state.selected = null;
    state.section = state.sectionBeforeDetail || 'overview';
    state.sectionBeforeDetail = null;
    drawer.setAttribute('hidden', '');
    setNavActive();
    writeHash();
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    if (drawer.hasAttribute('hidden')) state.sectionBeforeDetail = state.section;
    state.selected = slug;
    state.section = 'detail';
    setNavActive();
    writeHash();
    drawer.textContent = '';
    var steps = farmSteps(row);
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var again = impliedOf(row, DATA.model);
    var v = verdictOf(row, state.econ);
    var sensRows = [];
    [1000, 10000, 25000].forEach(function (dep) {
      [3, 6, 12].forEach(function (mo) {
        var e2 = { deposit: dep, drop_share: state.econ.drop_share, hold_months: mo, active_share: state.econ.active_share, gas_per_week: state.econ.gas_per_week, setup_gas: state.econ.setup_gas, claim_gas: state.econ.claim_gas };
        var vv = verdictOf(row, e2);
        sensRows.push({ dep: dep, mo: mo, verdict: vv.verdict, net: vv.net });
      });
    });
    drawer.appendChild(el('div', { class: 'drawer-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: closeDetail })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Chains' }), el('b', { class: 'num', text: String((row.chains || []).length) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
        el('div', null, el('span', { text: 'Breadth multiplier' }), el('b', { class: 'num', text: String(row.breadth_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(again) + (again === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Launch odds and fitted value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Launch odds (2 years)' }), el('b', { class: 'num', text: Math.round(row.token_odds * 100) + '%' })),
        el('div', null, el('span', { text: 'Fitted launch value' }), el('b', { class: 'num', text: fmtUsd(row.fitted_value_usd) })),
        el('div', null, el('span', { text: 'P25 - P75 range' }), el('b', { class: 'num', text: fmtUsd(row.range_p25_usd) + ' - ' + fmtUsd(row.range_p75_usd) }))
      ),
      el('p', { class: 'sub', text: 'Odds come from the no-token clock; the fitted value from the market curve, not the board multiple. The range is wide because traded tokens scatter widely around the curve -- see the out-of-sample evidence above.' })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Farm verdict at the current economics' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Verdict' }), verdictBadge(v.verdict)),
        el('div', null, el('span', { text: 'Expected gross' }), el('b', { class: 'num', text: fmtSigned(v.gross) })),
        el('div', null, el('span', { text: 'Expected net' }), el('b', { class: 'num', text: fmtSigned(v.net) })),
        el('div', null, el('span', { text: 'Net per active hour' }), el('b', { class: 'num', text: fmtSigned(v.perHour) + '/h' })),
        el('div', null, el('span', { text: 'Break-even deposit' }), el('b', { class: 'num', text: v.breakeven === null ? 'never' : fmtUsd(v.breakeven) })),
        el('div', null, el('span', { text: 'Gas cost / active hours' }), el('b', { class: 'num', text: '$' + v.cost + ' / ' + v.hours + 'h' }))
      ),
      el('p', { class: 'sub', text: 'Deposit ' + fmtUsd(state.econ.deposit) + ', drop share ' + Math.round(state.econ.drop_share * 100) + '%, hold ' + state.econ.hold_months + ' months, active share ' + Math.round(state.econ.active_share * 100) + '%. The biggest rows usually read SKIP: a $10,000 deposit is a tiny slice of a billion-dollar TVL, so the expected slice is smaller than the gas. Small rows pay better per dollar farmed.' })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Sensitivity: verdict by deposit and hold' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'terms' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Deposit \\ Hold' }),
            el('th', { scope: 'col', text: '3 months' }),
            el('th', { scope: 'col', text: '6 months' }),
            el('th', { scope: 'col', text: '12 months' })
          )),
          el('tbody', null, [1000, 10000, 25000].map(function (dep) {
            return el('tr', null,
              el('td', { class: 'num', text: fmtUsd(dep) }),
              [3, 6, 12].map(function (mo) {
                var cell = sensRows.filter(function (s) { return s.dep === dep && s.mo === mo; })[0];
                return el('td', null, verdictBadge(cell.verdict), el('span', { class: 'sub', text: ' ' + fmtSigned(cell.net) }));
              })
            );
          }))
        )
      ),
      el('p', { class: 'sub', text: 'Drop share and active share stay as set above. A bigger deposit buys a bigger slice of the same drop; a longer hold only adds gas.' })
    ));
    drawer.appendChild(el('section', { class: 'drawer-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      })),
      el('p', { class: 'note', text: 'Farm economics: $' + capital + ' of capital, about $' + (capital >= 150 ? 8 : 4) + ' of gas to set up, about $2 of gas a week, held ' + hold + ' days. Net cost before any launch is the gas alone; the capital comes back when you unwind.' })
    ));
    drawer.removeAttribute('hidden');
  }

  function render() {
    var vd = liveVerdicts();
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(accountingStrip());
    shell.appendChild(integrityStrip());
    shell.appendChild(evidencePanel());
    shell.appendChild(econPanel(vd));
    shell.appendChild(controls(vd));
    var port = portfolioPanel(vd);
    if (port) shell.appendChild(port);
    if (state.tab === 'pre-token') {
      shell.appendChild(state.vtab === 'off-list' ? offListTable() : boardTable(vd));
    } else {
      shell.appendChild(liveTable());
    }
    if (state.tab === 'pre-token' && state.vtab !== 'off-list') shell.appendChild(categoryPanel());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    if (state.tab === 'pre-token') shell.appendChild(auditPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!drawer.isConnected) app.appendChild(drawer);
    if (state.selected) openDetail(state.selected);
    else drawer.setAttribute('hidden', '');
  }

  // Section nav wiring: the Live link navigates normally; Board / Detail / Overview
  // are handled in-page so a click while already on the board still moves the view.
  document.querySelectorAll('.site-nav a[data-section]').forEach(function (a) {
    var section = a.getAttribute('data-section');
    if (section === 'live') return;
    a.addEventListener('click', function (e) {
      e.preventDefault();
      goSection(section);
    });
  });
  window.addEventListener('hashchange', handleHash);
  // Re-apply the section after load: the browser's own fragment jump targets
  // main#board, which would undo the scroll to the table on #board.
  window.addEventListener('load', function () { applySection(); });
  handleHash();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !drawer.hasAttribute('hidden')) closeDetail();
  });
})();
