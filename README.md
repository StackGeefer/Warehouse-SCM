# Material Warehouse & Heavy Transport

**Call Order Field Rantau → MIM** · Warehouse & Distribution Zona 1

Website untuk mencari material, mengecek stok SAP Zona 1 & field lain, melihat harga & kontrak (OA/RO), memilih **RO** atau **BAU**, export **Call Order** sesuai template MIM, menyimpan **Riwayat Order**, dan membuka **TKO & Referensi Warehouse** (PDF).

🌐 Website: **https://stackgeefer.github.io/Warehouse-SCM/**

---

## Login

Website dibuka lewat halaman **Login** (username + password).

| Peran | Bisa apa |
|---|---|
| **Owner Utama** | Semua fitur + kelola pengguna, koneksi GitHub (satu-satunya yang mengisi token) |
| **Co-Owner** | Upload/update data SAP, pilih versi data, kelola order/dokumen/foto/sinonim — publikasi memakai token Owner Utama yang tersimpan terenkripsi |
| **Warehouse** | Cari material, Call Order, ajukan Pass Keluar, Penerimaan & Pengembalian Material, Reservasi Armada |
| **Receiving** | Seperti Warehouse + edit & hapus Register / Penerimaan / Pengembalian |
| **Angkutan** | Reservasi & Riwayat Armada, master armada |
| **Viewer** | **Hanya melihat** menu & riwayat (Cari Material tanpa pilihan RO/BAU/OUT, tanpa menu Call Order; Pass Keluar, Penerimaan, Pengembalian, Armada, Order, TKO, Data SAP). Tidak bisa membuat Pass Keluar / Penerimaan / Pengembalian / Reservasi Armada, tidak bisa upload SAP, dan tidak bisa membuka Pengaturan. Akun ini tidak memegang kunci simpan, jadi memang tidak bisa mengubah data apa pun. |

Owner menambah/menghapus pengguna dan mengganti password di menu **Pengaturan**.

> 🔒 Data SAP di repo ini **terenkripsi (AES-256)** dan kuncinya hanya terbuka setelah login yang benar. Repo boleh publik — tanpa login, file di folder `data/` tidak bisa dibaca. File Excel mentah tidak pernah di-commit (`.gitignore`). Gunakan password yang kuat.

## Update data SAP (Owner)

1. Login sebagai Owner → menu **Data SAP**.
2. Tarik file Excel SAP ke kotak upload (boleh sekaligus). Tanggal dibaca dari nama file, contoh `10.15_ZMB52.xlsx` = 15 Oktober.
   - **ZMB52 All Field** → stok semua plant langsung diganti yang terbaru.
   - **ME3N** → daftar kontrak diganti yang terbaru.
   - **MB51** → cukup tarik **periode terbaru** (mis. 01.09 – 15.10). Data dalam periode itu diganti, data sebelumnya (2017 dst.) tetap, jadi riwayat pemakaian tersambung otomatis.
3. Data langsung dipublikasikan ke website (perlu koneksi GitHub sekali saja, lihat di bawah). Pengguna lain melihat data baru ±1–2 menit kemudian.

**Aturan versi** — tiap jenis data (stok, kontrak, pemakaian) disimpan **maksimal 3 versi**:

```
upload 15.10  →  [15.10]
upload 16.10  →  [16.10 aktif, 15.10]
upload 17.10  →  [17.10 aktif, 16.10, 15.10]
upload 18.10  →  [18.10 aktif, 17.10, 16.10]   ← 15.10 dihapus otomatis
```

Upload ulang dengan tanggal yang sama menggantikan versi tanggal itu.

## Koneksi GitHub (sekali saja, oleh Owner)

Agar upload di website langsung tersimpan untuk semua pengguna, website perlu token GitHub:

1. Buka https://github.com/settings/personal-access-tokens/new
2. **Repository access** → *Only select repositories* → `Warehouse-SCM`
3. **Permissions → Contents** → *Read and write* → **Generate token**
4. Di website: **Pengaturan → Koneksi GitHub** → tempel token → **Simpan & Tes**

Token hanya tersimpan di browser Owner dan hanya punya akses ke repo ini.

> ⚠️ **Siapa yang memegang akses simpan:** semua akun yang bisa menyimpan data (Owner, Co-Owner, Warehouse, Receiving, Mandor, Operator, Dispatcher, HSSE) membawa kunci pembuka token ini di browsernya. Token punya akses tulis ke seluruh repo; batasan per peran hanya ada di tampilan website. Hanya **User_Rantau** dan **SCM Zona** yang tidak memegangnya.
>
> Pesan commit hanya berisi modul & jenis tindakan (tanpa nama, vendor, No. PO). Password baru minimal 10 karakter.

**Akses Co-Owner:** setelah token tersimpan, Owner Utama isi password sendiri sekali di kartu *Akses Co-Owner* → **Bagikan ke Co-Owner**. Token dikunci dengan kunci admin (`data/admin.js`). Untuk menjadikan seseorang Co-Owner: **Pengaturan → Pengguna** → pilih *Co-Owner* + isi password orang itu → **Simpan**, lalu dia login ulang.

**Pilih versi data:** di **Data SAP**, tiap versi (maks. 3) punya tombol **Gunakan versi ini**. Dipakai bila file terbaru ternyata salah; berlaku untuk semua pengguna. Upload berikutnya otomatis menjadi versi yang dipakai.

**Stok 0:** baris ZMB52 dengan stok 0 di plant selain Rantau (W101) diabaikan agar daftar material tidak membengkak bila export SAP tidak memakai "No zero stock lines".

## Fitur

