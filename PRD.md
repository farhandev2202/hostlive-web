# PRD - Hostlive (Logika Bisnis dan Arsitektur Next.js)

> Dokumen ini hanya membahas **logika, aturan bisnis, data, API, dan arsitektur**. Desain tampilan (warna, tipografi, layout) sengaja tidak dibahas.

**Sumber analisis:** `lib/*.ts`, `lib/server/*.ts`, seluruh `app/api/**/route.ts`, `package.json`, `.env.example`, `validation_rules.md`, `.superdesign/init/routes.md` dan `pages.md`.

**Batas verifikasi:** file `app/**/page.tsx` dan `components/AuthProvider.tsx` **tidak dibaca**. Perilaku tingkat halaman (bagian 14) diambil dari `.superdesign/init/routes.md` dan belum dicocokkan dengan kode halaman. Semua bagian lain diverifikasi langsung dari kode.

---

## 1. Ringkasan Produk

**Hostlive** adalah sistem manajemen operasional live streaming untuk studio affiliate. Studio punya beberapa ruang (Elektronik, Furniture, Cellular pada data awal). Host berjualan lewat sesi live per slot 1 jam di ruang studio tersebut.

| Masalah | Solusi di produk |
|---|---|
| Bentrok pemakaian studio | Satu studio hanya boleh dipakai satu sesi live pada satu waktu, dan satu slot hanya sekali per hari |
| Host berhalangan di tengah live | Host lain dapat **membackup** (mengambil alih) sesi yang sedang berjalan |
| Hasil live (viewers, GMV, komisi, closing) dicatat manual | Host mengisi hasil setelah sesi, pengelola mengoreksi dan **memverifikasi** |
| Sesi lupa ditutup | Deteksi sesi "menggantung" dan tutup paksa oleh pengelola |
| Evaluasi performa | Rekap bulanan per host, target bulanan, leaderboard backup, ekspor CSV |
| Akuntabilitas perubahan data | Audit log atas koreksi, tutup paksa, verifikasi, studio, dan target |

**Bahasa antarmuka dan pesan:** Bahasa Indonesia. **Zona waktu:** tetap Asia/Jakarta (UTC+7), tanpa DST.

---

## 2. Aktor dan Hak Akses

| Aktor | Role di DB | Deskripsi |
|---|---|---|
| Host | `host` | Menjalankan sesi live, membackup, mengisi hasil, melihat performa sendiri |
| Pengelola | `admin` | Memantau semua sesi, mengoreksi, memverifikasi, mengelola host/studio/target, melihat audit |

Admin dibuat hanya lewat seed database. Tidak ada API untuk membuat admin atau mengubah role.

### Matriks izin (ditegakkan di server)

| Aksi | Host | Admin |
|---|---|---|
| Login/logout | Ya | Ya |
| Lihat sesi sendiri (`scope=own`) | Ya | Ya |
| Lihat semua sesi berjalan (`scope=running`) | Ya | Ya |
| Lihat semua sesi (`scope=all`) | Tidak (403) | Ya |
| Mulai sesi, backup, stop sesi milik sendiri | Ya | Ya (sebagai host, bila akunnya aktif) |
| Isi hasil sesi sendiri (`finish`) | Ya (hanya miliknya) | Ya (hanya bila miliknya) |
| Koreksi hasil (`adminUpdate`), tutup paksa (`resolve`), verifikasi massal | Tidak (403) | Ya |
| Daftar host | Ya (hanya host aktif, tanpa email) | Ya (semua, termasuk username dan email) |
| Buat host, ubah email/username/password/status host, arsip/hapus host | Tidak | Ya |
| Ubah nama sendiri | Ya | Ya |
| Daftar studio | Ya (hanya aktif) | Ya (`?all=1` termasuk nonaktif) |
| Tambah/ubah studio | Tidak | Ya |
| Lihat target | Ya (miliknya) | Ya (semua) |
| Atur target | Tidak | Ya |
| Lihat audit log | Tidak | Ya |

**Penegakan akses halaman:** dilakukan di sisi klien (redirect di `AppShell`). Tidak ada `middleware.ts`. Penegakan sebenarnya ada di tiap API route.

---

## 3. Arsitektur Next.js

### 3.1 Stack

| Lapisan | Teknologi | Catatan |
|---|---|---|
| Framework | **Next.js `^15.4.9`**, App Router, React `^19.2.1`, TypeScript 5.9 | Route handler di `app/api/**/route.ts`, semua `runtime = 'nodejs'` |
| Database | **MySQL 8** via `mysql2 ^3.11.5` (async/promise) | Connection pooling, InnoDB, utf8mb4 |
| Auth | Sesi server-side di tabel `auth_sessions` + cookie `httpOnly` | Hash password `bcryptjs` cost 10 |
| Validasi | Fungsi manual di `lib/validate.ts` dan `lib/session-logic.ts` | **Bukan Zod** (lihat bagian 16) |
| State klien | React Context (`AuthProvider`, `ThemeProvider`) + polling | Tidak ada WebSocket/SSE |
| Lainnya | Tailwind v4, lucide-react (hanya penyajian) | Di luar lingkup PRD ini |

### 3.2 Alur data

