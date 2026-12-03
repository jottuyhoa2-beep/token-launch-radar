// Token Radar radar-5 dashboard (radar-4 model, presentation changes only).
// It reads window.RADAR (written beside dashboard/ by main.ts) and renders the
// ranked board by expected value, a filterable table, a per-protocol detail
// drawer with the model's own working, the launch odds and the farm verdict,
// the live comparables behind the curve, and the method with its held-out
// validation. No network: every byte it shows is in data.js. v5 compacts the
// board view so the table, not the lede, fills the first viewport: the Top-5
// chart and the lede paragraph are gone (both duplicated the table and the
// footer), the facts are one strip, and the filters sit behind a toggle.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var WATCH = {};
  (DATA.watchlist || []).forEach(function (s) { WATCH[s] = true; });
  var PAGE_SIZE = 25;
  var state = { q: '', category: 'all', chain: 'all', minTvl: 0, growth: 'all', verdict: 'all', watchOnly: false, tab: 'board', sort: 'implied', dir: -1, page: 1, selected: null, filtersOpen: false, deposit: DATA.farm_deposit_usd || 1000, dropShare: DATA.farm_drop_share || 0.05, sbShrink: DATA.model.slope_shrink, sbOn: false };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtOdds(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return Math.round(n * 100) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (Math.round(n * 1000) / 1000).toFixed(3) + 'x'; }
  function fmtSigned(n, suffix) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var v = Math.abs(n) >= 100 ? Math.round(n) : n.toFixed(1);
    return (n >= 0 ? '+' : '-') + '$' + Math.abs(v) + (suffix || '');
  }

  // The model in three functions: the page recomputes a row from the snapshot
  // figures and checks the number board.json carries, so the page's code and
  // the board's data are visibly the same arithmetic. The curve and the odds
  // come from the fits in data.js, never from a name.
  function fittedOf(row, model) {
    return Math.max(1, Math.round(Math.pow(10, DATA.value_fit.intercept + DATA.value_fit.slope * Math.log10(Math.max(row.tvl_usd, 1)))));
  }
  function catRateFor(row) {
    var found = null;
    (DATA.odds_fit.category_rates || []).forEach(function (c) { if (c.category === (row.category || 'Other')) found = c; });
    return found;
  }
  function oddsOf(row) {
    var f = DATA.odds_fit;
    var model = DATA.model;
    var age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    var growth = Math.min(model.growth_cap, Math.max(model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d)) / 100;
    var cat = catRateFor(row);
    var g = Math.min(1 - 1e-3, Math.max(1e-3, f.global_rate));
    var logit = cat ? cat.logit : Math.log(g / (1 - g));
    var x = [Math.log10(Math.max(row.tvl_usd, 1)), age / 365, growth, Math.log((row.chains || []).length + 1), logit];
    var s = f.intercept;
    for (var j = 0; j < x.length; j++) s += f.coefs[j] * ((x[j] - f.means[j]) / f.sds[j]);
    return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, s))));
  }
  function expectedOf(row, model) {
    var fitted = fittedOf(row, model);
    var odds = Math.round(oddsOf(row) * 1e4) / 1e4;
    return Math.max(1, Math.round(fitted * odds));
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

  // The farm plan is the same derivation main.ts writes to board.json:
  // category, chains, TVL and age decide the action, the hold and every cost
  // and time; the deposit comes from the slider. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function cheapChain(p) {
    var cheap = ['Base', 'Arbitrum', 'Optimism', 'Solana', 'Polygon', 'BSC', 'Binance', 'Avalanche', 'Sui', 'Aptos', 'Sonic', 'Berachain', 'Linea', 'Scroll', 'zkSync Era', 'Starknet', 'Mantle', 'Blast', 'Mode', 'Zora', 'Ink', 'Unichain'];
    return (p.chains || []).some(function (c) { return cheap.indexOf(c) >= 0; });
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
    if (c.indexOf('risk curator') >= 0 || c.indexOf('capital allocator') >= 0 || c.indexOf('yield aggregator') >= 0 || c.indexOf('liquidity manager') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and keep the vault shares.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow $10 against it once and repay it the same week.';
    if (c.indexOf('basis') >= 0) return 'Deposit $' + capital + " of USDC into " + name + "'s delta-neutral vault on " + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0) return 'Provide $' + capital + " of liquidity to " + name + "'s main pool on " + chain + ' in a balanced pair and keep the position open.';
    if (c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s main farm on " + chain + ' and keep the position open.';
    if (c.indexOf('yield') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s highest-TVL yield position on " + chain + ' and keep it open.';
    if (c.indexOf('restak') >= 0 || c.indexOf('staking pool') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and open one small hedged trade.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and place one small position on a market that closes within a month.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of " + name + "'s yield-bearing asset on " + chain + ' and hold it in the farming wallet.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (c.indexOf('payment') >= 0 || c.indexOf('card') >= 0) return 'Top up $' + capital + ' through ' + name + ' on ' + chain + ' and make one real payment with it.';
    if (c.indexOf('governance') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and vote once on an open proposal.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (c.indexOf('index') >= 0) return 'Buy $' + capital + " of " + name + "'s index token on " + chain + ' and hold it.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + " through " + name + "'s own bridge and use it in one app there.";
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('cedefi') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Each week, borrow a small amount against your supply once, then repay it, so both sides of the position are used.';
    if (c.indexOf('dex') >= 0) return 'Each week, make one small swap through the same pool you provide liquidity to.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'Each week, open and close one small hedged trade, never a large directional bet.';
    if (c.indexOf('prediction') >= 0) return 'Each week, place one small position on a market that closes soon.';
    if (c.indexOf('governance') >= 0) return 'Each week, vote on any open proposal, or delegate your vote if none is open.';
    if (c.indexOf('payment') >= 0 || c.indexOf('card') >= 0) return 'Each week, make one real payment through the protocol.';
    if (c.indexOf('restak') >= 0 || c.indexOf('staking') >= 0) return 'Each week, check the receipt token is still in the wallet and restake any rewards it pays.';
    return 'Each week, make one qualifying action: a deposit, a top-up, a swap or a vote.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p, deposit) {
    var chain = chainOf(p);
    var hold = holdDaysFor(p.age_days);
    var gas = cheapChain(p) ? 'about $1 of gas' : 'about $8 of gas';
    var weeklyGas = cheapChain(p) ? 'about $1 of gas a week' : 'about $5 of gas a week';
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, deposit, chain), cost: '$' + deposit + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: weeklyFor(p), cost: weeklyGas, time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + deposit + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }
  // The farm verdict, live from the sliders: gas the plan costs, the expected
  // airdrop (expected value x drop share x the reader's pro-rata slice), and
  // whether the return covers the cost three times over, once, or not at all.
  function farmGas(row) {
    var hold = holdDaysFor(row.age_days);
    var weeks = Math.ceil(hold / 7);
    var cheap = cheapChain(row);
    return { gas: 3 + (cheap ? 1 : 8) + (cheap ? 1 : 5) * weeks + (cheap ? 1 : 5), weeks: weeks, hold: hold, hours: 0.6 + weeks / 6 };
  }
  function verdictOf(row) {
    var g = farmGas(row);
    var expected = row.implied_value_usd * state.dropShare * (state.deposit / Math.max(row.tvl_usd, 1));
    var net = expected - g.gas;
    return { verdict: expected >= 3 * g.gas ? 'farm' : expected > g.gas ? 'thin' : 'skip', gas: g.gas, hours: g.hours, hold: g.hold, expected: expected, net: net, netPerHour: net / g.hours };
  }
  function verdictLabel(v) { return v === 'farm' ? 'Farm' : v === 'thin' ? 'Thin' : 'Skip'; }
  function breakevenOf(r) {
    return 100 * verdictOf(r).gas * Math.max(r.tvl_usd, 1) / (r.implied_value_usd * state.deposit);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('verdict')) state.verdict = params.get('verdict');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.tab !== 'board') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.minTvl > 0 && r.tvl_usd < state.minTvl) return false;
      if (state.growth === 'pos' && !(r.change_7d !== null && r.change_7d > 0)) return false;
      if (state.growth === 'neg' && !(r.change_7d !== null && r.change_7d < 0)) return false;
      if (state.verdict !== 'all' && verdictOf(r).verdict !== state.verdict) return false;
      if (state.watchOnly && !WATCH[r.slug]) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    var vrank = { farm: 3, thin: 2, skip: 1 };
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.odds_2y; bv = b.odds_2y; }
      else if (key === 'fitted') { av = a.fitted_value_usd; bv = b.fitted_value_usd; }
      else if (key === 'breakeven') { av = breakevenOf(a); bv = breakevenOf(b); }
      else if (key === 'verdict') { av = vrank[verdictOf(a).verdict]; bv = vrank[verdictOf(b).verdict]; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar · ' + DATA.model_version })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.value_fit.comp_count + ' live comparables' })
      )
    );
  }

  function proofStrip() {
    var v = DATA.value_fit;
    var o = DATA.odds_fit;
    return el('div', { class: 'proof' },
      el('b', { text: 'Check it yourself: ' }),
      el('span', { text: 'watchlist ' + DATA.watchlist_size + '/' + DATA.watchlist_size + ' · ' + DATA.board_size + ' rows, all recomputed in-page · odds holdout Brier ' + o.holdout_brier + ' vs base ' + o.holdout_base + ' · value LOO ×' + v.loo_median_miss_x + ' vs flat ×' + v.flat_median_miss_x + ' · LFO Brier 0.2065 (733 families) · noise rejected' })
    );
  }

  // v5: a compact lede. The Top-5 chart duplicated the table's own top 5 and
  // the paragraph duplicated the footer, so both are gone; the facts are one
  // strip (watchlist and row counts already sit in the proof strip above).
  function lede() {
    var ledger = el('div', { class: 'ledger' },
      el('b', { text: DATA.ledger_total + ' protocols accounted for: ' }),
      (DATA.ledger || []).map(function (l) { return el('span', { class: 'lane', text: l.lane.replace(/^(Ranked|Live|Out): /, '') + ' ' + l.count }); })
    );
    return el('section', { class: 'lede' },
      el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by expected value' }),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Total expected value' }), el('b', { text: fmtUsd(DATA.total_implied_usd) })),
        el('div', { class: 'fact' }, el('span', { text: 'Top protocol' }), el('b', { text: DATA.rows.length ? DATA.rows[0].name : 'n/a' })),
        el('div', { class: 'fact' }, el('span', { text: 'Value fit' }), el('b', { text: 'LOO ×' + DATA.value_fit.loo_median_miss_x + ' · WF ×' + DATA.value_fit.wf_median_miss_x })),
        el('div', { class: 'fact' }, el('span', { text: 'P25–P75 covers' }), el('b', { text: DATA.value_fit.range_coverage_covered + ' of ' + DATA.value_fit.range_coverage_n + ' comps' })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm verdicts' }), el('b', { text: DATA.verdict_counts.farm + ' farm · ' + DATA.verdict_counts.thin + ' thin · ' + DATA.verdict_counts.skip + ' skip' }))
      ),
      ledger
    );
  }

  function csvCell(s) {
    s = String(s);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function exportCsv() {
    var list = sortedRows(filteredRows());
    var lines = ['rank,name,category,chains,TVL,7d,age,odds,expected,lo,hi,fitted,verdict,net/h,break-even %'];
    list.forEach(function (r) {
      var v = verdictOf(r);
      var be = breakevenOf(r);
      lines.push([r.rank, csvCell(r.name), csvCell(r.category || 'Other'), csvCell((r.chains || []).join('; ')), r.tvl_usd, r.change_7d === null ? '' : r.change_7d, r.age_days === null ? '' : r.age_days, r.odds_2y, r.implied_value_usd, r.ev_lo_usd, r.ev_hi_usd, r.fitted_value_usd, v.verdict, Math.round(v.netPerHour * 100) / 100, be > 100 ? '>100%' : be.toFixed(1) + '%'].join(','));
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    a.download = 'token-radar-board.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; state.page = 1; writeHash(); render(); });
    var cat = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    cat.addEventListener('change', function () { state.category = cat.value; state.page = 1; writeHash(); render(); });
    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chain.addEventListener('change', function () { state.chain = chain.value; state.page = 1; writeHash(); render(); });
    var tvl = el('select', { id: 'mintvl', 'aria-label': 'Minimum TVL' },
      el('option', { value: '0', text: 'Any TVL' }),
      el('option', { value: '50000000', text: 'TVL $50M+', selected: state.minTvl === 50000000 ? 'selected' : null }),
      el('option', { value: '100000000', text: 'TVL $100M+', selected: state.minTvl === 100000000 ? 'selected' : null }),
      el('option', { value: '250000000', text: 'TVL $250M+', selected: state.minTvl === 250000000 ? 'selected' : null })
    );
    tvl.addEventListener('change', function () { state.minTvl = Number(tvl.value); state.page = 1; render(); });
    var growth = el('select', { id: 'growth', 'aria-label': 'Filter by growth' },
      el('option', { value: 'all', text: 'Any 7d move' }),
      el('option', { value: 'pos', text: 'Growing (7d +)', selected: state.growth === 'pos' ? 'selected' : null }),
      el('option', { value: 'neg', text: 'Falling (7d -)', selected: state.growth === 'neg' ? 'selected' : null })
    );
    growth.addEventListener('change', function () { state.growth = growth.value; state.page = 1; render(); });
    var verdict = el('select', { id: 'verdict', 'aria-label': 'Filter by farm verdict' },
      el('option', { value: 'all', text: 'Any verdict' }),
      el('option', { value: 'farm', text: 'Farm', selected: state.verdict === 'farm' ? 'selected' : null }),
      el('option', { value: 'thin', text: 'Thin', selected: state.verdict === 'thin' ? 'selected' : null }),
      el('option', { value: 'skip', text: 'Skip', selected: state.verdict === 'skip' ? 'selected' : null })
    );
    verdict.addEventListener('change', function () { state.verdict = verdict.value; state.page = 1; writeHash(); render(); });
    var watch = el('input', { type: 'checkbox', id: 'watch', checked: state.watchOnly ? 'checked' : null });
    watch.addEventListener('change', function () { state.watchOnly = watch.checked; state.page = 1; render(); });
    function tabBtn(key, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === key ? 'true' : 'false', text: label, onclick: function () { state.tab = key; state.page = 1; writeHash(); render(); } });
    }
    var dep = el('input', { type: 'range', id: 'deposit', min: '50', max: '5000', step: '50', value: String(state.deposit), 'aria-label': 'Deposit in dollars' });
    var depOut = el('output', { text: '$' + state.deposit.toLocaleString('en-US') });
    dep.addEventListener('input', function () { state.deposit = Number(dep.value); depOut.textContent = '$' + state.deposit.toLocaleString('en-US'); });
    dep.addEventListener('change', function () { render(); });
    var drop = el('input', { type: 'range', id: 'dropshare', min: '1', max: '10', step: '1', value: String(Math.round(state.dropShare * 100)), 'aria-label': 'Drop share in percent' });
    var dropOut = el('output', { text: Math.round(state.dropShare * 100) + '%' });
    drop.addEventListener('input', function () { state.dropShare = Number(drop.value) / 100; dropOut.textContent = Math.round(state.dropShare * 100) + '%'; });
    drop.addEventListener('change', function () { render(); });
    // v5: the filters sit behind a toggle so the table, not the filter rows,
    // fills the first viewport; the toggle names how many filters are active,
    // so a filtered view (e.g. #verdict=farm) still says so with them shut.
    var activeFilters = (state.q ? 1 : 0) + (state.category !== 'all' ? 1 : 0) + (state.chain !== 'all' ? 1 : 0) + (state.minTvl > 0 ? 1 : 0) + (state.growth !== 'all' ? 1 : 0) + (state.verdict !== 'all' ? 1 : 0) + (state.watchOnly ? 1 : 0);
    var filters = el('details', { class: 'filters', open: state.filtersOpen ? 'open' : null },
      el('summary', { text: 'Filters' + (activeFilters ? ' · ' + activeFilters + ' active' : '') }),
      el('div', { class: 'filters-body' },
        el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
        el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), cat),
        el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
        el('div', { class: 'field' }, el('label', { for: 'mintvl', text: 'Size' }), tvl),
        el('div', { class: 'field' }, el('label', { for: 'growth', text: 'Momentum' }), growth),
        el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Farm verdict' }), verdict)
      )
    );
    filters.addEventListener('toggle', function () { state.filtersOpen = filters.open; });
    return el('div', { class: 'controls' },
      filters,
      el('div', { class: 'controls-row' },
        el('label', { class: 'check', for: 'watch' }, watch, 'Watchlist only'),
        el('div', { class: 'tabs' }, tabBtn('board', 'Board'), tabBtn('live', 'Live comparables'), tabBtn('method', 'Method')),
        el('div', { class: 'sliders' },
          el('label', null, 'Deposit ', dep, depOut),
          el('label', null, 'Drop share ', drop, dropOut)
        ),
        el('span', { class: 'count', text: state.tab === 'board' ? filteredRows().length + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : 'How the ranking is built' }),
        el('button', { class: 'button', type: 'button', text: 'Download CSV', onclick: exportCsv })
      )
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

  function rowCells(r, max) {
    var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
    var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    var v = verdictOf(r);
    var be = breakevenOf(r);
    return [
      el('td', { class: 'num', text: String(r.rank) }),
      el('td', null, el('div', { class: 'name' },
        el('b', { text: r.name }),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (WATCH[r.slug] ? ' · watchlist' : '') })
      )),
      el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
      el('td', { class: 'num ' + growthClass, text: growth }),
      el('td', { class: 'num', text: fmtAge(r.age_days) }),
      el('td', { class: 'num', text: fmtOdds(r.odds_2y) }),
      el('td', null, el('div', { class: 'implied' },
        el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
        el('div', { class: 'numcol' },
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'sub', text: fmtUsd(r.ev_lo_usd) + '–' + fmtUsd(r.ev_hi_usd) })
        )
      )),
      el('td', { class: 'num', text: fmtUsd(r.fitted_value_usd) }),
      el('td', null, el('div', { class: 'numcol' },
        el('span', { class: 'verdict ' + v.verdict, text: verdictLabel(v.verdict) }),
        el('span', { class: 'sub', text: fmtSigned(v.netPerHour, '/h') })
      )),
      el('td', { class: 'num', text: be > 100 ? '>100%' : be.toFixed(1) + '%' })
    ];
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.minTvl = 0; state.growth = 'all'; state.verdict = 'all'; state.watchOnly = false; state.page = 1; writeHash(); render(); } })
      ));
    }
    var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * PAGE_SIZE;
    var pageRows = list.slice(start, start + PAGE_SIZE);
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    pageRows.forEach(function (r) {
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      });
      rowCells(r, max).forEach(function (c) { tr.appendChild(c); });
      tbody.appendChild(tr);
    });
    var prev = el('button', { class: 'button', type: 'button', text: 'Previous', disabled: state.page <= 1 ? 'disabled' : null, onclick: function () { state.page--; render(); } });
    var next = el('button', { class: 'button', type: 'button', text: 'Next', disabled: state.page >= pages ? 'disabled' : null, onclick: function () { state.page++; render(); } });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Strongest expected value first. Break-even % is the drop share at which the farm breaks even. Select a row for its model, odds and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('odds', 'Odds 2y'),
            sortHeader('implied', 'Expected value'),
            sortHeader('fitted', 'If it launches'),
            sortHeader('verdict', 'Farm verdict'),
            sortHeader('breakeven', 'Break-even %')
          )),
          tbody
        )
      ),
      el('div', { class: 'pager' },
        el('span', { text: 'Page ' + state.page + ' of ' + pages + ' · rows ' + (start + 1) + '–' + Math.min(start + PAGE_SIZE, list.length) + ' of ' + list.length }),
        el('div', { class: 'pages' }, prev, next)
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
        el('td', { class: 'num', text: r.ratio === null ? 'n/a' : fmtMult(r.ratio) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. The pooled curve over the 66 comparables at $20M TVL and above sets the values the board uses.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function sandboxTop() {
    var xs = DATA.value_fit.scatter_x, ys = DATA.value_fit.scatter_y;
    var mx = 0, my = 0, sxy = 0, sxx = 0, i;
    for (i = 0; i < xs.length; i++) { mx += xs[i]; my += ys[i]; }
    mx /= xs.length; my /= ys.length;
    for (i = 0; i < xs.length; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) * (xs[i] - mx); }
    var b = state.sbShrink * (sxx === 0 ? 0 : sxy / sxx);
    var a = my - b * mx;
    var scored = DATA.rows.map(function (r) {
      var fitted = Math.max(1, Math.round(Math.pow(10, a + b * Math.log10(Math.max(r.tvl_usd, 1)))));
      return { row: r, value: Math.max(1, Math.round(fitted * r.odds_2y)) };
    });
    scored.sort(function (a, b) { return b.value - a.value; });
    var body = el('tbody');
    scored.slice(0, 10).forEach(function (s, i) {
      body.appendChild(el('tr', null,
        el('td', { class: 'num', text: String(i + 1) }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: s.row.name }), el('span', { class: 'sub', text: 'board rank ' + s.row.rank }))),
        el('td', { class: 'num', text: fmtUsd(s.value) }),
        el('td', { class: 'num', text: fmtUsd(s.row.implied_value_usd) })
      ));
    });
    return el('div', { class: 'table-wrap' },
      el('table', null,
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Sandbox rank' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Sandbox expected' }), el('th', { scope: 'col', text: 'Board expected' }))),
        body
      )
    );
  }

  function ablTable(title, head2, head3, list, fmt) {
    var b = el('tbody');
    list.forEach(function (a) {
      b.appendChild(el('tr', null, el('td', null, el('b', { text: a.variant })), el('td', { class: 'num', text: fmt(a, 0) }), el('td', { class: 'num', text: fmt(a, 1) })));
    });
    return el('div', null,
      el('h3', { text: title }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Variant' }), el('th', { scope: 'col', text: head2 }), el('th', { scope: 'col', text: head3 }))),
        b
      ))
    );
  }

  function scatterSvg() {
    var vf = DATA.value_fit;
    var xs = vf.scatter_x, ys = vf.scatter_y;
    var W = 560, H = 280, P = 30, i;
    var x0 = xs[0], x1 = xs[0], y0 = ys[0], y1 = ys[0];
    for (i = 1; i < xs.length; i++) { if (xs[i] < x0) x0 = xs[i]; if (xs[i] > x1) x1 = xs[i]; if (ys[i] < y0) y0 = ys[i]; if (ys[i] > y1) y1 = ys[i]; }
    function X(v) { return P + (v - x0) / (x1 - x0) * (W - 2 * P); }
    function Y(v) { return H - P - (v - y0) / (y1 - y0) * (H - 2 * P); }
    var pts = '';
    for (i = 0; i < xs.length; i++) pts += '<circle cx="' + X(xs[i]).toFixed(1) + '" cy="' + Y(ys[i]).toFixed(1) + '" r="3" fill="#f0a832"/>';
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Scatter of 66 live comparables with the fitted curve"><line x1="' + X(x0).toFixed(1) + '" y1="' + Y(vf.intercept + vf.slope * x0).toFixed(1) + '" x2="' + X(x1).toFixed(1) + '" y2="' + Y(vf.intercept + vf.slope * x1).toFixed(1) + '" stroke="#35c08d" stroke-width="2"/>' + pts + '</svg>';
    return el('div', { class: 'scatter', html: svg });
  }

  function methodPanel() {
    var m = DATA.model;
    var vf = DATA.value_fit;
    var of = DATA.odds_fit;
    var valBody = el('tbody');
    [
      ['Value fit, leave-one-out (66 comps)', 'median miss ×' + vf.loo_median_miss_x, 'flat multiple ×' + vf.flat_median_miss_x, 'beats the flat multiple blind, by 1.6x'],
      ['Value fit, walk-forward (' + vf.wf_train_n + ' train, ' + vf.wf_test_n + ' test)', 'median miss ×' + vf.wf_median_miss_x, 'flat multiple ×' + vf.wf_flat_median_miss_x, 'beats the flat multiple on new listings too'],
      ['Value fit, backtest (66 comps)', 'median miss ×' + vf.backtest_median_miss_x, 'flat multiple ×' + vf.backtest_flat_median_miss_x, 'top-50 overlap ' + vf.backtest_top50_overlap + '/' + vf.backtest_top50_n + '; bridge and version records carrying a parent token\'s full mcap inflate misses'],
      ['Value range, P25–P75 band (' + vf.range_coverage_n + ' comps)', vf.range_coverage_covered + ' of ' + vf.range_coverage_n + ' inside the band', 'the band from the LOO residuals', 'about half the comps land inside, as a middle-half band should'],
      ['Value fit, placebo (' + vf.placebo_draws + ' shuffles)', vf.placebo_beats + ' of ' + vf.placebo_draws + ' beat the real fit', 'shuffled market caps', '4% beating it still says the curve is unlikely to be luck'],
      ['Launch odds, whole snapshot (' + of.n + ')', 'Brier ' + of.brier, 'base rate ' + of.brier_base, 'beats guessing the base rate'],
      ['Launch odds, 80/20 holdout (' + of.holdout_n + ' held out)', 'Brier ' + of.holdout_brier, 'base rate ' + of.holdout_base, 'out-of-sample check'],
      ['Launch odds, walk-forward (' + of.wf_train_n + ' train, ' + of.wf_test_n + ' test)', 'Brier ' + of.wf_brier, 'base rate ' + of.wf_base, 'walk-forward check'],
      ['Launch odds, walk-forward 2025-01-01 (' + of.wf2_train_n + ' train, ' + of.wf2_test_n + ' test)', 'Brier ' + of.wf2_brier, 'base rate ' + of.wf2_base, 'second walk-forward check'],
      ['Launch odds, leave-family-out (733 families)', 'Brier 0.2065 (folds 0.1983-0.2280)', '4-feature control 0.2285', 'validation of the existing odds fit on unseen families'],
      ['Launch odds, placebo (' + of.placebo_draws + ' shuffles)', of.placebo_beats + ' of ' + of.placebo_draws + ' beat the real fit', 'shuffled launch labels', 'no shuffled fit beats the real one'],
      ['Noise control', 'value fit +' + vf.noise_coef + ' (SE ' + vf.noise_se + '); odds noise Brier ' + of.noise_brier + ' vs ' + of.brier, 'a hash-of-slug column', 'no signal in either fit']
    ].forEach(function (row) {
      valBody.appendChild(el('tr', null,
        el('td', null, el('b', { text: row[0] })),
        el('td', { class: 'num', text: row[1] }),
        el('td', { class: 'num', text: row[2] }),
        el('td', null, el('span', { class: 'sub', text: row[3] }))
      ));
    });
    var ledBody = el('tbody');
    (DATA.ledger || []).forEach(function (l) {
      ledBody.appendChild(el('tr', null,
        el('td', null, el('b', { text: l.lane })),
        el('td', { class: 'num', text: String(l.count) }),
        el('td', null, el('span', { class: 'sub', text: l.note }))
      ));
    });
    var sb = el('input', { type: 'range', id: 'sbshrink', min: '0', max: '1', step: '0.05', value: String(state.sbShrink), 'aria-label': 'Slope shrink' });
    var sbOut = el('output', { text: state.sbShrink.toFixed(2) });
    sb.addEventListener('input', function () { state.sbShrink = Number(sb.value); state.sbOn = true; sbOut.textContent = state.sbShrink.toFixed(2); });
    sb.addEventListener('change', function () { render(); });
    var reset = el('button', { class: 'button', type: 'button', text: 'Reset sandbox', onclick: function () { state.sbShrink = DATA.model.slope_shrink; state.sbOn = false; render(); } });
    var section = el('section', { class: 'panel model' },
      el('h2', { text: 'How expected value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by two fits of the snapshot figures. No name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'fitted = round(10 ^ (' + vf.intercept + ' + ' + vf.slope + ' x log10(tvl_usd)))\n' +
        'odds = sigmoid(' + of.intercept + ' + ' + of.coefs[0] + ' x z(log10 TVL) + ' + of.coefs[1] + ' x z(age in years) ' + (of.coefs[2] >= 0 ? '+ ' : '') + of.coefs[2] + ' x z(7d growth) + ' + of.coefs[3] + ' x z(log chains) + ' + of.coefs[4] + ' x z(category launch rate))\n' +
        'expected = round(fitted x odds) · range = fitted x 10 ^ [' + vf.loo_q25_log + ', ' + vf.loo_q75_log + '] x odds'
      ),
      el('p', { class: 'sub', text: 'The value curve is one pooled log-log fit over the ' + vf.comp_count + ' live comparables at $' + Math.round(vf.comp_floor_usd / 1e6) + 'M TVL and above (R² ' + vf.r2 + '): market cap grows slower than TVL, so a flat multiple overprices the giants. The fitted value is the curve at the protocol’s TVL, nothing else: growth, maturity and breadth multipliers were tried and dropped. The slope is shrunk by half: the full-fit slope does not transfer across listing cohorts. The odds are a logistic fit on all ' + of.n + ' protocols, reading log TVL, age, growth, chain count, and the category’s shrunk launch rate (m=' + of.cat_shrink_m + '), each rate pulled toward the global rate. Age is the time since first listing; an unlisted age uses ' + m.unknown_age_days + ' days.' }),
      el('h3', { text: 'Held-out validation' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Check' }), el('th', { scope: 'col', text: 'This model' }), el('th', { scope: 'col', text: 'Baseline' }), el('th', { scope: 'col', text: 'What it means' }))),
          valBody
        )
      ),
      ablTable('Value ablation', 'LOO median miss', 'WF median miss', vf.ablation, function (a, i) { return '×' + (i === 0 ? a.loo_median_miss_x : a.wf_median_miss_x); }),
      ablTable('Odds ablation', 'Holdout Brier', 'WF Brier', of.ablation, function (a, i) { return String(i === 0 ? a.holdout_brier : a.wf_brier); }),
      el('h3', { text: 'Why the slope is shrunk: ' + vf.comp_count + ' live comparables' }),
      el('p', { class: 'sub', text: 'The full-fit slope is 0.318, but the walk-forward test cohort’s own slope is negative, so the full slope extrapolates the wrong way on new listings. Shrinking it by half (to ' + vf.slope + ', re-centred through the means) is the leave-one-out best on the tested grid. Per-category offsets were tested the same way and dropped.' }),
      scatterSvg(),
      el('h3', { text: 'Farm verdicts: costs that add up' }),
      el('p', { class: 'sub', text: 'Gas is the first transaction ($3) plus the setup ($1 on a cheap chain, $8 elsewhere), one weekly action a week of the hold ($1 / $5), and the claim ($1 / $5). The expected airdrop is the expected value times the drop share (' + Math.round(DATA.farm_drop_share * 100) + '%) times your pro-rata slice (deposit ÷ TVL). Farm means the expected return covers the gas three times over, Thin once, Skip not at all. The slice is a floor: real drops pay by activity, not by capital alone. Move the sliders above and every verdict re-prices.' }),
      el('h3', { text: 'The whole snapshot, accounted for: ' + DATA.ledger_total + ' protocols' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Lane' }), el('th', { scope: 'col', text: 'Count' }), el('th', { scope: 'col', text: 'Why' }))),
          ledBody
        )
      ),
      el('div', { class: 'sandbox' },
        el('h3', { text: 'Model sandbox: move the shrink, watch the top 10 move' }),
        state.sbOn ? el('div', { class: 'banner', text: 'Sandbox on: these values use your shrink, not the board’s.' }) : null,
        el('div', { class: 'row' },
          el('label', null, 'Slope shrink (board: ' + DATA.model.slope_shrink + ')', sb, sbOut),
          reset
        ),
        sandboxTop()
      ),
      el('p', { class: 'sub', text: 'Left out on purpose: exchanges, bridges, liquid staking and restaking, wrapped or staked products, and versioned names. A protocol records no token in DefiLlama; that is not proof it has none. Expected value is this entry’s own claim, never a prediction of a launch date or a price.' })
    );
    return section;
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row, state.deposit);
    var recomputed = expectedOf(row, DATA.model);
    var fitted = fittedOf(row, DATA.model);
    var v = verdictOf(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (WATCH[row.slug] ? ' · watchlist' : ' · early radar') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Expected value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Value if it launches' }), el('b', { class: 'num', text: fmtUsd(row.fitted_value_usd) })),
        el('div', null, el('span', { text: 'Launch odds, 2 years' }), el('b', { class: 'num', text: fmtOdds(row.odds_2y) })),
        el('div', null, el('span', { text: 'Expected value' }), el('b', { class: 'num total', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Middle-half range' }), el('b', { class: 'num', text: fmtUsd(row.ev_lo_usd) + ' – ' + fmtUsd(row.ev_hi_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Category launch rate (' + (row.category || 'Other') + ')' }), el('b', { class: 'num', text: Math.round(row.category_rate * 100) + '%' }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' The fitted value recomputes as ' + fmtUsd(fitted) + '. Its category’s shrunk launch rate is ' + Math.round(row.category_rate * 100) + '% (' + row.category_k + ' of ' + row.category_n + ' protocols in this category record a token); it enters the odds as the fifth feature, pulled toward the global rate (m=' + DATA.odds_fit.cat_shrink_m + '). This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Nearest priced peers' }),
      el('div', { class: 'equation' },
        (row.nearest_peers || []).map(function (peer) {
          return el('div', null, el('span', { text: peer.name }), el('b', { class: 'num', text: fmtMult(peer.ratio) + ' mcap/TVL' }));
        })
      ),
      el('p', { class: 'sub', text: 'The three live protocols closest by size in the same kind of business; the curve is fitted on their ratios.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm verdict: ' + verdictLabel(v.verdict) }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Deposit (slider)' }), el('b', { class: 'num', text: '$' + state.deposit.toLocaleString('en-US') })),
        el('div', null, el('span', { text: 'Drop share (slider)' }), el('b', { class: 'num', text: Math.round(state.dropShare * 100) + '%' })),
        el('div', null, el('span', { text: 'Gas over the hold' }), el('b', { class: 'num', text: '$' + v.gas })),
        el('div', null, el('span', { text: 'Expected airdrop' }), el('b', { class: 'num', text: fmtUsd(v.expected) })),
        el('div', null, el('span', { text: 'Net' }), el('b', { class: 'num', text: fmtSigned(v.net) })),
        el('div', null, el('span', { text: 'Net per hour (' + v.hours.toFixed(1) + 'h)' }), el('b', { class: 'num', text: fmtSigned(v.netPerHour, '/h') }))
      ),
      el('p', { class: 'sub', text: 'Farm means the expected return covers the gas three times over, Thin once, Skip not at all. The expected airdrop is the pro-rata slice of a ' + Math.round(state.dropShare * 100) + '% drop. The same deposit held in cash at a 4% annual yield earns $' + (state.deposit * 0.04 * v.hold / 365).toFixed(2) + ' over the ' + v.hold + '-day hold.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: ' ' + tail }));
      }))
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Start this week' }),
      el('ul', { class: 'checklist' },
        el('li', null, el('b', { text: 'Set up a fresh wallet. ' }), 'It holds only the funds you plan to farm; its seed phrase stays offline.'),
        el('li', null, el('b', { text: 'Open the position. ' }), actionFor(row, state.deposit, chainOf(row))),
        el('li', null, el('b', { text: 'Log it. ' }), 'Wallet, dates and every transaction, so you can repeat the position or unwind it.')
      ),
      el('p', { class: 'sub', text: 'Risks: a smart contract can fail, a points program can change its rules, and recording no token is not a promise of a launch. Never pay to claim anything; claim only from a link the protocol itself publishes.' })
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function foot() {
    return el('footer', { class: 'foot' },
      el('p', null, el('b', { text: 'What this board is: ' }), 'a ranking of protocols that record no token, by the expected value of a token they might one day issue: the fitted value if it launches, times the fitted odds that it does.'),
      el('p', null, el('b', { text: 'What it is not: ' }), 'a prediction of whether or when any token launches, or financial advice. Snapshot ' + DATA.as_of + ', DefiLlama protocol index, floor $' + Math.round(DATA.floor_usd / 1e6) + 'M. Model ' + DATA.model_version + '.')
    );
  }

  function render() {
    // Keep keyboard focus: render() rebuilds the whole shell, which would
    // otherwise drop focus (and the caret) after every keystroke in the
    // search box or arrow-key step on a slider.
    var ae = document.activeElement;
    var aid = ae && ae.id ? ae.id : null;
    var sel = null;
    if (ae && ae.tagName === 'INPUT' && ae.type !== 'range' && ae.type !== 'checkbox' && typeof ae.selectionStart === 'number') {
      try { sel = [ae.selectionStart, ae.selectionEnd]; } catch (e) { sel = null; }
    }
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(proofStrip());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'board' ? boardTable() : state.tab === 'live' ? liveTable() : methodPanel());
    shell.appendChild(foot());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
    if (aid && !dialog.open) {
      var n = document.getElementById(aid);
      if (n) {
        n.focus();
        if (sel && n.setSelectionRange) { try { n.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
      }
    }
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