- **Cari Material** — KIMAP atau deskripsi; `flange 3" 150` = `FLG 3IN 150LB` = `CL.150 3 IN`. Kolom utama: Rantau (W101), Lirik (W803), Jambi (W802), Pangkalan Susu (W102). Field lain (Zona 4, 7, 9, 10, 11, 13, 14) dicek lewat tombol **Cek field lain** — tombol berwarna oranye bila stok Zona 1 kosong.
- **Sinonim pencarian** — mencari `KCL` juga menemukan *POTASSIUM CHLORIDE*, `majun` juga *COTTON WASTE / WIPING RAG / RAG*, `soda api` → *CAUSTIC SODA*, `baut` → *BOLT*, dst. Sumbernya: ±100 kelompok bawaan (Indonesia ↔ Inggris ↔ rumus kimia), sinonim yang dipelajari otomatis dari deskripsi SAP (mis. "POTASSIUM CHLORIDE,KCL"), dan sinonim tambahan yang diisi Owner di **Pengaturan → Sinonim pencarian**. Ejaan huruf ganda disamakan (POTASIUM = POTASSIUM).
- **Singkatan SAP & salah ketik** — `packer` juga menemukan *PCKR*, `tubing` ↔ *TBG*, `bearing` ↔ *BRG*, `assy` ↔ *ASSEMBLY/ASM*, `hanger` ↔ *HGR*, `x-over` ↔ *CROSS OVER*, dll. (±150 singkatan, disusun dari pola singkatan di ±17 ribu deskripsi SAP). Kata yang tidak ada di data ditebak sebagai singkatan (`pkr` → PACKER) atau salah ketik (`pakcer` → PACKER) dan ditampilkan di "Dibaca sebagai". Bisa 2 padanan sekaligus: `majun putih` → *COTTON WASTE, WHITE*.
- **Peringkat hasil** — material yang nama barangnya (kata sebelum koma pertama, gaya SAP "VALVE,BALL") sesuai kata kunci tampil paling atas; baru kemudian yang hanya menyebut kata itu di keterangan (mis. REDRESS KIT untuk packer).
- **Label aging** (Pedoman Pengelolaan Logistik SHU A7-009/PHE52000/2023-S9, dari riwayat MB51 Rantau): **Fast Moving** (dipakai ≥1 kali dalam 1 tahun), **Moderate Moving** (maks. 1 kali dalam 2 tahun), **Slow Moving** (maks. 1 kali dalam 5 tahun), **Dead Stock** (>5 tahun tanpa pemakaian). Bisa difilter di Cari Material.
- **Kontrak (OA/RO)** — klik nomor OA → semua material di kontrak itu, centang banyak item sekaligus.
- **Call Order** — centang RO/BAU per material, saran qty (rata-rata pemakaian × 3 bulan − stok), export Excel: sheet `Call <Bulan>` (format template MIM) + sheet `BAU <Bulan>`.
- **Riwayat Order** — setiap export otomatis tercatat (nomor order, tanggal, pembuat, item RO/BAU, nilai). Status: Dikirim ke MIM → Diproses MIM → Selesai / Dibatalkan. Bisa download Excel lagi atau salin kembali ke Call Order. Riwayat juga tampil di detail tiap material.
- **TKO & Referensi** — Owner upload PDF (TKO, TKI, TKPA, Pedoman, SOP, Form); semua pengguna bisa preview langsung (juga di HP) atau download. PDF disimpan terenkripsi.

### Daftar Field & Plant (default, bisa diubah di Pengaturan)

| Zona | Field (Plant) |
|---|---|
| Zona 1 | **Rantau (W101, home)**, **Lirik (W803)**, **Jambi (W802)**, **Pangkalan Susu (W102)** |
| Zona 4 | Ramba (W811), Prabumulih (W105), Pendopo (W106), Limau (W801), Adera (W809) |
| Zona 7 | Tambun (W204), Subang (W201), Jatibarang (W202) |
| Zona 9 | Sanggata (W302), Tanjung (W804), Sanga-sanga (W807), Tarakan Maratua (W808) |
| Zona 10 | Bunyu (W301) |
| Zona 11 | Cepu (W203), Sukowati (W402), Poleng (W812) |
| Zona 13 | Donggi Matindok (W401) |
| Zona 14 | Papua (W303) |

## Tampilan (Dark Mode)

Pengaturan → **Tampilan (Dark Mode)**: pilih *Terang*, *Gelap*, atau *Ikuti sistem HP/Laptop*. Pilihan disimpan di browser/perangkat masing-masing (tidak memengaruhi pengguna lain) dan juga berlaku di halaman login. Dokumen PDF tetap putih.

## Aktifkan / preview website

- **Online (GitHub Pages)**: repo → **Settings → Pages** → *Deploy from a branch* → `main` / `(root)` → Save.
- **Preview lokal**: **Code → Download ZIP** → ekstrak → klik dua kali `index.html` → login.
- **Hosting sendiri nanti**: upload seluruh isi folder ke `public_html` (tanpa PHP/database). Upload data dari website tetap tersimpan ke repo GitHub ini.

## Struktur folder

```
index.html            Halaman utama
css/style.css         Tampilan
js/app.js             Halaman, login, upload & publikasi
js/vault.js           Enkripsi, pengguna, aturan versi
js/parser.js          Membaca Excel SAP (deteksi otomatis MB52/ME3N/MB51)
js/search.js          Logika pencarian + sinonim
js/synonyms.js        Kamus sinonim bawaan
js/model.js           Menggabungkan stok + kontrak + pemakaian
js/export.js          Export Excel template MIM
data/users.js         Daftar pengguna (hash + kunci terenkripsi, tanpa password)
data/manifest.js      Daftar versi data
data/<jenis>-<tgl>-*.js  Data SAP terenkripsi (maks. 3 versi per jenis)
data/orders.js        Riwayat order (terenkripsi)
data/docs.js          Daftar dokumen TKO (terenkripsi)
data/docs/*.js        File PDF (terenkripsi)
data/synonyms.js      Sinonim tambahan dari Owner
tools/init-data.js    (opsional) membuat ulang data awal via Node
vendor/               SheetJS, ExcelJS, PDF.js
```


## Pass Keluar Barang (material keluar)