```
Browser (client component)
  |- lib/api-service.ts -- fetch (same-origin, cookie, cache: no-store) --+
                                                                         v
                       app/api/**/route.ts (runtime nodejs, dynamic force-dynamic)
                         |- getCurrentUser()  : cookie -> auth_sessions -> hosts
                         |- validasi input + aturan bisnis (lib/session-logic.ts)
                         |- mysql2 (async pool) -> MySQL Server
                         |- writeAudit() untuk aksi admin tertentu
```

- **Amplop respons:** sukses `{ ok: true, ... }`, gagal `{ ok: false, err: "pesan" }`.
- **Kode status:** `400` input salah, `401` belum login, `403` akses ditolak, `404` tidak ditemukan, `409` konflik aturan bisnis.
- **Aturan bisnis dijalankan dua kali.** Klien memvalidasi dulu supaya pesan cepat (`startLiveSession`, `startCoverSession`, `stopLiveSession`, `finishLiveSession`), lalu **server memvalidasi ulang dengan fungsi yang sama**. **Server adalah sumber kebenaran.**
- **Singleton Pool:** `globalThis.__hostlivePool`. Connection pooling untuk mencegah koneksi berlebih saat hot-reload dev.
- **Next 15:** `cookies()` dan `params` diperlakukan async (`await cookies()`, `ctx.params: Promise<...>`).

### 3.3 Batasan deployment

- **Cocok untuk multi-instance/serverless** karena menggunakan koneksi ke database server terpusat (MySQL).
- Atomisitas dijaga oleh unique constraints dan transaksi di MySQL, aman untuk multi-instance.
- Gunakan backup standar MySQL (mysqldump) atau snapshot database.

---

## 4. Model Data (MySQL 8)

Sumber: `db/schema.sql`. Waktu disimpan sebagai epoch milidetik (`BIGINT`), tanggal sebagai `CHAR(10)` 'YYYY-MM-DD' (WIB).

### 4.1 `hosts` (host dan admin)
| Kolom | Tipe | Aturan |
|---|---|---|
| id | TEXT PK | `host_<ts>_<rand>`, seed: `seed_host_N`, `admin_1` |
| username | TEXT UNIQUE (boleh NULL) | Pencarian `COLLATE NOCASE` |
| password_hash | TEXT | bcrypt cost 10 |
| email | TEXT | Opsional, disimpan huruf kecil saat lewat PATCH |
| name, initials | TEXT | initials = huruf awal maks. 2 kata, fallback `HL` |
| role | TEXT | `CHECK IN ('host','admin')`, default `host` |
| active, archived | INTEGER | 0/1, **tanpa CHECK** |
| created_at, updated_at | INTEGER | epoch ms |

### 4.2 `studios`
| Kolom | Aturan |
|---|---|
| id, name, sort_order | `sort_order` = max+1 saat dibuat |
| open_hour / close_hour | Default 6 / 22. Valid: 0 <= buka <= 23, 1 <= tutup <= 24, buka < tutup |
| dates_24h_json | Array tanggal `YYYY-MM-DD` yang beroperasi 24 jam (slot 0 sampai 24) |
| allowed_hosts_json | `NULL` = semua host boleh. Array = hanya host terdaftar |
| active | 0/1; nonaktif tidak bisa dipilih untuk sesi baru |

### 4.3 `sessions`
| Kolom | Arti |
|---|---|
| id | `sess_<ts>_<rand>` (utama) atau `cov_<ts>_<rand>` (backup) |
| host_id, owner_uid | Host pemilik (keduanya selalu sama di kode saat ini) |
| host_name, host_initials, studio_name | **Snapshot** saat sesi dibuat (denormalisasi) |
| studio_id, date, slot_start, slot_end | Tempat dan slot. `date` = tanggal WIB saat sesi **dimulai** |
| started_at, ended_at | Waktu nyata mulai/berhenti (bukan waktu slot) |
| viewers, gmv, commission, closings | Hasil, `NULL` sampai diisi. **Selalu NULL untuk sesi backup** |
| status | `berjalan` / `menunggu_hasil` / `selesai` (tanpa CHECK) |
| verified | 0/1, hanya bermakna untuk sesi utama selesai |
| cover_of | `NULL` = sesi utama; berisi id sesi induk = **sesi backup** |
| covers_host_name | Snapshot nama host yang dibackup |
| note | Maks. 500 karakter |

Indeks: `status`, `owner_uid`, `started_at`, `(owner_uid, started_at DESC)`, `(status, started_at DESC)`, `date`.

### 4.4 Tabel lain
- **`auth_sessions`**: `token` PK (64 hex), `host_id` FK ke hosts `ON DELETE CASCADE`, `expires_at`.
- **`audit_log`**: `id` autoincrement, `at`, `actor_id`, `actor_name`, `action`, `entity_type`, `entity_id`, `summary` (maks. 300), `before_json`, `after_json`. Indeks `at DESC` dan `(entity_type, entity_id)`.
- **`host_targets`**: PK `(host_id, month)`, `target_gmv`, `target_sessions`, `updated_at`.

### 4.5 Migrasi
Hanya `migrateStudios` (menambah kolom studio yang belum ada lewat `ALTER TABLE`). Tidak ada sistem migrasi berversi.

---

## 5. Aturan Waktu (`lib/time.ts`)

