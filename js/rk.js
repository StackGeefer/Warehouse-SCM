/*
 * Monitoring RK Warehouse — kontrak sewa (HTE, Vacuum Truck, Crane & Tronton), Monitoring BBM,
 * dan RK / biaya lain (Material Used for Warehouse, Handak, Physical Check, Preservasi, Maintenance Armada, Ban & Spare Part).
 * Setiap item RK punya GL & Cost Center, lalu per bulan: Status, No. PR / RO / SA beserta nilainya.
 * Anggaran per GL (Available SAP, USD) dibandingkan dengan kebutuhan yang Belum PR → Sisa / (Kurang).
 * Data: data/rk.js (terenkripsi). Akses: Owner, Co-Owner, Warehouse, Receiving (lihat & update).
 */
(function (root) {
  'use strict';
  var FILE = 'data/rk.js';
  var BASE = 2026; // tahun pertama: datanya langsung di d.rk / d.liter / d.gls / d.asumsi; tahun berikutnya di d.th[tahun]
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var STATUS = ['Belum PR', 'Sudah PR', 'Sudah RO', 'Sudah SA', 'Tidak ada'];
  var ST_CLS = { 'Belum PR': 'belum', 'Rencana': 'rencana', 'Sudah PR': 'pr', 'Sudah RO': 'ro', 'Sudah SA': 'sa', 'Tidak ada': 'none' };
  var ST_INFO = {
    'Belum PR': 'Belum ada PR di SAP — butuh anggaran',
    'Rencana': 'Belum PR, sudah direncanakan memakai sisa anggaran',
    'Sudah PR': 'PR sudah ada & memegang anggaran, belum jadi RO',
    'Sudah RO': 'Sudah RO / PO, belum SA / GR',
    'Sudah SA': 'Sudah SA (jasa) / GR (material) — realisasi tercatat',
    'Tidak ada': 'Tidak ada pemakaian'
  };
  var GRP = { kontrak: 'Kontrak Sewa', bbm: 'BBM & Pelumas', lain: 'RK & Biaya Lain' };

  root.RkModule = function (ctx) {
    var S = ctx.S, esc = ctx.esc, toast = ctx.toast;
    var R = S.rk = { data: null, loading: null, year: Math.max(BASE, new Date().getFullYear()) };
    function view() { return document.getElementById('view'); }
    function pass() { return ctx.pass(); }
    function me() { return S.user ? S.user.name : ''; }
    function canEdit() { return ctx.canEdit(); }
    function clone(o) { return JSON.parse(JSON.stringify(o)); }
    function uid(p) { return p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }

    // ---------- format ----------
    function nf(n, d) { return n == null || n === '' || isNaN(n) ? '—' : Number(n).toLocaleString('id-ID', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
    function rp(n) { return n == null || n === '' || isNaN(n) ? '—' : (n < 0 ? '−' : '') + 'Rp ' + nf(Math.abs(Math.round(n))); }
    function usd(n) { return n == null || isNaN(n) ? '—' : (n < 0 ? '−' : '') + 'USD ' + nf(Math.abs(n), 2); }
    function jt(n) {
      if (n == null || isNaN(n)) return '—';
      var a = Math.abs(n), s = n < 0 ? '−' : '';
      if (a >= 1e9) return s + nf(a / 1e9, 2) + ' M';
      if (a >= 1e6) return s + nf(a / 1e6, 1) + ' jt';
      return s + nf(a);
    }
    function blnLbl(b) { if (!b) return '—'; var p = String(b).split('-'); return BLN[+p[1] - 1] + ' ' + p[0]; }
    function blnLong(b) { if (!b) return '—'; var p = String(b).split('-'); return BULAN[+p[1] - 1] + ' ' + p[0]; }
    function dmy(s) { if (!s) return ''; var p = String(s).split('-'); return p.length === 3 ? +p[2] + ' ' + BLN[+p[1] - 1] + ' ' + p[0] : s; }
    function fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); return d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + d.getFullYear() + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
    // Baca angka gaya Indonesia (19.489,244) maupun gaya SAP (54,204.11 atau 54204.11).
    // Dua jenis tanda: yang terakhir = desimal. Satu jenis: ribuan bila berulang atau berpola 18.440, selain itu desimal.
    function numIn(v) {
      if (v == null) return null;
      var s = String(v).replace(/[^\d,.\-]/g, '').replace(/^\.+/, ''); // titik di depan = sisa "Rp."
      if (!s) return null;
      var i = Math.max(s.lastIndexOf(','), s.lastIndexOf('.')), utuh = s.slice(0, Math.max(i, 0)), des = i > -1;
      if (des && !(/,/.test(s) && /\./.test(s))) des = s.indexOf(s[i]) === i && !(s.length - i === 4 && utuh.replace('-', '').length < 4);
      s = des ? utuh.replace(/[.,]/g, '') + '.' + s.slice(i + 1) : s.replace(/[.,]/g, '');
      var n = parseFloat(s); return isNaN(n) ? null : n;
    }
    function numStr(n, d) { return n == null || n === '' ? '' : Number(n).toLocaleString('id-ID', { maximumFractionDigits: d == null ? 2 : d }); }

    // ---------- data ----------
    async function load(force) {
      if (R.data && !force) return R.data;
      if (!R.loading || force) R.loading = pass().readJSON(FILE).then(function (d) { R.data = norm(d); R.loading = null; return R.data; }, function (e) { R.loading = null; throw e; });
      return R.loading;
    }
    function norm(d) {
      d = d || {};
      d.gls = d.gls || []; d.lines = d.lines || []; d.rk = d.rk || []; d.log = d.log || [];
      d.asumsi = d.asumsi || {}; d.liter = d.liter || {};
      // status "Rencana" tidak dipakai lagi → dianggap Belum PR
      d.lines.forEach(function (l) { (l.per || []).forEach(function (p) { if (p.st === 'Rencana') p.st = 'Belum PR'; }); });
      d.lines.forEach(function (l) { l.per = (l.per || []).sort(function (a, b) { return a.bln.localeCompare(b.bln) || String(a.saTgl || '').localeCompare(String(b.saTgl || '')); }); });
      d.th = d.th || {};
      Object.keys(d.th).forEach(function (y) { var t = d.th[y]; t.gls = t.gls || []; t.rk = t.rk || []; t.asumsi = t.asumsi || {}; t.liter = t.liter || {}; });
      return d;
    }
    // ---------- tahun ----------
    // RK, anggaran GL, asumsi & liter disimpan terpisah per tahun. Tahun yang belum diisi memakai daftar item & GL tahun sebelumnya dengan angka kosong.
    function slot(d, y, make) {
      if (y <= BASE) return d;
      if (d.th && d.th[y]) return d.th[y];
      var prev = slot(d, y - 1);
      var t = {
        gls: (prev.gls || []).map(function (g) { return { gl: g.gl, nama: g.nama, cc: g.cc, ccNama: g.ccNama, kurs: g.kurs }; }),
        rk: (prev.rk || []).map(function (r) { return { no: r.no, grp: r.grp, nama: r.nama, gl: r.gl, cc: r.cc, wpb: 0, rkap: 0, real: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }; }),
        asumsi: { kurs: (prev.asumsi || {}).kurs }, liter: {}, kursRk: prev.kursRk
      };
      if (make) { d.th = d.th || {}; d.th[y] = t; }
      return t;
    }
    function inYear(bln, y) { var b = +String(bln).slice(0, 4); return y <= BASE ? b <= BASE : b === y; }
    function linesOf(d, y) { return d.lines.map(function (l) { return Object.assign({}, l, { per: l.per.filter(function (p) { return inYear(p.bln, y); }) }); }); }
    // data tahun yang sedang dipilih (hanya untuk dibaca; perubahan selalu lewat save())
    function D() {
      var c = R.view;
      if (c && c.d === R.data && c.y === R.year) return c.v;
      var s = slot(R.data, R.year);
      R.view = { d: R.data, y: R.year, v: Object.assign({}, R.data, { gls: s.gls, rk: s.rk, asumsi: s.asumsi, liter: s.liter, kursRk: s.kursRk, trace: s.trace, lines: linesOf(R.data, R.year) }) };
      return R.view.v;
    }
    function years() {
      var t = new Date(), set = {}, max = Math.max(BASE, t.getFullYear() + (t.getMonth() >= 10 ? 1 : 0)); // tahun depan bisa disiapkan mulai November
      for (var y = BASE; y <= max; y++) set[y] = 1;
      Object.keys(R.data.th || {}).forEach(function (k) { set[k] = 1; });
      R.data.lines.forEach(function (l) { l.per.forEach(function (p) { var b = +String(p.bln).slice(0, 4); if (b > BASE) set[b] = 1; }); });
      set[R.year] = 1;
      return Object.keys(set).map(Number).sort();
    }
    function setYear(y) { if (y !== R.year) { R.year = y; R.rkOpen = {}; } }
    async function save(what, mutate) {
      var label = what;
      R.data = norm(await pass().atomic(FILE, 'MW_RK', 'Monitoring RK Warehouse — kontrak, BBM & RK (GL, CC, PR, RO, SA)', function (cur) {
        cur = norm(cur || clone(R.data || {}));
        mutate(cur);
        cur.updatedAt = new Date().toISOString(); cur.updatedBy = me();
        cur.log.unshift({ at: cur.updatedAt, by: me(), what: label });
        if (cur.log.length > 400) cur.log.length = 400;
        return cur;
      }, 'Monitoring RK: ' + label + ' (' + me() + ')'));
      return R.data;
    }
    function lineById(d, id) { return (d.lines || []).filter(function (l) { return l.id === id; })[0]; }
    // anggaran dibaca per GL + Cost Center (satu GL bisa punya beberapa funds center, mis. 6000001152 di BS114110 & BS114114)
    function glOf(code, cc) { var a = ((R.data && D().gls) || []).filter(function (g) { return g.gl === code; }); return (cc && a.filter(function (g) { return g.cc === cc; })[0]) || a[0]; }
    function glKey(g) { return g.gl + '|' + (g.cc || ''); }
    function lineKey(l) { return glKey(glOf(l.gl, l.cc) || l); }

    // ---------- hitung ----------
    function valOf(p) {
      if (p.st === 'Sudah SA') return p.saV != null ? p.saV : (p.nilai || 0);
      if (p.st === 'Sudah RO') return p.roV != null ? p.roV : (p.nilai || 0);
      if (p.st === 'Sudah PR') return p.prV != null ? p.prV : (p.nilai || 0);
      if (p.st === 'Tidak ada') return 0;
      return p.nilai || 0;
    }
    // BBM 2 periode: kalau baru satu periode yang punya PR / RO / SA, sisa (nilai sebulan − nilai dokumen) = kebutuhan periode lain yang BELUM PR
    function kosong(p) { var e = hasPer(p) ? PP.filter(function (q) { var o = p[q] || {}; return !(o.pr || o.ro || o.sa); }) : []; return e.length === 1 ? e[0] : ''; }
    function restOf(p) {
      if (['Sudah PR', 'Sudah RO', 'Sudah SA'].indexOf(p.st) < 0 || !kosong(p)) return 0;
      var r = (p.nilai || 0) - valOf(p); return r > 1 ? r : 0;
    }
    function lineSum(l) {
      var o = { sa: 0, ro: 0, pr: 0, butuh: 0, total: 0 };
      (l.per || []).forEach(function (p) {
        var v = valOf(p);
        if (p.st === 'Sudah SA') o.sa += v; else if (p.st === 'Sudah RO') o.ro += v; else if (p.st === 'Sudah PR') o.pr += v;
        else if (p.st === 'Belum PR' || p.st === 'Rencana') o.butuh += v;
        var rs = restOf(p); o.butuh += rs; o.total += v + rs;
      });
      return o;
    }
    function glSum(g) {
      var o = { butuh: 0, rencana: 0, belum: 0, sa: 0, commit: 0, nc: 0, lines: [] };
      D().lines.forEach(function (l) {
        if (l.gl !== g.gl && !l.per.some(function (p) { return p.gl === g.gl; })) return;
        if (l.cc && g.cc && l.cc !== g.cc) return; // beban ke network / funds center lain tidak memakai anggaran CC ini
        o.lines.push(l);
        l.per.forEach(function (p) {
          if ((p.gl || l.gl) !== g.gl) return;
          var v = valOf(p), rs = restOf(p);
          o.belum += rs; o.butuh += rs;
          if (p.st === 'Belum PR') { o.belum += v; o.butuh += v; }
          else if (p.st === 'Rencana') { o.rencana += v; o.butuh += v; }
          else if (p.st === 'Sudah SA') o.sa += v;
          else if ((p.st === 'Sudah PR' || p.st === 'Sudah RO') && l.noCommit) { o.nc += v; o.butuh += v; } // PO tanpa commitment (acct. assignment U) belum mengurangi Available
          else if (p.st === 'Sudah PR' || p.st === 'Sudah RO') o.commit += v;
        });
      });
      var k = g.kurs || ((D().asumsi || {}).kurs) || 16500;
      o.kurs = k; o.butuhUsd = o.butuh / k;
      o.kosong = g.avail == null; // Available SAP tahun ini belum diisi → sisa belum bisa dihitung
      o.sisa = (g.avail || 0) - o.butuhUsd;
      o.lepas = (g.lepas || []).reduce(function (a, x) { return a + (+x.usd || 0); }, 0);
      o.sisaLepas = o.sisa + o.lepas;
      return o;
    }
    // gabung beberapa dokumen dalam satu bulan → satu sel (status paling awal, nilai dijumlah)
    var ST_ORD = { 'Belum PR': 0, 'Rencana': 1, 'Sudah PR': 2, 'Sudah RO': 3, 'Sudah SA': 4, 'Tidak ada': 5 };
    function pick(a) { return a.items.filter(function (x) { return x.st === a.st || (a.rest && restOf(x)); })[0] || a.p; }
    function byMonth(l) {
      var m = {};
      l.per.forEach(function (p) {
        var a = m[p.bln];
        if (!a) a = m[p.bln] = { bln: p.bln, st: p.st, val: 0, items: [], est: p.est };
        var rs = restOf(p);
        a.items.push(p); a.val += valOf(p) + rs; if (p.est || rs) a.est = 1; if (rs) { a.rest = (a.rest || 0) + rs; a.st = 'Belum PR'; }
        if ((ST_ORD[p.st] == null ? 9 : ST_ORD[p.st]) < (ST_ORD[a.st] == null ? 9 : ST_ORD[a.st])) a.st = p.st;
      });
      Object.keys(m).forEach(function (k) { var a = m[k]; a.p = a.items[0]; a.ket = a.items.map(function (x) { return [x.desc, x.ket].filter(Boolean).join(' — '); }).filter(Boolean).join('\n'); });
      return m;
    }
    function docLabel(p) { return p.st === 'Sudah SA' ? (p.sa ? (/^\d/.test(p.sa) ? 'SA ' : '') + p.sa.split(',')[0] : p.ro ? 'PO ' + p.ro.split(',')[0] : 'SA') : p.st === 'Sudah RO' ? (p.ro ? 'RO ' + p.ro.split(',')[0] : 'RO') : p.st === 'Sudah PR' ? (p.pr ? 'PR ' + p.pr.split(',')[0] : 'PR') : p.st === 'Tidak ada' ? 'Tidak ada' : p.st === 'Rencana' ? 'RENCANA' : 'BELUM PR'; }
    function autoStatus(p) { return p.sa ? 'Sudah SA' : p.ro ? 'Sudah RO' : p.pr ? 'Sudah PR' : null; }
    function autoStatus2(a, b) { var s = [autoStatus(a), autoStatus(b)].filter(Boolean); return s.sort(function (x, y) { return ST_ORD[x] - ST_ORD[y]; })[0] || null; }
    // BBM: 2 periode per bulan (P1 tgl 1–14, P2 tgl 15–akhir bulan) — dokumen disimpan di p.p1 / p.p2
    var PP = ['p1', 'p2'];
    function hasPer(p) { return !!(p && (p.p1 || p.p2)); }
    function twoPer(l, p) { return !!(l && l.dua) || hasPer(p); }
    function joinPer(p, k) { return PP.map(function (q) { return p[q] && p[q][k]; }).filter(Boolean).join(', '); }
    function docTxt(p, k) { return hasPer(p) ? PP.map(function (q, i) { var v = p[q] && p[q][k]; return v ? 'P' + (i + 1) + ': ' + v : ''; }).filter(Boolean).join(' | ') : (p[k] || ''); }
    function perCell(p, k, v, sa) {
      var out = PP.map(function (q, i) {
        var o = p[q] || {}, no = o[k], ex = sa ? [o.tgl ? esc(dmy(o.tgl)) : '', o.inv ? 'Inv ' + esc(o.inv) : ''].filter(Boolean).join(' · ') : '';
        if (!no && !ex) return '';
        return '<div class="rk-pp"><span class="rk-ppl" title="Periode ' + (i + 1) + ' · tgl ' + (i ? '15–akhir bulan' : '1–14') + '">P' + (i + 1) + '</span><div>' + (no ? '<div class="mono rk-doc">' + esc(no).replace(/, /g, '<br>') + '</div>' : '') + (ex ? '<div class="small muted">' + ex + '</div>' : '') + '</div></div>';
      }).join('');
      if (!out && v == null) return '<span class="muted">—</span>';
      return out + (v != null ? '<div class="small">' + rp(v) + '</div>' : '');
    }

    // ---------- tampilan bersama ----------
    function tabs(active) {
      return '<div class="pc-tabs rk-tabs">' + [['rk', '#/rk', 'Ringkasan'], ['kontrak', '#/rk/kontrak', 'Kontrak Sewa'], ['bbm', '#/bbm', 'Monitoring BBM'], ['lain', '#/rk/lain', 'RK & Biaya Lain']].map(function (t) {
        return '<a class="chip-toggle' + (active === t[0] ? ' on' : '') + '" href="' + t[1] + '">' + t[2] + '</a>';
      }).join('') + '</div>';
    }
    function stBadge(st) { return '<span class="rk-st ' + (ST_CLS[st] || 'none') + '" title="' + esc(ST_INFO[st] || '') + '">' + esc(st || '—') + '</span>'; }
    function legend() {
      return '<div class="rk-legend">' + STATUS.map(function (s) { return '<span><i class="rk-dot ' + ST_CLS[s] + '"></i>' + esc(s) + '</span>'; }).join('') + '</div>';
    }
    function toolbar(extra) {
      var d = D();
      return '<div class="card card-pad toolbar rk-bar">' +
        '<div class="chips rk-years"><span class="small muted">Tahun</span>' + years().map(function (y) { return '<button class="chip-toggle' + (y === R.year ? ' on' : '') + '" data-rk="year" data-y="' + y + '">' + y + '</button>'; }).join('') + '</div>' +
        '<div class="small muted">' + (d.updatedAt ? 'Terakhir diperbarui <b>' + esc(fmtTime(d.updatedAt)) + '</b> oleh <b>' + esc(d.updatedBy || '') + '</b>' : esc(d.sumber || '')) + '</div><span class="spacer"></span>' +
        (extra || '') +
        '<button class="btn sm" data-rk="reload">Muat ulang</button><button class="btn sm" data-rk="xlsx">Download Excel</button></div>';
    }
    function glCard(g) {
      var s = glSum(g), neg = !s.kosong && s.sisa < 0;
      return '<div class="card rk-gl ' + (neg ? 'neg' : 'pos') + '">' +
        '<div class="rk-gl-h"><div><div class="rk-gl-code">GL ' + esc(g.gl) + '</div><div class="rk-gl-name">' + esc(g.nama || '') + '</div>' +
        '<div class="small muted">CC / Funds Ctr <b>' + esc(g.cc || '—') + '</b>' + (g.ccNama ? ' · ' + esc(g.ccNama) : '') + '</div></div>' +
        (canEdit() ? '<button class="btn sm ghost" data-rk="gl" data-gl="' + esc(g.gl) + '" data-cc="' + esc(g.cc || '') + '" title="Update anggaran">Update</button>' : '') + '</div>' +
        '<div class="rk-gl-rows">' +
        '<div><span>Available SAP</span><b>' + usd(g.avail) + '</b><small>' + (g.asOf ? 'per ' + esc(dmy(g.asOf)) : '') + '</small></div>' +
        '<div><span>' + (s.nc ? (s.belum ? 'Belum PR + PO tanpa commitment' : 'Kebutuhan PO tanpa commitment') : 'Belum PR') + '</span><b>' + rp(s.butuh) + '</b><small>≈ ' + usd(s.butuhUsd) + ' · kurs ' + nf(s.kurs) + (s.nc ? ' · belum memotong Available' : '') + '</small></div>' +
        '</div>' +
        (s.kosong ? '<div class="rk-gl-sisa"><span>Sisa anggaran</span><b>—</b><small>Available SAP ' + R.year + ' belum diisi</small></div>' :
        '<div class="rk-gl-sisa"><span>' + (neg ? 'KURANG anggaran' : 'Sisa anggaran') + '</span><b>' + usd(s.sisa) + '</b><small>≈ ' + rp(s.sisa * s.kurs) + '</small></div>') +
        (s.lepas ? '<div class="small muted rk-gl-lepas">Jika PR / RO lama dilepas (+' + usd(s.lepas) + '): <b class="' + (s.sisaLepas < 0 ? 'neg' : 'pos') + '">' + usd(s.sisaLepas) + '</b>' +
          '<ul>' + g.lepas.map(function (x) { return '<li><b>' + esc(x.doc) + '</b> ' + usd(+x.usd) + (x.ket ? ' — ' + esc(x.ket) : '') + '</li>'; }).join('') + '</ul></div>' : '') +
        '</div>';
    }
    function docCell(no, v, extra) {
      if (!no && v == null) return '<span class="muted">—</span>';
      return (no ? '<div class="mono rk-doc">' + esc(no).replace(/, /g, '<br>') + '</div>' : '') + (v != null ? '<div class="small">' + rp(v) + '</div>' : '') + (extra ? '<div class="small muted">' + extra + '</div>' : '');
    }
    function lineCard(l) {
      var s = lineSum(l), g = glOf(l.gl, l.cc), ed = canEdit(), bbm = l.grp === 'bbm';
      var meta = [];
      meta.push('<span class="rk-chip gl">GL <b>' + esc(l.gl || '—') + '</b>' + (g ? ' · ' + esc(g.nama) : '') + '</span>');
      meta.push('<span class="rk-chip">CC <b>' + esc(l.cc || '—') + '</b></span>');
      if (l.oa) meta.push('<span class="rk-chip">' + esc(l.oaLbl || 'OA') + ' <b class="mono">' + esc(l.oa) + '</b></span>');
      if (l.noCommit) meta.push('<span class="rk-chip" title="Account assignment U: nilai PO tidak membentuk commitment di BudCon. Termin yang belum SA dihitung sebagai kebutuhan anggaran.">PO tanpa commitment</span>');
      if (l.vendor) meta.push('<span class="rk-chip">' + esc(l.vendor) + '</span>');
      if (l.nilai) meta.push('<span class="rk-chip">Nilai / bulan <b>' + rp(l.nilai) + '</b></span>');
      if (l.akhir) meta.push('<span class="rk-chip">Kontrak s/d <b>' + esc(dmy(l.akhir)) + '</b></span>');
      if (l.rk && l.rk.length) meta.push('<span class="rk-chip muted">RK: ' + esc(l.rk.join(', ')) + '</span>');
      var rows = l.per.map(function (p) {
        var rs = restOf(p);
        return '<tr' + (ed ? ' class="clickable" data-rk="per" data-line="' + esc(l.id) + '" data-per="' + esc(p.id) + '"' : '') + '>' +
          '<td class="nowrap"><b>' + esc(blnLbl(p.bln)) + '</b>' + (p.est ? '<div class="small muted">forecast</div>' : '') + '</td>' +
          '<td>' + stBadge(p.st) + (rs ? '<div class="rk-rest">' + stBadge('Belum PR') + ' ' + kosong(p).toUpperCase() + '</div>' : '') + '</td>' +
          '<td class="num"><b>' + rp(valOf(p) + rs) + '</b>' + (rs ? '<div class="small rk-neg">' + kosong(p).toUpperCase() + ' belum PR ' + rp(rs) + '</div>' : '') + (bbm && p.qty ? '<div class="small muted">' + nf(p.qty) + ' L</div>' : '') + '</td>' +
          (hasPer(p) ? '<td>' + perCell(p, 'pr', p.prV) + '</td><td>' + perCell(p, 'ro', p.roV) + '</td><td>' + perCell(p, 'sa', p.saV, 1) + '</td>' :
          '<td>' + docCell(p.pr, p.prV) + '</td>' +
          '<td>' + docCell(p.ro, p.roV) + '</td>' +
          '<td>' + docCell(p.sa, p.saV, (p.saTgl ? esc(dmy(p.saTgl)) : '') + (p.inv ? (p.saTgl ? ' · ' : '') + 'Inv ' + esc(p.inv) : '')) + (!p.sa && p.saV == null && p.saTgl ? '<div class="small muted">' + esc(dmy(p.saTgl)) + '</div>' : '') + '</td>') +
          '<td class="rk-ket">' + (p.desc ? '<b>' + esc(p.desc) + '</b>' + (p.ket ? '<br>' : '') : '') + esc(p.ket || '') + (hasPer(p) && docTxt(p, 'ket') ? '<div class="small muted">' + esc(docTxt(p, 'ket')) + '</div>' : '') + (p.gl && p.gl !== l.gl ? '<div class="small rk-glx">GL ' + esc(p.gl) + '</div>' : '') + (p.oa || p.vendor ? '<div class="small muted">' + esc([p.oa ? 'OA/PO ' + p.oa : '', p.vendor].filter(Boolean).join(' · ')) + '</div>' : '') + '</td>' +
          (ed ? '<td class="c"><span class="rk-edit" title="Ubah">✎</span></td>' : '') + '</tr>';
      }).join('');
      return '<div class="card rk-line" id="rk-' + esc(l.id) + '">' +
        '<div class="rk-lh"><div class="rk-lt"><h3>' + esc(l.nama) + '</h3><div class="rk-meta">' + meta.join('') + '</div>' +
        (l.ket ? '<div class="small muted rk-lket">' + esc(l.ket) + '</div>' : '') + '</div>' +
        '<div class="rk-sum">' +
        '<div class="sa"><span>Sudah SA</span><b>' + jt(s.sa) + '</b></div>' +
        '<div class="cm"><span>PR / RO</span><b>' + jt(s.pr + s.ro) + '</b></div>' +
        '<div class="bl"><span>Belum PR</span><b>' + jt(s.butuh) + '</b></div></div></div>' +
        '<div class="rk-strip">' + (function () { var bm = byMonth(l); return Object.keys(bm).sort().map(function (k) { var a = bm[k]; return '<span class="rk-cell ' + ST_CLS[a.st] + '" title="' + esc(blnLong(k) + ' — ' + a.st + (a.items.length > 1 ? ' (' + a.items.length + ' dokumen)' : '')) + '">' + esc(BLN[+k.slice(5, 7) - 1]) + (a.items.length > 1 ? '<sup>' + a.items.length + '</sup>' : '') + '</span>'; }).join(''); })() + '</div>' +
        (l.per.length ? '<div class="table-wrap"><table class="grid rk-table"><thead><tr><th>Bulan</th><th>Status</th><th class="num">Nilai</th><th>No. PR / Reservasi</th><th>No. RO / PO</th><th>No. SA / GR / SP3</th><th>Uraian / Keterangan</th>' + (ed ? '<th></th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table></div>'
          : '<div class="muted small rk-empty">Belum ada data. ' + (ed ? 'Klik <b>+ Tambah bulan</b> untuk mengisi PR / RO / SA.' : '') + '</div>') +
        (ed ? '<div class="rk-lf"><button class="btn sm primary" data-rk="per-new" data-line="' + esc(l.id) + '">+ Tambah bulan / dokumen</button><button class="btn sm" data-rk="line" data-line="' + esc(l.id) + '">Ubah info (GL, CC, OA…)</button></div>' : '') +
        '</div>';
    }

    // ================= halaman =================
    async function render(page) {
      var v = view();
      if (!R.data) v.innerHTML = tabs(page) + '<div class="card card-pad muted">Memuat Monitoring RK…</div>';
      try { await load(!R.data); } catch (e) { v.innerHTML = tabs(page) + '<div class="card card-pad"><b>Gagal memuat</b><div class="small muted">' + esc(e.message) + '</div></div>'; return; }
      if (!D().lines.length && !D().gls.length) { v.innerHTML = tabs(page) + '<div class="card empty"><h3>Belum ada data Monitoring RK</h3></div>'; return; }
      R.page = page;
      var html = page === 'kontrak' ? pageKontrak() : page === 'bbm' ? pageBbm() : page === 'lain' ? pageLain() : pageRingkasan();
      v.innerHTML = tabs(page) + html;
      bind();
    }

    function months(lines) {
      var set = {};
      lines.forEach(function (l) { l.per.forEach(function (p) { set[p.bln] = 1; }); });
      return Object.keys(set).sort();
    }
    function petaHtml(lines, title) {
      var ms = months(lines);
      if (!ms.length) return '';
      var ed = canEdit();
      return '<div class="card rk-peta"><div class="rk-sec-h"><h3>' + esc(title) + '</h3>' + legend() + '</div><div class="table-wrap"><table class="grid rk-map"><thead><tr><th>Item RK</th><th>GL · CC</th>' +
        ms.map(function (m) { return '<th class="c">' + esc(blnLbl(m)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        lines.filter(function (l) { return l.per.length; }).map(function (l) {
          var by = byMonth(l);
          return '<tr><td><a href="' + (l.grp === 'bbm' ? '#/bbm' : '#/rk/' + (l.grp === 'kontrak' ? 'kontrak' : 'lain')) + '" data-rk="goto" data-line="' + esc(l.id) + '"><b>' + esc(l.nama) + '</b></a>' + (l.oa ? '<div class="small muted">' + esc(l.oaLbl || 'OA') + ' ' + esc(l.oa) + (l.vendor ? ' · ' + esc(l.vendor) : '') + '</div>' : '') + '</td>' +
            '<td class="small nowrap">' + esc(l.gl || '—') + '<div class="muted">' + esc(l.cc || '') + '</div></td>' +
            ms.map(function (m) {
              var a = by[m];
              if (!a) return '<td></td>';
              var n = a.items.length, p = pick(a);
              var doc = n > 1 ? n + ' dokumen' : restOf(p) ? kosong(p).toUpperCase() + ' BELUM PR' : docLabel(p);
              var act = ed ? ' data-rk="per" data-line="' + esc(l.id) + '" data-per="' + esc(p.id) + '"' : n > 1 ? ' data-rk="goto" data-line="' + esc(l.id) + '" data-href="' + (l.grp === 'bbm' ? '#/bbm' : '#/rk/' + (l.grp === 'kontrak' ? 'kontrak' : 'lain')) + '"' : '';
              return '<td class="rk-mc ' + ST_CLS[a.st] + (act ? ' clickable' : '') + '"' + act + ' title="' + esc((ed ? 'Klik untuk isi / ubah\n' : '') + blnLong(m) + ' — ' + a.st + (a.ket ? '\n' + a.ket : '')) + '"><div class="mono">' + esc(doc) + '</div><b>' + (a.st === 'Tidak ada' ? '' : (a.st === 'Belum PR' || a.est ? 'est. ' : '') + jt(a.val)) + '</b></td>';
            }).join('') + '</tr>';
        }).join('') + '</tbody></table></div></div>';
    }
    function actions(lines) {
      var out = [];
      (lines || D().lines).forEach(function (l) {
        var prOpen = {}, roOpen = {}, belum = [];
        l.per.forEach(function (p) {
          if (p.st === 'Sudah PR') { var k = docTxt(p, 'pr') || '(no. PR belum diisi)'; (prOpen[k] = prOpen[k] || []).push(p); }
          else if (p.st === 'Sudah RO') { var k2 = docTxt(p, 'ro') || '(no. RO belum diisi)'; (roOpen[k2] = roOpen[k2] || []).push(p); }
          else if (p.st === 'Belum PR' || p.st === 'Rencana') belum.push({ t: blnLbl(p.bln), v: valOf(p) });
          if (restOf(p)) belum.push({ t: blnLbl(p.bln) + ' ' + kosong(p).toUpperCase(), v: restOf(p) });
        });
        Object.keys(prOpen).forEach(function (k) { var ps = prOpen[k]; out.push({ t: 'pr', l: l, txt: 'Buat RO dari PR <b class="mono">' + esc(k) + '</b> — ' + ps.map(function (p) { return blnLbl(p.bln); }).join(', ') + ' (' + rp(ps.reduce(function (a, p) { return a + valOf(p); }, 0)) + ')' }); });
        Object.keys(roOpen).forEach(function (k) { var ps = roOpen[k]; out.push({ t: 'ro', l: l, txt: 'Menunggu SA / GR untuk RO <b class="mono">' + esc(k) + '</b> — ' + ps.map(function (p) { return blnLbl(p.bln); }).join(', ') + ' (' + rp(ps.reduce(function (a, p) { return a + valOf(p); }, 0)) + ')' }); });
        if (belum.length) out.push({ t: 'belum', l: l, txt: 'Buat PR — ' + belum.map(function (x) { return x.t; }).join(', ') + ' · butuh <b>' + rp(belum.reduce(function (a, x) { return a + x.v; }, 0)) + '</b>' });
      });
      return out;
    }
    function actionsHtml(filter, title) {
      var list = actions().filter(filter || function () { return true; });
      if (!list.length) return '';
      var lbl = { pr: ['Sudah PR', 'pr'], ro: ['Sudah RO', 'ro'], belum: ['Belum PR', 'belum'] };
      return '<details class="card card-pad rk-act"' + (list.length <= 8 ? ' open' : '') + '><summary><h3>' + esc(title || 'Tindak lanjut') + ' <span class="badge">' + list.length + '</span></h3><span class="small muted">' +
        ['belum', 'pr', 'ro'].map(function (t) { var n = list.filter(function (x) { return x.t === t; }).length; return n ? n + ' ' + lbl[t][0] : ''; }).filter(Boolean).join(' · ') + '</span></summary><ul>' +
        ['belum', 'pr', 'ro'].map(function (t) {
          return list.filter(function (x) { return x.t === t; }).map(function (x) {
            return '<li><span class="rk-st ' + lbl[t][1] + '">' + lbl[t][0] + '</span><div><b>' + esc(x.l.nama) + '</b> <span class="small muted">GL ' + esc(x.l.gl || '—') + ' · CC ' + esc(x.l.cc || '—') + '</span><div class="small">' + x.txt + '</div></div></li>';
          }).join('');
        }).join('') + '</ul></details>';
    }
    function sisaTahunLalu() {
      if (R.year <= BASE) return '';
      var y = R.year - 1, n = actions(linesOf(R.data, y)).length;
      return n ? '<div class="card card-pad remind-card"><b>' + n + ' tindak lanjut tahun ' + y + ' masih terbuka</b> (belum PR, menunggu RO, atau menunggu SA / GR). <button class="btn sm" data-rk="year" data-y="' + y + '">Lihat ' + y + '</button></div>' : '';
    }
    function pageRingkasan() {
      var d = D(), kon = d.lines.filter(function (l) { return l.grp === 'kontrak'; }), bbm = d.lines.filter(function (l) { return l.grp === 'bbm'; }), lain = d.lines.filter(function (l) { return l.grp === 'lain'; });
      var totS = { sa: 0, cm: 0, butuh: 0 };
      d.lines.forEach(function (l) { var s = lineSum(l); totS.sa += s.sa; totS.cm += s.pr + s.ro; totS.butuh += s.butuh; });
      var kurang = d.gls.map(function (g) { return [g, glSum(g)]; }).filter(function (x) { return !x[1].kosong && x[1].sisa < 0; });
      return toolbar() + sisaTahunLalu() +
        '<div class="kpis rk-kpis">' +
        '<div class="kpi"><div class="k">Sudah SA / GR</div><div class="v ok">' + jt(totS.sa) + '</div><div class="s">realisasi tercatat di SAP</div></div>' +
        '<div class="kpi"><div class="k">Sudah PR / RO</div><div class="v">' + jt(totS.cm) + '</div><div class="s">memegang anggaran, belum SA</div></div>' +
        '<div class="kpi"><div class="k">Belum PR</div><div class="v warn">' + jt(totS.butuh) + '</div><div class="s">butuh anggaran</div></div>' +
        '<div class="kpi' + (kurang.length ? ' bad' : '') + '"><div class="k">GL kurang anggaran</div><div class="v' + (kurang.length ? ' bad' : ' ok') + '">' + kurang.length + ' / ' + d.gls.length + '</div><div class="s">' + (kurang.length ? kurang.map(function (x) { return x[0].gl; }).join(', ') : d.gls.some(function (g) { return g.avail == null; }) ? 'Available SAP ' + R.year + ' belum lengkap' : 'semua cukup') + '</div></div>' +
        '</div>' +
        '<div class="rk-sec-h"><h3>Anggaran per GL</h3><span class="small muted">Sisa = Available SAP (USD) − kebutuhan Belum PR. Anggaran tidak bisa saling menutup antar GL maupun antar Cost Center.</span></div>' +
        '<div class="rk-gls">' + d.gls.map(glCard).join('') + '</div>' +
        petaHtml(kon.concat(lain), 'Peta Status Kontrak Sewa & RK — per bulan') +
        petaHtml(bbm, 'Peta Status BBM & Pelumas — per bulan') +
        actionsHtml(null, 'Tindak lanjut') +
        logHtml();
    }
    function logHtml() {
      var L = (R.data.log || []).slice(0, 25);
      if (!L.length) return '';
      return '<details class="card card-pad rk-log"><summary><b>Riwayat perubahan</b> <span class="small muted">' + R.data.log.length + ' catatan</span></summary><ul>' +
        L.map(function (x) { return '<li><span class="small muted">' + esc(fmtTime(x.at)) + '</span> <b>' + esc(x.by) + '</b> — ' + esc(x.what) + '</li>'; }).join('') + '</ul></details>';
    }
    function pageKontrak() {
      var d = D(), kon = d.lines.filter(function (l) { return l.grp === 'kontrak'; });
      var gls = {}; kon.forEach(function (l) { if (l.gl) gls[lineKey(l)] = 1; });
      return toolbar(canEdit() ? '<button class="btn sm primary" data-rk="line-new" data-grp="kontrak">+ Tambah kontrak</button>' : '') +
        '<div class="rk-gls">' + d.gls.filter(function (g) { return gls[glKey(g)]; }).map(glCard).join('') + '</div>' +
        petaHtml(kon, 'Peta Status per Bulan') +
        actionsHtml(function (x) { return x.l.grp === 'kontrak'; }, 'Tindak lanjut kontrak') +
        kon.map(lineCard).join('');
    }
    function pageLain() {
      var d = D(), lain = d.lines.filter(function (l) { return l.grp === 'lain'; });
      return toolbar(canEdit() ? '<button class="btn sm primary" data-rk="line-new" data-grp="lain">+ Tambah item RK</button>' : '') +
        rkTable() + traceHtml() +
        '<div class="rk-sec-h"><h3>Monitoring PR / RO / SA — RK &amp; Biaya Lain</h3><span class="small muted">GL &amp; CC diisi lewat <b>Ubah info</b> pada tiap item.</span></div>' +
        lain.map(lineCard).join('');
    }
    function traceHtml() {
      var T = D().trace;
      if (!T || !T.rows || !T.rows.length) return '';
      var t = { mon: 0, usd: 0, rp: 0, ram: 0 }, hasRam = T.rows.some(function (r) { return r.ram; });
      return '<div class="card rk-rk rk-trace"><div class="rk-sec-h"><h3>' + esc(T.judul || 'Trace anggaran di SAP') + '</h3><span class="small muted">' + esc(T.sumber || '') + '</span></div>' +
        '<div class="table-wrap"><table class="grid"><thead><tr><th>Program Kerja</th><th class="num">Laporan bulanan (USD)</th><th class="num">Ditemukan di SAP (USD)</th><th class="num">SAP (Rp)</th><th class="num">Selisih SAP − Laporan (USD)</th>' + (hasRam ? '<th class="num">Pembelian RAM (USD)</th><th class="num">Total realisasi (USD)</th>' : '') + '<th>Catatan</th></tr></thead><tbody>' +
        T.rows.map(function (r) {
          t.mon += r.mon || 0; t.usd += r.usd || 0; t.rp += r.rp || 0; t.ram += r.ram || 0;
          var sel = (r.usd || 0) - (r.mon || 0), ln = D().lines.filter(function (l) { return l.rk && l.rk.indexOf(r.prog) >= 0; })[0];
          return '<tr><td><b>' + (ln ? '<a href="#rk-' + esc(ln.id) + '" data-rk="goto" data-line="' + esc(ln.id) + '">' + esc(r.prog) + '</a>' : esc(r.prog)) + '</b></td><td class="num">' + nf(r.mon, 2) + '</td><td class="num"><b>' + nf(r.usd, 2) + '</b></td><td class="num">' + rp(r.rp) + '</td>' +
            '<td class="num ' + (sel < 0 ? 'rk-neg' : sel > 0 ? 'rk-pos' : '') + '"><b>' + (sel > 0 ? '+' : '') + nf(sel, 2) + '</b></td>' + (hasRam ? '<td class="num">' + (r.ram ? nf(r.ram, 2) : '—') + '</td><td class="num"><b>' + nf((r.usd || 0) + (r.ram || 0), 2) + '</b></td>' : '') + '<td class="small rk-ket">' + esc(r.ket || '') + '</td></tr>';
        }).join('') +
        '<tr class="total"><td>Total</td><td class="num">' + nf(t.mon, 2) + '</td><td class="num">' + nf(t.usd, 2) + '</td><td class="num">' + rp(t.rp) + '</td><td class="num">' + nf(t.usd - t.mon, 2) + '</td>' + (hasRam ? '<td class="num">' + nf(t.ram, 2) + '</td><td class="num">' + nf(t.usd + t.ram, 2) + '</td>' : '') + '<td></td></tr></tbody></table></div>' +
        (T.notes && T.notes.length ? '<ul class="small rk-tnotes">' + T.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    }
    function rkTable() {
      var d = D(), k = d.kursRk || 16700, ed = canEdit(), grp = '', open = R.rkOpen || (R.rkOpen = {});
      var tot = { wpb: 0, rkap: 0, real: 0, m: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
      var NC = 19; // jumlah kolom
      function sisaCell(v) { return '<td class="num rk-sisa ' + (v < 0 ? 'rk-neg' : 'rk-pos') + '"><b>' + (v < 0 ? '−' : '') + nf(Math.abs(v), 0) + '</b></td>'; }
      function pctCell(pct) { return '<td class="rk-pct"><div class="rk-pctw"><div class="rk-pbar"><i style="width:' + Math.min(100, pct).toFixed(1) + '%" class="' + (pct > 100 ? 'over' : '') + '"></i></div><span>' + nf(pct, 0) + '%</span></div></td>'; }
      function idrRow(i, o) {
        var rpv = function (v) { return (v < 0 ? '−' : '') + 'Rp ' + nf(Math.abs(v) * k, 0); };
        var mon = o.m.map(function (x, j) { return +x ? '<span><i>' + BLN[j] + '</i>' + rpv(+x) + '</span>' : ''; }).filter(Boolean).join('');
        return '<tr class="rk-idr' + (open[i] ? '' : ' hidden') + '" data-idr="' + i + '"><td></td><td colspan="' + (NC - 1) + '">' +
          '<div class="rk-idr-g">' +
          '<div><span>WP&amp;B</span><b>' + rpv(o.wpb) + '</b></div>' +
          '<div><span>RKAP</span><b>' + rpv(o.rkap) + '</b></div>' +
          '<div><span>Realisasi</span><b>' + rpv(o.real) + '</b></div>' +
          '<div class="' + (o.rkap - o.real < 0 ? 'neg' : 'pos') + '"><span>Sisa (RKAP − Realisasi)</span><b>' + rpv(o.rkap - o.real) + '</b></div>' +
          '</div>' +
          (mon ? '<div class="rk-idr-m"><span class="small muted">Realisasi per bulan:</span>' + mon + '</div>' : '') +
          '<div class="small muted">Versi IDR = USD × kurs laporan Rp ' + nf(k) + ' / USD.' +
          (ed && i !== 'tot' ? ' <button class="btn sm ghost" data-rk="rkrow" data-i="' + i + '">Ubah angka</button>' : '') + '</div>' +
          '</td></tr>';
      }
      var body = d.rk.map(function (r, i) {
        var real = (r.real || []).reduce(function (a, x) { return a + (+x || 0); }, 0), pct = r.rkap ? real / r.rkap * 100 : 0;
        tot.wpb += r.wpb || 0; tot.rkap += r.rkap || 0; tot.real += real; (r.real || []).forEach(function (x, j) { tot.m[j] += +x || 0; });
        var g = r.grp !== grp ? '<tr class="group"><td colspan="' + NC + '">' + esc(r.grp || '—') + '</td></tr>' : ''; grp = r.grp;
        return g + '<tr class="clickable rk-rrow' + (open[i] ? ' open' : '') + '" data-rk="rkidr" data-i="' + i + '" title="Klik untuk lihat versi IDR"><td class="c">' + esc(r.no) + '</td><td><b>' + esc(r.nama) + '</b>' +
          (r.src ? ' <span class="badge ' + (r.srcCls || 'ok') + ' rk-src" title="' + esc(r.srcKet || '') + '">' + esc(r.src) + '</span>' + (r.realLap ? '<div class="small muted">Laporan bulanan: ' + nf(r.realLap.reduce(function (a, x) { return a + (+x || 0); }, 0), 0) + '</div>' : '') : '') + '</td>' +
          '<td class="small nowrap">' + esc(r.gl || '—') + '<div class="muted">' + esc(r.cc || '') + '</div></td>' +
          '<td class="num">' + nf(r.wpb, 0) + '</td><td class="num"><b>' + nf(r.rkap, 0) + '</b></td>' +
          '<td class="num rk-real"><b>' + nf(real, 0) + '</b></td>' + pctCell(pct) +
          (r.real || []).map(function (x) { return '<td class="num small' + (+x ? '' : ' muted') + '">' + (+x ? nf(x, 0) : '–') + '</td>'; }).join('') +
          sisaCell((r.rkap || 0) - real) + '</tr>' +
          idrRow(i, { wpb: r.wpb || 0, rkap: r.rkap || 0, real: real, m: r.real || [] });
      }).join('');
      return '<div class="card rk-rk"><div class="rk-sec-h"><h3>RK Warehouse Operation ' + R.year + ' — WP&amp;B, RKAP, Realisasi &amp; Sisa (USD)</h3><span class="small muted">Kurs laporan Rp ' + nf(k) + ' / USD · nilai flat (kuning di Excel) = estimasi, realisasi menunggu SA. Klik baris untuk lihat versi IDR' + (ed ? ' &amp; ubah angka' : '') + '.</span></div>' +
        '<div class="table-wrap"><table class="grid rk-rkt"><thead><tr><th>No</th><th>Program Kerja</th><th>GL · CC</th><th class="num">WP&amp;B</th><th class="num">RKAP</th><th class="num">Realisasi</th><th>Serapan</th>' + BLN.map(function (b) { return '<th class="num">' + b + '</th>'; }).join('') + '<th class="num">Sisa</th></tr></thead><tbody>' + body +
        '<tr class="total clickable rk-rrow' + (open.tot ? ' open' : '') + '" data-rk="rkidr" data-i="tot" title="Klik untuk lihat versi IDR"><td></td><td>TOTAL</td><td></td><td class="num">' + nf(tot.wpb, 0) + '</td><td class="num">' + nf(tot.rkap, 0) + '</td><td class="num">' + nf(tot.real, 0) + '</td><td class="rk-pct"><div class="rk-pctw"><span>' + nf(tot.rkap ? tot.real / tot.rkap * 100 : 0, 0) + '%</span></div></td>' + tot.m.map(function (x) { return '<td class="num small">' + nf(x, 0) + '</td>'; }).join('') + sisaCell(tot.rkap - tot.real) + '</tr>' +
        idrRow('tot', tot) +
        '</tbody></table></div></div>';
    }
    function pageBbm() {
      var d = D(), bbm = d.lines.filter(function (l) { return l.grp === 'bbm'; }), a = d.asumsi || {}, ed = canEdit();
      var gls = []; bbm.forEach(function (l) { if (gls.indexOf(lineKey(l)) < 0) gls.push(lineKey(l)); });
      var ms = months(bbm);
      // ringkasan seperti sheet "Ringkasan" Excel forecast
      var sum = '<div class="card rk-peta"><div class="rk-sec-h"><h3>Rekap &amp; Forecast Anggaran BBM Jan–Des ' + R.year + ' (Rp)</h3>' + legend() + '</div><div class="table-wrap"><table class="grid rk-bbmt"><thead><tr><th>Uraian</th><th>CC</th>' +
        ms.map(function (m) { return '<th class="num">' + esc(blnLbl(m)) + '</th>'; }).join('') + '<th class="num">Total</th><th class="num">Sudah PR / RO / SA</th><th class="num">Belum PR</th></tr></thead><tbody>';
      var grand = { m: {}, t: 0, done: 0, ren: 0, bel: 0 };
      gls.forEach(function (key, gi) {
        var gl = key.split('|')[0], g = glOf(gl, key.split('|')[1]) || { gl: gl }, sub = { m: {}, t: 0, done: 0, ren: 0, bel: 0 };
        sum += '<tr class="group"><td colspan="' + (ms.length + 5) + '">' + String.fromCharCode(65 + gi) + '. GL ' + esc(gl) + ' ' + esc(g.nama || '') + ' · ' + esc(g.cc || '') + '</td></tr>';
        bbm.filter(function (l) { return lineKey(l) === key; }).forEach(function (l) {
          var by = byMonth(l), t = 0, done = 0, ren = 0, bel = 0;
          l.per.forEach(function (p) { var v = valOf(p), rs = restOf(p); t += v + rs; bel += rs; if (p.st === 'Rencana') ren += v; else if (p.st === 'Belum PR') bel += v; else if (p.st !== 'Tidak ada') done += v; });
          ms.forEach(function (m) { var v = by[m] ? by[m].val : 0; sub.m[m] = (sub.m[m] || 0) + v; });
          sub.t += t; sub.done += done; sub.ren += ren; sub.bel += bel;
          sum += '<tr><td><a href="#rk-' + esc(l.id) + '" data-rk="goto" data-line="' + esc(l.id) + '"><b>' + esc(l.nama) + '</b></a></td><td class="small">' + esc(l.cc || '') + '</td>' +
            ms.map(function (m) { var a = by[m]; if (!a) return '<td></td>'; return '<td class="num rk-mc ' + ST_CLS[a.st] + (ed ? ' clickable' : '') + '"' + (ed ? ' data-rk="per" data-line="' + esc(l.id) + '" data-per="' + esc(pick(a).id) + '"' : '') + ' title="' + esc(a.st + (a.ket ? '\n' + a.ket : '')) + '">' + nf(a.val) + (a.est ? '<div class="small muted">fc</div>' : '') + '</td>'; }).join('') +
            '<td class="num"><b>' + nf(t) + '</b></td><td class="num">' + nf(done) + '</td><td class="num">' + nf(bel) + '</td></tr>';
        });
        sum += '<tr class="total"><td>Subtotal ' + String.fromCharCode(65 + gi) + '</td><td></td>' + ms.map(function (m) { return '<td class="num">' + nf(sub.m[m]) + '</td>'; }).join('') + '<td class="num">' + nf(sub.t) + '</td><td class="num">' + nf(sub.done) + '</td><td class="num">' + nf(sub.bel) + '</td></tr>';
        ms.forEach(function (m) { grand.m[m] = (grand.m[m] || 0) + (sub.m[m] || 0); }); grand.t += sub.t; grand.done += sub.done; grand.ren += sub.ren; grand.bel += sub.bel;
      });
      sum += '<tr class="total grand"><td>TOTAL</td><td></td>' + ms.map(function (m) { return '<td class="num">' + nf(grand.m[m]) + '</td>'; }).join('') + '<td class="num">' + nf(grand.t) + '</td><td class="num">' + nf(grand.done) + '</td><td class="num">' + nf(grand.bel) + '</td></tr></tbody></table></div>' +
        '<div class="small muted rk-note">Dokumen BBM &amp; Handling Fee per bulan dibagi 2 periode: <b>P1</b> = tgl 1–14, <b>P2</b> = tgl 15–akhir bulan. ' + (R.year === BASE ? 'Jan–Agu = realisasi (sudah GR/SA &amp; invoice di SAP); Sep–Des = nilai dokumen PR / RO / SA di SAP; yang masih Belum PR = forecast (pelumas Desember = rata-rata Jan–Nov). ' : '') + 'Klik sel untuk update status &amp; No. PR / RO / SA.</div></div>';
      var asum = '<div class="card card-pad rk-asum"><div class="rk-sec-h"><h3>Asumsi forecast</h3>' + (ed ? '<button class="btn sm ghost" data-rk="asumsi">Ubah</button>' : '') + '</div><div class="rk-asum-g">' +
        [['Kurs dipakai', a.kurs ? 'Rp ' + nf(a.kurs) + ' / USD' : '—'], ['Kurs lama (budget)', a.kursLama ? 'Rp ' + nf(a.kursLama) : '—'], ['Biosolar Des', a.bio ? 'Rp ' + nf(a.bio, 2) + ' / L' : '—'], ['Pertalite Des', a.pert ? 'Rp ' + nf(a.pert, 2) + ' / L' : '—'], ['Handling Fee Des', a.hf ? 'Rp ' + nf(a.hf) + ' / L' : '—']]
          .map(function (x) { return '<div><span>' + x[0] + '</span><b>' + x[1] + '</b></div>'; }).join('') + '</div></div>';
      return toolbar() +
        '<div class="rk-gls">' + gls.map(function (key) { var g = glOf(key.split('|')[0], key.split('|')[1]); return g ? glCard(g) : ''; }).join('') + '</div>' +
        asum + (ms.length ? sum : '<div class="card card-pad muted">Belum ada data BBM ' + R.year + '. ' + (ed ? 'Klik <b>+ Tambah bulan / dokumen</b> pada kategori di bawah untuk mulai mengisi.' : '') + '</div>') + literHtml() +
        actionsHtml(function (x) { return x.l.grp === 'bbm'; }, 'Tindak lanjut BBM') +
        '<div class="rk-sec-h"><h3>Rincian per kategori — PR / RO / SA</h3></div>' +
        bbm.map(lineCard).join('');
    }
    function literHtml() {
      var L = D().liter || {}, out = L.out || L['in'];
      if (!out) { if (!canEdit()) return ''; out = {}; }
      var inn = L['in'] || {}, max = 1;
      for (var i = 0; i < 12; i++) max = Math.max(max, (+(out.bio || [])[i] || 0) + (+(out.per || [])[i] || 0), (+(inn.bio || [])[i] || 0) + (+(inn.per || [])[i] || 0));
      var tot = { bio: 0, per: 0 };
      var cols = BLN.map(function (b, i) {
        var bio = +(out.bio || [])[i] || 0, per = +(out.per || [])[i] || 0; tot.bio += bio; tot.per += per;
        return '<div class="rk-lcol" title="' + esc(BULAN[i] + ': Biosolar ' + nf(bio) + ' L · Pertalite ' + nf(per) + ' L' + (inn.bio ? ' · Penerimaan ' + nf((+(inn.bio[i]) || 0) + (+(inn.per || [])[i] || 0)) + ' L' : '')) + '">' +
          '<div class="rk-lstack" style="height:' + ((bio + per) / max * 100).toFixed(1) + '%"><i class="p" style="flex:' + per + '"></i><i class="b" style="flex:' + bio + '"></i></div>' +
          '<span class="v">' + (bio + per ? nf((bio + per) / 1000, 0) + 'k' : '') + '</span><span class="m">' + b + '</span></div>';
      }).join('');
      return '<div class="card card-pad rk-liter"><div class="rk-sec-h"><h3>Pengeluaran BBM ' + R.year + ' (Liter)</h3><div class="rk-legend"><span><i class="rk-dot lb"></i>Biosolar</span><span><i class="rk-dot lp"></i>Pertalite</span></div>' +
        (canEdit() ? '<button class="btn sm ghost" data-rk="liter">Ubah</button>' : '') + '</div>' +
        '<div class="rk-lchart">' + cols + '</div>' +
        '<div class="small muted">Total s/d sekarang: Biosolar <b>' + nf(tot.bio) + ' L</b> · Pertalite <b>' + nf(tot.per) + ' L</b>. Sumber: Laporan bulanan (Data Penerimaan &amp; Pengeluaran BBM).</div></div>';
    }

    // ================= form / modal =================
    function modal(html, cls) {
      closeModal();
      var ov = document.createElement('div');
      ov.className = 'pw-modal rk-modal ' + (cls || '');
      ov.id = 'rkModal';
      ov.innerHTML = '<div class="card card-pad">' + html + '</div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', function (e) { if (e.target === ov) closeModal(); });
      return ov;
    }
    function closeModal() { var m = document.getElementById('rkModal'); if (m) m.remove(); }
    function fld(label, inner, cls) { return '<label class="rk-f ' + (cls || '') + '"><span>' + label + '</span>' + inner + '</label>'; }
    function inp(id, val, ph, type) { return '<input class="input" id="' + id + '"' + (type ? ' type="' + type + '"' : '') + ' value="' + esc(val == null ? '' : val) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>'; }
    function money(id, val) { return '<input class="input num" inputmode="decimal" id="' + id + '" value="' + esc(numStr(val, 0)) + '" placeholder="Rp">'; }
    function gv(id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; }

    function normDoc(v, k) { return (k === 'tgl' || k === 'ket') ? v : String(v || '').split(/[\s,;\/]+/).filter(Boolean).join(', '); }
    function perForm(p) {
      var blk = function (i) {
        var o = p['p' + i] || {}, pre = 'rkP' + i;
        return '<div class="rk-dg per p' + i + '"><b>Periode ' + i + ' <span class="muted">· tgl ' + (i === 1 ? '1–14' : '15–akhir') + '</span></b>' +
          fld('No. PR', inp(pre + 'pr', o.pr, i === 1 ? 'mis. 200270670' : 'mis. 200270671')) +
          fld('No. RO / PO', inp(pre + 'ro', o.ro, 'mis. 4300093162')) +
          fld('No. GR / SA', inp(pre + 'sa', o.sa, 'mis. 5013350075')) +
          '<div class="rk-fg2">' + fld('Tgl GR / SA', inp(pre + 'tgl', o.tgl, '', 'date')) + fld('No. Invoice', inp(pre + 'inv', o.inv, 'opsional')) + '</div>' +
          fld('Catatan periode', inp(pre + 'ket', o.ket, 'mis. it.3')) + '</div>';
      };
      return '<div class="rk-docs rk-docs2">' + blk(1) + blk(2) + '</div>' +
        '<div class="rk-fg rk-fg3">' + fld('Nilai PR bulan ini (Rp)', money('rkPrV', p.prV)) + fld('Nilai RO bulan ini (Rp)', money('rkRoV', p.roV)) + fld('Nilai GR / SA bulan ini (Rp)', money('rkSaV', p.saV)) + '</div><div class="small rk-hint hidden" id="rkHint"></div>';
    }
    function openPer(lineId, perId, newBln) {
      var l = lineById(D(), lineId); if (!l) return;
      var p = perId ? l.per.filter(function (x) { return x.id === perId; })[0] : null;
      var isNew = !p, bbm = l.grp === 'bbm', dua = twoPer(l, p);
      if (!p) {
        var last = l.per[l.per.length - 1], t = new Date(), yy = R.year, mm;
        if (last && inYear(last.bln, yy)) { yy = +last.bln.slice(0, 4); mm = Math.min(12, +last.bln.slice(5, 7) + 1); }
        else mm = yy === t.getFullYear() ? t.getMonth() + 1 : yy < t.getFullYear() ? 12 : 1;
        var nb = yy + '-' + ('0' + mm).slice(-2);
        p = { bln: newBln || nb, st: 'Belum PR', nilai: l.nilai || null };
      }
      // dokumen lain di bulan yang sama → tab di atas form
      var sib = l.per.filter(function (x) { return x.bln === p.bln; });
      var tabTxt = function (x, i) { return hasPer(x) ? PP.filter(function (q) { return x[q]; }).map(function (q) { return 'Periode ' + q.slice(1); }).join(' & ') : 'Dokumen ' + (i + 1); };
      var docTabs = sib.length > 1 || (isNew && sib.length) ? '<div class="rk-dt"><span class="small muted">' + esc(blnLong(p.bln)) + ' — ' + sib.length + ' dokumen:</span><div class="rk-dt-l">' +
        sib.map(function (x, i) { return '<button type="button" class="rk-dt-b ' + ST_CLS[x.st] + (x === p ? ' on' : '') + '" data-rkm="tab" data-per="' + esc(x.id) + '"><b>' + esc(tabTxt(x, i)) + '</b><span>' + esc(x.st) + ' · ' + jt(valOf(x) + restOf(x)) + '</span></button>'; }).join('') +
        '<button type="button" class="rk-dt-b add' + (isNew ? ' on' : '') + '" data-rkm="tab" data-per=""><b>+ Dokumen</b><span>baru</span></button></div></div>' : '';
      var ov = modal(
        '<div class="rk-mh"><div><div class="small muted">' + esc(GRP[l.grp] || '') + ' · GL ' + esc(l.gl || '—') + ' · CC ' + esc(l.cc || '—') + '</div><h3>' + esc(l.nama) + '</h3></div><button class="icon-btn" data-rkm="close">✕</button></div>' + docTabs +
        '<div class="rk-fg">' +
        fld('Bulan', inp('rkBln', p.bln, '', 'month')) +
        fld('Status', '<select class="select" id="rkSt">' + STATUS.map(function (s) { return '<option' + (s === p.st ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select>') +
        fld('Nilai estimasi / realisasi (Rp)', money('rkNil', p.nilai)) +
        (bbm ? fld('Qty (Liter)', '<input class="input num" inputmode="decimal" id="rkQty" value="' + esc(numStr(p.qty, 0)) + '">') : fld('Forecast?', '<select class="select" id="rkEst"><option value="">Tidak</option><option value="1"' + (p.est ? ' selected' : '') + '>Ya — estimasi</option></select>')) +
        '</div>' +
        '<div class="rk-fg">' + fld('Uraian dokumen (opsional)', inp('rkDesc', p.desc, 'mis. SP3 Physical Check Gudang Handak')) + fld('GL dokumen (kosong = GL item ' + esc(l.gl || '—') + ')', inp('rkGl', p.gl, 'mis. 6001016170')) + '</div>' +
        (l.grp === 'kontrak' ? '<div class="rk-fg">' + fld('No. OA / PO bulan ini (kosong = OA kontrak)', inp('rkOa', p.oa, 'isi kalau kontraknya berganti')) + fld('Vendor bulan ini (kosong = vendor kontrak)', inp('rkVen', p.vendor, 'opsional')) + '</div>' : '') +
        (dua ? perForm(p) : '<div class="rk-docs">' +
        '<div class="rk-dg pr"><b>PR / Reservasi</b>' + fld('No. PR / Reservasi', inp('rkPr', p.pr, 'mis. 300657441')) + fld('Nilai PR (Rp)', money('rkPrV', p.prV)) + '</div>' +
        '<div class="rk-dg ro"><b>RO / PO</b>' + fld('No. RO', inp('rkRo', p.ro, 'mis. 3700385826')) + fld('Nilai RO (Rp)', money('rkRoV', p.roV)) + '</div>' +
        '<div class="rk-dg sa"><b>SA / GR / SP3</b>' + fld('No. SA / GR / SP3', inp('rkSa', p.sa, 'mis. 1004855675')) + fld('Nilai SA (Rp)', money('rkSaV', p.saV)) +
        fld('Tgl SA / dokumen', inp('rkSaTgl', p.saTgl, '', 'date')) + fld('No. Invoice', inp('rkInv', p.inv, 'opsional')) + '</div>' +
        '</div>') +
        fld('Keterangan', '<textarea class="input" id="rkKet" rows="2" placeholder="Catatan / tindak lanjut">' + esc(p.ket || '') + '</textarea>', 'full') +
        '<div class="small muted">Status otomatis menyesuaikan saat No. PR / RO / SA diisi (tetap bisa dipilih manual). ' + (dua ? 'Isi dokumen per periode: <b>P1</b> = tgl 1–14, <b>P2</b> = tgl 15–akhir bulan. Kalau satu periode punya 2 nomor (mis. 2 SA), pisahkan dengan koma.' : 'Beberapa nomor dipisah koma.') + ' Nilai PR / RO / SA kosong = memakai nilai estimasi. Satu bulan boleh berisi beberapa dokumen — klik <b>+ Tambah dokumen</b> lagi untuk bulan yang sama.</div>' +
        '<div class="rk-mf">' + (!isNew ? '<button class="btn danger" data-rkm="del">' + (sib.length > 1 ? 'Hapus dokumen ini' : 'Hapus bulan') + '</button>' : '') + '<span class="spacer"></span><button class="btn" data-rkm="close">Batal</button><button class="btn primary" data-rkm="save">Simpan</button></div>', 'rk-per');
      var manual = false, dirty = false;
      ov.addEventListener('input', function () { dirty = true; });
      ov.querySelector('#rkSt').addEventListener('change', function () { manual = true; });
      (dua ? ['rkP1pr', 'rkP1ro', 'rkP1sa', 'rkP2pr', 'rkP2ro', 'rkP2sa'] : ['rkPr', 'rkRo', 'rkSa']).forEach(function (id) {
        ov.querySelector('#' + id).addEventListener('input', function () {
          if (manual) return;
          var a = dua ? autoStatus2({ pr: gv('rkP1pr'), ro: gv('rkP1ro'), sa: gv('rkP1sa') }, { pr: gv('rkP2pr'), ro: gv('rkP2ro'), sa: gv('rkP2sa') }) : autoStatus({ pr: gv('rkPr'), ro: gv('rkRo'), sa: gv('rkSa') });
          if (a) ov.querySelector('#rkSt').value = a;
        });
      });
      if (dua) {
        // petunjuk: sisa periode yang belum PR; saat periode terakhir diisi PR-nya, nilai dokumen ikut jadi nilai sebulan penuh
        var cur = function () { var o = { st: gv('rkSt'), nilai: numIn(gv('rkNil')), prV: numIn(gv('rkPrV')), roV: numIn(gv('rkRoV')), saV: numIn(gv('rkSaV')) }; PP.forEach(function (q, i) { var x = 'rkP' + (i + 1); o[q] = { pr: gv(x + 'pr'), ro: gv(x + 'ro'), sa: gv(x + 'sa') }; }); return o; };
        var awal = restOf(p), prAsli = numStr(p.prV, 0), ikut = false;
        var hint = function (e) {
          if (e && e.target.id === 'rkPrV') { ikut = false; prAsli = null; }
          var o = cur(), h = ov.querySelector('#rkHint'), k = kosong(o), r = restOf(o), pf = ov.querySelector('#rkPrV'), tx = '';
          if (awal && !k && prAsli != null) { pf.value = gv('rkNil'); ikut = true; }
          else if (ikut && k) { pf.value = prAsli; ikut = false; r = restOf(cur()); }
          if (r) tx = '<b>' + k.toUpperCase() + ' belum PR: ' + rp(r) + '</b> — sisa nilai sebulan dikurangi nilai dokumen, otomatis dihitung sebagai kebutuhan anggaran.';
          else if (ikut) tx = 'Kedua periode sudah ada PR. <b>Nilai PR bulan ini</b> diisi total sebulan (' + esc(gv('rkPrV')) + ') — ganti kalau nilai PR di SAP berbeda.';
          h.innerHTML = tx; h.classList.toggle('hidden', !tx);
        };
        ov.addEventListener('input', hint); ov.addEventListener('change', hint); hint();
      }
      ov.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-rkm]'); if (!b) return;
        var a = b.getAttribute('data-rkm');
        if (a === 'close') return closeModal();
        if (a === 'tab') {
          var to = b.getAttribute('data-per');
          if (to === (p.id || '')) return;
          if (dirty && !confirm('Isian dokumen ini belum disimpan. Pindah dokumen dan buang isiannya?')) return;
          return openPer(l.id, to || null, p.bln);
        }
        if (a === 'del') {
          if (!confirm('Hapus data ' + (sib.length > 1 ? tabTxt(p, sib.indexOf(p)) + ' ' : '') + blnLong(p.bln) + ' (' + rp(valOf(p) + restOf(p)) + ') untuk ' + l.nama + '?')) return;
          b.disabled = true;
          try {
            var old = clone(p);
            await save('hapus ' + l.nama + ' ' + blnLbl(p.bln), function (cur) { var x = lineById(cur, l.id); if (x) x.per = x.per.filter(function (q) { return q.id !== p.id; }); });
            if (ctx.audit) ctx.audit('Monitoring RK', l.nama + ' — ' + blnLbl(old.bln) + ' (' + old.st + ')', old);
            closeModal(); toast('Data ' + blnLbl(old.bln) + ' dihapus'); rerender();
          } catch (err) { b.disabled = false; toast(err.message, true); }
          return;
        }
        if (a === 'save') {
          var bln = gv('rkBln');
          if (!/^\d{4}-\d{2}$/.test(bln)) { toast('Pilih bulan', true); return; }
          var np = {
            id: isNew ? uid('p') : p.id, bln: bln, st: gv('rkSt'), nilai: numIn(gv('rkNil')), desc: gv('rkDesc'), gl: gv('rkGl'),
            prV: numIn(gv('rkPrV')), roV: numIn(gv('rkRoV')), saV: numIn(gv('rkSaV')), ket: gv('rkKet')
          };
          if (dua) {
            PP.forEach(function (q, i) {
              var o = {}, pre = 'rkP' + (i + 1);
              ['pr', 'ro', 'sa', 'tgl', 'inv', 'ket'].forEach(function (k) { var v = normDoc(gv(pre + k), k); if (k === 'ket' && (o.pr || o.ro || o.sa) && /^belum PR/i.test(v)) v = ''; if (v) o[k] = v; });
              if (Object.keys(o).length) np[q] = o;
            });
            np.pr = joinPer(np, 'pr'); np.ro = joinPer(np, 'ro'); np.sa = joinPer(np, 'sa'); np.inv = joinPer(np, 'inv');
            np.saTgl = PP.map(function (q) { return np[q] && np[q].tgl; }).filter(Boolean).sort().pop() || '';
          } else { np.pr = gv('rkPr'); np.ro = gv('rkRo'); np.sa = gv('rkSa'); np.saTgl = gv('rkSaTgl'); np.inv = gv('rkInv'); }
          if (bbm) np.qty = numIn(gv('rkQty')); else if (gv('rkEst')) np.est = 1;
          if (bbm && p.est && np.st !== 'Sudah SA' && (np.st === 'Belum PR' || (np.prV == null && np.roV == null))) np.est = 1; // nilai PR / RO asli → bukan forecast lagi
          if (np.gl === l.gl) np.gl = '';
          if (l.grp === 'kontrak') { np.oa = gv('rkOa'); np.vendor = gv('rkVen'); if (np.oa === l.oa) np.oa = ''; if (np.vendor === l.vendor) np.vendor = ''; }
          Object.keys(np).forEach(function (k) { if (np[k] === '' || np[k] == null) delete np[k]; });
          b.disabled = true; b.textContent = 'Menyimpan…';
          try {
            await save(l.nama + ' ' + blnLbl(bln) + ': ' + np.st + (np.sa ? ' SA ' + docTxt(np, 'sa') : np.ro ? ' RO ' + docTxt(np, 'ro') : np.pr ? ' PR ' + docTxt(np, 'pr') : ''), function (cur) {
              var x = lineById(cur, l.id); if (!x) throw new Error('Item tidak ditemukan');
              x.per = x.per.filter(function (q) { return q.id !== p.id; });
              np.by = me(); np.at = new Date().toISOString();
              x.per.push(np); x.per.sort(function (u, w) { return u.bln.localeCompare(w.bln) || String(u.saTgl || '').localeCompare(String(w.saTgl || '')); });
            });
            setYear(Math.max(BASE, +bln.slice(0, 4))); closeModal(); toast('Tersimpan — ' + l.nama + ' ' + blnLbl(bln)); rerender();
          } catch (err) { b.disabled = false; b.textContent = 'Simpan'; toast(err.message, true); }
        }
      });
    }

    function openLine(lineId, grp) {
      var l = lineId ? lineById(D(), lineId) : { grp: grp, nama: '', gl: '', cc: '', oa: '', vendor: '', rk: [], per: [] };
      if (!l) return;
      var isNew = !lineId;
      var glOpts = '<option value="">— pilih / ketik GL —</option>' + D().gls.map(function (g) { return '<option value="' + esc(glKey(g)) + '"' + (g === glOf(l.gl, l.cc) ? ' selected' : '') + '>' + esc(g.gl + ' · ' + g.nama + ' (' + g.cc + ')') + '</option>'; }).join('') + '<option value="__other"' + (l.gl && !glOf(l.gl) ? ' selected' : '') + '>GL lain…</option>';
      var ov = modal(
        '<div class="rk-mh"><div><div class="small muted">' + esc(GRP[l.grp] || '') + '</div><h3>' + (isNew ? 'Tambah item' : 'Ubah info — ' + esc(l.nama)) + '</h3></div><button class="icon-btn" data-rkm="close">✕</button></div>' +
        '<div class="rk-fg">' +
        fld('Nama item / kontrak', inp('rlNama', l.nama, 'mis. Biaya Handak'), 'full') +
        fld('GL', '<select class="select" id="rlGl">' + glOpts + '</select>') +
        fld('GL lain (No. GL — nama)', inp('rlGl2', l.gl && !glOf(l.gl) ? l.gl : '', 'mis. 6001012345'), 'rl-gl2' + (l.gl && !glOf(l.gl) ? '' : ' hidden')) +
        fld('Cost Center / Funds Ctr', inp('rlCc', l.cc, 'mis. BS114110')) +
        fld('No. OA / Kontrak', inp('rlOa', l.oa, 'opsional')) +
        fld('Vendor', inp('rlVen', l.vendor, 'opsional')) +
        fld('Nilai per bulan (Rp)', money('rlNil', l.nilai)) +
        fld('Kontrak berakhir', inp('rlAkhir', l.akhir, '', 'date')) +
        (l.grp === 'bbm' ? fld('Dokumen per bulan', '<select class="select" id="rlDua"><option value="">1 dokumen</option><option value="1"' + (l.dua ? ' selected' : '') + '>2 periode (P1 & P2)</option></select>') : '') +
        fld('Program RK terkait', inp('rlRk', (l.rk || []).join(', '), 'mis. Sewa Crane, Sewa Truck Tronton'), 'full') +
        fld('Catatan', '<textarea class="input" id="rlKet" rows="2">' + esc(l.ket || '') + '</textarea>', 'full') +
        '</div>' +
        '<div class="rk-mf">' + (!isNew && ctx.isOwner() ? '<button class="btn danger" data-rkm="del">Hapus item</button>' : '') + '<span class="spacer"></span><button class="btn" data-rkm="close">Batal</button><button class="btn primary" data-rkm="save">Simpan</button></div>', 'rk-line-m');
      ov.querySelector('#rlGl').addEventListener('change', function () {
        var other = this.value === '__other';
        ov.querySelector('.rl-gl2').classList.toggle('hidden', !other);
        var v = this.value.split('|'), g = glOf(v[0], v[1]), cc = gv('rlCc');
        if (g && (!cc || D().gls.some(function (x) { return x.cc === cc; }))) ov.querySelector('#rlCc').value = g.cc || '';
      });
      ov.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-rkm]'); if (!b) return;
        var a = b.getAttribute('data-rkm');
        if (a === 'close') return closeModal();
        if (a === 'del') {
          if (!confirm('Hapus item "' + l.nama + '" beserta semua data bulanannya?')) return;
          try {
            var old = clone(l);
            await save('hapus item ' + l.nama, function (cur) { cur.lines = cur.lines.filter(function (x) { return x.id !== l.id; }); });
            if (ctx.audit) ctx.audit('Monitoring RK', 'Item ' + old.nama, old);
            closeModal(); toast('Item dihapus'); rerender();
          } catch (err) { toast(err.message, true); }
          return;
        }
        if (a === 'save') {
          var nama = gv('rlNama'); if (!nama) { toast('Isi nama item', true); return; }
          var gl = gv('rlGl') === '__other' ? gv('rlGl2') : gv('rlGl').split('|')[0];
          var info = { nama: nama, gl: gl, cc: gv('rlCc'), oa: gv('rlOa'), vendor: gv('rlVen'), nilai: numIn(gv('rlNil')), akhir: gv('rlAkhir'), rk: gv('rlRk') ? gv('rlRk').split(/\s*,\s*/).filter(Boolean) : [], ket: gv('rlKet') };
          if (l.grp === 'bbm') info.dua = gv('rlDua') ? 1 : undefined;
          b.disabled = true;
          try {
            await save((isNew ? 'tambah item ' : 'ubah info ') + nama, function (cur) {
              if (isNew) cur.lines.push(Object.assign({ id: uid(l.grp), grp: l.grp, per: [] }, info));
              else { var x = lineById(cur, l.id); if (!x) throw new Error('Item tidak ditemukan'); Object.assign(x, info); }
            });
            closeModal(); toast('Tersimpan'); rerender();
          } catch (err) { b.disabled = false; toast(err.message, true); }
        }
      });
    }

    function openGl(code, cc) {
      var g = glOf(code, cc), y = R.year; if (!g) return;
      var ov = modal(
        '<div class="rk-mh"><div><div class="small muted">Anggaran SAP (FMRP_RW_BUDCON)</div><h3>GL ' + esc(g.gl) + ' — ' + esc(g.nama) + '</h3></div><button class="icon-btn" data-rkm="close">✕</button></div>' +
        '<div class="rk-fg">' +
        fld('Nama GL', inp('rgNama', g.nama)) + fld('Cost Center / Funds Ctr', inp('rgCc', g.cc)) +
        fld('Keterangan CC', inp('rgCcN', g.ccNama, 'mis. Manager Rantau Field')) +
        fld('Available SAP (USD)', '<input class="input num" inputmode="decimal" id="rgAv" value="' + esc(numStr(g.avail, 2)) + '">') +
        fld('Kurs dipakai (Rp / USD)', '<input class="input num" inputmode="decimal" id="rgKurs" value="' + esc(numStr(g.kurs, 2)) + '">') +
        fld('Data per tanggal', inp('rgAsOf', g.asOf, '', 'date')) +
        fld('PR / RO lama yang bisa dilepas — satu per baris: <i>Dokumen ; USD ; keterangan</i>', '<textarea class="input" id="rgLepas" rows="3">' + esc((g.lepas || []).map(function (x) { return x.doc + ' ; ' + numStr(x.usd, 2) + ' ; ' + (x.ket || ''); }).join('\n')) + '</textarea>', 'full') +
        '</div><div class="rk-mf"><span class="spacer"></span><button class="btn" data-rkm="close">Batal</button><button class="btn primary" data-rkm="save">Simpan</button></div>', 'rk-gl-m');
      ov.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-rkm]'); if (!b) return;
        if (b.getAttribute('data-rkm') === 'close') return closeModal();
        var info = {
          nama: gv('rgNama'), cc: gv('rgCc'), ccNama: gv('rgCcN'), avail: numIn(gv('rgAv')), kurs: numIn(gv('rgKurs')), asOf: gv('rgAsOf'),
          lepas: gv('rgLepas').split('\n').map(function (s) { var p = s.split(';'); return p[0].trim() ? { doc: p[0].trim(), usd: numIn(p[1]) || 0, ket: (p.slice(2).join(';') || '').trim() } : null; }).filter(Boolean)
        };
        b.disabled = true;
        try {
          await save('anggaran ' + y + ' GL ' + g.gl + ' ' + (g.cc || '') + ' available ' + numStr(info.avail, 2) + ' USD', function (cur) { var x = slot(cur, y, true).gls.filter(function (q) { return q.gl === g.gl && q.cc === g.cc; })[0]; if (x) Object.assign(x, info); });
          closeModal(); toast('Anggaran GL ' + g.gl + ' diperbarui'); rerender();
        } catch (err) { b.disabled = false; toast(err.message, true); }
      });
    }

    function openAsumsi() {
      var a = D().asumsi || {}, y = R.year;
      var ov = modal('<div class="rk-mh"><h3>Asumsi forecast BBM ' + y + '</h3><button class="icon-btn" data-rkm="close">✕</button></div><div class="rk-fg">' +
        [['raKurs', 'Kurs dipakai (Rp / USD)', a.kurs], ['raKL', 'Kurs lama / budget', a.kursLama], ['raBio', 'Harga Biosolar Desember (Rp / L)', a.bio], ['raPer', 'Harga Pertalite Desember (Rp / L)', a.pert], ['raHf', 'Handling Fee Desember (Rp / L)', a.hf]]
          .map(function (x) { return fld(x[1], '<input class="input num" inputmode="decimal" id="' + x[0] + '" value="' + esc(numStr(x[2], 3)) + '">'); }).join('') +
        '</div><div class="rk-mf"><span class="spacer"></span><button class="btn" data-rkm="close">Batal</button><button class="btn primary" data-rkm="save">Simpan</button></div>');
      ov.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-rkm]'); if (!b) return;
        if (b.getAttribute('data-rkm') === 'close') return closeModal();
        var n = { kurs: numIn(gv('raKurs')), kursLama: numIn(gv('raKL')), bio: numIn(gv('raBio')), pert: numIn(gv('raPer')), hf: numIn(gv('raHf')) };
        b.disabled = true;
        try { await save('asumsi forecast BBM ' + y, function (cur) { slot(cur, y, true).asumsi = n; }); closeModal(); toast('Asumsi tersimpan'); rerender(); }
        catch (err) { b.disabled = false; toast(err.message, true); }
      });
    }

    function openLiter() {
      var y = R.year, L = D().liter || {}, inn = L['in'] || { bio: [], per: [] }, out = L.out || { bio: [], per: [] };
      var ov = modal('<div class="rk-mh"><h3>Penerimaan &amp; Pengeluaran BBM ' + y + ' (Liter)</h3><button class="icon-btn" data-rkm="close">✕</button></div>' +
        '<div class="table-wrap"><table class="grid rk-litt"><thead><tr><th>Bulan</th><th>Terima Biosolar</th><th>Terima Pertalite</th><th>Keluar Biosolar</th><th>Keluar Pertalite</th></tr></thead><tbody>' +
        BLN.map(function (b, i) {
          return '<tr><td><b>' + b + '</b></td>' + [['ib', inn.bio], ['ip', inn.per], ['ob', out.bio], ['op', out.per]].map(function (c) { return '<td><input class="input sm num" inputmode="decimal" id="rl' + c[0] + i + '" value="' + esc(numStr((c[1] || [])[i], 0)) + '"></td>'; }).join('') + '</tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="rk-mf"><span class="spacer"></span><button class="btn" data-rkm="close">Batal</button><button class="btn primary" data-rkm="save">Simpan</button></div>', 'rk-wide');
      ov.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-rkm]'); if (!b) return;
        if (b.getAttribute('data-rkm') === 'close') return closeModal();
        function col(k) { var a = []; for (var i = 0; i < 12; i++) a.push(numIn(gv('rl' + k + i))); return a; }
        var n = { 'in': { bio: col('ib'), per: col('ip') }, out: { bio: col('ob'), per: col('op') } };
        b.disabled = true;
        try { await save('liter BBM ' + y, function (cur) { slot(cur, y, true).liter = n; }); closeModal(); toast('Data liter tersimpan'); rerender(); }
        catch (err) { b.disabled = false; toast(err.message, true); }
      });
    }

    function openRkRow(i) {
      var r = D().rk[i], y = R.year; if (!r) return;
      var ov = modal('<div class="rk-mh"><div><div class="small muted">RK ' + y + ' · ' + esc(r.grp || '') + '</div><h3>' + esc(r.no + '. ' + r.nama) + '</h3></div><button class="icon-btn" data-rkm="close">✕</button></div>' +
        '<div class="rk-fg">' + fld('Program kerja', inp('rrNama', r.nama), 'full') +
        fld('GL', inp('rrGl', r.gl, 'mis. 6001010150')) + fld('Cost Center', inp('rrCc', r.cc, 'mis. BS114110')) +
        fld('WP&amp;B (USD)', '<input class="input num" id="rrWpb" value="' + esc(numStr(r.wpb, 2)) + '">') + fld('RKAP (USD)', '<input class="input num" id="rrRkap" value="' + esc(numStr(r.rkap, 2)) + '">') + '</div>' +
        '<div class="small muted" style="margin:6px 0">Realisasi per bulan (USD)</div><div class="rk-mgrid">' +
        BLN.map(function (b, j) { return fld(b, '<input class="input sm num" inputmode="decimal" id="rrM' + j + '" value="' + esc(numStr((r.real || [])[j], 2)) + '">'); }).join('') + '</div>' +
        '<div class="rk-mf"><span class="spacer"></span><button class="btn" data-rkm="close">Batal</button><button class="btn primary" data-rkm="save">Simpan</button></div>', 'rk-wide');
      ov.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-rkm]'); if (!b) return;
        if (b.getAttribute('data-rkm') === 'close') return closeModal();
        var real = []; for (var j = 0; j < 12; j++) real.push(numIn(gv('rrM' + j)) || 0);
        var n = { nama: gv('rrNama') || r.nama, gl: gv('rrGl'), cc: gv('rrCc'), wpb: numIn(gv('rrWpb')) || 0, rkap: numIn(gv('rrRkap')) || 0, real: real };
        b.disabled = true;
        try { await save('RK ' + y + ' ' + n.nama, function (cur) { var rk = slot(cur, y, true).rk, x = rk.filter(function (q) { return q.no === r.no && q.nama === r.nama; })[0] || rk[i]; if (x) Object.assign(x, n); }); closeModal(); toast('RK tersimpan'); rerender(); }
        catch (err) { b.disabled = false; toast(err.message, true); }
      });
    }

    // ================= Excel =================
    async function exportXlsx() {
      var Ex = await ctx.loadExcelJS();
      var wb = new Ex.Workbook(), d = D();
      function head(ws, cols) {
        ws.columns = cols.map(function (c) { return { header: c[0], width: c[1] }; });
        ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
        ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1730' } };
        ws.getRow(1).alignment = { vertical: 'middle', wrapText: true }; ws.getRow(1).height = 30;
        ws.views = [{ state: 'frozen', ySplit: 1 }];
      }
      var STF = { 'Sudah SA': 'FFD9F2E1', 'Sudah RO': 'FFDCE8FB', 'Sudah PR': 'FFFFF2CC', 'Belum PR': 'FFFADBD8', 'Rencana': 'FFEDE3FB', 'Tidak ada': 'FFF1F3F6' };
      var w1 = wb.addWorksheet('Anggaran GL');
      head(w1, [['GL', 13], ['Nama GL', 24], ['Cost Center', 13], ['Available SAP (USD)', 18], ['Per tanggal', 13], ['Kurs', 10], ['Belum PR (Rp)', 22], ['Belum PR (USD)', 20], ['Sisa / (Kurang) USD', 18], ['Sisa / (Kurang) Rp', 20], ['Bisa dilepas (USD)', 16], ['Sisa jika dilepas (USD)', 18]]);
      d.gls.forEach(function (g) { var s = glSum(g); var r = w1.addRow([g.gl, g.nama, g.cc, g.avail, g.asOf, s.kurs, s.butuh, s.butuhUsd].concat(s.kosong ? [null, null, null, null] : [s.sisa, s.sisa * s.kurs, s.lepas, s.sisaLepas])); [9, 10, 12].forEach(function (c) { if (r.getCell(c).value < 0) r.getCell(c).font = { color: { argb: 'FFC81E1E' }, bold: true }; }); });
      [4, 8, 9, 11, 12].forEach(function (c) { w1.getColumn(c).numFmt = '#,##0.00;[Red]-#,##0.00'; }); [6, 7, 10].forEach(function (c) { w1.getColumn(c).numFmt = '#,##0;[Red]-#,##0'; });
      var w2 = wb.addWorksheet('Monitoring PR-RO-SA');
      head(w2, [['Kelompok', 14], ['Item RK', 30], ['GL', 12], ['Cost Center', 12], ['No. OA', 12], ['Vendor', 24], ['Bulan', 10], ['Status', 11], ['Nilai (Rp)', 16], ['Qty (L)', 10], ['No. PR / Reservasi', 22], ['Nilai PR', 15], ['No. RO / PO', 24], ['Nilai RO', 15], ['No. SA / GR / SP3', 26], ['Nilai SA', 15], ['Tgl SA / dok', 11], ['No. Invoice', 13], ['Uraian', 40], ['Keterangan', 60], ['GL dokumen', 12], ['Diubah oleh', 14]]);
      d.lines.forEach(function (l) {
        (l.per.length ? l.per.reduce(function (a, p) { a.push(p); if (restOf(p)) { var o = { bln: p.bln, st: 'Belum PR', nilai: restOf(p), ket: 'Periode ' + kosong(p).slice(1) + ' belum PR (forecast)', gl: p.gl, by: p.by }; a.push(o); } return a; }, []) : [{}]).forEach(function (p) {
          var r = w2.addRow([GRP[l.grp] || l.grp, l.nama, l.gl, l.cc, p.oa || l.oa, p.vendor || l.vendor, p.bln ? blnLbl(p.bln) : '', p.st || '', p.bln ? valOf(p) : null, p.qty, docTxt(p, 'pr'), p.prV, docTxt(p, 'ro'), p.roV, docTxt(p, 'sa'), p.saV, hasPer(p) ? docTxt(p, 'tgl') : p.saTgl, docTxt(p, 'inv'), p.desc, p.ket, p.gl || l.gl, p.by]);
          if (STF[p.st]) r.getCell(8).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: STF[p.st] } };
          r.alignment = { vertical: 'top', wrapText: true };
        });
      });
      [9, 10, 12, 14, 16].forEach(function (c) { w2.getColumn(c).numFmt = '#,##0'; });
      w2.autoFilter = { from: 'A1', to: 'V1' };
      var w3 = wb.addWorksheet('Peta Status');
      var ms = months(d.lines);
      head(w3, [['Item RK', 30], ['GL', 12], ['CC', 11]].concat(ms.map(function (m) { return [blnLbl(m), 18]; })));
      d.lines.filter(function (l) { return l.per.length; }).forEach(function (l) {
        var by = byMonth(l);
        var r = w3.addRow([l.nama, l.gl, l.cc].concat(ms.map(function (m) { var a = by[m]; return a ? a.st + '\n' + (a.items.length > 1 ? a.items.length + ' dokumen' : docLabel(a.p)) + '\nRp ' + nf(a.val) : ''; })));
        ms.forEach(function (m, i) { var a = by[m]; if (a && STF[a.st]) r.getCell(4 + i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: STF[a.st] } }; });
        r.alignment = { vertical: 'top', wrapText: true };
      });
      if (d.rk.length) {
        var w4 = wb.addWorksheet('RK ' + R.year + ' (USD)');
        head(w4, [['No', 5], ['Kelompok', 10], ['Program Kerja', 32], ['GL', 12], ['CC', 11], ['WP&B', 13], ['RKAP', 13], ['Realisasi', 13], ['Serapan', 9]].concat(BLN.map(function (b) { return [b, 11]; })).concat([['Sisa', 13], ['RKAP (IDR)', 17], ['Realisasi (IDR)', 17], ['Sisa (IDR)', 17]]));
        var kr = d.kursRk || 16700;
        d.rk.forEach(function (r) { var real = (r.real || []).reduce(function (a, x) { return a + (+x || 0); }, 0), sisa = (r.rkap || 0) - real; var row = w4.addRow([r.no, r.grp, r.nama, r.gl, r.cc, r.wpb, r.rkap, real, r.rkap ? real / r.rkap : null].concat(r.real || []).concat([sisa, (r.rkap || 0) * kr, real * kr, sisa * kr])); if (sisa < 0) [22, 25].forEach(function (c) { row.getCell(c).font = { color: { argb: 'FFC81E1E' }, bold: true }; }); });
        for (var c = 6; c <= 22; c++) if (c !== 9) w4.getColumn(c).numFmt = '#,##0.00'; w4.getColumn(9).numFmt = '0%'; for (var c2 = 23; c2 <= 25; c2++) w4.getColumn(c2).numFmt = '#,##0';
      }
      var buf = await wb.xlsx.writeBuffer();
      var t = new Date(), name = 'Monitoring RK Warehouse ' + R.year + ' - ' + t.getDate() + ' ' + BLN[t.getMonth()] + ' ' + t.getFullYear() + '.xlsx';
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = name;
      document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }

    // ================= event =================
    function rerender() { render(R.page); }
    var bound = false;
    function bind() {
      if (bound) return; bound = true;
      document.addEventListener('click', async function (e) {
        if (!document.querySelector('.rk-tabs')) return;
        var b = e.target.closest('[data-rk]'); if (!b || !view().contains(b)) return;
        var a = b.getAttribute('data-rk');
        if (a === 'goto') {
          var id = b.getAttribute('data-line'), href = b.getAttribute('href') || b.getAttribute('data-href') || '';
          var here = (location.hash || '').replace(/^#/, '');
          if (href.charAt(0) === '#' && href.slice(1) !== here && href.indexOf('#rk-') !== 0) { e.preventDefault(); location.hash = href; setTimeout(function () { scrollTo(id); }, 400); return; }
          e.preventDefault(); scrollTo(id); return;
        }
        if (a === 'rkidr') {
          var ix = b.getAttribute('data-i'), det = view().querySelector('tr[data-idr="' + ix + '"]'), op = R.rkOpen || (R.rkOpen = {});
          if (det) { op[ix] = det.classList.toggle('hidden') ? 0 : 1; b.classList.toggle('open', !!op[ix]); }
          return;
        }
        if (a === 'year') { setYear(+b.getAttribute('data-y')); rerender(); return; }
        if (a === 'reload') { b.disabled = true; try { await load(true); rerender(); toast('Data dimuat ulang'); } catch (err) { toast(err.message, true); } b.disabled = false; return; }
        if (a === 'xlsx') { b.disabled = true; try { await exportXlsx(); } catch (err) { toast('Gagal export: ' + err.message, true); } b.disabled = false; return; }
        if (!canEdit()) return;
        if (a === 'per') openPer(b.getAttribute('data-line'), b.getAttribute('data-per'));
        else if (a === 'per-new') openPer(b.getAttribute('data-line'), null);
        else if (a === 'line') openLine(b.getAttribute('data-line'));
        else if (a === 'line-new') openLine(null, b.getAttribute('data-grp'));
        else if (a === 'gl') openGl(b.getAttribute('data-gl'), b.getAttribute('data-cc'));
        else if (a === 'asumsi') openAsumsi();
        else if (a === 'liter') openLiter();
        else if (a === 'rkrow') openRkRow(+b.getAttribute('data-i'));
      });
    }
    function scrollTo(id) {
      var el = document.getElementById('rk-' + id);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 1600); }
    }

    return { render: render, load: load };
  };
})(window);
