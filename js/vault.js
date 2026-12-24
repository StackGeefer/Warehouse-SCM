/*
 * Vault: login, enkripsi data SAP, dan versi data.
 *
 * - Data SAP dienkripsi AES-256-GCM dengan satu "kunci data" acak.
 * - Kunci data itu disimpan terbungkus (wrapped) untuk tiap pengguna memakai
 *   password-nya (PBKDF2-SHA256). Login berhasil = kunci data terbuka.
 * - File di repo (data/*.js) aman walau repo publik: tanpa login yang benar
 *   isinya tidak bisa dibaca.
 * - Setiap jenis data (stok, kontrak, pemakaian) disimpan maksimal 3 versi.
 * - Riwayat order & dokumen TKO (PDF) juga disimpan terenkripsi.
 * - Peran: owner (Owner Utama), coowner (Co-Owner), viewer.
 *   Token GitHub milik Owner Utama disimpan terenkripsi dengan "kunci admin" yang
 *   terbungkus untuk semua peran yang bisa menyimpan data (lihat hasAdminKey).
 *   PERHATIAN: token itu punya akses tulis ke seluruh repo; pembatasan per peran
 *   hanya ada di tampilan website, bukan di GitHub.
 *
 * Dipakai di browser dan Node (tools/init-data.js).
 */
