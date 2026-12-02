/*
 * Parser file Excel SAP (MB52 / ZMB52, ME3N, MB51).
 * Dipakai di Web Worker (worker.js) maupun di halaman utama (fallback).
 * Jenis file dideteksi otomatis dari nama kolom, jadi urutan/nama sheet bebas.
 */
(function (root) {
  'use strict';

  // Movement type yang dihitung sebagai pemakaian (Goods Issue + reversal-nya)
  var GI_MVT = { 201: 1, 202: 1, 221: 1, 222: 1, 261: 1, 262: 1, 291: 1, 292: 1, 949: 1, 950: 1, 963: 1, 964: 1 };

  var SPECS = {
    mb51: {
      req: ['movement type', 'posting date', 'quantity', 'material', 'plant'],
      cols: {
        plant: ['plant'], material: ['material'], desc: ['material description'],
        mvt: ['movement type'], qty: ['quantity'], uom: ['base unit of measure', 'unit of entry'],
        date: ['posting date'],
        // kolom detail untuk Analisa Material (opsional)
        sloc: ['storage location'], mvtText: ['movement type text'], amount: ['amount in lc', 'amount in local currency'],
        doc: ['material document'], res: ['reservation'], txt: ['document header text'], user: ['user name'],
        po: ['purchase order'], ref: ['reference']
      }
    },
    me3n: {
      req: ['purchasing document', 'material', 'net price'],
      cols: {
        po: ['purchasing document'], item: ['item'], vs: ['validity per. start', 'validity period start'],
        ve: ['validity period end', 'validity per. end'], material: ['material'], desc: ['short text'],
        uom: ['order unit'], price: ['net price'], tgtHdr: ['target val. (header)', 'target value (header)'],
        cur: ['currency'], rel: ['released value'], open: ['open value'], openQty: ['open target quantity'],
        tgtQty: ['target quantity'], pg: ['purchasing group'], docDate: ['document date'],
        vendor: ['vendor/supplying plant', 'vendor', 'supplier'], totalOpen: ['total open value'], plant: ['plant']
      }
    },
    mb52: {
      // layout lama (/BRANJANGAN) & layout ZMB52 baru (Plnt, Unrestr., BUn, Matl no., SL)
      req: [['plant', 'plnt'], 'material', ['unrestricted', 'unrestr.']],
      cols: {
        plant: ['plant', 'plnt'], material: ['material'], desc: ['material description'], qty: ['unrestricted', 'unrestr.'],
        uom: ['base unit of measure', 'bun'], sloc: ['storage location', 'sloc'], batch: ['batch'],
        value: ['value unrestricted', 'total value'], cur: ['currency', 'crcy'], transit: ['stock in transit', 'transit and transfer', 'trans./tfr'], blocked: ['blocked'],
        df: ['df stor. loc. level', 'df at storage location level', 'deletion flag', 'df stor.loc.level', 'sl'],
        // Old material number = Old KIMAP (setelah migrasi KIMAP)
        old: ['matl no.', 'old material number', 'old matl number', 'old material no.', 'old kimap']
      }
    },
    // Padanan migrasi KIMAP: Old KIMAP -> New KIMAP (kode lengkap)
    kmap: {
      req: ['old kimap', ['new kimap (kode lengkap)', 'new kimap']],
      cols: {
        old: ['old kimap'], nw: ['new kimap (kode lengkap)', 'new kimap'], trunc: ['new kimap (tampilan zmb52)'],
        alt: ['old mat. no. di zmb52 (bila berbeda)', 'old mat. no. di zmb52'],
        desc: ['deskripsi new kimap', 'deskripsi', 'material description']
      }
    }
  };
  var ORDER = ['mb51', 'me3n', 'mb52', 'kmap'];
  var OLD_RE = /^[A-Z]\d{9}$/;                 // format Old KIMAP, mis. K180900047
  var TRUNC_RE = /^(\d{9}|[A-Z]\d{8})$/;       // New KIMAP terpotong 9 karakter oleh export ZMB52
  var idLocale = false;                         // angka teks format Indonesia (1.234,5) pada file teks SAP

  function normHead(h) {
    return String(h == null ? '' : h).toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function classifyRow(row) {
    if (!row || !row.length) return null;
    var heads = row.map(normHead);
    for (var i = 0; i < ORDER.length; i++) {
      var spec = SPECS[ORDER[i]];
      var ok = spec.req.every(function (r) { return [].concat(r).some(function (x) { return heads.indexOf(x) >= 0; }); });
      if (!ok) continue;
      var map = {};
      Object.keys(spec.cols).forEach(function (k) {
        var names = spec.cols[k];
        for (var j = 0; j < names.length; j++) {
          var idx = heads.indexOf(names[j]);
          if (idx >= 0) { map[k] = idx; break; }
        }
      });
      return { type: ORDER[i], map: map };
    }
    return null;
  }

  // Perbaiki teks rusak encoding dari SAP (UTF-8 terbaca sebagai Windows-1252), mis. "â‰¥" -> "≥", "Â·" -> "·"
  var CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A,
    0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  var MOJI_C = '[\\u0080-\\u00BF\\u0152\\u0153\\u0160\\u0161\\u0178\\u017D\\u017E\\u0192\\u02C6\\u02DC\\u2013\\u2014\\u2018-\\u201E\\u2020-\\u2022\\u2026\\u2030\\u2039\\u203A\\u20AC\\u2122]';
  var MOJI_RE = new RegExp('[\\u00C2-\\u00DF]' + MOJI_C + '|[\\u00E0-\\u00EF]' + MOJI_C + '{2}|[\\u00F0-\\u00F4]' + MOJI_C + '{3}', 'g');
  function fixText(s) {
    if (!s || typeof s !== 'string' || typeof TextDecoder === 'undefined') return s;
    return s.replace(MOJI_RE, function (seq) {
      var bytes = [];
      for (var i = 0; i < seq.length; i++) {
        var c = seq.charCodeAt(i), b = c < 256 ? c : CP1252[c];
        if (b == null) return seq;
        bytes.push(b);
      }
      try { return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); } catch (e) { return seq; }
    });
  }

  function str(v) {
    if (v == null) return '';
    return fixText(String(v).trim());
  }

  function num(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return v;
    var s = String(v).trim().replace(/\s/g, '');
    var neg = false;
    if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); } // format SAP "15-"
    if (idLocale && /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 4.346 = 4346
    if (/^-?[\d.]+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
    var n = parseFloat(s);
    if (isNaN(n)) return 0;
    return neg ? -n : n;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  // Hasil: 'YYYY-MM-DD' atau null
  function xlDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') {
      var d = new Date(Math.round((v - 25569) * 86400000));
      return d.toISOString().slice(0, 10);
    }
    if (v instanceof Date) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    var s = String(v).trim(), m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + pad(+m[2]) + '-' + pad(+m[3]);
    if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/))) return m[3] + '-' + pad(+m[2]) + '-' + pad(+m[1]);
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + pad(+m[1]) + '-' + pad(+m[2]);
    return null;
  }

  // Tebak tanggal data dari nama file, contoh "10.14_ZMB52" -> 14 Okt, "ME3N_100_10122026" -> 12 Okt 2026
  function localDay(t) { if (!t) return null; var d = new Date(t); return isNaN(d) ? null : d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // Tebak tanggal data dari nama file. Nama bisa ditulis bulan.tanggal (11.30) ATAU tanggal.bulan (02.12):
  // semua kemungkinan yang valid (tidak di masa depan) dikumpulkan, lalu dipilih yang paling dekat dengan
  // tanggal file disimpan (lastModified); tanpa itu, yang paling baru.
  // Contoh "02.12_ZMB52" (disimpan 2 Des) -> 2 Des, "11.30_ZMB52" -> 30 Nov, "ME3N_100_10122026" -> 12 Okt / 10 Des.
  function guessDate(name, fallback) {
    var now = new Date();
    var y = now.getFullYear();
    var todayStr = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()); // tanggal lokal (WIB), bukan UTC
    function valid(yy, mm, dd) {
      if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
      var s = yy + '-' + pad(mm) + '-' + pad(dd);
      return s <= todayStr ? s : null;
    }
    function days(s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000; }
    function pick(list) {
      list = list.filter(Boolean);
      if (!list.length) return null;
      if (fallback) { var f = days(fallback); return list.sort(function (a, b) { return Math.abs(days(a) - f) - Math.abs(days(b) - f) || (a < b ? 1 : -1); })[0]; }
      return list.sort().pop();
    }
    var base = String(name || '').replace(/\.[a-z]+$/i, '');
    var m = base.match(/(?:^|[^\d])(\d{2})(\d{2})(\d{4})(?!\d)/);
    if (m) {
      var a = pick([valid(+m[3], +m[1], +m[2]), valid(+m[3], +m[2], +m[1])]);
      if (a) return a;
    }
    // 6 digit MMDDYY / DDMMYY, mis. "Aggregated_ME3N_100_110826" -> 8 Nov 2026
    m = base.match(/(?:^|[^\d])(\d{2})(\d{2})(\d{2})(?!\d)/);
    if (m) {
      var c6 = pick([valid(2000 + +m[3], +m[1], +m[2]), valid(2000 + +m[3], +m[2], +m[1])]);
      if (c6) return c6;
    }
    m = base.match(/(?:^|[^\d])(\d{1,2})[.\-](\d{1,2})(?![\d.])/);
    if (m) {
      var b = pick([valid(y, +m[1], +m[2]), valid(y, +m[2], +m[1]), valid(y - 1, +m[1], +m[2]), valid(y - 1, +m[2], +m[1])]);
      if (b) return b;
    }
    return fallback || todayStr;
  }

  function vendorSplit(v) {
    var s = str(v);
    var m = s.match(/^(\S+)\s{2,}(.*)$/) || s.match(/^(\d+)\s+(.*)$/);
    return m ? { code: m[1], name: m[2].trim() } : { code: '', name: s };
  }

  function sheetRows(XLSX, ws) {
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
  }

  function extractMB52(rows, hr, c) {
    var out = [], plants = {}, deleted = 0;
    for (var i = hr + 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r) continue;
      var plant = str(r[c.plant]), mat = str(r[c.material]).toUpperCase();
      if (!plant || !mat) continue;
      var qty = num(r[c.qty]);
      // DF stor. loc. level = X -> material sudah ditandai hapus di SAP, tidak dipakai (kecuali masih ada stok)
      if (c.df != null && str(r[c.df]) && !qty) { deleted++; continue; }
      plants[plant] = 1;
      var old = c.old != null ? str(r[c.old]).toUpperCase() : '';
      out.push([
        plant, mat, str(r[c.desc]), str(r[c.sloc]), str(r[c.batch]),
        qty, str(r[c.uom]),
        c.value != null ? num(r[c.value]) : null,
        c.cur != null ? str(r[c.cur]) : '',
        c.transit != null ? num(r[c.transit]) : 0,
        OLD_RE.test(old) && old !== mat ? old : '', '', old
      ]);
    }
    return { type: 'mb52', plants: Object.keys(plants).sort(), rows: out, hasValue: c.value != null, deleted: deleted, hasOld: c.old != null };
  }

  function extractKmap(rows, hr, c) {
    // pairs: Old KIMAP -> [New, deskripsi]; keys: Old Mat. No. di ZMB52 -> New; news: New -> deskripsi
    var pairs = {}, keys = {}, news = {}, n = 0;
    for (var i = hr + 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r) continue;
      var nw = str(r[c.nw]).toUpperCase(), desc = c.desc != null ? str(r[c.desc]) : '';
      if (!nw || TRUNC_RE.test(nw) || OLD_RE.test(nw)) continue;
      news[nw] = desc;
      // many-to-one: "I530900299; I530900306"
      str(r[c.old]).toUpperCase().split(/[;,\s]+/).forEach(function (old) {
        if (!OLD_RE.test(old) || old === nw) return;
        if (!pairs[old]) n++;
        pairs[old] = [nw, desc];
      });
      var alt = c.alt != null ? str(r[c.alt]).toUpperCase() : '';
      if (alt) keys[alt] = nw;
    }
    return { type: 'kmap', pairs: pairs, keys: keys, news: news, n: n };
  }

  function extractME3N(rows, hr, c) {
    var out = [];
    for (var i = hr + 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r) continue;
      var po = str(r[c.po]), mat = str(r[c.material]);
      if (!po || !mat) continue;
      var v = vendorSplit(r[c.vendor]);
      out.push({
        po: po, item: str(r[c.item]), vs: xlDate(r[c.vs]), ve: xlDate(r[c.ve]),
        m: mat, d: str(r[c.desc]), u: str(r[c.uom]), price: num(r[c.price]),
        cur: str(r[c.cur]) || 'IDR', tgtHdr: num(r[c.tgtHdr]), rel: num(r[c.rel]), open: num(r[c.open]),
        openQty: num(r[c.openQty]), tgtQty: num(r[c.tgtQty]), pg: str(r[c.pg]), docDate: xlDate(r[c.docDate]),
        vendor: v.name, vendorCode: v.code, totalOpen: num(r[c.totalOpen])
      });
    }
    return { type: 'me3n', rows: out };
  }

  function extractMB51(rows, hr, c) {
    var agg = {}, plants = {}, min = null, max = null, used = 0;
    // Detail semua transaksi (semua movement type) per material: [tgl, plant, sloc, mvt, qty, nilai, mat.doc, reservasi, header text, user, PO, reference]
    var det = {}, mt = {}, dPlants = {}, dmin = null, dmax = null, nDet = 0;
    var s2 = function (v) { return v == null ? '' : str(v); };
    for (var i = hr + 1; i < rows.length; i++) {
      var r = rows[i];
      if (!r) continue;
      var mvt = parseInt(r[c.mvt], 10);
      var plant = str(r[c.plant]), mat = str(r[c.material]);
      var date = xlDate(r[c.date]);
      if (!plant || !mat || !date || !mvt) continue;
      (det[mat] || (det[mat] = [])).push([date, plant, c.sloc != null ? s2(r[c.sloc]) : '', mvt, num(r[c.qty]), c.amount != null ? num(r[c.amount]) : 0,
        c.doc != null ? s2(r[c.doc]) : '', c.res != null ? s2(r[c.res]) : '', c.txt != null ? s2(r[c.txt]) : '', c.user != null ? s2(r[c.user]) : '',
        c.po != null ? s2(r[c.po]) : '', c.ref != null ? s2(r[c.ref]) : '']);
      if (c.mvtText != null && !mt[mvt] && r[c.mvtText]) mt[mvt] = s2(r[c.mvtText]);
      dPlants[plant] = 1; nDet++;
      if (!dmin || date < dmin) dmin = date;
      if (!dmax || date > dmax) dmax = date;
      if (!GI_MVT[mvt]) continue;
      if (!min || date < min) min = date;
      if (!max || date > max) max = date;
      plants[plant] = 1;
      var a = agg[mat] || (agg[mat] = { d: str(r[c.desc]), u: str(r[c.uom]), p: {} });
      var p = a.p[plant] || (a.p[plant] = {});
      // Quantity GI bernilai negatif; pemakaian = -Quantity (disimpan per tanggal)
      p[date] = (p[date] || 0) - num(r[c.qty]);
      used++;
    }
    return { type: 'mb51', agg: agg, plants: Object.keys(plants).sort(), min: min, max: max, rows: used,
      det: { m: det, mt: mt, plants: Object.keys(dPlants).sort(), min: dmin, max: dmax, rows: nDet } };
  }

  // Export SAP "Spreadsheet/Unconverted" (.xls berisi teks UTF-16 dipisah tab): dibaca langsung sebagai teks
  // agar kode & angka format Indonesia (4.346 / 46,100) tidak salah dibaca
  function textRows(data) {
    var enc = data[0] === 0xFF && data[1] === 0xFE ? 'utf-16le' : data[0] === 0xFE && data[1] === 0xFF ? 'utf-16be' : null;
    if (!enc) return null;
    var txt = new TextDecoder(enc).decode(data).replace(/^\uFEFF/, '');
    return txt.split(/\r?\n/).filter(function (l) { return l.replace(/\t/g, '').trim(); }).map(function (l) {
      return l.split('\t').map(function (v) { v = v.trim(); return v === '' ? null : v; });
    });
  }
  function extract(f, rows) {
    return f.type === 'mb52' ? extractMB52(rows, f.hr, f.map)
      : f.type === 'me3n' ? extractME3N(rows, f.hr, f.map)
        : f.type === 'kmap' ? extractKmap(rows, f.hr, f.map)
          : extractMB51(rows, f.hr, f.map);
  }

  function parseFile(XLSX, buf, name, lastModified) {
    var data = new Uint8Array(buf);
    var fb0 = localDay(lastModified);
    var tr = textRows(data);
    if (tr) {
      for (var t = 0; t < Math.min(tr.length, 15); t++) {
        var cl = classifyRow(tr[t]);
        if (!cl) continue;
        idLocale = true;
        try { var res0 = extract({ type: cl.type, hr: t, map: cl.map }, tr); } finally { idLocale = false; }
        res0.sheet = 'teks';
        return { name: name, date: guessDate(name, fb0), parts: [res0] };
      }
    }
    var wb0 = XLSX.read(data, { type: 'array', sheetRows: 12 });
    var found = [];
    wb0.SheetNames.forEach(function (sn) {
      var rows = sheetRows(XLSX, wb0.Sheets[sn]);
      for (var r = 0; r < rows.length; r++) {
        var cls = classifyRow(rows[r]);
        if (cls) { found.push({ sheet: sn, type: cls.type, hr: r, map: cls.map }); break; }
      }
    });
    if (!found.length) {
      throw new Error('Format tidak dikenali. Pastikan file berisi export SAP MB52/ZMB52, ME3N, MB51, atau Padanan KIMAP (kolom Old KIMAP & New KIMAP) dengan baris judul kolom asli.');
    }
    var wb = XLSX.read(data, { type: 'array', sheets: found.map(function (f) { return f.sheet; }), dense: true });
    var fb = localDay(lastModified);
    var parts = found.map(function (f) {
      var rows = sheetRows(XLSX, wb.Sheets[f.sheet]);
      var res = extract(f, rows);
      res.sheet = f.sheet;
      return res;
    });
    return { name: name, date: guessDate(name, fb), parts: parts };
  }

  root.Parser = { fixText: fixText, parseFile: parseFile, guessDate: guessDate, xlDate: xlDate, num: num };
})(typeof self !== 'undefined' ? self : this);
