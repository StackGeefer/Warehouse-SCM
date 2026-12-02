/*
 * Checklist Kondisi Warehouse (Checklist Gudang) — sub menu "Physical Check & Checklist Inspection".
 * Format mengikuti form kertas "Ceklist Kondisi Warehouse": Pagar, Bangunan (Area Warehouse 01–07),
 * Tools & Alat Angkat, Lain-lain → Baik / Rusak + keterangan + foto (kamera / upload, dikompres di HP).
 * Tanpa approval: langsung Submit dengan tanda tangan Petugas (dipilih) & Pengawas (Ali Ahmad).
 * Data: data/gudang/YYYY-MM.js (daftar, terenkripsi) + data/gudang/m/<id>.js (tanda tangan & foto, terenkripsi).
 */
(function (root) {
  'use strict';
  var DIR = 'data/gudang/';
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  var PETUGAS = ['Rizky', 'Sukirno', 'Alfandy', 'Ilfandy', 'Syaiful', 'Aldi', 'Indro', 'Wawan'];
  var PENGAWAS = 'Ali Ahmad';
  var AREAS = []; for (var a = 1; a <= 7; a++) AREAS.push({ t: 'Area Warehouse 0' + a, items: ['Pintu', 'Dinding', 'Atap'] });
  var SECS = [
    { s: 'PAGAR', g: [{ t: '', items: ['Pagar Pintu Masuk Utama', 'Pagar Dari Sisi Utara', 'Pagar Dari Sisi Barat', 'Pagar Dari Sisi Timur', 'Pagar Dari Sisi Selatan'] }] },
    { s: 'BANGUNAN', g: AREAS },
    { s: 'TOOLS & ALAT ANGKAT', g: [{ t: '', items: ['Forklift 01', 'Forklift 02', 'Forklift 03', 'Trolley', 'Hand Jack Pallet', 'Overhead Crane'] }] },
    { s: 'LAIN - LAIN', g: [{ t: '', items: ['Kelistrikan', 'Lampu Penerangan'] }] }
  ];
  var KEYS = []; // [key, label lengkap]
  SECS.forEach(function (s, si) { s.g.forEach(function (g, gi) { g.items.forEach(function (it, ii) { KEYS.push([si + '.' + gi + '.' + ii, (g.t ? g.t + ' — ' : '') + it]); }); }); });

  root.GudangModule = function (ctx) {
    var S = ctx.S, esc = ctx.esc, toast = ctx.toast, loading = ctx.loading;
    var G = S.gudang = { months: {}, month: null, form: null };
    function view() { return document.getElementById('view'); }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function monthOf(d) { return String(d || '').slice(0, 7); }
    function prevMonth(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (!mm) { y--; mm = 12; } return y + '-' + pad(mm); }
    function hariOf(d) { var x = new Date(d + 'T00:00:00'); return isNaN(x) ? '' : HARI[x.getDay()]; }
    function dmy(s) { if (!s) return '—'; var p = String(s).split('-'); return +p[2] + ' ' + BULAN[+p[1] - 1] + ' ' + p[0]; }
    function fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); return d.getDate() + ' ' + BULAN[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    function me() { return S.user ? S.user.name : ''; }
    function pass() { return ctx.pass(); }
    function canInput() { return ctx.canInput(); }
    function clone(o) { return JSON.parse(JSON.stringify(o)); }
    function mpath(m) { return DIR + m + '.js'; }
    function medPath(id) { return DIR + 'm/' + id + '.js'; }
    function draftKey() { return 'gdg-draft:' + (S.user ? S.user.id : 'anon'); }

    // ---------- data ----------
    async function loadMonth(m, force) {
      if (G.months[m] && !force) return G.months[m];
      var d = await pass().readJSON(mpath(m));
      G.months[m] = (d && d.list) || [];
      return G.months[m];
    }
    function visibleMonths() { var m = G.month || monthOf(today()); return G.month ? [m] : [m, prevMonth(m)]; }
    function allLoaded() {
      var out = [];
      visibleMonths().forEach(function (m) { (G.months[m] || []).forEach(function (r) { out.push(r); }); });
      return out.sort(function (a, b) { return (b.date + b.createdAt).localeCompare(a.date + a.createdAt); });
    }
    function find(id) { var r = null; Object.keys(G.months).forEach(function (m) { (G.months[m] || []).forEach(function (x) { if (x.id === id) r = x; }); }); return r; }
    function summary(r) {
      var b = 0, k = 0, blank = 0, foto = 0;
      KEYS.forEach(function (x) { var v = (r.items[x[0]] || {}).k; if (v === 'B') b++; else if (v === 'R') k++; else blank++; if ((r.items[x[0]] || {}).f) foto++; });
      return { b: b, r: k, blank: blank, foto: foto, n: KEYS.length };
    }

    // ================= daftar =================
    async function render() {
      var arg = ctx.routeArg();
      if (arg === 'baru') return renderForm();
      var v = view();
      v.innerHTML = ctx.tabs('pcg') + '<div class="card card-pad muted">Memuat Checklist Gudang…</div>';
      try { await Promise.all(visibleMonths().map(function (m) { return loadMonth(m, true); })); }
      catch (e) { v.innerHTML = ctx.tabs('pcg') + '<div class="card card-pad"><b>Gagal memuat</b><div class="small muted">' + esc(e.message) + '</div></div>'; return; }
      if (ctx.route() !== 'pcg' || ctx.routeArg()) return;
      var list = allLoaded(), td = today(), todayDone = list.filter(function (r) { return r.date === td; });
      v.innerHTML = ctx.tabs('pcg') +
        '<div class="card card-pad gdg-today ' + (todayDone.length ? 'ok' : 'warn') + '"><b>Checklist Kondisi Warehouse hari ini (' + esc(hariOf(td)) + ', ' + esc(dmy(td)) + '):</b> ' +
        (todayDone.length ? todayDone.map(function (r) { return esc(r.no) + ' oleh ' + esc(r.petugas); }).join(', ') : 'belum diisi') + '</div>' +
        '<div class="card card-pad toolbar" style="margin:10px 0 14px"><label class="small muted">Bulan <input class="input sm" type="month" id="gdMonth" value="' + esc(G.month || '') + '" title="Kosong = bulan ini & bulan lalu"></label>' +
        '<button class="btn sm" data-gd="refresh">Muat ulang</button><span class="spacer"></span>' +
        (canInput() ? '<a class="btn primary" href="#/pcg/baru">+ Buat Checklist Gudang</a>' : '') + '</div>' +
        (list.length ? '<div class="cek-list">' + list.map(cardHtml).join('') + '</div>'
          : '<div class="card empty"><h3>Belum ada Checklist Gudang</h3><p>Klik <b>+ Buat Checklist Gudang</b> — isi kondisi Pagar, Bangunan, Tools &amp; Alat Angkat, lalu tanda tangan Petugas &amp; Pengawas.</p></div>');
    }
    function cardHtml(r) {
      var sm = summary(r);
      var bad = KEYS.filter(function (x) { return (r.items[x[0]] || {}).k === 'R'; }).map(function (x) { return x[1] + ((r.items[x[0]] || {}).ket ? ' (' + r.items[x[0]].ket + ')' : ''); });
      var acts = '<button class="btn sm" data-gd="pdf" data-id="' + esc(r.id) + '">Download PDF</button>' +
        (r.createdById === S.user.id || ctx.isOwner() ? '<button class="btn sm danger" data-gd="delete" data-id="' + esc(r.id) + '">Hapus</button>' : '');
      return '<div class="card cek-card gdg-card"><div class="cek-top"><div><span class="badge bau">Checklist Gudang</span> <b class="mono">' + esc(r.no) + '</b> <span class="badge ok">Tersubmit</span>' +
        '<div class="cek-veh"><b>' + esc(r.hari) + ', ' + esc(dmy(r.date)) + '</b></div>' +
        '<div class="small">Petugas <b>' + esc(r.petugas) + '</b> · Pengawas <b>' + esc(r.pengawas || PENGAWAS) + '</b></div></div>' +
        '<div class="cek-docs"><span class="cek-doc">Baik <b>' + sm.b + '</b></span><span class="cek-doc' + (sm.r ? ' risk-tinggi' : '') + '">Rusak <b>' + sm.r + '</b></span>' + (sm.foto ? '<span class="cek-doc">📷 ' + sm.foto + ' foto</span>' : '') + '</div></div>' +
        (bad.length ? '<div class="small gdg-bad"><b>Rusak:</b> ' + bad.map(esc).join('; ') + '</div>' : '') +
        '<div class="small muted cek-by">Disubmit <b>' + esc(r.createdBy) + '</b> · ' + esc(fmtTime(r.createdAt)) + '</div>' +
        '<div class="toolbar cek-acts">' + acts + '</div></div>';
    }

    // ================= form =================
    function blank() { return { date: today(), items: {}, foto: {}, cat: '', petugas: '', sp: null, ss: null }; }
    async function renderForm() {
      if (!canInput()) { location.hash = '#/pcg'; return; }
      if (!G.form) { var d = root.Store ? await root.Store.get(draftKey()).catch(function () { return null; }) : null; G.form = d || blank(); }
      drawForm();
    }
    function saveDraft() { if (G.form && root.Store) root.Store.set(draftKey(), G.form).catch(function () {}); }
    function drawForm() {
      var f = G.form, sm = summary(f);
      var rows = SECS.map(function (s, si) {
        return '<div class="cek-pji-sec"><div class="cek-pji-h">' + (si + 1) + '. ' + esc(s.s) + '</div>' + s.g.map(function (g, gi) {
          return (g.t ? '<div class="cek-pji-g"><b># ' + esc(g.t) + '</b></div>' : '') + g.items.map(function (it, ii) {
            var key = si + '.' + gi + '.' + ii, x = f.items[key] || {}, ph = f.foto[key];
            return '<div class="cek-pji-row gdg-row' + (x.k === 'R' ? ' bad' : !x.k ? ' blank' : '') + '" data-key="' + key + '"><span class="cek-pji-l">' + esc(it) + '</span>' +
              '<div class="cek-yn">' + [['B', 'Baik'], ['R', 'Rusak']].map(function (o) { return '<button type="button" class="cek-b' + (x.k === o[0] ? ' on v-' + (o[0] === 'B' ? 'Y' : 'T') : '') + '" data-gk="' + key + '" data-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' +
              '<input class="input sm cek-ket" data-gket="' + key + '" value="' + esc(x.ket || '') + '" placeholder="Keterangan' + (x.k === 'R' ? ' (mis. kawat duri terlepas)' : '') + '">' +
              '<div class="gdg-foto">' + (ph ? '<img src="' + ph + '" alt="Foto" data-gview="' + key + '"><button type="button" class="icon-btn pc-f-del" data-gdel="' + key + '" title="Hapus foto">✕</button>'
                : '<label class="btn sm pc-f-btn" title="Ambil foto / pilih dari galeri (opsional)">📷<input type="file" accept="image/*" data-gfoto="' + key + '" hidden></label>') + '</div></div>';
          }).join('');
        }).join('') + '</div>';
      }).join('');
      view().innerHTML = ctx.tabs('pcg') +
        '<div class="card card-pad"><div class="toolbar"><a class="btn sm" href="#/pcg">← Daftar</a><div style="flex:1;min-width:0"><h3 style="margin:0">Ceklist Kondisi Warehouse</h3><div class="small muted">Tanpa approval — langsung Submit dengan tanda tangan Petugas &amp; Pengawas. Draft tersimpan otomatis di perangkat ini.</div></div>' +
        '<button class="btn sm" data-gd="reset">Kosongkan</button></div>' +
        '<div class="cek-grid" style="margin-top:10px"><label class="fleet-fld"><span>Tanggal</span><input class="input" type="date" data-gf="date" value="' + esc(f.date) + '"></label>' +
        '<label class="fleet-fld"><span>Hari</span><input class="input" disabled value="' + esc(hariOf(f.date)) + '"></label></div></div>' +
        '<div class="card card-pad cek-sec"><h4 class="section-title">Kondisi <span class="small muted">(' + sm.b + ' Baik · ' + sm.r + ' Rusak · ' + sm.blank + ' belum dari ' + sm.n + ')</span></h4>' +
        '<div class="toolbar" style="margin-bottom:8px"><button class="btn sm" data-gd="all-baik">Tandai semua <b>Baik</b></button><span class="small muted">lalu ubah yang <b>Rusak</b>, isi keterangan &amp; foto bila perlu (📷 = kamera / galeri).</span></div>' + rows +
        '<label class="fleet-fld wide" style="margin-top:8px"><span>Catatan</span><textarea class="input" rows="2" data-gf="cat">' + esc(f.cat || '') + '</textarea></label></div>' +
        '<div class="card card-pad cek-sec"><h4 class="section-title">Tanda Tangan</h4><div class="gdg-signs">' +
        '<div><label class="fleet-fld"><span>Petugas *</span><select class="select" data-gf="petugas">' + (f.petugas ? '' : '<option value="" selected>— pilih —</option>') + PETUGAS.map(function (n) { return '<option' + (n === f.petugas ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
        '<div class="cek-sign-wrap"><canvas id="gdSignP" width="600" height="200"></canvas></div><button class="btn sm" data-gd="clear-p">Hapus tanda tangan</button></div>' +
        '<div><label class="fleet-fld"><span>Pengawas</span><input class="input" disabled value="' + PENGAWAS + '"></label>' +
        '<div class="cek-sign-wrap"><canvas id="gdSignS" width="600" height="200"></canvas></div><button class="btn sm" data-gd="clear-s">Hapus tanda tangan</button></div></div></div>' +
        '<div class="card card-pad cek-submit"><div class="small muted">Semua butir wajib diisi Baik / Rusak; tanda tangan Petugas &amp; Pengawas wajib.</div><div class="toolbar"><button class="btn" data-gd="preview">Preview PDF</button><button class="btn primary" data-gd="submit">Submit</button></div></div>';
      pad2('gdSignP', 'sp'); pad2('gdSignS', 'ss');
    }
    function pad2(id, field) {
      var cv = document.getElementById(id); if (!cv) return;
      var g = cv.getContext('2d'), drawing = false, last = null, dirty = false;
      g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a6b';
      if (G.form[field]) { var im = new Image(); im.onload = function () { g.drawImage(im, 0, 0, cv.width, cv.height); }; im.src = G.form[field]; }
      function pos(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; }
      cv.addEventListener('pointerdown', function (e) { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
      cv.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pos(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; dirty = true; e.preventDefault(); });
      function end() { if (!drawing) return; drawing = false; if (dirty) { G.form[field] = cv.toDataURL('image/png'); saveDraft(); } }
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('pointerleave', end);
    }
    function redraw() { var y = window.scrollY; drawForm(); window.scrollTo(0, y); }
    function compress(file) {
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
          URL.revokeObjectURL(url);
          var tries = [[900, 0.6], [760, 0.5], [640, 0.42]], out = null;
          for (var i = 0; i < tries.length; i++) {
            var k = Math.min(1, tries[i][0] / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
            cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
            var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
            out = cv.toDataURL('image/jpeg', tries[i][1]);
            if (out.length <= 160000) break;
          }
          res(out);
        };
        im.onerror = function () { URL.revokeObjectURL(url); rej(new Error('File bukan gambar')); };
        im.src = url;
      });
    }
    async function submit() {
      var f = G.form, sm = summary(f), miss = [];
      if (sm.blank) miss.push(sm.blank + ' butir belum diisi Baik / Rusak');
      if (!f.petugas) miss.push('pilih Petugas');
      if (!f.sp) miss.push('tanda tangan Petugas');
      if (!f.ss) miss.push('tanda tangan Pengawas (' + PENGAWAS + ')');
      if (miss.length) { toast('Lengkapi dulu: ' + miss.join(', '), true); return; }
      var m = monthOf(f.date), at = new Date().toISOString(), id = 'GD' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), no = '';
      var items = {};
      Object.keys(f.items).forEach(function (k) { items[k] = { k: f.items[k].k, ket: f.items[k].ket || '' }; if (f.foto[k]) items[k].f = 1; });
      loading('Menyimpan Checklist Gudang…');
      try {
        var out = await pass().atomicMulti([
          { path: mpath(m), varName: 'MW_GDG', note: 'Checklist Kondisi Warehouse ' + m, mutate: function (cur) {
            cur = cur || { list: [] };
            var seq = cur.list.reduce(function (a, x) { var n = +String(x.no || '').split('-').pop(); return n > a ? n : a; }, 0) + 1;
            no = 'CKG-' + m.slice(2, 4) + m.slice(5, 7) + '-' + String(seq).padStart(3, '0');
            cur.list.push({ id: id, no: no, date: f.date, hari: hariOf(f.date), items: items, cat: f.cat || '', petugas: f.petugas, pengawas: PENGAWAS, status: 'Tersubmit', createdBy: me(), createdById: S.user.id, createdAt: at });
            return cur;
          } },
          { path: medPath(id), varName: 'MW_GDGM', note: 'Tanda tangan & foto Checklist Gudang', mutate: function () { return { sp: f.sp, ss: f.ss, foto: f.foto }; } }
        ], 'Checklist Gudang: submit ' + f.date + ' (' + f.petugas + ' / ' + me() + ')');
        G.months[m] = out[mpath(m)].list;
        G.form = null; if (root.Store) root.Store.del(draftKey()).catch(function () {});
        toast('Checklist Gudang ' + no + ' tersubmit');
        location.hash = '#/pcg';
      } catch (e) { toast('Gagal menyimpan: ' + e.message, true); }
      finally { loading(false); }
    }
    async function remove(id) {
      var r = find(id); if (!r) return;
      if (!confirm('Hapus Checklist Gudang ' + r.no + ' (' + dmy(r.date) + ')?')) return;
      loading('Menghapus…');
      try {
        var out = await pass().atomicMulti([
          { path: mpath(monthOf(r.date)), varName: 'MW_GDG', note: 'Checklist Kondisi Warehouse ' + monthOf(r.date), mutate: function (cur) { cur = cur || { list: [] }; cur.list = cur.list.filter(function (x) { return x.id !== id; }); return cur; } },
          { path: medPath(id), del: true }
        ], 'Checklist Gudang: hapus ' + r.no + ' (' + me() + ')');
        G.months[monthOf(r.date)] = out[mpath(monthOf(r.date))].list;
        if (ctx.audit) ctx.audit('Checklist Gudang', r.no + ' · ' + r.date, r);
        toast(r.no + ' dihapus'); render();
      } catch (e) { toast('Gagal menghapus: ' + e.message, true); }
      finally { loading(false); }
    }

    // ================= PDF =================
    async function imgData(path) {
      var b = await (await fetch(path)).blob();
      return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsDataURL(b); });
    }
    async function buildPdf(r, med) {
      var JsPDF = await pass().loadJsPDF(), lg = await imgData('assets/pass/logo-pep.png').catch(function () { return null; });
      var doc = new JsPDF({ unit: 'pt', format: 'a4' }), W = 595.28, H = 841.89, L = 46, R = W - 46, CW = R - L, BOT = H - 40, y = 0;
      var GREY = [205, 208, 214], LIGHT = [234, 236, 240];
      function font(sz, st) { doc.setFont('helvetica', st || 'normal'); doc.setFontSize(sz); }
      function header() {
        if (lg) { try { var lp = doc.getImageProperties(lg), lw = 120, lh = lw * lp.height / lp.width; if (lh > 34) { lh = 34; lw = lh * lp.width / lp.height; } doc.addImage(lg, 'PNG', R - lw, 18, lw, lh); } catch (e) { /* abaikan */ } }
        y = 64;
      }
      function newPage() { doc.addPage(); header(); }
      function need(h) { if (y + h > BOT) newPage(); }
      var cw = [30, 230, 42, 42, CW - 344];
      function row(cells, o) {
        o = o || {}; var hgt = o.h || 12, x = L;
        var lines = cells.map(function (c, i) { font(o.sz || 8, c.b ? 'bold' : 'normal'); return doc.splitTextToSize(String(c.t == null ? '' : c.t), cw[i] - 6); });
        lines.forEach(function (ls) { hgt = Math.max(hgt, ls.length * 9 + 3); });
        need(hgt);
        cells.forEach(function (c, i) {
          var w = c.span ? cw.slice(i, i + c.span).reduce(function (a, b) { return a + b; }, 0) : cw[i];
          if (c.fill) { doc.setFillColor.apply(doc, c.fill); doc.rect(x, y, w, hgt, 'F'); }
          doc.setDrawColor(90); doc.setLineWidth(0.5); doc.rect(x, y, w, hgt);
          font(o.sz || 8, c.b ? 'bold' : 'normal');
          if (c.color) doc.setTextColor.apply(doc, c.color);
          lines[i].forEach(function (ln, j) { doc.text(ln, c.al === 'center' ? x + w / 2 : x + 3, y + 8.6 + j * 9, { align: c.al === 'center' ? 'center' : 'left' }); });
          doc.setTextColor(0);
          x += w;
        });
        y += hgt;
      }
      header();
      font(13, 'bold'); doc.text('CEKLIST KONDISI WAREHOUSE', W / 2, y, { align: 'center' }); y += 14;
      font(9, 'normal'); doc.setTextColor(90); doc.text('Gudang Field Rantau — PT Pertamina EP · Warehouse & Distribution', W / 2, y, { align: 'center' }); doc.setTextColor(0); y += 18;
      font(10, 'normal'); doc.text('Hari', L, y); doc.text(': ' + (r.hari || hariOf(r.date)), L + 50, y); y += 13;
      doc.text('Tanggal', L, y); doc.text(': ' + dmy(r.date), L + 50, y); font(8, 'normal'); doc.setTextColor(90); doc.text('No. ' + (r.no || 'DRAFT'), R, y, { align: 'right' }); doc.setTextColor(0); y += 10;
      // kepala tabel 2 baris (Kondisi: Baik / Rusak)
      need(30);
      var x0 = L;
      doc.setFillColor.apply(doc, GREY); doc.rect(L, y, CW, 26, 'F'); doc.setDrawColor(90);
      [[cw[0], 'No.'], [cw[1], 'Deskripsi']].forEach(function (c) { doc.rect(x0, y, c[0], 26); font(9, 'bold'); doc.text(c[1], x0 + c[0] / 2, y + 16, { align: 'center' }); x0 += c[0]; });
      doc.rect(x0, y, cw[2] + cw[3], 13); doc.text('Kondisi', x0 + (cw[2] + cw[3]) / 2, y + 10, { align: 'center' });
      doc.rect(x0, y + 13, cw[2], 13); doc.text('Baik', x0 + cw[2] / 2, y + 23, { align: 'center' });
      doc.rect(x0 + cw[2], y + 13, cw[3], 13); doc.text('Rusak', x0 + cw[2] + cw[3] / 2, y + 23, { align: 'center' });
      x0 += cw[2] + cw[3]; doc.rect(x0, y, cw[4], 26); doc.text('Keterangan', x0 + cw[4] / 2, y + 16, { align: 'center' });
      y += 26;
      var fotoList = [];
      SECS.forEach(function (s, si) {
        row([{ t: String(si + 1), al: 'center', b: 1, fill: LIGHT }, { t: s.s, b: 1, fill: LIGHT }, { t: '', fill: LIGHT }, { t: '', fill: LIGHT }, { t: '', fill: LIGHT }]);
        s.g.forEach(function (g, gi) {
          if (g.t) row([{ t: '' }, { t: '# ' + g.t, b: 1 }, { t: '' }, { t: '' }, { t: '' }]);
          g.items.forEach(function (it, ii) {
            var key = si + '.' + gi + '.' + ii, x = r.items[key] || {}, ph = med && med.foto && med.foto[key];
            if (ph) fotoList.push({ key: key, label: (g.t ? g.t + ' — ' : '') + it, x: x, img: ph });
            row([{ t: '' }, { t: (g.t ? '   - ' : '- ') + it }, { t: x.k === 'B' ? 'V' : '', al: 'center', b: 1 }, { t: x.k === 'R' ? 'V' : '', al: 'center', b: 1, color: [200, 30, 30] },
              { t: (x.ket || '') + (ph ? (x.ket ? ' · ' : '') + 'Foto ' + fotoList.length : '') }]);
          });
        });
      });
      if (r.cat) { y += 6; row([{ t: 'Catatan: ' + r.cat, span: 5 }].concat([]), { h: 18 }); }
      // tanda tangan
      y += 10; need(104);
      var bw = 200, bx1 = L + 10, bx2 = R - 10 - bw;
      font(10, 'normal'); doc.text('Petugas', bx1 + bw / 2, y, { align: 'center' }); doc.text('Pengawas', bx2 + bw / 2, y, { align: 'center' });
      var sy = y + 6;
      if (med && med.sp) { try { pass().placeSign(doc, med.sp, bx1 + bw / 2, sy + 62, bw - 40, 56); } catch (e) { /* abaikan */ } }
      if (med && med.ss) { try { pass().placeSign(doc, med.ss, bx2 + bw / 2, sy + 62, bw - 40, 56); } catch (e) { /* abaikan */ } }
      font(10, 'normal'); doc.text('( ' + (r.petugas || '....................') + ' )', bx1 + bw / 2, sy + 78, { align: 'center' }); doc.text('( ' + (r.pengawas || PENGAWAS) + ' )', bx2 + bw / 2, sy + 78, { align: 'center' });
      y = sy + 90;
      if (!r.id || r.id === 'draft') { doc.setTextColor(215, 60, 60); font(36, 'bold'); doc.text('DRAFT - BELUM SUBMIT', W / 2, H / 2, { align: 'center', angle: 30 }); doc.setTextColor(0); }
      // lampiran foto: 2 kolom x 3 baris per halaman
      if (fotoList.length) {
        newPage(); font(12, 'bold'); doc.text('LAMPIRAN FOTO — ' + (r.no || 'DRAFT') + ' · ' + dmy(r.date), L, y); y += 14;
        var pw = (CW - 16) / 2, phH = 200, col = 0;
        fotoList.forEach(function (p, i) {
          if (col === 0 && y + phH + 30 > BOT) { newPage(); }
          var px = L + col * (pw + 16);
          try {
            var ip = doc.getImageProperties(p.img), k = Math.min(pw / ip.width, phH / ip.height), iw = ip.width * k, ih = ip.height * k;
            doc.addImage(p.img, 'JPEG', px + (pw - iw) / 2, y + (phH - ih) / 2, iw, ih);
          } catch (e) { /* abaikan */ }
          doc.setDrawColor(180); doc.rect(px, y, pw, phH);
          font(8.5, 'bold'); doc.text(doc.splitTextToSize('Foto ' + (i + 1) + '. ' + p.label + ' — ' + (p.x.k === 'R' ? 'RUSAK' : p.x.k === 'B' ? 'Baik' : '-'), pw), px, y + phH + 11);
          if (p.x.ket) { font(8, 'normal'); doc.text(doc.splitTextToSize(p.x.ket, pw), px, y + phH + 21); }
          col++;
          if (col === 2) { col = 0; y += phH + 36; }
        });
      }
      var total = doc.getNumberOfPages();
      for (var pg = 1; pg <= total; pg++) { doc.setPage(pg); font(7, 'italic'); doc.setTextColor(120); doc.text('Halaman ' + pg + ' dari ' + total + ' · Material Warehouse & Heavy Transport — Field Rantau', L, H - 18); doc.setTextColor(0); }
      return doc;
    }
    async function downloadPdf(r) {
      loading('Membuat PDF…');
      try {
        var med = r.id && r.id !== 'draft' ? await pass().readJSON(medPath(r.id)).catch(function () { return null; }) : { sp: r.sp, ss: r.ss, foto: r.foto };
        var doc = await buildPdf(r, med);
        doc.save('Checklist_Gudang_' + String(r.no || 'DRAFT') + '_' + r.date + '.pdf');
      } catch (e) { console.error(e); toast('Gagal membuat PDF: ' + e.message, true); }
      finally { loading(false); }
    }

    // ================= event =================
    document.addEventListener('click', function (e) {
      if (ctx.route() !== 'pcg') return;
      var k = e.target.closest('[data-gk]');
      if (k && G.form) {
        var key = k.getAttribute('data-gk'); G.form.items[key] = Object.assign({}, G.form.items[key], { k: k.getAttribute('data-v') }); saveDraft(); redraw(); return;
      }
      var gv = e.target.closest('[data-gview]');
      if (gv && G.form) { var src = G.form.foto[gv.getAttribute('data-gview')]; if (src) { var ov = document.createElement('div'); ov.className = 'pc-f-ov'; ov.innerHTML = '<figure><img src="' + src + '" alt="Foto"></figure>'; ov.addEventListener('click', function () { ov.remove(); }); document.body.appendChild(ov); } return; }
      var gdel = e.target.closest('[data-gdel]');
      if (gdel && G.form) { delete G.form.foto[gdel.getAttribute('data-gdel')]; saveDraft(); redraw(); return; }
      var a = e.target.closest('[data-gd]');
      if (!a) return;
      e.preventDefault();
      var act = a.getAttribute('data-gd'), id = a.getAttribute('data-id');
      if (act === 'refresh') { G.months = {}; render(); }
      else if (act === 'all-baik') { KEYS.forEach(function (x) { if (!(G.form.items[x[0]] || {}).k) G.form.items[x[0]] = Object.assign({}, G.form.items[x[0]], { k: 'B' }); }); saveDraft(); redraw(); }
      else if (act === 'clear-p') { G.form.sp = null; saveDraft(); redraw(); }
      else if (act === 'clear-s') { G.form.ss = null; saveDraft(); redraw(); }
      else if (act === 'reset') { if (confirm('Kosongkan isian checklist ini?')) { G.form = blank(); saveDraft(); drawForm(); } }
      else if (act === 'submit') submit();
      else if (act === 'preview') { var f = G.form; downloadPdf({ id: 'draft', no: 'DRAFT', date: f.date, hari: hariOf(f.date), items: f.items, cat: f.cat, petugas: f.petugas, pengawas: PENGAWAS, sp: f.sp, ss: f.ss, foto: f.foto }); }
      else if (act === 'pdf') { var r = find(id); if (r) downloadPdf(r); }
      else if (act === 'delete') remove(id);
    });
    document.addEventListener('input', function (e) {
      if (ctx.route() !== 'pcg' || !G.form) return;
      var t = e.target;
      if (t.hasAttribute('data-gket')) { var key = t.getAttribute('data-gket'); G.form.items[key] = Object.assign({}, G.form.items[key], { ket: t.value }); saveDraft(); }
      else if (t.getAttribute('data-gf') === 'cat') { G.form.cat = t.value; saveDraft(); }
    });
    document.addEventListener('change', function (e) {
      if (ctx.route() !== 'pcg') return;
      var t = e.target;
      if (t.id === 'gdMonth') { G.month = t.value || null; render(); return; }
      if (!G.form) return;
      if (t.hasAttribute('data-gfoto')) {
        var key = t.getAttribute('data-gfoto'), file = t.files && t.files[0]; t.value = '';
        if (!file) return;
        loading('Mengompres foto…');
        compress(file).then(function (img) { G.form.foto[key] = img; saveDraft(); redraw(); toast('Foto ditambahkan (' + Math.round(img.length * 0.75 / 1024) + ' KB)'); }, function (er) { toast(er.message, true); }).then(function () { loading(false); });
        return;
      }
      var gf = t.getAttribute('data-gf');
      if (gf === 'date') { G.form.date = t.value || today(); saveDraft(); redraw(); }
      else if (gf === 'petugas') { G.form.petugas = t.value; saveDraft(); }
    });
    return { render: render, reset: function () { G.months = {}; G.form = null; G.month = null; } };
  };
})(typeof window !== 'undefined' ? window : this);
