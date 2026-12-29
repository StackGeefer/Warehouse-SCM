/*
 * Angkutan Berat — Checklist Inspection (TKO B8-079/PHE04000/2026-S9 Pengelolaan Keselamatan Transportasi di Darat).
 *
 * Sekali isi (Operator HSSE / pengemudi) dari data Riwayat Armada (reservasi yang dibuat Mandor) menghasilkan:
 *   - F004 Daftar Periksa Pemeriksaan Sebelum Perjalanan (Pre-Journey Inspection Checklist) — Lampiran 6
 *   - F001 Formulir Penilaian Awal Perjalanan (Pre-Journey Assessment) — Lampiran 3
 *   - F002 Formulir Evaluasi Rencana Pengelolaan Perjalanan (JMP) — Lampiran 4, hanya bila wajib (Lampiran 3 bagian 4)
 *   - F003 Daftar Periksa Pengelolaan Keselamatan Transportasi di Darat (LTS) — Lampiran 5
 * Approval: F004 + F001 + F003 sekali approve oleh Mandor (Pemilik Pekerjaan) / Owner / Co-Owner — tanda tangan tertempel.
 * JMP: approve Owner / Co-Owner (Fungsi Pengguna tanda tangan manual) — approve hanya menghapus tanda DRAFT.
 * Data: data/fleet/cek/YYYY-MM.js (terenkripsi) + YYYY-MM-ttd.js (tanda tangan pengemudi, dimuat saat cetak PDF).
 */