1. **Cari Material** → centang **OUT** (di bawah RO & BAU).
2. **Call Order** → bagian **Material Keluar**: isi Dari, Dikirim ke, Referensi, Tanggal, Kendaraan (No. Polisi), Driver, Pemohon, Penerima + **Jumlah** tiap material → **Ajukan Pass Keluar (Approval)**. Tombol *Preview PDF* untuk cek sebelum diajukan.
3. Menu **Pass Keluar** → Owner / Co-Owner klik **Approve**: nomor pass otomatis (`RTU-<urut>/EP0651/WH/<tahun>`, bisa diubah), **nama & tanda tangan penyetuju otomatis menjadi Pengirim**, PDF langsung ter-download. Bisa juga **Tolak** atau **Batalkan**.
4. PDF: A5 landscape, format sama dengan Pass Keluar Barang sistem (11 baris per halaman, lebih dari itu otomatis halaman berikutnya).

- **Cari pass**: kotak pencarian di atas daftar — bebas cari material (deskripsi / KIMAP / keterangan), user (pemohon, penerima, pengaju, penyetuju), tujuan, no. pass, kendaraan, driver, tanggal. Beberapa kata = semua harus cocok. Jumlah di tiap tab ikut hasil pencarian; material yang cocok ditampilkan di kolom Material.

- **Material Non Stock** (tidak ada di data SAP): di halaman **Pass Keluar → Tambah material manual**, ketik KIMAP (opsional), deskripsi, UOM (& jumlah) → masuk ke Call Order bagian Material Keluar, lalu alur & PDF sama.
- Nama & tanda tangan diatur sendiri oleh tiap Owner / Co-Owner di **Pengaturan → Tanda tangan Pass Keluar** (latar polos otomatis dibuat transparan). Disimpan terenkripsi di `data/signs.js`.
- Data pass: `data/pass.js` (terenkripsi). Akun **Warehouse** perlu diatur password-nya oleh Owner Utama (Pengaturan → Pengguna) agar bisa mengajukan.

## Analisa Material (MB51)

- Di **Cari Material** → klik material → tombol **Analisa Material (MB51)**: tabel semua transaksi MB51 material itu (semua movement type) dengan filter **movement type**, arah (masuk/keluar/GI), plant, SLoc, periode & cari (dokumen, reservasi, header text, user, PO); ringkasan masuk/keluar/pemakaian, grafik GI 24 bulan, rekap per tahun, export Excel.
- **Stok per tanggal** (sementara dinonaktifkan — `STOCK_BY_DATE` di js/analisa.js — sampai movement type MB51 lengkap): stok dihitung mundur dari stok ZMB52 terbaru dengan transaksi MB51 plant/SLoc yang sama → stok awal, masuk, keluar, stok akhir untuk periode Dari–s/d, tabel stok harian, dan kolom "Stok setelah" per transaksi (MvT 103/104/107/108/124 = GR ke blocked stock tidak dihitung).
- Detail disimpan terpisah per versi MB51 (`data/<versi>-det.js`, terenkripsi, dimuat saat dibutuhkan). Upload ZMB51 (Detail list) berikutnya otomatis menggabungkan detail per periode & plant.

## Peran SCM Zona

Akun **SCM Zona** (peran `zona`): melihat semua menu seperti Owner kecuali **Pengaturan** (termasuk Angkutan Berat, Monitoring RK & BBM), bisa membuka & mencoba mengisi form seperti Warehouse, tapi setiap submit / simpan ditolak dengan pesan **Not Authorized** (akun ini tidak memegang kunci akses simpan).

## Peran Receiving & History hapus

- **Receiving**: seperti Warehouse + **edit & hapus** Register dan Penerimaan Barang. **Warehouse** hanya membuat register & mengajukan (tanpa edit/hapus). Owner/Co-Owner tetap bisa semua.
- Setiap data yang **dihapus** (Register, Penerimaan Barang, Pass Keluar, Reservasi Armada, Riwayat Order, Dokumen TKO, Foto login, Pengguna) dicatat di `data/audit.js` (terenkripsi): siapa, kapan, data apa. Lihat di **Pengaturan → History hapus data**. Data yang diedit ditandai "Last edit: nama · waktu" di tabelnya.
- Pengaturan dibuat ringkas: setiap bagian bisa dibuka-tutup (status diingat di browser).

## Register Receiving (sebelum BASTB & LHPB)

- **Penerimaan Barang** dimulai dengan **memilih Register Receiving** (atau membuat register baru). Setelah dipilih, form BASTB/LHPB terbuka dan PO, delivery date, tanggal tiba, GR, vendor, deskripsi & tipe (STOCK = Persediaan, DIRECT CHARGE = Non Persediaan) terisi otomatis.
- Format kolom mengikuti Excel REGISTER_RECEIVING (Detail-2026, kolom A–Y). Nomor register: No. urut per tahun + Register `26 R`. Lead Time GR (103→105) & Keterlambatan dihitung otomatis.
- **Riwayat Penerimaan**: atas = tabel Register (tahun 2009–sekarang, filter bulan, cari), bawah = BASTB & LHPB.
- Download Excel Register **per bulan / per tahun / seluruh tahun** dengan format asli (`assets/terima/register-template.xlsx`); Rekap BASTB & LHPB juga per bulan / tahun / seluruh tahun.
- Data: `data/register/<tahun>.js` + `data/register/index.js` (terenkripsi). Data lama diimpor dari REGISTER_RECEIVING.xls (file Excel mentah tidak disimpan di repo).

## Penerimaan Material (barang masuk — TKO B7-084 Lampiran 3–7)

- **Tanggal Jatuh Tempo & Penerimaan** (Bagian C): pilihan *Sama untuk semua item* (default — semua baris memakai Delivery Date & Tanggal Penerimaan di atas, kolom tanggal per baris disembunyikan) atau *Berbeda per item* (kolom per baris muncul, tombol **isi semua** menyalin tanggal ke semua baris).
- **Mata Uang Harga**: IDR / USD (seperti pilihan Tipe Material). USD → harga, total & denda tetap dalam **USD** (2 desimal) di form, daftar Riwayat, BASTB, LHPB, Form Denda (PDF & Excel). **Kurs (Rp per 1 USD)** wajib diisi, hanya untuk cek batas Rp 1 M (penandatangan) & kolom rupiah di Rekap Excel (Rekap juga mencantumkan mata uang, nilai asli & kurs). Kontrak OA ber-currency USD otomatis memilih USD.