- Semua hitungan memakai offset tetap **+7 jam**: `jakartaNow/Date/Month/Minutes`.
- **Slot** berdurasi 1 jam. Jam default 06:00-22:00, atau per studio `openHour..closeHour`. Pada tanggal di `dates24h`, slot 00:00-24:00.
- **Slot yang ditampilkan:** slot yang akhirnya sudah lewat (`m + 60 <= sekarang`) disembunyikan.
- **Slot bisa dimulai** (`slotStartable`) bila: `sekarang >= mulai - 10 menit` **dan** `sekarang < mulai + 60 menit`. (`SLOT_LEAD_MIN = 10`)
- **Sesi menggantung** (`isHanging`):
  - `berjalan` lebih dari **2 jam** sejak `started_at`.
  - `menunggu_hasil` lebih dari **1 jam** sejak `ended_at` (butuh `ended_at` terisi).
- Validator: `isValidDate` (format + round-trip kalender), `isValidMonth` (`YYYY-MM`, tahun >= 2000).
- Format: tanggal `dd/mm/yyyy`, durasi `Xj Ym` (atau `Ym` bila kurang dari 1 jam), angka `id-ID`, mata uang `Rp1.234.567`.

---

## 6. Konsep Sesi dan State Machine

### 6.1 Dua jenis sesi
| | Sesi utama | Sesi backup |
|---|---|---|
| `cover_of` | NULL | id sesi induk |
| Dibuat lewat | `action: 'start'` | `action: 'cover'` |
| Studio/tanggal/slot | Dipilih host | **Disalin dari sesi induk** |
| Setelah stop | menjadi `menunggu_hasil` | langsung `selesai` |
| Hasil (viewers/GMV/dst.) | Diisi host | Tidak ada (NULL) |
| Verifikasi | Ya | Tidak (dikecualikan dari filter verifikasi) |
| Dihitung di laporan sebagai | Sesi + jam utama + hasil | Sesi + jam backup saja |

Backup **tidak bisa berantai**: target backup harus sesi utama (`cover_of IS NULL`).

### 6.2 Transisi status

```
(tidak ada) --start--> berjalan --stop (host)--> menunggu_hasil --finish (host, isi 4 angka)--> selesai
                          |                                                                      ^
                          |-- stop pada SESI BACKUP ---------------------------------------------|
                          |-- resolve (admin, tutup paksa) ---------------------------------------|
                                      menunggu_hasil --resolve (admin) ---------------------------|
```

- `selesai` adalah status akhir. Perubahan sesudahnya hanya lewat `adminUpdate` (koreksi hasil + verifikasi) dan hanya untuk sesi **utama**.
- Tidak ada jalur dari `berjalan` langsung ke `selesai` untuk sesi utama, kecuali `resolve` oleh admin.

## 7. Spesifikasi Alur Bisnis

### 7.1 Login dan sesi
1. Klien `POST /api/auth/login {username, password}`.
2. Server: username/password kosong -> `400`. Cari host dengan `username COLLATE NOCASE` (setelah trim).
3. Selalu menjalankan `bcrypt.compareSync` (hash cadangan bila user tidak ada) agar tidak membedakan "user tidak ada" dan "password salah".
4. Gagal -> `401` "Username atau password salah.". Password benar tetapi `archived=1` atau `active<>1` -> "Akun tidak aktif. Hubungi pengelola."
5. Sukses: token acak 32 byte hex disimpan di `auth_sessions` dengan masa berlaku **7 hari**, cookie `hostlive_session` diset (`httpOnly`, `sameSite=lax`, `secure` di production, `path=/`).
6. `GET /api/auth/me`: valid bila token ada, belum kedaluwarsa, dan host tidak diarsipkan. Jika tidak -> `401`.
7. `POST /api/auth/logout`: hapus token dan cookie.
8. Halaman `/login-admin` dan `/login-user` memakai **API yang sama**. Pemisahan portal hanya soal tujuan redirect: admin ke `/dashboard` (dari login-admin) atau `/host`; host selalu ke `/host`.
9. Admin boleh masuk area host. Host yang membuka area admin dialihkan ke `/host`.

### 7.2 Memulai sesi utama (`POST /api/sessions {action:'start', studioId, slotStart}`)

Server memuat `relevantSessionsForValidation(hari ini)` = semua sesi terbuka (`berjalan`/`menunggu_hasil`) + semua sesi bertanggal hari ini. Lalu `validateStartSession` mengecek **berurutan**; gagal pertama menghentikan proses (`409`):

1. Host nonaktif -> "Akun host sedang dinonaktifkan..."
2. Studio tidak ada atau `active === false` -> "Studio tidak valid."
3. Host tidak ada di `allowedHostIds` (bila bukan NULL) -> "Anda tidak ditugaskan di studio ini."
4. `slotStart` tidak ada di daftar slot studio hari ini, atau tidak `slotStartable` -> "Jam tidak tersedia..."
5. Host sudah punya sesi terbuka (`berjalan`/`menunggu_hasil`) -> "Masih ada sesi yang belum selesai..."
6. Studio sedang dipakai (ada sesi `berjalan` hari ini di studio itu yang **tidak sedang dibackup**) -> "Studio ini sudah dipakai host lain..."
7. Slot yang sama di studio dan tanggal yang sama sudah pernah dipakai sesi utama berstatus apa pun -> pesan yang sama dengan nomor 6.

Sukses: insert sesi `berjalan` dengan `started_at = created_at = updated_at = sekarang`, `date` = tanggal WIB hari ini, `slot_end` = jam mulai + 1 jam, `verified=0`.

