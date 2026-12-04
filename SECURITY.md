# Keamanan Hostlive — Checklist Deploy

Dokumen ini merangkum kontrol keamanan yang **sudah ada di kode**, pengaturan
yang **wajib dilakukan saat deploy**, dan **risiko residual** yang masih tersisa.

Terakhir diperbarui: 27 November 2026 (audit internal).

---

## 1. Kontrol yang sudah ada di aplikasi

| Area | Implementasi |
|---|---|
| Autentikasi | Session token 256-bit; **disimpan sebagai hash SHA-256** di `auth_sessions`; cookie `HttpOnly`, `SameSite=lax`, `Secure` saat `NODE_ENV=production`; TTL 7 hari; **idle timeout 8 jam** |
| 2FA admin | TOTP (RFC 6238, SHA-1, 6 digit, 30 detik) + **8 kode pemulihan sekali pakai** (disimpan sebagai hash). Login admin: password → challenge 5 menit (maks 5 percobaan) → kode → baru sesi diberikan |
| Otorisasi | Setiap route API memakai `requireUser` / `requireAdmin`; guard role juga di layout server (`/dashboard` admin-only) |
| IDOR | Sesi/host/target/studio selalu dicek kepemilikannya (uji: 403/404) |
| SQL injection | Semua nilai lewat parameter `?`; hanya nama kolom hardcoded yang diinterpolasi |
| XSS | Tidak ada `dangerouslySetInnerHTML`/`eval`; output React di-escape |
| CSRF | `SameSite=lax` + body JSON (preflight) + tanpa CORS terbuka |
| Revokasi sesi | Logout, ganti password, nonaktif, dan arsip menghapus token di server (bukan hanya cookie) |
| Rate limit login | 5 percobaan/15 menit per username + 100/15 menit global; `Retry-After` disertakan |
| Rate limit ganti password | 5 percobaan/15 menit per akun |
| Password | Minimal 12 karakter, wajib huruf + angka (bcrypt cost 10) |
| Upload | Maksimal 5 MB, hanya `.xlsx`, maksimal 20.000 baris (parser: `exceljs`) |
| CSV | Escaping kutip + proteksi formula injection (`=`, `+`, `-`, `@`) |
| Header | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP`; di produksi ditambah `HSTS` + **CSP nonce-based** (`script-src 'nonce-…' 'strict-dynamic'`) |
| Cache | Respons API `Cache-Control: no-store` |
| Audit log | Login sukses/gagal, CRUD host, ganti password, sesi, target, import, studio |

---

## 2. Wajib dilakukan sebelum/saat deploy

1. **HTTPS** — jalankan di belakang reverse proxy (nginx/Caddy) dengan sertifikat.
   HSTS & cookie `Secure` hanya aktif bila `NODE_ENV=production`.
2. **Ganti kredensial default** — `admin` dan akun demo (`sofa`) masih memakai
   password dari `.env`/seed. Wajib diganti sebelum go-live.
3. **`TRUST_PROXY=1`** — set hanya bila app berada di belakang proxy tepercaya,
   supaya rate limit memakai IP asli dari `X-Forwarded-For`. Tanpa proxy,
   biarkan kosong.
4. **Database**:
   - buat user khusus (bukan `root`), password kuat, grant hanya ke DB `hostlive`;
   - `bind-address = 127.0.0.1` di `my.ini`/`my.cnf`;
   - jangan pakai password kosong.
5. **Binding aplikasi** — `npm run dev` sudah dibatasi ke `127.0.0.1`.
   Gunakan `npm run dev:lan` hanya bila memang perlu diakses dari perangkat lain.
6. **Rahasia** — `.env` tidak boleh ikut commit (sudah masuk `.gitignore`).
   Simpan secret produksi di environment/secret manager.
7. **Backup** — backup DB terjadwal + terenkripsi; uji restore.
8. **Migrasi sesi** — peralihan ke token ter-hash membuat semua sesi lama tidak
   valid; semua user perlu login ulang sekali setelah deploy.
9. **Aktifkan 2FA untuk akun pengelola** lewat menu **Keamanan**, lalu simpan
   kode pemulihan di tempat aman (bukan di server yang sama).

Contoh environment produksi:

```env
NODE_ENV=production
TRUST_PROXY=1
DB_HOST=127.0.0.1
DB_USER=hostlive_app
DB_PASSWORD=<password-kuat>
DB_NAME=hostlive
```

---

## 3. Risiko residual (diketahui, belum ditutup)

| Risiko | Dampak | Mitigasi saat ini |
|---|---|---|
| `postcss` (transitif dari `next`) advisory high | Hanya saat build (memproses CSS milik sendiri), tidak diekspos ke user | Menunggu rilis Next 16; jangan build dari sumber CSS yang tidak dipercaya |
| `uuid` (transitif dari `exceljs`) advisory moderate | Hanya terpicu bila v3/v5/v6 dipanggil dengan `buf`; exceljs tidak memakainya begitu | Tidak ada jalur pemakaian; pantau rilis exceljs |
| Rate limit in-memory | Reset saat restart; tidak cocok multi-instance | Model deploy satu instance; pindah ke Redis bila scale-out |
| Secret TOTP tersimpan plaintext di DB | Bila DB bocor, 2FA bisa dibaca | Batasi akses DB; rotate dengan mematikan/mengaktifkan ulang 2FA |
| Login challenge disimpan di DB | Tabel kecil, dibersihkan otomatis saat kedaluwarsa (5 menit) | Tidak ada data sensitif di dalamnya |

---

## 4. Prosedur insiden

1. Nonaktifkan akun terkait (otomatis mencabut semua token).
2. Ganti password akun admin & host yang terdampak.
3. Periksa `audit_log` (aksi `auth.login`, `auth.login_failed`, `host.*`, `session.*`).
4. Bila DB dicurigai bocor: rotasi `DB_PASSWORD`, hapus semua baris `auth_sessions`.
5. Laporkan dan dokumentasikan timeline.