- **Penerimaan Barang** (Section 1): satu form — default **BASTB + LHPB**; **SPB** otomatis bila ada item *Ditolak*; **Form Denda + Stamp** hanya bila bagian F **"Material terlambat"** dicentang (jumlah hari otomatis dari tanggal, bisa diisi manual).
  Nomor BASTB/LHPB (`0043/BASTB/10/2026`) terisi otomatis saat mengisi form & bisa diedit; nomor yang dihapus tidak dipakai ulang, nomor manual (mis. 0001) melanjutkan urutan berikutnya (0002). Akun Warehouse bisa mengisi, mengajukan, mengedit pengajuan, preview & download.
  Isi Nomor Kontrak/OA → vendor, ID vendor & harga terisi dari data ME3N; isi KIMAP → deskripsi & satuan dari data stok. Kontak vendor (NPWP, email, telp) diingat untuk pengisian berikutnya.
  Hari terlambat = Tgl Penerimaan − Tgl Jatuh Tempo (default Delivery Date); denda = Jumlah Harga PO/RO × min(hari × tarif, maksimum).
- Baris material **tanpa batas** (bisa tempel banyak baris dari Excel); export Excel menambah baris template otomatis, PDF berlanjut ke halaman berikutnya dengan kepala tabel diulang. Isian form & draft register **tersimpan otomatis per akun** di browser (aman bila refresh / mati lampu).
- Penandatangan otomatis: **Persediaan** BASTB Seto + Vendor, LHPB Gerald + Seto (> Rp 1 M: BASTB Devy, LHPB Gerald + Devy). **Non Persediaan (Direct Charge)**: BASTB Seto + Vendor, LHPB User (ketik manual) + Seto — **approval hanya oleh Seto Agustian**.
- **Edit di Riwayat** (Owner, Co-Owner, Receiving) untuk semua status. Edit oleh **Receiving** pada dokumen yang sudah disetujui → kembali **Menunggu Approval** (tanda tangan dilepas, perlu approve ulang); edit oleh Owner/Co-Owner tidak mengubah status.
- **Riwayat Penerimaan** (Section 2): filter bulan/status/terlambat, Approve/Tolak (Owner & Co-Owner), Edit/Batalkan selama menunggu approval, Hapus (khusus Owner Utama).
- Saat approve (Owner Utama atau Co-Owner, siapa pun duluan): tanda tangan penyetuju tertempel di slot miliknya. Penandatangan lain yang tercantum bisa **Tanda tangani** setelahnya.
- Export: pilih dokumen → **PDF** (A4, format Lampiran) atau **Excel** (template BASTB/LHPB/Denda + sheet SPB & Stamp).
- Profil penandatangan (nama lengkap, No. ID, jabatan, fungsi, tanda tangan): **Pengaturan → Tanda tangan & profil penyetuju**.
- Data: `data/terima.js` (terenkripsi). Aset: `assets/terima/` (logo PHE, stamp Lampiran 7, template Excel kosong).

## Pengembalian Material & Penitipan Material DC

Menu **Pengembalian & Penitipan Material** (form; BA Penitipan Material: pilih Material Direct Charge / Material Stock) dan **Riwayat Pengembalian & Penitipan Material**. Data: `data/kembali.js` (terenkripsi), lampiran memo User: `data/kembali/<id>-memo.js`.

- **BA Pengembalian Material** — TKO B7-044/PHE52000/2022-S9 Rev.1 Lampiran 4 (Ex Operation / Ex Project / Ex Drilling): Berita Acara Serah Terima & Point of Agreement + Daftar Material (landscape). Nomor `BA-0001/KBO/2026-W101` (urut otomatis, bisa diedit). Diisi Warehouse/Receiving/Owner → approval **Gerald atau Seto** → tanda tangan yang approve tertempel otomatis di "Tim Warehouse Operation & Material Management". Foto material maks. 1 per baris KIMAP (dikompres di browser, `data/kembali/<id>-foto.js` terenkripsi) → kolom GAMBAR + halaman Foto Material di PDF. GR Slip tidak dibuat (dari SAP). Export PDF + Daftar Material (Excel).
- **BA Penitipan Material Direct Charge** — Memo VP SCM No. 2230/PHR17000/2025-S9: Pihak Pertama = User (ketik manual), Pihak Kedua = SCM Receiving (Seto Agustian). Approval Seto (Owner Gerald juga bisa) — tanda tangan yang tertempel selalu Seto. PDF otomatis melampirkan Memo 2230 (Lampiran 1, diambil dari TKO & Referensi) dan memo permohonan User bila di-upload (Lampiran 2 — No. & tanggal memo wajib diisi bila memo di-upload). Masa titip 3 bulan (jatuh tempo otomatis), perpanjangan 1 bulan, status Titip aktif / Segera jatuh tempo / Lewat jatuh tempo / Selesai diambil.
- Edit/Hapus/Ajukan Revisi: Owner, Co-Owner & Receiving (edit oleh Receiving → approve ulang). Rekap Excel semua BA.

## Physical Check (cek fisik stok)