**Konsekuensi penting:** satu slot hanya bisa dipakai **sekali per studio per hari**, termasuk bila host berhenti lebih awal. Sesi `menunggu_hasil` tidak membuat studio "sibuk", tetapi slot-nya tetap terpakai.

### 7.3 Backup sesi (`action:'cover'`, `targetSessionId`)

`validateStartCover`, berurutan:
1. Host nonaktif -> ditolak.
2. Target harus ada, `status = 'berjalan'`, dan `cover_of IS NULL`; jika tidak: "Sesi yang mau dibackup sudah tidak live. Muat ulang halaman."
3. Target milik host sendiri -> "Tidak bisa membackup sesi sendiri."
4. Host sudah punya sesi terbuka -> ditolak.
5. Target sudah punya backup `berjalan` -> "Sesi ini sudah sedang dibackup host lain."

Sukses: insert sesi baru `cov_...` berstatus `berjalan` dengan `studio`, `date`, `slot_start/end` **disalin dari target**, `started_at = sekarang`, `cover_of = id target`, `covers_host_name = nama host target`.

**Efek ke tampilan live:**
- Selama backup berjalan, sesi induk **disembunyikan** dari baris live aktif (`getActiveLiveRows`) dan dari daftar target backup (`getLiveTargets`). Yang tampil adalah sesi backup.
- Studio tetap dianggap sibuk lewat sesi backup. Sesi induk yang sedang dibackup tidak dihitung ganda (`isStudioBusy`).

### 7.4 Menghentikan sesi (`PATCH /api/sessions/:id {action:'stop'}`)
`validateStopSession`: sesi harus milik host yang login dan berstatus `berjalan`; jika tidak: "Sesi tidak ditemukan atau sudah berhenti."
- **Sesi backup:** langsung `selesai`.
- **Sesi utama yang sedang dibackup:** ditolak - "Sesi ini sedang dibackup. Minta host backup menyelesaikan sesinya dulu."
- **Sesi utama lain:** menjadi `menunggu_hasil`.
- `ended_at = max(started_at, sekarang)`.

**Urutan wajar saat ada backup:** host backup stop -> backup `selesai` -> sesi induk kembali tampil `berjalan` -> host utama stop -> `menunggu_hasil` -> isi hasil.

### 7.5 Mengisi hasil (`action:'finish'`)
- Syarat: `session.hostId === user.id` **dan** `status === 'menunggu_hasil'`, jika tidak `409`.
- Empat angka wajib: `viewers`, `gmv`, `commission`, `closings`. Diurai `parseCount`:
  - tanda `.`, `_`, dan spasi dibuang (jadi `1.500.000` = 1500000; **koma tidak diterima**),
  - harus hanya digit, bilangan bulat aman, `0 <= n <= 1.000.000.000.000`.
  - Gagal -> `400` "Isi semua angka dengan benar - bilangan bulat non-negatif."
- Sukses: `status='selesai'`. `verified` tetap 0.
- **Komisi adalah input manual**, tidak dihitung otomatis dari GMV.

### 7.5b Koreksi oleh admin (`action:'adminUpdate'`)
- Hanya admin. Sesi harus `selesai` dan **bukan backup**, jika tidak `409` "Hasil hanya bisa dikoreksi setelah sesi selesai."
- Empat angka divalidasi seperti 7.5. `note` dipotong 500 karakter (kosong menjadi NULL). `verified` bernilai 1 hanya bila `body.verified === true`.
- Menulis audit `session.adminUpdate` dengan `before`/`after` (viewers, gmv, commission, closings, verified, note).

### 7.6 Tutup paksa sesi menggantung (`action:'resolve'`)
- Hanya admin. Sesi harus belum `selesai`.
- `ended_at` = nilai yang sudah ada, atau `max(started_at, sekarang)`.
- Sesi utama: angka yang masih NULL diisi **0**. Sesi backup: angka tetap NULL.
- `note` = catatan admin, atau default "Ditutup paksa oleh pengelola karena sesi menggantung."
- `verified` dipaksa 0. Audit `session.resolve`.

### 7.7 Verifikasi massal (`POST /api/sessions/verify {ids[]}`)
- Hanya admin. ID yang tidak lolos `isValidId` dibuang. Daftar kosong -> `{count:0}`.
- Dalam satu transaksi: `UPDATE sessions SET verified=1` per id. `count` = jumlah baris berubah.
- Audit `session.verify` bila `count>0` (`entityId` = id tunggal atau `bulk`, daftar id maks. 200 di log).
- **Server tidak memeriksa status/jenis sesi.** Sesi yang belum selesai atau sesi backup pun bisa ditandai terverifikasi bila id-nya dikirim (lihat 16.2). Tidak ada "batalkan verifikasi" massal; pembatalan hanya lewat `adminUpdate`.

### 7.8 Manajemen host
**Buat (`POST /api/hosts`, admin):**
- `name` 2-60 karakter (trim). `username` regex `^[a-zA-Z0-9_.-]{3,32}$`, unik tanpa memandang huruf besar/kecil (`409` bila dipakai). `password` minimal 8 karakter. `email` opsional.
- Role selalu `host`, `active=1`. **Email tidak divalidasi di server pada POST** (hanya di klien).
- Tidak menulis audit.

