// Token Launch Radar v3's plain dashboard. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the board, the filters, a detail view for
// every protocol, the live-token set and a model sandbox. No network: every byte
// it shows is in data.js, and the page never fetches.
//
// The value model, as the methodology section states it and the sandbox runs it:
//   expected value = value if launched x launch odds
//   value if launched = TVL x size-curve multiple x growth x maturity
//   size-curve multiple = 10^(intercept_category + (slope - 1) x log10(TVL)),
//     a Huber fit on the snapshot's 128 live protocols with a market cap
//   growth   = 1 + clamp(change_7d, -50, +100) / 100 x growth_weight
//   maturity = maturity_floor + min(age_days, 1095) / 1095 x maturity_range
//   launch odds = fitted P(launch within 12 months | no token yet), from a
//     logistic model on all 758 protocols; the odds are fitted, so the sandbox
//     holds them fixed while the growth and maturity weights move.
// No protocol name is ever special-cased: one function scores all 196 rows, and
// the sandbox below re-runs that same function on the same rows.

(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) { document.getElementById('meta').textContent = 'data.js is missing: run main.ts first.'; return; }

  var rows = DATA.rows, live = DATA.live, M = DATA.model, V = DATA.validation, A = DATA.accountability;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  var compsByCat = {};
  (DATA.comparables_by_category || []).forEach(function (c) { compsByCat[c.category] = c.rows; });

  function $(id) { return document.getElementById(id); }
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  }
  function moneyFull(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function pct(n) { return (n === null || n === undefined) ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function pct1(n) { return (n * 100).toFixed(1) + '%'; }
  function ageText(d) { return (d === null || d === undefined) ? '—' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  // ---- header, evidence strip, stats, methodology ---------------------------
  $('meta').innerHTML = 'Snapshot <b>' + esc(DATA.as_of) + '</b> · ' + esc(DATA.source.split(', fetched')[0]) +
    '<br>Model <b>' + esc(DATA.model_version) + '</b> · size-curve slope <b>' + V.value_slope.toFixed(3) + '</b> · value × fitted odds';
  $('mver').textContent = DATA.model_version;
  $('src').textContent = 'Source: ' + DATA.source + '. Floor for the watchlist: ' + moneyFull(DATA.floor_usd) + ' TVL.';
  $('gwBase').textContent = M.growth_weight.toFixed(2);
  $('mrBase').textContent = M.maturity_range.toFixed(2);
  function testLine(t) {
    return t.name + ': AUC ' + t.auc.toFixed(3) + ', Brier ' + t.brier.toFixed(3) + (t.passed ? ' — passed' : ' — FAILED');
  }
  $('evidence').innerHTML =
    '<h2>Evidence first — every model term held out twice</h2>' +
    '<div class="evgrid">' +
    '<div><b>Launch odds</b><span>' + testLine(V.odds_cv) + '</span><span>' + testLine(V.odds_loco) + '</span><span>70/30 holdout: AUC ' + V.odds_holdout.auc.toFixed(3) + ', Brier ' + V.odds_holdout.brier.toFixed(3) + '</span><span class="warn">Walk-forward (fit &lt;2025, test ≥2025): AUC ' + V.odds_walkforward.auc.toFixed(3) + ', Brier ' + V.odds_walkforward.brier.toFixed(3) + ' — does not transfer across cohorts; see methodology.</span></div>' +
    '<div><b>Size-curve value</b><span>5-fold CV median error ×' + V.value_cv_med_x.toFixed(2) + ' vs v2 multiple ×' + V.value_cv_base_x.toFixed(2) + '</span><span>Walk-forward ×' + V.value_wf_med_x.toFixed(2) + ' vs v2 ×' + V.value_wf_base_x.toFixed(2) + '</span><span>Slope ' + V.value_slope.toFixed(3) + ' on ' + V.value_n_fit + ' live protocols</span></div>' +
    '<div><b>Uncertainty</b><span>Bootstrap rank ranges from ' + V.bootstrap_refits + ' refits</span><span>Base-rate Brier ' + V.odds_base_brier.toFixed(3) + '</span><span>Pass = AUC &gt; 0.60 and Brier &lt; base rate</span></div>' +
    '<div><b>Accountability</b><span>' + A.total + ' accounted: ' + A.ranked + ' ranked, ' + A.live_total + ' live set aside, ' + A.excluded_pre_token + ' excluded</span><span>' + A.excluded_by_reason.map(function (r) { return r.count + ' ' + r.reason; }).join(' · ') + '</span></div>' +
    '</div>';
  var top = rows[0];
  $('stats').innerHTML =
    stat(moneyFull(top.implied_value_usd), 'Top expected value', top.name + ' · rank 1 · odds ' + pct1(top.launch_odds_12m)) +
    stat(String(DATA.watchlist_size), 'Watchlist protocols', '≥ ' + money(DATA.floor_usd) + ' TVL, no token recorded') +
    stat(String(DATA.board_size), 'Rows on the board', DATA.early_size + ' beyond the watchlist') +
    stat(String(DATA.live_size), 'Live tokens set aside', 'shown at market value, never ranked') +
    stat(A.total + ' accounted', 'Every protocol', A.ranked + ' ranked · ' + A.live_total + ' live · ' + A.excluded_pre_token + ' excluded');
  function stat(b, s, sm) { return '<div class="stat"><b>' + esc(b) + '</b><span>' + esc(s) + '</span><small>' + esc(sm) + '</small></div>'; }
  $('mults').innerHTML = DATA.categories.map(function (c) {
    return '<div><b>' + c.multiple.toFixed(3) + '×</b> ' + esc(c.name || 'Uncategorised') + ' · ' + c.comparables + ' live</div>';
  }).join('') + '<div><b>' + DATA.global_multiple.toFixed(3) + '×</b> global fallback at $100M TVL · thin categories</div>';
  $('coefSe').innerHTML = V.bootstrap_coef_se.map(function (c) {
    return '<div><b>' + c.coef.toFixed(2) + ' ± ' + c.se.toFixed(2) + '</b> ' + esc(c.name) + '</div>';
  }).join('');
  $('account').textContent = 'All ' + A.total + ' protocols in the snapshot are accounted for: ' + A.ranked + ' ranked on this board (the whole ' + DATA.watchlist_size + '-protocol watchlist plus ' + DATA.early_size + ' beyond it), ' + A.live_total + ' that already record a token and are set aside (' + A.live_shown + ' shown in the live view), and ' + A.excluded_pre_token + ' pre-token protocols the house rule excludes — ' + A.excluded_by_reason.map(function (r) { return r.count + ' ' + r.reason; }).join(', ') + '.';
  $('validSummary').textContent = 'Odds, 5-fold CV: AUC ' + V.odds_cv.auc.toFixed(3) + ', Brier ' + V.odds_cv.brier.toFixed(3) + '. Odds, leave-one-category-out: AUC ' + V.odds_loco.auc.toFixed(3) + ', Brier ' + V.odds_loco.brier.toFixed(3) + '. Size-curve, 5-fold CV: ×' + V.value_cv_med_x.toFixed(2) + ' (v2 multiple ×' + V.value_cv_base_x.toFixed(2) + '); walk-forward: ×' + V.value_wf_med_x.toFixed(2) + ' (v2 ×' + V.value_wf_base_x.toFixed(2) + '). Bootstrap: ' + V.bootstrap_refits + ' refits. Every number here is computed from this snapshot on every run.';

  // ---- filter controls --------------------------------------------------------
  var cats = [], chains = [];
  rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category);
    r.chains.forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  cats.sort(); chains.sort();
  cats.forEach(function (c) { $('cat').appendChild(opt(c, c)); });
  chains.forEach(function (c) { $('chain').appendChild(opt(c, c)); });
  function opt(v, t) { var o = document.createElement('option'); o.value = v; o.textContent = t; return o; }

  // ---- sandbox: the same model, re-run live ----------------------------------
  var gw = M.growth_weight, mr = M.maturity_range;
  function recompute(r) {
    var g = r.change_7d === null ? 0 : Math.min(M.growth_cap, Math.max(M.growth_floor, r.change_7d));
    var gm = 1 + (g / 100) * gw;
    var age = (r.age_days === null || r.age_days === undefined) ? M.unknown_age_days : r.age_days;
    var mm = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * mr;
    return Math.max(1, Math.round(r.tvl_usd * r.multiple * gm * mm * r.launch_odds_12m));
  }
  function sandboxActive() { return gw !== M.growth_weight || mr !== M.maturity_range; }
  function applySandbox() {
    $('gw').value = gw; $('mr').value = mr;
    $('gwOut').textContent = gw.toFixed(2); $('mrOut').textContent = mr.toFixed(2);
    $('sandboxNote').textContent = sandboxActive()
      ? 'Sandbox is ON: values below are re-ranked with growth weight ' + gw.toFixed(2) + ' and maturity range ' + mr.toFixed(2) + '. The odds stay fitted. The submitted board keeps the base weights.'
      : 'Sandbox matches the submitted model: the table shows the submitted board.';
    render();
  }
  $('gw').addEventListener('input', function () { gw = parseFloat($('gw').value); applySandbox(); });
  $('mr').addEventListener('input', function () { mr = parseFloat($('mr').value); applySandbox(); });
  $('resetModel').addEventListener('click', function () { gw = M.growth_weight; mr = M.maturity_range; applySandbox(); });

  // ---- board ------------------------------------------------------------------
  var state = { q: '', cat: '', chain: '', status: '', mintvl: 0, sort: 'rank' };
  function filtered() {
    var list = rows.filter(function (r) {
      if (state.q && (r.name + ' ' + r.slug).toLowerCase().indexOf(state.q) < 0) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (state.status === 'watchlist' && !r.watchlist) return false;
      if (state.status === 'early' && r.watchlist) return false;
      if (r.tvl_usd < state.mintvl) return false;
      return true;
    });
    var val = function (r) { return sandboxActive() ? recompute(r) : r.implied_value_usd; };
    var sorts = {
      rank: function (a, b) { return val(a) - val(b) || (a.slug < b.slug ? -1 : 1); },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      odds: function (a, b) { return b.launch_odds_12m - a.launch_odds_12m; },
      growth: function (a, b) { return (b.change_7d || 0) - (a.change_7d || 0); },
      age: function (a, b) { return (b.age_days || 0) - (a.age_days || 0); },
      name: function (a, b) { return a.name.localeCompare(b.name); }
    };
    list.sort(sorts[state.sort] || sorts.rank);
    if (state.sort === 'rank') list.reverse();
    return { list: list, val: val };
  }
  function verdictClass(v) { return v === 'Strong' ? 'vd-strong' : v === 'Plausible' ? 'vd-ok' : v === 'Thin' ? 'vd-thin' : 'vd-skip'; }
  function render() {
    var f = filtered(), list = f.list;
    var max = rows[0].implied_value_usd;
    $('rows').innerHTML = list.map(function (r) {
      var v = f.val(r);
      var cls = r.change_7d === null ? 'flat' : r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'dn' : 'flat';
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td>' + r.rank + '<br><span class="sl">#' + r.rank_lo + '–' + r.rank_hi + '</span></td>' +
        '<td><span class="nm">' + esc(r.name) + '</span>' +
          (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '<span class="early">EARLY</span>') +
          '<br><span class="sl">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 2).join(', ') || '—') + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + cls + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num"><b>' + pct1(r.launch_odds_12m) + '</b></td>' +
        '<td class="num"><b>' + money(v) + '</b><div class="bar"><i style="width:' + Math.max(2, Math.round(100 * v / max)) + '%"></i></div></td>' +
        '<td class="num"><span class="' + verdictClass(r.farm_verdict.verdict) + '">' + r.farm_verdict.verdict + '</span><br><span class="sl">' + r.farm_verdict.breakeven_share_pct.toFixed(4) + '% to break even</span></td></tr>';
    }).join('');
    $('count').textContent = list.length + ' of ' + rows.length + ' rows' +
      (sandboxActive() ? ' · sandbox re-ranking on' : '') + '. Click a row for its detail view and farm plan. Rank ranges in small type are the bootstrap 10th–90th percentile.';
    $('tableHint').textContent = state.sort === 'rank'
      ? 'Sorted by expected value (value if launched × launch odds), rank 1 first. Change “Sort by” to re-order the board; the rank column stays the submitted rank.'
      : 'Sorted by ' + state.sort + '. Switch “Sort by” back to Rank to see the submitted order.';
    Array.prototype.forEach.call(document.querySelectorAll('#rows tr'), function (tr) {
      tr.addEventListener('click', function () { location.hash = '#/detail/' + tr.getAttribute('data-slug'); });
    });
  }
  ['q', 'cat', 'chain', 'status', 'mintvl', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      state.q = $('q').value.trim().toLowerCase();
      state.cat = $('cat').value; state.chain = $('chain').value; state.status = $('status').value;
      state.mintvl = parseInt($('mintvl').value, 10) || 0; state.sort = $('sort').value;
      render();
    });
  });
  document.querySelectorAll('#board thead th[data-k]').forEach(function (th) {
    th.addEventListener('click', function () {
      var map = { rank: 'rank', name: 'name', category: 'rank', chains: 'rank', tvl: 'tvl', growth: 'growth', age: 'age', odds: 'odds', value: 'rank', verdict: 'rank' };
      state.sort = map[th.getAttribute('data-k')] || 'rank';
      $('sort').value = state.sort; render();
    });
  });

  // ---- live view ---------------------------------------------------------------
  $('liveRows').innerHTML = live.map(function (p) {
    return '<tr><td><span class="nm">' + esc(p.name) + '</span><br><span class="sl">' + esc(p.slug) + '</span></td>' +
      '<td>' + esc(p.category || '—') + '</td><td class="num">' + money(p.tvl_usd) + '</td>' +
      '<td class="num">' + (p.mcap_usd === null ? '—' : money(p.mcap_usd)) + '</td>' +
      '<td class="num">' + (p.multiple === null ? '—' : p.multiple.toFixed(3) + '×') + '</td></tr>';
  }).join('');
  $('liveToggle').addEventListener('click', function () {
    var p = $('livePanel'); p.hidden = !p.hidden;
    $('liveToggle').textContent = p.hidden ? 'Live tokens' : 'Hide live tokens';
    if (!p.hidden) p.scrollIntoView({ behavior: 'auto', block: 'start' });
  });

  // ---- detail view ---------------------------------------------------------------
  function showDetail(slug) {
    var r = bySlug[slug];
    var panel = $('detailPanel');
    if (!r) { panel.hidden = true; return; }
    var base = r.tvl_usd * r.multiple;
    var g = r.change_7d === null ? 0 : Math.min(M.growth_cap, Math.max(M.growth_floor, r.change_7d));
    var gm = 1 + (g / 100) * M.growth_weight;
    var age = (r.age_days === null || r.age_days === undefined) ? M.unknown_age_days : r.age_days;
    var mm = M.maturity_floor + (Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days) * M.maturity_range;
    var comps = compsByCat[r.category || ''] || [];
    var fv = r.farm_verdict;
    panel.innerHTML =
      '<div class="detail-head"><div><h2>#' + r.rank + ' · ' + esc(r.name) + '</h2>' +
      '<p class="hint" style="margin-top:4px">' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') + ' · ' +
      esc(r.chains.join(', ') || 'no chain listed') + ' · ' + (r.watchlist ? 'on the watchlist' : 'beyond the watchlist') +
      ' · records no token · bootstrap rank #' + r.rank_lo + '–' + r.rank_hi + '</p></div>' +
      '<button type="button" class="ghost" id="backBtn">← Back to the board</button></div>' +
      '<div class="kv">' +
      '<div><b>' + moneyFull(r.implied_value_usd) + '</b><span>Expected value</span><small>rank ' + r.rank + ' of ' + rows.length + ' · bootstrap #' + r.rank_lo + '–' + r.rank_hi + '</small></div>' +
      '<div><b>' + moneyFull(r.value_if_launched_usd) + '</b><span>Value if launched</span><small>before the launch odds</small></div>' +
      '<div><b>' + pct1(r.launch_odds_12m) + '</b><span>Launch odds, 12 months</span><small>fitted — see methodology</small></div>' +
      '<div><b>' + money(r.tvl_usd) + '</b><span>TVL</span><small>' + pct(r.change_7d) + ' over 7 days</small></div>' +
      '<div><b>' + r.multiple.toFixed(3) + '×</b><span>Size-curve multiple</span><small>' + (r.comparables ? r.comparables + ' live in this category' : 'global intercept — thin category') + '</small></div>' +
      '<div><b>' + ageText(r.age_days) + '</b><span>Tracked since</span><small>' + esc(r.listed_at || 'date not reported') + '</small></div></div>' +
      '<h3>How the value is built — every step from the snapshot</h3>' +
      '<p>Base = TVL ' + money(r.tvl_usd) + ' × size-curve multiple ' + r.multiple.toFixed(3) + '× = <b>' + moneyFull(base) + '</b>.' +
      ' Growth = 1 + (' + g.toFixed(1) + '% × ' + M.growth_weight + ') = <b>×' + gm.toFixed(3) + '</b>.' +
      ' Maturity = ' + M.maturity_floor + ' + ' + age + 'd / ' + M.maturity_days + 'd × ' + M.maturity_range + ' = <b>×' + mm.toFixed(3) + '</b>.' +
      ' Value if launched = <b>' + moneyFull(r.value_if_launched_usd) + '</b>.' +
      ' Launch odds (12 months) = <b>' + pct1(r.launch_odds_12m) + '</b>.' +
      ' Expected value = ' + moneyFull(r.value_if_launched_usd) + ' × ' + r.launch_odds_12m.toFixed(3) + ' = <b>' + moneyFull(r.implied_value_usd) + '</b>.</p>' +
      '<h3>Farm verdict — costed</h3>' +
      '<p>Verdict: <b><span class="' + verdictClass(fv.verdict) + '">' + fv.verdict + '</span></b>.' +
      ' Capital $' + fv.capital_usd + ' · ' + fv.transactions + ' transactions at $' + fv.gas_per_tx_usd + ' gas each = $' + fv.gas_total_usd.toFixed(2) + ' gas.' +
      ' T-bill hurdle (4.0% a year on the capital over the hold) = $' + fv.tbill_hurdle_usd.toFixed(2) + '.' +
      ' Total farm cost = <b>$' + fv.total_cost_usd.toFixed(2) + '</b> over ' + fv.hours.toFixed(2) + ' hours = $' + fv.cost_per_hour_usd.toFixed(2) + ' an hour.' +
      ' Breakeven share of the expected launch value = <b>' + fv.breakeven_share_pct.toFixed(4) + '%</b>.' +
      ' Bands: Strong below 0.001%, Plausible 0.001–0.01%, Thin 0.01–0.1%, Skip above 0.1%.</p>' +
      (comps.length ? '<h3>Live comparables in ' + esc(r.category || 'this category') + ' — where the size-curve intercept comes from</h3><div class="comps">' +
        comps.map(function (c) { return '<div><b>' + c.multiple.toFixed(3) + '×</b> ' + esc(c.name) + '<br><span class="sl">mcap ' + money(c.mcap_usd) + ' / TVL ' + money(c.tvl_usd) + '</span></div>'; }).join('') + '</div>' : '') +
      '<h3>Farm plan — 7 steps, each with its cost, transactions and time</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s, i) {
        var m = s.match(/^(.*?) Cost: (.*?)\. Time: (.*?)\.$/);
        if (!m) return '<li><b>' + (i + 1) + '.</b> ' + esc(s) + '</li>';
        return '<li><b>' + (i + 1) + '.</b> ' + esc(m[1]) + '<br><span class="ct">Cost: <b>' + esc(m[2]) + '</b> · Time: <b>' + esc(m[3]) + '</b></span></li>';
      }).join('') + '</ol>' +
      '<p class="hint">This protocol records no token — that is what the snapshot says, not proof it has none. Never pay to claim an airdrop; claim only from the link the protocol itself publishes.</p>';
    panel.hidden = false;
    $('backBtn').addEventListener('click', function () { location.hash = '#/'; });
    panel.scrollIntoView({ behavior: 'auto', block: 'start' });
  }

  // ---- routing: #/ board, #/detail/<slug>, #/board?cat=&status=&q= --------------
  function route() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/detail\/([A-Za-z0-9._-]+)/);
    if (m) { showDetail(m[1]); return; }
    $('detailPanel').hidden = true;
    var q = h.match(/^#\/board\?(.*)$/);
    if (q) {
      var params = new URLSearchParams(q[1]);
      if (params.get('category')) { state.cat = params.get('category'); $('cat').value = state.cat; }
      if (params.get('chain')) { state.chain = params.get('chain'); $('chain').value = state.chain; }
      if (params.get('status')) { state.status = params.get('status'); $('status').value = state.status; }
      if (params.get('q')) { state.q = params.get('q').toLowerCase(); $('q').value = params.get('q'); }
      if (params.get('sort')) { state.sort = params.get('sort'); $('sort').value = state.sort; }
      if (params.get('mintvl')) { state.mintvl = parseInt(params.get('mintvl'), 10) || 0; $('mintvl').value = String(state.mintvl); }
    }
    render();
  }
  window.addEventListener('hashchange', route);
  applySandbox();
  route();
})();