- **Create (Owner / Co-Owner)**: menu **Physical Check → + Create Physical Check** → judul & tanggal, **File Base opsional** (MP-01 / database stok .xlsx: Qty, Harga Satuan, Aging, Valuation Type, Kondisi A–E, Bin — kolom dikenali otomatis), lalu **paste banyak KIMAP sekaligus** (dari kolom Excel). Paste dikosongkan = semua KIMAP di File Base. Tanpa File Base, info diambil dari data SAP website.
- **Isi (Owner, Co-Owner, Warehouse, Receiving)** — 4 kolom: **Qty Aktual**, **Kondisi** (A Baru & baik · B Baru, diperbaiki · C Rusak, diperbaiki · D Salvaged · E Rencana FUPP — tombol sekali tekan, terisi dari File Base), **Storage Bin update** (opsional), **Keterangan**. Terlihat juga UoM, Harga Satuan, Aging, Valuation Type, Bin & terakhir keluar (MB51).
- **Tersimpan otomatis & LIVE**: semua perangkat (walau akun yang sama di 10 HP) melihat isian rekan dalam ±5 detik tanpa refresh. Isian beberapa orang sekaligus tidak saling menimpa. Cek perubahan memakai permintaan bersyarat (ETag) — jawaban "tidak berubah" tidak memakai kuota GitHub API.
- **Versi lengkap untuk semua**: Qty SAP / Qty Doc, Selisih, filter Selisih & Download Excel terlihat juga oleh penghitung (Warehouse, Receiving) — tidak lagi blind count. **Viewer** hanya melihat. **Hapus** & Tandai Selesai: Owner / Co-Owner.
- **Download Excel** (Owner, Co-Owner, Warehouse, Receiving, Viewer): sheet *Hasil Physical Check* (Qty SAP, Qty Aktual, Selisih, Selisih Kurang/Lebih, nilai IDR, Kondisi, Status Match/Selisih, Keterangan, Bin update, pengisi) + sheet *Ringkasan* (per status & per kondisi).
- **Scan QR**: tombol **Scan QR** di sebelah kotak cari → kamera HP membaca QR label KIMAP (KIMAP lama/baru dikenali; bisa juga **Foto QR** atau ketik KIMAP). Muncul form cepat: **Qty Aktual + Kondisi** (+ keterangan). **Qty 0 = Hilang** (keterangan otomatis "Hilang", kondisi tidak perlu diisi). *Simpan & Scan berikutnya* langsung membuka kamera lagi. KIMAP yang belum ada di daftar bisa ditambahkan langsung oleh Owner / Co-Owner. Scanner model keyboard (ketik + Enter di kotak cari) juga didukung. Filter Semua / Belum dihitung / Sudah dihitung / Selisih sekarang berupa dropdown. Pembaca QR: `vendor/jsQR.js` (Apache-2.0) bila browser tidak punya BarcodeDetector.
- **Sumber data** saat Create: **Sesuai data website (SAP)** atau **Ada data lain (upload Excel)**. Excel (mis. *Database Material Persediaan*): sheet & kolom dikenali otomatis, **Lokasi** default Field home (mis. Field Rantau), material **qty 0** tidak ikut kecuali dicentang, harga US$ dikenali (tampil & Excel dalam USD). Qty di Excel = **Qty Doc** (pembanding); selisih dihitung dari **Qty SAP** website (MB52); isian = **Qty PC**. Kolom Kondisi yang isinya nomor urut diabaikan.
- **Satu item per KIMAP**: check dari Excel dibuat per KIMAP (Field Rantau qty > 0 = 990 KIMAP dari 1.020 baris Doc). KIMAP yang punya beberapa baris (mis. MRO & Project) digabung: **Qty Doc = jumlah semua baris** (mis. 5 + 3 = 8), harga = rata-rata tertimbang, rinciannya tampil di form isian & Excel (*Doc: MRO 5 + Project 3*). Yang digabung hanya baris dengan KIMAP lengkap yang sama persis.
- **KIMAP selalu utuh**: KIMAP lama (huruf + 9 angka) dan New KIMAP 12 karakter (12 angka, atau huruf + 11 angka) disimpan sebagai teks apa adanya, begitu juga deskripsinya. Qty SAP website dicocokkan dengan KIMAP lengkap, lalu KIMAP lama (kolom *KIMAP Lama* di File Base ikut dibaca).
- **KIMAP terpotong**: kode 10 karakter yang di data SAP ternyata awalan dari KIMAP 12 karakter tidak diterima di File Base, tempelan, maupun *+ Tambah KIMAP*, karena material yang berbeda bisa tergabung. Baris File Base yang deskripsinya sama persis dengan SAP bisa dilengkapi dengan satu klik, scan menawarkan pilihan KIMAP lengkapnya, dan upload ZMB52 memberi peringatan.
- **Perbaiki dari Excel** (Owner / Co-Owner): muncul di check berbasis Excel selama masih ada KIMAP terpotong. Tabel dikenali dari judul kolomnya, nama sheet bebas: *KIMAP Website* + *KIMAP Benar* = koreksi, hasil hitung tetap; *Baris Website Lama* + *KIMAP Benar* = baris gabungan diganti satu baris per KIMAP; *KIMAP* + *Qty Doc* = material baru; *KIMAP di baris Tambahan* + *KIMAP Benar* = hasil hitung dari baris Tambahan pindah ke KIMAP yang benar. Ada pratinjau sebelum–sesudah dan daftar perubahan; baris yang diganti tercatat di *History hapus data*.
- **Tambah KIMAP** juga bisa oleh penghitung (Warehouse, Receiving) — tombol *+ Tambah KIMAP* atau *+ Tambahkan & isi* saat hasil scan belum ada di daftar. Pada check berbasis Excel, KIMAP tambahan ditandai *Tambahan · tidak ada di Doc*: Qty Doc = 0, Qty SAP dari data website, harga SAP (Rp) ditampilkan terpisah. Material yang sudah ada di daftar dengan KIMAP lama / barunya tidak ditambahkan dua kali.
- **Qty SAP ikut data terbaru**: selama *Berjalan*, Qty SAP selalu dari ZMB52 terakhir yang di-upload, juga di halaman yang sedang terbuka (dicek tiap ±1 menit). **Tandai Selesai** mengunci Qty SAP di data terakhir. **Buka lagi** menanyakan: *Sesuaikan SAP Baru* (ikut data terbaru sampai Selesai lagi) atau *Tetap SAP Lama* (qty yang terkunci); selama terbuka pilihannya masih bisa diganti. Qty Doc tidak pernah berubah.
- **Acuan selisih = Qty SAP (MB52)**: selisih = Qty PC − Qty SAP, juga pada check berbasis Excel. Qty Doc tetap tampil di sebelah Qty SAP sebagai pembanding: bila Qty PC sama dengan Qty SAP tetapi beda dengan Qty Doc, baris ditandai biru *Sama SAP* dan **tidak dihitung selisih**. Pilihan tampilan: Semua / Belum dihitung / Sudah dihitung / **Total Selisih** / **Selisih Kurang** / **Selisih Lebih** (dengan jumlah baris, dan nilainya tampil di atas tabel) / **Sama SAP, beda Doc**. Excel memakai acuan yang sama; Qty Doc ada di kolom terakhir.
- **Deskripsi lama / baru**: dipilih saat Create (bisa diganti per orang di halaman check: *Desc lama / Desc baru*). **KIMAP lama & New KIMAP** selalu tampil dua-duanya di daftar, form isian & hasil scan; cari bisa pakai keduanya. Excel: kolom tambahan KIMAP Lama, New KIMAP, deskripsi satunya, Qty SAP website.
- **BA Kehilangan** (Owner, Co-Owner; check dari File Base): tempel 2 kolom dari Excel (KIMAP, qty hilang) + nomor BA. Qty-nya tampil di kolom **Hilang (BA)** di kanan Qty SAP; Qty SAP, Qty Doc, dan Qty PC tidak berubah. Material yang kurangnya tertutup qty hilang berstatus **Sesuai BA** (bukan selisih), sisanya dihitung setelah BA. Bila di BA hilang tetapi Qty PC = Qty SAP tampil **Cek: fisik ada**. Tersedia sebagai pilihan tampilan dan ikut di Excel.
- **Riwayat**: isian (Qty PC, Kondisi, Storage Bin, Keterangan) yang diubah setelah pertama kali dihitung dicatat di barisnya (`lg`): waktu, akun, isi lama, isi baru. Koreksi oleh akun yang sama dalam 2 menit dihitung satu pengisian. Tombol **Riwayat** menampilkan semua perubahan, tombol **Diubah Nx** di kolom Diisi menampilkan satu material, dan Excel mendapat sheet Riwayat Perubahan. Perubahan sebelum versi 20261231a tidak tercatat.
- **Cari Material**: badge **PC dd/mm/yy** dan kartu **Physical Check terakhir** (qty & kondisi) di detail material.
- Data terenkripsi: `data/pc.js` (daftar + terakhir dicek per material) dan `data/pc/<id>.js` (isi check).