(function (root) {
  'use strict';
  var DIR = 'data/fleet/cek/';
  // Alur: dibuat Operator/HSSE -> Review HSSE (tanda tangan reviewer) -> Approval Mandor / Owner / Co-Owner
  // Unit Inspection (F004 harian) tanpa approval: langsung "Tersubmit" dengan tanda tangan operator/pengemudi
  var ST = { review: 'Menunggu Review HSSE', pending: 'Menunggu Approval', ok: 'Disetujui', no: 'Ditolak', done: 'Tersubmit' };
  var ST_CLS = { 'Menunggu Review HSSE': 'warn', 'Menunggu Approval': 'warn', 'Disetujui': 'ok', 'Ditolak': 'bad', 'Tersubmit': 'ok' };
  var TAB_UNIT = 'Unit Inspection';
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var TKO = 'TKO No. B8-079/PHE04000/2026-S9';
  var DRAFT_KEY = 'mw:cek-draft:';
  // Penyimpanan 24 bulan (2 tahun): bulan ke-25 masuk -> bulan paling lama (+ tanda tangannya) dihapus otomatis.
  // Pengingat download arsip tahunan aktif mulai 1 Januari 2028.
  var KEEP_MONTHS = 24, REMIND_FROM = '2028-01-01', IDXP = DIR + 'index.js';
  // Checklist Perjalanan dibuat & ditandatangani Dispatcher / HSSE (tanpa review), lalu langsung ke approval
  var MAKERS = [['Dispatcher', ['Iskandar', 'Safrinal']], ['HSSE', ['Dandi', 'Agus']]];
  // Moving Rig: semua armada lewat jalur yang sama -> satu kali isi, hasilnya checklist per kendaraan
  var GROUP_RE = /^moving\s*rig/i;

  // ---------- F004 Pre-Journey Inspection Checklist (Lampiran 6) ----------
  var PJI = [
    { sec: 'Kunci Kontak dalam Keadaan Mati', groups: [
      { n: 1, t: 'Kondisi Kendaraan', q: 'Apakah bagian-bagian berikut dalam kondisi baik?', items: ['Body, pintu', 'Kaca jendela, kaca depan dan belakang', 'Wiper', 'Kaca spion luar', 'Plat nomor', 'Lampu-lampu', 'Ban dan tekanan udara ban'] },
      { n: 2, t: 'Keadaan Mesin', q: 'Apakah bagian-bagian berikut dalam keadaan baik atau tidak bocor?', items: ['Minyak pelumas mesin', 'Minyak transmisi', 'Minyak rem', 'Engine mounting', 'Belting'] },
      { n: 3, t: 'Pendingin Mesin', q: 'Apakah bagian-bagian berikut dalam keadaan baik?', items: ['Radiator', 'Pompa radiator', 'Selang dan klem untuk air radiator'] },
      { n: 4, t: 'Bahan Bakar', q: 'Apakah bagian-bagian berikut dalam keadaan baik?', items: ['Tangki bahan bakar', 'Saluran dan selang bahan bakar'] },
      { n: 5, t: 'Listrik', q: 'Apakah bagian-bagian berikut dalam keadaan baik?', items: ['Alternator', 'Sambungan', 'Kabel-kabel', 'Baterai dan airnya'] },
      { n: 6, t: 'AC', q: 'Apakah bagian-bagian berikut dalam keadaan baik?', items: ['Compressor/mounting', 'Selang', 'Kabel-kabel'] }
    ] },
    { sec: 'Kunci Kontak dalam Keadaan Hidup', groups: [
      { n: 1, t: 'Kelengkapan Kendaraan', q: 'Apakah bagian-bagian berikut berfungsi?', items: ['Kunci pintu', 'Power windows', 'Wipers', 'Kaca spion luar', 'Power steering'] },
      { n: 2, t: 'Indikator', q: 'Apakah indikator-indikator berikut berfungsi?', items: ['Temperatur mesin', 'Minyak pelumas', 'Bahan bakar', 'Speedometer', 'RPM mesin', 'Rem tangan', 'Pintu'] },
      { n: 3, t: 'Lampu', q: 'Apakah lampu-lampu sebagai berikut berfungsi?', items: ['Lampu besar', 'Lampu dim', 'Lampu hazard', 'Lampu sign', 'Lampu mundur', 'Lampu dalam mobil', 'Lampu rem'] },
      { n: 4, t: 'Pendingin Mesin', q: 'Apakah kipas untuk pendingin mesin berfungsi?', items: [] },
      { n: 5, t: 'Rem', q: 'Apakah bagian-bagian berikut berfungsi?', items: ['Rem utama', 'Rem tangan/parkir'] }
    ] },
    { sec: 'Kelengkapan Lainnya dan Surat-Surat', groups: [
      { n: 1, t: 'Rem tangan/parkir', items: [] },
      { n: 2, t: 'Dongkrak, kunci roda, dan kunci-kunci lainnya', items: [] },
      { n: 3, t: 'Segitiga pengaman', items: [] },
      { n: 4, t: 'Kotak P3K dan isinya', items: [] },
      { n: 5, t: 'STNK, SIM dan surat-surat lainnya', items: [] }
    ] }
  ];
  // daftar butir yang dijawab: [key, label, gi (grup)]
  var PJI_KEYS = [];
  PJI.forEach(function (s, si) {
    s.groups.forEach(function (g) {
      if (!g.items.length) PJI_KEYS.push([si + '.' + g.n, g.t]);
      else g.items.forEach(function (it, ii) { PJI_KEYS.push([si + '.' + g.n + '.' + ii, it]); });
    });
  });

  // ---------- F001 Faktor eskalasi (Lampiran 3 bagian 3) ----------
  var ESC = ['Kabut atau asap', 'Drainase yang buruk/jalan sering berlumpur', 'Keterbatasan lebar jalan', 'Kondisi permukaan jalan yang buruk',
    'Terdapat lokasi dengan batas beban maksimum (jembatan)', 'Waktu berkendara (malam hingga menjelang matahari terbit)',
    'Pengemudi tidak berpengalaman dengan jalur perjalanan yang akan ditempuh', 'Cuaca buruk (hujan, jarak pandang terbatas, banyak genangan air, banjir, dll)',
    'Kondisi fatigue pada pengemudi', 'Terdapat kondisi ancaman pada keamanan (security threats)', 'Batu es', 'Force Majeure', 'Lainnya'];

  // ---------- F002 JMP: penilaian risiko (Lampiran 4) ----------
  var JMP = [
    { k: 'a', t: 'Jarak Perjalanan', o: [['0 - 50 KM', 1], ['51 - 100 KM', 2], ['101 - 200 KM', 3], ['201 - 300 KM', 4], ['> 300 KM', 5]] },
    { k: 'b', t: 'Cuaca', o: [['Cerah', 1], ['Mendung', 2], ['Hujan Ringan', 3], ['Hujan Lebat', 4], ['Banjir', 5]] },
    { k: 'c', t: 'Waktu Berkendara', o: [['07.00 - 15.59', 1], ['05.00 - 06.59', 2], ['16.00 - 18.59', 3], ['19.00 - 21.59', 4], ['22.00 - 04.59', 5]] },
    { k: 'd', t: 'Kondisi Jalan', o: [['Aspal', 1], ['Berlubang', 2], ['Tanah Padat', 3], ['Berbatu', 4], ['Berlumpur', 5]] },
    { k: 'e', t: 'Situasi Keamanan', o: [['Tidak ada masalah yang diketahui', 0], ['Masalah yang mungkin diketahui', 20]] },
    { k: 'f', t: 'Kelas Jalan', o: [['Jalan Tol', 1], ['Jalan Perkotaan', 2], ['Jalan Provinsi', 3], ['Jalan Pedesaan', 4], ['Jalan Proyek', 5]] },
    { k: 'g', t: 'Lama Perjalanan', o: [['< 1 jam', 1], ['1 - 3 jam', 2], ['3 < jam < 6', 3], ['6 < jam < 9', 4], ['> 9 jam', 5]] },
    { k: 'h', t: 'Kepadatan Jalan', o: [['Lancar', 1], ['Ramai Lancar', 2], ['Padat', 3], ['Macet', 4], ['Macet Total', 5]] },
    { k: 'i', t: 'Jumlah Kendaraan & Penumpang', o: [['2+ kendaraan, 1+ penumpang per kendaraan', 1], ['1+ kendaraan, 1+ penumpang', 2], ['1 kendaraan berat, 1 penumpang', 3], ['1 kendaraan ringan tanpa penumpang', 3], ['1 kendaraan berat tanpa penumpang', 6]] },
    { k: 'j', t: 'Tempat Parkir', o: [['Luas, permukaan rata, terang', 1], ['Kondisi permukaan miring, kurang terang', 2], ['Area sempit, sulit bermanuver, cenderung gelap', 3], ['Lokasi parkir tidak diketahui', 4], ['Lokasi parkir tidak ada', 5]] },
    { k: 'k', t: 'Tempat Istirahat Pengemudi', o: [['Ada dan sangat memadai untuk istirahat', 1], ['Ada, tetapi cukup memadai untuk istirahat', 2], ['Ada, tetapi kurang memadai untuk istirahat', 3], ['Ada, tetapi tidak memadai untuk istirahat', 4], ['Tidak ada', 5]] },
    { k: 'l', t: 'Persyaratan Pengawalan Keamanan', o: [['Tidak perlu pendampingan', 0], ['Pengawalan polisi di dalam kendaraan Perusahaan dengan 1 atau 2 petugas', 2], ['Patroli berawak tunggal', 10], ['Patroli berawak ganda', 20]] }
  ];
  var SPEED = [['tol', 'Jalan tol'], ['antar', 'Jalan antar kota'], ['dalam', 'Jalan dalam kota'], ['mukim', 'Jalan pemukiman'], ['kantor', 'Area perkantoran'], ['field', 'Area fasilitas/field']];
  // Batas kecepatan maksimum (km/jam): TKO B8-079 mengacu peraturan perundangan (PP 79/2013 ps. 23):
  // tol 100, antar kota 80, perkotaan 50, permukiman 30; area perkantoran & fasilitas/field: batas aman lokasi kerja
  var SPEED_DEF = { tol: '100', antar: '80', dalam: '50', mukim: '30', kantor: '30', field: '20' };
  function nowHM() { var d = new Date(); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  function riskCat(total) { return total > 27 ? 'Tinggi' : total >= 19 ? 'Sedang' : 'Rendah'; }

  // ---------- F003 Daftar Periksa LTS (Lampiran 5) ----------
  var LTS = [
    ['Sudah ada rencana untuk mengelola bahaya perjalanan', 'a. Rencana Manajemen Perjalanan mencakup dan pengemudi mengetahui: tujuan, rute yang akan ditempuh, lalu lintas lokal, kondisi cuaca dan jalan, kontak darurat yang ditunjuk. b. Pengemudi berwenang dan memiliki lisensi yang berlaku untuk mengoperasikan jenis kendaraan di wilayah geografis. c. Pengemudi telah mengalokasikan waktu dalam jadwal perjalanan untuk istirahat. d. Jika kendaraan dilengkapi dengan sistem pemantauan, sistem diaktifkan selama perjalanan.'],
    ['Pengemudi dalam kondisi bugar, beristirahat dengan baik dan waspada penuh', 'a. Pengemudi: cukup istirahat; bugar untuk melakukan perjalanan; tidak dalam pengaruh obat-obatan, alkohol, atau obat-obatan yang dapat mengganggu kemampuan mengemudi. b. Kontrol diterapkan untuk mengelola kelelahan pribadi, termasuk: waktu mengemudi maksimum; jam istirahat minimum sebelum mengemudi; jika berlaku, waktu istirahat selama perjalanan.'],
    ['Pengemudi terbiasa dengan jalan dan peraturan mengemudi setempat', 'a. Pengemudi memahami batas kecepatan, rambu-rambu lokal, dan komunikasi umum (misalnya, saluran radio yang akan digunakan, jika berlaku).'],
    ['Pengemudi menyadari bahaya jalan dan kondisi cuaca yang diantisipasi', 'a. Pengemudi telah memeriksa kondisi cuaca (hujan, es, banjir), lalu lintas, dan jalan (perkerasan, kerikil, pekerjaan jalan).'],
    ['Pemeriksaan keliling (Walk-around Inspection) sebelum perjalanan telah dilakukan untuk memastikan kendaraan yang dipilih layak untuk perjalanan tersebut', 'a. Pemeriksaan praperjalanan selesai dilakukan sebelum memulai perjalanan. b. Kendaraan: dalam kondisi berfungsi baik; layak untuk perjalanan; dilengkapi untuk mengantisipasi cuaca, kondisi jalan, dan keadaan darurat. c. Lakukan pemeriksaan menyeluruh 360° untuk memastikan kendaraan bebas dari bahaya sebelum melakukan perjalanan.'],
    ['Benda-benda di dalam dan luar kendaraan telah diamankan sebelum perjalanan', 'a. Sistem pengaman atau penahan tersedia dan mampu mengamankan muatan. b. Perkakas, peralatan, dan benda lepas lainnya dipindahkan atau diamankan baik di dalam maupun di luar kendaraan (misalnya, di kotak perkakas yang aman atau dengan jaring kargo). c. Jika berlaku, daftar periksa pengamanan muatan dilengkapi.'],
    ['Semua penumpang kendaraan menggunakan sabuk pengaman', 'a. Sabuk pengaman berfungsi dengan baik dan dikenakan dengan benar (misalnya, dengan sabuk pengaman tiga titik).'],
    ['Ada rencana untuk menghilangkan atau meminimalkan gangguan saat mengemudi', 'a. Pengemudi tidak boleh berinteraksi dengan telepon atau mengoperasikan perangkat seluler saat mengemudi: panggilan masuk harus dialihkan saat mengemudi; pengemudi akan berhenti di area aman untuk berinteraksi dengan telepon atau perangkat seluler apa pun. b. Perangkat pemetaan digital (misalnya, GPS/pemetaan/panduan arah) diprogram sebelum perjalanan.']
  ];

  root.CekModule = function (ctx) {
    var S = ctx.S, esc = ctx.esc, toast = ctx.toast, loading = ctx.loading;
    var C = S.cek = { months: {}, ttd: {}, sg: {}, filt: null, kind: '', month: null, form: null, trips: null, tripDate: null, unitDate: null };

    function $(s) { return document.querySelector(s); }
    function view() { return document.getElementById('view'); }
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
    function monthOf(d) { return String(d || '').slice(0, 7); }
    function prevMonth(m) { var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1; if (!mm) { y--; mm = 12; } return y + '-' + pad(mm); }
    function dmy(s) { if (!s) return '—'; var p = String(s).split('-'); return +p[2] + ' ' + BULAN[+p[1] - 1] + ' ' + p[0]; }
    function dmyS(s) { if (!s) return '—'; var p = String(s).split('-'); return +p[2] + ' ' + BULAN[+p[1] - 1].slice(0, 3) + ' ' + p[0]; }
    function fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); return d.getDate() + ' ' + BULAN[d.getMonth()].slice(0, 3) + ' ' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
    function me() { return S.user ? S.user.name : ''; }
    function pass() { return ctx.pass(); }
    function canCreate() { return ctx.canCreate(); }       // Unit Inspection: Operator, Dispatcher, HSSE, Mandor, Owner, Co-Owner
    function canCreateTrip() { return ctx.canCreateTrip(); } // Checklist Perjalanan: Dispatcher, HSSE (+ Owner / Co-Owner)
    function makerKey() { return 'mw:cek-maker:' + (S.user ? S.user.id : ''); }
    function canApprove() { return ctx.canApprove(); }     // Mandor, Owner, Co-Owner
    function canJmp() { return ctx.isOwner(); }            // Owner, Co-Owner
    function canReview() { return ctx.canReview(); }       // HSSE (+ Owner / Co-Owner)
    function isUnit(r) { return r.type === 'unit'; }
    function hasPji(r) { return r.type === 'unit' || (!r.type && r.pji); }   // checklist lama memuat F004
    function defaultTab() { return canApprove() ? ST.pending : canCreateTrip() ? 'Semua' : TAB_UNIT; }
    // Tanda tangan pejabat yang tertempel saat approve (siapa pun yang klik approve, termasuk Mandor):
    // tanggal dokumen GANJIL -> Owner Utama, GENAP -> Co-Owner (Co-Owner teratas di daftar Pengguna yang punya tanda tangan)
    function pejabat(date, signs) {
      var users = ctx.users() || [], day = +String(date || '').slice(8, 10) || 1;
      var withSign = function (u) { return u && signs[u.id] && signs[u.id].img; };
      var owner = users.filter(function (u) { return u.role === 'owner'; })[0];
      var co = users.filter(function (u) { return u.role === 'coowner' && withSign(u); })[0];
      var pick = day % 2 === 1 ? (withSign(owner) ? owner : co) : (co || (withSign(owner) ? owner : null));
      return pick ? { id: pick.id, sg: signs[pick.id], role: pick.role } : null;
    }
    function badge(st) { return '<span class="badge ' + (ST_CLS[st] || '') + '">' + esc(st) + '</span>'; }
    function clone(o) { return JSON.parse(JSON.stringify(o)); }
    function mpath(m) { return DIR + m + '.js'; }
    function tpath(m) { return DIR + m + '-ttd.js'; } // format lama (1 file besar per bulan) — hanya dibaca
    // Tanda tangan: 1 file kecil per tanda tangan, ditulis sekali (dulu 1 file 3 MB/bulan ditulis ulang tiap simpan -> repo membengkak)
    function sdir(m) { return DIR + 'ttd/' + m + '/'; }
    function spath(m, key) { return sdir(m) + String(key).replace(/:rev$/, '-rev').replace(/[^A-Za-z0-9_-]/g, '_') + '.js'; }
    async function loadSign(m, key) {
      var ck = m + '/' + key;
      if (Object.prototype.hasOwnProperty.call(C.sg, ck)) return C.sg[ck];
      var o = await pass().readJSON(spath(m, key)).catch(function () { return null; }), v;
      if (o) v = o.v || null;
      else { var T = await loadTtd(m).catch(function () { return {}; }); v = T[key] || null; }
      C.sg[ck] = v;
      return v;
    }

    // ---------- data ----------
    async function loadMonth(m, force) {
      if (C.months[m] && !force) return C.months[m];
      var d = await pass().readJSON(mpath(m));
      C.months[m] = (d && d.list) || [];
      return C.months[m];
    }
    async function loadTtd(m) {
      if (C.ttd[m]) return C.ttd[m];
      C.ttd[m] = (await pass().readJSON(tpath(m)).catch(function () { return null; })) || {};
      return C.ttd[m];
    }
    function visibleMonths() { var m = C.month || monthOf(today()); return C.month ? [m] : [m, prevMonth(m)]; }
    function allLoaded() {
      var out = [];
      visibleMonths().forEach(function (m) { (C.months[m] || []).forEach(function (r) { out.push(r); }); });
      return out.sort(function (a, b) { return (b.createdAt || '').localeCompare(a.createdAt || ''); });
    }
    function find(id) {
      var r = null;
      Object.keys(C.months).forEach(function (m) { (C.months[m] || []).forEach(function (x) { if (x.id === id) r = x; }); });
      return r;
    }
    async function loadIdx(force) {
      if (C.idx && !force) return C.idx;
      C.idx = (await pass().readJSON(IDXP).catch(function () { return null; })) || { months: [], exportedYears: {} };
      C.idx.exportedYears = C.idx.exportedYears || {};
      return C.idx;
    }
    // simpan atomik: file bulan (+ tanda tangan pengemudi bila ada) + daftar bulan; bulan di luar 24 bulan terakhir dihapus
    async function save(month, fn, message, ttd) {
      var idx = await loadIdx(true), known = {};
      (idx.months || []).forEach(function (m) { known[m] = 1; });
      Object.keys(C.months).forEach(function (m) { if ((C.months[m] || []).length) known[m] = 1; });
      known[month] = 1;
      var all = Object.keys(known).sort().reverse(), keep = all.slice(0, KEEP_MONTHS), drop = all.slice(KEEP_MONTHS);
      var specs = [{ path: mpath(month), varName: 'MW_FCEK', note: 'Checklist Inspection Angkutan Berat ' + month, mutate: function (cur) {
        cur = cur || { list: [] };
        cur.list = fn(cur.list || []) || cur.list;
        return cur;
      } }];
      // ttd = { set: { key: dataURL | null }, del: [key] }  (null = tanda tangan dikosongkan)
      var tset = (ttd && ttd.set) || {}, tdel = (ttd && ttd.del) || [];
      Object.keys(tset).forEach(function (k) {
        specs.push({ path: spath(month, k), varName: 'MW_FCEKS', note: 'Tanda tangan Checklist Inspection ' + month, skipSame: true, mutate: function () { return { v: tset[k] || null }; } });
      });
      tdel.forEach(function (k) { specs.push({ path: spath(month, k), del: true }); });
      specs.push({ path: IDXP, varName: 'MW_FCEKI', note: 'Daftar bulan Checklist Inspection (maks. ' + KEEP_MONTHS + ' bulan)', mutate: function (cur) {
        cur = cur || { months: [], exportedYears: {} };
        var set = {}; (cur.months || []).concat(keep).forEach(function (m) { set[m] = 1; });
        drop.forEach(function (m) { delete set[m]; });
        cur.months = Object.keys(set).sort(); cur.exportedYears = cur.exportedYears || {};
        C.idx = cur; return cur;
      } });
      drop.forEach(function (m) { specs.push({ path: mpath(m), del: true }, { path: tpath(m), del: true }, { delPrefix: sdir(m) }); delete C.months[m]; delete C.ttd[m]; });
      var out = await pass().atomicMulti(specs, message);
      C.months[month] = out[mpath(month)].list;
      Object.keys(tset).forEach(function (k) { C.sg[month + '/' + k] = tset[k] || null; });
      tdel.forEach(function (k) { C.sg[month + '/' + k] = null; });
      return C.months[month];
    }

    // ---------- logika TKO ----------
    // JMP wajib (Lampiran 3 bagian 4): a. perjalanan rutin dengan faktor eskalasi (tabel 3);
    // b. perjalanan non-rutin terjadwal/tidak terjadwal di luar wilayah kerja. Faktor eskalasi pada perjalanan apa pun -> JMP.
    function jmpNeed(f) {
      var why = [];
      var escYa = ESC.map(function (t, i) { return f.pja.esc[i + 1] === 'Y' ? (i === 12 ? 'Lainnya: ' + (f.pja.escLain || '-') : t) : null; }).filter(Boolean);
      if (escYa.length) why.push((f.h.jenisPerjalanan === 'Non-Rutin' ? 'Perjalanan non-rutin' : 'Perjalanan rutin') + ' dengan faktor eskalasi: ' + escYa.join('; '));
      if (f.h.wilayah === 'Luar') why.push('Perjalanan di luar wilayah kerja');
      return why;
    }
    function jmpTotal(j) {
      var t = 0, n = 0;
      JMP.forEach(function (x) { var i = j.s[x.k]; if (i != null && i !== '') { t += x.o[+i][1]; n++; } });
      return { total: t, n: n, cat: riskCat(t) };
    }
    function pjiSummary(p) {
      var y = 0, t = 0, na = 0, blank = 0;
      PJI_KEYS.forEach(function (k) { var v = p.a[k[0]]; if (v === 'Y') y++; else if (v === 'T') t++; else if (v === 'NA') na++; else blank++; });
      return { y: y, t: t, na: na, blank: blank, n: PJI_KEYS.length };
    }
    // saran nilai JMP dari data perjalanan
    function jmpSuggest(f) {
      var s = {}, km = parseFloat(f.jmp.km);
      if (!isNaN(km)) s.a = km <= 50 ? 0 : km <= 100 ? 1 : km <= 200 ? 2 : km <= 300 ? 3 : 4;
      var cu = ['Cerah', 'Mendung', 'Hujan Ringan', 'Hujan Lebat', 'Banjir'].indexOf(f.h.cuaca); if (cu >= 0) s.b = cu;
      var jm = /^(\d{1,2}):(\d{2})/.exec(f.h.jamBerangkat || '');
      if (jm) { var mins = +jm[1] * 60 + +jm[2]; s.c = mins >= 420 && mins < 960 ? 0 : mins >= 300 && mins < 420 ? 1 : mins >= 960 && mins < 1140 ? 2 : mins >= 1140 && mins < 1320 ? 3 : 4; }
      var dur = durHours(f.h);
      if (dur != null) s.g = dur < 1 ? 0 : dur <= 3 ? 1 : dur < 6 ? 2 : dur < 9 ? 3 : 4;
      var pn = parseInt(f.h.penumpang, 10);
      s.i = f.group && f.group.trips.length > 1 ? (pn > 0 ? 0 : 1) : f.h.kategori === 'Penumpang' ? (pn > 0 ? 1 : 3) : (pn > 0 ? 2 : 4);
      return s;
    }
    function durHours(h) {
      if (!h.tglBerangkat || !h.jamBerangkat || !h.tglTiba || !h.jamTiba) return null;
      var a = new Date(h.tglBerangkat + 'T' + h.jamBerangkat), b = new Date(h.tglTiba + 'T' + h.jamTiba);
      var d = (b - a) / 3600000;
      return isNaN(d) || d < 0 ? null : d;
    }

    // ---------- form baru dari Riwayat Armada ----------
    // Unit Inspection (F004): wajib setiap hari untuk setiap unit, jalan atau tidak
    // Divisi selalu SCM; Departemen Angkutan Berat, khusus Forklift = Warehouse
    function isFork(unit, jenis) { return /forklift/i.test(jenis || '') || /^FL[-\s]?\d/i.test(unit || ''); }
    function deptFor(h) { return isFork(h.unit, h.jenis) ? 'Warehouse' : 'Angkutan Berat'; }
    // Forklift tidak ikut Checklist Inspection (Unit Inspection, Checklist Perjalanan & Analisa)
    function ckUnits() { return ((S.fleet && S.fleet.master && S.fleet.master.units) || []).filter(function (u) { return !isFork(u.id, u.type); }); }
    // Unit Inspection terakhir unit ini sebelum tanggal tsb (untuk melanjutkan isian kemarin)
    function lastUnitInsp(unit, date) {
      var hit = null;
      Object.keys(C.months).forEach(function (m) {
        (C.months[m] || []).forEach(function (r) {
          if (isUnit(r) && r.h.unit === unit && r.date < date && r.status !== ST.no && (!hit || r.date > hit.date || (r.date === hit.date && r.createdAt > hit.createdAt))) hit = r;
        });
      });
      return hit;
    }
    function blankUnit(u, date) {
      var f = {
        id: null, type: 'unit', date: date || today(),
        h: { unit: u.id || '', nopol: u.nopol || '', jenis: u.type || '', kategori: 'Berat', driver: u.driver || '', divisi: 'SCM', dept: '' },
        pji: { a: {}, k: {}, cat: '' }
      };
      f.h.dept = deptFor(f.h);
      // centang Ya / Tidak / N/A & keterangan dari inspeksi terakhir ikut terisi -> operator tinggal update
      var prev = lastUnitInsp(f.h.unit, f.date);
      if (prev) {
        f.pji.a = clone(prev.pji.a || {}); f.pji.k = clone(prev.pji.k || {});
        if (prev.h.driver) f.h.driver = prev.h.driver;
        f.carry = { no: prev.no, date: prev.date };
      }
      return f;
    }
    function blankForm(trip) {
      var t = trip || {};
      var helpers = t.helper ? 1 : 0;
      return {
        id: null, type: 'trip', tripId: t.id || '', date: t.date || today(),
        trip: t.id ? { no: t.no || '', program: t.program || '', unit: t.unit || '', jenis: t.jenis || '', fungsi: t.fungsi || '', user: t.user || '', barang: t.barang || '', tonase: t.tonase == null ? '' : t.tonase } : null,
        h: {
          unit: t.unit || '', nopol: t.nopol || '', jenis: t.jenis || '', kategori: 'Berat', driver: t.driver || '', kontrak: '',
          divisi: 'SCM', dept: deptFor({ jenis: t.jenis, unit: t.unit }), asal: t.lokasi || '', tujuan: t.tujuan || '',
          muatan: [t.barang, t.tonase != null && t.tonase !== '' ? t.tonase + ' ton' : ''].filter(Boolean).join(' · '),
          penumpang: String(helpers), tglBerangkat: t.date || today(), jamBerangkat: nowHM(), tglTiba: t.date || today(), jamTiba: '',
          cuaca: 'Cerah', surat: 'Lengkap', jenisPerjalanan: 'Rutin', wilayah: 'Dalam', rute: ''
        },
        pja: { seg: [{ r: '', b: '', a: '', k: '', d: '' }], esc: {}, escLain: '' },
        jmp: { km: '', s: {}, ddt: '', eval: '', mit: { jarakAman: '', speed: Object.assign({}, SPEED_DEF), cadangan: 'Tidak Perlu', lain: '' } },
        lts: { c: {}, cat: '', lokasi: [t.barang, t.tujuan].filter(Boolean).join(' — ') },
        sign: null
      };
    }
    function draftKey(kind) { return DRAFT_KEY + (kind || (C.form && C.form.type) || 'trip') + ':' + (S.user ? S.user.id : 'anon'); }
    function saveDraft() { if (!C.form || C.form.id) return; try { localStorage.setItem(draftKey(), JSON.stringify(C.form)); } catch (e) { /* abaikan */ } }
    function loadDraft(kind) { try { var d = JSON.parse(localStorage.getItem(draftKey(kind)) || 'null'); return d && (d.type || 'trip') === kind ? d : null; } catch (e) { return null; } }
    function clearDraft(kind) { try { localStorage.removeItem(draftKey(kind)); } catch (e) { /* abaikan */ } }
    // Unit Inspection unit ini pada tanggal tsb (untuk JMP mitigasi 1 & info di checklist perjalanan)
    function unitInsp(unit, date) {
      var hit = null;
      (C.months[monthOf(date)] || []).forEach(function (r) { if (isUnit(r) && r.h.unit === unit && r.date === date && r.status !== ST.no && (!hit || r.createdAt > hit.createdAt)) hit = r; });
      return hit;
    }

    // ================= Analisa (statistik 7 hari) =================
    // Unit Inspection: kepatuhan harian per unit & per operator (siapa yang jarang mengisi).
    // Checklist Perjalanan: jumlah per hari dibanding reservasi (dibuat sesuai keputusan Mandor), status, pembuat, waktu approve.
    var HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    function addDays(d, n) { var x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); }
    function dayLbl(d) { var x = new Date(d + 'T00:00:00'); return HARI[x.getDay()] + ' ' + x.getDate(); }
    function pctS(a, b) { return b ? Math.round(a / b * 100) + '%' : '—'; }
    function anaDays() { var end = (C.ana && C.ana.end) || today(), out = []; for (var i = 6; i >= 0; i--) out.push(addDays(end, -i)); return out; }
    async function renderAnalisa() {
      var v = view();
      C.ana = C.ana || { end: today() };
      v.innerHTML = '<div class="card card-pad muted">Menghitung statistik…</div>';
      var days = anaDays(), months = {}, res = [];
      days.forEach(function (d) { months[monthOf(d)] = 1; });
      try {
        await ctx.fleet().loadMaster();
        await Promise.all(Object.keys(months).map(function (m) { return loadMonth(m, true); }).concat([loadIdx()]));
        // hari sebelum Unit Inspection pertama kali dipakai tidak dihitung "terlewat"
        var firstM = ((C.idx && C.idx.months) || []).slice().sort()[0];
        if (firstM) { await loadMonth(firstM).catch(function () {}); (C.months[firstM] || []).forEach(function (r) { if (isUnit(r) && (!C.uStart || r.date < C.uStart)) C.uStart = r.date; }); }
        var lists = await Promise.all(Object.keys(months).map(function (m) { return ctx.fleet().loadMonth(m, true).catch(function () { return []; }); }));
        lists.forEach(function (l) { res = res.concat(l || []); });
      } catch (e) { v.innerHTML = '<div class="card card-pad"><b>Gagal memuat</b><div class="small muted">' + esc(e.message) + '</div></div>'; return; }
      if (ctx.route() !== 'angber-cek' || ctx.routeArg() !== 'analisa') return;
      var t0 = today(), inDays = {}; days.forEach(function (d) { inDays[d] = 1; });
      var live = days.filter(function (d) { return d <= t0; });
      var units = ckUnits();
      var recs = []; Object.keys(months).forEach(function (m) { (C.months[m] || []).forEach(function (r) { if (inDays[r.date]) recs.push(r); }); });
      var uRecs = recs.filter(function (r) { return isUnit(r) && r.status !== ST.no && !isFork(r.h.unit, r.h.jenis); }), tRecs = recs.filter(function (r) { return !isUnit(r) && !isFork(r.h.unit, r.h.jenis); });
      res = res.filter(function (r) { return inDays[r.date] && r.status !== 'Dibatalkan' && !isFork(r.unit, r.jenis); });

      // ---- Unit Inspection ----
      var grid = units.map(function (u) {
        var cells = days.map(function (d) { return d > t0 || (C.uStart && d < C.uStart) ? { st: 'future' } : (function (h) { return h ? { st: 'ok', r: h } : { st: d === t0 ? 'today' : 'miss' }; })(unitInsp(u.id, d)); });
        var done = cells.filter(function (c) { return c.st === 'ok'; }).length, due = cells.filter(function (c) { return c.st === 'ok' || c.st === 'miss'; }).length;
        var tidak = 0; cells.forEach(function (c) { if (c.r && c.r.pji) tidak += pjiSummary(c.r.pji).t; });
        return { u: u, cells: cells, done: done, due: due, tidak: tidak };
      });
      var perDay = days.map(function (d, i) { return { d: d, n: grid.filter(function (g) { return g.cells[i].st === 'ok'; }).length }; });
      var nDone = grid.reduce(function (a, g) { return a + g.done; }, 0), nDue = grid.reduce(function (a, g) { return a + g.due; }, 0);
      var full = grid.filter(function (g) { return g.due && g.done === g.due; }).length;
      var todayIdx = days.indexOf(t0), todayN = todayIdx >= 0 ? perDay[todayIdx].n : null;
      var tidakAll = grid.reduce(function (a, g) { return a + g.tidak; }, 0);
      // per operator / pengemudi: unit utama (driver default di master) & berapa kali mengisi
      var ops = {};
      function op(n) { n = canonName(n) || '(tanpa nama)'; var k = n.toLowerCase(); return ops[k] || (ops[k] = { name: n, units: {}, filled: 0, miss: 0, due: 0, accounts: {} }); }
      grid.forEach(function (g) { if (!g.u.driver) return; var o = op(g.u.driver); o.units[g.u.id] = 1; o.miss += g.due - g.done; o.due += g.due; });
      uRecs.forEach(function (r) { var o = op(r.h && r.h.driver); o.filled++; if (r.createdBy) o.accounts[r.createdBy] = (o.accounts[r.createdBy] || 0) + 1; });
      var opList = Object.keys(ops).map(function (k) { return ops[k]; }).sort(function (a, b) { return b.miss - a.miss || a.filled - b.filled || a.name.localeCompare(b.name); });
      var acc = {}; uRecs.forEach(function (r) { var k = r.createdBy || '-'; acc[k] = (acc[k] || 0) + 1; });

      // ---- Checklist Perjalanan ----
      var cnt = {}; tRecs.forEach(function (r) { cnt[r.status] = (cnt[r.status] || 0) + 1; });
      var withChk = {}; tRecs.forEach(function (r) { if (r.tripId) withChk[r.tripId] = 1; });
      var resWith = res.filter(function (r) { return withChk[r.id]; }).length;
      var apprH = tRecs.filter(function (r) { return r.approvedAt && r.createdAt; }).map(function (r) { return (new Date(r.approvedAt) - new Date(r.createdAt)) / 36e5; });
      var avgH = apprH.length ? apprH.reduce(function (a, b) { return a + b; }, 0) / apprH.length : null;
      var tDay = days.map(function (d) { return { d: d, res: res.filter(function (r) { return r.date === d; }).length, chk: tRecs.filter(function (r) { return r.date === d; }).length }; });
      var mk = {}; tRecs.forEach(function (r) { var k = r.maker ? r.maker.name + '|' + r.maker.role : (r.createdBy || '-') + '|'; var o = mk[k] || (mk[k] = { n: 0, ok: 0, no: 0, pend: 0 }); o.n++; if (r.status === ST.ok) o.ok++; else if (r.status === ST.no) o.no++; else o.pend++; });
      var byUnit = {}; res.forEach(function (r) { var o = byUnit[r.unit] || (byUnit[r.unit] = { res: 0, chk: 0 }); o.res++; if (withChk[r.id]) o.chk++; });
      tRecs.forEach(function (r) { if (!r.tripId && r.h) { var o = byUnit[r.h.unit] || (byUnit[r.h.unit] = { res: 0, chk: 0 }); o.chk++; } });

      function kpi(k, val, sub, cls) { return '<div class="kpi"><div class="k">' + k + '</div><div class="v' + (cls ? ' ' + cls : '') + '">' + val + '</div><div class="s">' + sub + '</div></div>'; }
      function bars(rows, max, series) {
        max = Math.max(1, max);
        return '<div class="ana-chart" role="img" aria-label="Grafik per hari"><div class="ana-plot">' +
          '<div class="cek-gridline"><i style="bottom:100%"><span>' + max + '</span></i><i style="bottom:' + (Math.round(max / 2) / max * 100) + '%"><span>' + Math.round(max / 2) + '</span></i><i style="bottom:0"><span>0</span></i></div>' +
          rows.map(function (r) {
            return '<div class="ana-col' + (r.d === t0 ? ' today' : '') + (r.d > t0 ? ' future' : '') + '" data-tip="' + esc(r.tip) + '">' +
              series.map(function (s) { var val = r[s.k] || 0; return '<b class="ana-bar ' + s.cls + '" style="height:' + (val / max * 100) + '%"></b>'; }).join('') + '</div>';
          }).join('') + '</div><div class="ana-x">' + rows.map(function (r) { return '<span' + (r.d === t0 ? ' class="today"' : '') + '>' + esc(dayLbl(r.d)) + '<small>' + esc(r.lbl) + '</small></span>'; }).join('') + '</div>' +
          (series.length > 1 ? '<div class="ana-legend">' + series.map(function (s) { return '<span><i class="' + s.cls + '"></i>' + esc(s.name) + '</span>'; }).join('') + '</div>' : '') + '</div>';
      }
      var uRows = perDay.map(function (p) { return { d: p.d, n: p.n, lbl: p.d > t0 ? '' : p.n + '/' + units.length, tip: dmy(p.d) + ': ' + (p.d > t0 ? 'belum terjadi' : p.n + ' dari ' + units.length + ' unit sudah Unit Inspection (' + pctS(p.n, units.length) + ')') }; });
      var tRows = tDay.map(function (p) { return { d: p.d, res: p.res, chk: p.chk, lbl: p.d > t0 ? '' : p.chk + '/' + p.res, tip: dmy(p.d) + ': ' + p.res + ' reservasi jalan · ' + p.chk + ' checklist dibuat' }; });
      var cellHtml = function (c, d) {
        if (c.st === 'ok') { var r = c.r, ps = r.pji ? pjiSummary(r.pji) : null; return '<td class="ana-c ok" data-tip="' + esc(dmy(d) + ' · ' + (r.h.driver || '-') + ' · diisi ' + (r.createdBy || '') + ' ' + fmtTime(r.createdAt) + (ps && ps.t ? ' · ' + ps.t + ' item Tidak' : '')) + '"><span>✓</span>' + (ps && ps.t ? '<em>' + ps.t + '</em>' : '') + '</td>'; }
        if (c.st === 'miss') return '<td class="ana-c miss" data-tip="' + esc(dmy(d) + ' · tidak diisi') + '"><span>✕</span></td>';
        if (c.st === 'today') return '<td class="ana-c wait" data-tip="Hari ini · belum diisi"><span>…</span></td>';
        return '<td class="ana-c fut"></td>';
      };
      var sorted = grid.slice().sort(function (a, b) { return (a.due ? a.done / a.due : 1) - (b.due ? b.done / b.due : 1) || a.u.id.localeCompare(b.u.id); });
      var end = C.ana.end;
      v.innerHTML =
        '<div class="card card-pad toolbar" style="margin:0 0 14px"><a class="btn sm" href="#/angber-cek">← Daftar</a><b>Analisa 7 hari</b>' +
        '<button class="btn sm" data-cka="prev" title="Minggu sebelumnya">‹</button><input class="input sm" type="date" id="ckAnaEnd" value="' + esc(end) + '" max="' + esc(t0) + '" title="Tanggal terakhir periode"><button class="btn sm" data-cka="next" title="Minggu berikutnya"' + (end >= t0 ? ' disabled' : '') + '>›</button>' +
        (end !== t0 ? '<button class="btn sm" data-cka="now">Minggu ini</button>' : '') +
        '<span class="small muted">' + esc(dmy(days[0])) + ' – ' + esc(dmy(days[6])) + '</span></div>' +
        // Unit Inspection
        '<div class="card card-pad ana-sec"><h3 style="margin:0 0 2px">Unit Inspection (F004)</h3><div class="small muted">Wajib diisi setiap hari untuk setiap unit, jalan atau tidak. ' + units.length + ' unit di master armada.' + (C.uStart && days[0] < C.uStart ? ' Hari sebelum ' + esc(dmy(C.uStart)) + ' (awal pemakaian) tidak dihitung.' : '') + '</div>' +
        '<div class="kpis" style="margin:12px 0">' +
        kpi('Kepatuhan 7 hari', pctS(nDone, nDue), nDone + ' dari ' + nDue + ' unit-hari terisi', nDue && nDone / nDue < 0.8 ? 'txt-bad' : '') +
        kpi('Hari ini', todayN == null ? '—' : todayN + '/' + units.length, todayN == null ? 'di luar periode' : 'unit sudah diinspeksi') +
        kpi('Unit lengkap', full + '/' + units.length, 'tidak pernah terlewat') +
        kpi('Temuan "Tidak"', tidakAll, 'item F004 bermasalah', tidakAll ? 'txt-bad' : '') + '</div>' +
        '<div class="ana-two"><div><h4 class="section-title">Unit terinspeksi per hari</h4>' + bars(uRows, units.length, [{ k: 'n', cls: 's1', name: 'Unit terinspeksi' }]) + '</div>' +
        '<div><h4 class="section-title">Per Operator / Pengemudi <span class="small muted">— paling sering terlewat di atas</span></h4><div class="table-wrap"><table class="grid ana-ops"><thead><tr><th>Nama</th><th>Unit utama</th><th class="num">Mengisi</th><th class="num">Terlewat</th></tr></thead><tbody>' +
        opList.map(function (o) { return '<tr><td><b>' + esc(o.name) + '</b>' + (Object.keys(o.accounts).length ? '<div class="small muted">akun ' + esc(Object.keys(o.accounts).join(', ')) + '</div>' : '') + '</td><td class="mono small">' + esc(Object.keys(o.units).join(', ') || '—') + '</td><td class="num">' + o.filled + '</td><td class="num">' + (o.due ? (o.miss ? '<b class="txt-bad">' + o.miss + '</b> / ' + o.due : '<span class="badge ok">0</span>') : '—') + '</td></tr>'; }).join('') +
        '</tbody></table></div><div class="small muted" style="margin-top:6px">Mengisi = jumlah Unit Inspection dengan nama ini sebagai Operator/Pengemudi. Terlewat = hari unit utamanya tidak diinspeksi.</div></div></div>' +
        '<h4 class="section-title" style="margin-top:16px">Per unit per hari <span class="small muted">— ✓ terisi (angka merah = item Tidak) · ✕ tidak diisi · … hari ini belum</span></h4>' +
        '<div class="table-wrap"><table class="grid ana-mx"><thead><tr><th>Unit</th><th>Pengemudi</th>' + days.map(function (d) { return '<th class="c' + (d === t0 ? ' today' : '') + '">' + esc(dayLbl(d)) + '</th>'; }).join('') + '<th class="num">Terisi</th></tr></thead><tbody>' +
        sorted.map(function (g) { return '<tr><td><b class="mono">' + esc(g.u.id) + '</b><div class="small muted">' + esc(g.u.type || '') + '</div></td><td class="small">' + esc(g.u.driver || '—') + '</td>' + g.cells.map(function (c, i) { return cellHtml(c, days[i]); }).join('') + '<td class="num"><b class="' + (g.due && g.done < g.due ? 'txt-bad' : '') + '">' + g.done + '/' + g.due + '</b><div class="small muted">' + pctS(g.done, g.due) + '</div></td></tr>'; }).join('') +
        '</tbody></table></div>' +
        (Object.keys(acc).length ? '<div class="small muted" style="margin-top:8px">Diisi lewat akun: ' + Object.keys(acc).sort(function (a, b) { return acc[b] - acc[a]; }).map(function (k) { return '<b>' + esc(k) + '</b> ' + acc[k]; }).join(' · ') + '</div>' : '') + '</div>' +
        // Checklist Perjalanan
        '<div class="card card-pad ana-sec" style="margin-top:14px"><h3 style="margin:0 0 2px">Checklist Perjalanan (F001 + F003 + JMP)</h3><div class="small muted">Dibuat Dispatcher / HSSE untuk perjalanan yang ditentukan Mandor — perbandingan dengan reservasi hanya sebagai informasi.</div>' +
        '<div class="kpis" style="margin:12px 0">' +
        kpi('Checklist dibuat', tRecs.length, (cnt[ST.ok] || 0) + ' disetujui · ' + ((cnt[ST.pending] || 0) + (cnt[ST.review] || 0)) + ' menunggu · ' + (cnt[ST.no] || 0) + ' ditolak') +
        kpi('Reservasi jalan', res.length, resWith + ' punya checklist (' + pctS(resWith, res.length) + ')') +
        kpi('Rata-rata approve', avgH == null ? '—' : avgH < 1 ? Math.round(avgH * 60) + ' mnt' : (Math.round(avgH * 10) / 10) + ' jam', 'sejak checklist dibuat') +
        kpi('JMP wajib', tRecs.filter(function (r) { return r.jmpNeed; }).length, 'perjalanan dengan JMP') + '</div>' +
        '<div class="ana-two"><div><h4 class="section-title">Reservasi vs checklist per hari</h4>' + bars(tRows, Math.max.apply(null, tDay.map(function (p) { return Math.max(p.res, p.chk); }).concat([1])), [{ k: 'res', cls: 's0', name: 'Reservasi jalan' }, { k: 'chk', cls: 's1', name: 'Checklist dibuat' }]) + '</div>' +
        '<div><h4 class="section-title">Per pembuat</h4><div class="table-wrap"><table class="grid"><thead><tr><th>Dibuat oleh</th><th class="num">Jumlah</th><th class="num">Disetujui</th><th class="num">Menunggu</th><th class="num">Ditolak</th></tr></thead><tbody>' +
        (Object.keys(mk).length ? Object.keys(mk).sort(function (a, b) { return mk[b].n - mk[a].n; }).map(function (k) { var p = k.split('|'), o = mk[k]; return '<tr><td><b>' + esc(p[0]) + '</b>' + (p[1] ? ' <span class="small muted">' + esc(p[1]) + '</span>' : '') + '</td><td class="num"><b>' + o.n + '</b></td><td class="num">' + o.ok + '</td><td class="num">' + o.pend + '</td><td class="num">' + (o.no ? '<b class="txt-bad">' + o.no + '</b>' : 0) + '</td></tr>'; }).join('') : '<tr><td colspan="5" class="muted center">Belum ada checklist di periode ini.</td></tr>') +
        '</tbody></table></div>' +
        '<h4 class="section-title" style="margin-top:12px">Per unit</h4><div class="table-wrap"><table class="grid"><thead><tr><th>Unit</th><th class="num">Reservasi</th><th class="num">Checklist</th></tr></thead><tbody>' +
        (Object.keys(byUnit).length ? Object.keys(byUnit).sort(function (a, b) { return byUnit[b].res - byUnit[a].res || a.localeCompare(b); }).map(function (k) { var o = byUnit[k]; return '<tr><td class="mono"><b>' + esc(k) + '</b></td><td class="num">' + o.res + '</td><td class="num">' + o.chk + '</td></tr>'; }).join('') : '<tr><td colspan="3" class="muted center">Tidak ada reservasi.</td></tr>') +
        '</tbody></table></div></div></div></div>';
      bindTips(v);
    }
    // tooltip ringan untuk grafik & sel tabel
    function bindTips(el) {
      var tip = document.getElementById('anaTip');
      if (!tip) { tip = document.createElement('div'); tip.id = 'anaTip'; tip.className = 'ana-tip'; document.body.appendChild(tip); }
      function show(e) {
        var t = e.target.closest && e.target.closest('[data-tip]');
        if (!t || !el.contains(t)) { tip.style.display = 'none'; return; }
        tip.textContent = t.getAttribute('data-tip'); tip.style.display = 'block';
        var b = t.getBoundingClientRect(), w = tip.offsetWidth;
        tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + 'px';
        tip.style.top = Math.max(8, b.top - tip.offsetHeight - 8) + 'px';
      }
      el.addEventListener('mouseover', show);
      el.addEventListener('click', show);
      el.addEventListener('mouseleave', function () { tip.style.display = 'none'; });
    }
    document.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cka]'); if (!b || ctx.route() !== 'angber-cek' || ctx.routeArg() !== 'analisa') return;
      var a = b.getAttribute('data-cka'), end = (C.ana && C.ana.end) || today();
      C.ana = C.ana || {};
      if (a === 'prev') C.ana.end = addDays(end, -7);
      else if (a === 'next') { var n = addDays(end, 7); C.ana.end = n > today() ? today() : n; }
      else if (a === 'now') C.ana.end = today();
      renderAnalisa();
    });
    document.addEventListener('change', function (e) {
      if (e.target.id !== 'ckAnaEnd' || !e.target.value) return;
      C.ana = C.ana || {}; C.ana.end = e.target.value > today() ? today() : e.target.value; renderAnalisa();
    });
    window.addEventListener('hashchange', function () { var t = document.getElementById('anaTip'); if (t) t.style.display = 'none'; });

    // ================= Halaman =================
    async function render() {
      var arg = ctx.routeArg();
      if (arg === 'analisa') return renderAnalisa();
      if (arg === 'baru') return renderNew();
      if (arg === 'unit') return renderUnitNew();
      if (arg && arg.indexOf('edit-') === 0) return renderEdit(arg.slice(5));
      return renderList();
    }
    async function renderList(force) {
      var v = view();
      v.innerHTML = '<div class="card card-pad muted">Memuat Checklist Inspection…</div>';
      try { await Promise.all(visibleMonths().map(function (m) { return loadMonth(m, force); }).concat([loadIdx(force)])); }
      catch (e) { v.innerHTML = '<div class="card card-pad"><b>Gagal memuat</b><div class="small muted">' + esc(e.message) + '</div></div>'; return; }
      if (ctx.route() !== 'angber-cek' || ctx.routeArg()) return;
      var all = allLoaded(), trips = all.filter(function (r) { return !isUnit(r); }), units = all.filter(isUnit);
      if (!C.filt) C.filt = defaultTab();
      var cnt = { jmp: 0 };
      // "JMP menunggu" hanya untuk data lama (checklist sudah disetujui tapi JMP belum) — JMP baru ikut approval checklist
      trips.forEach(function (r) { cnt[r.status] = (cnt[r.status] || 0) + 1; if (r.jmpNeed && r.jmpStatus === ST.pending && r.status === ST.ok) cnt.jmp++; });
      var tabs = (cnt[ST.review] ? [[ST.review, cnt[ST.review]]] : []).concat([[ST.pending, cnt[ST.pending] || 0]]).concat(cnt.jmp ? [['JMP menunggu', cnt.jmp]] : []).concat([[ST.ok, cnt[ST.ok] || 0], [ST.no, cnt[ST.no] || 0], [TAB_UNIT, units.length], ['Semua', trips.length]]);
      var uTab = C.filt === TAB_UNIT;
      var list = uTab ? units.slice().sort(function (a, b) { return b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''); }) : trips.filter(function (r) {
        if (C.filt === 'Semua') return true;
        if (C.filt === 'JMP menunggu') return r.jmpNeed && r.jmpStatus === ST.pending && r.status === ST.ok;
        return r.status === C.filt;
      });
      var yNow = (C.month || today()).slice(0, 4);
      v.innerHTML = retentionCard() +
        '<div class="card card-pad toolbar" style="margin:0 0 10px">' + tabs.map(function (t) {
          return '<span class="chip-toggle' + (C.filt === t[0] ? ' on' : '') + (t[0] === TAB_UNIT ? ' cek-tab-unit' : '') + '" data-ck="tab" data-v="' + esc(t[0]) + '">' + esc(t[0]) + ' <b>' + t[1] + '</b></span>';
        }).join('') + '</div>' +
        '<div class="card card-pad toolbar" style="margin:0 0 14px">' +
        '<label class="small muted">Bulan <input class="input sm" type="month" id="ckMonth" value="' + esc(C.month || '') + '" title="Kosong = bulan ini & bulan lalu"></label>' +
        '<button class="btn sm" data-ck="refresh">Muat ulang</button>' +
        '<a class="btn sm" href="#/angber-cek/analisa" title="Statistik 7 hari: Unit Inspection per unit & operator, Checklist Perjalanan">Analisa</a>' +
        (uTab && units.length ? '<button class="btn sm" data-ck="excel-unit">Export Excel rekap</button>' : '') +
        '<button class="btn sm" data-ck="excel-year" data-y="' + yNow + '" title="Checklist Perjalanan + Unit Inspection setahun penuh — untuk arsip">Download Excel 1 tahun (' + yNow + ')</button>' +
        '<span class="spacer"></span>' +
        (canCreate() ? '<a class="btn primary" href="#/angber-cek/unit">+ Create Unit Inspection</a>' : '') + (canCreateTrip() ? '<a class="btn primary" href="#/angber-cek/baru">+ Create Checklist</a>' : '') + '</div>' +
        (uTab ? dailyHtml() : '') +
        (list.length ? '<div class="cek-list">' + list.map(cardHtml).join('') + '</div>'
          : '<div class="card empty"><h3>Belum ada ' + (uTab ? 'Unit Inspection' : 'checklist' + (C.filt === 'Semua' ? '' : ' ' + esc(C.filt.toLowerCase()))) + '</h3><p>' +
            (uTab ? 'Unit Inspection (F004) wajib diisi Operator <b>setiap hari untuk setiap unit</b>, jalan atau tidak — klik <b>+ Create Unit Inspection</b>.' : canCreateTrip() ? 'Klik <b>+ Create Checklist</b> saat unit akan jalan — pilih dari Reservasi / Riwayat Armada.' : 'Checklist Perjalanan dibuat oleh Dispatcher / HSSE.') + '</p></div>');
      if (uTab) ctx.fleet().loadMaster().then(function () { var d = document.getElementById('ckDaily'); if (d && ctx.route() === 'angber-cek' && !ctx.routeArg()) d.outerHTML = dailyHtml(); }).catch(function () {});
    }
    // Pengingat arsip (mulai 1 Januari 2028): tahun lalu yang belum di-download Excel 1 tahun
    function retentionCard() {
      if (today() < REMIND_FROM || !C.idx) return '';
      var y = today().slice(0, 4), ms = C.idx.months || [], done = C.idx.exportedYears || {}, seen = {};
      var years = ms.map(function (m) { return m.slice(0, 4); }).filter(function (yy) { if (seen[yy] || yy >= y || done[yy]) return false; seen[yy] = 1; return true; }).sort();
      var full = ms.length >= KEEP_MONTHS - 1;
      if (!years.length && !full) return '';
      return '<div class="card card-pad remind-card" style="margin-bottom:10px"><b>Penyimpanan Checklist Inspection: ' + ms.length + '/' + KEEP_MONTHS + ' bulan (2 tahun)</b><ul>' +
        (years.length ? '<li>Arsip tahunan belum di-download: ' + years.map(function (yy) { return '<a href="#" data-ck="excel-year" data-y="' + yy + '"><b>' + yy + '</b></a>'; }).join(', ') + '. Download Excel 1 tahun untuk disimpan.</li>' : '') +
        (full ? '<li>Website hanya menyimpan <b>' + KEEP_MONTHS + ' bulan terakhir</b>. Data <b>' + esc(BULAN[+ms[0].slice(5, 7) - 1] + ' ' + ms[0].slice(0, 4)) + '</b> akan terhapus otomatis saat data bulan baru masuk.</li>' : '') +
        '</ul></div>';
    }
    // Kepatuhan harian: unit yang sudah / belum Unit Inspection hari ini
    function dailyHtml() {
      var units = ckUnits(), d = today();
      if (!units.length) return '<div id="ckDaily"></div>';
      var done = units.filter(function (u) { return unitInsp(u.id, d); });
      var miss = units.filter(function (u) { return !unitInsp(u.id, d); });
      return '<div id="ckDaily" class="card card-pad cek-daily ' + (miss.length ? 'warn' : 'ok') + '"><b>Unit Inspection hari ini (' + esc(dmy(d)) + '): ' + done.length + '/' + units.length + ' unit</b>' +
        (miss.length ? '<div class="small">Belum: ' + miss.map(function (u) { return '<span class="mono">' + esc(u.id) + '</span>'; }).join(', ') + '</div>' : '<div class="small">Semua unit sudah diinspeksi.</div>') + '</div>';
    }
    function cardHtml(r) {
      var unit = isUnit(r), ps = hasPji(r) ? pjiSummary(r.pji) : null, jt = r.jmpNeed ? jmpTotal(r.jmp) : null;
      var acts = ['<button class="btn sm" data-ck="pdf" data-id="' + esc(r.id) + '">' + (r.status === ST.ok || r.status === ST.done ? 'Download PDF' : 'Preview PDF') + '</button>'];
      if (unit) {
        if (r.createdById === S.user.id || ctx.isOwner()) acts.push('<a class="btn sm" href="#/angber-cek/edit-' + esc(r.id) + '">Edit</a>', '<button class="btn sm danger" data-ck="delete" data-id="' + esc(r.id) + '">Hapus</button>');
      } else {
      var gPend = r.grp && canApprove() ? allLoaded().filter(function (x) { return x.grp && x.grp.id === r.grp.id && (x.status === ST.pending || x.status === ST.review); }).length : 0;
      if (gPend > 1 && (r.status === ST.pending || r.status === ST.review)) acts.unshift('<button class="btn sm primary" data-ck="approve-grp" data-id="' + esc(r.grp.id) + '">Approve semua ' + esc(r.grp.program) + ' (' + gPend + ')</button>');
      if ((r.status === ST.pending || r.status === ST.review) && canApprove()) acts.unshift('<button class="btn sm primary" data-ck="approve" data-id="' + esc(r.id) + '">Approve ' + (r.jmpNeed ? 'F001 · JMP · F003' : 'F001 · F003') + '</button><button class="btn sm" data-ck="reject" data-id="' + esc(r.id) + '">Tolak</button>');
      if (r.jmpNeed && r.jmpStatus === ST.pending && r.status === ST.ok && canJmp()) acts.unshift('<button class="btn sm primary" data-ck="approve-jmp" data-id="' + esc(r.id) + '">Approve JMP</button>');
      if (r.status !== ST.ok && (r.createdById === S.user.id || canApprove()) && (canCreateTrip() || canApprove())) acts.push('<a class="btn sm" href="#/angber-cek/edit-' + esc(r.id) + '">Edit</a>');
      if ((r.status !== ST.ok && r.createdById === S.user.id) || canJmp()) acts.push('<button class="btn sm danger" data-ck="delete" data-id="' + esc(r.id) + '" title="Hapus">Hapus</button>');
      }
      var ui = !unit ? unitInsp(r.h.unit, r.date) : null;
      return '<div class="card cek-card' + (unit ? ' cek-unit' : '') + '"><div class="cek-top"><div><span class="badge ' + (unit ? 'bau' : 'ro') + '">' + (unit ? 'Unit Inspection' : 'Checklist Perjalanan') + '</span>' + (r.grp ? ' <span class="badge bau">' + esc(r.grp.program) + ' · ' + r.grp.idx + '/' + r.grp.n + '</span>' : '') + ' <b class="mono">' + esc(r.no) + '</b> ' + badge(r.status) +
        (unit ? '' : r.jmpNeed ? ' <span class="badge ' + (r.jmpStatus === ST.ok ? 'ok' : 'warn') + '">JMP ' + (r.jmpStatus === ST.ok ? 'disetujui' : 'wajib') + '</span>' : ' <span class="badge">JMP tidak wajib</span>') +
        '<div class="cek-veh"><b>' + esc(r.h.unit) + '</b> ' + esc(r.h.nopol || '') + ' <span class="muted">' + esc(r.h.jenis || '') + '</span></div>' +
        '<div class="small">' + esc(dmy(r.date)) + (unit ? '' : ' · ' + esc(r.h.asal || '-') + ' → ' + esc(r.h.tujuan || '-')) + ' · ' + (unit ? 'Operator/Pengemudi' : 'Pengemudi') + ' <b>' + esc(r.h.driver || '-') + '</b></div></div>' +
        '<div class="cek-docs">' +
        (ps ? '<span class="cek-doc" title="Pre-Journey Inspection Checklist">F004 <b>' + ps.y + '/' + ps.n + '</b> baik' + (ps.t ? ' · <b style="color:var(--bad)">' + ps.t + ' tidak</b>' : '') + '</span>' : '') +
        (unit ? '' : (ps ? '' : '<span class="cek-doc" title="Unit Inspection unit ini pada tanggal yang sama">F004 ' + (ui ? esc(ui.no) : '<b style="color:var(--warn)">belum ada</b>') + '</span>') +
          '<span class="cek-doc" title="Pre-Journey Assessment">F001 ' + (r.jmpNeed ? 'JMP wajib' : 'tanpa JMP') + '</span>' +
          (jt ? '<span class="cek-doc risk-' + jt.cat.toLowerCase() + '" title="JMP — jumlah nilai risiko">F002 risiko <b>' + jt.cat + '</b> (' + jt.total + ')</span>' : '') +
          '<span class="cek-doc" title="Daftar Periksa LTS">F003 ' + Object.keys((r.lts || {}).c || {}).filter(function (k) { return r.lts.c[k]; }).length + '/8</span>') + '</div></div>' +
        '<div class="small muted cek-by">Dibuat <b>' + esc(r.createdBy) + '</b> · ' + esc(fmtTime(r.createdAt)) +
        (r.updatedAt ? ' · diubah ' + esc(r.updatedBy || '') + ' ' + esc(fmtTime(r.updatedAt)) : '') +
        (r.maker ? ' · ' + esc(r.maker.role) + ' <b>' + esc(r.maker.name) + '</b>' : '') +
        (r.reviewedBy ? ' · review HSSE <b>' + esc(r.reviewedBy) + '</b> ' + esc(fmtTime(r.reviewedAt)) : '') +
        (r.approvedBy ? ' · approve <b>' + esc(r.approvedBy) + '</b> ' + esc(fmtTime(r.approvedAt)) + (r.signerName ? ' (TTD ' + esc(r.signerName) + ')' : '') : '') +
        (r.jmpBy ? ' · JMP approve <b>' + esc(r.jmpBy) + '</b> ' + esc(fmtTime(r.jmpAt)) : '') +
        (r.status === ST.no ? '<div style="color:var(--bad)">Ditolak ' + esc(r.rejectBy || '') + (r.rejectNote ? ': ' + esc(r.rejectNote) : '') + '</div>' : '') + '</div>' +
        '<div class="toolbar cek-acts">' + acts.join('') + '</div></div>';
    }

    // ---------- buat baru: pilih armada dari Riwayat Armada ----------
    async function renderNew() {
      if (!canCreateTrip()) { toast('Checklist Perjalanan dibuat oleh Dispatcher / HSSE', true); location.hash = '#/angber-cek'; return; }
      var dr = loadDraft('trip');
      if (dr && !C.form) C.form = dr;
      if (C.form && !C.form.id && C.form.type !== 'unit') { await ctx.fleet().loadMaster().catch(function () {}); if (ctx.routeArg() === 'baru') drawForm(); return; }
      C.tripDate = C.tripDate || today();
      var v = view();
      v.innerHTML = '<div class="card card-pad muted">Memuat Riwayat Armada…</div>';
      var trips = [];
      try {
        await ctx.fleet().loadMaster();
        trips = (await ctx.fleet().loadMonth(monthOf(C.tripDate), true)).filter(function (r) { return r.date === C.tripDate && r.status !== 'Dibatalkan' && !isFork(r.unit, r.jenis); });
        await loadMonth(monthOf(C.tripDate));
      } catch (e) { v.innerHTML = '<div class="card card-pad"><b>Gagal memuat Riwayat Armada</b><div class="small muted">' + esc(e.message) + '</div></div>'; return; }
      var done = {};
      (C.months[monthOf(C.tripDate)] || []).forEach(function (r) { if (r.tripId && !isUnit(r)) done[r.tripId] = r.no; });
      C.trips = trips;
      // reservasi Moving Rig dikelompokkan (program + grup reservasi): satu kartu, satu kali isi
      var groups = {}, single = [];
      trips.forEach(function (t) {
        if (GROUP_RE.test(t.program || '')) { var k = t.program + '|' + (t.grp || t.date); (groups[k] = groups[k] || { key: k, program: t.program, trips: [] }).trips.push(t); }
        else single.push(t);
      });
      C.groups = groups;
      var gCards = Object.keys(groups).sort().map(function (k) {
        var g = groups[k], nDone = g.trips.filter(function (t) { return done[t.id]; }).length, t0 = g.trips[0];
        return '<button class="card cek-trip cek-group" data-ck="pick-group" data-id="' + esc(k) + '"' + (nDone === g.trips.length ? ' data-done="1"' : '') + '><div><span class="badge bau">' + esc(g.program) + '</span> <b>' + g.trips.length + ' armada</b></div>' +
          '<div class="small">' + esc(t0.lokasi || '-') + ' → ' + esc(t0.tujuan || '-') + '</div>' +
          '<div class="small muted">' + g.trips.map(function (t) { return esc(t.unit); }).join(', ') + '</div>' +
          '<div class="small" style="color:var(--' + (nDone ? 'warn' : 'brand') + ')">' + (nDone ? 'Sudah ada checklist ' + nDone + '/' + g.trips.length + ' armada' : 'Sekali isi → ' + g.trips.length + ' checklist (per kendaraan)') + '</div></button>';
      }).join('');
      trips = single;
      v.innerHTML = '<div class="card card-pad"><div class="toolbar"><a class="btn sm" href="#/angber-cek" data-ck="back">← Daftar</a><h3 style="margin:0">Create Checklist — pilih armada yang jalan</h3></div>' +
        '<p class="small muted">Checklist perjalanan (F001, F003 &amp; JMP bila wajib) dibuat saat unit akan jalan — pilih dari <b>Reservasi / Riwayat Armada</b> yang dibuat Mandor (termasuk perjalanan non-rutin).</p>' +
        '<label class="fleet-fld" style="max-width:220px"><span>Tanggal</span><input class="input" type="date" id="ckTripDate" value="' + esc(C.tripDate) + '"></label></div>' +
        ((trips.length || gCards) ? '<div class="cek-trips">' + gCards + trips.map(function (t) {
          return '<button class="card cek-trip" data-ck="pick" data-id="' + esc(t.id) + '"' + (done[t.id] ? ' data-done="1"' : '') + '><div><b>' + esc(t.unit) + '</b> ' + esc(t.nopol || '') + ' <span class="muted small">' + esc(t.jenis || '') + '</span></div>' +
            '<div class="small">' + esc(t.lokasi || '-') + ' → ' + esc(t.tujuan || '-') + '</div><div class="small muted">Driver ' + esc(t.driver || '-') + (t.helper ? ' · Helper ' + esc(t.helper) : '') + ' · ' + esc(t.fungsi || '') + ' · ' + esc(t.barang || '') + '</div>' +
            (done[t.id] ? '<div class="small" style="color:var(--warn)">Sudah ada checklist ' + esc(done[t.id]) + '</div>' : '') + '</button>';
        }).join('') + '</div>'
          : '<div class="card empty"><h3>Tidak ada reservasi armada pada ' + esc(dmy(C.tripDate)) + '</h3><p>Reservasi dibuat Mandor di menu <b>Reservasi Armada</b>. Pilih tanggal lain bila perlu.</p></div>');
    }
    async function renderUnitNew() {
      if (!canCreate()) { location.hash = '#/angber-cek'; return; }
      var dr = loadDraft('unit');
      if (dr && !C.form) C.form = dr;
      var v = view();
      if (C.form && !C.form.id && C.form.type === 'unit') {
        v.innerHTML = '<div class="card card-pad muted">Memuat daftar armada…</div>';
        await ctx.fleet().loadMaster().catch(function () {});
        if (ctx.routeArg() === 'unit') drawForm();
        return;
      }
      C.unitDate = C.unitDate || today();
      v.innerHTML = '<div class="card card-pad muted">Memuat daftar armada…</div>';
      var units = [];
      try { await ctx.fleet().loadMaster(); units = ckUnits(); await Promise.all([loadMonth(monthOf(C.unitDate), true), loadMonth(prevMonth(monthOf(C.unitDate)))]); }
      catch (e) { v.innerHTML = '<div class="card card-pad"><b>Gagal memuat</b><div class="small muted">' + esc(e.message) + '</div></div>'; return; }
      C.units = units;
      v.innerHTML = '<div class="card card-pad"><div class="toolbar"><a class="btn sm" href="#/angber-cek" data-ck="back">← Daftar</a><h3 style="margin:0">Create Unit Inspection — pilih unit</h3></div>' +
        '<p class="small muted">F004 Pre-Journey Inspection <b>wajib setiap hari untuk setiap unit</b>, unit jalan atau tidak.</p>' +
        '<label class="fleet-fld" style="max-width:220px"><span>Tanggal</span><input class="input" type="date" id="ckUnitDate" value="' + esc(C.unitDate) + '"></label></div>' +
        (units.length ? '<div class="cek-trips">' + units.map(function (u) {
          var ui = unitInsp(u.id, C.unitDate);
          return '<button class="card cek-trip' + (ui ? ' done' : '') + '" data-ck="pick-unit" data-id="' + esc(u.id) + '"' + (ui ? ' data-done="1"' : '') + '><div><b>' + esc(u.id) + '</b> ' + esc(u.nopol || '') + ' <span class="muted small">' + esc(u.type || '') + '</span></div>' +
            '<div class="small muted">' + (u.driver ? 'Driver ' + esc(u.driver) : '') + (u.contractor ? ' · ' + esc(u.contractor) : '') + '</div>' +
            (ui ? '<div class="small" style="color:var(--ok)">✓ Sudah: ' + esc(ui.no) + ' · ' + esc(ui.status) + '</div>' : '<div class="small" style="color:var(--warn)">Belum diinspeksi</div>') + '</button>';
        }).join('') + '</div>'
          : '<div class="card empty"><h3>Master armada kosong</h3><p>Daftar unit diatur Mandor di Pengaturan → Master armada.</p></div>');
    }
    async function renderEdit(id) {
      var v = view();
      v.innerHTML = '<div class="card card-pad muted">Memuat…</div>';
      var r = find(id);
      if (!r) { for (var i = 0; i < 2 && !r; i++) { await loadMonth(visibleMonths()[i] || monthOf(today())).catch(function () {}); r = find(id); } }
      if (!r) { v.innerHTML = '<div class="card card-pad">Checklist tidak ditemukan. <a href="#/angber-cek">Kembali</a></div>'; return; }
      if (!C.form || C.form.id !== id) {
        C.form = clone(r); C.form.origMonth = monthOf(r.date);
        if (isUnit(r)) await ctx.fleet().loadMaster().catch(function () {});
        C.form.sign = await loadSign(monthOf(r.date), id).catch(function () { return null; });
      }
      drawForm();
    }

    // ---------- form isian ----------
    function yn(name, val, opts) {
      opts = opts || [['Y', 'Ya'], ['T', 'Tidak']];
      return '<div class="cek-yn" data-name="' + esc(name) + '">' + opts.map(function (o) {
        return '<button type="button" class="cek-b' + (val === o[0] ? ' on v-' + o[0] : '') + '" data-ckv="' + esc(name) + '" data-v="' + o[0] + '">' + o[1] + '</button>';
      }).join('') + '</div>';
    }
    function inp(name, val, ph, type) { return '<input class="input" ' + (type ? 'type="' + type + '" ' : '') + 'data-ckf="' + esc(name) + '" value="' + esc(val == null ? '' : val) + '"' + (ph ? ' placeholder="' + esc(ph) + '"' : '') + '>'; }
    function sel(name, val, opts) { return '<select class="select" data-ckf="' + esc(name) + '">' + opts.map(function (o) { var v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('') + '</select>'; }
    function fld(label, html, cls) { return '<label class="fleet-fld' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span>' + html + '</label>'; }
    function drawForm() {
      var f = C.form, h = f.h, unit = isUnit(f);
      var head = '<div class="card card-pad"><div class="toolbar"><a class="btn sm" href="#/angber-cek" data-ck="back">← Daftar</a><div style="flex:1;min-width:0"><h3 style="margin:0">' + (unit ? (f.id ? 'Edit Unit Inspection ' + esc(f.no || '') : 'Unit Inspection (F004)') : (f.id ? 'Edit Checklist ' + esc(f.no || '') : 'Checklist Perjalanan baru')) + '</h3>' +
        '<div class="small muted">' + (f.trip ? 'Dari Riwayat Armada ' + esc(f.trip.no || '') + ' · ' + esc(f.trip.program || '') + ' · ' + esc(dmy(f.date)) : esc(dmy(f.date))) + ' · diisi oleh <b>' + esc(f.createdBy || me()) + '</b></div></div>' +
        (f.id ? '' : '<button class="btn sm" data-ck="discard">Ganti ' + (unit ? 'unit' : 'armada') + '</button>') + '</div></div>';
      if (unit) return drawUnitForm(f, head);
      if (!h.jamBerangkat) h.jamBerangkat = nowHM();                    // jam berangkat otomatis = saat dibuat (bisa diganti)
      f.jmp.mit = f.jmp.mit || { speed: {} };
      if (!f.jmp.mit.speed || !Object.keys(f.jmp.mit.speed).length) f.jmp.mit.speed = Object.assign({}, SPEED_DEF);
      var need = jmpNeed(f), sug = jmpSuggest(f);
      f.jmpNeed = need.length > 0;
      var jt = jmpTotal(f.jmp), legacy = hasPji(f), ui = legacy ? null : unitInsp(h.unit, f.date);
      var ps = legacy ? pjiSummary(f.pji) : ui ? pjiSummary(ui.pji) : null;
      // A. Data perjalanan
      if (!f.maker) { try { f.maker = JSON.parse(localStorage.getItem(makerKey()) || 'null'); } catch (e) { f.maker = null; } }
      var mk = f.maker || {};
      var MK = '<div class="card card-pad cek-sec cek-maker"><div class="cek-grid">' +
        '<div class="fleet-fld"><span>Dibuat oleh (Dispatcher / HSSE) *</span><select class="select" data-ckf="maker">' + (mk.name ? '' : '<option value="" selected>— pilih —</option>') +
        MAKERS.map(function (g) { return '<optgroup label="' + g[0] + '">' + g[1].map(function (n) { var v = g[0] + '|' + n; return '<option value="' + esc(v) + '"' + (mk.role === g[0] && mk.name === n ? ' selected' : '') + '>' + esc(n) + ' — ' + g[0] + '</option>'; }).join('') + '</optgroup>'; }).join('') + '</select></div>' +
        (f.group ? '<div class="fleet-fld"><span>Pengemudi</span><input class="input" disabled value="Per kendaraan — dari reservasi (' + f.group.trips.length + ' armada)"></div>' : '<div class="fleet-fld"><span>Nama Pengemudi *</span>' + driverSel(f) + '</div>') + '</div>' +
        '<div class="small muted" style="margin-top:6px">Pengemudi tidak perlu tanda tangan — tanda tangan oleh Dispatcher / HSSE pembuat di bagian F.</div></div>';
      var A = '<div class="card card-pad cek-sec"><h4 class="section-title">A. Data Kendaraan &amp; Perjalanan <span class="small muted">(otomatis dari Riwayat Armada — bisa disesuaikan)</span></h4><div class="cek-grid">' +
        fld('No. Kendaraan / Unit', inp('h.unit', h.unit)) + fld('No. Polisi', inp('h.nopol', h.nopol)) + fld('Jenis / Merk kendaraan', inp('h.jenis', h.jenis)) +
        fld('Kategori kendaraan', sel('h.kategori', h.kategori, [['Berat', 'Kendaraan Berat'], ['Penumpang', 'Kendaraan Penumpang']])) +
        fld('No. Kontrak Pengemudi', inp('h.kontrak', h.kontrak, 'opsional')) +
        fld('Divisi', inp('h.divisi', h.divisi)) + fld('Departemen', inp('h.dept', h.dept)) +
        fld('Tempat asal', inp('h.asal', h.asal)) + fld('Tujuan perjalanan', inp('h.tujuan', h.tujuan)) +
        fld('Muatan / beban', inp('h.muatan', h.muatan)) + fld('Jumlah penumpang', inp('h.penumpang', h.penumpang, '0', 'number')) +
        fld('Tanggal berangkat', inp('h.tglBerangkat', h.tglBerangkat, '', 'date')) + fld('Waktu berangkat', inp('h.jamBerangkat', h.jamBerangkat, '', 'time')) +
        fld('Perkiraan tanggal tiba', inp('h.tglTiba', h.tglTiba, '', 'date')) + fld('Perkiraan waktu tiba', inp('h.jamTiba', h.jamTiba, '', 'time')) +
        fld('Prakiraan cuaca', sel('h.cuaca', h.cuaca, ['Cerah', 'Mendung', 'Hujan Ringan', 'Hujan Lebat', 'Banjir'])) +
        fld('Kelengkapan surat kendaraan &amp; izin mengemudi', sel('h.surat', h.surat, ['Lengkap', 'Tidak Lengkap'])) +
        fld('Jenis perjalanan', sel('h.jenisPerjalanan', h.jenisPerjalanan, [['Rutin', 'Rutin (rute sama setiap hari)'], ['Non-Rutin', 'Non-Rutin (rute berbeda / tidak terjadwal)']])) +
        fld('Wilayah perjalanan', sel('h.wilayah', h.wilayah, [['Dalam', 'Di dalam wilayah kerja'], ['Luar', 'Di luar wilayah kerja']])) +
        fld('Rute perjalanan yang akan dilalui', inp('h.rute', h.rute, 'mis. Gudang Rantau – Jl. Lintas – SP XII'), 'wide') +
        '</div></div>';
      if (f.group) {
        var GRP = '<div class="card card-pad cek-sec"><h4 class="section-title">' + esc(f.group.program) + ' — ' + f.group.trips.length + ' armada <span class="small muted">(sekali isi; saat diajukan otomatis jadi ' + f.group.trips.length + ' checklist, satu per kendaraan)</span></h4>' +
          '<div class="table-wrap"><table class="grid"><thead><tr><th>Unit</th><th>No. Polisi</th><th>Jenis</th><th>Pengemudi</th><th>Helper</th><th>Unit Inspection hari itu</th></tr></thead><tbody>' +
          f.group.trips.map(function (t) {
            var u = unitInsp(t.unit, f.date), pu = u ? pjiSummary(u.pji) : null;
            return '<tr><td><b>' + esc(t.unit) + '</b></td><td>' + esc(t.nopol || '') + '</td><td>' + esc(t.jenis || '') + '</td><td>' + esc(t.driver || '-') + '</td><td>' + esc(t.helper || '-') + '</td><td>' +
              (u ? '<span style="color:var(--' + (pu.t ? 'bad' : 'ok') + ')">' + esc(u.no) + (pu.t ? ' · ' + pu.t + ' tidak' : ' · layak') + '</span>' : '<span style="color:var(--warn)">belum ada</span>') + '</td></tr>';
          }).join('') + '</tbody></table></div></div>';
        view().__grp = GRP;
      }
      var UIbox = f.group ? '' : legacy ? '' : '<div class="card card-pad cek-sec cek-daily ' + (ui ? 'ok' : 'warn') + '"><b>F004 Unit Inspection ' + esc(h.unit) + ' tanggal ' + esc(dmy(f.date)) + ':</b> ' +
        (ui ? esc(ui.no) + ' · ' + esc(ui.status) + ' · ' + ps.y + '/' + ps.n + ' baik' + (ps.t ? ', <b>' + ps.t + ' tidak</b>' : '') : 'belum ada — buat dulu lewat <a href="#/angber-cek/unit">Create Unit Inspection</a> (wajib setiap hari).') + '</div>';
      var B = legacy ? pjiHtml(f, 'B. ') : '';
      // C. F001
      // C. F001
      var C1 = '<div class="card card-pad cek-sec"><h4 class="section-title">' + (legacy ? 'C' : 'B') + '. F001 — Pre-Journey Assessment <span class="small muted">(Lampiran 3)</span></h4>' +
        '<div class="small muted" style="margin-bottom:6px">2. Identifikasi Rute &amp; Risiko Perjalanan (maks. 8 segmen)</div><div class="cek-segs">' +
        f.pja.seg.map(function (sg, i) {
          return '<div class="cek-seg"><b>' + (i + 1) + '</b>' + inp('seg.' + i + '.r', sg.r, 'Rute / segmen') + inp('seg.' + i + '.b', sg.b, 'Bahaya potensial') + inp('seg.' + i + '.a', sg.a, 'Rute alternatif') + inp('seg.' + i + '.k', sg.k, 'Kondisi lalu lintas / hambatan') + inp('seg.' + i + '.d', sg.d, 'Dokumentasi (foto/catatan)') +
            (f.pja.seg.length > 1 ? '<button type="button" class="icon-btn" data-ck="seg-del" data-i="' + i + '" title="Hapus segmen">✕</button>' : '') + '</div>';
        }).join('') + '</div>' + (f.pja.seg.length < 8 ? '<button class="btn sm" data-ck="seg-add">+ Segmen</button>' : '') +
        '<div class="small muted" style="margin:14px 0 6px">3. Identifikasi Faktor Eskalasi — centang <b>Ya</b> bila ada faktor yang berpotensi meningkatkan risiko</div>' +
        '<div class="cek-esc">' + ESC.map(function (t, i) {
          var v = f.pja.esc[i + 1];
          return '<div class="cek-pji-row' + (!v ? ' blank' : v === 'Y' ? ' warn' : '') + '"><span class="cek-pji-l">' + (i + 1) + '. ' + esc(t) + (i === 12 ? ' ' + inp('pja.escLain', f.pja.escLain, 'sebutkan…') : '') + '</span>' + yn('esc.' + (i + 1), v) + '</div>';
        }).join('') + '</div>' +
        '<div class="small" style="margin:6px 0 0"><button class="btn sm" data-ck="esc-none">Semua <b>Tidak</b></button></div>' +
        '<div class="cek-jmp-need ' + (need.length ? 'yes' : 'no') + '"><b>4. Apakah perjalanan ini membutuhkan Journey Management Plan (JMP)? ' + (need.length ? 'YA — WAJIB' : 'TIDAK') + '</b><div class="small">' +
        (need.length ? need.map(esc).join('<br>') : 'Perjalanan ' + esc((h.jenisPerjalanan || 'Rutin').toLowerCase()) + ' di dalam wilayah kerja tanpa faktor eskalasi.') +
        '</div><div class="small muted">Catatan TKO: JMP wajib untuk a. perjalanan rutin dengan faktor eskalasi pada tabel 3; b. perjalanan non-rutin terjadwal/tidak terjadwal di luar wilayah kerja.</div></div></div>';
      // D. F002 JMP
      var D = '';
      if (need.length) {
        D = '<div class="card card-pad cek-sec"><h4 class="section-title">D. F002 — Journey Management Plan (JMP) <span class="small muted">(Lampiran 4 · ikut Review HSSE &amp; approval Checklist)</span></h4>' +
          '<div class="cek-grid">' + fld('Perkiraan jarak (KM)', inp('jmp.km', f.jmp.km, 'mis. 45', 'number')) +
          fld('Tgl. terakhir Defensive Driving Training', inp('jmp.ddt', f.jmp.ddt, '', 'date')) + fld('Tgl. terakhir Evaluasi Perilaku Mengemudi', inp('jmp.eval', f.jmp.eval, '', 'date')) + '</div>' +
          '<div class="cek-jmp">' + JMP.map(function (x) {
            // nilai otomatis dari data perjalanan selama belum diubah manual
            if (!(f.jmp.u || {})[x.k] && sug[x.k] != null) f.jmp.s[x.k] = String(sug[x.k]);
            var val = f.jmp.s[x.k] != null ? f.jmp.s[x.k] : '';
            return fld(x.k + '. ' + esc(x.t), sel('jmps.' + x.k, val, [['', '— pilih —']].concat(x.o.map(function (o, i) { return [String(i), o[0] + ' (' + o[1] + ')']; }))));
          }).join('') + '</div>';
        jt = jmpTotal(f.jmp);
        D += '<div class="cek-risk risk-' + jt.cat.toLowerCase() + '">Jumlah nilai risiko <b>' + jt.total + '</b> (' + jt.n + '/12 dinilai) — kategori <b>' + jt.cat.toUpperCase() + '</b>' +
          '<div class="small">' + (jt.cat === 'Rendah' ? 'Otorisasi kendaraan berat: Site Controller (SC) · kendaraan penumpang: Assistant Manager/Setara.' : 'Otorisasi kendaraan berat: Field Manager / General Manager · kendaraan penumpang: ' + (jt.cat === 'Tinggi' ? 'Manager Lini Fungsi Pengguna' : 'Assistant Manager/Setara') + '. Langkah mitigasi harus diidentifikasi.') + '</div></div>' +
          '<div class="small muted" style="margin:12px 0 6px">Langkah Mitigasi</div><div class="cek-grid">' +
          fld('1. Inspeksi kondisi kendaraan', '<input class="input" disabled value="' + (f.group ? 'Per kendaraan — lihat kolom Unit Inspection di daftar armada' : !ps ? 'Belum ada Unit Inspection hari ini' : ps.t ? 'Tidak Layak (' + ps.t + ' butir F004 Tidak)' : 'Layak (dari F004)') + '">') +
          fld('2. Jarak aman berdasarkan kepadatan jalan', sel('jmp.mit.jarakAman', f.jmp.mit.jarakAman, [['', '— pilih —'], 'Lancar', 'Tidak Lancar/macet'])) +
          fld('4. Pengemudi cadangan', sel('jmp.mit.cadangan', f.jmp.mit.cadangan, ['Tidak Perlu', 'Perlu'])) +
          fld('5. Langkah mitigasi lainnya (bila ada)', inp('jmp.mit.lain', f.jmp.mit.lain), 'wide') + '</div>' +
          '<div class="small muted" style="margin:8px 0 4px">3. Batas kecepatan maksimum sesuai kelas jalan (km/jam) — otomatis sesuai peraturan acuan TKO (PP 79/2013), bisa diubah</div><div class="cek-speed">' +
          SPEED.map(function (sp) { return fld(sp[1], inp('jmp.speed.' + sp[0], f.jmp.mit.speed[sp[0]], 'km/jam', 'number')); }).join('') + '</div></div>';
      }
      // E. F003
      var E = '<div class="card card-pad cek-sec"><h4 class="section-title">E. F003 — Daftar Periksa Keselamatan Transportasi Darat (LTS) <span class="small muted">(Lampiran 5 · centang oleh Pengemudi/Operator; Pemilik Pekerjaan memverifikasi saat approve)</span></h4>' +
        '<div class="toolbar" style="margin-bottom:6px"><button class="btn sm" data-ck="lts-all">Centang semua</button></div>' +
        LTS.map(function (x, i) {
          var on = !!f.lts.c[i + 1];
          return '<label class="cek-lts' + (on ? ' on' : '') + '"><input type="checkbox" data-ckc="' + (i + 1) + '"' + (on ? ' checked' : '') + '><span class="cek-lts-n">' + (i + 1) + '</span><div><b>' + esc(x[0]) + '</b><div class="small muted">' + esc(x[1]) + '</div></div></label>';
        }).join('') +
        '<div class="cek-grid" style="margin-top:10px">' + fld('Catatan pembelajaran atau temuan untuk perbaikan', '<textarea class="input" rows="2" data-ckf="lts.cat">' + esc(f.lts.cat || '') + '</textarea>', 'wide') +
        fld('Pekerjaan dan lokasi yang diperiksa', inp('lts.lokasi', f.lts.lokasi), 'wide') + '</div></div>';
      // F. Tanda tangan Dispatcher / HSSE pembuat
      var F = '<div class="card card-pad cek-sec"><h4 class="section-title">F. Tanda Tangan ' + esc(mk.role || 'Dispatcher / HSSE') + ' <span class="small muted">(wajib — tertempel di F001, JMP &amp; F003 sebagai pembuat)</span></h4>' +
        '<div class="cek-sign-wrap"><canvas id="ckSign" width="600" height="200"></canvas>' + (f.sign ? '<img class="cek-sign-old" src="' + f.sign + '" alt="Tanda tangan">' : '') + '</div>' +
        '<div class="toolbar"><button class="btn sm" data-ck="sign-clear">Hapus tanda tangan</button><span class="small muted">' + esc(mk.name ? mk.name + ' (' + mk.role + ')' : 'pilih nama pembuat di atas') + '</span></div></div>';
      var foot = footHtml(f, need.length);
      if (f.group) A = A.replace(/<label class="fleet-fld"><span>(No\. Kendaraan \/ Unit|No\. Polisi|Jenis \/ Merk kendaraan)<\/span>[\s\S]*?<\/label>/g, '');
      view().innerHTML = head + MK + (f.group ? view().__grp : '') + A + UIbox + B + C1 + D + E + F + foot;
      initSign();
      saveDraft();
    }
    function footHtml(f, jmp) {
      return '<div class="card card-pad cek-submit"><div class="small muted">Setelah diajukan langsung ke approval <b>Mandor / Owner / Co-Owner</b>' + (jmp ? ' — <b>JMP</b> ikut di-approve sekaligus' : '') + '. Draft tersimpan otomatis di perangkat ini.</div>' +
        '<div class="toolbar"><button class="btn" data-ck="preview">Preview PDF</button><button class="btn primary" data-ck="submit">' + (f.id ? 'Simpan &amp; ajukan ulang' : isUnit(f) ? 'Ajukan Unit Inspection' : 'Ajukan Checklist') + '</button></div></div>';
    }
    function pjiHtml(f, prefix) {
      var ps = pjiSummary(f.pji);
      return '<div class="card card-pad cek-sec"><h4 class="section-title">' + (prefix || '') + 'F004 — Pre-Journey Inspection Checklist <span class="small muted">(Lampiran 6 · ' + ps.y + ' Ya · ' + ps.t + ' Tidak · ' + ps.na + ' N/A · ' + ps.blank + ' belum)</span></h4>' +
        '<div class="toolbar" style="margin-bottom:8px"><button class="btn sm" data-ck="pji-all">Tandai semua <b>Ya</b></button><span class="small muted">lalu ubah butir yang <b>Tidak</b> dan isi keterangannya. N/A = tidak ada pada unit ini.</span></div>' +
        PJI.map(function (s, si) {
          return '<div class="cek-pji-sec"><div class="cek-pji-h">' + esc(s.sec) + '</div>' + s.groups.map(function (g) {
            var gHead = '<div class="cek-pji-g"><b>' + g.n + '. ' + esc(g.t) + '</b>' + (g.q ? ' <span class="small muted">' + esc(g.q) + '</span>' : '') + '</div>';
            var rows = (g.items.length ? g.items.map(function (it, ii) { return [si + '.' + g.n + '.' + ii, it]; }) : [[si + '.' + g.n, g.q ? 'Berfungsi baik' : g.t]]).map(function (x) {
              var v = f.pji.a[x[0]];
              return '<div class="cek-pji-row' + (v === 'T' ? ' bad' : !v ? ' blank' : '') + '"><span class="cek-pji-l">' + esc(x[1]) + '</span>' + yn('pji.' + x[0], v, [['Y', 'Ya'], ['T', 'Tidak'], ['NA', 'N/A']]) +
                '<input class="input sm cek-ket" data-ckf="pjik.' + esc(x[0]) + '" value="' + esc(f.pji.k[x[0]] || '') + '" placeholder="Keterangan' + (v === 'T' ? ' (wajib)' : '') + '"></div>';
            }).join('');
            return gHead + rows;
          }).join('') + '</div>';
        }).join('') +
        fld('Catatan', '<textarea class="input" rows="2" data-ckf="pji.cat">' + esc(f.pji.cat || '') + '</textarea>', 'wide') + '</div>';
    }
    // pilihan Operator / Pengemudi: default driver unit (master armada), driver lain (jenis sama dulu), atau ketik manual
    // nama operator/pengemudi diseragamkan: buang akhiran "/operator", "/ helper", spasi ganda; ejaan ikut master bila cocok
    function canonName(n) {
      n = String(n || '').replace(/\s*\/.*$/, '').replace(/\s+/g, ' ').trim();
      if (!n) return '';
      var M = (S.fleet && S.fleet.master) || {}, lo = n.toLowerCase(), hit = '';
      (M.drivers || []).map(function (d) { return d.name; }).concat((M.units || []).map(function (u) { return u.driver; }), (M.helpers || []).map(function (d) { return d && d.name || d; }))
        .forEach(function (x) { if (!hit && x && String(x).trim().toLowerCase() === lo) hit = String(x).trim(); });
      return hit || n;
    }
    function driverSel(f) {
      var M = (S.fleet && S.fleet.master) || {}, units = M.units || [], drivers = M.drivers || [];
      var u = units.filter(function (x) { return x.id === f.h.unit; })[0] || {}, type = (u.type || f.h.jenis || '').toLowerCase();
      var names = [], seen = {};
      function add(n) { n = String(n || '').trim(); if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; names.push(n); } }
      add(u.driver);
      drivers.filter(function (d) { return String(d.type || '').toLowerCase() === type; }).forEach(function (d) { add(d.name); });
      drivers.forEach(function (d) { add(d.name); });
      units.forEach(function (x) { add(x.driver); });
      if (!f.h.driver && !f.h.driverManual && u.driver) f.h.driver = u.driver;
      if (!names.length) return inp('h.driver', f.h.driver, 'Ketik nama operator / pengemudi');
      if (f.h.driver && !seen[f.h.driver.toLowerCase()]) f.h.driverManual = true;
      if (f.h.driverManual) return inp('h.driver', f.h.driver, 'Ketik nama operator / pengemudi') + '<a href="#" class="small" data-ck="drv-list">← pilih dari daftar</a>';
      return '<select class="select" data-ckf="h.driver">' + (f.h.driver ? '' : '<option value="" selected>— pilih —</option>') + names.map(function (n) { return '<option' + (n === f.h.driver ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') +
        '<option value="__other">Lainnya (ketik nama)…</option></select>' + (u.driver ? '<div class="small muted">Default unit ini: ' + esc(u.driver) + '</div>' : '');
    }
    function drawUnitForm(f, head) {
      var h = f.h;
      var A = '<div class="card card-pad cek-sec"><h4 class="section-title">A. Data Unit</h4><div class="cek-grid">' +
        fld('Tanggal inspeksi', inp('date', f.date, '', 'date')) + fld('No. Kendaraan / Unit', inp('h.unit', h.unit)) + fld('No. Polisi', inp('h.nopol', h.nopol)) +
        fld('Jenis / Merk kendaraan', inp('h.jenis', h.jenis)) + '<div class="fleet-fld"><span>Operator / Pengemudi</span>' + driverSel(f) + '</div>' +
        fld('Divisi', inp('h.divisi', h.divisi)) + fld('Departemen', inp('h.dept', h.dept)) + '</div>' +
        (f.carry ? '<div class="cek-daily ok card-pad" style="margin-top:10px;border-radius:10px"><b>Diisi otomatis dari Unit Inspection terakhir ' + esc(f.carry.no) + ' (' + esc(dmy(f.carry.date)) + ')</b> — centang &amp; keterangan kemarin sudah terisi, tinggal update yang berubah (kerusakan baru / sudah diperbaiki).</div>' : '') + '</div>';
      var SG = '<div class="card card-pad cek-sec"><h4 class="section-title">C. Tanda Tangan Operator / Pengemudi <span class="small muted">(wajib — tertempel di F004 sebagai Yang Memeriksa)</span></h4>' +
        '<div class="cek-sign-wrap"><canvas id="ckSign" width="600" height="200"></canvas>' + (f.sign ? '<img class="cek-sign-old" src="' + f.sign + '" alt="Tanda tangan">' : '') + '</div>' +
        '<div class="toolbar"><button class="btn sm" data-ck="sign-clear">Hapus tanda tangan</button><span class="small muted">' + esc(h.driver || 'Operator / Pengemudi') + '</span></div></div>';
      var foot = '<div class="card card-pad cek-submit"><div class="small muted">Unit Inspection tidak perlu approval — kewajiban harian Operator. Draft tersimpan otomatis di perangkat ini.</div>' +
        '<div class="toolbar"><button class="btn" data-ck="preview">Preview PDF</button><button class="btn primary" data-ck="submit">Submit</button></div></div>';
      view().innerHTML = head + A + pjiHtml(f, 'B. ') + SG + foot;
      initSign();
      saveDraft();
    }

    // ---------- tanda tangan di layar ----------
    function initSign() {
      var cv = document.getElementById('ckSign'); if (!cv) return;
      var g = cv.getContext('2d'), drawing = false, last = null, dirty = false;
      g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a6b';
      if (C.form.sign) { var im = new Image(); im.onload = function () { g.drawImage(im, 0, 0, cv.width, cv.height); var o = document.querySelector('.cek-sign-old'); if (o) o.remove(); }; im.src = C.form.sign; }
      function pos(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; }
      cv.addEventListener('pointerdown', function (e) { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
      cv.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pos(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; dirty = true; e.preventDefault(); });
      function end() { if (!drawing) return; drawing = false; if (dirty) { C.form.sign = cv.toDataURL('image/png'); saveDraft(); } }
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('pointerleave', end);
    }

    // ---------- isian -> C.form ----------
    function setPath(obj, path, val) {
      var p = path.split('.'), o = obj;
      for (var i = 0; i < p.length - 1; i++) { if (o[p[i]] == null) o[p[i]] = {}; o = o[p[i]]; }
      o[p[p.length - 1]] = val;
    }
    function onField(name, val) {
      var f = C.form;
      if (name === 'maker') {
        var mp = String(val || '').split('|');
        f.maker = mp[1] ? { role: mp[0], name: mp[1] } : null;
        try { if (f.maker) localStorage.setItem(makerKey(), JSON.stringify(f.maker)); } catch (e) { /* abaikan */ }
        return;
      }
      if (name.indexOf('pjik.') === 0) f.pji.k[name.slice(5)] = val;
      else if (name.indexOf('seg.') === 0) { var q = name.split('.'); f.pja.seg[+q[1]][q[2]] = val; }
      else if (name.indexOf('jmps.') === 0) { f.jmp.s[name.slice(5)] = val; (f.jmp.u = f.jmp.u || {})[name.slice(5)] = 1; }
      else if (name.indexOf('jmp.speed.') === 0) f.jmp.mit.speed[name.slice(10)] = val;
      else setPath(f, name, val);
    }
    // perubahan yang memengaruhi kebutuhan JMP / saran nilai -> gambar ulang
    var REDRAW = { maker: 1, 'h.jenisPerjalanan': 1, 'h.wilayah': 1, 'h.cuaca': 1, 'h.jamBerangkat': 1, 'h.jamTiba': 1, 'h.tglBerangkat': 1, 'h.tglTiba': 1, 'h.kategori': 1, 'h.penumpang': 1, 'jmp.km': 1 };
    function redraw() { var y = window.scrollY; drawForm(); window.scrollTo(0, y); }

    function validate(f) {
      var miss = [];
      if (f.h.driver) f.h.driver = canonName(f.h.driver);
      if (!f.group && (!f.h.unit || !f.h.driver)) miss.push('Unit & nama ' + (isUnit(f) ? 'operator/pengemudi' : 'pengemudi'));
      if (hasPji(f)) {
        var ps = pjiSummary(f.pji);
        if (ps.blank) miss.push('F004: ' + ps.blank + ' butir belum dijawab');
        var noKet = PJI_KEYS.filter(function (k) { return f.pji.a[k[0]] === 'T' && !(f.pji.k[k[0]] || '').trim(); });
        if (noKet.length) miss.push('F004: keterangan untuk butir "Tidak" (' + noKet.map(function (k) { return k[1]; }).slice(0, 3).join(', ') + ')');
      }
      if (isUnit(f)) { if (!f.sign) miss.push('Tanda tangan operator / pengemudi'); return miss; }
      if (!f.maker || !f.maker.name) miss.push('Dibuat oleh (Dispatcher / HSSE)');
      if (!f.sign) miss.push('Tanda tangan ' + ((f.maker && f.maker.role) || 'Dispatcher / HSSE'));
      if (!f.h.jamBerangkat) miss.push('Waktu berangkat');
      var escBlank = ESC.filter(function (t, i) { return !f.pja.esc[i + 1]; }).length;
      if (escBlank) miss.push('F001: ' + escBlank + ' faktor eskalasi belum dijawab');
      if (f.pja.esc[13] === 'Y' && !(f.pja.escLain || '').trim()) miss.push('F001: sebutkan faktor eskalasi lainnya');
      if (!f.pja.seg.some(function (s) { return (s.r || '').trim(); })) miss.push('F001: minimal 1 rute/segmen');
      if (jmpNeed(f).length) {
        var jt = jmpTotal(f.jmp);
        if (jt.n < 12) miss.push('F002 JMP: ' + (12 - jt.n) + ' aspek risiko belum dinilai');
        if (!f.jmp.km) miss.push('F002 JMP: perkiraan jarak');
      }
      var lts = Object.keys(f.lts.c).filter(function (k) { return f.lts.c[k]; }).length;
      if (lts < 8) miss.push('F003: ' + (8 - lts) + ' tindakan pengendalian belum dicentang (kendaraan tidak boleh berangkat sebelum semua terpenuhi)');
      return miss;
    }
    async function submit() {
      var f = C.form, miss = validate(f);
      if (miss.length) { toast('Lengkapi dulu: ' + miss[0] + (miss.length > 1 ? ' (+' + (miss.length - 1) + ' lainnya)' : ''), true); return; }
      var unit = isUnit(f), need = unit ? [] : jmpNeed(f), m = monthOf(f.date), at = new Date().toISOString(), sign = f.sign;
      if (f.id && f.origMonth && f.origMonth !== m) { toast('Tanggal tidak bisa dipindah ke bulan lain saat edit', true); return; }
      var body = clone(f); delete body.sign; delete body.origMonth;
      body.jmpNeed = need.length > 0; body.jmpWhy = need;
      if (body.jmpNeed) { var jt = jmpTotal(body.jmp); body.jmp.total = jt.total; body.jmp.cat = jt.cat; } else if (!unit) body.jmp = { km: '', s: {}, mit: { speed: {} } };
      loading('Menyimpan…');
      try {
        var id = f.id || ('CK' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)), no = f.no;
        if (f.group && !f.id) {
          var gid = 'G' + Date.now().toString(36), ids = [], nos = [];
          var grpInfo = { id: gid, program: f.group.program, n: f.group.trips.length };
          delete body.group;
          await save(m, function (list) {
            var seq = list.filter(function (x) { return String(x.no || '').indexOf('CHK-') === 0; }).reduce(function (a, x) { var n = +String(x.no || '').split('-').pop(); return n > a ? n : a; }, 0);
            f.group.trips.forEach(function (t, i) {
              var rid = 'CK' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5), rno = 'CHK-' + m.slice(2, 4) + m.slice(5, 7) + '-' + String(++seq).padStart(3, '0');
              ids.push(rid); nos.push(rno);
              var rec = clone(body);
              rec.tripId = t.id;
              rec.trip = { no: t.no || '', program: t.program || '', unit: t.unit || '', jenis: t.jenis || '', fungsi: t.fungsi || '', user: t.user || '', barang: t.barang || '', tonase: t.tonase == null ? '' : t.tonase };
              rec.h.unit = t.unit || ''; rec.h.nopol = t.nopol || ''; rec.h.jenis = t.jenis || ''; rec.h.driver = t.driver || ''; rec.h.dept = deptFor({ jenis: t.jenis, unit: t.unit });
              rec.grp = Object.assign({ idx: i + 1 }, grpInfo);
              list.push(Object.assign(rec, { id: rid, no: rno, status: ST.pending, jmpStatus: rec.jmpNeed ? ST.pending : null, createdBy: me(), createdById: S.user.id, createdAt: at }));
            });
            return list;
          }, 'Checklist Inspection: ajukan ' + f.group.program + ' ' + f.group.trips.length + ' armada ' + f.date + ' (' + me() + ')',
          sign ? { set: ids.reduce(function (o, x) { o[x] = sign; return o; }, {}) } : null);
          clearDraft('trip');
          C.form = null; C.filt = canApprove() ? ST.pending : 'Semua'; C.month = null;
          toast(f.group.program + ': ' + ids.length + ' checklist dibuat (' + nos[0] + ' – ' + nos[nos.length - 1] + ') — menunggu approval');
          location.hash = '#/angber-cek';
          return;
        }
        await save(m, function (list) {
          if (f.id) {
            return list.map(function (x) {
              if (x.id !== f.id) return x;
              var nx = Object.assign({}, x, body, { status: unit ? ST.done : ST.pending, updatedBy: me(), updatedAt: at, jmpStatus: body.jmpNeed ? ST.pending : null });
              ['approvedBy', 'approvedById', 'approvedAt', 'signerId', 'signerName', 'rejectBy', 'rejectNote', 'rejectAt', 'jmpBy', 'jmpById', 'jmpAt', 'reviewedBy', 'reviewedById', 'reviewedAt'].forEach(function (k) { delete nx[k]; });
              return nx;
            });
          }
          var pre = unit ? 'UI-' : 'CHK-';
          var seq = list.filter(function (x) { return String(x.no || '').indexOf(pre) === 0; }).reduce(function (a, x) { var n = +String(x.no || '').split('-').pop(); return n > a ? n : a; }, 0) + 1;
          no = pre + m.slice(2, 4) + m.slice(5, 7) + '-' + String(seq).padStart(3, '0');
          list.push(Object.assign(body, { id: id, no: no, status: unit ? ST.done : ST.pending, jmpStatus: body.jmpNeed ? ST.pending : null, createdBy: me(), createdById: S.user.id, createdAt: at }));
          return list;
        }, 'Checklist Inspection: ' + (f.id ? 'ubah ' + no : 'ajukan ' + (unit ? 'Unit Inspection' : 'checklist')) + ' ' + f.h.unit + ' ' + f.date + ' (' + me() + ')',
        { set: (function () { var o = {}; o[id] = sign || null; return o; })() });
        if (!f.id) clearDraft(unit ? 'unit' : 'trip');
        C.form = null; C.filt = unit ? TAB_UNIT : canApprove() ? ST.pending : 'Semua'; C.month = null;
        toast(unit ? 'Unit Inspection ' + (no || '') + ' tersubmit' : 'Checklist ' + (no || '') + (need.length ? ' + JMP' : '') + ' diajukan — menunggu approval Mandor / Owner / Co-Owner');
        location.hash = '#/angber-cek';
      } catch (e) { toast('Gagal menyimpan: ' + e.message, true); }
      finally { loading(false); }
    }

    // ---------- review HSSE (tanda tangan reviewer di layar) ----------
    function review(id) {
      var r = find(id); if (!r || r.status !== ST.review) return;
      var ps = hasPji(r) ? pjiSummary(r.pji) : null;
      var ov = document.createElement('div');
      ov.className = 'pw-modal cek-rev-modal';
      ov.innerHTML = '<div class="card card-pad"><h3 style="margin:0 0 4px">Review HSSE — ' + esc(r.no) + '</h3>' +
        '<div class="small muted" style="margin-bottom:8px">' + esc(r.h.unit) + ' · ' + esc(dmy(r.date)) + ' · dibuat ' + esc(r.createdBy) + (ps ? ' · F004 ' + ps.y + '/' + ps.n + ' baik' + (ps.t ? ', ' + ps.t + ' tidak' : '') : '') + (r.jmpNeed ? ' · JMP wajib' : '') + '</div>' +
        '<div class="small" style="margin-bottom:6px">Tanda tangan Reviewer (<b>' + esc(me()) + '</b>):</div>' +
        '<div class="cek-sign-wrap"><canvas id="ckRevSign" width="600" height="200"></canvas></div>' +
        '<div class="toolbar" style="margin-top:10px"><button class="btn sm" data-rv="clear">Hapus</button><button class="btn sm" data-rv="pdf">Lihat PDF</button><span class="spacer"></span><button class="btn" data-rv="cancel">Batal</button><button class="btn primary" data-rv="ok">Review selesai &amp; teruskan ke approval</button></div></div>';
      document.body.appendChild(ov);
      var cv = ov.querySelector('#ckRevSign'), g = cv.getContext('2d'), drawing = false, last = null, dirty = false;
      g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#0b2a6b';
      function pos(e) { var b = cv.getBoundingClientRect(); return [(e.clientX - b.left) * cv.width / b.width, (e.clientY - b.top) * cv.height / b.height]; }
      cv.addEventListener('pointerdown', function (e) { drawing = true; last = pos(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
      cv.addEventListener('pointermove', function (e) { if (!drawing) return; var p = pos(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; dirty = true; e.preventDefault(); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { cv.addEventListener(ev, function () { drawing = false; }); });
      ov.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-rv]'); if (!b) return;
        var a = b.getAttribute('data-rv');
        if (a === 'cancel') { ov.remove(); return; }
        if (a === 'clear') { g.clearRect(0, 0, cv.width, cv.height); dirty = false; return; }
        if (a === 'pdf') { downloadPdf(r); return; }
        if (!dirty) { toast('Tanda tangan reviewer dulu di kotak', true); return; }
        var img = cv.toDataURL('image/png');
        loading('Menyimpan review…');
        try {
          var at = new Date().toISOString();
          await save(monthOf(r.date), function (list) {
            return list.map(function (x) { return x.id === id && x.status === ST.review ? Object.assign({}, x, { status: ST.pending, reviewedBy: me(), reviewedById: S.user.id, reviewedAt: at }) : x; });
          }, 'Checklist Inspection: review HSSE ' + r.no + ' (' + me() + ')', (function () { var o = {}; o[id + ':rev'] = img; return { set: o }; })());
          ov.remove();
          toast(r.no + ' sudah direview — diteruskan ke approval Mandor / Owner / Co-Owner');
          renderList();
        } catch (err) { toast('Gagal: ' + err.message, true); }
        finally { loading(false); }
      });
    }

    // ---------- approval ----------
    async function approve(id) {
      var r = find(id); if (!r || (r.status !== ST.pending && r.status !== ST.review)) return;
      await pass().load().catch(function () {});
      var pj = pejabat(r.date, (pass().signs() || { users: {} }).users);
      if (!pj) { toast('Tanda tangan Owner / Co-Owner belum diatur (Pengaturan → Tanda tangan & profil penyetuju)', true); return; }
      var ps = hasPji(r) ? pjiSummary(r.pji) : null, day = +r.date.slice(8, 10);
      if (!confirm('Approve ' + r.no + ' — ' + r.h.unit + ' (' + dmy(r.date) + ')?\n\n' + (ps ? 'F004: ' + ps.y + ' baik' + (ps.t ? ', ' + ps.t + ' TIDAK' : '') + '\n' : '') +
        (isUnit(r) ? '' : 'F001: JMP ' + (r.jmpNeed ? 'wajib — JMP ikut disetujui sekaligus' : 'tidak wajib') + '\nF003: semua tindakan pengendalian dicentang\n') +
        (r.maker ? 'Dibuat oleh: ' + r.maker.name + ' (' + r.maker.role + ')\n' : r.reviewedBy ? 'Review HSSE: ' + r.reviewedBy + '\n' : '') +
        '\nTanda tangan yang tertempel: ' + (pj.sg.full || pj.sg.name) + ' (tanggal ' + day + ' — ' + (day % 2 ? 'ganjil → Owner' : 'genap → Co-Owner') + ').')) return;
      loading('Approve…');
      try {
        var at = new Date().toISOString();
        await save(monthOf(r.date), function (list) {
          return list.map(function (x) {
            if (x.id !== id || (x.status !== ST.pending && x.status !== ST.review)) return x;
            var nx = Object.assign({}, x, { status: ST.ok, approvedBy: me(), approvedById: S.user.id, approvedAt: at, signerId: pj.id, signerName: pj.sg.full || pj.sg.name });
            if (x.jmpNeed) Object.assign(nx, { jmpStatus: ST.ok, jmpBy: me(), jmpById: S.user.id, jmpAt: at, jmpSignerId: pj.id });
            return nx;
          });
        }, 'Checklist Inspection: approve ' + r.no + ' (' + me() + ')');
        toast(r.no + (r.jmpNeed ? ' + JMP' : '') + ' disetujui — TTD ' + (pj.sg.full || pj.sg.name) + ' tertempel');
        renderList();
      } catch (e) { toast('Gagal: ' + e.message, true); }
      finally { loading(false); }
    }
    async function approveGroup(gid) {
      var recs = allLoaded().filter(function (x) { return x.grp && x.grp.id === gid && (x.status === ST.pending || x.status === ST.review); });
      if (!recs.length) return;
      await pass().load().catch(function () {});
      var pj = pejabat(recs[0].date, (pass().signs() || { users: {} }).users);
      if (!pj) { toast('Tanda tangan Owner / Co-Owner belum diatur (Pengaturan → Tanda tangan & profil penyetuju)', true); return; }
      var day = +recs[0].date.slice(8, 10);
      if (!confirm('Approve semua ' + recs[0].grp.program + ' (' + dmy(recs[0].date) + ') — ' + recs.length + ' checklist?\n' + recs.map(function (r) { return r.no + ' · ' + r.h.unit + ' · ' + (r.h.driver || '-'); }).join('\n') +
        (recs[0].jmpNeed ? '\n\nJMP ikut disetujui sekaligus.' : '') + '\n\nTanda tangan yang tertempel: ' + (pj.sg.full || pj.sg.name) + ' (tanggal ' + day + ' — ' + (day % 2 ? 'ganjil → Owner' : 'genap → Co-Owner') + ').')) return;
      loading('Approve ' + recs.length + ' checklist…');
      try {
        var at = new Date().toISOString(), ids = {};
        recs.forEach(function (r) { ids[r.id] = 1; });
        await save(monthOf(recs[0].date), function (list) {
          return list.map(function (x) {
            if (!ids[x.id] || (x.status !== ST.pending && x.status !== ST.review)) return x;
            var nx = Object.assign({}, x, { status: ST.ok, approvedBy: me(), approvedById: S.user.id, approvedAt: at, signerId: pj.id, signerName: pj.sg.full || pj.sg.name });
            if (x.jmpNeed) Object.assign(nx, { jmpStatus: ST.ok, jmpBy: me(), jmpById: S.user.id, jmpAt: at, jmpSignerId: pj.id });
            return nx;
          });
        }, 'Checklist Inspection: approve ' + recs[0].grp.program + ' ' + recs.length + ' checklist (' + me() + ')');
        toast(recs.length + ' checklist ' + recs[0].grp.program + ' disetujui — TTD ' + (pj.sg.full || pj.sg.name));
        renderList();
      } catch (e) { toast('Gagal: ' + e.message, true); }
      finally { loading(false); }
    }
    async function approveJmp(id) {
      var r = find(id); if (!r || !canJmp()) return;
      await pass().load().catch(function () {});
      var sgj = pass().signs().users[S.user.id];
      if (!sgj || !sgj.img) { toast('Atur nama & tanda tangan Anda dulu di Pengaturan → Tanda tangan & profil penyetuju', true); return; }
      var jt = jmpTotal(r.jmp);
      if (!confirm('Approve JMP ' + r.no + ' — risiko ' + jt.cat + ' (' + jt.total + ')?\n\nTanda tangan Anda tertempel otomatis sebagai Fungsi Pengguna, dan tanda DRAFT di JMP hilang.')) return;
      loading('Approve JMP…');
      try {
        var at = new Date().toISOString();
        await save(monthOf(r.date), function (list) {
          return list.map(function (x) { return x.id === id ? Object.assign({}, x, { jmpStatus: ST.ok, jmpBy: me(), jmpById: S.user.id, jmpAt: at }) : x; });
        }, 'Checklist Inspection: approve JMP ' + r.no + ' (' + me() + ')');
        toast('JMP ' + r.no + ' disetujui');
        renderList();
      } catch (e) { toast('Gagal: ' + e.message, true); }
      finally { loading(false); }
    }
    async function reject(id) {
      var r = find(id); if (!r) return;
      var why = prompt('Alasan menolak ' + r.no + ' (akan terlihat oleh pembuat):', '');
      if (why === null) return;
      loading('Menyimpan…');
      try {
        var at = new Date().toISOString();
        await save(monthOf(r.date), function (list) { return list.map(function (x) { return x.id === id ? Object.assign({}, x, { status: ST.no, rejectBy: me(), rejectNote: why, rejectAt: at }) : x; }); },
          'Checklist Inspection: tolak ' + r.no + ' (' + me() + ')');
        toast(r.no + ' ditolak'); renderList();
      } catch (e) { toast('Gagal: ' + e.message, true); }
      finally { loading(false); }
    }
    async function remove(id) {
      var r = find(id); if (!r) return;
      if (!confirm('Hapus ' + r.no + ' (' + r.h.unit + ', ' + dmy(r.date) + ')?')) return;
      loading('Menghapus…');
      try {
        await save(monthOf(r.date), function (list) { return list.filter(function (x) { return x.id !== id; }); }, 'Checklist Inspection: hapus ' + r.no + ' (' + me() + ')', { del: [id, id + ':rev'] });
        if (ctx.audit) ctx.audit('Checklist Inspection', r.no + ' · ' + r.h.unit + ' · ' + r.date, r);
        toast(r.no + ' dihapus'); renderList();
      } catch (e) { toast('Gagal menghapus: ' + e.message, true); }
      finally { loading(false); }
    }

    // ================= PDF =================
    async function imgData(path) {
      var b = await (await fetch(path)).blob();
      return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.readAsDataURL(b); });
    }
    async function buildPdf(r, sign, revSign) {
      var JsPDF = await pass().loadJsPDF(), lg = await imgData('assets/terima/logo-phe.png').catch(function () { return null; });
      await pass().load().catch(function () {});
      // pejabat yang tertempel: Owner (tanggal ganjil) / Co-Owner (tanggal genap) — data lama: penyetuju
      var signs = (pass().signs() || { users: {} }).users, ap = r.status === ST.ok ? signs[r.signerId || r.approvedById] || null : null;
      var revName = r.reviewedBy || '', revDate = r.reviewedAt ? fmtTime(r.reviewedAt) : '';
      var revFull = r.reviewedById && signs[r.reviewedById] ? (signs[r.reviewedById].full || signs[r.reviewedById].name) : revName;
      // data baru: TTD milik pembuat (Dispatcher/HSSE), pengemudi tanpa TTD; data lama: TTD pengemudi + reviewer HSSE
      var crDate0 = fmtTime(r.createdAt) || fmtTime(new Date().toISOString());
      var MK = r.maker ? { label: 'Dibuat oleh (' + r.maker.role + ')', name: r.maker.name, img: sign, date: crDate0 } : { label: 'Reviewer (HSSE)', name: revFull, img: revSign, date: revDate };
      var drvImg = r.maker ? null : sign;
      var doc = new JsPDF({ unit: 'pt', format: 'a4' });
      var W = 595.28, H = 841.89, L = 40, R = W - 40, CW = R - L, BOT = H - 38;
      var K = { y: 0, pages: [] };
      function font(sz, st) { doc.setFont('helvetica', st || 'normal'); doc.setFontSize(sz); }
      function wrap(t, w) { return doc.splitTextToSize(String(t == null ? '' : t), Math.max(6, w)); }
      var cur = null;
      function page(first) {
        if (!first) doc.addPage();
        K.pages.push({ n: doc.getNumberOfPages(), d: cur });
        font(7.5, 'italic'); doc.setTextColor(90);
        doc.text(cur.lamp + ' – ' + TKO + (cur.f ? '-' + cur.f : ''), L, 26); doc.text('Revisi Ke-0', L, 35);
        doc.setTextColor(0);
        if (lg) { try { doc.addImage(lg, 'PNG', R - 92, 14, 92, 28); } catch (e) { /* abaikan */ } }
        K.y = 56;
      }
      function startDoc(d, first) { cur = d; page(first); font(11.5, 'bold'); wrap(d.title, CW - 40).forEach(function (l) { doc.text(l, W / 2, K.y, { align: 'center' }); K.y += 14; }); if (d.sub) { font(10.5, 'bolditalic'); doc.text(d.sub, W / 2, K.y, { align: 'center' }); K.y += 14; } K.y += 6; }
      function need(h) { if (K.y + h > BOT) page(false); }
      // baris tabel: cols = [{w, t, b, al, fill, sz, it}]
      function row(cols, o) {
        o = o || {};
        var sz = o.sz || K.sz || 8.5, lh = sz * 1.18, pd = K.pd || 3.5, hgt = o.min || 0;
        var lines = cols.map(function (c) { font(c.sz || sz, c.b ? 'bold' : c.it ? 'italic' : 'normal'); return wrap(c.t, c.w - pd * 2); });
        lines.forEach(function (ls, i) { hgt = Math.max(hgt, ls.length * ((cols[i].sz || sz) * 1.18) + pd * 2); });
        need(hgt);
        var x = L + (o.x || 0);
        cols.forEach(function (c, i) {
          if (c.fill) { doc.setFillColor.apply(doc, c.fill); doc.rect(x, K.y, c.w, hgt, 'F'); }
          if (!o.noBorder) { doc.setDrawColor(120); doc.setLineWidth(0.5); doc.rect(x, K.y, c.w, hgt); }
          font(c.sz || sz, c.b ? 'bold' : c.it ? 'italic' : 'normal');
          if (c.color) doc.setTextColor.apply(doc, c.color);
          var ty = K.y + pd + (c.sz || sz) * 0.9;
          lines[i].forEach(function (ln, j) {
            var tx = c.al === 'center' ? x + c.w / 2 : c.al === 'right' ? x + c.w - pd : x + pd;
            doc.text(ln, tx, ty + j * ((c.sz || sz) * 1.18), { align: c.al || 'left' });
          });
          doc.setTextColor(0);
          x += c.w;
        });
        K.y += hgt;
        void lh;
        return hgt;
      }
      function secTitle(t) { need(22); K.y += 6; font(9.5, 'bold'); doc.text(t, L, K.y + 8); K.y += 13; }
      var GREY = [230, 233, 238], DARK = [92, 99, 110];
      var mark = function (v, want) { return v === want ? 'V' : ''; };
      var h = r.h;
      var apName = ap ? (ap.full || ap.name) : (r.signerName || ''), apJab = ap ? (ap.jab || '') : '';
      // kotak tanda tangan: cells = [{label, name, img, date}]
      function signBoxes(cells, w) {
        var cw = (w || CW) / cells.length, x0 = L + (CW - (w || CW)) / 2, hh = 15, bh = 60;
        need(hh + bh + 4);
        cells.forEach(function (c, i) { var x = x0 + i * cw; doc.setFillColor.apply(doc, GREY); doc.rect(x, K.y, cw, hh, 'FD'); font(9, 'bold'); doc.text(c.label, x + cw / 2, K.y + 11, { align: 'center' }); });
        K.y += hh;
        cells.forEach(function (c, i) {
          var x = x0 + i * cw; doc.rect(x, K.y, cw, bh);
          if (c.img) { try { pass().placeSign(doc, c.img, x + cw / 2, K.y + bh - 22, cw - 40, bh - 30); } catch (e) { /* abaikan */ } }
          font(8.5, 'normal'); doc.text('( ' + (c.name || '................................') + ' )', x + cw / 2, K.y + bh - 9, { align: 'center' });
          if (c.date) { font(7, 'italic'); doc.setTextColor(90); doc.text(c.date, x + cw / 2, K.y + bh - 1.5, { align: 'center' }); doc.setTextColor(0); }
        });
        K.y += bh + 4;
      }
      var docs = [];
      var draftMain = r.status === ST.ok || r.status === ST.done || (isUnit(r) && !r.id) ? '' : isUnit(r) && r.id === 'draft' ? 'DRAFT - BELUM SUBMIT' : 'DRAFT - ' + (r.status === ST.no ? 'DITOLAK' : r.status === ST.review || !r.status ? 'MENUNGGU REVIEW HSSE' : 'MENUNGGU APPROVAL');
      var apDate = r.approvedAt ? fmtTime(r.approvedAt) : '';
      var crDate = fmtTime(r.createdAt) || fmtTime(new Date().toISOString());

      var firstDoc = true;
      function begin(d) { docs.push(d); startDoc(d, firstDoc); firstDoc = false; }
      // ---- F004 ----
      if (hasPji(r)) {
      K.sz = 7.8; K.pd = 2.6;
      var d4 = { lamp: 'Lampiran 6', f: 'F004', title: 'DAFTAR PERIKSA PEMERIKSAAN SEBELUM PERJALANAN', sub: '(PRE-JOURNEY INSPECTION CHECKLIST)', draft: draftMain };
      begin(d4);
      var c1 = [{ w: 90, t: 'No. Kendaraan' }, { w: 150, t: [h.unit, h.nopol].filter(Boolean).join(' / ') }], c2 = [{ w: 70, t: 'Pengemudi' }, { w: 205, t: h.driver }];
      [[c1, c2], [[{ w: 90, t: 'Divisi' }, { w: 150, t: h.divisi }], [{ w: 70, t: 'Tanggal' }, { w: 205, t: dmy(r.date) }]], [[{ w: 90, t: 'Departemen' }, { w: 150, t: h.dept }], [{ w: 70, t: 'Inspektor' }, { w: 205, t: r.createdBy || me() }]]].forEach(function (p) {
        var y0 = K.y; row(p[0]); var y1 = K.y; K.y = y0; row(p[1], { x: 240 + 20 }); K.y = Math.max(y1, K.y);
      });
      K.y += 8;
      var wN = 28, wU = 222, wY = 40, wT = 40, wK = CW - wN - wU - wY - wT;
      var hdr = function () { row([{ w: wN, t: 'No.', b: 1, al: 'center', fill: GREY }, { w: wU, t: 'Uraian', b: 1, al: 'center', fill: GREY }, { w: wY, t: 'Ya', b: 1, al: 'center', fill: GREY }, { w: wT, t: 'Tidak', b: 1, al: 'center', fill: GREY }, { w: wK, t: 'Keterangan', b: 1, al: 'center', fill: GREY }]); };
      hdr();
      PJI.forEach(function (s, si) {
        row([{ w: CW, t: s.sec, b: 1 }]);
        s.groups.forEach(function (g) {
          if (!g.items.length) {
            var k = si + '.' + g.n, v = r.pji.a[k];
            row([{ w: wN, t: g.n + '.', al: 'center' }, { w: wU, t: (g.q ? g.t + '\n' + g.q : g.t), b: !!g.q }, { w: wY, t: mark(v, 'Y'), al: 'center', b: 1 }, { w: wT, t: mark(v, 'T'), al: 'center', b: 1, color: [200, 30, 30] }, { w: wK, t: (v === 'NA' ? 'N/A — ' : '') + (r.pji.k[k] || '') }]);
          } else {
            row([{ w: wN, t: g.n + '.', al: 'center' }, { w: wU, t: g.t + '\n' + g.q, b: 1 }, { w: wY, t: '' }, { w: wT, t: '' }, { w: wK, t: '' }]);
            g.items.forEach(function (it, ii) {
              var k = si + '.' + g.n + '.' + ii, v = r.pji.a[k];
              row([{ w: wN, t: '' }, { w: wU, t: '- ' + it }, { w: wY, t: mark(v, 'Y'), al: 'center', b: 1 }, { w: wT, t: mark(v, 'T'), al: 'center', b: 1, color: [200, 30, 30] }, { w: wK, t: (v === 'NA' ? 'N/A' + (r.pji.k[k] ? ' — ' : '') : '') + (r.pji.k[k] || '') }]);
            });
          }
        });
      });
      K.y += 8;
      row([{ w: CW, t: 'Catatan', b: 1, fill: GREY }]);
      row([{ w: CW, t: r.pji.cat || ' ' }], { min: 40 });
      if (isUnit(r)) {
        K.y += 8; need(70); font(9, 'normal'); doc.text('Yang Memeriksa', L, K.y + 8); K.y += 12;
        row([{ w: 70, t: 'Nama' }, { w: 160, t: h.driver || '' }, { w: 70, t: 'Tanggal' }, { w: CW - 300, t: crDate }], { min: 20 });
        row([{ w: 70, t: 'Jabatan' }, { w: 160, t: 'Operator / Pengemudi' }, { w: 70, t: 'Tanda Tangan' }, { w: CW - 300, t: '' }], { min: 44 });
        if (sign) { try { pass().placeSign(doc, sign, L + 300 + (CW - 300) / 2, K.y - 3, CW - 330, 38); } catch (e) { /* abaikan */ } }
      } else {
      K.y += 8; need(70); font(9, 'normal'); doc.text('Direview oleh (Reviewer HSSE)', L, K.y + 8); K.y += 12;
      row([{ w: 70, t: 'Nama' }, { w: 160, t: revFull }, { w: 70, t: 'Tanggal' }, { w: CW - 300, t: revDate }], { min: 18 });
      row([{ w: 70, t: 'Jabatan' }, { w: 160, t: r.reviewedBy ? 'HSSE' : '' }, { w: 70, t: 'Tanda Tangan' }, { w: CW - 300, t: '' }], { min: 40 });
      if (revSign) { try { pass().placeSign(doc, revSign, L + 300 + (CW - 300) / 2, K.y - 3, CW - 330, 34); } catch (e) { /* abaikan */ } }
      K.y += 6; need(80); font(9, 'normal'); doc.text('Yang Memeriksa', L, K.y + 8); K.y += 12;
      var yS = K.y;
      row([{ w: 70, t: 'Nama' }, { w: 160, t: apName || '' }, { w: 70, t: 'Tanggal' }, { w: CW - 300, t: apDate ? apDate : '' }], { min: 20 });
      row([{ w: 70, t: 'Jabatan' }, { w: 160, t: apJab || (r.approvedBy ? 'Mandor / Pemilik Pekerjaan' : '') }, { w: 70, t: 'Tanda Tangan' }, { w: CW - 300, t: '' }], { min: 44 });
      if (ap && ap.img) { try { pass().placeSign(doc, ap.img, L + 300 + (CW - 300) / 2, K.y - 3, CW - 330, 38); } catch (e) { /* abaikan */ } }
      }
      void yS;
      }
      if (!isUnit(r)) {
      // ---- F001 ----
      K.sz = 7.6; K.pd = 2.4;
      var d1 = { lamp: 'Lampiran 3', f: 'F001', title: 'FORMULIR PENILAIAN AWAL PERJALANAN', sub: '(PRE-JOURNEY ASSESSMENT)', draft: draftMain };
      begin(d1);
      secTitle('1. Penentuan Ruang Lingkup Perjalanan');
      var a = 130, b = CW / 2 - a, kv = function (k1, v1, k2, v2) { row([{ w: a, t: k1, fill: GREY }, { w: b, t: ': ' + (v1 || '') }, { w: a, t: k2, fill: GREY }, { w: b, t: ': ' + (v2 || '') }]); };
      kv('Tanggal Rencana', dmy(r.date), 'No. Kendaraan atau Armada', [h.unit, h.nopol].filter(Boolean).join(' / '));
      kv('Tempat asal', h.asal, 'Tujuan perjalanan', h.tujuan);
      kv('Nama pengemudi', h.driver, 'Jumlah penumpang dan/atau muatan/beban', [h.penumpang ? h.penumpang + ' penumpang' : '', h.muatan].filter(Boolean).join(' · '));
      kv('Kategori kendaraan', (h.kategori === 'Penumpang' ? '[V] Kendaraan Penumpang  [ ] Kendaraan Berat' : '[ ] Kendaraan Penumpang  [V] Kendaraan Berat'), 'Jenis / merk kendaraan', h.jenis);
      kv('Tanggal berangkat', dmy(h.tglBerangkat), 'Perkiraan tanggal tiba', dmy(h.tglTiba));
      kv('Waktu berangkat', h.jamBerangkat, 'Perkiraan waktu tiba', h.jamTiba);
      kv('Prakiraan cuaca selama perjalanan', h.cuaca, 'Jenis perjalanan', (h.jenisPerjalanan === 'Non-Rutin' ? '[ ] Rutin  [V] Non-Rutin' : '[V] Rutin  [ ] Non-Rutin') + ' · ' + (h.wilayah === 'Luar' ? 'di luar wilayah kerja' : 'di dalam wilayah kerja'));
      kv('Kelengkapan surat-surat kendaraan dan izin mengemudi', h.surat === 'Lengkap' ? '[V] Lengkap  [ ] Tidak Lengkap' : '[ ] Lengkap  [V] Tidak Lengkap', '', '');
      secTitle('2. Identifikasi Rute & Risiko Perjalanan');
      font(8.5, 'normal'); need(14); doc.text('Rute perjalanan yang akan dilalui: ' + (h.rute || '-'), L, K.y + 8); K.y += 14;
      var sw = [24, 96, 120, 96, 92, CW - 24 - 96 - 120 - 96 - 92];
      row(['No', 'Rute / Segmen Perjalanan', 'Bahaya Potensial (Rute & Perjalanan)', 'Rute Alternatif', 'Kondisi Lalu Lintas / Hambatan', 'Dokumentasi (Foto / Catatan)'].map(function (t, i) { return { w: sw[i], t: t, b: 1, al: 'center', fill: GREY, sz: 8 }; }));
      for (var si2 = 0; si2 < Math.max(3, r.pja.seg.length); si2++) {
        var sg2 = r.pja.seg[si2] || {};
        row([{ w: sw[0], t: String(si2 + 1), al: 'center' }, { w: sw[1], t: sg2.r || '' }, { w: sw[2], t: sg2.b || '' }, { w: sw[3], t: sg2.a || '' }, { w: sw[4], t: sg2.k || '' }, { w: sw[5], t: sg2.d || '' }], { min: 16 });
      }
      secTitle('3. Identifikasi Faktor Eskalasi');
      font(7.5, 'italic'); doc.text('Centang (V) jika terdapat faktor eskalasi yang berpotensi meningkatkan risiko dalam perjalanan', L, K.y + 4); K.y += 8;
      var ew = [26, CW - 26 - 60 - 60, 60, 60];
      row([{ w: ew[0], t: 'No', b: 1, al: 'center', fill: GREY }, { w: ew[1], t: 'Faktor Eskalasi', b: 1, al: 'center', fill: GREY }, { w: ew[2], t: 'Ya', b: 1, al: 'center', fill: GREY }, { w: ew[3], t: 'Tidak', b: 1, al: 'center', fill: GREY }]);
      ESC.forEach(function (t, i) {
        var v = r.pja.esc[i + 1];
        row([{ w: ew[0], t: String(i + 1), al: 'center' }, { w: ew[1], t: i === 12 ? 'Lainnya, ' + (r.pja.escLain || '..............') : t }, { w: ew[2], t: mark(v, 'Y'), al: 'center', b: 1, color: [200, 30, 30] }, { w: ew[3], t: mark(v, 'T'), al: 'center', b: 1 }]);
      });
      secTitle('4. Penentuan Kebutuhan Journey Management Plan (JMP)');
      row([{ w: CW - 120, t: 'Apakah perjalanan ini membutuhkan Journey Management Plan (JMP)*' }, { w: 60, t: (r.jmpNeed ? '[V]' : '[ ]') + ' Ya', al: 'center', b: r.jmpNeed }, { w: 60, t: (r.jmpNeed ? '[ ]' : '[V]') + ' Tidak', al: 'center', b: !r.jmpNeed }]);
      font(7.5, 'normal'); need(40);
      ['Catatan*: Perjalanan diwajibkan menggunakan Journey Management Plan (JMP):', 'a. Perjalanan rutin dengan faktor eskalasi pada tabel 3.', 'b. Perjalanan non rutin baik terjadwal dan/atau tidak terjadwal di luar wilayah kerja'].forEach(function (t) { doc.text(t, L, K.y + 9); K.y += 9.5; });
      if (r.jmpWhy && r.jmpWhy.length) { font(7.5, 'italic'); wrap('Alasan: ' + r.jmpWhy.join('; '), CW).forEach(function (t) { need(10); doc.text(t, L, K.y + 9); K.y += 9.5; }); }
      K.y += 10;
      var PJ = { label: 'Pemilik Pekerjaan', name: apName, img: ap && ap.img, date: apDate };
      if (r.maker) signBoxes([MK, PJ], 360);
      else signBoxes([{ label: 'Pengemudi', name: h.driver, img: drvImg, date: drvImg ? crDate : '' }, MK, PJ], CW);

      // ---- F002 JMP ----
      if (r.jmpNeed) {
        var draftJ = r.jmpStatus === ST.ok ? '' : draftMain || 'DRAFT - MENUNGGU APPROVAL';
        K.sz = 7.6; K.pd = 2.4;
        var d2 = { lamp: 'Lampiran 4', f: 'F002', title: 'FORMULIR EVALUASI RENCANA PENGELOLAAN PERJALANAN', sub: '(JOURNEY MANAGEMENT PLAN)', draft: draftJ };
        begin(d2);
        var jt = jmpTotal(r.jmp);
        row([{ w: CW / 5, t: 'Area', b: 1, al: 'center', fill: GREY }, { w: CW / 5, t: 'Revisi', b: 1, al: 'center', fill: GREY }, { w: CW / 5, t: 'Halaman', b: 1, al: 'center', fill: GREY }, { w: CW / 5, t: 'Tanggal Terbit', b: 1, al: 'center', fill: GREY }, { w: CW / 5, t: 'No. Dokumen', b: 1, al: 'center', fill: GREY }]);
        row([{ w: CW / 5, t: 'Field Rantau', al: 'center' }, { w: CW / 5, t: '0', al: 'center' }, { w: CW / 5, t: '1', al: 'center' }, { w: CW / 5, t: dmyS(r.date), al: 'center' }, { w: CW / 5, t: r.no, al: 'center' }]);
        secTitle('1. Informasi Umum Perjalanan');
        var iw = [62, 80, 80, 92, 60, 70, CW - 62 - 80 - 80 - 92 - 60 - 70];
        K.y -= 2;
        row(['Tanggal', 'Lokasi Keberangkatan', 'Lokasi Tujuan', 'Tanggal dan Waktu Keberangkatan', 'Perkiraan Jarak', 'Perkiraan Tanggal Tiba', 'Perkiraan Waktu Tiba'].map(function (t, i) { return { w: iw[i], t: t, b: 1, al: 'center', fill: GREY, sz: 7.5 }; }));
        row([dmyS(r.date), h.asal, h.tujuan, dmyS(h.tglBerangkat) + ' ' + (h.jamBerangkat || ''), (r.jmp.km || '') + ' KM', dmyS(h.tglTiba), h.jamTiba].map(function (t, i) { return { w: iw[i], t: t, al: 'center', sz: 8 }; }));
        secTitle('2. Informasi Kendaraan');
        var vw = [CW * 0.32, CW * 0.18, CW * 0.26, CW * 0.24];
        row([{ w: vw[0], t: 'Kategori Kendaraan', b: 1, fill: GREY }, { w: CW - vw[0], t: (h.kategori === 'Penumpang' ? '[V] Kendaraan Penumpang   [ ] Kendaraan Berat' : '[ ] Kendaraan Penumpang   [V] Kendaraan Berat') }]);
        row(['Jenis/Merk Kendaraan', 'Nomor Polisi', 'Nomor Lambung/Mobil Kendaraan', 'Jumlah Penumpang'].map(function (t, i) { return { w: vw[i], t: t, b: 1, al: 'center', fill: GREY, sz: 8 }; }));
        row([h.jenis, h.nopol, h.unit, h.penumpang].map(function (t, i) { return { w: vw[i], t: t, al: 'center' }; }));
        secTitle('3. Informasi Pengemudi');
        row([{ w: CW * 0.4, t: 'Nama Pengemudi & Nomor Kontrak Pengemudi', b: 1, fill: GREY, sz: 8 }, { w: CW * 0.3, t: 'Tgl. terakhir Defensive Driving Training', b: 1, fill: GREY, al: 'center', sz: 8 }, { w: CW * 0.3, t: 'Tgl. terakhir Evaluasi Perilaku Mengemudi', b: 1, fill: GREY, al: 'center', sz: 8 }]);
        row([{ w: CW * 0.4, t: h.driver + (h.kontrak ? ' · ' + h.kontrak : '') }, { w: CW * 0.3, t: r.jmp.ddt ? dmyS(r.jmp.ddt) : '', al: 'center' }, { w: CW * 0.3, t: r.jmp.eval ? dmyS(r.jmp.eval) : '', al: 'center' }]);
        secTitle('4. Penilaian Risiko Perjalanan');
        var rw = [CW * 0.32, CW * 0.52, CW * 0.16];
        row([{ w: rw[0], t: 'Aspek', b: 1, fill: GREY }, { w: rw[1], t: 'Penilaian', b: 1, fill: GREY }, { w: rw[2], t: 'Nilai', b: 1, al: 'center', fill: GREY }]);
        JMP.forEach(function (x) { var i = r.jmp.s[x.k], o = i != null && i !== '' ? x.o[+i] : null; row([{ w: rw[0], t: x.k + '. ' + x.t }, { w: rw[1], t: o ? o[0] : '' }, { w: rw[2], t: o ? String(o[1]) : '', al: 'center', b: 1 }]); });
        var catCol = jt.cat === 'Tinggi' ? [192, 0, 0] : jt.cat === 'Sedang' ? [255, 217, 102] : [112, 173, 71];
        row([{ w: rw[0] + rw[1], t: 'Jumlah Nilai Risiko — Kategori Evaluasi: ' + jt.cat.toUpperCase() + ' (Tinggi > 27 · Sedang 19–27 · Rendah < 19)', b: 1 }, { w: rw[2], t: String(jt.total), al: 'center', b: 1, fill: catCol, color: jt.cat === 'Tinggi' ? [255, 255, 255] : [0, 0, 0] }]);
        secTitle('Langkah Mitigasi');
        var uiR = hasPji(r) ? r : unitInsp(h.unit, r.date), ps2 = uiR ? pjiSummary(uiR.pji) : null, mw = [24, CW * 0.48, CW - 24 - CW * 0.48];
        var spd = SPEED.filter(function (sp) { return (r.jmp.mit.speed || {})[sp[0]]; }).map(function (sp) { return sp[1] + ': ' + r.jmp.mit.speed[sp[0]] + ' km/jam'; }).join('; ');
        [['1', 'Inspeksi Kondisi Kendaraan', !ps2 ? 'Belum ada Unit Inspection (F004) unit ini pada ' + dmyS(r.date) : (ps2.t ? 'Tidak Layak (' + ps2.t + ' butir F004 Tidak)' : 'Layak') + (uiR && uiR !== r ? ' — ' + uiR.no : '')], ['2', 'Pengukuran jarak aman kendaraan berdasarkan kepadatan jalan', r.jmp.mit.jarakAman || ''], ['3', 'Pengukuran kontrol batasan kecepatan sesuai estimasi kelas jalan yang akan dilewati', spd || '-'], ['4', 'Pengemudi cadangan', r.jmp.mit.cadangan || 'Tidak Perlu'], ['5', 'Langkah mitigasi lainnya (bila ada)', r.jmp.mit.lain || '-']].forEach(function (x) {
          row([{ w: mw[0], t: x[0], al: 'center' }, { w: mw[1], t: x[1] }, { w: mw[2], t: x[2] }]);
        });
        K.y += 8;
        secTitle('Otorisasi Persetujuan');
        var ow = [CW * 0.22, CW * 0.18, CW * 0.3, CW * 0.3];
        row(['Kategori Evaluasi', 'Jumlah Nilai Risiko', 'Kendaraan Penumpang', 'Kendaraan Berat'].map(function (t, i) { return { w: ow[i], t: t, b: 1, al: 'center', fill: GREY }; }));
        [['Tinggi', '> 27', 'Manager Lini Fungsi Pengguna', 'Field Manager / General Manager'], ['Sedang', '19 - 27', 'Assistant Manager / Setara', 'Field Manager / General Manager'], ['Rendah', '< 19', 'Assistant Manager / Setara', 'Site Controller (SC)']].forEach(function (x) {
          var on = x[0] === jt.cat;
          row(x.map(function (t, i) { return { w: ow[i], t: (i === 0 && on ? '> ' : '') + t, al: 'center', b: on, fill: on ? [255, 244, 214] : null }; }));
        });
        K.y += 12;
        // Fungsi Pengguna = Owner / Co-Owner yang meng-approve JMP (tanda tangan otomatis)
        var fp = r.jmpStatus === ST.ok ? signs[r.jmpSignerId || r.jmpById] || null : null;
        var FPB = { label: 'Fungsi Pengguna', name: fp ? (fp.full || fp.name) : (r.jmpStatus === ST.ok ? r.jmpBy : ''), img: fp && fp.img, date: r.jmpStatus === ST.ok ? fmtTime(r.jmpAt) : '' };
        if (r.maker) signBoxes([MK, FPB], 360);
        else signBoxes([{ label: 'Pengemudi', name: h.driver, img: drvImg, date: drvImg ? crDate : '' }, MK, FPB], CW);
      }

      // ---- F003 ----
      K.sz = 8; K.pd = 3;
      var d3 = { lamp: 'Lampiran 5', f: 'F003', title: 'DAFTAR PERIKSA PENGELOLAAN KESELAMATAN TRANSPORTASI DI DARAT', sub: '(LAND TRANSPORTATION SAFETY)', draft: draftMain };
      begin(d3);
      font(7.5, 'normal');
      wrap('Panduan: Pengemudi/Operator memastikan semua tindakan pengendalian/safeguards dilakukan/tersedia. Pemilik Pekerjaan memverifikasi kelengkapan dan efektivitas tindakan pengendalian. Pemilik Pekerjaan mencatatkan pembelajaran atau temuan untuk perbaikan jika ada. Pengemudi/Operator dan/atau Pemilik Pekerjaan menghentikan pekerjaan jika ada tindakan pengendalian yang tidak dilakukan atau perubahan yang belum dikelola. Safe-Work Check dilakukan sebelum atau ketika bekerja.', CW).forEach(function (t) { need(10); doc.text(t, L, K.y + 8); K.y += 9; });
      K.y += 6;
      var lw = [130, CW - 130 - 120, 60, 60], OR = [237, 125, 49];
      row([{ w: lw[0], t: 'Tindakan Pengendalian', b: 1, al: 'center', fill: DARK, color: [255, 255, 255] }, { w: lw[1], t: 'Panduan untuk mengkonfirmasi setiap tindakan pengendalian', b: 1, al: 'center', fill: DARK, color: [255, 255, 255] }, { w: 120, t: 'Verifikator', b: 1, al: 'center', fill: OR, color: [255, 255, 255] }]);
      row([{ w: lw[0], t: '', fill: DARK }, { w: lw[1], t: '', fill: DARK }, { w: 60, t: 'Pengemudi/ Operator', it: 1, al: 'center', fill: OR, color: [255, 255, 255], sz: 7.5 }, { w: 60, t: 'Pemilik Pekerjaan', it: 1, al: 'center', fill: OR, color: [255, 255, 255], sz: 7.5 }]);
      LTS.forEach(function (x, i) {
        row([{ w: lw[0], t: (i + 1) + '. ' + x[0], sz: 8 }, { w: lw[1], t: x[1], sz: 7.5 }, { w: 60, t: r.lts.c[i + 1] ? 'V' : '', al: 'center', b: 1 }, { w: 60, t: r.status === ST.ok ? 'V' : '', al: 'center', b: 1 }]);
      });
      K.y += 6;
      row([{ w: CW, t: 'Catatan pembelajaran atau temuan untuk perbaikan', b: 1, fill: DARK, color: [255, 255, 255] }]);
      row([{ w: CW, t: r.lts.cat || ' ' }], { min: 40 });
      var tw = [CW * 0.19, CW * 0.15, CW * 0.16, CW * 0.19, CW * 0.15, CW * 0.16];
      row([(r.maker ? 'Dibuat oleh (' + r.maker.role + ')' : 'Nama Pengemudi/ Operator'), 'Tanda tangan', 'Tanggal & waktu', 'Nama Pemilik Pekerjaan', 'Tanda tangan', 'Tanggal & waktu'].map(function (t, i) { return { w: tw[i], t: t, b: 1, al: 'center', fill: DARK, color: [255, 255, 255], sz: 7.5 }; }));
      var ySig = K.y;
      row([{ w: tw[0], t: r.maker ? MK.name : h.driver, al: 'center' }, { w: tw[1], t: '' }, { w: tw[2], t: crDate, al: 'center', sz: 7.5 }, { w: tw[3], t: apName, al: 'center' }, { w: tw[4], t: '' }, { w: tw[5], t: apDate, al: 'center', sz: 7.5 }], { min: 46 });
      var firstImg = r.maker ? MK.img : drvImg;
      if (firstImg) { try { pass().placeSign(doc, firstImg, L + tw[0] + tw[1] / 2, ySig + 42, tw[1] - 8, 38); } catch (e) { /* abaikan */ } }
      if (ap && ap.img) { try { pass().placeSign(doc, ap.img, L + tw[0] + tw[1] + tw[2] + tw[3] + tw[4] / 2, ySig + 42, tw[4] - 8, 38); } catch (e) { /* abaikan */ } }
      var rw3 = [CW * 0.34, CW * 0.33, CW * 0.33];
      if (!r.maker) {
      row([(r.maker ? 'Dibuat oleh (' + r.maker.role + ')' : 'Nama Reviewer (HSSE)'), 'Tanda tangan', 'Tanggal & waktu'].map(function (t, i) { return { w: rw3[i], t: t, b: 1, al: 'center', fill: DARK, color: [255, 255, 255], sz: 7.5 }; }));
      var yRv = K.y;
      row([{ w: rw3[0], t: MK.name, al: 'center' }, { w: rw3[1], t: '' }, { w: rw3[2], t: MK.date, al: 'center', sz: 7.5 }], { min: 40 });
      if (MK.img) { try { pass().placeSign(doc, MK.img, L + rw3[0] + rw3[1] / 2, yRv + 37, rw3[1] - 10, 33); } catch (e) { /* abaikan */ } }
      }
      row([{ w: CW * 0.34, t: 'Pekerjaan dan lokasi yang diperiksa', b: 1, fill: DARK, color: [255, 255, 255] }, { w: CW * 0.66, t: r.lts.lokasi || '' }]);
      }

      // ---- footer + DRAFT per halaman ----
      var total = doc.getNumberOfPages();
      K.pages.forEach(function (p) {
        doc.setPage(p.n);
        font(7, 'italic'); doc.setTextColor(110);
        doc.text('Halaman ' + p.n + ' dari ' + total + ' · Material Warehouse & Heavy Transport — Field Rantau', L, H - 16);
        doc.setTextColor(0);
        if (p.d.draft) { doc.setTextColor(215, 60, 60); font(p.d.draft.length > 28 ? 24 : 36, 'bold'); doc.text(p.d.draft, W / 2, H / 2, { align: 'center', angle: 30 }); doc.setTextColor(0); }
      });
      return doc;
    }
    async function downloadPdf(r) {
      loading('Membuat PDF…');
      try {
        var sign = null;
        var rev = null;
        if (r.id && r.id !== 'draft') { var mo = monthOf(r.date); sign = await loadSign(mo, r.id).catch(function () { return null; }); rev = await loadSign(mo, r.id + ':rev').catch(function () { return null; }); } else sign = r.sign || null;
        var doc = await buildPdf(r, sign, rev);
        doc.save((isUnit(r) ? 'UnitInspection_' : 'Checklist_') + String(r.no || 'DRAFT').replace(/[\/\\\s]+/g, '_') + '_' + String(r.h.unit || '').replace(/[\/\\\s]+/g, '_') + '.pdf');
      } catch (e) { console.error(e); toast('Gagal membuat PDF: ' + e.message, true); }
      finally { loading(false); }
    }
    async function excelUnits() {
      var rows = allLoaded().filter(isUnit).sort(function (a, b) { return a.date.localeCompare(b.date) || a.h.unit.localeCompare(b.h.unit); });
      if (!rows.length) { toast('Belum ada Unit Inspection pada bulan yang tampil', true); return; }
      loading('Menyiapkan Excel…');
      try {
        var ExcelJS = await ctx.loadExcelJS(), wb = new ExcelJS.Workbook(), BLUE = 'FF0A5CC2';
        var thin = { style: 'thin', color: { argb: 'FFC5D0DE' } }, border = { top: thin, left: thin, bottom: thin, right: thin };
        var ms = visibleMonths().slice().sort(), title = 'REKAP UNIT INSPECTION (F004 PRE-JOURNEY INSPECTION) — ' + ms.map(function (m) { return BULAN[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4); }).join(' & ');
        // Sheet 1: rekap per inspeksi
        var ws = wb.addWorksheet('Rekap Unit Inspection', { views: [{ state: 'frozen', ySplit: 4 }] });
        var cols = [['No', 5], ['No. Dokumen', 14], ['Tanggal', 12], ['Unit', 10], ['No. Polisi', 13], ['Jenis', 16], ['Operator / Pengemudi', 22], ['Ya', 6], ['Tidak', 7], ['N/A', 6], ['Butir Tidak & Keterangan', 60], ['Catatan', 30], ['Dibuat oleh', 16], ['Waktu Submit', 17]];
        cols.forEach(function (c, i) { ws.getColumn(i + 1).width = c[1]; });
        ws.mergeCells(1, 1, 1, cols.length); ws.getCell(1, 1).value = title; ws.getCell(1, 1).font = { bold: true, size: 13, color: { argb: BLUE } };
        ws.mergeCells(2, 1, 2, cols.length); ws.getCell(2, 1).value = 'PT Pertamina EP — Field Rantau · Angkutan Berat · ' + TKO + '-F004'; ws.getCell(2, 1).font = { size: 9, color: { argb: 'FF475569' } };
        var hr = ws.getRow(4); cols.forEach(function (c, i) { hr.getCell(i + 1).value = c[0]; });
        hr.eachCell(function (cl) { cl.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; cl.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; cl.border = border; });
        hr.height = 30;
        rows.forEach(function (r, i) {
          var ps = pjiSummary(r.pji), bad = PJI_KEYS.filter(function (k) { return r.pji.a[k[0]] === 'T'; }).map(function (k) { return k[1] + (r.pji.k[k[0]] ? ' (' + r.pji.k[k[0]] + ')' : ''); });
          var row = ws.getRow(5 + i);
          row.values = [i + 1, r.no, new Date(r.date + 'T00:00:00'), r.h.unit, r.h.nopol || '', r.h.jenis || '', r.h.driver || '', ps.y, ps.t, ps.na, bad.join('; ') || '-', r.pji.cat || '', r.createdBy || '', r.createdAt ? new Date(r.createdAt) : ''];
          row.getCell(3).numFmt = 'dd/mm/yyyy'; row.getCell(14).numFmt = 'dd/mm/yyyy hh:mm';
          row.eachCell({ includeEmpty: true }, function (cl, c) { cl.border = border; cl.alignment = { vertical: 'top', wrapText: c === 11 || c === 12 }; });
          if (ps.t) row.getCell(9).font = { bold: true, color: { argb: 'FFC81E1E' } };
        });
        ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: cols.length } };
        // Sheet 2: kepatuhan harian (unit x tanggal)
        var units = ckUnits().map(function (u) { return u.id; });
        rows.forEach(function (r) { if (units.indexOf(r.h.unit) < 0) units.push(r.h.unit); });
        var days = [];
        ms.forEach(function (m) {
          var n = new Date(+m.slice(0, 4), +m.slice(5, 7), 0).getDate(), last = m === monthOf(today()) ? +today().slice(8, 10) : n;
          for (var d = 1; d <= last; d++) days.push(m + '-' + pad(d));
        });
        var ws2 = wb.addWorksheet('Kepatuhan Harian', { views: [{ state: 'frozen', xSplit: 1, ySplit: 2 }] });
        ws2.getCell(1, 1).value = 'Kepatuhan Unit Inspection harian (V = sudah diisi)'; ws2.getCell(1, 1).font = { bold: true, color: { argb: BLUE } };
        ws2.getColumn(1).width = 12;
        var h2 = ws2.getRow(2); h2.getCell(1).value = 'Unit';
        days.forEach(function (d, i) { h2.getCell(i + 2).value = +d.slice(8, 10) + '/' + +d.slice(5, 7); ws2.getColumn(i + 2).width = 5.2; });
        h2.getCell(days.length + 2).value = 'Total'; ws2.getColumn(days.length + 2).width = 7;
        h2.eachCell(function (cl) { cl.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 }; cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; cl.alignment = { horizontal: 'center' }; cl.border = border; });
        var has = {}; rows.forEach(function (r) { has[r.h.unit + '|' + r.date] = 1; });
        units.forEach(function (u, i) {
          var row = ws2.getRow(3 + i), tot = 0;
          row.getCell(1).value = u; row.getCell(1).font = { bold: true };
          days.forEach(function (d, j) {
            var ok = has[u + '|' + d], cl = row.getCell(j + 2);
            if (ok) tot++;
            cl.value = ok ? 'V' : '';
            cl.alignment = { horizontal: 'center' }; cl.border = border;
            cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ok ? 'FFE6F6EC' : 'FFFDECEC' } };
          });
          row.getCell(days.length + 2).value = tot + '/' + days.length; row.getCell(days.length + 2).border = border;
        });
        var buf = await wb.xlsx.writeBuffer();
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = 'Rekap_Unit_Inspection_' + ms.join('_') + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
      } catch (e) { toast('Gagal membuat Excel: ' + e.message, true); }
      finally { loading(false); }
    }
    async function excelYear(y) {
      if (!y) return;
      loading('Menyiapkan Excel tahun ' + y + '…');
      try {
        var ms = []; for (var k = 1; k <= 12; k++) ms.push(y + '-' + pad(k));
        var recs = [];
        for (var i = 0; i < ms.length; i++) recs = recs.concat(await loadMonth(ms[i], true));
        if (!recs.length) { toast('Tidak ada data Checklist Inspection tahun ' + y, true); return; }
        await ctx.fleet().loadMaster().catch(function () {});
        var trips = recs.filter(function (r) { return !isUnit(r); }).sort(function (a, b) { return (a.date + a.no).localeCompare(b.date + b.no); });
        var units = recs.filter(isUnit).sort(function (a, b) { return (a.date + a.h.unit).localeCompare(b.date + b.h.unit); });
        var ExcelJS = await ctx.loadExcelJS(), wb = new ExcelJS.Workbook(), BLUE = 'FF0A5CC2';
        var thin = { style: 'thin', color: { argb: 'FFC5D0DE' } }, border = { top: thin, left: thin, bottom: thin, right: thin };
        function sheet(name, title, cols, rows, dateCols) {
          var ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 4 }] });
          cols.forEach(function (c, i) { ws.getColumn(i + 1).width = c[1]; });
          ws.mergeCells(1, 1, 1, cols.length); ws.getCell(1, 1).value = title; ws.getCell(1, 1).font = { bold: true, size: 13, color: { argb: BLUE } };
          ws.mergeCells(2, 1, 2, cols.length); ws.getCell(2, 1).value = 'PT Pertamina EP — Field Rantau · Angkutan Berat · ' + TKO + ' · ' + rows.length + ' data · diunduh ' + new Date().toLocaleString('id-ID') + ' oleh ' + me();
          ws.getCell(2, 1).font = { size: 9, color: { argb: 'FF475569' } };
          var hr = ws.getRow(4); cols.forEach(function (c, i) { hr.getCell(i + 1).value = c[0]; });
          hr.eachCell(function (cl) { cl.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; cl.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; cl.border = border; });
          hr.height = 30;
          rows.forEach(function (vals, i) {
            var row = ws.getRow(5 + i); row.values = vals;
            row.eachCell({ includeEmpty: true }, function (cl) { cl.border = border; cl.alignment = { vertical: 'top', wrapText: true }; });
            (dateCols || []).forEach(function (c) { row.getCell(c[0]).numFmt = c[1]; });
          });
          ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: cols.length } };
        }
        var dt = function (iso) { return iso ? new Date(iso) : ''; }, dd = function (d) { return d ? new Date(d + 'T00:00:00') : ''; };
        sheet('Checklist Perjalanan ' + y, 'ARSIP CHECKLIST PERJALANAN (F001 · F002 JMP · F003) TAHUN ' + y,
          [['No', 5], ['No. Dokumen', 14], ['Tanggal', 12], ['Unit', 10], ['No. Polisi', 13], ['Jenis', 15], ['Pengemudi', 20], ['Asal', 20], ['Tujuan', 22], ['Jenis Perjalanan', 12], ['Wilayah', 10], ['Faktor Eskalasi (Ya)', 34], ['JMP', 9], ['Nilai Risiko', 9], ['Kategori', 10], ['F003', 7], ['Status', 18], ['Dibuat oleh', 15], ['Waktu dibuat', 16], ['Review HSSE', 15], ['Waktu review', 16], ['Approve oleh', 15], ['Waktu approve', 16], ['TTD Pejabat', 20]],
          trips.map(function (r, i) {
            var escYa = ESC.map(function (t, j) { return (r.pja && r.pja.esc[j + 1] === 'Y') ? (j === 12 ? 'Lainnya: ' + (r.pja.escLain || '-') : t) : null; }).filter(Boolean);
            var jt = r.jmpNeed ? jmpTotal(r.jmp) : null;
            return [i + 1, r.no, dd(r.date), r.h.unit, r.h.nopol || '', r.h.jenis || '', r.h.driver || '', r.h.asal || '', r.h.tujuan || '', r.h.jenisPerjalanan || '', r.h.wilayah === 'Luar' ? 'Luar' : 'Dalam', escYa.join('; ') || '-',
              r.jmpNeed ? 'Wajib' : 'Tidak', jt ? jt.total : '', jt ? jt.cat : '', Object.keys((r.lts || {}).c || {}).filter(function (k) { return r.lts.c[k]; }).length + '/8', r.status,
              r.createdBy || '', dt(r.createdAt), r.reviewedBy || '', dt(r.reviewedAt), r.approvedBy || '', dt(r.approvedAt), r.signerName || ''];
          }), [[3, 'dd/mm/yyyy'], [19, 'dd/mm/yyyy hh:mm'], [21, 'dd/mm/yyyy hh:mm'], [23, 'dd/mm/yyyy hh:mm']]);
        sheet('Unit Inspection ' + y, 'ARSIP UNIT INSPECTION (F004 PRE-JOURNEY INSPECTION) TAHUN ' + y,
          [['No', 5], ['No. Dokumen', 14], ['Tanggal', 12], ['Unit', 10], ['No. Polisi', 13], ['Jenis', 16], ['Operator / Pengemudi', 22], ['Ya', 6], ['Tidak', 7], ['N/A', 6], ['Butir Tidak & Keterangan', 60], ['Catatan', 30], ['Dibuat oleh', 16], ['Waktu Submit', 17]],
          units.map(function (r, i) {
            var ps = pjiSummary(r.pji), bad = PJI_KEYS.filter(function (k) { return r.pji.a[k[0]] === 'T'; }).map(function (k) { return k[1] + (r.pji.k[k[0]] ? ' (' + r.pji.k[k[0]] + ')' : ''); });
            return [i + 1, r.no, dd(r.date), r.h.unit, r.h.nopol || '', r.h.jenis || '', r.h.driver || '', ps.y, ps.t, ps.na, bad.join('; ') || '-', r.pji.cat || '', r.createdBy || '', dt(r.createdAt)];
          }), [[3, 'dd/mm/yyyy'], [14, 'dd/mm/yyyy hh:mm']]);
        // Kepatuhan Unit Inspection per bulan (jumlah hari diinspeksi per unit)
        var uids = ckUnits().map(function (u) { return u.id; });
        units.forEach(function (r) { if (uids.indexOf(r.h.unit) < 0) uids.push(r.h.unit); });
        var has = {}; units.forEach(function (r) { has[r.h.unit + '|' + r.date] = 1; });
        var wk = wb.addWorksheet('Kepatuhan ' + y);
        wk.getCell(1, 1).value = 'Kepatuhan Unit Inspection ' + y + ' — jumlah hari diinspeksi / jumlah hari dalam bulan'; wk.getCell(1, 1).font = { bold: true, color: { argb: BLUE } };
        wk.getColumn(1).width = 12;
        var h3 = wk.getRow(3); h3.getCell(1).value = 'Unit';
        ms.forEach(function (m, j) { h3.getCell(j + 2).value = BULAN[j].slice(0, 3); wk.getColumn(j + 2).width = 9; });
        h3.getCell(14).value = 'Total'; wk.getColumn(14).width = 10;
        h3.eachCell(function (cl) { cl.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; cl.alignment = { horizontal: 'center' }; cl.border = border; });
        uids.forEach(function (u, i) {
          var row = wk.getRow(4 + i), tot = 0; row.getCell(1).value = u; row.getCell(1).font = { bold: true };
          ms.forEach(function (m, j) {
            var nd = new Date(+y, j + 1, 0).getDate(), n = 0;
            for (var d = 1; d <= nd; d++) if (has[u + '|' + m + '-' + pad(d)]) n++;
            tot += n;
            var cl = row.getCell(j + 2); cl.value = n + '/' + nd; cl.alignment = { horizontal: 'center' }; cl.border = border;
          });
          row.getCell(14).value = tot; row.getCell(14).border = border; row.getCell(1).border = border;
        });
        var buf = await wb.xlsx.writeBuffer();
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = 'Arsip_Checklist_Inspection_' + y + '.xlsx'; document.body.appendChild(a); a.click(); a.remove();
        // tandai arsip tahun ini sudah di-download (untuk pengingat mulai 2028)
        if (y < today().slice(0, 4) && ctx.ghToken && ctx.ghToken() && !((C.idx || {}).exportedYears || {})[y]) {
          try {
            await pass().atomicMulti([{ path: IDXP, varName: 'MW_FCEKI', note: 'Daftar bulan Checklist Inspection (maks. ' + KEEP_MONTHS + ' bulan)', mutate: function (cur) {
              cur = cur || { months: [], exportedYears: {} }; cur.exportedYears = cur.exportedYears || {};
              cur.exportedYears[y] = { at: new Date().toISOString(), by: me() }; C.idx = cur; return cur;
            } }], 'Checklist Inspection: arsip tahun ' + y + ' di-download (' + me() + ')');
          } catch (e) { /* tidak penting */ }
        }
        toast('Excel tahun ' + y + ' di-download (' + trips.length + ' checklist, ' + units.length + ' unit inspection)');
      } catch (e) { toast('Gagal membuat Excel: ' + e.message, true); }
      finally { loading(false); if (ctx.route() === 'angber-cek' && !ctx.routeArg()) renderList(); }
    }
    function previewForm() {
      var f = clone(C.form), need = isUnit(f) ? [] : jmpNeed(f);
      var r = Object.assign(f, { id: 'draft', no: f.no || 'DRAFT', status: '', jmpNeed: need.length > 0, jmpWhy: need, jmpStatus: need.length ? ST.pending : null, createdBy: f.createdBy || me(), createdAt: f.createdAt || new Date().toISOString() });
      downloadPdf(r);
    }

    // ---------- event ----------
    document.addEventListener('click', function (e) {
      if (ctx.route() !== 'angber-cek') return;
      var b = e.target.closest('[data-ckv]');
      if (b && C.form) {
        var name = b.getAttribute('data-ckv'), v = b.getAttribute('data-v');
        if (name.indexOf('pji.') === 0) C.form.pji.a[name.slice(4)] = v;
        else if (name.indexOf('esc.') === 0) C.form.pja.esc[name.slice(4)] = v;
        var redrawNeeded = name.indexOf('esc.') === 0;
        if (redrawNeeded) { redraw(); return; }
        var box = b.parentNode; box.querySelectorAll('.cek-b').forEach(function (x) { x.className = 'cek-b'; }); b.className = 'cek-b on v-' + v;
        var rowEl = b.closest('.cek-pji-row'); if (rowEl) { rowEl.classList.toggle('bad', v === 'T'); rowEl.classList.remove('blank'); var ki = rowEl.querySelector('.cek-ket'); if (ki) ki.placeholder = 'Keterangan' + (v === 'T' ? ' (wajib)' : ''); }
        saveDraft(); return;
      }
      var a = e.target.closest('[data-ck]');
      if (!a) return;
      var act = a.getAttribute('data-ck'), id = a.getAttribute('data-id');
      if (a.tagName !== 'A') e.preventDefault();
      if (act === 'tab') { C.filt = a.getAttribute('data-v'); renderList(); }
      else if (act === 'excel-unit') excelUnits();
      else if (act === 'excel-year') excelYear(a.getAttribute('data-y'));
      else if (act === 'drv-list') { C.form.h.driverManual = false; C.form.h.driver = ''; redraw(); }
      else if (act === 'review') review(id);
      else if (act === 'pick-unit') {
        var un = (C.units || []).filter(function (x) { return x.id === id; })[0]; if (!un) return;
        if (a.getAttribute('data-done') && !confirm('Unit ini sudah punya Unit Inspection pada tanggal ini. Buat lagi (mis. setelah ganti shift)?')) return;
        C.form = blankUnit(un, C.unitDate); drawForm(); window.scrollTo(0, 0);
      }
      else if (act === 'refresh') { C.months = {}; renderList(true); }
      else if (act === 'approve-grp') approveGroup(id);
      else if (act === 'pick-group') {
        var g = (C.groups || {})[id]; if (!g) return;
        var mon = C.months[monthOf(C.tripDate)] || [], has = {};
        mon.forEach(function (r) { if (r.tripId && !isUnit(r)) has[r.tripId] = 1; });
        var todo = g.trips.filter(function (t) { return !has[t.id]; });
        if (!todo.length) { if (!confirm('Semua armada ' + g.program + ' sudah punya checklist. Buat lagi untuk semua (mis. shift berikutnya)?')) return; todo = g.trips; }
        else if (todo.length < g.trips.length && !confirm(g.program + ': ' + (g.trips.length - todo.length) + ' armada sudah punya checklist. Buat untuk ' + todo.length + ' armada sisanya?')) return;
        C.form = blankForm(todo[0]);
        C.form.group = { program: g.program, trips: todo.map(function (t) { return { id: t.id, no: t.no, program: t.program, unit: t.unit, nopol: t.nopol, jenis: t.jenis, driver: t.driver, helper: t.helper, fungsi: t.fungsi, user: t.user, barang: t.barang, tonase: t.tonase }; }) };
        C.form.h.unit = g.program; C.form.h.nopol = ''; C.form.h.jenis = todo.length + ' armada'; C.form.h.driver = '';
        C.form.h.penumpang = String(todo.filter(function (t) { return t.helper; }).length ? 1 : 0);
        drawForm(); window.scrollTo(0, 0);
      }
      else if (act === 'pick') {
        var t = (C.trips || []).filter(function (x) { return x.id === id; })[0]; if (!t) return;
        if (a.getAttribute('data-done') && !confirm('Armada ini sudah punya checklist. Buat checklist lagi (mis. shift berikutnya)?')) return;
        C.form = blankForm(t); drawForm(); window.scrollTo(0, 0);
      }
      else if (act === 'discard') { var kd = C.form && isUnit(C.form) ? 'unit' : 'trip'; if (confirm('Batalkan isian ini & pilih ' + (kd === 'unit' ? 'unit' : 'armada') + ' lain?')) { C.form = null; clearDraft(kd); if (kd === 'unit') renderUnitNew(); else renderNew(); } }
      else if (act === 'back') {
        e.preventDefault();
        if (C.form && C.form.id) C.form = null;
        if (location.hash === '#/angber-cek') renderList(); else location.hash = '#/angber-cek';
      }
      else if (act === 'pji-all') { PJI_KEYS.forEach(function (k) { if (!C.form.pji.a[k[0]]) C.form.pji.a[k[0]] = 'Y'; }); redraw(); }
      else if (act === 'esc-none') { ESC.forEach(function (t, i) { if (!C.form.pja.esc[i + 1]) C.form.pja.esc[i + 1] = 'T'; }); redraw(); }
      else if (act === 'lts-all') { for (var i = 1; i <= 8; i++) C.form.lts.c[i] = true; redraw(); }
      else if (act === 'seg-add') { C.form.pja.seg.push({ r: '', b: '', a: '', k: '', d: '' }); redraw(); }
      else if (act === 'seg-del') { C.form.pja.seg.splice(+a.getAttribute('data-i'), 1); redraw(); }
      else if (act === 'sign-clear') { C.form.sign = null; saveDraft(); redraw(); }
      else if (act === 'submit') submit();
      else if (act === 'preview') previewForm();
      else if (act === 'pdf') { var r = find(id); if (r) downloadPdf(r); }
      else if (act === 'approve') approve(id);
      else if (act === 'approve-jmp') approveJmp(id);
      else if (act === 'reject') reject(id);
      else if (act === 'delete') remove(id);
    });
    document.addEventListener('input', function (e) {
      if (ctx.route() !== 'angber-cek' || !C.form) return;
      var t = e.target;
      if (t.hasAttribute && t.hasAttribute('data-ckf')) { onField(t.getAttribute('data-ckf'), t.value); saveDraft(); }
    });
    document.addEventListener('change', function (e) {
      if (ctx.route() !== 'angber-cek') return;
      var t = e.target;
      if (t.id === 'ckMonth') { C.month = t.value || null; renderList(); return; }
      if (t.id === 'ckTripDate') { C.tripDate = t.value || today(); renderNew(); return; }
      if (t.id === 'ckUnitDate') { C.unitDate = t.value || today(); renderUnitNew(); return; }
      if (!C.form) return;
      if (t.hasAttribute('data-ckc')) { C.form.lts.c[t.getAttribute('data-ckc')] = t.checked; t.closest('.cek-lts').classList.toggle('on', t.checked); saveDraft(); return; }
      if (t.hasAttribute('data-ckf')) {
        var n = t.getAttribute('data-ckf');
        if (n === 'h.driver' && t.value === '__other') { C.form.h.driverManual = true; C.form.h.driver = ''; redraw(); var di = document.querySelector('[data-ckf="h.driver"]'); if (di) di.focus(); return; }
        onField(n, t.value); saveDraft();
        if (REDRAW[n] || n.indexOf('jmps.') === 0) redraw();
      }
    });

    // Status untuk teks Copy di Reservasi & Riwayat Armada. t = reservasi. null = forklift (tidak ikut Checklist Inspection).
    // JMP disetujui bersama checklist perjalanannya; Unit Inspection tidak punya tahap approval, jadi hanya sudah / belum diisi.
    // rutin = program rutin: tidak perlu JMP, jadi jmp null selama tidak ada checklist perjalanannya.
    function tripStatus(t, rutin) {
      if (isFork(t.unit, t.jenis)) return null;
      var c = null;
      (C.months[monthOf(t.date)] || []).forEach(function (r) {
        if (isUnit(r) || !r.tripId || r.tripId !== t.id) return;
        var a = r.status !== ST.no, b = c && c.status !== ST.no; // yang ditolak hanya dipakai bila tidak ada yang lain
        if (!c || (a && !b) || (a === !!b && (r.createdAt || '') > (c.createdAt || ''))) c = r;
      });
      var j, ok = c && c.status === ST.ok;
      if (!c) j = rutin ? null : ['Belum dibuat', 'warn'];
      else if (c.h.unit !== t.unit || c.date !== t.date) j = ['Perlu dicek, ' + c.no + ' dibuat untuk ' + c.h.unit + ' tanggal ' + dmyS(c.date), 'bad']; // reservasi diubah setelah checklist dibuat
      else if (c.status === ST.no) j = ['Ditolak', 'bad'];
      else if (c.jmpNeed) j = ok && c.jmpStatus === ST.ok ? ['Sudah Approve', 'ok'] : ['Belum Approve', 'warn'];
      else j = ['Tidak wajib, checklist ' + (ok ? 'Sudah' : 'Belum') + ' Approve', ok ? 'ok' : 'warn'];
      var u = unitInsp(t.unit, t.date) || (c && c.pji && c.h.unit === t.unit && c.date === t.date && c.status !== ST.no);
      return { jmp: j && { t: j[0], cls: j[1] }, unit: u ? { t: 'Sudah diisi', cls: 'ok' } : { t: 'Belum diisi', cls: 'warn' } };
    }

    function pendingCount() {
      var n = 0;
      Object.keys(C.months).forEach(function (m) { (C.months[m] || []).forEach(function (r) { if ((r.status === ST.review && canReview()) || (r.status === ST.pending && canApprove()) || (r.jmpNeed && r.jmpStatus === ST.pending && r.status === ST.ok && canJmp())) n++; }); });
      return n;
    }
    return { render: render, pendingCount: pendingCount, loadMonth: loadMonth, tripStatus: tripStatus, reset: function () { C.months = {}; C.ttd = {}; C.sg = {}; C.idx = null; C.form = null; C.filt = null; C.kind = ''; C.month = null; } };
  };
})(typeof window !== 'undefined' ? window : this);