**Ubah (`PATCH /api/hosts/:id`):**
- Host hanya boleh mengubah **dirinya sendiri**, dan hanya `name` (field lain diabaikan diam-diam). Admin boleh mengubah siapa pun.
- Admin: `email` (kosong/null menjadi NULL; valid disimpan huruf kecil), `username` (regex + unik), `password` (minimal 8), `active` (boolean).
- Ganti password **atau** nonaktifkan akun -> **semua token login host itu dihapus** (paksa login ulang).
- Tanpa perubahan -> `400` "Tidak ada perubahan."
- Mengubah nama **tidak** memperbarui snapshot `host_name`/`host_initials` pada sesi lama.
- Tidak menulis audit.

**Hapus/arsip (`DELETE /api/hosts/:id`, admin):**
- Tidak boleh menghapus akun sendiri.
- Jika host punya sesi apa pun -> **diarsipkan** (`archived=1, active=0`, token dihapus), respons `archived:true`.
- Jika belum punya sesi -> **dihapus permanen**, respons `archived:false`. Token ikut terhapus lewat FK. Baris `host_targets` milik host itu **tidak** ikut terhapus (tanpa FK).
- Host yang diarsipkan tidak bisa login, tetapi tetap muncul di `GET /api/hosts` untuk admin.

### 7.9 Manajemen studio
**Tambah (`POST`):** nama 2-40 karakter (spasi berulang diringkas), unik tanpa memandang huruf besar/kecil; jam default 6-22; `dates24h` harus tanggal valid (disortir, unik); `allowedHostIds` NULL = semua host, atau array string (ID **tidak dicek keberadaannya**). Audit `studio.create`.

**Ubah (`PATCH`, `id` di body):** `name`, `active`, `order` (integer 0-9999), `openHour`/`closeHour`, `dates24h`, `allowedHostIds`.
- **Menonaktifkan** studio ditolak (`409`) bila masih ada sesi `berjalan`/`menunggu_hasil` di studio itu.
- Mengubah nama **tidak** memperbarui snapshot `studio_name` pada sesi lama.
- Audit `studio.update` dengan `before`/`after`. Tidak ada operasi hapus studio.

### 7.10 Target bulanan
- `GET /api/targets?month=YYYY-MM`: admin melihat semua, host hanya miliknya.
- `PUT /api/targets` (admin): `hostId` valid dan role `host`; `month` valid; `targetGmv` integer 0-100.000.000.000; `targetSessions` integer 0-1000. Upsert pada `(host_id, month)`. Audit `target.set` dengan before/after.

### 7.11 Audit log
- `GET /api/audit` (admin): filter opsional `entityType` + `entityId` (keduanya harus ada), `limit` 1-200 (default 100), urut `at DESC, id DESC`.
- Penulisan audit **tidak boleh menggagalkan aksi utama** (error ditelan dan dicatat ke console).
- **Aksi yang diaudit:** `session.adminUpdate`, `session.resolve`, `session.verify`, `studio.create`, `studio.update`, `target.set`.
- **Tidak diaudit:** pembuatan/ubah/hapus host, mulai/stop/finish sesi, login.

---

## 8. Aturan Perhitungan Laporan (`lib/reports.ts`)

**Durasi efektif sesi** `effectiveSessionMs`:
- `ended_at` kosong -> 0. `bruto = max(0, ended_at - started_at)`.
- Sesi backup -> `bruto`.
- Sesi utama -> `bruto - SUM(durasi sesi backup berstatus selesai yang cover_of-nya sesi ini)`, minimum 0. Tujuannya agar waktu yang dibackup tidak dihitung ganda.

**Agregat** `computeAggregate(sessions, [dari, sampai], hostId?)`:
- Hanya sesi `selesai` dengan `date` di dalam rentang (inklusif). Memakai `date` sesi (tanggal mulai), bukan tanggal berhenti.
- Sesi backup -> `backupSessions += 1`, `backupMinutes += durasi`.
- Sesi utama -> `sessions += 1`, `minutes += durasi efektif`, menjumlah `viewers`, `gmv`, `commission`, `closings` (NULL dihitung 0), `verified += 1` bila terverifikasi.
- Menit dibulatkan `round(ms / 60000)` setelah dijumlah.

**Turunan:**
- **Harian per host** (`computeDailyAggregate`): hanya tanggal yang punya sesi `selesai` host itu pada bulan tersebut, urut tanggal turun.
- **Per host** (`computePerHostReport`): hanya `role === 'host'`, urut GMV turun lalu nama.
- **Leaderboard backup**: untuk tiap sesi backup `selesai` bulan itu, menambah hitungan host pembackup (`covering`) dan host yang dibackup (`covered`, dari sesi induk bila ada). Menit = durasi bruto backup. Diambil **5 teratas** per kategori, urut jumlah turun lalu nama.
- **Total jam kerja** pada CSV = `minutes + backupMinutes`.
- **Filter sesi** (`filterSessions`): tanggal, host, studio, status, verifikasi (`sudah`/`belum`; sesi backup dikecualikan dari kedua nilai). Urut `started_at` turun, **maksimal 300 baris**.

**Ekspor CSV** (`buildMonthlyReportCsv`): awalan BOM UTF-8, pemisah baris CRLF, sel di-escape bila berisi koma, tanda kutip, atau newline. Kolom: Bulan, Host, Status (Aktif/Nonaktif), Sesi Utama, Sesi Backup, Jam Utama, Jam Backup, Total Jam Kerja, Viewers, GMV (Rp), Estimasi Komisi (Rp), Closing, Terverifikasi.

---

## 9. Spesifikasi API

