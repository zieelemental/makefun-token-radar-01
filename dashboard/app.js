// Token Radar — the dashboard. No framework, no network: it renders window.RADAR,
// written by main.ts from the sealed snapshot. Sorting, filtering, the detail
// view and the model lab all run here, in the page, from that one dataset.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) { document.body.textContent = 'No radar data loaded.'; return; }

  // ---------- formatting ----------
  function usd(n) {
    if (n === null || n === undefined) return '—';
    var a = Math.abs(n);
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function usdFull(n) { return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function pct(v) {
    if (v === null || v === undefined) return '—';
    var s = (v > 0 ? '+' : '') + v.toFixed(1) + '%';
    var c = v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat';
    return '<span class="' + c + '">' + s + '</span>';
  }
  function age(v) {
    if (v === null || v === undefined) return '—';
    if (v < 30) return v + 'd';
    if (v < 365) return (v / 30).toFixed(1) + 'mo';
    return (v / 365).toFixed(1) + 'y';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---------- state ----------
  var state = { view: 'board', sort: 'rank', dir: 1, q: '', cat: '', wl: false, detail: null,
    labG: D.model.growth_weight, labM: D.model.maturity_floor, labOn: false };
  var rows = D.rows.slice();

  function maturity(ageDays, floor) {
    var d = ageDays === null || ageDays === undefined ? D.model.unknown_age_days : ageDays;
    if (d < D.model.maturity_peak_days) return floor + (1 - floor) * (d / D.model.maturity_peak_days);
    var over = Math.min((d - D.model.maturity_peak_days) / D.model.maturity_peak_days, 1);
    return 1 - D.model.maturity_old_penalty * over;
  }
  function labImplied(r) {
    var g = r.change_7d === null || r.change_7d === undefined ? 0 : r.change_7d;
    g = Math.min(D.model.growth_cap, Math.max(D.model.growth_floor, g));
    var gm = 1 + (g / 100) * state.labG;
    var mm = maturity(r.age_days, state.labM);
    return Math.max(1, Math.round(r.tvl_usd * r.base_multiple * gm * mm));
  }
  function viewRows() {
    var list = rows.map(function (r) {
      return { r: r, v: state.labOn ? labImplied(r) : r.implied_value_usd };
    });
    list.sort(function (a, b) {
      var k = state.sort;
      if (k === 'rank') return (b.v - a.v) * state.dir || (a.r.slug < b.r.slug ? -1 : 1);
      if (k === 'name' || k === 'category' || k === 'chains') {
        var x = k === 'chains' ? String(a.r.chains[0] || '') : String(a.r[k] || '');
        var y = k === 'chains' ? String(b.r.chains[0] || '') : String(b.r[k] || '');
        return x.localeCompare(y) * state.dir;
      }
      var nx = a.r[k], ny = b.r[k];
      if (nx === null || nx === undefined) return 1;
      if (ny === null || ny === undefined) return -1;
      return (ny - nx) * state.dir;
    });
    return list;
  }

  // ---------- header ----------
  document.getElementById('ver').textContent = 'model ' + D.model_version;
  document.getElementById('asof').textContent = D.as_of;
  var stats = [
    ['Protocols', D.rows.length + ' ranked'],
    ['Watchlist', D.watchlist_size + ' covered'],
    ['Pre-token found', D.early_size + ' beyond it'],
    ['Total implied', usd(D.total_implied_usd)],
    ['Global multiple', D.global_multiple.toFixed(3) + '×'],
    ['Snapshot', D.as_of],
  ];
  document.getElementById('stats').innerHTML = stats.map(function (s) {
    return '<div><dt>' + s[0] + '</dt><dd>' + s[1] + '</dd></div>';
  }).join('');

  // ---------- category filter ----------
  var cats = {};
  D.rows.forEach(function (r) { if (r.category) cats[r.category] = 1; });
  var sel = document.getElementById('cat');
  Object.keys(cats).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; sel.appendChild(o);
  });

  // ---------- board ----------
  var tbody = document.getElementById('rows');
  function filtered() {
    var q = state.q.trim().toLowerCase();
    return viewRows().filter(function (it) {
      var r = it.r;
      if (state.wl && !r.watchlist) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function renderBoard() {
    var list = filtered();
    document.getElementById('count').textContent = list.length + ' of ' + D.rows.length + ' rows';
    tbody.innerHTML = list.map(function (it, i) {
      var r = it.r;
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.detail === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="num">' + (state.labOn && state.sort === 'rank' ? (i + 1) : r.rank) + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + (r.watchlist ? '<span class="pill">WATCHLIST</span>' : '') +
        '<br><span class="cat">' + esc(r.slug) + '</span></td>' +
        '<td class="cat">' + esc(r.category || '—') + '</td>' +
        '<td class="chains">' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + usd(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + age(r.age_days) + '</td>' +
        '<td class="num"><b>' + usd(it.v) + '</b></td></tr>';
    }).join('');
  }
  tbody.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr');
    if (!tr) return;
    showDetail(tr.getAttribute('data-slug'));
  });
  document.querySelectorAll('#board thead th').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-k');
      if (state.sort === k) state.dir = -state.dir;
      else { state.sort = k; state.dir = 1; }
      renderBoard();
    });
  });
  document.getElementById('q').addEventListener('input', function (ev) { state.q = ev.target.value; renderBoard(); });
  sel.addEventListener('change', function (ev) { state.cat = ev.target.value; renderBoard(); });
  document.getElementById('wl').addEventListener('change', function (ev) { state.wl = ev.target.checked; renderBoard(); });

  // ---------- live ----------
  document.getElementById('liverows').innerHTML = D.live.map(function (p) {
    return '<tr><td><b>' + esc(p.name) + '</b><br><span class="cat">' + esc(p.slug) + '</span></td>' +
      '<td class="cat">' + esc(p.category || '—') + '</td>' +
      '<td class="chains">' + esc(p.chains.slice(0, 3).join(', ')) + '</td>' +
      '<td class="num">' + usd(p.tvl_usd) + '</td>' +
      '<td class="num">' + usd(p.mcap_usd) + '</td>' +
      '<td class="num">' + (p.mcap_tvl === null ? '—' : p.mcap_tvl.toFixed(3) + '×') + '</td>' +
      '<td class="num">' + pct(p.change_7d) + '</td></tr>';
  }).join('');

  // ---------- model tab ----------
  document.getElementById('calrows').innerHTML = D.calibration.map(function (c) {
    return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.live_count + '</td>' +
      '<td class="num">' + c.median_multiple.toFixed(3) + '×</td>' +
      '<td>' + (c.used ? 'used' : 'falls back to global ' + D.global_multiple.toFixed(3) + '×') + '</td></tr>';
  }).join('');
  var labG = document.getElementById('lab-g'), labM = document.getElementById('lab-m');
  function labApply() {
    state.labG = parseFloat(labG.value); state.labM = parseFloat(labM.value);
    state.labOn = state.labG !== D.model.growth_weight || state.labM !== D.model.maturity_floor;
    document.getElementById('lab-gv').textContent = state.labG.toFixed(2);
    document.getElementById('lab-mv').textContent = state.labM.toFixed(2);
    document.getElementById('lab-note').textContent = state.labOn ?
      'Lab active — the board above is re-ranked with these weights, not the submitted model.' :
      'Stated model — the board above matches the submitted board.';
    if (state.view === 'board') renderBoard();
  }
  labG.addEventListener('input', labApply);
  labM.addEventListener('input', labApply);
  document.getElementById('lab-reset').addEventListener('click', function () {
    labG.value = D.model.growth_weight; labM.value = D.model.maturity_floor; labApply();
  });
  labApply();

  // ---------- detail ----------
  var detailEl = document.getElementById('detail');
  function bySlug(slug) {
    for (var i = 0; i < D.rows.length; i++) if (D.rows[i].slug === slug) return D.rows[i];
    return null;
  }
  function showDetail(slug) {
    var r = bySlug(slug);
    if (!r) return;
    state.detail = slug;
    var base = r.tvl_usd * r.base_multiple;
    var comps = r.comparables || [];
    var tableHtml = comps.length ? '<table class="comp"><thead><tr><th>Live protocol</th><th>TVL</th><th>Market cap</th><th>Mcap / TVL</th></tr></thead><tbody>' +
      comps.map(function (p) {
        return '<tr><td>' + esc(p.name) + '</td><td class="num">' + usd(p.tvl_usd) + '</td><td class="num">' + usd(p.mcap_usd) + '</td><td class="num">' + p.multiple.toFixed(3) + '×</td></tr>';
      }).join('') + '</tbody></table>' : '';
    var compHtml;
    if (r.multiple_source === 'category') {
      compHtml = tableHtml + '<p class="lede">The category multiple above (' + r.base_multiple.toFixed(3) + '×) is the median of these ' + comps.length + ' live protocols.</p>';
    } else if (comps.length) {
      compHtml = tableHtml + '<p class="lede">Only ' + comps.length + ' live-token protocol' + (comps.length === 1 ? '' : 's') + ' in this category — too few to calibrate, so the global multiple (' + D.global_multiple.toFixed(3) + '×) applies.</p>';
    } else {
      compHtml = '<p class="lede">No live-token protocol in this category with a market cap in the snapshot — the global multiple (' + D.global_multiple.toFixed(3) + '×) applies.</p>';
    }
    // The farm plan rides with the row in the data file, so the detail view
    // shows the same seven steps the board carries.
    var steps = r.farm_steps || [];
    detailEl.innerHTML =
      '<button class="close" type="button" id="d-close">Close</button>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">Rank <b>#' + r.rank + '</b> · ' + esc(r.slug) + ' · ' + esc(r.category || 'no category') +
      ' · ' + esc(r.chains.join(', ')) + (r.watchlist ? ' · <span class="pill">WATCHLIST</span>' : '') + '</p>' +
      '<dl class="kv">' +
      '<div><dt>Implied value</dt><dd>' + usdFull(r.implied_value_usd) + '</dd></div>' +
      '<div><dt>TVL</dt><dd>' + usdFull(r.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + (r.change_7d === null ? '—' : (r.change_7d > 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</dd></div>' +
      '<div><dt>Age</dt><dd>' + age(r.age_days) + (r.age_days === null ? ' <small>unknown</small>' : '') + '</dd></div>' +
      '</dl>' +
      '<h3>How the value is built</h3>' +
      '<table class="modeltable"><tbody>' +
      '<tr><td>TVL &times; category multiple (' + r.base_multiple.toFixed(3) + '×)</td><td>' + usdFull(base) + '</td></tr>' +
      '<tr><td>&times; growth multiplier (' + r.growth_multiplier.toFixed(2) + '×)</td><td>' + usdFull(base * r.growth_multiplier) + '</td></tr>' +
      '<tr><td>&times; maturity multiplier (' + r.maturity_multiplier.toFixed(2) + '×)</td><td>' + usdFull(r.implied_value_usd) + '</td></tr>' +
      '</tbody></table>' +
      '<h3>Farm plan — 7 steps</h3>' +
      '<ol class="steps">' + steps.map(function (s) {
        var m = s.match(/ Cost: (.*)\. Time: (.*)\.$/);
        var text = m ? s.slice(0, m.index) : s;
        var meta = m ? 'Cost: <b>' + esc(m[1]) + '</b> · Time: <b>' + esc(m[2]) + '</b>' : '';
        return '<li>' + esc(text) + '<br><span class="meta">' + meta + '</span></li>';
      }).join('') + '</ol>' +
      '<h3>What the live market pays in this category</h3>' + compHtml +
      '<p class="lede" style="margin-top:12px">This protocol records no token. That is what its DefiLlama record says — never a claim that it has none.</p>';
    detailEl.hidden = false;
    document.getElementById('d-close').addEventListener('click', hideDetail);
    detailEl.scrollIntoView({ block: 'nearest' });
    renderBoard();
  }
  function hideDetail() { state.detail = null; detailEl.hidden = true; renderBoard(); }

  // ---------- tabs ----------
  function showView(v) {
    state.view = v;
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-view') === v);
    });
    document.getElementById('view-board').hidden = v !== 'board';
    document.getElementById('view-live').hidden = v !== 'live';
    document.getElementById('view-model').hidden = v !== 'model';
    if (v === 'board') renderBoard();
  }
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () { showView(b.getAttribute('data-view')); });
  });

  // ---------- hash routing (deep links for the screenshots) ----------
  function applyHash() {
    var h = window.location.hash || '';
    var q = {};
    h.replace(/^#/, '').split('&').forEach(function (part) {
      var kv = part.split('=');
      if (kv[0]) q[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    });
    if (q.view) showView(q.view);
    if (q.cat) { state.cat = q.cat; sel.value = q.cat; }
    if (q.wl === '1') { state.wl = true; document.getElementById('wl').checked = true; }
    if (q.q) { state.q = q.q; document.getElementById('q').value = q.q; }
    renderBoard();
    if (q.detail) showDetail(q.detail);
  }
  applyHash();
  renderBoard();
})();
