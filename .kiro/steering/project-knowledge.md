---
inclusion: always
---

# Pengetahuan project: Americano Padel

Aplikasi turnamen padel format Americano: jadwal rotasi pasangan, input skor dari HP,
klasemen, papan skor, dan riwayat sesi (tanggal + lokasi). Bahasa UI dan komunikasi: Bahasa Indonesia.

## Arsitektur

```
HP (browser) -> https://dalamsyah.github.io/americano-padel/  (index.html, GitHub Pages)
             -> fetch POST ke Apps Script /exec (doPost, JSON)
             -> Google Sheets (data)
```

- Repo: `git@github.com:dalamsyah/americano-padel.git`, branch `main`, Pages dari `main` / root.
- Spreadsheet: `1ORMYTrFXeV4dgCOKr6oxgdjqPcu8SIwiXQEvnpwPQgM`.
- API: URL `/exec` ada di `index.html` (`var API_URL`). URL tetap sama selama deploy pakai
  *Manage deployments → New version* (bukan *New deployment*).
- `index.html` juga bisa jalan di HtmlService (`doGet` → file `Index` di Apps Script); di sana
  `google.script.run` asli dipakai. Di GitHub Pages, `makeRunner()` membuat pengganti berbasis `fetch`
  dengan API yang sama (`withSuccessHandler`, `withFailureHandler`).
- Nama file di repo: `index.html` (huruf kecil, wajib untuk GitHub Pages). Windows tidak membedakan
  huruf besar/kecil, jadi editor bisa menampilkan `Index.html`; itu file yang sama.

## File

| File | Isi |
|---|---|
| `Code.gs` | Semua logika server: jadwal, klasemen, riwayat, API, PIN, lock |
| `index.html` | Seluruh UI (CSS + JS dalam satu file, tanpa build/framework) |
| `appsscript.json` | Manifest, timezone `Asia/Jakarta`, runtime V8 |
| `tests/fake-sheets.js` | Spreadsheet palsu di memori + stub `Utilities`, `Session`, `PropertiesService` (PIN tes `1234`), `LockService`, `ContentService`. Menjalankan `Code.gs` asli via `vm` |
| `tests/ui.test.js` | Tes Playwright end-to-end; halaman disajikan seolah dari github.io, API diarahkan ke `doPost()` asli |
| `tests/live-api.js` | Cek API live, read-only |
| `tests/live-ui.js` | Buka GitHub Pages live di viewport HP, read-only, screenshot |

Jika menambah layanan Apps Script baru di `Code.gs` (mis. `CacheService`, `MailApp`), tambahkan stub-nya di
`tests/fake-sheets.js`. Jika memakai method Range/Sheet baru, tambahkan juga di kelas `Range`/`Sheet` palsu.

## Struktur sheet

- `Pengaturan`: B1 nama turnamen, B2 lapangan, B3 ronde, B4 tanggal (teks `YYYY-MM-DD`), B5 lokasi, B6 Event ID.
- `Pemain`: kolom A mulai baris 2, nama unik (tidak peka huruf besar/kecil).
- `Jadwal`: Ronde, Lapangan, A1, A2, Skor A, Skor B, B1, B2, Istirahat (istirahat hanya di baris lapangan 1).
- `Klasemen`: ditulis ulang oleh `updateKlasemen()`.
- `Riwayat` (1 baris/sesi), `Riwayat Pertandingan`, `Riwayat Klasemen`: kolom pertama = Event ID.

Klasemen: urut total poin, lalu selisih, lalu jumlah menang.
Baris klasemen di API: `[peringkat, nama, main, menang, seri, kalah, poin, poinLawan, selisih]`.

## API (`doPost`, body `{"fn": "...", "args": [...]}`)

Whitelist di `API_FUNCTIONS`. Fungsi di luar daftar ditolak.