## Monitoring RK Warehouse & Monitoring BBM

Menu **Monitoring RK & Kontrak** (di bawah Physical Check & Checklist Inspection) — Monitoring BBM ada sebagai tab di dalamnya. Hanya **Owner, Co-Owner, Warehouse & Receiving** yang bisa melihat & update; Viewer, Mandor, Operator, HSSE & Dispatcher tidak melihat menu ini. Data di `data/rk.js` (terenkripsi).

- **Ringkasan**: anggaran per GL (Available SAP USD − kebutuhan *Belum PR* = Sisa / (Kurang), plus PR/RO lama yang bisa dilepas), peta status per bulan (warna: Belum PR, Sudah PR, Sudah RO, Sudah SA, Tidak ada), daftar tindak lanjut otomatis (buat PR, buat RO dari PR, menunggu SA), riwayat perubahan.
- **Kontrak Sewa**: HTE (Picker Trailer & Low Bed, OA 4650017188), Vacuum Truck (OA 4650017173), Crane 55 T & Truck Tronton (OA 4710001646) — GL 6001010150 Heavy Equipment Rental, CC BS114110. Per bulan: Status, No. PR / RO / SA / Invoice + nilainya, keterangan. Status otomatis mengikuti nomor yang diisi (tetap bisa dipilih manual). Kontrak **Jasa Support Issuing, Receiving & Pengoperasian Angkutan** (PO 3900545469, PT Cahaya Rantau Perkasa) — GL 6001022100 Labor & Supervision – Outside Expense, CC BS114110; kartu GL-nya di sebelah kanan GL HTE. PO item 4 memakai account assignment U (*PO tanpa commitment*), jadi termin yang belum SA ikut dihitung sebagai kebutuhan anggaran.
- **Monitoring BBM**: BBM, Handling Fee & Pelumas (SCM, HSSE, RAM, WS) per GL 6000001152 / 6001016110 / 6001011230, tabel rekap & forecast Jan–Des 2026 seperti Excel *Forecast Anggaran BBM Jan–Des* (Jan–Agu realisasi SAP, Sep–Nov monitoring, Des forecast), asumsi forecast, grafik liter BBM 2026.
- **RK & Biaya Lain**: tabel RK 2026 (WP&B, RKAP, realisasi per bulan USD, % serapan, GL & CC) + item Material Used for Warehouse, Biaya Handak, Biaya Physical Check, Preservasi Material, Maintenance Armada Milik, Pembelian Material Ban & Spare Part (GL/CC & PR/RO/SA diisi nanti).
- **Trace SAP**: tabel *Laporan bulanan vs ditemukan di SAP* (BS114110) di tab RK & Biaya Lain; dokumen SP3 / PO / reservasi GI masuk ke item masing-masing. Satu bulan boleh berisi beberapa dokumen (peta status menampilkan *n dokumen* dengan nilai dijumlah). Tiap dokumen bisa punya Uraian & GL sendiri.
- **Download Excel**: sheet Anggaran GL, Monitoring PR-RO-SA, Peta Status, RK 2026.
- Data: 12.10 Monitoring Anggaran GL 6001010150 Jan–Des 2026 (SAP 09–10.12.2026), 12.10 Forecast Anggaran BBM Jan–Des 2026 (SAP 10.12.2026), Laporan bulanan RK 2026, 12.11 Monitoring Anggaran Kontrak Issuing Receiving (SAP 11.12.2026).

### Pergantian tahun (mulai 2027)
- Tombol **Tahun** di Monitoring RK & BBM: anggaran GL, RK, liter, asumsi & data bulanan tampil per tahun. Angka 2026 tidak tertimpa. Tahun depan bisa disiapkan mulai November; daftar item & GL disalin dari tahun sebelumnya dengan angka kosong.
- Tindak lanjut tahun sebelumnya yang masih terbuka diingatkan di Ringkasan.
- Nomor **BASTB / LHPB / SPB / Denda** (menurut Tanggal BAST) dan **BA Pengembalian / Penitipan** (menurut Tanggal BA) mulai lagi dari **0001** setiap tahun. Nomor Pass Keluar (`RTU-…`) tetap berlanjut.