Semua endpoint: `runtime='nodejs'`. Autentikasi lewat cookie `hostlive_session`.

| Endpoint | Metode | Auth | Fungsi dan parameter | Error utama |
|---|---|---|---|---|
| `/api/auth/login` | POST | - | `{username,password}` | 400 kosong, 401 salah/nonaktif |
| `/api/auth/logout` | POST | - | Hapus token dan cookie | - |
| `/api/auth/me` | GET | login | Profil saat ini | 401 |
| `/api/sessions` | GET | login | `scope=own` (default, 190 hari terakhir, maks. 500), `running` (semua `berjalan`), `all[&month=YYYY-MM]` (admin) | 401, 403 |
| `/api/sessions` | POST | login | `{action:'start',studioId,slotStart}` atau `{action:'cover',targetSessionId}` | 400, 401, 409 |
| `/api/sessions/:id` | PATCH | login | `action`: `stop`, `finish`, `adminUpdate` (admin), `resolve` (admin) | 400, 401, 403, 404, 409 |
| `/api/sessions/verify` | POST | admin | `{ids[]}` menghasilkan `{count}` | 403 |
| `/api/hosts` | GET | login | Daftar host (lihat matriks) | 401 |
| `/api/hosts` | POST | admin | Buat host | 400, 403, 409 |
| `/api/hosts/:id` | PATCH | login | Ubah host (lihat 7.8) | 400, 403, 404, 409 |
| `/api/hosts/:id` | DELETE | admin | Arsip atau hapus | 400, 403 |
| `/api/studios` | GET | login | Aktif saja; `?all=1` untuk admin | 401 |
| `/api/studios` | POST / PATCH | admin | Tambah / ubah | 400, 403, 404, 409 |
| `/api/targets` | GET | login | `?month=` | 400, 401 |
| `/api/targets` | PUT | admin | Upsert target | 400, 403, 404 |
| `/api/audit` | GET | admin | `entityType`, `entityId`, `limit` | 403 |

**Catatan perilaku:**
- `scope=running` bisa dibaca semua pengguna login, jadi **nama host yang sedang live terlihat oleh semua host**. Ini dibutuhkan untuk fitur backup dan status studio.
- `scope` yang tidak dikenal diperlakukan sebagai `own`.
- `scope=all` tanpa `month` mengambil **seluruh tabel tanpa batas**.
- `id` pada path divalidasi `^[a-zA-Z0-9_-]{1,128}$`.

---

## 10. Validasi Input (ringkasan)

| Data | Aturan |
|---|---|
| Nama host | trim, 2-60 karakter, dipotong 60 |
| Username | `^[a-zA-Z0-9_.-]{3,32}$`, unik (NOCASE) |
| Password (buat/ubah) | minimal 8 karakter (tanpa batas atas; bcrypt hanya memakai 72 byte pertama) |
| Password (login) | hanya wajib tidak kosong |
| Email | panjang 3-160, pola `x@y.z`; disimpan huruf kecil via PATCH |
| Angka hasil | integer >= 0, <= 1e12; separator `.`, `_`, spasi dibuang |
| Catatan | trim, maks. 500 karakter, kosong menjadi NULL |
| Nama studio | 2-40 karakter, spasi diringkas, unik (NOCASE) |
| Jam studio | integer, buka 0-23, tutup 1-24, buka < tutup |
| Tanggal / bulan | `YYYY-MM-DD` (round-trip valid) / `YYYY-MM` (01-12) |
| Target | GMV 0-1e11, sesi 0-1000, integer |
| ID | `^[a-zA-Z0-9_-]{1,128}$` |

---

## 11. Realtime (Polling)

- Tidak ada push. Klien memakai `poll()` dengan `setTimeout` berantai.
- Interval: **10 detik** (host, sesi); **5 menit** (studio, semua pengguna); **30 detik** (studio untuk admin).
- Saat tab tidak terlihat (`visibilityState !== 'visible'`), fetch dilewati tetapi timer tetap berjalan.
- Kegagalan selain 401/jaringan dicatat ke console. Data lama bertahan di UI.
- Karena data klien bisa tertinggal hingga 10 detik, konflik (misalnya studio baru saja dipakai) diselesaikan oleh validasi server dengan `409`.

---

## 12. Keamanan (kondisi saat ini)

**Sudah ada:** hash bcrypt, token acak 32 byte, cookie `httpOnly` + `sameSite=lax` + `secure` (production), query SQL berparameter, pengecekan role di setiap handler, pencabutan token saat ganti password/nonaktif/arsip, upaya menyamakan waktu respons saat login, audit log aksi admin.

**Belum ada / perlu perhatian:** lihat bagian 16.

---

## 13. Konfigurasi dan Data Awal

| Variabel | Fungsi | Default bila kosong |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Koneksi MySQL | `127.0.0.1`, `3306`, `root`, `''`, `hostlive` |
| `ADMIN_USERNAME` | Username admin awal | `admin` |
| `ADMIN_PASSWORD` | Password admin awal | **`admin12345`** |
| `DEMO_HOST_PASSWORD` | Password 6 host demo | **`host12345`** |

**Seed (hanya saat tabel kosong):**
- Jika `studios` kosong: buat 3 studio (Elektronik, Furniture, Cellular), 6 host demo (`raka`, `dina`, `bima`, `sari`, `nadia`, `fajar`), 10 sesi contoh `selesai`, dan 1 sesi backup contoh.
- Jika belum ada admin: buat `admin_1` ("Pengelola").
- Konsekuensi: **database baru selalu berisi data demo dan akun demo**, termasuk di production, kecuali dihapus manual.