(function (root) {
  'use strict';
  var ITER = 250000;
  var KEEP_VERSIONS = 3;
  var PW_MIN = 10; // panjang minimal password baru (password lama tetap bisa dipakai login)
  var C = root.crypto || globalThis.crypto;
  var TYPES = ['stock', 'oa', 'mb51'];

  function toB64(u8) {
    var s = '', CH = 0x8000;
    for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return btoa(s);
  }
  function fromB64(b64) {
    var s = atob(b64), u8 = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
    return u8;
  }
  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function streamBytes(u8, stream) {
    return new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  // ---------- Pengguna ----------
  function normUser(u) { return String(u || '').trim().toLowerCase(); }
  function hashUser(u) {
    return C.subtle.digest('SHA-256', new TextEncoder().encode('mw:' + normUser(u))).then(hex);
  }
  function kek(password, salt) {
    return C.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return C.subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: ITER, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function newDataKey() { return C.getRandomValues(new Uint8Array(32)); }

  function isEditor(role) { return role === 'owner' || role === 'coowner'; }
  // Peran yang bisa menyimpan data (memegang kunci admin): semua kecuali User_Rantau (lihat) & SCM Zona (zona)
  function hasAdminKey(role) { return isEditor(role) || role === 'viewer' || role === 'receiving' || role === 'angkutan' || role === 'admin_angkutan' || role === 'operator' || role === 'hsse' || role === 'dispatcher'; }

  // Bungkus kunci data (dan kunci admin untuk Owner/Co-Owner) dengan password pengguna -> entri users
  function makeUser(username, password, role, dataKey, displayName, adminKey) {
    var salt = C.getRandomValues(new Uint8Array(16)), iv = C.getRandomValues(new Uint8Array(12)), aiv = C.getRandomValues(new Uint8Array(12));
    role = role || 'viewer';
    return Promise.all([hashUser(username), kek(password, salt)]).then(function (r) {
      return Promise.all([
        C.subtle.encrypt({ name: 'AES-GCM', iv: iv }, r[1], dataKey),
        adminKey && hasAdminKey(role) ? C.subtle.encrypt({ name: 'AES-GCM', iv: aiv }, r[1], adminKey) : null
      ]).then(function (w) {
        var u = { id: r[0], name: displayName || username.trim(), role: role, salt: toB64(salt), iv: toB64(iv), wk: toB64(new Uint8Array(w[0])) };
        if (w[1]) { u.aiv = toB64(aiv); u.ak = toB64(new Uint8Array(w[1])); }
        return u;
      });
    });
  }

  // Buka kunci admin milik akun yang sudah login (tanpa perlu username). Gagal => Error
  function unlockAdmin(u, password) {
    if (!u || !u.ak || !hasAdminKey(u.role)) return Promise.reject(new Error('Akses belum diatur'));
    return kek(password, fromB64(u.salt)).then(function (k) {
      return C.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(u.aiv) }, k, fromB64(u.ak)).then(function (ak) { return new Uint8Array(ak); });
    }).catch(function () { throw new Error('Password salah'); });
  }

  // Login: cari pengguna & buka kunci data. Gagal => Error
  function login(users, username, password) {
    return hashUser(username).then(function (h) {
      // lid = username login setelah diganti (id tetap, agar riwayat & tanda tangan tetap tersambung)
      var u = (users || []).filter(function (x) { return (x.lid || x.id) === h; })[0];
      if (!u) throw new Error('Username atau password salah');
      return kek(password, fromB64(u.salt)).then(function (k) {
        return C.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(u.iv) }, k, fromB64(u.wk)).then(function (raw) {
          if (!u.ak || !hasAdminKey(u.role)) return [raw, null];
          return C.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(u.aiv) }, k, fromB64(u.ak)).then(function (ak) { return [raw, ak]; }, function () { return [raw, null]; });
        });
      }).then(function (r) {
        return { user: { id: u.id, name: u.name, role: u.role }, key: new Uint8Array(r[0]), adminKey: r[1] ? new Uint8Array(r[1]) : null };
      }, function () { throw new Error('Username atau password salah'); });
    });
  }

  // Cek apakah password benar untuk akun ini (tanpa menyimpan / menampilkan password)
  function checkPassword(u, password) {
    if (!u || !password) return Promise.resolve(false);
    return kek(password, fromB64(u.salt)).then(function (k) {
      return C.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(u.iv) }, k, fromB64(u.wk));
    }).then(function () { return true; }, function () { return false; });
  }

  // ---------- Enkripsi data ----------
  function aesKey(raw) { return C.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  function encrypt(raw, obj) {
    var iv = C.getRandomValues(new Uint8Array(12));
    return streamBytes(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('gzip')).then(function (gz) {
      return aesKey(raw).then(function (k) { return C.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, gz); });
    }).then(function (ct) {
      var c = new Uint8Array(ct), out = new Uint8Array(12 + c.length);
      out.set(iv, 0); out.set(c, 12);
      return 'MWK1.' + toB64(out);
    });
  }
  function decrypt(raw, str) {
    if (String(str).slice(0, 5) !== 'MWK1.') return Promise.reject(new Error('Format data tidak dikenal'));
    var u8 = fromB64(str.slice(5));
    return aesKey(raw).then(function (k) {
      return C.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, k, u8.subarray(12));
    }).then(function (gz) {
      return streamBytes(new Uint8Array(gz), new DecompressionStream('gzip'));
    }).then(function (json) { return JSON.parse(new TextDecoder().decode(json)); });
  }

  // File biner (PDF) — tanpa gzip karena PDF sudah terkompres
  function encryptBytes(raw, u8) {
    var iv = C.getRandomValues(new Uint8Array(12));
    return aesKey(raw).then(function (k) { return C.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, u8); }).then(function (ct) {
      var c = new Uint8Array(ct), out = new Uint8Array(12 + c.length);
      out.set(iv, 0); out.set(c, 12);
      return 'MWB1.' + toB64(out);
    });
  }
  function decryptBytes(raw, str) {
    if (String(str).slice(0, 5) !== 'MWB1.') return Promise.reject(new Error('Format file tidak dikenal'));
    var u8 = fromB64(str.slice(5));
    return aesKey(raw).then(function (k) {
      return C.subtle.decrypt({ name: 'AES-GCM', iv: u8.subarray(0, 12) }, k, u8.subarray(12));
    }).then(function (b) { return new Uint8Array(b); });
  }

  // ---------- Isi file data/*.js ----------
  function usersFile(users) {
    return '/* Pengguna Material Warehouse. Hanya hash username & kunci terenkripsi — tidak ada password. */\n' +
      'window.MW_USERS = ' + JSON.stringify(users, null, 1) + ';\n';
  }
  function manifestFile(man) {
    return '/* Daftar versi data SAP (maks. ' + KEEP_VERSIONS + ' versi per jenis). Diperbarui ' + man.updatedAt + ' */\n' +
      'window.MW_MANIFEST = ' + JSON.stringify(man, null, 1) + ';\n';
  }
  function snapFile(id, payload) {
    return '/* Data SAP terenkripsi — ' + id + ' */\nwindow.MW_SNAP = window.MW_SNAP || {};\nwindow.MW_SNAP[' + JSON.stringify(id) + '] = ' + JSON.stringify(payload) + ';\n';
  }
  function snapPath(id) { return 'data/' + id + '.js'; }
  // Riwayat order & daftar dokumen: satu file terenkripsi masing-masing
  function listFile(varName, payload, note) {
    return '/* ' + note + ' — TERENKRIPSI */\nwindow.' + varName + ' = ' + JSON.stringify(payload) + ';\n';
  }
  function docPath(id) { return 'data/docs/' + id + '.js'; }
  function docFile(id, payload) {
    return '/* Dokumen terenkripsi — ' + id + ' */\nwindow.MW_FILE = window.MW_FILE || {};\nwindow.MW_FILE[' + JSON.stringify(id) + '] = ' + JSON.stringify(payload) + ';\n';
  }

  // Ringkasan (tidak rahasia) untuk daftar versi
  function summary(type, d) {
    if (type === 'stock') {
      var plants = Object.keys(d.plants);
      return { plants: plants.length, rows: plants.reduce(function (a, p) { return a + d.plants[p].rows.length; }, 0) };
    }
    if (type === 'oa') return { rows: d.rows.length };
    return { materials: Object.keys(d.agg).length, min: d.min, max: d.max };
  }

  /*
   * Tambah versi baru ke manifest.
   * - Tanggal sama dengan versi yang ada => versi itu diganti (bukan versi baru)
   * - Urut berdasarkan tanggal data, terbaru di atas
   * - Lebih dari KEEP_VERSIONS => versi paling lama dihapus
   * Hasil: { manifest, removed: [id] }
   */
  function addVersion(man, type, entry) {
    var list = (man.versions[type] || []).filter(function (v) { return v.date !== entry.date; });
    var removed = (man.versions[type] || []).filter(function (v) { return v.date === entry.date; }).map(function (v) { return v.id; });
    // urut tanggal data terbaru di atas (file bertanggal lama tidak menggeser versi terbaru)
    list.push(entry);
    list.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    while (list.length > KEEP_VERSIONS) removed.push(list.pop().id);
    man.versions[type] = list;
    // upload baru otomatis menjadi versi yang dipakai
    if (man.active) delete man.active[type];
    return removed;
  }
  // Versi yang dipakai website: pilihan Owner (man.active) atau versi terbaru
  function activeVersion(man, type) {
    var list = (man && man.versions[type]) || [], id = man && man.active && man.active[type];
    for (var i = 0; id && i < list.length; i++) if (list[i].id === id) return list[i];
    return list[0] || null;
  }

  /*
   * Pesan commit untuk repo publik: hanya modul + jenis tindakan.
   * Nama orang, vendor, tujuan, No. PO / RO / SA / dokumen TIDAK ikut (rinciannya ada di data terenkripsi).
   * Semua kata di hasil berasal dari daftar di bawah, bukan dari isian pengguna.
   */
  var MSG_LABEL = ['Angkutan berat', 'Checklist Gudang', 'Checklist Inspection', 'History hapus', 'Monitoring RK', 'Pass keluar', 'Penerimaan barang', 'Pengembalian material',
    'Pengembalian/Penitipan', 'Penitipan material', 'Physical Check', 'Register receiving', 'Update data'];
  var MSG_ACT = ['ajukan revisi', 'ajukan', 'pengajuan', 'approve', 'ubah', 'edit', 'hapus', 'tanda tangan', 'review', 'reservasi', 'foto', 'lampiran', 'arsip', 'export', 'stok', 'kontrak', 'pemakaian', 'riwayat order'];
  function publicMsg(message) {
    var m = String(message || ''), low = m.toLowerCase();
    var lb = MSG_LABEL.filter(function (x) { return low.indexOf(x.toLowerCase() + ':') === 0; })[0];
    if (!lb) return 'Update data';
    var rest = low.slice(lb.length + 1).trim();
    var act = MSG_ACT.filter(function (x) { return rest === x || rest.indexOf(x + ' ') === 0; })[0];
    // penanda ini dibaca .github/scripts/notify-wa.js
    return lb + (act ? ': ' + act : '') + (lb === 'Penerimaan barang' && act === 'approve' && /\[BASTB menunggu\]/.test(m) ? ' [BASTB menunggu]' : '');
  }

  function emptyManifest() { return { v: 2, updatedAt: new Date().toISOString(), versions: { stock: [], oa: [], mb51: [] } }; }

  root.Vault = {
    TYPES: TYPES, KEEP_VERSIONS: KEEP_VERSIONS, PW_MIN: PW_MIN, publicMsg: publicMsg,
    newDataKey: newDataKey, makeUser: makeUser, unlockAdmin: unlockAdmin, isEditor: isEditor, hasAdminKey: hasAdminKey, login: login, hashUser: hashUser, checkPassword: checkPassword,
    encrypt: encrypt, decrypt: decrypt, encryptBytes: encryptBytes, decryptBytes: decryptBytes, toB64: toB64, fromB64: fromB64,
    usersFile: usersFile, manifestFile: manifestFile, snapFile: snapFile, snapPath: snapPath,
    listFile: listFile, docPath: docPath, docFile: docFile,
    summary: summary, addVersion: addVersion, activeVersion: activeVersion, emptyManifest: emptyManifest
  };
})(typeof self !== 'undefined' ? self : (typeof window !== 'undefined' ? window : globalThis));