## Angkutan Berat (Heavy Transport)

Menu **Reservasi Armada** dan **Riwayat Armada** — khusus angkutan berat (Crane, Picker/TMC, Tronton, Trailer, Vacuum Truck), di luar KRP. Tanpa approval: reservasi langsung berstatus **Terjadwal**.

- **Reservasi Armada**: tanggal pemakaian, jenis & unit armada, driver, helper (keduanya ada pilihan **Other — ketik sendiri**), fungsi (WO, WS, PE, RAM, HSSE, SCM, Finance, LR), nama user, estimasi tonase, **radius angkut / boom (m)**, barang, lokasi muat, tujuan → **Simpan Reservasi**. Unit yang sudah dipakai di tanggal yang sama ditandai.
- **Riwayat Armada**: filter per bulan/armada/status (Terjadwal, Selesai, Dibatalkan), tandai Selesai, edit, utilisasi per unit, dan **Export Excel** per bulan (sheet Reservasi + Utilisasi).
- **Copy**: per reservasi, **Copy Hari Ini**, dan **Copy Besok** di kedua menu, dengan format yang sama seperti Kendaraan KRP di web General Service. Di Riwayat Armada tombolnya mengikuti filter, dan **Copy Terpilih** menyalin hanya baris yang dicentang. Teksnya memuat status **JMP** (Sudah / Belum Approve, Ditolak, Tidak wajib, Belum dibuat) dan **Unit Inspection** (Sudah / Belum diisi, karena tidak punya tahap approval). Status dibaca ulang saat tombol ditekan. Program rutin (mis. VT Rutin) tidak perlu JMP, jadi baris JMP-nya tidak ditulis kecuali checklist perjalanannya dibuat. Forklift tidak ikut Checklist Inspection, jadi tanpa status.
- Data disimpan terenkripsi per bulan (`data/fleet/YYYY-MM.js`), **maks. 24 bulan (2 tahun)**: data bulan ke-25 masuk → bulan paling lama terhapus otomatis. Export tiap bulan sebagai arsip (website mengingatkan bulan yang belum di-export).
- Master armada/driver/helper (`data/fleet/master.js`, terenkripsi; tanpa KTP/SIM/no. HP) diubah di **Pengaturan → Master Angkutan Berat**.

| Peran | Akses |
|---|---|
| Warehouse | Material, kontrak, Call Order, riwayat order, TKO, Pass Keluar + **Reservasi Armada** (tanpa Riwayat Armada) |
| Angkutan | Hanya Reservasi & Riwayat Armada — isi, edit, tandai selesai/batal, export & master armada |
| Owner Utama / Co-Owner | Semua menu |

## Saran qty Call RO

Di bawah kolom **Call RO** selalu tampil saran: `pemakaian/bulan × (cover + lead time) − stok`, dengan pemakaian/bulan = 60% rata-rata 3 bulan terakhir + 40% rata-rata 12 bulan (MB51 Rantau). Bila **Stok Aktual** diisi, saran memakai stok aktual. Ditampilkan juga stok cukup ±berapa bulan dan **order terakhir** (dari Riwayat Order). Arahkan kursor ke saran untuk rincian perhitungan; klik saran untuk mengisi Call RO. Cover & lead time diatur di **Pengaturan**.


## Migrasi KIMAP (Old → New KIMAP)

- Upload **file Padanan Migrasi KIMAP** (kolom *Old KIMAP* & *New KIMAP (kode lengkap)*) di halaman **Data SAP** — boleh bersamaan dengan ZMB52. Pasangan Old → New disimpan (terenkripsi) bersama data stok.
- ZMB52 layout baru (kolom *Matl no.* = Old KIMAP, file `.xls` teks dari SAP) dibaca otomatis, termasuk angka format Indonesia (4.346 = 4346).
- Kode New KIMAP yang terpotong 9 karakter di export dilengkapi dari padanan. Bila kode lengkap belum ada, material tetap memakai Old KIMAP-nya (atau kode terpotong bertanda `…`). Solusi permanen: export ZMB52 dengan kolom Material dilebarkan.
- Daftar Cari Material menampilkan **New KIMAP**; pencarian bisa dengan Old maupun New KIMAP; detail material menampilkan **Old KIMAP** di pojok kanan atas.
- Stok plant lain, kontrak OA, pemakaian MB51, Analisa Material, dan Physical Check yang masih berkode lama otomatis digabung ke New KIMAP.
- Deskripsi & satuan mengikuti **New KIMAP** (baris New KIMAP / padanan); deskripsi lama tetap bisa dicari (mis. ketik "accu" menemukan ACCUMULATOR,ZUUR).

### Filter Cari Material
- **Stock Rantau** = ada stok di Rantau **atau** pernah dipakai/keluar di Rantau (MB51) — gabungan dua filter lama. Filter bisa dikombinasikan (mis. Stock Rantau + Ada kontrak aktif).
- Hasil pencarian: material Stock Rantau tampil paling atas; kata yang diketik langsung didahulukan daripada hasil sinonim.

### Physical Check — Foto material (opsional)
- Kolom **Foto** di setiap KIMAP: ambil foto langsung dari kamera HP atau pilih dari galeri (1 foto per KIMAP, bisa diganti/dihapus).
- Foto **dikompres otomatis di HP** sebelum dikirim (sisi terpanjang 900 px, JPEG ±40–120 KB) dan disimpan terenkripsi, satu file per foto di `data/pcf/<id>/`.
- **Terkunci** bila Qty Aktual kosong atau 0; terbuka lagi setelah diisi > 0.
- Foto ikut live ke perangkat lain; foto terhapus bila Physical Check dihapus.

## Angkutan Berat — Checklist Inspection (TKO B8-079/PHE04000/2026-S9)