---

## 14. Peta Halaman (hanya fungsi)

Belum diverifikasi ke kode halaman. Bersumber dari `routes.md`.

**Publik:** `/` (gerbang redirect sesuai sesi), `/login-admin`, `/login-user`, 404, error boundary, loading.

**Area admin:**
| Rute | Fungsi |
|---|---|
| `/dashboard` | Pantau sesi live aktif, status sibuk studio, alert sesi menggantung, aksi tutup paksa/verifikasi |
| `/dashboard/sessions` | Daftar sesi dengan filter, verifikasi massal, koreksi |
| `/dashboard/sessions/[id]` | Detail sesi, rantai backup, koreksi |
| `/dashboard/hosts` | Daftar host + agregat bulanan, buat host, aktif/nonaktif |
| `/dashboard/hosts/[id]` | Detail host: statistik, riwayat, target |
| `/dashboard/reports` | Rekap bulanan per host, total, leaderboard backup, CSV, target |
| `/dashboard/studios` | CRUD studio, jam operasional, tanggal 24 jam, host yang diizinkan |
| `/dashboard/audit` | Daftar audit log |

**Area host:**
| Rute | Fungsi |
|---|---|
| `/host` | Mulai sesi (pilih studio + slot), timer live, stop, isi hasil, pilih target backup |
| `/host/performa` | Target bulanan, grafik GMV harian, agregat harian |
| `/host/profil` | Ubah nama sendiri, preferensi tema |

---

## 15. Kriteria Penerimaan Utama

1. **Satu sesi terbuka per host.** Host dengan sesi `berjalan` atau `menunggu_hasil` tidak bisa memulai sesi atau backup baru.
2. **Tidak ada tabrakan studio.** Dua host tidak bisa live bersamaan di studio yang sama, dan satu slot studio hanya bisa dipakai sekali per hari.
3. **Jendela mulai slot.** Sesi bisa dimulai mulai 10 menit sebelum jam slot sampai slot berakhir, dan tidak di luar itu.
4. **Batasan studio per host.** Bila `allowedHostIds` terisi, host di luar daftar ditolak mulai sesi.
5. **Backup hanya untuk sesi utama yang `berjalan`**, bukan milik sendiri, belum dibackup, dan tidak berantai.
6. **Sesi induk yang dibackup tidak bisa di-stop** sebelum backup selesai.
7. **Stop sesi utama menjadi `menunggu_hasil`; stop backup menjadi `selesai`.**
8. **Hasil wajib 4 angka bulat non-negatif** saat `finish`. Input tidak valid ditolak tanpa mengubah data.
9. **Waktu backup tidak dihitung ganda** pada jam kerja host utama.
10. **Koreksi hanya untuk sesi utama `selesai`** dan selalu tercatat di audit dengan nilai sebelum/sesudah.
11. **Tutup paksa** mengisi angka kosong dengan 0 (sesi utama), mereset verifikasi, dan tercatat di audit.
12. **Akun yang dinonaktifkan, diarsipkan, atau diganti password-nya** langsung kehilangan semua sesi login.
13. **Host tidak bisa mengakses endpoint admin** (selalu `403`) maupun data pribadi host lain.
14. **CSV rekap** terbuka benar di Excel (BOM) dan nilainya sama dengan tabel rekap bulanan.
15. **Semua jam, tanggal, dan batas bulan** mengikuti WIB.

---

## 16. Temuan: Selisih Dokumen vs Kode, Risiko, dan Gap

Dicatat dari pembacaan kode. Ini **temuan**, bukan keputusan. Tiap butir perlu dikonfirmasi pemilik produk.

### 16.1 `validation_rules.md` tidak cocok dengan kode
| Dokumen menyatakan | Kenyataan di kode |
|---|---|
| Validasi dengan Zod (`loginSchema`, dst.) | Tidak ada Zod di `package.json`. Validasi manual di `lib/validate.ts` |
| Foreign key `sessions.host_id` ke hosts (CASCADE) dan `studio_id` ke studios (RESTRICT) | Tabel `sessions` **tanpa foreign key**. Hanya `auth_sessions` ke hosts yang punya FK |
| CHECK untuk `status`, `verified`, `active`, `archived` | Hanya `hosts.role` yang punya CHECK |
| Indeks `host_id`, `studio_id` pada sessions; `host_id`, `expires_at` pada auth_sessions | Indeks itu **tidak ada** di skema |
| Login: password 6-100 karakter | Login hanya mensyaratkan tidak kosong |
| Host hanya edit sesi `owner_uid`-nya | Kode memakai `host_id` (nilainya sama saat ini) |