| fn | PIN | Keterangan |
|---|---|---|
| `getState` | - | Pengaturan, pemain, jadwal, klasemen (tidak menulis sheet) |
| `getHistory`, `getEvent(id)` | - | Riwayat |
| `checkPin(pin)` | ya | Validasi PIN |
| `saveSetup(data, pin)` | ya | Simpan pengaturan sesi berjalan + sinkron riwayat |
| `generateFromWeb(data, pin)` | ya | Simpan sesi lama ke riwayat, lalu mulai sesi baru |
| `saveScore(row, sa, sb, pin)` | ya | Skor kosong = hapus skor |
| `deleteEvent(id, pin)` | ya | Tidak boleh untuk sesi berjalan |

Fungsi yang menulis wajib: `requirePin_(pin)` lalu `withLock_(...)`.
Respons: `{ok:true, value}` atau `{ok:false, message}`. PIN ada di Script properties key `PIN`, tidak di repo.
Fungsi baru yang dipanggil dari UI harus ditambahkan di **dua** tempat: `API_FUNCTIONS` (Code.gs) dan
daftar nama di `makeRunner()` (index.html).

## Pelajaran yang sudah terjadi (jangan diulang)

1. **HtmlService tidak penuh layar di HP.** Web app Apps Script tampil dalam iframe bersarang milik Google;
   ukurannya tidak bisa diatur CSS kita. Karena itu frontend dipindah ke GitHub Pages. Jangan kembali ke HtmlService untuk UI utama.
2. **CORS Apps Script.** Kirim `fetch` dengan `Content-Type: text/plain;charset=utf-8` (bukan `application/json`),
   supaya tidak ada preflight OPTIONS yang tidak didukung Apps Script. Tes memaksa ini (415 jika bukan text/plain).
3. **Deploy lupa diperbarui.** Gejala: respons HTML "Fungsi skrip tidak ditemukan: doPost" atau fungsi baru tidak dikenal.
   Penyebab: `Code.gs` belum ditimpa atau belum *New version*. Cek dengan `tests/live-api.js`.
4. **Playwright minta build browser yang tidak ada** (`chromium_headless_shell-1260`). Jangan download;
   pakai `CHROME_PATH` ke `chromium-1208\chrome-win64\chrome.exe` yang sudah terpasang.
5. **Nama variabel global bentrok dengan `window`.** `var history` di skrip global tidak bisa diisi
   (bentrok `window.history`). Hindari nama: `history`, `name`, `status`, `location`, `top`, `parent`, `length`, `event`.
6. **Sheets mengubah teks tanggal jadi Date.** Simpan tanggal dengan `setNumberFormat('@')` dan baca lewat `dateStr_()`.
   Jangan kirim objek Date ke klien.
7. **Urutan sinkron riwayat.** `syncHistory_()` harus dipanggil **sebelum** pengaturan (tanggal/lokasi) diubah
   saat membuat sesi baru; kalau tidak, sesi lama ikut berganti tanggal. `startNewEvent_()` sengaja tidak sync di awal.
8. **Viewport.** `index.html` harus punya `<meta name="viewport">` sendiri; tanpa itu tampilan HP kecil/sempit.
9. **Toast menutupi layar skor.** Sembunyikan toast saat membuka overlay layar penuh.
10. **Screenshot basi.** Setelah tes ulang, baca ulang file PNG; jangan menyimpulkan dari gambar lama.
11. **iOS zoom otomatis** saat fokus input jika font < 16px. Input di form harus `font-size: 16px`.
12. **Akun Workspace** (`bsa-logistics`) bisa membatasi akses web app "Anyone". Jika API butuh login, itu penyebabnya.

## Konvensi kode

- `Code.gs`: ES5-gaya (`var`, `function`), runtime V8. Fungsi internal diakhiri `_` (tidak bisa dipanggil dari `google.script.run`).
- `index.html`: JS vanilla tanpa library. Buat elemen dengan helper `el(tag, cls, text)` (pakai `textContent`,
  jangan `innerHTML` untuk data user, untuk mencegah XSS).
- Mobile-first: target sentuh minimal ~44px, navigasi bawah, `env(safe-area-inset-*)`.
- Teks UI singkat supaya tidak terpotong di layar 375px.