- Role baru **Operator** (HSSE / pengemudi) — hanya menu Angkutan Berat: mengisi Checklist Inspection & melihat Riwayat Armada. Role **Angkutan** sekarang bernama **Mandor** (tugas sama: Reservasi & Riwayat Armada) + approve Checklist.
- Sekali isi dari **Riwayat Armada** → F004 Pre-Journey Inspection Checklist, F001 Pre-Journey Assessment, F003 Daftar Periksa LTS, dan **F002 JMP bila wajib** (otomatis: faktor eskalasi Ya, atau perjalanan di luar wilayah kerja — Lampiran 3 bagian 4). Nilai risiko JMP dihitung otomatis (Tinggi > 27, Sedang 19–27, Rendah < 19).
- Approval: F004 + F001 + F003 sekali approve oleh **Mandor** (Pemilik Pekerjaan) / Owner / Co-Owner — tanda tangan tertempel. **JMP** di-approve Owner / Co-Owner — tanda tangan yang meng-approve otomatis tertempel sebagai Fungsi Pengguna (Pengemudi: tanda tangan di layar).
- Tanda tangan pengemudi di layar (opsional). Pembuat & jam tercatat di setiap dokumen. PDF gabungan semua dokumen.
- Data: `data/fleet/cek/YYYY-MM.js` (+ `-ttd.js` tanda tangan pengemudi), terenkripsi.

### Checklist Inspection — alur Review HSSE & Unit Inspection harian
- Role **HSSE**: bisa mengisi seperti Operator + **Reviewer** (tanda tangan di layar saat review).
- Alur: Operator/HSSE buat → **Menunggu Review HSSE** → **Menunggu Approval** (Mandor / Owner / Co-Owner) → Disetujui.
- TTD pejabat yang tertempel saat approve (siapa pun yang klik, termasuk Mandor): **tanggal dokumen ganjil → Owner Utama, genap → Co-Owner** (Co-Owner teratas di daftar Pengguna yang punya tanda tangan). Reviewer HSSE tertempel sebelum pejabat.
- Dua pilihan: **Create Unit Inspection** (F004, wajib setiap hari untuk setiap unit — jalan atau tidak) dan **Create Checklist** (F001 + F003 + JMP bila wajib, dari Reservasi/Riwayat Armada saat unit jalan).
- **Unit Inspection tanpa approval**: Operator pilih unit → Operator/Pengemudi otomatis (default driver unit, bisa pilih lain / ketik) → isi F004 → tanda tangan → **Submit** (status Tersubmit). Tab **Unit Inspection** menampilkan semua inspeksi harian + rekap unit yang belum diinspeksi hari ini; **Export Excel rekap** (sheet rekap + kepatuhan harian unit × tanggal) & PDF per inspeksi. Tab lain khusus Checklist Perjalanan.

### Penyimpanan 2 tahun & arsip tahunan (Riwayat Armada & Checklist Inspection)
- Hanya dua menu ini yang dibersihkan otomatis: disimpan **24 bulan terakhir**; bulan ke-25 masuk → bulan paling lama terhapus (Checklist: termasuk tanda tangannya; daftar bulan di `data/fleet/cek/index.js`).
- Tombol **Download Excel 1 tahun** di kedua menu (Riwayat Armada: reservasi + utilisasi per bulan; Checklist: Checklist Perjalanan + Unit Inspection + kepatuhan per bulan).
- **Pengingat arsip aktif mulai 1 Januari 2028**: setiap tahun baru, tahun sebelumnya yang belum di-download Excel 1 tahun tampil sebagai pengingat (hilang setelah di-download).

### Checklist Perjalanan oleh Dispatcher / HSSE (tanpa review)
- **Create Checklist** hanya untuk role **Dispatcher** & **HSSE** (+ Owner/Co-Owner). Di atas form: **Dibuat oleh** (Dispatcher: Iskandar, Safrinal · HSSE: Dandi, Agus) & **Nama Pengemudi** (tanpa tanda tangan).
- Tanda tangan di layar = tanda tangan **pembuat** (Dispatcher/HSSE), tertempel di F001, JMP & F003.
- Tidak ada Review HSSE lagi: diajukan → **Menunggu Approval** (Mandor / Owner / Co-Owner; TTD pejabat ganjil Owner / genap Co-Owner).
- **Operator** hanya Create Unit Inspection.

- **Analisa (Checklist Inspection)**: tombol **Analisa** → statistik 7 hari (bisa mundur per minggu). Unit Inspection: kepatuhan %, grafik unit terinspeksi per hari, tabel per Operator/Pengemudi (paling sering terlewat di atas) & matriks unit × hari (✓/✕, temuan "Tidak"). Checklist Perjalanan: jumlah & status, reservasi vs checklist per hari, per pembuat, per unit, rata-rata waktu approve.

## Physical Check & Checklist Inspection — Checklist Gudang
- Menu **Physical Check** menjadi **Physical Check & Checklist Inspection** dengan dua tab: **Physical Check** & **Checklist Gudang** (`#/pcg`).
- **Ceklist Kondisi Warehouse**: Pagar (5), Bangunan Area Warehouse 01–07 (Pintu/Dinding/Atap), Tools & Alat Angkat (Forklift 01–03, Trolley, Hand Jack Pallet, Overhead Crane), Lain-lain (Kelistrikan, Lampu Penerangan) → **Baik / Rusak** + keterangan + **foto** (kamera / galeri, dikompres otomatis).
- **Tanpa approval** — langsung **Submit** dengan tanda tangan **Petugas** (Rizky, Sukirno, Alfandy, Ilfandy, Syaiful, Aldi, Indro, Wawan) & **Pengawas Ali Ahmad**. PDF seperti form kertas + lampiran foto.
- Data: `data/gudang/YYYY-MM.js` + `data/gudang/m/<id>.js` (tanda tangan & foto), terenkripsi.
- **Moving Rig 01 / Moving Rig 02**: di Create Checklist tampil sebagai **satu kartu per Moving Rig** (semua armada lewat jalur yang sama). Sekali isi (rute, F001, F003, JMP, tanda tangan pembuat) → otomatis **satu checklist per kendaraan** (nomor CHK, unit, nopol, jenis & pengemudi masing-masing dari reservasi). Approver bisa **Approve semua Moving Rig (n)** sekaligus.