### 16.2 Celah logika
1. **Verifikasi massal tidak memeriksa status/jenis sesi.** Sesi belum selesai atau sesi backup bisa ditandai terverifikasi lewat API.
2. **Email tidak divalidasi di server** pada `POST /api/hosts` (hanya di `api-service.ts`). Di PATCH sudah divalidasi.
3. **Denormalisasi tidak disinkronkan:** ganti nama host/studio tidak memperbarui `host_name`, `host_initials`, `studio_name` pada sesi lama. Laporan memakai `hosts.name`, jadi tampilan bisa berbeda antar halaman.
4. **Host dihapus permanen** meninggalkan baris `host_targets` yatim (tanpa FK).
5. **Admin bisa menonaktifkan akunnya sendiri** (tidak ada penjagaan seperti pada DELETE), dan mengganti password sendiri langsung mencabut login-nya.
6. **Aksi host tidak diaudit** (buat/ubah/arsip host, mulai/stop/finish sesi), padahal `entityType` mendukung `host`.
7. **Tanggal sesi** memakai tanggal saat mulai. Sesi yang melewati tengah malam (slot 23:00 atau studio 24 jam) tetap dihitung di tanggal mulai.
8. **`scope=all` tanpa `month`** tidak dibatasi (risiko performa seiring data bertambah). `filterSessions` memotong 300 baris tanpa pagination.
9. **Tidak ada pembatalan verifikasi massal**; hanya `adminUpdate` satu per satu.
10. **Daftar host untuk non-admin** menyertakan akun role `admin` (hanya difilter `active=1, archived=0`).

### 16.3 Risiko keamanan dan operasional
1. **Password default di kode** (`admin12345`, `host12345`) dipakai bila env tidak diisi, dan seed demo selalu berjalan di DB baru.
2. **Tidak ada pembatasan percobaan login** (rate limit/lockout).
3. **Tidak ada pembersihan token kedaluwarsa** di `auth_sessions` (tidak ada job/indeks `expires_at`). Token kedaluwarsa hanya ditolak saat dibaca.
4. **Penyamaan waktu respons login mungkin tidak efektif:** hash cadangan berbentuk tidak valid bisa dikembalikan `false` lebih cepat oleh `bcryptjs`. Perlu diuji.
5. **Tidak ada token CSRF** (hanya `sameSite=lax`). Endpoint mutasi memakai JSON sehingga risikonya rendah, tetapi tidak ada pertahanan berlapis.
6. **Proteksi halaman hanya di klien** (tanpa `middleware.ts`); halaman sempat dirender sebelum redirect. Data tetap aman karena API menolak.
7. **Konkurensi:** keunikan dijaga oleh generated columns dan unique indexes di MySQL (`uniq_slot_key`, `uniq_open_host`), aman untuk multi-instance.
8. **File DB di dalam pohon proyek** (`data/hostlive.db*`). Pastikan tidak ikut ter-commit (`.gitignore` belum diperiksa).

### 16.4 Catatan teknis proyek
- `next ^15.4.9` tetapi `eslint-config-next 16.0.8`: versi tidak selaras.
- Ada `lib/*.test.ts` namun **tidak ada test runner dan script `test`** di `package.json` (tidak ada vitest/jest). Test tidak bisa dijalankan lewat npm.
- Dependensi yang tampak tidak terpakai oleh logika: `@hookform/resolvers`, `class-variance-authority`, `motion` (belum diverifikasi ke komponen UI).
- `bun.lock` dan `package-lock.json` ada bersamaan; tentukan satu package manager.
- README masih generik.

---

## 17. Rekomendasi Berurutan (usulan)

**P0 - keamanan dan integritas**
1. Hilangkan password default dari kode: wajib set `ADMIN_PASSWORD`, tolak start bila kosong di production. Jadikan seed demo opsional lewat flag env.
2. Tambah rate limit/lockout pada login.
3. Server: validasi email di `POST /api/hosts`; batasi verifikasi massal hanya sesi utama berstatus `selesai`.
4. Tambah unique index parsial di database: `(studio_id, date, slot_start) WHERE cover_of IS NULL` dan satu sesi terbuka per `host_id`. Bungkus start/cover dalam transaksi.

**P1 - konsistensi data**
5. FK dan CHECK sudah diterapkan di `db/schema.sql` (MySQL 8). Pastikan `validation_rules.md` disinkronkan.
6. Putuskan strategi snapshot nama: tetap snapshot (dan tampilkan konsisten) atau sinkronkan saat rename.
7. Bersihkan `auth_sessions` kedaluwarsa secara berkala dan tambah indeks `expires_at`.
8. Audit untuk aksi host dan aksi sesi penting. Cegah admin menonaktifkan diri sendiri.

**P2 - arsitektur Next.js**
9. Tambah `middleware.ts` (atau pengecekan di Server Component) untuk memproteksi `/dashboard` dan `/host` sebelum render.
10. Pagination dan batas default untuk `scope=all` dan `filterSessions`.
11. Pasang test runner (misalnya Vitest) agar `lib/*.test.ts` bisa dijalankan; tambah script `test` dan jalankan di CI.
12. Selaraskan versi `next` dan `eslint-config-next`; pilih satu lockfile.
13. Arsitektur sudah siap untuk skala besar/multi-instance berkat MySQL. Pertimbangkan SSE untuk menggantikan polling.

---

## 18. Pertanyaan Terbuka

1. Apakah satu slot memang tidak boleh dipakai ulang bila host berhenti lebih awal (perilaku saat ini)?
2. Apakah `commission` seharusnya dihitung otomatis dari GMV, atau tetap input manual (label CSV "Estimasi")?
3. Apakah sesi backup boleh punya hasil sendiri (saat ini selalu kosong)?
4. Apakah host perlu melihat nama host lain yang sedang live (saat ini terlihat lewat `scope=running`)?
5. Perlukah admin memakai akun yang sama untuk live sebagai host, atau dipisah akun?
6. Apakah data demo boleh ada di production?
