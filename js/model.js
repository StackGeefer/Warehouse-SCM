/*
 * Model data: menggabungkan MB52 (stok), ME3N (kontrak/OA) dan MB51 (pemakaian)
 * menjadi satu daftar material yang siap dicari.
 */
(function (root) {
  'use strict';

  // Field & plant sesuai tabel Regional/Zona. main = tampil sebagai kolom utama.
  function F(name, zone, plants, extra) { return Object.assign({ name: name, zone: zone, plants: plants, main: false }, extra || {}); }
  var DEFAULT_SETTINGS = {
    v: 2,
    fields: [
      F('Rantau', 'Zona 1', ['W101'], { home: true, main: true }),
      F('Lirik', 'Zona 1', ['W803'], { main: true }),
      F('Jambi', 'Zona 1', ['W802'], { main: true }),
      F('Pangsu', 'Zona 1', ['W102'], { main: true, full: 'Pangkalan Susu' }),
      F('Ramba', 'Zona 4', ['W811']),
      F('Prabumulih', 'Zona 4', ['W105']),
      F('Pendopo', 'Zona 4', ['W106']),
      F('Limau', 'Zona 4', ['W801']),
      F('Adera', 'Zona 4', ['W809']),
      F('Tambun', 'Zona 7', ['W204']),
      F('Subang', 'Zona 7', ['W201']),
      F('Jatibarang', 'Zona 7', ['W202']),
      F('Sanggata', 'Zona 9', ['W302']),
      F('Tanjung', 'Zona 9', ['W804']),
      F('Sanga-sanga', 'Zona 9', ['W807']),
      F('Tarakan', 'Zona 9', ['W808'], { full: 'Tarakan Maratua' }),
      F('Bunyu', 'Zona 10', ['W301']),
      F('Cepu', 'Zona 11', ['W203']),
      F('Sukowati', 'Zona 11', ['W402']),
      F('Poleng', 'Zona 11', ['W812']),
      F('Donggi Matindok', 'Zona 13', ['W401']),
      F('Papua', 'Zona 14', ['W303'])
    ],
    coverMonths: 3,
    historyYear: null
  };

  // Purchasing Group kontrak utama, urut prioritas (X07 = SCM PROC ZONA 1, X02 = REG1 PROC ZN 1&4).
  // PG lain (X03, X10, ...) hanya muncul sebagai pilihan "Other".
  var PG_MAIN = ['X07', 'X02'];
  function pgRank(pg) { var i = PG_MAIN.indexOf(String(pg || '').toUpperCase()); return i < 0 ? 99 : i; }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function addMonths(ym, n) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + String(m + 1).padStart(2, '0');
  }

  // ---------- Ingest hasil parser ke dataset tersimpan ----------
  // Plant yang terdaftar sebagai Field; plant lain (proyek selesai, kode lama) diabaikan
  function activePlantsOf(settings) {
    var act = {};
    (settings || DEFAULT_SETTINGS).fields.forEach(function (f) { f.plants.forEach(function (pl) { act[pl] = 1; }); });
    return act;
  }
  function homePlantsOf(settings) {
    var h = (settings || DEFAULT_SETTINGS).fields.filter(function (f) { return f.home; })[0];
    return h ? h.plants : [];
  }
  // Baris stok 0 di plant selain home tidak berguna (hanya "terdaftar" di plant itu)
  // dan bisa membuat jumlah material membengkak (export SAP tanpa "No zero stock lines").
  function keepStockRow(r, homePlants) { return r[5] !== 0 || homePlants.indexOf(r[0]) >= 0; }

  // ---------- Migrasi KIMAP (Old KIMAP -> New KIMAP) ----------
  var TRUNC_RE = /^(\d{9}|[A-Z]\d{8})$/;
  var OLD_RE = /^[A-Z]\d{9}$/;
  var settingsRef = null;
  function kmapOf(ds) { return (ds && ds.stock && ds.stock.kmap) || {}; }
  function normD(d) { return String(d || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  // Kode material di export ZMB52 baru terpotong 9 karakter (890588450900 -> 890588450).
  // Kode lengkap dicari dari padanan Old KIMAP (kolom Matl no.); bila belum diketahui, material tetap
  // memakai Old KIMAP-nya (atau kode terpotong + penanda) agar tidak tercampur dengan material lain.
  function resolveStockCodes(ds, p, notes) {
    var km = ds.stock.kmap || (ds.stock.kmap = {}), kk = ds.stock.kkey || {}, kn = ds.stock.knew || {}, learned = 0;
    // New KIMAP lengkap yang diketahui, per awalan 9 karakter (untuk baris tanpa Old KIMAP: dicocokkan dengan deskripsi)
    var pre = {};
    function addPre(code, d) { (pre[code.slice(0, 9)] = pre[code.slice(0, 9)] || []).push([code, normD(d)]); }
    Object.keys(kn).forEach(function (c) { addPre(c, kn[c]); });
    Object.keys(km).forEach(function (o) { if (!kn[km[o][0]]) addPre(km[o][0], km[o][1]); });
    function byDesc(t, d) {
      d = normD(d);
      var hit = (pre[t] || []).filter(function (x) { return x[1] && d && (x[1].indexOf(d) === 0 || d.indexOf(x[1]) === 0); });
      var uniq = {}; hit.forEach(function (x) { uniq[x[0]] = 1; });
      var u = Object.keys(uniq);
      return u.length === 1 ? u[0] : null;
    }
    // pasangan dari baris berkode lengkap (export dengan kolom Material penuh)
    // Padanan yang sudah ada (file Padanan Migrasi) TIDAK ditimpa. Old KIMAP baru: bila satu Old KIMAP muncul di beberapa
    // New KIMAP, dipilih New KIMAP dengan stok terbesar (plant home didahulukan).
    var homePl = homePlantsOf(settingsRef), cand = {};
    p.rows.forEach(function (r) {
      var old = r[10];
      if (!old || TRUNC_RE.test(r[1]) || OLD_RE.test(r[1]) || km[old]) return;
      var c = (cand[old] = cand[old] || {}), e = c[r[1]] || (c[r[1]] = { d: r[2], home: 0, all: 0 });
      e.all += r[5] || 0; if (homePl.indexOf(r[0]) >= 0) e.home += r[5] || 0;
    });
    Object.keys(cand).forEach(function (old) {
      var best = Object.keys(cand[old]).sort(function (a, b) { var A = cand[old][a], B = cand[old][b]; return (B.home - A.home) || (B.all - A.all) || (a < b ? -1 : 1); })[0];
      km[old] = [best, cand[old][best].d]; learned++;
    });
    var full = 0, keepOld = 0, unk = {}, unkRows = 0, descs = {};
    p.rows.forEach(function (r) {
      if (!TRUNC_RE.test(r[1])) return;
      var t = r[1], cands = [r[10] && km[r[10]] && km[r[10]][0], r[12] && kk[r[12]], r[12] && km[r[12]] && km[r[12]][0]];
      for (var ci = 0; ci < cands.length; ci++) if (cands[ci] && cands[ci].indexOf(t) === 0) { r[1] = cands[ci]; full++; return; }
      var bd = byDesc(t, r[2]);
      if (bd) { r[1] = bd; full++; return; }
      r[11] = t; // awalan New KIMAP (kode lengkap belum diketahui)
      if (r[10]) { r[1] = r[10]; keepOld++; return; }
      (descs[t] = descs[t] || {})[r[2]] = 1; unk[t] = 1; unkRows++;
    });
    // tanpa Old KIMAP: kode terpotong + penanda; bila satu awalan dipakai beberapa material, dibedakan per deskripsi
    p.rows.forEach(function (r) {
      if (!r[11] || r[10] || r[1] !== r[11]) return;
      var ds2 = Object.keys(descs[r[11]]).sort();
      r[1] = r[11] + '…' + (ds2.length > 1 ? String.fromCharCode(65 + ds2.indexOf(r[2]) % 26) : '');
    });
    if (learned) notes.push(learned.toLocaleString('id-ID') + ' pasangan Old KIMAP → New KIMAP baru dibaca dari file ini (padanan yang sudah ada tidak diubah)');
    if (full) notes.push('Migrasi KIMAP: ' + full.toLocaleString('id-ID') + ' baris New KIMAP (terpotong 9 karakter di export) dilengkapi dari padanan');
    if (keepOld || unkRows) notes.push('⚠ ' + (keepOld + unkRows).toLocaleString('id-ID') + ' baris New KIMAP hanya tampil 9 karakter di export & kode lengkapnya belum ada di padanan — ' +
      (keepOld ? keepOld + ' baris ditampilkan dengan Old KIMAP-nya' : '') + (keepOld && unkRows ? ', ' : '') + (unkRows ? unkRows + ' baris (tanpa Old KIMAP) dengan kode terpotong bertanda …' : '') +
      '. Agar lengkap: export ulang ZMB52 dengan kolom Material dilebarkan (kode 12 karakter) atau upload file padanan terbaru.');
  }

  // KIMAP 10 karakter (huruf + 9 angka) di file baru yang tidak ada di padanan, padahal ada New KIMAP 12 karakter
  // berawalan sama (di file ini, padanan, atau stok tersimpan) -> hampir pasti terpotong saat export / diolah di Excel
  function cutCodes(ds, p) {
    var km = kmapOf(ds), pre = {}, cut = {};
    function add(c) { if (/^[A-Z]\d{11}$/.test(c)) pre[c.slice(0, 10)] = 1; }
    p.rows.forEach(function (r) { add(r[1]); });
    Object.keys(km).forEach(function (o) { add(km[o][0]); });
    Object.keys(ds.stock.knew || {}).forEach(add);
    Object.keys(ds.stock.plants).forEach(function (pl) { ds.stock.plants[pl].rows.forEach(function (r) { add(r[1]); }); });
    p.rows.forEach(function (r) { if (OLD_RE.test(r[1]) && !km[r[1]] && pre[r[1]]) cut[r[1]] = 1; });
    return Object.keys(cut).sort();
  }

  function ingest(ds, parsed, settings) {
    var notes = [], homePlants = homePlantsOf(settings), activePlants = activePlantsOf(settings);
    parsed.parts.forEach(function (p) {
      if (p.type === 'kmap') {
        ds.stock = ds.stock || { plants: {} };
        var km = ds.stock.kmap || (ds.stock.kmap = {}), add = 0, chg = 0;
        var kk = ds.stock.kkey || (ds.stock.kkey = {}), kn = ds.stock.knew || (ds.stock.knew = {}), ext = 0;
        Object.keys(p.keys || {}).forEach(function (k) { if (kk[k] !== p.keys[k]) { kk[k] = p.keys[k]; ext++; } });
        Object.keys(p.news || {}).forEach(function (k) { if (kn[k] !== p.news[k]) { kn[k] = p.news[k]; ext++; } });
        Object.keys(p.pairs).forEach(function (o) {
          var v = p.pairs[o];
          if (!km[o]) add++; else if (km[o][0] !== v[0]) chg++; else return;
          km[o] = v;
        });
        p.changed = add + chg + ext > 0;
        notes.push('Padanan migrasi KIMAP: ' + p.n.toLocaleString('id-ID') + ' pasangan Old → New KIMAP (' + add + ' baru' + (chg ? ', ' + chg + ' diperbarui' : '') + ') — total ' + Object.keys(km).length.toLocaleString('id-ID') + ' pasangan tersimpan');
      } else if (p.type === 'mb52') {
        ds.stock = ds.stock || { plants: {} };
        if (p.hasOld) { settingsRef = settings; resolveStockCodes(ds, p, notes); }
        var cut = cutCodes(ds, p);
        if (cut.length) notes.push('⚠ ' + cut.length + ' KIMAP di file ini hanya 10 karakter padahal ada KIMAP 12 karakter berawalan sama (mis. ' + cut.slice(0, 5).join(', ') +
          '). Kemungkinan terpotong, sehingga beberapa material bisa tergabung. Export ulang dengan kolom Material dilebarkan.');
        var byPlant = {}, zero = 0, inactive = {};
        p.rows.forEach(function (r) {
          if (!activePlants[r[0]]) { inactive[r[0]] = (inactive[r[0]] || 0) + 1; return; }
          if (!keepStockRow(r, homePlants)) { zero++; return; }
          (byPlant[r[0]] = byPlant[r[0]] || []).push(r);
        });
        var replaced = [], skipped = [];
        // bersihkan plant yang bukan Field aktif dari data lama
        Object.keys(ds.stock.plants).forEach(function (pl) { if (!activePlants[pl]) delete ds.stock.plants[pl]; });
        p.plants.forEach(function (pl) {
          if (!activePlants[pl]) return;
          var cur = ds.stock.plants[pl];
          if (cur && cur.date > parsed.date) { skipped.push(pl + ' (sudah ada data ' + cur.date + ')'); return; }
          ds.stock.plants[pl] = { date: parsed.date, file: parsed.name, hasValue: p.hasValue, rows: byPlant[pl] || [] };
          replaced.push(pl);
        });
        p.changed = replaced.length > 0;
        var inact = Object.keys(inactive).sort();
        if (p.deleted) notes.push(p.deleted.toLocaleString('id-ID') + ' baris bertanda hapus (DF stor. loc. level = X) diabaikan');
        if (inact.length) notes.push('Plant bukan Field aktif diabaikan: ' + inact.join(', '));
        var nIn = p.rows.length - inact.reduce(function (a, k) { return a + inactive[k]; }, 0);
        notes.push('Stok MB52: ' + (nIn - zero).toLocaleString('id-ID') + ' baris' +
          (zero ? ' (' + zero.toLocaleString('id-ID') + ' baris stok 0 di plant selain ' + homePlants.join('/') + ' diabaikan)' : '') + ', plant ' + (replaced.join(', ') || '-') +
          (skipped.length ? '. Dilewati (data lebih baru sudah ada): ' + skipped.join(', ') : ''));
      } else if (p.type === 'me3n') {
        // File ME3N cukup ditarik Purchasing Group X07 & X02. PG lain (X10, X03) yang tidak ada di file baru
        // dipertahankan dari data sebelumnya; PG yang ada di file baru diganti seluruhnya.
        // Kontrak dengan seri nomor (4 digit awal, mis. 4650/4600/4740) yang tidak ikut ditarik di file baru untuk PG tsb
        // (filter Document Type berbeda) dan masih berlaku juga dipertahankan agar tidak hilang.
        // Kontrak PG yang sama yang masih berlaku tapi tidak ikut di file baru (mis. filter Validity End) juga dipertahankan sampai lewat masa berlaku.
        var prev = ds.oa && ds.oa.rows ? ds.oa.rows : [];
        var pgNew = {}, oaNew = {}, serNew = {}, today = todayStr(), lostOa = {}, keptSer = {};
        p.rows.forEach(function (x) { pgNew[x.pg || ''] = 1; oaNew[x.po] = 1; serNew[(x.pg || '') + '|' + String(x.po).slice(0, 4)] = 1; });
        var keep = prev.filter(function (x) {
          if (!pgNew[x.pg || '']) return true;
          if (oaNew[x.po] || (x.ve && x.ve < today)) return false;
          if (!serNew[(x.pg || '') + '|' + String(x.po).slice(0, 4)]) { keptSer[x.po] = 1; return true; }
          lostOa[x.po] = 1; return true; // masih berlaku tapi tidak ikut ditarik (mis. filter masa berlaku) -> dipertahankan sampai habis
        });
        var nLost = Object.keys(lostOa).length, nSer = Object.keys(keptSer).length;
        if (nLost) notes.push(nLost + ' kontrak OA (PG ' + Object.keys(pgNew).filter(Boolean).sort().join(', ') + ') yang masih berlaku tidak ada di file ini (mis. ' + Object.keys(lostOa).slice(0, 5).join(', ') + ') — dipertahankan dari data sebelumnya sampai masa berlakunya habis.');
        if (nSer) notes.push(nSer + ' kontrak seri lain yang masih berlaku (mis. ' + Object.keys(keptSer).slice(0, 4).join(', ') + ') tidak ada di file ini — dipertahankan dari data sebelumnya.');
        var keptPg = {};
        keep.forEach(function (x) { keptPg[x.pg || '-'] = 1; });
        ds.oa = { date: parsed.date, file: parsed.name, rows: p.rows.concat(keep), kept: keep.length ? { pg: Object.keys(keptPg).sort(), rows: keep.length, from: ds.oa.date } : null };
        notes.push('Kontrak ME3N: ' + p.rows.length.toLocaleString('id-ID') + ' item kontrak (PG ' + Object.keys(pgNew).filter(Boolean).sort().join(', ') + ')' +
          (keep.length ? ' + ' + keep.length.toLocaleString('id-ID') + ' item PG ' + Object.keys(keptPg).sort().join(', ') + ' dipertahankan dari data ' + (ds.oa.kept.from || 'sebelumnya') : ''));
      } else if (p.type === 'mb51') {
        if (/mb52|me3n/i.test(parsed.name)) notes.push('⚠ Nama file "' + parsed.name + '" tidak sesuai isinya — isi file dikenali sebagai MB51 (pemakaian) dan diproses sebagai MB51. Sebaiknya beri nama mis. ' + parsed.date.slice(5, 7) + '.' + parsed.date.slice(8, 10) + '_ZMB51.XLSX');
        var cur51 = ds.mb51 || { files: [], agg: {}, min: null, max: null };
        var inPlant = {};
        p.plants.forEach(function (pl) { inPlant[pl] = 1; });
        // Periode (tanggal min s/d max) + plant yang ada di file baru menggantikan data lama;
        // data di luar periode itu tetap dipakai -> MB51 cukup ditarik periode terbaru saja.
        function covered(k) {
          if (k.length === 10) return k >= p.min && k <= p.max;
          return k + '-01' >= p.min && k + '-31' <= p.max; // data lama per bulan
        }
        Object.keys(cur51.agg).forEach(function (m) {
          var a = cur51.agg[m];
          Object.keys(a.p).forEach(function (pl) {
            if (!inPlant[pl]) return;
            Object.keys(a.p[pl]).forEach(function (k) { if (covered(k)) delete a.p[pl][k]; });
          });
        });
        Object.keys(p.agg).forEach(function (m) {
          var src = p.agg[m];
          var dst = cur51.agg[m] || (cur51.agg[m] = { d: src.d, u: src.u, p: {} });
          Object.keys(src.p).forEach(function (pl) {
            var dp = dst.p[pl] || (dst.p[pl] = {});
            Object.keys(src.p[pl]).forEach(function (k) { dp[k] = (dp[k] || 0) + src.p[pl][k]; });
          });
        });
        cur51.files = cur51.files.filter(function (f) { return f.name !== parsed.name; });
        cur51.files.push({ name: parsed.name, min: p.min, max: p.max, rows: p.rows });
        // Detail transaksi (Analisa Material): periode & plant file baru menggantikan detail lama
        if (p.det && p.det.rows) {
          var D = ds.mb51det || { m: {}, mt: {}, min: null, max: null, rows: 0 }, dp = {};
          p.det.plants.forEach(function (pl) { dp[pl] = 1; });
          var n = 0;
          Object.keys(D.m).forEach(function (mat) {
            D.m[mat] = D.m[mat].filter(function (x) { return !(dp[x[1]] && x[0] >= p.det.min && x[0] <= p.det.max); });
            if (!D.m[mat].length) delete D.m[mat];
          });
          Object.keys(p.det.m).forEach(function (mat) { D.m[mat] = (D.m[mat] || []).concat(p.det.m[mat]); });
          Object.keys(p.det.mt).forEach(function (k) { D.mt[k] = p.det.mt[k]; });
          Object.keys(D.m).forEach(function (mat) { n += D.m[mat].length; });
          D.rows = n;
          if (!D.min || p.det.min < D.min) D.min = p.det.min;
          if (!D.max || p.det.max > D.max) D.max = p.det.max;
          ds.mb51det = D;
          notes.push('Detail transaksi MB51 (semua movement type): ' + p.det.rows.toLocaleString('id-ID') + ' baris ' + p.det.min + ' s/d ' + p.det.max + ' — total ' + n.toLocaleString('id-ID') + ' baris untuk Analisa Material');
        }
        if (!cur51.min || p.min < cur51.min) cur51.min = p.min;
        if (!cur51.max || p.max > cur51.max) cur51.max = p.max;
        ds.mb51 = cur51;
        notes.push('Pemakaian MB51: ' + p.rows.toLocaleString('id-ID') + ' transaksi GI (' + p.min + ' s/d ' + p.max + ') digabung — total data ' + cur51.min + ' s/d ' + cur51.max);
      }
    });
    return notes;
  }

  // ---------- Bangun index ----------
  function build(ds, settings) {
    var today = todayStr();
    var mats = new Map();
    // Old KIMAP -> New KIMAP: stok plant lain, kontrak & pemakaian berkode lama digabung ke New KIMAP
    var km = kmapOf(ds), alias = {};
    Object.keys(km).forEach(function (o) { alias[o] = km[o][0]; });
    function mat(code) {
      var key = alias[code] || code;
      var o = mats.get(key);
      if (!o) {
        o = { m: key, d: '', u: '', st: {}, stv: {}, rows: [], oa: [], use: {}, oldSet: {}, oldD: {}, dr: -1 };
        mats.set(key, o);
      }
      if (key !== code) o.oldSet[code] = 1;
      return o;
    }
    // Deskripsi & satuan: New KIMAP diutamakan. Peringkat: baris New KIMAP plant home (3) > deskripsi di padanan (2,5)
    // > baris New KIMAP plant lain (2) > baris Old KIMAP plant home (1) > Old KIMAP plant lain (0).
    // Deskripsi lama tetap bisa dicari (oldD).
    function setDesc(o, code, d, u, home) {
      if (!d) return;
      var native = (alias[code] || code) === code, r = (native ? 2 : 0) + (home ? 1 : 0);
      if (!native) o.oldD[d] = 1;
      if (r > o.dr) { o.d = d; o.u = u || o.u; o.dr = r; } else if (!o.u && u) o.u = u;
    }
    var plantsAll = {}, plantDates = {};
    var home = settings.fields.filter(function (f) { return f.home; })[0] || settings.fields[0];
    var homePlants = home ? home.plants : [];

    if (ds.stock) {
      var activePl = activePlantsOf(settings);
      Object.keys(ds.stock.plants).forEach(function (pl) {
        if (!activePl[pl]) return;
        var P = ds.stock.plants[pl];
        plantsAll[pl] = 1; plantDates[pl] = P.date;
        P.rows.forEach(function (r) {
          if (!keepStockRow(r, homePlants)) return;
          var o = mat(r[1]);
          if (r[10] && r[10] !== o.m) o.oldSet[r[10]] = 1;
          if (r[11]) o.np = r[11];
          // deskripsi mengikuti MB52 (utamakan plant home)
          setDesc(o, r[1], r[2], r[6], homePlants.indexOf(pl) >= 0);
          o.st[pl] = (o.st[pl] || 0) + r[5];
          if (r[7] != null) o.stv[pl] = (o.stv[pl] || 0) + r[7];
          o.rows.push({ plant: pl, sloc: r[3], batch: r[4], qty: r[5], uom: r[6], value: r[7], cur: r[8], transit: r[9] });
        });
      });
    }

    // deskripsi New KIMAP dari padanan (bila belum ada baris New KIMAP di plant home)
    if (ds.stock) {
      var knew = ds.stock.knew || {};
      Object.keys(km).forEach(function (old) { if (!knew[km[old][0]]) knew[km[old][0]] = km[old][1]; });
      Object.keys(knew).forEach(function (c) {
        var o = mats.get(c);
        if (o && knew[c] && o.dr < 2.5) { if (o.d && o.d !== knew[c]) o.oldD[o.d] = 1; o.d = knew[c]; o.dr = 2.5; }
      });
    }
    var oaMap = new Map();
    if (ds.oa) {
      ds.oa.rows.forEach(function (l) {
        var o = mat(l.m);
        if (alias[l.m]) { if (l.d) o.oldD[l.d] = 1; if (!o.d) { o.d = l.d; o.u = l.u; } }
        else if (!o.d) { o.d = l.d; o.u = l.u; }
        var line = Object.assign({ key: l.po + '/' + l.item, active: !l.ve || l.ve >= today }, l);
        line.pgRank = pgRank(l.pg); line.main = line.pgRank < 99;
        o.oa.push(line);
        var h = oaMap.get(l.po);
        if (!h) {
          h = { po: l.po, vendor: l.vendor, vendorCode: l.vendorCode, pg: l.pg, vs: l.vs, ve: l.ve, cur: l.cur,
            tgtHdr: l.tgtHdr, totalOpen: l.totalOpen, docDate: l.docDate, lines: [], active: line.active, main: line.main };
          oaMap.set(l.po, h);
        }
        if (l.ve && (!h.ve || l.ve > h.ve)) { h.ve = l.ve; h.active = h.ve >= today; }
        // Total open value & Target value adalah nilai header kontrak; di sebagian export item pertama tercatat 0 → pakai yang terbesar
        if ((l.totalOpen || 0) > (h.totalOpen || 0)) h.totalOpen = l.totalOpen;
        if ((l.tgtHdr || 0) > (h.tgtHdr || 0)) h.tgtHdr = l.tgtHdr;
        h.lines.push(line);
      });
    }

    var mb51Max = ds.mb51 && ds.mb51.max ? ds.mb51.max.slice(0, 7) : null;
    if (ds.mb51) {
      Object.keys(ds.mb51.agg).forEach(function (m) {
        var a = ds.mb51.agg[m];
        var o = mat(m);
        if (alias[m] && a.d) o.oldD[a.d] = 1;
        if (!o.d) { o.d = a.d; o.u = a.u; }
        if (!o.useSrc) { o.use = a.p; o.useSrc = 1; return; }
        // gabungan pemakaian Old KIMAP + New KIMAP (salinan, data asli tidak diubah)
        var u = {};
        [o.use, a.p].forEach(function (src) {
          Object.keys(src).forEach(function (pl) {
            var d = u[pl] || (u[pl] = {});
            Object.keys(src[pl]).forEach(function (k) { d[k] = (d[k] || 0) + src[pl][k]; });
          });
        });
        o.use = u;
      });
    }

    var dataYear = mb51Max ? +mb51Max.slice(0, 4) : new Date().getFullYear();
    var histYear = settings.historyYear || (dataYear - 1);
    var last12 = [];
    if (mb51Max) for (var i = 11; i >= 0; i--) last12.push(addMonths(mb51Max, -i));

    // Klasifikasi aging — Pedoman Pengelolaan Logistik SHU A7-009/PHE52000/2023-S9:
    // Fast = dipakai >=1x dalam 1 tahun; Moderate = maks. 1x dalam 2 tahun;
    // Slow = maks. 1x dalam 5 tahun; Deadstock = >5 tahun tanpa pemakaian.
    function monthsBetween(a, b) { return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); }
    var mb51Span = mb51Max && ds.mb51.min ? monthsBetween(ds.mb51.min.slice(0, 7), mb51Max) : 0;
    function agingOf(hu) {
      if (!mb51Max) return null;
      var last = Object.keys(hu).filter(function (ym) { return hu[ym] > 0; }).sort().pop();
      if (!last) return mb51Span >= 60 ? 'DS' : null;
      var age = monthsBetween(last, mb51Max);
      if (age < 12) return 'FM';
      if (age < 24) return 'MM';
      if (age < 60) return 'SM';
      return 'DS';
    }
    var fieldPlantIdx = {};
    settings.fields.forEach(function (f, i) { f.plants.forEach(function (p) { fieldPlantIdx[p] = i; }); });

    var list = [];
    root.Search.beginIndex();
    mats.forEach(function (o) {
      // teks rusak encoding (data lama yang sudah tersimpan)
      if (root.Parser && root.Parser.fixText) {
        o.d = root.Parser.fixText(o.d);
        Object.keys(o.oldD).forEach(function (k) { var f = root.Parser.fixText(k); if (f !== k) { delete o.oldD[k]; o.oldD[f] = 1; } });
      }
      o.old = Object.keys(o.oldSet).sort(); delete o.oldSet; delete o.useSrc; delete o.dr;
      delete o.oldD[o.d];
      o.oldDesc = Object.keys(o.oldD); delete o.oldD;
      o.ix = root.Search.prepare(o.m, o.d, o.np ? o.old.concat([o.np]) : o.old, o.oldDesc.join(' '));
      // stok per field
      o.fs = settings.fields.map(function (f) {
        var q = 0, has = false;
        f.plants.forEach(function (p) { if (o.st[p] != null || plantsAll[p]) { q += o.st[p] || 0; has = true; } });
        return has ? q : null;
      });
      // stok di luar kolom utama (field lain + plant tak terdaftar)
      o.other = 0; o.otherPlants = [];
      Object.keys(o.st).forEach(function (p) {
        var fi = fieldPlantIdx[p];
        if ((fi == null || !settings.fields[fi].main) && o.st[p] > 0) { o.other += o.st[p]; o.otherPlants.push(p); }
      });
      // pemakaian di field home
      var hu = {};
      homePlants.forEach(function (p) {
        var u = o.use[p]; if (!u) return;
        Object.keys(u).forEach(function (k) { var ym = k.slice(0, 7); hu[ym] = (hu[ym] || 0) + u[k]; });
      });
      o.homeUse = hu;
      o.useY = {};
      Object.keys(hu).forEach(function (ym) { var y = ym.slice(0, 4); o.useY[y] = (o.useY[y] || 0) + hu[ym]; });
      o.spark = last12.map(function (ym) { return hu[ym] || 0; });
      o.avg12 = o.spark.reduce(function (a, b) { return a + b; }, 0) / 12;
      o.hist = o.useY[histYear] || 0;
      o.aging = agingOf(hu);
      o.lastUse = Object.keys(hu).filter(function (ym) { return hu[ym] > 0; }).sort().pop() || null;
      o.ytd = o.useY[dataYear] || 0;
      // kontrak: aktif dulu, lalu PG prioritas (X07 > X02 > lainnya), lalu harga termurah
      o.oa.sort(function (a, b) {
        if (a.active !== b.active) return a.active ? -1 : 1;
        if (a.pgRank !== b.pgRank) return a.pgRank - b.pgRank;
        if (a.cur !== b.cur) return a.cur === 'IDR' ? -1 : 1;
        return a.price - b.price;
      });
      o.oaMain = o.oa.filter(function (l) { return l.main; });
      o.oaOther = o.oa.filter(function (l) { return !l.main; });
      // harga & kontrak yang ditampilkan hanya dari PG utama
      o.bestOA = o.oaMain.filter(function (l) { return l.active; })[0] || null;
      o.otherOA = o.oaOther.filter(function (l) { return l.active; })[0] || null;
      // harga rata-rata stok (MAP) dari nilai MB52
      var mq = 0, mv = 0;
      Object.keys(o.stv).forEach(function (p) { if (o.st[p] > 0) { mq += o.st[p]; mv += o.stv[p]; } });
      o.map = mq > 0 ? mv / mq : null;
      o.homeStock = o.fs[settings.fields.indexOf(home)] || 0;
      o.zoneStock = o.fs.reduce(function (a, b, i) { var f = settings.fields[i]; return a + (f === home || !f.main ? 0 : (b || 0)); }, 0);
      list.push(o);
    });

    // cari dengan Old KIMAP juga menemukan materialnya (New KIMAP)
    mats.get = function (code) { return Map.prototype.get.call(this, code) || (alias[code] ? Map.prototype.get.call(this, alias[code]) : undefined); };
    return {
      alias: alias,
      codesOf: function (m) { var o = mats.get(m); return o ? [o.m].concat(o.old || []) : [m]; },
      mats: mats, list: list, oaMap: oaMap, plantsAll: Object.keys(plantsAll).sort(), plantDates: plantDates,
      home: home, homePlants: homePlants, homeDate: homePlants.map(function (p) { return plantDates[p]; }).filter(Boolean).sort().pop() || null,
      dataYear: dataYear, histYear: histYear, last12: last12, mb51Max: mb51Max, today: today,
      fieldOfPlant: function (p) { var i = fieldPlantIdx[p]; return i == null ? null : settings.fields[i]; }
    };
  }

  root.Model = { PG_MAIN: PG_MAIN, DEFAULT_SETTINGS: DEFAULT_SETTINGS, ingest: ingest, build: build, addMonths: addMonths };
})(this);
