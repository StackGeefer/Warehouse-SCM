/*
 * Physical Check (pemeriksaan fisik material persediaan)
 * - Owner / Co-Owner: Create Physical Check → judul + paste banyak KIMAP sekaligus (+ opsional File Base MP-01 / database stok)
 *   → KIMAP otomatis terdeteksi, info material diambil dari File Base (Qty, Harga, Aging, Valuation Type, Kondisi, Bin) atau data SAP.
 * - Owner, Co-Owner, Warehouse, Receiving: isi 4 kolom — Qty Aktual, Kondisi (A–E), Storage Bin baru (opsional), Keterangan.
 *   Tersimpan otomatis & LIVE: semua perangkat (walau akun yang sama) melihat isian terbaru dalam hitungan detik.
 * - Qty SAP / Qty Doc & selisih terlihat semua yang mengisi / melihat (Owner, Co-Owner, Warehouse, Receiving, Viewer).
 * - Viewer: hanya melihat riwayat & hasil. Owner / Co-Owner: hapus, tandai selesai, export Excel.
 * Penyimpanan (terenkripsi): data/pc.js = daftar check + "terakhir dicek" per material; data/pc/<id>.js = isi satu check.
 */
(function (root) {
  'use strict';
  var BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var IDX = 'data/pc.js';
  var KOND = {
    A: 'Baru dan baik',
    B: 'Baru, diperbaiki',
    C: 'Rusak, diperbaiki',
    D: 'Salvaged',
    E: 'Rencana FUPP'
  };
  var KONDL = { A: 'Quantity Kondisi Aset Baru dan baik', B: 'Quantity Kondisi Aset Baru, diperbaiki', C: 'Quantity Kondisi Aset Rusak, diperbaiki', D: 'Quantity Kondisi Aset Salvaged', E: 'Quantity Kondisi Aset Rencana FUPP' };
  var FIELDS = ['q', 'k', 'nb', 'ket'];
  var KSHORT = { A: 'Baik', B: 'Baru-fix', C: 'Rusak-fix', D: 'Salvage', E: 'FUPP' };
  var POLL_MS = 5000, POLL_STATIC_MS = 12000;
  var QR_ICO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true" style="vertical-align:-3px"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="7" width="4" height="4" rx=".5"/><rect x="13" y="13" width="4" height="4" rx=".5"/><path d="M13 7h4v2M7 15v2h2"/></svg>';

  root.PcModule = function (ctx) {
    var S = ctx.S, esc = ctx.esc, toast = ctx.toast, loading = ctx.loading;
    var P = S.pc = { fotos: {}, fload: {}, fbusy: {}, idx: null, cur: null, qid: null, filt: 'Semua', q: '', queue: {}, saving: false, timer: null, err: null, savedAt: null, det: null, base: null, etag: null, etagIdx: null, txt: null, poll: null, tick: 0 };

    // ---------- util ----------
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function fmtDate(s) { if (!s) return '—'; var p = String(s).slice(0, 10).split('-'); return +p[2] + ' ' + BLN[+p[1] - 1] + ' ' + p[0]; }
    function fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); return d.getDate() + ' ' + BLN[d.getMonth()] + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    function nf(n) { return n == null || n === '' ? '—' : new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(n); }
    function rp(n) { return n == null || n === '' ? '—' : 'Rp ' + new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(n); }
    function me() { return S.user ? S.user.name : ''; }
    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function canManage() { return ctx.isOwner(); }                 // Owner / Co-Owner: create, hapus, selesai
    function canInput() { return ctx.canInput(); }                 // Owner, Co-Owner, Warehouse, Receiving
    function seesSap() { return ctx.isOwner() || ctx.readOnly() || canInput(); } // versi lengkap juga untuk penghitung (Warehouse / Receiving)
    function isOpen(c) { return c && c.status !== 'Selesai'; }
    function editable() { return P.cur && isOpen(P.cur.meta) && canInput(); }
    function pass() { return ctx.pass(); }
    function itemsPath(id) { return 'data/pc/' + id + '.js'; }
    function view() { return document.getElementById('view'); }
    function emptyIdx() { return { seq: 1, list: [], last: {} }; }
    function cssq(s) { return String(s).replace(/["\\]/g, '\\$&'); }
    function findItem(m) { return P.cur ? P.cur.items.filter(function (x) { return x.m === m; })[0] : null; }
    // x.o = KIMAP yang dulu dipakai baris ini (sebelum dikoreksi / digabung)
    function pernah(x, code) { return x.m === code || (x.o || []).indexOf(code) >= 0; }
    // satu KIMAP bisa >1 baris (mis. baris MRO & Project di Database Persediaan): baris ke-2 dst. ber-key "KIMAP~2"; x.c = KIMAP asli
    function codeOf(x) { return x.c || x.m; }
    function rowsOf(code) { return P.cur ? P.cur.items.filter(function (x) { return codeOf(x) === code; }) : []; }

    // ---------- data ----------
    async function loadIndex(force) {
      if (!P.idx || force) P.idx = (await pass().readJSON(IDX)) || emptyIdx();
      if (!P.idx.last) P.idx.last = {};
      return P.idx;
    }
    // Physical Check terakhir untuk Cari Material: [tanggal, qty, idCheck, judul, oleh, kondisi]
    function lastOf(m) {
      var L = P.idx && P.idx.last ? P.idx.last[m] || null : null;
      return L && L[1] === 0 && L[5] ? L.slice(0, 5).concat(['']) : L; // qty 0 -> tanpa kondisi
    }

    // ---------- File Base (MP-01 / database stok) ----------
    // KIMAP = teks utuh, tidak pernah dipotong / dijadikan angka. KIMAP lama: huruf + 9 angka.
    // New KIMAP: 12 karakter, yaitu 12 angka atau huruf + 11 angka (seri Z).
    var CODE_RE = /^([A-Z]\d{9}|[A-Z]\d{11}|\d{9,12})$/, OLD_RE = /^[A-Z]\d{9}$/, NEW_RE = /^(\d{12}|[A-Z]\d{11})$/;
    function normCode(v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/\.0$/, ''); }
    function numv(v) { if (v == null || v === '') return null; var n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) ? n : null; }
    // data SAP satu KIMAP: cocokkan KIMAP lengkap; bila tidak ada stoknya, coba KIMAP lama
    function matOf(m, lama) {
      var g = S.idx && S.idx.mats, a = g && g.get(m), b = g && lama && g.get(lama);
      return a && (a.rows.length || !b) ? a : b || null;
    }
    // ---------- Qty SAP: ikut data SAP terbaru selama Berjalan, dikunci saat Tandai Selesai ----------
    // meta.sapMode hanya ada setelah Buka lagi: 'lama' = tetap qty yang terkunci, 'baru' = ikut data terbaru lagi.
    // Selama ikut data terbaru, qty yang tersimpan (sw / sap) tidak disentuh; baru diganti saat dikunci.
    function sapLive() { return !!(P.cur && isOpen(P.cur.meta) && P.cur.meta.sapMode !== 'lama' && S.idx && S.idx.homeDate); }
    function qtyBaru(x) {
      var o = matOf(codeOf(x), kiOf(x).mo);
      return o ? o.homeStock || 0 : (P.cur.qdoc || x.sap != null ? 0 : null);
    }
    function swOf(x) { return P.cur.qdoc && x.sw !== undefined && sapLive() ? qtyBaru(x) : x.sw; }
    function sapOf(x) { return !P.cur.qdoc && sapLive() ? qtyBaru(x) : x.sap; } // check berbasis Excel: x.sap = Qty Doc, tidak pernah berubah
    // acuan selisih = Qty SAP (MB52). Qty Doc hanya pembanding; dipakai hanya bila Qty SAP per baris tidak ada (KIMAP dengan beberapa baris Doc)
    function refOf(x) { return P.cur.qdoc && !x.rk && swOf(x) != null ? swOf(x) : sapOf(x); }
    // ---------- BA Kehilangan: qty yang sudah dibuatkan berita acara hilang, tampil di kanan Qty SAP ----------
    // Disimpan di file check (ba = { no, list: { KIMAP: qty } }). Qty SAP, Qty Doc, dan Qty PC tidak disentuh.
    function baRows(list, items) {
      var cf = S.idx && S.idx.codesOf, by = {}, map = {}, no = [];
      items.forEach(function (x) { [x.m, codeOf(x), x.mo, x.mn].concat(x.o || []).forEach(function (c) { if (c && !by[c]) by[c] = x; }); });
      Object.keys(list || {}).forEach(function (k) {
        var x = [k].concat(cf ? cf(k) : []).map(function (c) { return by[c]; }).filter(Boolean)[0];
        if (x) map[x.m] = (map[x.m] || 0) + list[k]; else no.push(k);
      });
      return { map: map, no: no };
    }
    function hlOf(x) {
      var c = P.cur; if (!c || !c.ba) return 0;
      if (P.baFor !== c.ba || P.baItems !== c.items || P.baIdx !== S.idx) { P.baMap = baRows(c.ba.list, c.items).map; P.baFor = c.ba; P.baItems = c.items; P.baIdx = S.idx; }
      return P.baMap[x.m] || 0;
    }
    // selisih yang tersisa setelah qty hilang di BA diperhitungkan (hanya untuk yang kurang)
    function sisaOf(x, q) { var d = q - refOf(x); return d < 0 ? Math.min(0, Math.round((d + hlOf(x)) * 1000) / 1000) : d; }
    function sapTgl() { return sapLive() ? S.idx.homeDate : P.cur.sapDate; }
    function sapInfo() {
      var m = P.cur.meta, t = '<b>' + fmtDate(sapTgl()) + '</b>';
      return (!isOpen(m) ? 'Qty SAP dikunci di data ' + t + '.' : m.sapMode === 'lama' ? 'Qty SAP tetap memakai data lama ' + t + ', tidak ikut data baru.'
        : sapLive() ? 'Qty SAP mengikuti data SAP terbaru: ' + t + '. Dikunci saat Tandai Selesai.' : 'Qty SAP memakai data ' + t + '.') +
        (P.cur.qdoc ? ' Selisih = Qty PC − Qty SAP. Qty Doc tetap tampil sebagai pembanding.' : '') +
        (isOpen(m) && m.sapMode && canManage() ? ' <button class="btn sm" data-pc="sap-ganti">' + (m.sapMode === 'lama' ? 'Sesuaikan SAP Baru' : 'Pakai SAP Lama (' + fmtDate(P.cur.sapDate) + ')') + '</button>' : '');
    }
    // data SAP baru yang di-upload saat halaman ini terbuka ikut terbaca (dicek saat dibuka lalu tiap ±1 menit)
    async function cekSap() {
      if (!sapLive()) return;
      P.sapAt = Date.now();
      var id = P.cur.id;
      if (!(await ctx.refreshSap()) || !P.cur || P.cur.id !== id || !sapLive()) return;
      P.kic = null; P.cur.items.forEach(refreshRow); refreshProgress();
      var el = document.getElementById('pcSap'); if (el) el.innerHTML = sapInfo();
      toast('Qty SAP diperbarui ke data ' + fmtDate(S.idx.homeDate));
    }
    // KIMAP terpotong: 10 karakter, bukan KIMAP yang dikenal di stok / padanan SAP, padahal di SAP ada KIMAP 12 karakter
    // berawalan sama. Hasil: semua KIMAP lengkap yang mungkin ([] = tidak terpotong).
    function fullOf(code) {
      if (!S.idx || !OLD_RE.test(code)) return [];
      if (P.preOf !== S.idx) {
        P.preOf = S.idx; P.pre = {};
        S.idx.list.forEach(function (o) { if (/^[A-Z]\d{11}$/.test(o.m)) { var k = o.m.slice(0, 10); (P.pre[k] = P.pre[k] || []).push(o.m); } });
      }
      var o = S.idx.mats.get(code);
      return o && (o.m !== code || o.rows.length) ? [] : (P.pre[code] || []);
    }
    function shortText(codes) {
      return codes.slice(0, 6).map(function (m) { var f = fullOf(m); return m + ' → ' + f.slice(0, 3).join(' / ') + (f.length > 3 ? ' / …' : ''); }).join(', ') + (codes.length > 6 ? ', …' : '');
    }
    // baris File Base yang terpotong: KIMAP lengkapnya pasti bila hanya satu kandidat yang deskripsinya sama persis dengan SAP
    function sureOf(x) {
      var norm = function (d) { return String(d || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }, d = norm(x.d);
      var c = fullOf(x.m).filter(function (m) { var o = S.idx.mats.get(m); return d && [o.d].concat(o.oldDesc || []).some(function (t) { return norm(t) === d; }); });
      return c.length === 1 ? c[0] : null;
    }
    function homeLow() { return String(ctx.homeName() || '').toLowerCase(); }
    function parseBase(buf, name) {
      var wb = root.XLSX.read(buf, { type: 'array' }), best = null, hn = homeLow();
      // sheet dipilih: paling banyak baris lokasi Field home (mis. "Field Rantau"), bila tidak ada kolom lokasi: paling banyak material
      function score(r) { var h = 0; Object.keys(r.locs).forEach(function (l) { if (hn && l.toLowerCase().indexOf(hn) >= 0) h += r.locs[l]; }); return [h, r.recs.length]; }
      wb.SheetNames.forEach(function (sn) {
        var rows = root.XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null, blankrows: false });
        var r = parseRows(rows);
        if (!r) return;
        r.sheet = sn; r.sc = score(r);
        if (!best || r.sc[0] > best.sc[0] || (r.sc[0] === best.sc[0] && r.sc[1] > best.sc[1])) best = r;
      });
      if (!best) throw new Error('Kolom "Kode Material" tidak ditemukan di file ini');
      best.name = name;
      var ls = Object.keys(best.locs);
      best.loc = ls.length ? (ls.filter(function (l) { return hn && l.toLowerCase().indexOf(hn) >= 0; })[0] || '') : '';
      best.zero = false;
      return rebuildBase(best);
    }
    // map KIMAP -> info, sesuai pilihan lokasi & qty 0
    // baris yang dipakai (per baris Doc, sesuai lokasi & qty) + map KIMAP -> info gabungan (untuk deteksi paste)
    function rebuildBase(B) {
      var map = {}, rows = [];
      B.recs.forEach(function (x) {
        if (B.loc && x.loc !== B.loc) return;
        if (B.hasQty && !B.zero && !(x.q > 0)) return;
        rows.push(x);
        var o = map[x.m];
        if (!o) o = map[x.m] = { old: x.old, d: x.d, u: x.u, sap: 0, price: x.price, aging: x.aging, vt: x.vt, bin: x.bin, sloc: x.sloc, k: x.k, rows: [] };
        o.rows.push(x);
        if (x.q) o.sap += x.q;
        if (!o.vt && x.vt) o.vt = x.vt;
        if (o.price == null && x.price != null) o.price = x.price;
      });
      B.map = map; B.rows = rows; B.n = rows.length; B.nc = Object.keys(map).length;
      B.short = rows.filter(function (x) { return fullOf(x.m).length; });
      return B;
    }
    function parseRows(rows) {
      var h = -1, codeCol = -1;
      for (var i = 0; i < Math.min(rows.length, 15) && h < 0; i++) {
        (rows[i] || []).forEach(function (v, c) { if (h < 0 && /kode material|^material$|^kimap$/i.test(String(v || '').trim())) { h = i; codeCol = c; } });
      }
      if (h < 0) return null;
      var start = h + 1;
      while (start < rows.length && start < h + 8 && !CODE_RE.test(normCode((rows[start] || [])[codeCol]))) start++;
      var width = 0; rows.slice(h, start).forEach(function (r) { width = Math.max(width, (r || []).length); });
      var head = [];
      for (var c = 0; c < width; c++) head.push(rows.slice(h, start).map(function (r) { return String((r || [])[c] == null ? '' : r[c]).trim(); }).filter(Boolean).join(' ').replace(/\s+/g, ' ').toLowerCase());
      function col(re, after) { for (var c = after || 0; c < head.length; c++) if (re.test(head[c])) return c; return -1; }
      var K = {};
      rows.slice(h, start).forEach(function (r) {
        for (var c = 0; c + 4 < (r || []).length; c++) if (['A', 'B', 'C', 'D', 'E'].every(function (l, j) { return String(r[c + j] || '').trim() === l; })) { if (K.A == null) 'ABCDE'.split('').forEach(function (l, j) { K[l] = c + j; }); }
      });
      var C = {
        old: col(/kimap lama|old kimap|old material/), d: col(/full description|material description|deskripsi/), u: col(/satuan|uom|unit of measure/),
        qty: col(/^quantity|unrestricted|qty sap|^sap\b|kuantitas/), price: col(/harga satuan/), aging: col(/aging/),
        vt: col(/valuation type|^batch$/), bin: col(/storage bin|bin loc|lokasi bin|^bin/), sloc: col(/s\.? ?loc|storage location/),
        loc: col(/^(lokasi|location|field)( \d+)?$/), mro: col(/(^| )mro( \d+)?$/), prj: col(/^project( \d+)?$/), no: col(/^no( \d+)?$/)
      };
      var cur = C.price >= 0 && /us\$|usd/.test(head[C.price]) ? 'USD' : 'IDR';
      var recs = [], locs = {}, bad = {}, seq = 0, kn = 0, prevA = null;
      for (var r = start; r < rows.length; r++) {
        var row = rows[r] || [], m = normCode(row[codeCol]);
        if (!CODE_RE.test(m)) { if (/^[A-Z]?\d{6,}$/.test(m)) bad[m] = 1; continue; }
        var g = function (c) { return c >= 0 ? row[c] : null; };
        var k = null, kq = 0;
        if (K.A != null) {
          'ABCDE'.split('').forEach(function (l) { var v = numv(row[K[l]]); if (v && v > kq) { kq = v; k = l; } });
          var a = numv(row[K.A]); if (a != null) { kn++; if (prevA != null && a === prevA + 1) seq++; prevA = a; }
        }
        var loc = C.loc >= 0 ? String(g(C.loc) || '').trim() : '';
        if (loc) locs[loc] = (locs[loc] || 0) + 1;
        recs.push({ m: m, old: normCode(g(C.old)), d: String(g(C.d) || '').trim(), u: String(g(C.u) || '').trim(), q: numv(g(C.qty)), price: numv(g(C.price)), aging: String(g(C.aging) || '').trim(),
          vt: String(g(C.vt) || '').trim(), bin: String(g(C.bin) || '').trim(), sloc: String(g(C.sloc) || '').trim(), k: k, loc: loc,
          cls: numv(g(C.mro)) ? 'MRO' : numv(g(C.prj)) ? 'Project' : '', ln: g(C.no) });
      }
      // kolom Kondisi berisi nomor urut (bukan kondisi) -> diabaikan
      if (kn > 20 && seq / kn > 0.5) recs.forEach(function (x) { x.k = null; });
      return recs.length ? { recs: recs, locs: locs, hasQty: C.qty >= 0, cur: cur, bad: Object.keys(bad) } : null;
    }

    // ---------- deteksi KIMAP dari teks tempelan ----------
    function detect(text) {
      var mats = S.idx ? S.idx.mats : new Map(), base = useBase() ? P.base.map : {}, seen = {}, found = [], unknown = [], short = [];
      String(text || '').toUpperCase().split(/[^A-Z0-9]+/).forEach(function (t) {
        if (!t || seen[t]) return;
        if (fullOf(t).length) { seen[t] = 1; short.push(t); return; } // terpotong: ditolak, harus KIMAP lengkap
        var known = !!mats.get(t) || has(base, t);
        if (!known && !OLD_RE.test(t) && !NEW_RE.test(t)) return; // bukan pola KIMAP & tidak ada di data
        seen[t] = 1;
        (known ? found : unknown).push(t);
      });
      return { found: found, unknown: unknown, short: short };
    }
    function uniq(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); }
    function useBase() { return P.src === 'file' && !!P.base; }
    function snapItem(m, noBase, lama) {
      var b = !noBase && useBase() && P.base.map[m];
      if (b && b.old) lama = b.old;
      var o = matOf(m, lama);
      var home = {}; ((S.idx && S.idx.homePlants) || []).forEach(function (p) { home[p] = 1; });
      var hr = o ? o.rows.filter(function (r) { return home[r.plant]; }) : [];
      var vt = b && b.vt ? b.vt : (hr.map(function (r) { return r.batch; }).filter(Boolean)[0] || '');
      var sloc = b && b.sloc ? b.sloc : hr.map(function (r) { return r.sloc; }).filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; }).join('/');
      var x = Object.assign({
        m: m, d: (b && b.d) || (o ? o.d : ''), u: (b && b.u) || (o ? o.u : ''),
        sap: b && P.base.hasQty ? b.sap : (o ? (o.homeStock || 0) : null),
        price: b && b.price != null ? b.price : (o && o.map != null ? Math.round(o.map) : null),
        aging: (b && b.aging) || (o && o.aging) || '', vt: vt, bin: (b && b.bin) || '', sloc: sloc,
        k0: b ? b.k : null, k: b ? b.k : null, q: null, nb: '', ket: ''
      }, kimapInfo(m, o, b && b.d, lama));
      // File Base berisi qty -> qty itu jadi Qty Doc (pembanding); selisih dihitung dari Qty SAP website
      if (b && P.base.hasQty) x.sw = o ? (o.homeStock || 0) : 0;
      return x;
    }
    // KIMAP lama / New KIMAP + deskripsi masing-masing (migrasi KIMAP)
    function isNewK(c) { return NEW_RE.test(c || ''); }
    function kimapInfo(m, o, fileD, lama) {
      var nw = isNewK(m), mn = nw ? m : (o && isNewK(o.m) ? o.m : ''), mo = nw ? (lama || (o && o.old && o.old[0]) || '') : m;
      var od = o ? (o.oldDesc || [])[0] || (nw && o.m !== m ? o.d : '') : '';
      return {
        mo: mo, mn: mn,
        dO: nw ? od : (fileD || (o && o.m === m ? o.d : od) || ''),
        dN: mn ? ((nw && fileD) || (o && o.m === mn ? o.d : '') || '') : ''
      };
    }

    // ---------- terakhir keluar (MB51) tahun berjalan, plant Home ----------
    function curYear() { return (S.idx && S.idx.dataYear) || new Date().getFullYear(); }
    async function ensureDet() {
      if (P.det !== null) return P.det;
      try { P.det = (await ctx.loadDet()) || false; } catch (e) { P.det = false; }
      return P.det;
    }
    function lastOut(m) {
      var y = String(curYear()), hp = {};
      ((S.idx && S.idx.homePlants) || []).forEach(function (p) { hp[p] = 1; });
      var codes = S.idx && S.idx.codesOf ? S.idx.codesOf(m) : [m], dr = [];
      if (P.det && P.det.m) codes.forEach(function (c) { if (P.det.m[c]) dr = dr.concat(P.det.m[c]); });
      if (dr.length) {
        var best = null, q = 0;
        dr.forEach(function (r) {
          if (!hp[r[1]] || r[4] >= 0 || String(r[0]).slice(0, 4) !== y) return;
          if (!best || r[0] > best) { best = r[0]; q = r[4]; } else if (r[0] === best) q += r[4];
        });
        return best ? { d: best, q: -q } : { none: true };
      }
      var o = S.idx && S.idx.mats.get(m), ym = null;
      if (o && o.homeUse) Object.keys(o.homeUse).forEach(function (k) { if (k.slice(0, 4) === y && o.homeUse[k] > 0 && (!ym || k > ym)) ym = k; });
      return ym ? { ym: ym } : { none: true };
    }
    function outText(m) {
      if (P.det === null) return '…';
      var x = lastOut(m);
      if (x.d) return fmtDate(x.d) + ' (' + nf(x.q) + ')';
      if (x.ym) return BULAN[+x.ym.slice(5, 7) - 1] + ' ' + x.ym.slice(0, 4);
      return 'belum keluar ' + curYear();
    }

    // ================= Halaman daftar =================
    async function render() {
      stopPoll();
      var r = ctx.routeArg();
      if (r && r.indexOf('analisa-') === 0) return renderAnalisa(r.slice(8));
      if (r) return renderCheck(r);
      var v = view();
      v.innerHTML = '<div class="card card-pad muted">Memuat Physical Check…</div>';
      try { await loadIndex(true); } catch (e) { v.innerHTML = '<div class="card card-pad"><b>Gagal memuat Physical Check</b><div class="small muted">' + esc(e.message) + '</div></div>'; return; }
      if (ctx.route() !== 'pc' || ctx.routeArg()) return;
      drawList();
      startPoll();
    }
    function drawList() {
      var list = P.idx.list.slice().sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
      var keepCreate = document.querySelector('.pc-create');
      if (keepCreate && keepCreate.open) { var box = document.getElementById('pcListBox'); if (box) { box.innerHTML = listHtml(list); return; } }
      view().innerHTML = (ctx.tabs ? ctx.tabs('pc') : '') + (canManage() ? createCard() : '') + '<div class="card" id="pcListBox">' + listHtml(list) + '</div>';
      bindCreate();
    }
    function listHtml(list) {
      if (!list.length) return '<div class="empty" style="padding:28px"><h3>Belum ada Physical Check</h3><p>' + (canManage() ? 'Buat di atas: isi judul lalu paste daftar KIMAP.' : 'Owner / Co-Owner akan membuat Physical Check, lalu Anda tinggal mengisi.') + '</p></div>';
      return '<div class="table-wrap"><table class="grid pc-list"><thead><tr><th>Physical Check</th><th>Tanggal</th><th>Progres</th><th>Status</th><th></th></tr></thead><tbody>' +
        list.map(function (c) {
          var pct = c.n ? Math.round((c.done || 0) / c.n * 100) : 0;
          return '<tr class="clickable" data-pc-open="' + esc(c.id) + '"><td><b>' + esc(c.title) + '</b><div class="small muted">dibuat ' + esc(c.by || '') + ' · ' + fmtTime(c.createdAt) + (c.baseName ? ' · base: ' + esc(c.baseName) : '') + '</div></td>' +
            '<td class="nowrap"><a class="btn sm pca-btn" href="#/pc/analisa-' + esc(c.id) + '" title="Jam & hari pengisian, hari kosong, per penghitung">Analisa</a>' + fmtDate(c.date) + '</td>' +
            '<td style="min-width:190px"><div class="small"><b>' + (c.done || 0) + '</b> / ' + (c.n || 0) + ' KIMAP dihitung</div><div class="progress" style="margin-top:4px"><i style="width:' + pct + '%"></i></div>' + (c.lastAt ? '<div class="small muted">terakhir diisi ' + fmtTime(c.lastAt) + '</div>' : '') + '</td>' +
            '<td>' + (isOpen(c) ? '<span class="badge warn">Berjalan</span>' : '<span class="badge ok">Selesai</span>') + '</td>' +
            '<td class="right"><a class="btn sm primary" href="#/pc/' + esc(c.id) + '">' + (isOpen(c) && canInput() ? 'Isi' : 'Lihat') + '</a></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    // ================= Analisa: jam & hari pengisian =================
    // Waktu per KIMAP = saat pertama kali dihitung (x.fa); data lama tanpa fa memakai waktu isian terakhir (x.at)
    var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    var SESI_GAP = 30; // menit: jeda > 30 menit = sesi baru
    function dkey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function hm(mi) { return pad(Math.floor(mi / 60)) + ':' + pad(mi % 60); }
    function addDay(k, n) { var p = k.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2] + n); return dkey(d); }
    function dowOf(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); }
    async function renderAnalisa(id) {
      var v = view();
      v.innerHTML = '<div class="card card-pad muted">Memuat analisa Physical Check…</div>';
      var meta, data;
      try {
        await loadIndex(true);
        meta = P.idx.list.filter(function (c) { return c.id === id; })[0];
        if (!meta) { v.innerHTML = '<div class="card card-pad">Physical Check tidak ditemukan. <a href="#/pc">← Kembali</a></div>'; return; }
        data = await pass().readJSON(itemsPath(id));
      } catch (e) { v.innerHTML = '<div class="card card-pad"><b>Gagal memuat</b><div class="small muted">' + esc(e.message) + '</div><a href="#/pc">← Kembali</a></div>'; return; }
      if (ctx.route() !== 'pc' || ctx.routeArg() !== 'analisa-' + id) return;
      var items = (data && data.items) || [];
      var ev = items.filter(function (x) { return x.q != null && (x.fa || x.at); }).map(function (x) {
        var t = new Date(x.fa || x.at);
        return { t: t.getTime(), d: dkey(t), h: t.getHours(), mi: t.getHours() * 60 + t.getMinutes(), by: x.fb || x.by || '—', m: codeOf(x) };
      }).sort(function (a, b) { return a.t - b.t; });
      var start = String(meta.date || (meta.createdAt || '').slice(0, 10) || today()).slice(0, 10);
      var end = isOpen(meta) ? today() : dkey(new Date(meta.closedAt || meta.lastAt || Date.now()));
      if (ev.length && ev[0].d < start) start = ev[0].d;
      if (ev.length && ev[ev.length - 1].d > end) end = ev[ev.length - 1].d;
      var old = P.an && P.an.id === id ? P.an : null;
      P.an = { id: id, meta: meta, n: items.length, ev: ev, start: start, end: end,
        from: old ? old.from : start, to: old ? old.to : end, h1: old ? old.h1 : 0, h2: old ? old.h2 : 24, who: old ? old.who : '' };
      drawAnalisa();
    }
    function drawAnalisa() {
      var A = P.an, v = view();
      var ev = A.ev.filter(function (e) { return e.d >= A.from && e.d <= A.to && e.h >= A.h1 && e.h < A.h2 && (!A.who || e.by === A.who); });
      var days = []; for (var k = A.from; k <= A.to && days.length < 400; k = addDay(k, 1)) days.push(k);
      var byDay = {}; days.forEach(function (k) { byDay[k] = []; });
      ev.forEach(function (e) { if (byDay[e.d]) byDay[e.d].push(e); });
      var whoAll = {}; A.ev.forEach(function (e) { whoAll[e.by] = 1; });
      var hourOpt = function (sel, lo, hi, end) { var s = ''; for (var h = lo; h <= hi; h++) s += '<option value="' + h + '"' + (h === sel ? ' selected' : '') + '>' + pad(h) + ':00' + (end && h === 24 ? ' (akhir hari)' : '') + '</option>'; return s; };
      var active = days.filter(function (k) { return byDay[k].length; });
      var empty = days.filter(function (k) { return !byDay[k].length; });
      var tdy = today(), emptyWork = empty.filter(function (k) { var w = dowOf(k); return k !== tdy && w !== 0 && w !== 6; });
      var emptyPast = empty.filter(function (k) { return k !== tdy; });
      var hc = {}; ev.forEach(function (e) { hc[e.h] = (hc[e.h] || 0) + 1; });
      var peak = Object.keys(hc).sort(function (a, b) { return hc[b] - hc[a]; })[0];
      var tile = function (lbl, val, sub, cls) { return '<div class="pca-tile' + (cls ? ' ' + cls : '') + '"><div class="pca-tl">' + lbl + '</div><div class="pca-tv">' + val + '</div>' + (sub ? '<div class="small muted">' + sub + '</div>' : '') + '</div>'; };
      var fmtD = function (k) { return HARI[dowOf(k)] + ', ' + fmtDate(k); };
      // jam yang ditampilkan di peta panas
      var hLo = 7, hHi = 17; ev.forEach(function (e) { if (e.h < hLo) hLo = e.h; if (e.h > hHi) hHi = e.h; });
      hLo = Math.max(hLo, A.h1); hHi = Math.min(hHi, A.h2 - 1);
      var maxCell = 1; days.forEach(function (k) { var c = {}; byDay[k].forEach(function (e) { c[e.h] = (c[e.h] || 0) + 1; if (c[e.h] > maxCell) maxCell = c[e.h]; }); });
      function sesi(list) {
        var out = [], cur = null;
        list.forEach(function (e) { if (cur && e.mi - cur.b <= SESI_GAP) { cur.b = e.mi; cur.n++; } else { cur = { a: e.mi, b: e.mi, n: 1 }; out.push(cur); } });
        return out;
      }
      var dayRows = days.map(function (k) {
        var L = byDay[k], w = dowOf(k), we = w === 0 || w === 6;
        if (!L.length && k === tdy) return '<tr><td class="nowrap">' + fmtD(k) + '</td><td class="right">0</td><td colspan="2"><span class="badge warn">Hari ini · belum ada isian</span></td></tr>';
        if (!L.length) return '<tr class="pca-empty' + (we ? ' we' : '') + '"><td class="nowrap">' + fmtD(k) + '</td><td class="right">0</td><td colspan="2">' + (we ? '<span class="badge">Kosong · akhir pekan</span>' : '<span class="badge bad">Kosong</span>') + '</td></tr>';
        var who = {}; L.forEach(function (e) { who[e.by] = (who[e.by] || 0) + 1; });
        return '<tr><td class="nowrap"><b>' + fmtD(k) + '</b></td><td class="right"><b>' + L.length + '</b></td>' +
          '<td>' + sesi(L).map(function (s) { return '<span class="pca-sesi">' + hm(s.a) + '–' + hm(s.b) + ' <b>' + s.n + '</b></span>'; }).join(' ') + '</td>' +
          '<td class="small">' + Object.keys(who).sort(function (a, b) { return who[b] - who[a]; }).map(function (n) { return esc(n) + ' (' + who[n] + ')'; }).join(', ') + '</td></tr>';
      }).join('');
      var heat = '<div class="table-wrap"><table class="grid pca-heat"><thead><tr><th>Tanggal</th>';
      for (var h = hLo; h <= hHi; h++) heat += '<th>' + pad(h) + '</th>';
      heat += '<th class="right">Total</th></tr></thead><tbody>' + days.map(function (k) {
        var c = {}; byDay[k].forEach(function (e) { c[e.h] = (c[e.h] || 0) + 1; });
        var s = '<tr><td class="nowrap">' + HARI[dowOf(k)].slice(0, 3) + ' ' + fmtDate(k).replace(/ \d{4}$/, '') + '</td>';
        for (var h = hLo; h <= hHi; h++) { var n = c[h] || 0, a = n ? 0.15 + 0.85 * n / maxCell : 0; s += '<td class="pca-cell' + (a > 0.55 ? ' hi' : '') + '"' + (n ? ' style="background:rgba(10,92,194,' + a.toFixed(2) + ')"' : '') + ' title="' + fmtDate(k) + ' ' + pad(h) + ':00–' + pad(h) + ':59 · ' + n + ' KIMAP">' + (n || '') + '</td>'; }
        return s + '<td class="right"><b>' + (byDay[k].length || '') + '</b></td></tr>';
      }).join('') + '</tbody></table></div>';
      var who = {}; ev.forEach(function (e) {
        var o = who[e.by] || (who[e.by] = { n: 0, days: {}, lo: 1e9, hi: -1 });
        o.n++; o.days[e.d] = 1; if (e.mi < o.lo) o.lo = e.mi; if (e.mi > o.hi) o.hi = e.mi;
      });
      var whoRows = Object.keys(who).sort(function (a, b) { return who[b].n - who[a].n; }).map(function (n) {
        var o = who[n], nd = Object.keys(o.days).length;
        return '<tr><td><b>' + esc(n) + '</b></td><td class="right">' + o.n + '</td><td class="right">' + nd + '</td><td class="right">' + Math.round(o.n / nd) + '</td><td class="nowrap">' + hm(o.lo) + ' – ' + hm(o.hi) + '</td></tr>';
      }).join('');
      var filtered = A.from !== A.start || A.to !== A.end || A.h1 !== 0 || A.h2 !== 24 || A.who;
      v.innerHTML = (ctx.tabs ? ctx.tabs('pc') : '') +
        '<div class="card card-pad" style="margin-bottom:12px"><div class="toolbar"><div><a href="#/pc" class="small">← Physical Check</a>' +
        '<h3 style="margin:4px 0 2px">Analisa jam &amp; hari pengisian — ' + esc(A.meta.title) + '</h3>' +
        '<div class="small muted">Waktu tiap KIMAP = saat <b>pertama kali dihitung</b> (koreksi setelahnya tidak menggeser jam). Sesi = isian beruntun dengan jeda ≤ ' + SESI_GAP + ' menit.</div></div>' +
        '<span class="spacer"></span><a class="btn sm primary" href="#/pc/' + esc(A.id) + '">Buka Physical Check</a></div>' +
        '<div class="pca-filt" id="pcaFilt">' +
          '<label>Dari <input class="input sm" type="date" data-pca="from" value="' + A.from + '" min="' + A.start + '" max="' + A.end + '"></label>' +
          '<label>Sampai <input class="input sm" type="date" data-pca="to" value="' + A.to + '" min="' + A.start + '" max="' + A.end + '"></label>' +
          '<label>Jam <select class="select sm" data-pca="h1">' + hourOpt(A.h1, 0, 23) + '</select></label>' +
          '<label>s/d <select class="select sm" data-pca="h2">' + hourOpt(A.h2, 1, 24, true) + '</select></label>' +
          '<label>Penghitung <select class="select sm" data-pca="who"><option value="">Semua</option>' + Object.keys(whoAll).sort().map(function (n) { return '<option' + (n === A.who ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select></label>' +
          (filtered ? '<button class="btn sm" data-pca="reset">Reset filter</button>' : '') + '</div></div>' +
        '<div class="pca-tiles">' +
          tile('KIMAP dihitung' + (filtered ? ' (sesuai filter)' : ''), ev.length.toLocaleString('id-ID'), 'dari ' + A.n.toLocaleString('id-ID') + ' KIMAP (' + (A.n ? Math.round(ev.length / A.n * 100) : 0) + '%)' + (A.h1 !== 0 || A.h2 !== 24 ? ' · jam ' + pad(A.h1) + ':00–' + pad(A.h2) + ':00' : '')) +
          tile('Hari ada isian', active.length + ' / ' + days.length + ' hari', active.length ? 'rata-rata ' + Math.round(ev.length / active.length) + ' KIMAP per hari aktif' : '') +
          tile('Hari kosong', emptyPast.length + ' hari', emptyWork.length ? '<b style="color:var(--bad)">' + emptyWork.length + ' hari kerja</b>: ' + emptyWork.map(function (k) { return fmtDate(k).replace(/ \d{4}$/, ''); }).join(', ') : (emptyPast.length ? 'semua akhir pekan' : 'tidak ada') + (empty.length > emptyPast.length ? ' · hari ini belum ada isian' : ''), emptyWork.length ? 'bad' : '') +
          tile('Jam paling ramai', peak != null ? pad(+peak) + ':00–' + pad(+peak) + ':59' : '—', peak != null ? hc[peak] + ' KIMAP' : '') +
        '</div>' +
        '<div class="card" style="margin-bottom:12px"><div class="card-pad" style="padding-bottom:0"><b>Per hari</b> <span class="small muted">jam isi (jumlah KIMAP per sesi)</span></div><div class="table-wrap"><table class="grid"><thead><tr><th>Tanggal</th><th class="right">KIMAP</th><th>Jam isi</th><th>Penghitung</th></tr></thead><tbody>' + dayRows + '</tbody></table></div></div>' +
        '<div class="card" style="margin-bottom:12px"><div class="card-pad" style="padding-bottom:0"><b>Peta jam</b> <span class="small muted">jumlah KIMAP dihitung per jam (makin gelap makin banyak)</span></div>' + heat + '</div>' +
        '<div class="card"><div class="card-pad" style="padding-bottom:0"><b>Per penghitung</b> <span class="small muted">akun yang menyimpan isian</span></div><div class="table-wrap"><table class="grid"><thead><tr><th>Akun</th><th class="right">KIMAP</th><th class="right">Hari aktif</th><th class="right">Rata-rata/hari</th><th>Rentang jam</th></tr></thead><tbody>' + (whoRows || '<tr><td colspan="5" class="muted">Belum ada isian pada filter ini.</td></tr>') + '</tbody></table></div></div>';
      var fb = document.getElementById('pcaFilt');
      fb.addEventListener('change', function (e) {
        var t = e.target.closest('[data-pca]'); if (!t) return;
        var f = t.getAttribute('data-pca'), val = t.value;
        if (f === 'from' || f === 'to') { if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return; A[f] = val < A.start ? A.start : val > A.end ? A.end : val; if (A.from > A.to) { if (f === 'from') A.to = A.from; else A.from = A.to; } }
        else if (f === 'h1' || f === 'h2') { A[f] = +val; if (A.h1 >= A.h2) { if (f === 'h1') A.h2 = A.h1 + 1; else A.h1 = A.h2 - 1; } }
        else if (f === 'who') A.who = val;
        drawAnalisa();
      });
      fb.addEventListener('click', function (e) { if (e.target.closest('[data-pca="reset"]')) { A.from = A.start; A.to = A.end; A.h1 = 0; A.h2 = 24; A.who = ''; drawAnalisa(); } });
    }

    function createCard() {
      var d = new Date();
      return '<details class="card card-pad pc-create" style="margin-bottom:14px"' + (P.idx.list.length ? '' : ' open') + '><summary style="cursor:pointer;font-weight:800">+ Create Physical Check</summary>' +
        '<div class="pc-create-grid" style="margin-top:12px">' +
        '<label class="fleet-fld"><span>Judul *</span><input class="input" id="pcTitle" value="Physical Check ' + BULAN[d.getMonth()] + ' ' + d.getFullYear() + '"></label>' +
        '<label class="fleet-fld"><span>Tanggal</span><input class="input" type="date" id="pcDate" value="' + today() + '"></label></div>' +
        '<div class="pc-opt" style="margin-top:12px"><span class="pc-opt-l">Sumber data</span>' +
          '<label><input type="radio" name="pcSrc" value="web"' + (P.src !== 'file' ? ' checked' : '') + '> Sesuai data website (SAP)</label>' +
          '<label><input type="radio" name="pcSrc" value="file"' + (P.src === 'file' ? ' checked' : '') + '> Ada data lain (upload Excel)</label></div>' +
        '<div id="pcFileBox"' + (P.src === 'file' ? '' : ' hidden') + '><label class="fleet-fld" style="margin-top:8px"><span>File data (.xlsx) — MP-01 / Database Material Persediaan: Kode Material, Deskripsi, Qty, Satuan, Harga, Lokasi, Aging, Kondisi, Bin</span>' +
        '<input class="input" type="file" id="pcBase" accept=".xlsx,.xls,.xlsm"></label></div><div id="pcBaseInfo" class="small muted" style="margin-top:4px">' + baseInfo() + '</div>' +
        '<div class="pc-opt" style="margin-top:12px"><span class="pc-opt-l">Deskripsi</span>' +
          '<label><input type="radio" name="pcDesc" value="lama"' + (P.descNew === 'lama' ? ' checked' : '') + '> Deskripsi lama (KIMAP lama)</label>' +
          '<label><input type="radio" name="pcDesc" value="baru"' + (P.descNew !== 'lama' ? ' checked' : '') + '> Deskripsi baru (New KIMAP)</label>' +
          '<span class="small muted">KIMAP lama &amp; New KIMAP tetap tampil dua-duanya saat check / scan.</span></div>' +
        '<label class="fleet-fld" style="margin-top:10px"><span>Paste KIMAP — boleh banyak sekaligus (dari kolom Excel, dipisah baris/spasi/koma). Kosongkan untuk memakai semua KIMAP di file.</span>' +
        '<textarea class="input mono" id="pcPaste" rows="6" placeholder="K180900047&#10;B160900024&#10;M295900003&#10;…"></textarea></label>' +
        '<div id="pcDetect" class="small muted" style="margin-top:8px">Belum ada KIMAP.</div>' +
        '<div class="toolbar" style="margin-top:10px"><button class="btn primary" data-pc="create">Create Physical Check</button></div></details>';
    }
    function baseInfo() {
      if (P.src !== 'file') return 'Info diambil dari data SAP website: stok ' + esc(ctx.homeName()) + ' (Qty SAP), harga rata-rata stok, aging pemakaian.';
      if (!P.base) return 'Pilih file Excel. Qty di file jadi <b>Qty Doc</b> (pembanding); selisih dihitung dari <b>Qty SAP</b> website (MB52).';
      var B = P.base, sure = B.short.filter(sureOf).length, ls = Object.keys(B.locs).sort(function (a, b) { return B.locs[b] - B.locs[a]; });
      return '<b style="color:var(--ok)">✓ ' + esc(B.name) + '</b> — sheet "' + esc(B.sheet) + '": <b>' + B.nc.toLocaleString('id-ID') + ' KIMAP</b> (' + B.n.toLocaleString('id-ID') + ' baris; KIMAP yang sama digabung)' + (B.cur === 'USD' ? ' · harga US$' : '') + ' <a href="#" data-pc="base-clear">hapus</a>' +
        '<div class="pc-opt" style="margin-top:6px">' +
        (ls.length ? '<label>Lokasi <select class="select sm" id="pcLoc"><option value="">Semua lokasi (' + B.recs.length.toLocaleString('id-ID') + ' baris)</option>' + ls.map(function (l) { return '<option value="' + esc(l) + '"' + (l === B.loc ? ' selected' : '') + '>' + esc(l) + ' (' + B.locs[l].toLocaleString('id-ID') + ' baris)</option>'; }).join('') + '</select></label>' : '') +
        (B.hasQty ? '<label><input type="checkbox" id="pcZero"' + (B.zero ? ' checked' : '') + '> sertakan material qty 0</label>' : '') + '</div>' +
        (B.short.length ? '<div class="pc-warn">⚠ <b>' + B.short.length + ' baris KIMAP-nya terpotong 10 karakter</b>, padahal di data SAP 12 karakter: <span class="mono">' + esc(shortText(uniq(B.short.map(function (x) { return x.m; })))) + '</span>. ' +
          'Physical Check belum bisa dibuat dari file ini, karena material yang berbeda bisa tergabung. ' + (sure ? '<a href="#" data-pc="base-fix">Lengkapi ' + sure + ' baris yang deskripsinya sama persis dengan SAP</a>. ' : '') +
          (sure < B.short.length ? (B.short.length - sure) + ' baris harus diperbaiki di Excel.' : '') + '</div>' : '') +
        (B.bad.length ? '<div class="pc-warn">⚠ ' + B.bad.length + ' KIMAP tidak dikenali dan tidak ikut: <span class="mono">' + esc(B.bad.slice(0, 8).join(', ')) + (B.bad.length > 8 ? ', …' : '') + '</span></div>' : '');
    }
    function detectHtml(r, withToggle) {
      if (r.short.length) return '<div class="pc-warn">⚠ <b>' + r.short.length + ' KIMAP terpotong 10 karakter</b>. Pakai KIMAP 12 karakter: <span class="mono">' + esc(shortText(r.short)) + '</span></div>' + (r.found.length || r.unknown.length ? detectHtml(Object.assign({}, r, { short: [] }), withToggle) : '');
      if (!r.found.length && !r.unknown.length) return useBase() ? 'Paste kosong → akan memakai <b>semua ' + P.base.nc.toLocaleString('id-ID') + ' KIMAP</b> (' + P.base.n.toLocaleString('id-ID') + ' baris) dari file' + (P.base.loc ? ' (' + esc(P.base.loc) + (P.base.zero ? '' : ', qty &gt; 0') + ')' : '') + '.' : 'Belum ada KIMAP terdeteksi.';
      return '<b style="color:var(--ok)">' + r.found.length + ' KIMAP terdeteksi</b>' +
        (r.unknown.length ? ' · <b style="color:var(--warn)">' + r.unknown.length + ' tidak ada di data</b> <span class="mono">' + esc(r.unknown.slice(0, 12).join(', ')) + (r.unknown.length > 12 ? ', …' : '') + '</span>' +
          (withToggle ? ' <label class="small" style="margin-left:6px"><input type="checkbox" id="pcUnk" checked> ikut sertakan</label>' : '') : '');
    }
    function refreshDetect() { var ta = document.getElementById('pcPaste'), d = document.getElementById('pcDetect'); if (ta && d) d.innerHTML = detectHtml(detect(ta.value), true); }
    function bindCreate() {
      var ta = document.getElementById('pcPaste');
      if (ta) ta.addEventListener('input', refreshDetect);
      var card = document.querySelector('.pc-create');
      if (card) card.addEventListener('change', function (e) {
        var t = e.target;
        if (t.name === 'pcSrc') { P.src = t.value; document.getElementById('pcFileBox').hidden = P.src !== 'file'; document.getElementById('pcBaseInfo').innerHTML = baseInfo(); refreshDetect(); }
        else if (t.name === 'pcDesc') P.descNew = t.value;
        else if ((t.id === 'pcLoc' || t.id === 'pcZero') && P.base) { if (t.id === 'pcLoc') P.base.loc = t.value; else P.base.zero = t.checked; rebuildBase(P.base); document.getElementById('pcBaseInfo').innerHTML = baseInfo(); refreshDetect(); }
      });
      var f = document.getElementById('pcBase');
      if (f) f.addEventListener('change', function () {
        var file = f.files && f.files[0]; if (!file) return;
        loading('Membaca File Base…');
        file.arrayBuffer().then(function (buf) { P.base = parseBase(new Uint8Array(buf), file.name); toast('File Base: ' + P.base.n.toLocaleString('id-ID') + ' material'); })
          .catch(function (e) { P.base = null; toast('File Base gagal dibaca: ' + e.message, true); })
          .then(function () { loading(false); document.getElementById('pcBaseInfo').innerHTML = baseInfo(); refreshDetect(); });
      });
      if (ta) refreshDetect();
    }
    // satu item per KIMAP: KIMAP yang punya beberapa baris Doc (mis. MRO & Project) digabung —
    // Qty Doc = jumlah semua baris, harga = rata-rata tertimbang; rincian baris disimpan di x.parts
    function rowItems(rows, codes) {
      var list = rows ? rows : [];
      if (!rows) codes.forEach(function (m) { var b = P.base.map[m]; if (b) list = list.concat(b.rows); else list.push({ m: m, none: 1 }); });
      var by = {}, order = [];
      list.forEach(function (r) { if (!by[r.m]) { by[r.m] = []; order.push(r.m); } by[r.m].push(r); });
      return order.map(function (m) {
        var rs = by[m], x = snapItem(m);
        if (rs[0].none) return x;
        var q = 0, v = 0, vq = 0;
        rs.forEach(function (r) { var n = r.q || 0; q += n; if (r.price != null) { v += n * r.price; vq += n; } });
        x.d = rs[0].d || x.d; x.u = rs[0].u || x.u; x.sap = q;
        x.price = vq > 0 ? v / vq : rs[0].price;
        rs.forEach(function (r) { if (r.aging && !x.aging) x.aging = r.aging; if (r.vt && !x.vt) x.vt = r.vt; if (r.bin && !x.bin) x.bin = r.bin; });
        if (rs.length > 1) x.parts = rs.map(function (r) { return { cls: r.cls || '', q: r.q || 0, price: r.price, ln: r.ln }; });
        else if (rs[0].cls) x.cls = rs[0].cls;
        return x;
      });
    }
    function partsText(x) { return (x.parts || []).map(function (p) { return (p.cls || 'baris') + ' ' + nf(p.q); }).join(' + '); }
    async function create() {
      var title = document.getElementById('pcTitle').value.trim(), date = document.getElementById('pcDate').value || today();
      var r = detect(document.getElementById('pcPaste').value), unk = document.getElementById('pcUnk');
      var codes = r.found.concat(unk && !unk.checked ? [] : r.unknown);
      if (P.src === 'file' && !P.base) { toast('Pilih file Excel dulu (atau pilih Sesuai data website)', true); return; }
      var allRows = !codes.length && useBase();
      if (r.short.length) { toast('KIMAP terpotong, pakai 12 karakter: ' + shortText(r.short), true); return; }
      if (allRows && P.base.short.length) { toast(P.base.short.length + ' baris di file KIMAP-nya terpotong 10 karakter. Perbaiki dulu.', true); return; }
      if (!title) { toast('Isi judul Physical Check', true); return; }
      if (!codes.length && !allRows) { toast('Paste dulu daftar KIMAP (atau pilih File Base)', true); return; }
      var id = 'PC' + Date.now().toString(36).toUpperCase();
      var items = useBase() ? rowItems(allRows ? P.base.rows : null, codes) : codes.map(function (m) { return snapItem(m); }), sapDate = S.idx ? S.idx.homeDate : null, baseName = useBase() ? P.base.name : null;
      var ext = { desc: P.descNew === 'lama' ? 'lama' : 'baru', cur: useBase() ? P.base.cur : 'IDR', qdoc: useBase() && P.base.hasQty, loc: useBase() ? P.base.loc || '' : '' };
      loading('Membuat Physical Check…');
      try {
        await pass().atomicMulti([
          { path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function () { return Object.assign({ id: id, sapDate: sapDate, baseName: baseName, items: items }, ext); } },
          { path: IDX, varName: 'MW_PC', note: 'Physical Check — daftar', mutate: function (cur) {
            cur = cur || emptyIdx();
            cur.list.push({ id: id, no: cur.seq++, title: title, date: date, createdAt: new Date().toISOString(), by: me(), status: 'Berjalan', n: items.length, done: 0, sapDate: sapDate, baseName: baseName });
            P.idx = cur; return cur;
          } }
        ], 'Physical Check: buat "' + title + '" (' + items.length + ' KIMAP, ' + me() + ')');
        toast('Physical Check dibuat — ' + items.length + ' KIMAP');
        P.base = null; P.src = 'web';
        location.hash = '#/pc/' + id;
      } catch (e) { toast('Gagal membuat: ' + e.message, true); }
      finally { loading(false); }
    }

    // ================= Halaman isi satu check =================
    async function renderCheck(id) {
      var v = view();
      if (!P.cur || P.cur.id !== id) v.innerHTML = '<div class="card card-pad muted">Memuat Physical Check…</div>';
      if (P.qid && P.qid !== id && Object.keys(P.queue).length) {
        while (P.saving) await new Promise(function (r) { setTimeout(r, 200); });
        await flush();
      }
      try {
        await loadIndex(true);
        var meta = P.idx.list.filter(function (c) { return c.id === id; })[0];
        if (!meta) { v.innerHTML = '<div class="card card-pad">Physical Check tidak ditemukan. <a href="#/pc">← Kembali</a></div>'; return; }
        var data = await pass().readJSON(itemsPath(id));
        P.cur = { id: id, meta: meta, items: (data && data.items) || [], sapDate: data && data.sapDate, baseName: data && data.baseName, desc: (data && data.desc) || 'baru', cur: (data && data.cur) || 'IDR', qdoc: !!(data && data.qdoc), loc: (data && data.loc) || '', ba: (data && data.ba) || null };
        P.etag = null; P.txt = null;
        restorePending(id);
      } catch (e) { v.innerHTML = '<div class="card card-pad"><b>Gagal memuat</b><div class="small muted">' + esc(e.message) + '</div><a href="#/pc">← Kembali</a></div>'; return; }
      if (ctx.route() !== 'pc' || ctx.routeArg() !== id) return;
      drawCheck();
      startPoll();
      cekSap().catch(function () {}); // gagal dibaca: dicoba lagi saat putaran berikutnya
      if (P.det === null) ensureDet().then(function () { if (P.cur && P.cur.id === id) refreshOut(); });
    }
    // jenis hasil: 'ba' (kurangnya sudah tercatat hilang di BA -> bukan selisih), 'match' (PC = SAP), 'sapok' (PC = SAP tetapi beda dengan Qty Doc -> bukan selisih), 'sel' (PC beda dengan SAP)
    var SAMA = 'Sama SAP, beda Doc', TOT = 'Total Selisih', KUR = 'Selisih Kurang', LEB = 'Selisih Lebih', BAK = 'BA Kehilangan', SBA = 'Sesuai BA';
    function kindOf(x, q) {
      if (q === undefined) q = val(x, 'q');
      if (q == null || refOf(x) == null) return null;
      if (q !== refOf(x)) return sisaOf(x, q) === 0 ? 'ba' : 'sel';
      return P.cur.qdoc && sapOf(x) != null && q !== sapOf(x) ? 'sapok' : 'match';
    }
    function counts() {
      var r = { n: P.cur.items.length, done: 0, sel: 0, sok: 0, kur: 0, leb: 0, nKur: 0, nLeb: 0, hl: 0, qHl: 0, sba: 0, hKur: 0, hAda: 0 };
      P.cur.items.forEach(function (x) {
        var q = val(x, 'q'), h = hlOf(x);
        if (h) { r.hl++; r.qHl += h; }
        if (q == null) return;
        r.done++;
        var k = kindOf(x, q), d = sisaOf(x, q);
        if (k === 'ba') r.sba++;
        if (h && k === 'sel' && d < 0) r.hKur++;
        if (h && q > 0 && k && k !== 'ba' && d >= 0) r.hAda++;
        if (k === 'sapok') r.sok++;
        if (k !== 'sel') return;
        r.sel++;
        if (d < 0) { r.kur++; r.nKur += d * (x.price || 0); } else { r.leb++; r.nLeb += d * (x.price || 0); }
      });
      return r;
    }
    // pilihan tampilan: [nilai, jumlah baris]
    function filts(k) {
      return [['Semua'], ['Belum dihitung'], ['Sudah dihitung']].concat(seesSap() ? [[TOT, k.sel], [KUR, k.kur], [LEB, k.leb]] : [], seesSap() && P.cur.qdoc ? [[SAMA, k.sok]] : [], seesSap() && P.cur.ba ? [[BAK, k.hl]] : []);
    }
    function filtTxt(t) { return t[0] + (t[1] == null ? '' : ' (' + nf(t[1]) + ')'); }
    // nilai selisih, tampil saat salah satu pilihan selisih dipakai
    function nilaiTxt(k) {
      var kr = 'kurang ' + nf(k.kur) + ' baris (' + money(k.nKur) + ')', lb = 'lebih ' + nf(k.leb) + ' baris (' + money(k.nLeb) + ')';
      return P.filt === TOT ? '<b>Total Selisih: ' + nf(k.sel) + ' baris, ' + money(k.nKur + k.nLeb) + '</b> · ' + kr + ' · ' + lb
        : P.filt === KUR ? '<b>Selisih ' + kr + '</b>' : P.filt === LEB ? '<b>Selisih ' + lb + '</b>'
        : P.filt === BAK && P.cur.ba ? '<b>' + esc(P.cur.ba.no || BAK) + ': ' + nf(k.hl) + ' material, hilang ' + nf(k.qHl) + '</b> · sesuai BA ' + nf(k.sba) + ' · masih kurang ' + nf(k.hKur) + ' · fisik ada, perlu dicek ' + nf(k.hAda) : '';
    }
    // ---------- KIMAP lama / baru, deskripsi, mata uang, label qty ----------
    function dmode() { var v = null; try { v = localStorage.getItem('mw-pc-desc-' + P.cur.id); } catch (e) {} return v === 'lama' || v === 'baru' ? v : (P.cur.desc || 'baru'); }
    function kiOf(x) {
      if (x.mo !== undefined || x.mn !== undefined) return x;
      P.kic = P.kic || {};
      var m = codeOf(x);
      return P.kic[m] || (P.kic[m] = kimapInfo(m, S.idx && S.idx.mats.get(m), x.d));
    }
    function dsc(x) { var k = kiOf(x); return (dmode() === 'lama' ? k.dO : k.dN) || x.d || ''; }
    function codesHtml(x, label) {
      var k = kiOf(x), parts = [];
      if (k.mo) parts.push('<span class="pc-kl">Lama</span> <b>' + esc(k.mo) + '</b>');
      if (k.mn) parts.push('<span class="pc-kl">New</span> <b>' + esc(k.mn) + '</b>');
      var cm = codeOf(x);
      if (!parts.length || (k.mo !== cm && k.mn !== cm)) parts.unshift('<b>' + esc(cm) + '</b>');
      var rs = x.rk ? ' <span class="pc-rk">' + esc((x.cls ? x.cls + ' · ' : '') + 'baris ' + x.rk) + '</span>' : (x.cls ? ' <span class="pc-rk">' + esc(x.cls) + '</span>' : '');
      return '<div class="mat-code pc-codes">' + parts.join('<span class="pc-ksep">·</span>') + rs + (label && label !== k.mo && label !== k.mn && label !== cm ? ' <span class="muted">· label ' + esc(label) + '</span>' : '') + '</div>';
    }
    function money(n) {
      if (n == null || n === '') return '—';
      return P.cur && P.cur.cur === 'USD' ? 'US$ ' + new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) : rp(n);
    }
    function qLbl() { return P.cur && P.cur.qdoc ? 'Qty PC' : 'Qty Aktual'; }
    function sLbl() { return 'Qty SAP'; }
    function dLbl() { return P.cur && P.cur.qdoc ? 'Qty Doc' : 'Qty SAP'; } // kolom di kiri Qty PC
    // nilai yang tampil: perubahan lokal (belum tersimpan) didahulukan
    function val(x, f) { var p = P.queue[x.m]; return p && has(p, f) ? p[f] : x[f]; }
    // Qty Aktual 0 = barang tidak ada -> kondisi otomatis kosong
    function kv(x) { return val(x, 'q') === 0 ? null : val(x, 'k'); }
    function needK(x) { var q = val(x, 'q'); return q != null && q !== 0 && !val(x, 'k'); }
    function drawCheck() {
      var c = P.cur, meta = c.meta, open = isOpen(meta), mg = canManage(), ed = editable(), sap = seesSap(), k = counts();
      var pct = k.n ? Math.round(k.done / k.n * 100) : 0, cut = mg && c.qdoc ? c.items.filter(terpotong).length : 0;
      view().innerHTML =
        '<div class="card card-pad pc-head"><div class="toolbar"><a class="btn sm" href="#/pc">← Daftar</a><div style="min-width:0;flex:1"><h3 style="margin:0">' + esc(meta.title) + '</h3>' +
        '<div class="small muted">' + fmtDate(meta.date) + ' · dibuat ' + esc(meta.by || '') + (c.baseName ? ' · data ' + esc(c.baseName) + (c.loc ? ' (' + esc(c.loc) + ')' : '') : (sapTgl() ? ' · data SAP ' + fmtDate(sapTgl()) : '')) + (c.cur === 'USD' ? ' · harga US$' : '') + '</div></div>' +
        (open ? '<span class="badge warn">Berjalan</span>' : '<span class="badge ok">Selesai</span>') + '</div>' +
        '<div class="pc-prog"><div><b id="pcDone">' + k.done + '</b> / ' + k.n + ' dihitung' + (function () { var ad = c.items.filter(function (x) { return x.add; }).length; return c.qdoc && ad ? ' <span class="muted">(' + (k.n - ad) + ' KIMAP Doc + ' + ad + ' tambahan)</span>' : ''; })() + (sap ? ' · <span id="pcSel">' + k.sel + '</span> selisih' + (c.qdoc ? ' · <span id="pcSok">' + k.sok + '</span> sama SAP (beda Doc)' : '') + (c.ba ? ' · <span id="pcSba">' + k.sba + '</span> sesuai BA' : '') : '') + '</div><div class="progress"><i id="pcBar" style="width:' + pct + '%"></i></div></div>' +
        '<div class="toolbar" style="margin-top:10px"><div class="pc-find"><input class="input" id="pcQ" placeholder="Cari KIMAP / deskripsi / bin…" value="' + esc(P.q) + '">' +
        '<button class="btn primary pc-scan-btn" data-pc="scan" title="Scan QR label KIMAP dengan kamera">' + QR_ICO + ' Scan QR</button>' +
        '<select class="select pc-filt" id="pcFilt" aria-label="Tampilkan">' + filts(k).map(function (t) { return '<option value="' + t[0] + '"' + (P.filt === t[0] ? ' selected' : '') + '>' + filtTxt(t) + '</option>'; }).join('') + '</select>' +
        '<select class="select pc-filt" id="pcDsel" aria-label="Deskripsi"><option value="lama"' + (dmode() === 'lama' ? ' selected' : '') + '>Desc lama</option><option value="baru"' + (dmode() === 'baru' ? ' selected' : '') + '>Desc baru</option></select></div>' +
        (sap ? '<button class="btn sm" data-pc="excel">Download Excel</button>' : '') +
        '<button class="btn sm" data-pc="riwayat" title="Isian yang diubah, kapan, dan oleh siapa">Riwayat</button>' +
        (ed && !mg ? '<button class="btn sm" data-pc="add">+ Tambah KIMAP</button>' : '') +
        (mg ? (open ? (c.qdoc ? '<button class="btn sm" data-pc="ba" title="Isi daftar material hilang dari berita acara">BA Kehilangan</button>' : '') + '<button class="btn sm" data-pc="add">+ Tambah KIMAP</button><button class="btn sm success" data-pc="close">Tandai Selesai</button>' : '<button class="btn sm" data-pc="reopen">Buka lagi</button>') +
          '<button class="btn sm danger" data-pc="delete">Hapus</button>' : '') + '</div>' +
        (cut ? '<div class="pc-warn">⚠ <b>' + cut + ' KIMAP di daftar ini terpotong 10 karakter</b>, sehingga Qty SAP-nya tidak terbaca dan material yang berbeda bisa tergabung. <label class="btn sm">Perbaiki dari Excel<input type="file" id="pcFix" accept=".xlsx,.xls,.xlsm" hidden></label></div>' : '') +
        '<div class="pc-save" id="pcSave">' + saveText() + '</div>' +
        (sap ? '<div class="small muted pc-sapinfo" id="pcSap">' + sapInfo() + '</div><div class="small pc-sapinfo" id="pcNilai">' + nilaiTxt(k) + '</div>' : '') +
        (ed ? '<div class="pc-legend small muted">Kondisi: ' + Object.keys(KOND).map(function (l) { return '<b>' + l + '</b> ' + KOND[l]; }).join(' · ') + '</div>' : '') +
        '</div>' +
        '<div class="card pc-card" style="margin-top:14px"><div class="table-wrap tall pc-wrap"><table class="grid pc-table' + (ed ? ' pc-ed' : '') + (sap ? ' pc-sapv' : '') + '"><thead><tr><th class="c">No</th><th>Material</th>' +
        (sap ? (c.qdoc ? '<th class="num">Qty SAP</th>' : '') + (c.ba ? '<th class="num pc-hlh">Hilang (BA)</th>' : '') + '<th class="num">' + dLbl() + '</th>' : '') + '<th class="num">' + qLbl() + ' *</th><th>Kondisi *</th><th>Storage Bin</th><th>Keterangan</th><th class="c">Foto</th>' + (sap ? '<th class="num">Selisih</th>' : '') + '<th>Diisi</th></tr></thead>' +
        '<tbody id="pcBody">' + rowsHtml() + '</tbody></table></div></div>';
      bindCheck();
    }
    function shownItems() {
      var q = P.q.trim().toUpperCase();
      return P.cur.items.map(function (x, i) { return { x: x, i: i }; }).filter(function (o) {
        var x = o.x, qv = val(x, 'q'), filled = qv != null;
        if (P.filt === 'Belum dihitung' && filled) return false;
        if (P.filt === 'Sudah dihitung' && !filled) return false;
        if ((P.filt === TOT || P.filt === KUR || P.filt === LEB) && kindOf(x, qv) !== 'sel') return false;
        if (P.filt === KUR && qv > refOf(x)) return false;
        if (P.filt === LEB && qv < refOf(x)) return false;
        if (P.filt === SAMA && kindOf(x, qv) !== 'sapok') return false;
        if (P.filt === BAK && !hlOf(x)) return false;
        var k = kiOf(x);
        return !q || [x.m, x.c, x.cls, partsText(x), x.d, k.mo, k.mn, k.dO, k.dN, x.bin, x.sloc, val(x, 'nb'), val(x, 'ket')].join(' ').toUpperCase().indexOf(q) >= 0;
      });
    }
    function infoHtml(x) {
      var chips = [];
      if (x.u) chips.push('<span>UoM <b>' + esc(x.u) + '</b></span>');
      if (x.add) chips.push('<span class="pc-add">Tambahan' + (P.cur.qdoc ? ' · tidak ada di Doc' : '') + (x.addBy ? ' · ' + esc(x.addBy) : '') + '</span>');
      if (x.parts && seesSap()) chips.push('<span>Doc <b>' + esc(partsText(x)) + '</b></span>');
      if (x.price != null) chips.push('<span>Harga' + (x.parts ? ' rata²' : '') + ' <b>' + money(x.price) + '</b></span>');
      else if (x.pIdr != null) chips.push('<span>Harga SAP <b>' + rp(x.pIdr) + '</b></span>');
      if (x.aging) chips.push('<span>Aging <b>' + esc(x.aging) + '</b></span>');
      if (x.vt) chips.push('<span>Val. <b>' + esc(x.vt) + '</b></span>');
      if (x.bin || x.sloc) chips.push('<span>Bin <b>' + esc(x.bin || x.sloc) + '</b></span>');
      chips.push('<span class="pc-out" data-out="' + esc(codeOf(x)) + '">Keluar terakhir <b>' + esc(outText(codeOf(x))) + '</b></span>');
      return '<div class="pc-info">' + chips.join('') + '</div>';
    }
    function kondHtml(x, ed) {
      var k = kv(x), zero = val(x, 'q') === 0;
      if (!ed) return k ? '<span class="pc-kb on" title="' + esc(KONDL[k] || '') + '">' + esc(k) + '</span>' : '<span class="muted">—</span>';
      return '<div class="pc-k' + (zero ? ' pc-k-off' : '') + '" role="radiogroup">' + 'ABCDE'.split('').map(function (l) {
        return '<button type="button" class="pc-kb' + (k === l ? ' on' : '') + '" data-pck="' + esc(x.m) + '" data-v="' + l + '"' + (zero ? ' disabled' : '') + ' title="' + l + ' — ' + esc(KONDL[l]) + '" aria-pressed="' + (k === l) + '">' + l + '<small>' + KSHORT[l] + '</small></button>';
      }).join('') + '</div>' + (zero ? '<div class="pc-k-note">Qty 0 — kondisi dikosongkan</div>' : '');
    }
    // ---------- Foto material (opsional) ----------
    // 1 foto per KIMAP, dikompres di HP sebelum dikirim (±50–120 KB) & disimpan terenkripsi, satu file per foto.
    // Terkunci bila Qty Aktual kosong / 0 — terbuka lagi setelah diisi > 0.
    function fotoPath(id, m, stamp) { return 'data/pcf/' + id + '/' + String(m).replace(/[^A-Z0-9_-]/gi, '_') + '_' + stamp + '.js'; }
    // KIMAP yang dikoreksi: file fotonya tetap memakai nama lama (x.fm)
    function fotoOf(x) { return fotoPath(P.cur.id, x.fm || x.m, x.f); }
    function fotoLain(x) { var p = fotoOf(x); return P.cur.items.some(function (y) { return y !== x && y.f && fotoOf(y) === p; }); } // file foto dipakai baris lain juga
    function fotoHtml(x, ed) {
      var busy = P.fbusy[x.m], q = val(x, 'q'), open = q != null && q > 0;
      if (busy) return '<span class="pc-f-busy">' + esc(busy) + '</span>';
      if (x.f) {
        var path = fotoOf(x), src = P.fotos[path];
        if (!src) loadFoto(path, x.m);
        return '<div class="pc-foto">' + (src ? '<img src="' + src + '" alt="Foto ' + esc(x.m) + '" data-pcfv="' + esc(x.m) + '" title="Klik untuk memperbesar">' : '<span class="pc-f-load">📷 memuat…</span>') +
          (ed ? '<button type="button" class="icon-btn pc-f-del" data-pcfd="' + esc(x.m) + '" title="Hapus foto">✕</button>' : '') + '</div>' +
          (ed && open ? '<label class="pc-f-re">ganti foto<input type="file" accept="image/*" data-pcfoto="' + esc(x.m) + '" hidden></label>' : '');
      }
      if (!ed) return '<span class="muted">—</span>';
      if (!open) return '<span class="btn sm pc-f-btn pc-f-lock" title="Isi Qty Aktual lebih dari 0 untuk menambah foto">🔒 Foto</span>';
      return '<label class="btn sm pc-f-btn" title="Ambil foto / pilih dari galeri (opsional)">📷 Foto<input type="file" accept="image/*" data-pcfoto="' + esc(x.m) + '" hidden></label>';
    }
    function setFotoCell(m) { var x = findItem(m); if (x) refreshRow(x); }
    async function loadFoto(path, m) {
      if (P.fload[path]) return;
      P.fload[path] = 1;
      try {
        var src = root.Store ? await root.Store.get('pcf:' + path).catch(function () { return null; }) : null;
        if (!src) {
          var text = null;
          // file foto tidak pernah berubah (nama file memuat cap waktu) -> boleh dari cache browser
          var r = await fetch(path, { cache: 'force-cache' }).catch(function () { return null; });
          if (r && r.ok) text = await r.text();
          else if (ctx.hasToken()) text = await pass().readText(path); // baru diunggah, website belum tayang
          var d = text ? await ctx.decryptText(text) : null;
          src = d && d.img;
          if (src && root.Store) root.Store.set('pcf:' + path, src).catch(function () {});
        }
        if (src) { P.fotos[path] = src; if (P.cur) P.cur.items.forEach(function (y) { if (y.m === m || (y.f && fotoOf(y) === path)) setFotoCell(y.m); }); }
      } catch (e) { /* abaikan — dicoba lagi saat tampil ulang */ }
      finally { if (!P.fotos[path]) setTimeout(function () { delete P.fload[path]; }, 20000); }
    }
    function compressFoto(file) {
      return new Promise(function (res, rej) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () {
          URL.revokeObjectURL(url);
          // sisi terpanjang 900 px, JPEG 0,6; bila masih besar diperkecil lagi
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
    async function uploadFoto(m, file) {
      var x = findItem(m), id = P.cur && P.cur.id;
      if (!x || !editable()) return;
      if (!(val(x, 'q') > 0)) { toast('Isi Qty Aktual lebih dari 0 dulu untuk menambah foto', true); return; }
      P.fbusy[m] = 'Mengompres…'; setFotoCell(m);
      try {
        var img = await compressFoto(file), stamp = Date.now().toString(36), path = fotoPath(id, m, stamp), old = x.f && !fotoLain(x) ? fotoOf(x) : null;
        P.fbusy[m] = 'Mengunggah ' + Math.round(img.length * 0.75 / 1024) + ' KB…'; setFotoCell(m);
        var specs = [
          { path: path, varName: 'MW_PCF', note: 'Foto Physical Check', mutate: function () { return { m: m, img: img, by: me(), at: new Date().toISOString() }; } },
          { path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function (cur) {
            if (!cur) throw new Error('Physical Check sudah dihapus');
            cur.items.forEach(function (it) { if (it.m === m) { it.f = stamp; delete it.fm; } });
            return cur;
          } }
        ];
        if (old) specs.push({ path: old, del: true });
        var out = await pass().atomicMulti(specs, 'Physical Check: foto ' + m + ' "' + P.cur.meta.title + '" (' + me() + ')');
        P.fotos[path] = img;
        if (root.Store) root.Store.set('pcf:' + path, img).catch(function () {});
        if (P.cur && P.cur.id === id) {
          var fresh = out[itemsPath(id)];
          if (fresh) mergeRemote(fresh.items); else { x.f = stamp; delete x.fm; }
        }
        toast('Foto ' + m + ' tersimpan');
      } catch (e) { toast('Foto gagal disimpan: ' + e.message, true); }
      finally { delete P.fbusy[m]; setFotoCell(m); }
    }
    async function deleteFoto(m) {
      var x = findItem(m), id = P.cur && P.cur.id;
      if (!x || !x.f || !editable()) return;
      if (!confirm('Hapus foto ' + m + '?')) return;
      var path = fotoOf(x), stamp = x.f;
      P.fbusy[m] = 'Menghapus…'; setFotoCell(m);
      try {
        var out = await pass().atomicMulti((fotoLain(x) ? [] : [{ path: path, del: true }]).concat([
          { path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function (cur) {
            if (!cur) throw new Error('Physical Check sudah dihapus');
            cur.items.forEach(function (it) { if (it.m === m && it.f === stamp) { delete it.f; delete it.fm; } });
            return cur;
          } }
        ]), 'Physical Check: hapus foto ' + m + ' (' + me() + ')');
        delete P.fotos[path];
        if (P.cur && P.cur.id === id && out[itemsPath(id)]) mergeRemote(out[itemsPath(id)].items);
      } catch (e) { toast('Gagal menghapus foto: ' + e.message, true); }
      finally { delete P.fbusy[m]; setFotoCell(m); }
    }
    function viewFoto(m) {
      var x = findItem(m); if (!x || !x.f) return;
      var src = P.fotos[fotoOf(x)]; if (!src) return;
      var ov = document.createElement('div');
      ov.className = 'pc-f-ov';
      ov.innerHTML = '<figure><img src="' + src + '" alt="Foto ' + esc(m) + '"><figcaption>' + esc(m) + ' — ' + esc(dsc(x)) + '</figcaption></figure>';
      ov.addEventListener('click', function () { ov.remove(); });
      document.body.appendChild(ov);
    }

    // ---------- Scan QR label KIMAP ----------
    // Kamera HP membaca QR di label (isi QR boleh KIMAP saja atau teks lengkap "deskripsi + KIMAP + bin").
    // KIMAP lama / baru sama-sama dikenali (padanan migrasi). Setelah terbaca -> form isian cepat:
    // Qty Aktual + Kondisi (+ keterangan). Qty 0 = Hilang, kondisi tidak perlu diisi.
    var SC = null;
    function loadJsQR() {
      if (root.jsQR) return Promise.resolve(root.jsQR);
      return new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = 'vendor/jsQR.js';
        s.onload = function () { root.jsQR ? resolve(root.jsQR) : reject(new Error('Pembaca QR gagal dimuat')); };
        s.onerror = function () { reject(new Error('Pembaca QR gagal dimuat — cek koneksi')); };
        document.head.appendChild(s);
      });
    }
    async function nativeDetector() {
      try {
        if (!('BarcodeDetector' in root)) return null;
        var f = await root.BarcodeDetector.getSupportedFormats();
        return f.indexOf('qr_code') >= 0 ? new root.BarcodeDetector({ formats: ['qr_code'] }) : null;
      } catch (e) { return null; }
    }
    // baca QR dari video / gambar; kembalikan teks atau null
    async function decodeFrom(src, w, h, thorough) {
      if (SC && SC.det) {
        try { var r = await SC.det.detect(src); if (r && r.length) return r[0].rawValue || ''; } catch (e) { /* lanjut ke jsQR */ }
        if (!thorough) return null;
      }
      var jsQR = root.jsQR || await loadJsQR();
      var cv = (SC && SC.cv) || document.createElement('canvas'); if (SC) SC.cv = cv;
      function at(sx, sy, sw, sh, max, inv) {
        var sc = Math.min(1, max / Math.max(sw, sh)), cw = Math.max(1, Math.round(sw * sc)), ch = Math.max(1, Math.round(sh * sc));
        cv.width = cw; cv.height = ch;
        var g = cv.getContext('2d', { willReadFrequently: true });
        g.drawImage(src, sx, sy, sw, sh, 0, 0, cw, ch);
        var r = jsQR(g.getImageData(0, 0, cw, ch).data, cw, ch, { inversionAttempts: inv });
        return r && r.data ? r.data : null;
      }
      // jsQR peka ukuran: kamera = ganti-ganti skala tiap frame; foto = coba beberapa skala & potongan
      if (!thorough) { var SZ = [720, 960, 560]; SC.k = ((SC.k || 0) + 1) % SZ.length; return at(0, 0, w, h, SZ[SC.k], 'dontInvert'); }
      var tries = [[0, 0, w, h]], i, j, t;
      if (h > w * 1.15) tries.push([0, 0, w, h * 0.55], [0, h * 0.45, w, h * 0.55], [0, h * 0.25, w, h * 0.5]);
      else if (w > h * 1.15) tries.push([0, 0, w * 0.55, h], [w * 0.45, 0, w * 0.55, h], [w * 0.25, 0, w * 0.5, h]);
      var sizes = [1000, 800, 1400, 600, 1800];
      for (j = 0; j < sizes.length; j++) for (i = 0; i < tries.length; i++) {
        t = tries[i];
        var r = at(t[0], t[1], t[2], t[3], sizes[j], 'attemptBoth');
        if (r) return r;
      }
      return null;
    }
    // KIMAP dari teks QR: utamakan kode yang ada di daftar check ini (lama/baru), lalu kode yang dikenal di data SAP
    function itemFor(code) {
      if (!P.cur || !code) return null;
      var x = findItem(code);
      if (x) { var rs = rowsOf(codeOf(x)); return rs.filter(function (r) { return val(r, 'q') == null; })[0] || x; }
      var cf = S.idx && S.idx.codesOf;
      if (!cf) return null;
      var codes = cf(code);
      for (var i = 0; i < codes.length; i++) { x = findItem(codes[i]); if (x) return x; }
      return P.cur.items.filter(function (it) { return it.mo === code || it.mn === code || pernah(it, code) || cf(codeOf(it)).indexOf(code) >= 0; })[0] || null;
    }
    function codeFromText(text) {
      var toks = String(text || '').toUpperCase().split(/[^A-Z0-9]+/).filter(function (t) { return t.length >= 6; });
      var i, x;
      for (i = 0; i < toks.length; i++) { x = itemFor(toks[i]); if (x) return { code: toks[i], x: x }; }
      var mats = S.idx ? S.idx.mats : null;
      for (i = 0; i < toks.length; i++) if (mats && mats.has(toks[i])) return { code: toks[i], x: null };
      for (i = 0; i < toks.length; i++) if (OLD_RE.test(toks[i]) || NEW_RE.test(toks[i])) return { code: toks[i], x: null };
      return null;
    }
    function scanMsg(html, kind) {
      var el = SC && SC.ov.querySelector('.pc-scan-msg');
      if (el) { el.innerHTML = html; el.className = 'pc-scan-msg' + (kind ? ' ' + kind : ''); }
    }
    async function openScanner(skip) {
      if (!P.cur) return;
      closeScanner(); closeEntry();
      var ov = document.createElement('div');
      ov.className = 'pc-scan-ov';
      ov.innerHTML = '<div class="pc-scan-box" role="dialog" aria-label="Scan QR KIMAP">' +
        '<div class="pc-scan-head"><b>' + QR_ICO + ' Scan QR KIMAP</b><button class="btn sm" data-sc="close" aria-label="Tutup">✕</button></div>' +
        '<div class="pc-scan-cam"><video playsinline muted autoplay></video><div class="pc-scan-frame"><i></i></div></div>' +
        '<div class="pc-scan-msg">Membuka kamera…</div>' +
        '<div class="pc-scan-alt"><label class="btn sm">Foto QR<input type="file" accept="image/*" capture="environment" hidden data-sc="file"></label>' +
        '<input class="input" id="pcScanCode" placeholder="atau ketik KIMAP" autocomplete="off"><button class="btn sm" data-sc="manual">Cari</button></div></div>';
      document.body.appendChild(ov);
      SC = { ov: ov, video: ov.querySelector('video'), on: true, stream: null, det: null, cv: null, t: null, skip: skip || null, skipUntil: Date.now() + 6000 };
      var me0 = SC;
      ov.addEventListener('click', function (e) {
        var b = e.target.closest('[data-sc]'); var a = b && b.getAttribute('data-sc');
        if (e.target === ov || a === 'close') closeScanner();
        else if (a === 'manual') manualCode();
        else if (a === 'again') { SC.skip = null; resumeScan(); }
        else if (a === 'add') addFromScan(b.getAttribute('data-code'));
        else if (a === 'pick') onScan(b.getAttribute('data-code'));
      });
      ov.querySelector('[data-sc="file"]').addEventListener('change', function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) scanFile(f); });
      ov.querySelector('#pcScanCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); manualCode(); } });
      SC.det = await nativeDetector();
      if (!SC.det) loadJsQR().catch(function (e) { scanMsg(esc(e.message), 'bad'); });
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nosupport');
        var st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (SC !== me0 || !SC.on) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
        SC.stream = st; SC.video.srcObject = st;
        await SC.video.play().catch(function () {});
        scanMsg('Arahkan kamera ke QR pada label KIMAP');
        tick();
      } catch (e) {
        if (SC !== me0) return;
        ov.querySelector('.pc-scan-cam').classList.add('off');
        scanMsg('Kamera tidak bisa dibuka' + (e && e.name === 'NotAllowedError' ? ' (izin kamera ditolak — izinkan kamera untuk website ini di pengaturan browser)' : '') +
          '. Pakai <b>Foto QR</b> atau ketik KIMAP di bawah.', 'warn');
      }
    }
    function tick() {
      if (!SC || !SC.on) return;
      var v = SC.video, me0 = SC;
      var go = function () { if (SC === me0 && SC.on) SC.t = setTimeout(tick, 200); };
      if (v.readyState < 2 || !v.videoWidth) { go(); return; }
      decodeFrom(v, v.videoWidth, v.videoHeight, false).then(function (txt) {
        if (SC !== me0 || !SC.on) return;
        // label yang baru saja disimpan masih di depan kamera -> abaikan sebentar
        if (txt && SC.skip && Date.now() < SC.skipUntil) {
          var h = codeFromText(txt);
          if (h && h.x && h.x.m === SC.skip) { scanMsg('<b>' + esc(SC.skip) + '</b> baru saja disimpan — arahkan ke label KIMAP berikutnya.'); go(); return; }
        }
        if (txt) onScan(txt); else go();
      }, go);
    }
    function scanFile(file) {
      if (!SC) return;
      scanMsg('Membaca QR dari foto…');
      var url = URL.createObjectURL(file), im = new Image(), me0 = SC;
      im.onload = function () {
        decodeFrom(im, im.naturalWidth, im.naturalHeight, true).then(function (txt) {
          URL.revokeObjectURL(url);
          if (SC !== me0) return;
          if (txt) onScan(txt); else scanMsg('QR tidak terbaca di foto. Coba lebih dekat, fokus, dan tidak silau.', 'warn');
        }, function (e) { URL.revokeObjectURL(url); scanMsg(esc(e.message), 'bad'); });
      };
      im.onerror = function () { URL.revokeObjectURL(url); scanMsg('File bukan gambar.', 'bad'); };
      im.src = url;
    }
    function manualCode() {
      var inp = SC && SC.ov.querySelector('#pcScanCode'); if (!inp || !inp.value.trim()) return;
      onScan(inp.value);
    }
    function pauseCam() { if (SC) { SC.on = false; clearTimeout(SC.t); } }
    function resumeScan() {
      if (!SC) return;
      SC.ov.querySelector('.pc-scan-cam').classList.remove('hit');
      if (!SC.stream) { scanMsg('Pakai <b>Foto QR</b> atau ketik KIMAP di bawah.', 'warn'); return; }
      SC.on = true; scanMsg('Arahkan kamera ke QR pada label KIMAP'); tick();
    }
    function onScan(txt) {
      pauseCam();
      try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) { /* abaikan */ }
      var hit = codeFromText(txt);
      SC.ov.querySelector('.pc-scan-cam').classList.add('hit');
      if (!hit) {
        scanMsg('QR terbaca, tapi tidak berisi KIMAP:<br><code>' + esc(String(txt).slice(0, 120)) + '</code><div class="pc-scan-act"><button class="btn sm primary" data-sc="again">Scan lagi</button></div>', 'warn');
        return;
      }
      if (hit.x) { afterScan(hit, true); return; }
      var full = fullOf(hit.code);
      if (full.length) {
        scanMsg('<b>' + esc(hit.code) + '</b> terpotong 10 karakter. Pilih KIMAP yang sesuai dengan barangnya:<div class="pc-scan-act">' + full.slice(0, 8).map(function (m) {
          return '<button class="btn sm" data-sc="pick" data-code="' + esc(m) + '">' + esc(m + ' — ' + S.idx.mats.get(m).d) + '</button>';
        }).join('') + '<button class="btn sm primary" data-sc="again">Scan lagi</button></div>', 'warn');
        return;
      }
      var o = S.idx && S.idx.mats ? S.idx.mats.get(hit.code) : null, open = isOpen(P.cur.meta);
      scanMsg('<b>' + esc(hit.code) + '</b>' + (o && o.d ? ' — ' + esc(o.d) : '') + '<br>belum ada di daftar Physical Check ini.' +
        '<div class="pc-scan-act">' + (editable() ? '<button class="btn sm success" data-sc="add" data-code="' + esc(hit.code) + '">+ Tambahkan &amp; isi</button>' : '<span class="small muted">Physical Check sudah selesai / akun ini hanya melihat.</span>') +
        '<button class="btn sm primary" data-sc="again">Scan lagi</button></div>', 'warn');
    }
    function closeScanner() {
      if (!SC) return;
      SC.on = false; clearTimeout(SC.t);
      if (SC.stream) SC.stream.getTracks().forEach(function (t) { t.stop(); });
      SC.ov.remove(); SC = null;
    }
    // KIMAP hasil scan belum ada di daftar -> Owner/Co-Owner bisa langsung menambahkan
    async function addFromScan(code) {
      closeScanner();
      await addCodes(code);
      var x = itemFor(code);
      if (x) afterScan({ code: code, x: x }, true);
    }
    // hasil scan ditemukan -> form isian (penghitung) atau sorot barisnya (hanya lihat)
    function afterScan(hit, fromCam) {
      closeScanner();
      if (editable()) { openEntry(hit.x, hit.code, fromCam); return; }
      P.q = hit.x.m; P.filt = 'Semua';
      var qi = document.getElementById('pcQ'), fs = document.getElementById('pcFilt');
      if (qi) qi.value = P.q; if (fs) fs.value = 'Semua';
      document.getElementById('pcBody').innerHTML = rowsHtml();
      flashRow(hit.x.m);
    }
    function flashRow(m) {
      var tr = document.querySelector('#pcBody tr[data-m="' + cssq(m) + '"]');
      if (!tr) return;
      tr.scrollIntoView({ block: 'center', behavior: 'smooth' });
      tr.classList.remove('pc-flash'); void tr.offsetWidth; tr.classList.add('pc-flash');
    }
    var EN = null;
    function closeEntry() { if (EN) { EN.ov.remove(); EN = null; } }
    function openEntry(x, code, fromCam) {
      closeEntry();
      var q0 = val(x, 'q'), k0 = kv(x), ket0 = val(x, 'ket') || '', sap = seesSap();
      var chips = [];
      if (x.u) chips.push('UoM <b>' + esc(x.u) + '</b>');
      if (x.bin || x.sloc) chips.push('Bin <b>' + esc(val(x, 'nb') || x.bin || x.sloc) + '</b>');
      if (x.add) chips.push('<span style="color:var(--warn)">Tambahan' + (P.cur.qdoc ? ' · tidak ada di Doc' : '') + '</span>');
      // Qty SAP & Qty Doc tampil besar supaya terbaca di HP
      var kotak = !sap ? '' : (refOf(x) != null ? '<div><span>' + sLbl() + '</span><b>' + nf(refOf(x)) + '</b></div>' : '') +
        (hlOf(x) ? '<div class="pc-e-hl"><span>Hilang (BA)</span><b>' + nf(hlOf(x)) + '</b></div>' : '') +
        (P.cur.qdoc ? '<div><span>Qty Doc</span><b>' + nf(sapOf(x)) + '</b>' + (x.parts ? '<small>' + esc(partsText(x)) + '</small>' : '') + '</div>' : '');
      var ov = document.createElement('div');
      ov.className = 'pw-modal pc-entry';
      ov.innerHTML = '<div class="card card-pad" role="dialog" aria-label="Isi hasil hitung">' +
        '<div class="pc-e-top"><span class="badge ok">✓ ' + (fromCam ? 'QR terbaca' : 'KIMAP ditemukan') + '</span><span class="small muted">#' + (P.cur.items.indexOf(x) + 1) + ' dari ' + P.cur.items.length + '</span></div>' +
        '<div class="pc-e-desc">' + (dsc(x) ? esc(dsc(x)) : '<span class="muted">(tidak ada di data)</span>') + '</div>' +
        codesHtml(x, code) +
        (function () {
          var rs = rowsOf(codeOf(x)); if (rs.length < 2) return '';
          return '<div class="pc-e-rows"><span class="small muted">KIMAP ini ' + rs.length + ' baris di Doc — pilih baris:</span>' + rs.map(function (r) {
            var q = val(r, 'q');
            return '<button type="button" class="btn sm' + (r === x ? ' primary' : '') + '" data-pcer="' + esc(r.m) + '">' + esc((r.cls ? r.cls + ' · ' : '') + (r.rk || '').split('/')[0] + (seesSap() ? ' · Doc ' + nf(r.sap) : '')) + (q != null ? ' ✓' + nf(q) : '') + '</button>';
          }).join('') + '</div>';
        })() +
        (chips.length ? '<div class="pc-info">' + chips.map(function (c) { return '<span>' + c + '</span>'; }).join('') + '</div>' : '') +
        (kotak ? '<div class="pc-e-qty">' + kotak + '</div>' : '') +
        (q0 != null ? '<div class="pc-e-was">Sudah dihitung: <b>' + nf(q0) + '</b>' + (k0 ? ' · kondisi ' + esc(k0) : '') + (x.by ? ' · ' + esc(x.by) + ' ' + fmtTime(x.at) : '') + ' — simpan untuk memperbarui.</div>' : '') +
        '<label class="pc-e-l" for="pcEq">' + qLbl() + ' *</label>' +
        '<input class="input pc-e-q" id="pcEq" type="number" inputmode="decimal" step="any" min="0" placeholder="0" value="' + (q0 == null ? '' : esc(q0)) + '">' +
        '<label class="pc-e-l">Kondisi *</label><div id="pcEk"></div>' +
        '<label class="pc-e-l" for="pcEket">Keterangan</label><input class="input" id="pcEket" maxlength="200" placeholder="opsional" value="' + esc(ket0) + '">' +
        '<div class="pc-e-err" id="pcEerr"></div>' +
        '<div class="pc-e-btns"><button class="btn" data-pce="cancel">Batal</button><button class="btn" data-pce="save">Simpan</button><button class="btn primary" data-pce="next">' + QR_ICO + ' Simpan &amp; Scan berikutnya</button></div></div>';
      document.body.appendChild(ov);
      EN = { ov: ov, x: x, k: k0, autoKet: false };
      var qi = ov.querySelector('#pcEq'), ki = ov.querySelector('#pcEket');
      function qNum() { var v = qi.value.trim().replace(',', '.'); return v === '' || !isFinite(+v) ? null : +v; }
      function drawK() {
        var zero = qNum() === 0;
        ov.querySelector('#pcEk').innerHTML = '<div class="pc-k' + (zero ? ' pc-k-off' : '') + '" role="radiogroup">' + 'ABCDE'.split('').map(function (l) {
          var on = !zero && EN.k === l;
          return '<button type="button" class="pc-kb' + (on ? ' on' : '') + '" data-pcek="' + l + '"' + (zero ? ' disabled' : '') + ' title="' + l + ' — ' + esc(KONDL[l]) + '" aria-pressed="' + on + '">' + l + '<small>' + KSHORT[l] + '</small></button>';
        }).join('') + '</div>' + (zero ? '<div class="pc-k-note">Qty 0 = <b>Hilang</b> — kondisi tidak perlu diisi</div>' : '');
      }
      function onQty() {
        var zero = qNum() === 0;
        if (zero && !ki.value.trim()) { ki.value = 'Hilang'; EN.autoKet = true; }
        else if (!zero && EN.autoKet && ki.value === 'Hilang') { ki.value = ''; EN.autoKet = false; }
        ov.querySelector('#pcEerr').textContent = '';
        drawK();
      }
      drawK();
      qi.addEventListener('input', onQty);
      ki.addEventListener('input', function () { EN.autoKet = false; });
      qi.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (qNum() === 0) saveEntry(true); else { var b = ov.querySelector('.pc-kb'); if (b) b.focus(); } } });
      ov.addEventListener('click', function (e) {
        var kb = e.target.closest('[data-pcek]');
        if (kb && !kb.disabled) { EN.k = kb.getAttribute('data-pcek'); ov.querySelector('#pcEerr').textContent = ''; drawK(); return; }
        var rb = e.target.closest('[data-pcer]');
        if (rb) { var rx = findItem(rb.getAttribute('data-pcer')); if (rx && rx !== x) openEntry(rx, code, fromCam); return; }
        var b = e.target.closest('[data-pce]'), a = b && b.getAttribute('data-pce');
        if (e.target === ov || a === 'cancel') closeEntry();
        else if (a === 'save' || a === 'next') saveEntry(a === 'next');
      });
      setTimeout(function () { qi.focus(); qi.select(); }, 60);
      function saveEntry(next) {
        var err = ov.querySelector('#pcEerr'), q = qNum();
        if (q == null || q < 0) { err.textContent = 'Isi ' + qLbl() + ' (angka, 0 bila barang tidak ada / hilang).'; qi.focus(); return; }
        if (q !== 0 && !EN.k) { err.textContent = 'Pilih kondisi A–E.'; return; }
        if (!editable()) { err.textContent = 'Physical Check sudah dikunci.'; return; }
        if (ctx.notAuth && ctx.notAuth()) { err.textContent = ctx.notAuth(); toast(ctx.notAuth(), true); return; }
        var m = x.m, p = P.queue[m] || (P.queue[m] = {}), ket = ki.value.trim().slice(0, 200);
        p.q = q;
        if (q !== 0) p.k = EN.k;
        if (ket !== (val(x, 'ket') || '')) p.ket = ket;
        persistPending(); refreshRow(x); refreshProgress(); setSave(); schedule(400);
        toast(m + ' · Qty ' + nf(q) + (q === 0 ? ' (Hilang)' : ' · Kondisi ' + EN.k) + ' — disimpan');
        closeEntry();
        if (next) openScanner(m); else flashRow(m);
      }
    }

    function diffOf(x) { var q = val(x, 'q'), s = refOf(x); return q != null && s != null ? q - s : null; }
    function diffHtml(x) {
      var d = diffOf(x), h = hlOf(x), kd = kindOf(x), kc = function (t) { return '<div class="small muted">' + t + '</div>'; };
      if (d == null) return '<span class="muted">—</span>';
      if (kd === 'ba') return '<span class="badge ok" title="Qty PC kurang dari Qty SAP, dan kurangnya sudah tercatat hilang di berita acara. Bukan selisih.">' + SBA + '</span>' + kc(d + h === 0 ? 'SAP − Hilang = PC' : 'hilang ' + nf(h) + ', kurang ' + nf(-d));
      if (h && d < 0) { var s = sisaOf(x, val(x, 'q')); return '<b style="color:var(--bad)">Sisa ' + nf(s) + '</b>' + kc('setelah BA') + (x.price != null ? kc(money(s * x.price)) : ''); }
      if (h && d === 0 && val(x, 'q') > 0) return '<span class="badge warn" title="Di berita acara tercatat hilang, tetapi Qty PC sama dengan Qty SAP.">Cek: fisik ada</span>' + kc('di BA hilang ' + nf(h));
      if (kindOf(x) === 'sapok') { var dd = val(x, 'q') - sapOf(x); return '<span class="badge ro" title="Qty PC sama dengan Qty SAP, hanya beda dengan Qty Doc. Bukan selisih.">Sama SAP</span><div class="small muted">Doc ' + (dd > 0 ? '+' : '') + nf(dd) + '</div>'; }
      if (d === 0) return '<span class="badge ok">Match</span>';
      return '<b style="color:var(--bad)">' + (d > 0 ? '+' : '') + nf(d) + '</b>' + (x.price != null ? '<div class="small muted">' + money(d * x.price) + '</div>' : '') + (h ? kc('di BA hilang ' + nf(h)) : '');
    }
    function hlHtml(x) { var h = hlOf(x); return h ? '<b>' + nf(h) + '</b>' : '<span class="muted">—</span>'; }
    function byHtml(x) {
      if (P.queue[x.m]) return '<span style="color:var(--warn)">menyimpan…</span>';
      return x.by ? '<span class="pc-who">' + esc(x.by) + '</span><span class="pc-at">' + fmtTime(x.at) + '</span>' + (kaliUbah(x) ? '<button class="pc-rw" data-pc="riwayat" data-m="' + esc(x.m) + '" title="Lihat riwayat perubahan">Diubah ' + kaliUbah(x) + 'x</button>' : '') : '';
    }
    // ---------- riwayat perubahan: x.lg = [[waktu, akun, kolom, isi lama, isi baru], …] ----------
    var LG_MS = 120000; // koreksi oleh akun yang sama dalam 2 menit dianggap masih satu pengisian
    function kosong(v) { return v == null || v === '' ? null : v; }
    function catat(x, a, by, now) {
      var lg = (x.lg || []).slice(), t = Date.parse(now);
      if (!lg.length && (a.q == null || (a.fa && a.fb === by && t - Date.parse(a.fa) < LG_MS))) return; // pengisian pertama
      FIELDS.forEach(function (f) {
        var o = kosong(a[f]), n = kosong(x[f]);
        if (o === n || (f === 'k' && n == null && x.q === 0)) return; // kondisi kosong sendiri saat qty 0
        var i = lg.length - 1; while (i >= 0 && lg[i][2] !== f) i--;
        if (i >= 0 && lg[i][1] === by && t - Date.parse(lg[i][0]) < LG_MS) {
          o = lg[i][3]; lg.splice(i, 1);
          if (o === n) return;
        }
        lg.push([now, by, f, o, n]);
      });
      if (lg.length) x.lg = lg; else delete x.lg;
    }
    function kaliUbah(x) { return uniq((x.lg || []).map(function (r) { return r[0]; })).length; }
    function riwayat(items) {
      var R = [];
      items.forEach(function (x) { (x.lg || []).forEach(function (r) { R.push({ x: x, at: r[0], by: r[1], f: r[2], a: r[3], b: r[4] }); }); });
      return R.sort(function (p, q) { return p.at < q.at ? 1 : p.at > q.at ? -1 : 0; });
    }
    function lgNama(f) { return f === 'q' ? qLbl() : { k: 'Kondisi', nb: 'Storage Bin', ket: 'Keterangan' }[f] || f; }
    function lgIsi(f, v) { return v == null ? 'kosong' : f === 'q' ? nf(v) : String(v); }
    function openRiw(m) {
      var x = m && P.cur.items.filter(function (i) { return i.m === m; })[0], R = riwayat(x ? [x] : P.cur.items), ov = document.createElement('div'), MAX = 300;
      ov.className = 'pw-modal pc-entry pc-riw';
      ov.innerHTML = '<div class="card card-pad" role="dialog" aria-label="Riwayat perubahan"><div class="toolbar"><h3 style="margin:0;flex:1">Riwayat perubahan</h3><button class="btn sm" data-riw="tutup">Tutup</button></div>' +
        (x ? '<div class="pc-riw-m"><div class="mat-desc">' + esc(dsc(x)) + '</div>' + codesHtml(x) + '</div>'
          : '<p class="small muted">Setiap isian yang diubah setelah pertama kali dihitung, yang terbaru di atas.</p><input class="input" id="pcRiwQ" placeholder="Cari KIMAP, deskripsi, atau nama akun…">') +
        '<div class="small muted" id="pcRiwN"></div><div id="pcRiwL"></div></div>';
      document.body.appendChild(ov);
      function isi(q) {
        q = (q || '').trim().toLowerCase();
        var L = q ? R.filter(function (r) { return [r.x.m, r.x.mo, r.x.mn, dsc(r.x), r.by].join(' ').toLowerCase().indexOf(q) >= 0; }) : R;
        if (!x) ov.querySelector('#pcRiwN').textContent = nf(L.length) + ' perubahan pada ' + nf(uniq(L.map(function (r) { return r.x.m; })).length) + ' material' + (L.length > MAX ? ', tampil ' + MAX + ' terbaru. Cari untuk melihat yang lain.' : '');
        ov.querySelector('#pcRiwL').innerHTML = (L.length ? L.slice(0, MAX).map(function (r) {
          return '<div class="pc-riw-r">' + (x ? '' : '<div class="mat-desc">' + esc(dsc(r.x)) + '</div><div class="small muted">' + esc(codeOf(r.x)) + '</div>') +
            '<div><span class="muted">' + esc(lgNama(r.f)) + ':</span> <s>' + esc(lgIsi(r.f, r.a)) + '</s> menjadi <b>' + esc(lgIsi(r.f, r.b)) + '</b></div>' +
            '<div class="small muted">' + esc(r.by) + ' · ' + fmtTime(r.at) + '</div></div>';
        }).join('') : '<div class="muted center" style="padding:18px">' + (q ? 'Tidak ada yang cocok.' : 'Belum ada perubahan yang tercatat.') + '</div>') +
          (x && x.fa ? '<div class="pc-riw-r small muted">Pertama dihitung: ' + esc(x.fb || '') + ' · ' + fmtTime(x.fa) + '</div>' : '');
      }
      isi('');
      var qi = ov.querySelector('#pcRiwQ'); if (qi) qi.addEventListener('input', function () { isi(qi.value); });
      ov.addEventListener('click', function (e) { if (e.target === ov || e.target.closest('[data-riw]')) ov.remove(); });
    }
    function rowHtml(o) {
      var x = o.x, ed = editable(), sap = seesSap(), q = val(x, 'q');
      var miss = ed && needK(x);
      return '<tr data-m="' + esc(x.m) + '" class="' + (q != null ? 'pc-filled' : '') + (miss ? ' pc-miss' : '') + '"><td class="c muted pc-no">' + (o.i + 1) + '</td>' +
        '<td class="pc-mat"><div class="mat-desc">' + (dsc(x) ? esc(dsc(x)) : '<span class="muted">(tidak ada di data)</span>') + '</div>' + codesHtml(x) + infoHtml(x) + '</td>' +
        (sap ? (P.cur.qdoc ? '<td class="num pc-sw" data-label="Qty SAP"><b>' + nf(swOf(x)) + '</b></td>' : '') + (P.cur.ba ? '<td class="num pc-hl' + (hlOf(x) ? '' : ' pc-hl0') + '" data-label="Hilang (BA)">' + hlHtml(x) + '</td>' : '') + '<td class="num pc-sap" data-label="' + dLbl() + '"><b>' + nf(sapOf(x)) + '</b></td>' : '') +
        '<td class="num pc-qc" data-label="' + qLbl() + '">' + (ed ? '<input class="input pc-q" type="number" inputmode="decimal" step="any" min="0" data-pcf="q" data-m="' + esc(x.m) + '" value="' + (q == null ? '' : esc(q)) + '" placeholder="qty">' : '<b>' + nf(q) + '</b>') + '</td>' +
        '<td class="pc-kc" data-label="Kondisi" data-kc="' + esc(x.m) + '">' + kondHtml(x, ed) + '</td>' +
        '<td class="pc-bc" data-label="Storage Bin">' + (ed ? '<input class="input pc-t" data-pcf="nb" data-m="' + esc(x.m) + '" value="' + esc(val(x, 'nb') || '') + '" placeholder="' + esc(x.bin ? 'bin baru (opsional)' : 'opsional') + '">' : esc(val(x, 'nb') || '')) + '</td>' +
        '<td class="pc-tc" data-label="Keterangan">' + (ed ? '<input class="input pc-t" data-pcf="ket" data-m="' + esc(x.m) + '" value="' + esc(val(x, 'ket') || '') + '" placeholder="opsional">' : esc(val(x, 'ket') || '')) + '</td>' +
        '<td class="pc-fc" data-label="Foto (opsional)" data-fc="' + esc(x.m) + '">' + fotoHtml(x, ed) + '</td>' +
        (sap ? '<td class="num pc-dc" data-label="Selisih" data-diff="' + esc(x.m) + '">' + diffHtml(x) + '</td>' : '') +
        '<td class="small muted pc-by" data-by="' + esc(x.m) + '">' + byHtml(x) + '</td></tr>';
    }
    function rowsHtml() {
      var rows = shownItems(), cols = seesSap() ? (P.cur.qdoc ? 11 : 10) + (P.cur.ba ? 1 : 0) : 8;
      if (!rows.length) return '<tr><td colspan="' + cols + '" class="muted center" style="padding:20px">Tidak ada KIMAP.</td></tr>';
      return rows.map(rowHtml).join('');
    }
    function refreshOut() { document.querySelectorAll('[data-out]').forEach(function (el) { var b = el.querySelector('b'); if (b) b.textContent = outText(el.getAttribute('data-out')); }); }
    // perbarui satu baris tanpa mengganggu kolom yang sedang diketik
    function refreshRow(x) {
      var tr = document.querySelector('#pcBody tr[data-m="' + cssq(x.m) + '"]');
      if (!tr) return;
      var ed = editable(), act = document.activeElement;
      FIELDS.forEach(function (f) {
        if (f === 'k') return;
        var inp = tr.querySelector('[data-pcf="' + f + '"]');
        if (inp && inp !== act && !(P.queue[x.m] && has(P.queue[x.m], f))) { var v = x[f]; inp.value = v == null ? '' : v; }
      });
      var kc = tr.querySelector('[data-kc]'); if (kc) kc.innerHTML = kondHtml(x, ed);
      var fc = tr.querySelector('[data-fc]'); if (fc) { var fh = fotoHtml(x, ed); if (fc.getAttribute('data-fh') !== fh) { fc.innerHTML = fh; fc.setAttribute('data-fh', fh); } }
      var by = tr.querySelector('[data-by]'); if (by) by.innerHTML = byHtml(x);
      var sw = tr.querySelector('.pc-sw b'); if (sw) sw.textContent = nf(swOf(x));
      var sp = tr.querySelector('.pc-sap b'); if (sp) sp.textContent = nf(sapOf(x));
      var df = tr.querySelector('[data-diff]'); if (df) df.innerHTML = diffHtml(x);
      var q = val(x, 'q');
      tr.classList.toggle('pc-filled', q != null);
      tr.classList.toggle('pc-miss', ed && needK(x));
    }
    function refreshProgress() {
      var k = counts(), d = document.getElementById('pcDone'), b = document.getElementById('pcBar'), s = document.getElementById('pcSel');
      if (d) d.textContent = k.done;
      if (s) s.textContent = k.sel;
      var fo = document.getElementById('pcFilt'); if (fo) filts(k).forEach(function (t, i) { if (fo.options[i]) fo.options[i].textContent = filtTxt(t); });
      var ni = document.getElementById('pcNilai'); if (ni) ni.innerHTML = nilaiTxt(k);
      var so = document.getElementById('pcSok'); if (so) so.textContent = k.sok;
      var sb = document.getElementById('pcSba'); if (sb) sb.textContent = k.sba;
      if (b) b.style.width = (k.n ? Math.round(k.done / k.n * 100) : 0) + '%';
    }
    function bindCheck() {
      var qi = document.getElementById('pcQ');
      if (qi) qi.addEventListener('input', function () { P.q = qi.value; document.getElementById('pcBody').innerHTML = rowsHtml(); });
      // scanner QR model "keyboard" (ketik otomatis + Enter) / ketik KIMAP lalu Enter -> langsung form isian
      if (qi) qi.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter') return;
        var hit = codeFromText(qi.value); if (!hit || !hit.x) return;
        e.preventDefault(); qi.value = ''; P.q = ''; document.getElementById('pcBody').innerHTML = rowsHtml();
        afterScan(hit, false);
      });
      var fs = document.getElementById('pcFilt');
      if (fs) fs.addEventListener('change', function () { P.filt = fs.value; document.getElementById('pcBody').innerHTML = rowsHtml(); refreshProgress(); });
      var dsel = document.getElementById('pcDsel');
      if (dsel) dsel.addEventListener('change', function () { try { localStorage.setItem('mw-pc-desc-' + P.cur.id, dsel.value); } catch (e) {} document.getElementById('pcBody').innerHTML = rowsHtml(); });
      var fx = document.getElementById('pcFix');
      if (fx) fx.addEventListener('change', function () { var f = fx.files && fx.files[0]; fx.value = ''; if (f) readFix(f); });
      var body = document.getElementById('pcBody');
      body.addEventListener('input', function (e) {
        var t = e.target; if (!t.matches || !t.matches('[data-pcf]')) return;
        var m = t.getAttribute('data-m'), f = t.getAttribute('data-pcf'), v = t.value;
        if (f === 'q') { v = v.trim().replace(',', '.'); if (v !== '' && !isFinite(+v)) return; v = v === '' ? null : +v; }
        else v = v.slice(0, 200);
        enqueue(m, f, v, f === 'q' ? 1500 : 2500);
      });
      body.addEventListener('change', function (e) {
        if (e.target.matches && e.target.matches('[data-pcfoto]')) { var fl = e.target.files && e.target.files[0], fm = e.target.getAttribute('data-pcfoto'); e.target.value = ''; if (fl) uploadFoto(fm, fl); return; }
        if (e.target.matches && e.target.matches('[data-pcf]')) schedule(300);
      });
      body.addEventListener('click', function (e) {
        var fv = e.target.closest('[data-pcfv]'); if (fv) { viewFoto(fv.getAttribute('data-pcfv')); return; }
        var fd = e.target.closest('[data-pcfd]'); if (fd) { deleteFoto(fd.getAttribute('data-pcfd')); return; }
        var b = e.target.closest('[data-pck]'); if (!b) return;
        var m = b.getAttribute('data-pck'), l = b.getAttribute('data-v'), x = findItem(m);
        if (!x || b.disabled || val(x, 'q') === 0 || val(x, 'k') === l) return;
        enqueue(m, 'k', l, 400);
      });
      // Enter di Qty Aktual = lanjut ke Qty baris berikutnya (input cepat)
      body.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || !e.target.matches('[data-pcf]')) return;
        e.preventDefault();
        var all = Array.prototype.slice.call(body.querySelectorAll('[data-pcf="q"]'));
        var tr = e.target.closest('tr'), i = all.indexOf(tr.querySelector('[data-pcf="q"]'));
        if (all[i + 1]) { all[i + 1].focus(); all[i + 1].select(); }
        schedule(300);
      });
    }

    // ---------- simpan otomatis ----------
    function pendKey(id) { return 'mw-pc-pending:' + id; }
    function persistPending() {
      if (!P.qid) return;
      try { if (Object.keys(P.queue).length) localStorage.setItem(pendKey(P.qid), JSON.stringify(P.queue)); else localStorage.removeItem(pendKey(P.qid)); } catch (e) { /* abaikan */ }
    }
    function restorePending(id) {
      if (P.qid === id && Object.keys(P.queue).length) return; // antrian check ini masih di memori
      P.queue = {}; P.qid = id; P.err = null;
      try {
        var q = JSON.parse(localStorage.getItem(pendKey(id)) || 'null');
        if (q && Object.keys(q).length && isOpen(P.cur.meta) && canInput()) {
          Object.keys(q).forEach(function (m) { if (typeof q[m] !== 'object' || q[m] === null) q[m] = { q: q[m] }; }); // format lama
          P.queue = q; schedule(800);
        }
      } catch (e) { /* abaikan */ }
    }
    function enqueue(m, f, v, delay) {
      if (ctx.notAuth && ctx.notAuth()) { toast(ctx.notAuth(), true); var x0 = findItem(m); if (x0) refreshRow(x0); return; }
      (P.queue[m] || (P.queue[m] = {}))[f] = v;
      persistPending();
      var x = findItem(m);
      if (x) refreshRow(x);
      refreshProgress(); setSave();
      schedule(delay);
    }
    function schedule(ms) {
      clearTimeout(P.timer);
      if (!Object.keys(P.queue).length) return;
      P.timer = setTimeout(flush, ms);
    }
    function saveText() {
      var n = Object.keys(P.queue).length;
      if (!editable()) return P.cur && !isOpen(P.cur.meta) ? 'Physical Check sudah selesai — isian dikunci' + (canManage() ? ' (klik Buka lagi untuk mengubah)' : '') + '.' : '<span class="dot on"></span> Live — tampilan ikut berubah saat rekan mengisi.';
      if (P.saving) return '<span class="dot on" style="background:var(--warn)"></span> Menyimpan ' + n + ' baris…';
      if (P.err) return '<span style="color:var(--bad)">Belum tersimpan (' + esc(P.err) + ') — dicoba lagi otomatis…</span>';
      if (n) return '<span class="dot" style="background:var(--warn)"></span> ' + n + ' baris akan tersimpan otomatis…';
      return '<span class="dot on"></span> Tersimpan otomatis & live di semua perangkat' + (P.savedAt ? ' · ' + fmtTime(P.savedAt) : '') + '. Enter = baris berikutnya.';
    }
    function setSave() { var el = document.getElementById('pcSave'); if (el) el.innerHTML = saveText(); }
    async function flush() {
      if (P.saving) return;
      var id = P.qid, batch = JSON.parse(JSON.stringify(P.queue)), keys = Object.keys(batch);
      if (!keys.length || !id) return;
      P.saving = true; P.err = null; setSave();
      var m0 = P.idx && P.idx.list.filter(function (c) { return c.id === id; })[0];
      var now = new Date().toISOString(), day = today(), title = m0 ? m0.title : id, by = me(), done = 0, items = null;
      try {
        var out = await pass().atomicMulti([
          { path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function (cur) {
            if (!cur) throw new Error('Physical Check sudah dihapus');
            cur.items.forEach(function (x) {
              var key = has(batch, x.m) ? x.m : (x.o || []).filter(function (m) { return has(batch, m); })[0], p = key && batch[key]; if (!p) return; // x.o: isian dari HP yang belum memuat ulang
              var lama = Object.assign({}, x);
              Object.keys(p).forEach(function (f) { if (FIELDS.indexOf(f) >= 0) x[f] = p[f]; });
              if (x.q === 0) x.k = null;
              catat(x, lama, by, now);
              x.by = by; x.at = now;
              // waktu & akun pertama kali dihitung (untuk Analisa jam/hari) — tidak berubah saat dikoreksi
              if (x.q == null) { delete x.fa; delete x.fb; } else if (!x.fa) { x.fa = now; x.fb = by; }
            });
            done = cur.items.filter(function (x) { return x.q != null; }).length;
            items = cur.items;
            return cur;
          } },
          { path: IDX, varName: 'MW_PC', note: 'Physical Check — daftar', mutate: function (cur) {
            cur = cur || emptyIdx(); if (!cur.last) cur.last = {};
            var meta = cur.list.filter(function (c) { return c.id === id; })[0];
            if (meta) { meta.done = done; meta.n = items.length; meta.lastAt = now; }
            keys.forEach(function (key) {
              var x = items.filter(function (it) { return pernah(it, key); })[0];
              if (!x) return;
              var m = codeOf(x), L = cur.last[m], rs = items.filter(function (it) { return codeOf(it) === m && it.q != null; });
              if (!rs.length) { if (L && L[2] === id) delete cur.last[m]; }
              else if (!L || L[0] <= day) cur.last[m] = [day, rs.reduce(function (a, it) { return a + it.q; }, 0), id, title, by, x.k || ''];
            });
            P.idx = cur; return cur;
          } }
        ], 'Physical Check: ' + keys.length + ' baris "' + title + '" (' + by + ')');
        // hapus dari antrian hanya nilai yang belum diubah lagi selama proses simpan
        keys.forEach(function (m) {
          var p = P.queue[m]; if (!p) return;
          Object.keys(batch[m]).forEach(function (f) { if (has(p, f) && p[f] === batch[m][f]) delete p[f]; });
          if (!Object.keys(p).length) delete P.queue[m];
        });
        P.savedAt = now;
        if (P.cur && P.cur.id === id) {
          P.cur.items = items;
          var meta = P.idx.list.filter(function (c) { return c.id === id; })[0]; if (meta) P.cur.meta = meta;
          items.forEach(refreshRow); refreshProgress();
        }
        var hilang = keys.filter(function (key) { return !items.some(function (it) { return pernah(it, key); }); });
        if (hilang.length) toast('Isian ' + hilang.slice(0, 5).join(', ') + (hilang.length > 5 ? ', …' : '') + ' tidak tersimpan karena barisnya sudah tidak ada di daftar', true);
        void out;
      } catch (e) {
        P.err = e.message;
        if (/dihapus/.test(e.message)) { P.queue = {}; toast(e.message, true); }
        else setTimeout(function () { schedule(10); }, 5000);
      } finally {
        P.saving = false;
        if (P.qid === id) persistPending();
        setSave();
        if (!P.err && Object.keys(P.queue).length) schedule(400);
      }
    }
    function hasPending() { return Object.keys(P.queue).length > 0 || P.saving; }

    // ---------- LIVE: ambil perubahan dari perangkat lain ----------
    function stopPoll() { clearTimeout(P.poll); P.poll = null; }
    function startPoll() {
      stopPoll();
      var ms = ctx.hasToken() ? POLL_MS : POLL_STATIC_MS;
      P.poll = setTimeout(function () { poll().catch(function () {}).then(function () { if (P.poll && ctx.route() === 'pc') startPoll(); }); }, ms);
    }
    async function poll() {
      if (document.hidden || ctx.route() !== 'pc' || P.saving) return;
      P.tick++;
      var arg = ctx.routeArg();
      // daftar & status (selesai/dibuka) — tiap ±20 detik, atau tiap putaran di halaman daftar
      if (!arg || P.tick % 4 === 0) {
        var ri = await ctx.ghCond(IDX, P.etagIdx);
        if (ri.status === 200 && ri.text) {
          P.etagIdx = ri.etag;
          var di = await ctx.decryptText(ri.text);
          if (di) {
            P.idx = di; if (!P.idx.last) P.idx.last = {};
            if (!arg && ctx.route() === 'pc' && !ctx.routeArg()) drawList();
            else if (P.cur) {
              var nm = di.list.filter(function (c) { return c.id === P.cur.id; })[0];
              if (!nm) { toast('Physical Check ini sudah dihapus', true); location.hash = '#/pc'; return; }
              if (nm.status !== P.cur.meta.status || nm.sapMode !== P.cur.meta.sapMode) { await renderCheck(P.cur.id); return; } // isi & Qty SAP yang dikunci ikut dibaca ulang
              else P.cur.meta = nm;
            }
          }
        }
      }
      if (!arg || !P.cur || P.cur.id !== arg) return;
      if (Date.now() - (P.sapAt || 0) > 60000) await cekSap().catch(function () {});
      if (!P.cur || P.cur.id !== arg) return;
      var r = await ctx.ghCond(itemsPath(arg), P.etag);
      if (r.status !== 200 || !r.text || r.text === P.txt) return;
      P.etag = r.etag; P.txt = r.text;
      var d = await ctx.decryptText(r.text);
      if (!d || !d.items || P.saving || !P.cur || P.cur.id !== arg) return;
      P.cur.sapDate = d.sapDate;
      var baBeda = JSON.stringify(P.cur.ba || null) !== JSON.stringify(d.ba || null);
      if (baBeda) P.cur.ba = d.ba || null;
      mergeRemote(d.items);
      if (baBeda && !document.querySelector('.pc-entry') && !(document.activeElement && document.activeElement.closest && document.activeElement.closest('#pcBody'))) drawCheck();
    }
    function mergeRemote(items) {
      var old = {}, structural = items.length !== P.cur.items.length;
      P.cur.items.forEach(function (x) { old[x.m] = x; });
      var changed = items.filter(function (x) {
        var o = old[x.m]; if (!o) { structural = true; return false; }
        return FIELDS.some(function (f) { return (o[f] == null ? '' : o[f]) !== (x[f] == null ? '' : x[f]); }) || o.sw !== x.sw || o.sap !== x.sap || o.by !== x.by || o.at !== x.at || (o.f || '') !== (x.f || '');
      });
      P.cur.items = items;
      if (structural) {
        var act = document.activeElement;
        if (!(act && act.closest && act.closest('#pcBody'))) { drawCheck(); return; }
      }
      changed.forEach(refreshRow);
      if (changed.length) refreshProgress();
    }

    // ---------- aksi Owner / Co-Owner ----------
    async function updateMeta(fn, msg, lain) {
      var id = P.cur.id;
      await pass().atomicMulti((lain || []).concat([{ path: IDX, varName: 'MW_PC', note: 'Physical Check — daftar', mutate: function (cur) {
        cur = cur || emptyIdx();
        var meta = cur.list.filter(function (c) { return c.id === id; })[0];
        if (meta) fn(meta);
        P.idx = cur; return cur;
      } }]), msg);
    }
    function jalankan(teks, kerja) {
      loading(teks);
      return kerja().catch(function (err) { toast('Gagal: ' + err.message, true); }).then(function () { loading(false); });
    }
    // Selesai: Qty SAP semua baris dikunci di data SAP paling akhir (kecuali memang memilih tetap SAP lama)
    async function tutup() {
      if (hasPending()) { toast('Tunggu sampai semua isian tersimpan', true); schedule(10); return; }
      var id = P.cur.id, kunci = sapLive();
      loading('Membaca data SAP terbaru…');
      try { if (kunci) { await ctx.refreshSap(); P.sapAt = Date.now(); } }
      catch (e) { toast('Belum ditandai Selesai karena data SAP terbaru gagal dibaca (' + e.message + '). Coba lagi.', true); return; }
      finally { loading(false); }
      if (!P.cur || P.cur.id !== id) return;
      var tgl = sapTgl();
      if (!confirm('Tandai Physical Check ini Selesai?\nQty SAP dikunci di data ' + fmtDate(tgl) + (kunci ? '' : ' (SAP lama)') + '. Isian dikunci (bisa dibuka lagi oleh Owner / Co-Owner).')) return;
      await jalankan('Menyimpan…', async function () {
        var spec = kunci ? [{ path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function (cur) {
          if (!cur) throw new Error('Physical Check sudah dihapus');
          cur.items.forEach(function (x) { if (!P.cur.qdoc) x.sap = qtyBaru(x); else if (x.sw !== undefined) x.sw = qtyBaru(x); });
          cur.sapDate = tgl; return cur;
        } }] : [];
        await updateMeta(function (m) { m.status = 'Selesai'; m.closedAt = new Date().toISOString(); m.sapDate = tgl; delete m.sapMode; }, 'Physical Check: selesai "' + P.cur.meta.title + '" (' + me() + ')', spec);
        toast('Physical Check selesai, Qty SAP dikunci di data ' + fmtDate(tgl));
        await renderCheck(id);
      });
    }
    async function setSap(mode, buka) {
      await jalankan('Menyimpan…', async function () {
        await updateMeta(function (m) { m.status = 'Berjalan'; m.closedAt = null; m.sapMode = mode; }, 'Physical Check: ' + (buka ? 'dibuka lagi' : 'ganti data SAP') + ' "' + P.cur.meta.title + '" (' + me() + ')');
        await renderCheck(P.cur.id);
        toast((buka ? 'Physical Check dibuka lagi. ' : '') + (mode === 'lama' ? 'Qty SAP tetap data ' : 'Qty SAP mengikuti data terbaru, ') + fmtDate(sapTgl()));
      });
    }
    // Buka lagi: pilih Qty SAP ikut data terbaru atau tetap yang terkunci
    async function bukaLagi() {
      var id = P.cur.id;
      loading('Membaca data SAP terbaru…');
      await ctx.refreshSap().catch(function () {}); // gagal dibaca: dicoba lagi setelah dibuka
      loading(false);
      if (!P.cur || P.cur.id !== id || isOpen(P.cur.meta)) return;
      var baru = S.idx && S.idx.homeDate, n = baru ? P.cur.items.filter(function (x) { var q = P.cur.qdoc ? x.sw : x.sap; return q !== undefined && q !== qtyBaru(x); }).length : 0, ov = document.createElement('div');
      ov.className = 'pw-modal pc-entry pc-buka';
      ov.innerHTML = '<div class="card card-pad" role="dialog" aria-label="Buka lagi Physical Check"><h3 style="margin:0">Buka lagi Physical Check</h3>' +
        '<p>Qty SAP mau memakai data yang mana?</p>' +
        '<button class="btn primary" data-bk="baru"' + (baru ? '' : ' disabled') + '>Sesuaikan SAP Baru' + (baru ? ' (' + fmtDate(baru) + ')' : '') + '</button><div class="small muted">' + (n ? nf(n) + ' baris Qty SAP-nya berubah.' : 'Tidak ada Qty SAP yang berbeda saat ini.') + ' Terus ikut data terbaru sampai ditandai Selesai lagi.</div>' +
        '<button class="btn" data-bk="lama">Tetap SAP Lama (' + fmtDate(P.cur.sapDate) + ')</button><div class="small muted">Qty SAP tetap seperti saat dikunci.</div>' +
        '<button class="btn sm" data-bk="batal">Batal</button></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', function (e) {
        var b = e.target.closest('[data-bk]'), a = b && b.getAttribute('data-bk');
        if (!a) return;
        ov.remove();
        if (a !== 'batal') setSap(a, true);
      });
    }
    // KIMAP tambahan (tidak ada di daftar): info dari data SAP website. Check berbasis Excel: Qty Doc = 0 (tidak ada di Doc),
    // Qty SAP website jadi pembanding; harga SAP (Rupiah) disimpan terpisah bila check memakai US$.
    // daftar BA: satu baris per material, KIMAP lalu qty hilang (tempel 2 kolom dari Excel)
    function qtyBa(t) {
      t = String(t || '').trim();
      if (/^\d{1,3}([.,]\d{3})+$/.test(t)) return +t.replace(/[.,]/g, '');
      return /^\d+([.,]\d+)?$/.test(t) ? +t.replace(',', '.') : null;
    }
    function parseBa(text) {
      var R = { list: {}, n: 0, q: 0, err: [] };
      String(text || '').split(/\r?\n/).forEach(function (ln, i) {
        var t = ln.trim().split(/[\t; ]+/).filter(Boolean); if (!t.length) return;
        var k = normCode(t[0]), q = t.length === 2 ? qtyBa(t[1]) : null;
        if (!i && t.length >= 2 && !/\d/.test(ln)) return; // baris judul
        if (!CODE_RE.test(k) || !(q > 0)) { R.err.push('baris ' + (i + 1) + ': ' + ln.trim().slice(0, 40)); return; }
        if (!has(R.list, k)) R.n++;
        R.list[k] = (R.list[k] || 0) + q; R.q += q;
      });
      return R;
    }
    function openBa() {
      var ba = P.cur.ba || { no: '', list: {} }, ov = document.createElement('div');
      ov.className = 'pw-modal pc-entry pc-ba';
      ov.innerHTML = '<div class="card card-pad" role="dialog" aria-label="BA Kehilangan"><h3 style="margin:0">BA Kehilangan</h3>' +
        '<p class="small muted">Material yang sudah dibuatkan berita acara kehilangan. Qty-nya tampil di kanan Qty SAP. Qty SAP, Qty Doc, dan Qty PC tidak berubah.</p>' +
        '<label class="pc-e-l" for="pcBaNo">Nomor BA</label><input class="input" id="pcBaNo" maxlength="80" placeholder="mis. BA 0001/ABC/2026" value="' + esc(ba.no || '') + '">' +
        '<label class="pc-e-l" for="pcBaTx">KIMAP dan qty hilang</label><textarea class="input" id="pcBaTx" rows="10" spellcheck="false" placeholder="Tempel 2 kolom dari Excel: KIMAP, lalu qty hilang">' +
        esc(Object.keys(ba.list).map(function (k) { return k + '\t' + String(ba.list[k]).replace('.', ','); }).join('\n')) + '</textarea>' +
        '<div class="small" id="pcBaIn" style="margin-top:8px"></div>' +
        '<div class="pc-e-btns" style="margin-top:12px"><button class="btn" data-ba="batal">Batal</button><button class="btn primary" data-ba="simpan">Simpan</button></div></div>';
      document.body.appendChild(ov);
      var tx = ov.querySelector('#pcBaTx'), info = ov.querySelector('#pcBaIn'), ok = ov.querySelector('[data-ba="simpan"]');
      function cek() {
        var R = parseBa(tx.value), M = baRows(R.list, P.cur.items);
        info.innerHTML = '<b>' + nf(R.n) + ' KIMAP, total hilang ' + nf(R.q) + '</b>. ' + nf(R.n - M.no.length) + ' ada di daftar ini' + (M.no.length ? ', ' + nf(M.no.length) + ' tidak ada: ' + esc(M.no.slice(0, 5).join(', ')) + (M.no.length > 5 ? ', …' : '') : '') + '.' +
          (R.err.length ? '<div class="pc-warn">Tidak terbaca, isi KIMAP dan qty saja: ' + esc(R.err.slice(0, 5).join(' · ')) + (R.err.length > 5 ? ' · …' : '') + '</div>' : '');
        ok.disabled = !!R.err.length; return R;
      }
      tx.addEventListener('input', cek); cek();
      ov.addEventListener('click', function (e) {
        var b = e.target.closest('[data-ba]'); if (!b) return;
        if (b.getAttribute('data-ba') === 'batal') { ov.remove(); return; }
        var R = cek(); if (R.err.length) return;
        if (!R.n && !(P.cur.ba && confirm('Kosongkan daftar BA Kehilangan di Physical Check ini?'))) return;
        simpanBa(R.n ? { no: ov.querySelector('#pcBaNo').value.trim(), list: R.list, by: me(), at: new Date().toISOString() } : null, ov);
      });
    }
    async function simpanBa(ba, ov) {
      if (ctx.notAuth && ctx.notAuth()) { toast(ctx.notAuth(), true); return; }
      if (hasPending()) { toast('Tunggu sampai semua isian tersimpan, lalu ulangi', true); schedule(10); return; }
      var id = P.cur.id;
      await jalankan('Menyimpan…', async function () {
        await pass().atomicMulti([{ path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function (cur) {
          if (!cur) throw new Error('Physical Check sudah dihapus');
          if (ba) cur.ba = ba; else delete cur.ba;
          return cur;
        } }], 'Physical Check: BA kehilangan (' + me() + ')');
        ov.remove(); P.filt = ba ? BAK : 'Semua';
        await renderCheck(id);
        toast(ba ? 'BA Kehilangan tersimpan' : 'BA Kehilangan dikosongkan');
      });
    }
    function addItem(m) {
      var x = snapItem(m, true);
      x.add = 1; x.addBy = me(); x.addAt = new Date().toISOString();
      if (P.cur.qdoc) { x.sw = x.sap == null ? 0 : x.sap; x.sap = 0; }
      if (P.cur.cur === 'USD' && x.price != null) { x.pIdr = x.price; x.price = null; }
      return x;
    }
    async function addCodes(pre) {
      if (!editable()) return;
      var text = typeof pre === 'string' ? pre : prompt('Paste KIMAP tambahan (boleh banyak sekaligus):');
      if (!text) return;
      var r = detect(text), have = {};
      P.cur.items.forEach(function (x) { have[x.m] = 1; have[codeOf(x)] = 1; });
      var codes = r.found.concat(r.unknown).filter(function (m) { return !have[m]; }), sama = [];
      codes = codes.filter(function (m) { var x = itemFor(m); if (x) sama.push(m + ' = ' + codeOf(x)); return !x; }); // KIMAP lama / baru dari baris yang sudah ada
      var cut = [r.short.length ? r.short.length + ' KIMAP terpotong tidak ditambahkan, pakai 12 karakter: ' + shortText(r.short) : '',
        sama.length ? sama.length + ' material sudah ada di daftar dengan KIMAP lain: ' + sama.slice(0, 5).join(', ') + (sama.length > 5 ? ', …' : '') : ''].filter(Boolean).join('. ');
      if (!codes.length) { toast(cut || 'Tidak ada KIMAP baru (semua sudah ada di daftar)', true); return; }
      var id = P.cur.id, add = codes.map(addItem), n = 0;
      loading('Menambah ' + codes.length + ' KIMAP…');
      try {
        await pass().atomicMulti([
          { path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function (cur) {
            var h2 = {}; cur.items.forEach(function (x) { h2[x.m] = 1; });
            add.forEach(function (x) { if (!h2[x.m]) cur.items.push(x); });
            n = cur.items.length; return cur;
          } },
          { path: IDX, varName: 'MW_PC', note: 'Physical Check — daftar', mutate: function (cur) {
            var meta = cur.list.filter(function (c) { return c.id === id; })[0]; if (meta) meta.n = n; P.idx = cur; return cur;
          } }
        ], 'Physical Check: tambah ' + codes.length + ' KIMAP ke "' + P.cur.meta.title + '" (' + me() + ')');
        toast(codes.length + ' KIMAP ditambahkan' + (r.unknown.length ? ' (' + r.unknown.length + ' tidak ada di data)' : '') + (cut ? '. ' + cut : ''), !!cut);
        await renderCheck(id);
      } catch (e) { toast('Gagal: ' + e.message, true); }
      finally { loading(false); }
    }
    // ---------- Perbaiki KIMAP terpotong dari Excel (Owner / Co-Owner, check berbasis Excel) ----------
    // Tabel dikenali dari judul kolomnya, nama & urutan sheet bebas:
    //   "KIMAP Website" + "KIMAP Benar"      -> koreksi: KIMAP & deskripsi diganti, hasil hitung tetap
    //   "Baris Website Lama" + "KIMAP Benar" -> pecah: baris gabungan diganti satu baris per KIMAP, belum dihitung
    //                                           ("Usulan Qty PC" terisi = hasil hitung gabungan dibagi per KIMAP)
    //   "KIMAP" + "Qty Doc"                  -> tambah: baris baru, belum dihitung
    //   "KIMAP di baris Tambahan" + "KIMAP Benar" -> gabung: material yang sama sudah dihitung petugas di baris Tambahan memakai
    //                                           KIMAP lama; hasil hitungnya pindah ke KIMAP yang benar, baris Tambahan itu dikeluarkan
    // Qty SAP website selalu diambil ulang dari data SAP: KIMAP lengkap dulu, lalu KIMAP lama.
    function terpotong(x) { return fullOf(codeOf(x)).length > 0; }
    function parseFix(buf) {
      var wb = root.XLSX.read(buf, { type: 'array' }), F = { koreksi: [], pecah: [], tambah: [], gabung: [] };
      wb.SheetNames.forEach(function (sn) {
        var rows = root.XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: null, blankrows: false }), h = -1;
        for (var i = 0; i < Math.min(rows.length, 15) && h < 0; i++) if (rows[i].some(function (v) { return /^kimap (lama|benar)/i.test(String(v || '').trim()); })) h = i;
        if (h < 0) return;
        var head = rows[h].map(function (v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().toLowerCase(); });
        function col(re) { for (var c = 0; c < head.length; c++) if (re.test(head[c])) return c; return -1; }
        var cN = col(/^kimap benar/), cO = col(/^(kimap website|baris website lama)/), cT = col(/^kimap (di )?(baris )?tambahan/), jenis = 'tambah';
        if (cN >= 0 && cT >= 0) { jenis = 'gabung'; cO = cT; }
        else if (cN >= 0 && cO >= 0) jenis = /^baris/.test(head[cO]) ? 'pecah' : 'koreksi';
        else { cN = col(/^kimap$/); cO = -1; }
        if (cN < 0) return;
        var web = jenis === 'koreksi', cD = web ? col(/^deskripsi sap/) : col(/^deskripsi/), cDoc = web ? col(/^qty doc/) : col(/^qty doc(?! website)/);
        var cL = col(/^kimap lama/), cU = col(/^(uom|satuan)$/), cS = col(/s\.? ?loc/), cB = col(/^storage bin/), cA = col(/^aging/), cP = col(/^harga satuan/), cStok = web ? col(/^stok/) : cDoc, cPc = col(/^qty pc/), cUsul = col(/^usulan qty pc/);
        rows.slice(h + 1).forEach(function (r) {
          function t(c) { var v = c < 0 || r[c] == null ? '' : String(r[c]).trim(); return v === '-' ? '' : v; }
          var k = normCode(r[cN]);
          if (CODE_RE.test(k)) F[jenis].push({ k: k, dari: normCode(t(cO)), lama: normCode(t(cL)), d: t(cD), u: t(cU), sloc: t(cS), bin: t(cB), aging: t(cA),
            price: numv(r[cP]), doc: numv(r[cDoc]), stok: numv(r[cStok]), pc: numv(r[cPc]), usul: numv(r[cUsul]) });
        });
      });
      return F;
    }
    function fixRow(x, r) {
      var o = matOf(r.k, r.lama), y = Object.assign({}, x, kimapInfo(r.k, o, r.d || x.d, r.lama), { m: r.k, o: uniq((x.o || []).concat(x.m)), d: r.d || x.d, sw: o ? o.homeStock || 0 : 0 });
      if (x.c) y.c = r.k;
      if (x.f) y.fm = x.fm || x.m;
      return y;
    }
    function newRow(r, old) {
      var x = snapItem(r.k, true, r.lama);
      Object.assign(x, kimapInfo(r.k, matOf(r.k, r.lama), r.d || x.d, r.lama), { sw: x.sap || 0, sap: r.doc || 0, price: r.price, d: r.d || x.d, u: r.u || x.u, sloc: r.sloc || x.sloc, bin: r.bin,
        aging: r.aging || (old && old.aging) || x.aging });
      if (r.lama) x.mo = r.lama;
      if (old && r.usul != null) { // penghitung, waktu & foto tetap dari hasil hitung gabungan
        ['by', 'at', 'fa', 'fb', 'f'].forEach(function (f) { if (old[f]) x[f] = old[f]; });
        if (old.f) x.fm = old.fm || old.m;
        x.q = r.usul; x.k = r.usul ? old.k : null;
        x.ket = ((old.ket || '') + ' (hasil hitung gabungan, perlu konfirmasi per KIMAP)').trim();
      }
      return x;
    }
    // b = baris dengan KIMAP yang benar, t = baris Tambahan untuk material yang sama. Qty Doc, harga & aging tetap dari b,
    // hasil hitung dari t bila b belum dihitung / 0. null = keduanya berisi angka yang berbeda, harus diputuskan orang.
    function gabungRow(b, t) {
      if (b.q > 0 && t.q != null && t.q !== b.q) return null;
      var y = Object.assign({}, b), pakai = t.q != null && !(b.q > 0);
      var teks = function (a, c) { return uniq([a, c].map(function (v) { return String(v || '').trim(); }).filter(Boolean)).join('; '); };
      if (pakai) {
        y.q = t.q; y.k = t.k || null;
        ['by', 'at', 'fa', 'fb'].forEach(function (f) { if (t[f]) y[f] = t[f]; else delete y[f]; });
      }
      y.nb = t.nb || b.nb || ''; y.ket = teks(t.ket, b.ket);
      if (t.f && (pakai || !b.f)) { y.f = t.f; y.fm = t.fm || t.m; }
      y.o = uniq((b.o || []).concat(t.o || [], t.m === b.m ? [] : t.m));
      if (t.lg) y.lg = (b.lg || []).concat(t.lg).sort(function (p, q) { return p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0; });
      if (OLD_RE.test(codeOf(t))) { if (!y.mo) y.mo = codeOf(t); if (!y.dO) y.dO = t.dO || t.d || ''; } // KIMAP & deskripsi lama tetap bisa dicari
      return y;
    }
    // hitung hasil perbaikan tanpa menyimpan: { items, ch: [{ t, a: sebelum, b: sesudah, g: baris Tambahan yang digabung }], err, warn }
    function applyFix(items, F) {
      var R = { items: [], ch: [], err: [], warn: [] }, ada = {}, baru = {}, kor = {}, pec = {}, gab = {};
      items.forEach(function (x) { ada[codeOf(x)] = 1; });
      F.koreksi.concat(F.pecah, F.tambah).forEach(function (r) { if (baru[r.k]) R.err.push(r.k + ' muncul lebih dari sekali di Excel'); baru[r.k] = 1; });
      F.gabung.forEach(function (r) { if (gab[r.dari]) R.err.push(r.dari + ' muncul lebih dari sekali di tabel gabung'); gab[r.dari] = 1; });
      F.koreksi.concat(F.pecah).forEach(function (r) {
        if (ada[r.dari] && ada[r.k] && !gab[r.k]) R.err.push(r.k + ' sudah punya baris sendiri di daftar, padahal ' + r.dari + ' masih ada');
        else if (!ada[r.dari] && ada[r.k]) R.warn.push(r.k + ' sudah diperbaiki sebelumnya');
        else if (!ada[r.dari]) R.err.push(r.dari + ' tidak ada di daftar');
      });
      F.koreksi.forEach(function (r) { if (kor[r.dari]) R.err.push(r.dari + ' muncul lebih dari sekali di tabel koreksi'); kor[r.dari] = r; });
      F.pecah.forEach(function (r) { if (kor[r.dari]) R.err.push(r.dari + ' ada di tabel koreksi dan tabel pecah'); (pec[r.dari] = pec[r.dari] || []).push(r); });
      function beda(m, l, web, xl) { if (xl != null && xl !== web) R.warn.push(m + ': ' + l + ' di website ' + (web == null ? 'kosong' : nf(web)) + ', di Excel ' + nf(xl)); }
      function put(t, a, b, r) {
        R.items.push(b); R.ch.push({ t: t, a: a, b: b });
        if (a) beda(a.m, 'Qty PC', a.q, r.pc);
        if (t === 'Koreksi') beda(a.m, 'Qty Doc', a.sap, r.doc);
        if (!matOf(r.k, r.lama)) R.warn.push(r.k + ' tidak ada di data SAP website, Qty SAP diisi 0'); else beda(r.k, 'stok SAP', b.sw, r.stok);
      }
      items.forEach(function (x) {
        if (kor[x.m]) put('Koreksi', x, fixRow(x, kor[x.m]), kor[x.m]);
        else if (pec[x.m]) {
          var usul = pec[x.m].filter(function (r) { return r.usul != null; });
          if (usul.length) beda(x.m, 'hasil hitung gabungan', x.q, usul.reduce(function (n, r) { return n + r.usul; }, 0));
          pec[x.m].forEach(function (r) { put('Pecah', x, newRow(r, x), r); });
        } else R.items.push(x);
      });
      F.tambah.forEach(function (r) { if (ada[r.k]) R.warn.push(r.k + ' sudah ada di daftar, tidak ditambahkan lagi'); else put('Tambah', null, newRow(r), r); });
      F.gabung.forEach(function (r) {
        var t = items.filter(function (x) { return codeOf(x) === r.dari; })[0], b = R.items.filter(function (x) { return x !== t && codeOf(x) === r.k; })[0];
        if (!t) { R.warn.push(r.dari + ' sudah tidak ada di daftar, tidak digabung'); return; }
        if (!t.add) { R.err.push(r.dari + ' bukan baris Tambahan, tidak bisa digabung'); return; }
        if (!b) { R.err.push(r.k + ' tidak ada di daftar, padahal menjadi tujuan gabungan ' + r.dari); return; }
        var y = gabungRow(b, t), c = R.ch.filter(function (x) { return x.b === b; })[0];
        if (!y) { R.err.push(r.k + ' dihitung ' + nf(b.q) + ', tetapi di baris Tambahan ' + r.dari + ' dihitung ' + nf(t.q) + '. Samakan dulu.'); return; }
        R.items[R.items.indexOf(b)] = y; R.items.splice(R.items.indexOf(t), 1);
        if (c) { c.b = y; c.g = t; } else R.ch.push({ t: 'Gabung', a: b, b: y, g: t });
      });
      // baris Tambahan lain yang ternyata material yang sama: diberi tahu, tidak digabung sendiri
      R.items.filter(function (x) { return x.add; }).forEach(function (t) {
        var m = codeOf(t), o = matOf(m), b = R.items.filter(function (x) { return x !== t && (codeOf(x) === m || x.mo === m || (o && o.m !== m && codeOf(x) === o.m)); })[0];
        if (b) R.warn.push(m + ' (baris Tambahan) adalah material yang sama dengan ' + codeOf(b) + ' dan tetap tercatat dua kali');
      });
      R.err = uniq(R.err); R.warn = uniq(R.warn);
      return R;
    }
    function fixStats(items) {
      var c = { 'Total KIMAP': items.length, 'Belum dihitung': 0, 'Match': 0, 'Sama SAP': 0, 'Selisih Kurang': 0, 'Selisih Lebih': 0 }, n = {};
      items.forEach(function (x) { var s = statusOf(x), m = codeOf(x); c[s] = (c[s] || 0) + 1; n[m] = (n[m] || 0) + 1; });
      c['KIMAP terpotong'] = items.filter(terpotong).length;
      c['KIMAP ganda'] = Object.keys(n).filter(function (m) { return n[m] > 1; }).length;
      c['Baris dengan keterangan [Doc: …]'] = items.filter(function (x) { return x.parts; }).length;
      return c;
    }
    function readFix(file) {
      loading('Membaca ' + file.name + '…');
      file.arrayBuffer().then(function (buf) {
        var F = parseFix(new Uint8Array(buf));
        if (!F.koreksi.length && !F.pecah.length && !F.tambah.length && !F.gabung.length) throw new Error('kolom "KIMAP Benar" / "KIMAP Lama" tidak ditemukan');
        var R = applyFix(P.cur.items, F);
        openFix({ file: file.name, F: F, R: R, awal: fixStats(P.cur.items), akhir: fixStats(R.items) });
      }).catch(function (e) { toast('Excel gagal dibaca: ' + e.message, true); }).then(function () { loading(false); });
    }
    function openFix(X) {
      var R = X.R, ov = document.createElement('div'), n = function (t) { return R.ch.filter(function (c) { return c.t === t; }).length; };
      var lama = uniq(R.ch.filter(function (c) { return c.t === 'Pecah'; }).map(function (c) { return c.a; })), dik = R.ch.filter(function (c) { return c.a; }), gab = R.ch.filter(function (c) { return c.g; }).length;
      var sapA = uniq(dik.map(function (c) { return c.a; })).filter(function (x) { return x.sw > 0; }).length, sapB = dik.filter(function (c) { return c.b.sw > 0; }).length;
      var li = function (a) { return '<ul>' + a.slice(0, 200).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'; };
      ov.className = 'pw-modal pc-entry pc-fix';
      ov.innerHTML = '<div class="card card-pad" role="dialog" aria-label="Perbaiki KIMAP"><h3 style="margin:0">' + (X.selesai ? '✓ KIMAP sudah diperbaiki' : 'Perbaiki KIMAP dari Excel') + '</h3><div class="small muted">' + esc(X.file) + '</div>' +
        '<p>' + n('Koreksi') + ' KIMAP dikoreksi, hasil hitung yang sudah ada tetap dipakai. ' + lama.length + ' baris gabungan diganti ' + n('Pecah') + ' baris, satu per KIMAP. ' + n('Tambah') + ' material ditambahkan.' +
          (gab ? ' ' + gab + ' baris Tambahan digabung: hasil hitungnya pindah ke KIMAP yang benar, lalu barisnya dikeluarkan dari daftar.' : '') + '</p>' +
        (R.err.length ? '<div class="pc-warn"><b>Belum bisa diterapkan:</b>' + li(R.err) + '</div>' : '') +
        '<table class="grid"><thead><tr><th></th><th class="num">Sebelum</th><th class="num">Sesudah</th></tr></thead><tbody>' + Object.keys(X.akhir).map(function (k) {
          return '<tr><td>' + esc(k) + '</td><td class="num">' + nf(X.awal[k] || 0) + '</td><td class="num"><b>' + nf(X.akhir[k]) + '</b></td></tr>';
        }).join('') + '<tr><td>Qty SAP terbaca (baris yang dikoreksi &amp; dipecah)</td><td class="num">' + nf(sapA) + '</td><td class="num"><b>' + nf(sapB) + '</b> dari ' + nf(dik.length) + '</td></tr></tbody></table>' +
        (R.warn.length ? '<details class="small"><summary>' + R.warn.length + ' catatan perbedaan website &amp; Excel (yang dipakai: hasil hitung &amp; stok di website)</summary>' + li(R.warn) + '</details>' : '') +
        (!isOpen(P.cur.meta) ? '<div class="small muted">Physical Check ini berstatus Selesai. Klik <b>Buka lagi</b> supaya baris yang belum dihitung bisa diisi.</div>' : '') +
        '<div class="pc-e-btns" style="margin-top:12px"><button class="btn" data-fx="tutup">' + (X.selesai ? 'Tutup' : 'Batal') + '</button><button class="btn" data-fx="unduh">Unduh daftar perubahan</button>' +
        (X.selesai ? '' : '<button class="btn primary" data-fx="terapkan"' + (R.err.length || !R.ch.length ? ' disabled' : '') + '>Terapkan ke website</button>') + '</div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', function (e) {
        var b = e.target.closest('[data-fx]'), a = b && b.getAttribute('data-fx');
        if (a === 'tutup') ov.remove();
        else if (a === 'unduh') saveFixList(X);
        else if (a === 'terapkan') { ov.remove(); saveFix(X); }
      });
    }
    async function saveFix(X) {
      if (ctx.notAuth && ctx.notAuth()) { toast(ctx.notAuth(), true); return; }
      if (hasPending()) { toast('Tunggu sampai semua isian tersimpan, lalu ulangi', true); schedule(10); return; }
      var id = P.cur.id, title = P.cur.meta.title, R = null;
      loading('Memperbaiki KIMAP…');
      try {
        await pass().atomicMulti([
          { path: itemsPath(id), varName: 'MW_PCI', note: 'Physical Check ' + id, mutate: function (cur) {
            if (!cur) throw new Error('Physical Check sudah dihapus');
            X.awal = fixStats(cur.items);
            R = applyFix(cur.items, X.F); // dihitung ulang dari isi terbaru, bukan dari pratinjau
            if (R.err.length) throw new Error(R.err[0]);
            cur.items = R.items; return cur;
          } },
          { path: IDX, varName: 'MW_PC', note: 'Physical Check — daftar', mutate: function (cur) {
            var meta = cur.list.filter(function (c) { return c.id === id; })[0], L = cur.last || (cur.last = {}), dulu = {};
            if (meta) { meta.n = R.items.length; meta.done = R.items.filter(function (x) { return x.q != null; }).length; }
            // "terakhir dicek" di Cari Material ikut pindah ke KIMAP yang benar
            R.ch.forEach(function (c) { [c.a, c.g].forEach(function (x) { var m = x && codeOf(x); if (m && L[m] && L[m][2] === id) { dulu[m] = L[m]; delete L[m]; } }); });
            R.ch.forEach(function (c) {
              var dari = c.g && c.b.at === c.g.at ? [c.g, c.a] : [c.a, c.g], m = codeOf(c.b);
              var l = dari.map(function (x) { return x && dulu[codeOf(x)]; }).filter(Boolean)[0];
              if (l && c.b.q != null && (!L[m] || L[m][0] <= l[0])) L[m] = [l[0], c.b.q, id, l[3], l[4], c.b.k || ''];
            });
            P.idx = cur; return cur;
          } }
        ], 'Physical Check: ubah ' + X.R.ch.length + ' KIMAP "' + title + '" (' + me() + ')');
        var lama = uniq(R.ch.filter(function (c) { return c.t === 'Pecah'; }).map(function (c) { return c.a; })), gab = R.ch.filter(function (c) { return c.g; }).map(function (c) { return c.g; });
        if (ctx.audit && lama.concat(gab).length) await ctx.audit('Physical Check', title + ' · ' + [lama.length && lama.length + ' baris gabungan diganti satu baris per KIMAP',
          gab.length && gab.length + ' baris Tambahan digabung ke KIMAP yang benar'].filter(Boolean).join(', '), { id: id, items: lama.concat(gab) });
        await renderCheck(id);
        X.R = R; X.akhir = fixStats(P.cur.items); X.selesai = true;
        openFix(X);
      } catch (e) { toast('Gagal memperbaiki: ' + e.message, true); }
      finally { loading(false); }
    }
    function saveFixList(X) {
      var H = ['No', 'Tindakan', 'KIMAP sebelum', 'KIMAP sesudah', 'KIMAP Lama', 'Deskripsi sebelum', 'Deskripsi sesudah', 'UoM', 'Qty Doc sebelum', 'Qty Doc sesudah', 'Qty SAP sebelum', 'Qty SAP sesudah',
        'Qty PC sebelum', 'Baris Tambahan yang digabung', 'Qty PC baris Tambahan', 'Qty PC sesudah', 'Kondisi', 'Status sebelum', 'Status sesudah', 'Keterangan', 'Diisi oleh'];
      var U = root.XLSX.utils, wb = U.book_new(), ws = U.aoa_to_sheet([H].concat(X.R.ch.map(function (c, i) {
        var a = c.a || {}, b = c.b, g = c.g;
        return [i + 1, c.t, c.a ? codeOf(a) : '', codeOf(b), b.mo || '', a.d || '', b.d, b.u, a.sap, b.sap, a.sw, b.sw, a.q, g ? codeOf(g) : '', g ? g.q : null, b.q, b.k || '', c.a ? statusOf(a) : '', statusOf(b), b.ket || '', b.by || ''];
      })));
      ws['!cols'] = [5, 10, 14, 14, 14, 42, 42, 7, 10, 10, 10, 10, 10, 16, 10, 10, 8, 15, 15, 40, 14].map(function (w) { return { wch: w }; });
      U.book_append_sheet(wb, ws, 'Perubahan');
      root.XLSX.writeFile(wb, 'Daftar perubahan KIMAP - ' + P.cur.meta.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.xlsx');
    }
    async function remove() {
      var c = P.cur, k = counts();
      if (!confirm('Hapus Physical Check "' + c.meta.title + '"?\n' + k.done + ' dari ' + k.n + ' hasil hitung ikut terhapus.')) return;
      loading('Menghapus…');
      try {
        await pass().atomicMulti(uniq(c.items.filter(function (x) { return x.f; }).map(fotoOf)).map(function (f) { return { path: f, del: true }; }).concat([
          { path: itemsPath(c.id), del: true },
          { path: IDX, varName: 'MW_PC', note: 'Physical Check — daftar', mutate: function (cur) {
            cur = cur || emptyIdx();
            cur.list = cur.list.filter(function (x) { return x.id !== c.id; });
            Object.keys(cur.last || {}).forEach(function (m) { if (cur.last[m][2] === c.id) delete cur.last[m]; });
            P.idx = cur; return cur;
          } }
        ]), 'Physical Check: hapus "' + c.meta.title + '" (' + me() + ')');
        if (ctx.audit) ctx.audit('Physical Check', c.meta.title + ' · ' + k.done + '/' + k.n + ' dihitung', { meta: c.meta, items: c.items });
        try { localStorage.removeItem(pendKey(c.id)); } catch (e) { /* abaikan */ }
        P.cur = null; P.queue = {}; toast('Physical Check dihapus');
        location.hash = '#/pc';
      } catch (e) { toast('Gagal menghapus: ' + e.message, true); }
      finally { loading(false); }
    }

    // ---------- Download Excel (format laporan rapi) ----------
    function statusOf(x) {
      if (x.q == null) return 'Belum dihitung';
      if (refOf(x) == null) return 'Tidak ada qty SAP';
      var d = x.q - refOf(x);
      return kindOf(x, x.q) === 'ba' ? SBA : d === 0 ? (kindOf(x, x.q) === 'sapok' ? 'Sama SAP' : 'Match') : d < 0 ? 'Selisih Kurang' : 'Selisih Lebih';
    }
    async function exportExcel() {
      // qty aktual 0 -> kondisi kosong (hanya di laporan; data tersimpan tidak diubah)
      var c = Object.assign({}, P.cur, { sapDate: sapTgl(), items: P.cur.items.map(function (x) { return Object.assign({}, x, { sap: sapOf(x), sw: swOf(x) }, x.q === 0 ? { k: null } : {}); }) });
      loading('Menyiapkan Excel…');
      try {
        await ensureDet();
        var ExcelJS = await ctx.loadExcelJS(), wb = new ExcelJS.Workbook();
        wb.creator = 'Material Warehouse'; wb.created = new Date();
        var BLUE = 'FF0A5CC2', thin = { style: 'thin', color: { argb: 'FFC5D0DE' } }, border = { top: thin, left: thin, bottom: thin, right: thin };
        var ws = wb.addWorksheet('Hasil Physical Check', { views: [{ state: 'frozen', ySplit: 6, xSplit: 3 }], pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 } });
        var CU = c.cur === 'USD' ? 'USD' : 'IDR', QS = sLbl(), QA = qLbl(), dm = dmode();
        var cols = [
          ['No', 5], ['KIMAP', 14], ['Deskripsi Material (' + (dm === 'lama' ? 'lama' : 'baru') + ')', 44], ['UoM', 7], ['Valuation Type', 13], ['Aging', 8], ['Bin / SLoc SAP', 14], ['Storage Bin Update', 16],
          ['Harga Satuan (' + CU + ')', 15], [QS + (c.qdoc && c.sapDate ? ' (' + fmtDate(c.sapDate) + ')' : ''), 10], [QA, 10], ['Selisih (' + QA.replace('Qty ', '') + ' − ' + QS.replace('Qty ', '') + ')', 12], ['Selisih Kurang', 10], ['Selisih Lebih', 10],
          ['Nilai ' + QS.replace('Qty ', '') + ' (' + CU + ')', 16], ['Nilai ' + QA.replace('Qty ', '') + ' (' + CU + ')', 16], ['Nilai Selisih (' + CU + ')', 16], ['Kondisi', 8], ['Keterangan Kondisi', 34], ['Status', 15],
          ['Keterangan', 30], ['Terakhir Keluar ' + curYear(), 16], ['Diisi oleh', 16], ['Waktu Isi', 15],
          ['KIMAP Lama', 14], ['New KIMAP', 15], ['Deskripsi ' + (dm === 'lama' ? 'baru' : 'lama'), 40]
        ].concat(c.qdoc ? [['Qty Doc (pembanding)', 14]] : [], c.ba ? [['Hilang (BA)', 10], ['Sisa Selisih setelah BA', 12], ['Nilai Sisa (' + CU + ')', 16]] : []);
        var DC = 28, HC = c.qdoc ? 29 : 28; // kolom Qty Doc & Hilang (BA)
        var N = cols.length, L = function (i) { return ws.getColumn(i).letter; };
        cols.forEach(function (cl, i) { ws.getColumn(i + 1).width = cl[1]; });
        ws.mergeCells(1, 1, 1, N); ws.getCell(1, 1).value = 'LAPORAN HASIL PHYSICAL CHECK MATERIAL PERSEDIAAN';
        ws.getCell(1, 1).font = { bold: true, size: 14, color: { argb: BLUE } };
        ws.mergeCells(2, 1, 2, N); ws.getCell(2, 1).value = 'PT Pertamina EP — Field ' + ctx.homeName() + ' · Warehouse & Distribution';
        ws.mergeCells(3, 1, 3, N); ws.getCell(3, 1).value = c.meta.title + ' · Tanggal: ' + fmtDate(c.meta.date) + ' · Status: ' + (isOpen(c.meta) ? 'Berjalan' : 'Selesai') + (c.baseName ? ' · File Base: ' + c.baseName : '') + (c.sapDate ? ' · Qty SAP per ' + fmtDate(c.sapDate) : '') + (c.ba ? ' · Hilang: ' + (c.ba.no || BAK) : '');
        ws.mergeCells(4, 1, 4, N); ws.getCell(4, 1).value = 'Kondisi: ' + Object.keys(KONDL).map(function (l) { return l + ' = ' + KONDL[l]; }).join(' · ');
        [2, 3, 4].forEach(function (r) { ws.getCell(r, 1).font = { size: 10, color: { argb: 'FF475569' } }; });
        var hr = ws.getRow(6);
        cols.forEach(function (cl, i) { hr.getCell(i + 1).value = cl[0]; });
        hr.height = 44;
        hr.eachCell(function (cl) { cl.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; cl.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; cl.border = border; });
        var first = 7;
        c.items.forEach(function (x, i) {
          var r = first + i, lo = lastOut(codeOf(x)), loTxt = lo.d ? fmtDate(lo.d) : lo.ym ? BULAN[+lo.ym.slice(5, 7) - 1] + ' ' + lo.ym.slice(0, 4) : '-';
          var row = ws.getRow(r);
          var ki = kiOf(x);
          row.values = [i + 1, codeOf(x), dsc(x) + (x.parts ? ' [Doc: ' + partsText(x) + ']' : x.cls ? ' [' + x.cls + ']' : ''), x.u, x.vt || '', x.aging || '', x.bin || x.sloc || '', x.nb || '', x.price, refOf(x), x.q, null, null, null, null, null, null, x.k || '', x.k ? KONDL[x.k] : '', null, x.ket || '', loTxt, x.by || '', x.at ? fmtTime(x.at) : '', ki.mo || '', ki.mn || '', (dm === 'lama' ? ki.dN : ki.dO) || ''].concat(c.qdoc ? [x.sap == null ? '' : x.sap] : [], c.ba ? [hlOf(x) || '', null, null] : []);
          var K = L(11), J = L(10), I = L(9), Lc = L(12);
          var sp = refOf(x), dq = x.q != null && sp != null ? x.q - sp : null, pr = x.price || 0;
          // formula + hasil tersimpan (angka tetap tampil walau dibuka di aplikasi yang tidak menghitung ulang)
          row.getCell(12).value = { formula: 'IF(OR(' + K + r + '="",' + J + r + '=""),"",' + K + r + '-' + J + r + ')', result: dq == null ? '' : dq };
          row.getCell(13).value = { formula: 'IF(' + Lc + r + '="","",IF(' + Lc + r + '<0,-' + Lc + r + ',0))', result: dq == null ? '' : dq < 0 ? -dq : 0 };
          row.getCell(14).value = { formula: 'IF(' + Lc + r + '="","",IF(' + Lc + r + '>0,' + Lc + r + ',0))', result: dq == null ? '' : dq > 0 ? dq : 0 };
          row.getCell(15).value = { formula: 'IF(' + J + r + '="","",' + J + r + '*' + I + r + ')', result: sp == null ? '' : sp * pr };
          row.getCell(16).value = { formula: 'IF(' + K + r + '="","",' + K + r + '*' + I + r + ')', result: x.q == null ? '' : x.q * pr };
          row.getCell(17).value = { formula: 'IF(' + Lc + r + '="","",' + Lc + r + '*' + I + r + ')', result: dq == null ? '' : dq * pr };
          row.getCell(20).value = { formula: 'IF(' + K + r + '="","Belum dihitung",IF(' + J + r + '="","Tidak ada qty SAP",IF(' + Lc + r + '=0,' + (c.qdoc && !x.rk ? 'IF(AND(' + L(DC) + r + '<>"",' + K + r + '<>' + L(DC) + r + '),"Sama SAP","Match")' : '"Match"') + ',IF(' + Lc + r + '<0,' + (c.ba ? 'IF(' + Lc + r + '+N(' + L(HC) + r + ')>=0,"' + SBA + '","Selisih Kurang")' : '"Selisih Kurang"') + ',"Selisih Lebih"))))', result: statusOf(x) };
          if (c.ba) {
            var ss = dq == null ? null : sisaOf(x, x.q);
            row.getCell(HC + 1).value = { formula: 'IF(' + Lc + r + '="","",IF(' + Lc + r + '<0,MIN(0,' + Lc + r + '+N(' + L(HC) + r + ')),' + Lc + r + '))', result: ss == null ? '' : ss };
            row.getCell(HC + 2).value = { formula: 'IF(' + L(HC + 1) + r + '="","",' + L(HC + 1) + r + '*' + I + r + ')', result: ss == null ? '' : ss * pr };
          }
          for (var c2 = 1; c2 <= N; c2++) { var cl = row.getCell(c2); cl.border = border; cl.alignment = { vertical: 'top', wrapText: c2 === 3 || c2 === 19 || c2 === 21 || c2 === 27 }; }
          [9, 15, 16, 17].forEach(function (c3) { row.getCell(c3).numFmt = CU === 'USD' ? '#,##0.00;[Red]-#,##0.00' : '#,##0;[Red]-#,##0'; });
          if (c.ba) row.getCell(HC + 2).numFmt = CU === 'USD' ? '#,##0.00;[Red]-#,##0.00' : '#,##0;[Red]-#,##0';
          [10, 11, 12, 13, 14].concat(c.ba ? [HC, HC + 1] : []).forEach(function (c3) { row.getCell(c3).numFmt = '#,##0.###;[Red]-#,##0.###'; });
          [1, 4, 5, 6, 18, 20].forEach(function (c3) { row.getCell(c3).alignment = { vertical: 'top', horizontal: 'center' }; });
          if (i % 2) for (var c4 = 1; c4 <= N; c4++) row.getCell(c4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF6F8FB' } };
        });
        var last = first + c.items.length - 1;
        if (c.items.length) {
          var st = L(20);
          ws.addConditionalFormatting({ ref: st + first + ':' + st + last, rules: [
            { type: 'containsText', operator: 'containsText', text: 'Match', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFE6F6EC' } }, font: { color: { argb: 'FF15803D' }, bold: true } }, priority: 1 },
            { type: 'containsText', operator: 'containsText', text: 'Selisih', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFDECEC' } }, font: { color: { argb: 'FFC81E1E' }, bold: true } }, priority: 2 },
            { type: 'containsText', operator: 'containsText', text: 'Sama SAP', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFE7F0FC' } }, font: { color: { argb: 'FF0A5CC2' }, bold: true } }, priority: 4 },
            { type: 'containsText', operator: 'containsText', text: SBA, style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFE6F6EC' } }, font: { color: { argb: 'FF15803D' }, bold: true } }, priority: 5 },
            { type: 'containsText', operator: 'containsText', text: 'Belum', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFDF3E2' } }, font: { color: { argb: 'FFB45309' } } }, priority: 3 }
          ] });
          var tr = ws.getRow(last + 1);
          tr.getCell(3).value = 'TOTAL';
          var sumOf = function (c5) { var t = 0; for (var r5 = first; r5 <= last; r5++) { var v5 = ws.getRow(r5).getCell(c5).value; v5 = v5 && typeof v5 === 'object' ? v5.result : v5; if (typeof v5 === 'number') t += v5; } return t; };
          [10, 11, 13, 14, 15, 16, 17].concat(c.ba ? [HC, HC + 1, HC + 2] : []).forEach(function (c5) { tr.getCell(c5).value = { formula: 'SUM(' + L(c5) + first + ':' + L(c5) + last + ')', result: sumOf(c5) }; tr.getCell(c5).numFmt = c5 >= 15 ? '#,##0;[Red]-#,##0' : '#,##0.###'; });
          tr.eachCell(function (cl) { cl.font = { bold: true }; cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7F0FC' } }; cl.border = border; });
          ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: last, column: N } };
        }
        // ---- Ringkasan ----
        var rs = wb.addWorksheet('Ringkasan');
        rs.getColumn(1).width = 44; rs.getColumn(2).width = 14; rs.getColumn(3).width = 22;
        rs.getCell('A1').value = 'Ringkasan — ' + c.meta.title; rs.getCell('A1').font = { bold: true, size: 13, color: { argb: BLUE } };
        var R = c.items.length ? "'Hasil Physical Check'!" : null, rng = function (col) { return R + '$' + L(col) + '$' + first + ':$' + L(col) + '$' + last; };
        var lines = [['Item', 'Jumlah', 'Nilai (' + CU + ')']];
        var cntS = function (s) { return c.items.filter(function (x) { return statusOf(x) === s; }).length; };
        var tot = function (fn) { return c.items.reduce(function (a, x) { var v = fn(x); return a + (typeof v === 'number' && isFinite(v) ? v : 0); }, 0); };
        var dv = function (x) { return x.q != null && refOf(x) != null ? sisaOf(x, x.q) * (x.price || 0) : 0; }, NS = c.ba ? HC + 2 : 17;
        if (R) {
          lines.push(['Total KIMAP', { formula: 'COUNTA(' + rng(2) + ')', result: c.items.length }, { formula: 'SUM(' + rng(15) + ')', result: tot(function (x) { return refOf(x) * (x.price || 0); }) }]);
          lines.push(['Sudah dihitung', { formula: 'COUNT(' + rng(11) + ')', result: c.items.filter(function (x) { return x.q != null; }).length }, { formula: 'SUM(' + rng(16) + ')', result: tot(function (x) { return x.q * (x.price || 0); }) }]);
          ['Belum dihitung', 'Match'].concat(c.qdoc ? ['Sama SAP'] : [], c.ba ? [SBA] : [], ['Selisih Kurang', 'Selisih Lebih']).forEach(function (s) {
            lines.push([s === 'Sama SAP' ? 'Sama SAP, beda Doc (bukan selisih)' : s === SBA ? 'Sesuai BA Kehilangan (bukan selisih)' : s === 'Selisih Kurang' && c.ba ? 'Selisih Kurang (nilai setelah BA)' : s, { formula: 'COUNTIF(' + rng(20) + ',"' + s + '")', result: cntS(s) }, s === 'Selisih Kurang' ? { formula: '-SUMIFS(' + rng(NS) + ',' + rng(20) + ',"Selisih Kurang")', result: -tot(function (x) { var v = dv(x); return statusOf(x) === s ? v : 0; }) } : s === 'Selisih Lebih' ? { formula: 'SUMIFS(' + rng(NS) + ',' + rng(20) + ',"Selisih Lebih")', result: tot(function (x) { var v = dv(x); return statusOf(x) === s ? v : 0; }) } : '']);
          });
          lines.push(['', '', '']);
          lines.push(['Kondisi (yang sudah dihitung)', 'Jumlah item', 'Nilai ' + QA.replace('Qty ', '') + ' (' + CU + ')']);
          'ABCDE'.split('').forEach(function (l) { lines.push([l + ' — ' + KONDL[l], { formula: 'COUNTIFS(' + rng(18) + ',"' + l + '",' + rng(11) + ',"<>")', result: c.items.filter(function (x) { return x.k === l && x.q != null; }).length }, { formula: 'SUMIF(' + rng(18) + ',"' + l + '",' + rng(16) + ')', result: tot(function (x) { return x.k === l && x.q != null ? x.q * (x.price || 0) : 0; }) }]); });
        }
        lines.forEach(function (ln, i) {
          var row = rs.getRow(3 + i); row.values = ln;
          row.getCell(3).numFmt = CU === 'USD' ? '#,##0.00;[Red]-#,##0.00' : '#,##0;[Red]-#,##0';
          if (i === 0 || /^Kondisi/.test(ln[0])) row.eachCell(function (cl) { cl.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; });
        });
        // ---- Riwayat perubahan ----
        var rw = riwayat(P.cur.items);
        if (rw.length) {
          var wr = wb.addWorksheet('Riwayat Perubahan', { views: [{ state: 'frozen', ySplit: 1 }] });
          [['Waktu', 18], ['Diubah oleh', 20], ['KIMAP', 15], ['Deskripsi Material', 46], ['Kolom', 14], ['Isi Lama', 26], ['Isi Baru', 26]].forEach(function (cl, i) {
            wr.getColumn(i + 1).width = cl[1]; var h = wr.getRow(1).getCell(i + 1);
            h.value = cl[0]; h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; h.border = border;
          });
          rw.forEach(function (r, i) {
            var w = wr.getRow(i + 2); w.values = [fmtTime(r.at), r.by, codeOf(r.x), dsc(r.x), lgNama(r.f), r.a == null ? '' : r.a, r.b == null ? '' : r.b];
            for (var c6 = 1; c6 <= 7; c6++) { w.getCell(c6).border = border; w.getCell(c6).alignment = { vertical: 'top', wrapText: c6 === 4 || c6 > 5 }; }
            if (r.f === 'q') [6, 7].forEach(function (c7) { w.getCell(c7).numFmt = '#,##0.###'; });
          });
          wr.autoFilter = { from: { row: 1, column: 1 }, to: { row: rw.length + 1, column: 7 } };
        }
        var buf = await wb.xlsx.writeBuffer(), a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = c.meta.title.replace(/[\\/:*?"<>|]+/g, ' ').trim() + ' - Hasil Physical Check.xlsx';
        document.body.appendChild(a); a.click(); a.remove();
      } catch (e) { toast('Gagal export: ' + e.message, true); }
      finally { loading(false); }
    }

    // ---------- klik ----------
    document.addEventListener('click', function (e) {
      if (ctx.route() !== 'pc') return;
      var open = e.target.closest('[data-pc-open]');
      if (open && !e.target.closest('a,button')) { location.hash = '#/pc/' + open.getAttribute('data-pc-open'); return; }
      var b = e.target.closest('[data-pc]');
      if (!b) return;
      var a = b.getAttribute('data-pc');
      if (a === 'create') create();
      else if (a === 'base-clear') { e.preventDefault(); P.base = null; var f = document.getElementById('pcBase'); if (f) f.value = ''; document.getElementById('pcBaseInfo').innerHTML = baseInfo(); refreshDetect(); }
      else if (a === 'base-fix') { e.preventDefault(); P.base.short.forEach(function (x) { var m = sureOf(x); if (m) x.m = m; }); rebuildBase(P.base); document.getElementById('pcBaseInfo').innerHTML = baseInfo(); refreshDetect(); }
      else if (a === 'filt') { P.filt = b.getAttribute('data-v'); drawCheck(); }
      else if (a === 'scan') openScanner();
      else if (a === 'excel') exportExcel();
      else if (a === 'add') addCodes();
      else if (a === 'delete') remove();
      else if (a === 'ba') openBa();
      else if (a === 'riwayat') openRiw(b.getAttribute('data-m'));
      else if (a === 'close') tutup();
      else if (a === 'reopen') bukaLagi();
      else if (a === 'sap-ganti') setSap(P.cur.meta.sapMode === 'lama' ? 'baru' : 'lama');
    });
    window.addEventListener('beforeunload', function (e) { if (hasPending()) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('hashchange', function () { closeScanner(); closeEntry(); document.querySelectorAll('.pc-fix, .pc-buka, .pc-ba, .pc-riw').forEach(function (el) { el.remove(); }); if (ctx.route() !== 'pc') stopPoll(); });
    document.addEventListener('visibilitychange', function () { if (!document.hidden && ctx.route() === 'pc' && P.poll) { stopPoll(); poll().catch(function () {}).then(startPoll); } });

    return { render: render, loadIndex: loadIndex, lastOf: lastOf, hasPending: hasPending, flush: flush, kondLabel: function (k) { return KONDL[k] || ''; } };
  };
})(typeof window !== 'undefined' ? window : this);
