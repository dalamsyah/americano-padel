# Americano Padel

Aplikasi turnamen Americano padel: jadwal rotasi pasangan, input skor dari HP, klasemen, dan papan skor.

- **Frontend**: `index.html` (GitHub Pages)
- **Backend + data**: `Code.gs` (Google Apps Script yang terikat ke Google Sheets)

## 1. Pasang backend (Apps Script)

1. Buka spreadsheet, pilih **Extensions → Apps Script**.
2. Salin isi `Code.gs` ke file `Code.gs` di editor.
3. (Opsional) Buat file HTML bernama `Index`, isi dengan `index.html`, supaya web app juga bisa dibuka langsung dari URL Apps Script.
4. **Project Settings → Script properties → Add property**: key `PIN`, value PIN panitia. Tanpa PIN semua perubahan data ditolak.
5. Jalankan `setupSheets` sekali dari editor dan setujui izin akses.
6. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone** (wajib, supaya GitHub Pages bisa memanggil API tanpa login)
7. Salin URL yang berakhiran `/exec`.

Setiap kali `Code.gs` berubah: **Deploy → Manage deployments → Edit → Version: New version**. URL tetap sama.

## 2. Pasang frontend (GitHub Pages)

1. Di `index.html`, isi `API_URL` dengan URL `/exec`, lalu commit dan push.
2. Di GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)`**.
3. Buka `https://<username>.github.io/americano-padel/`.

## Riwayat sesi

- Setiap sesi main punya **tanggal** dan **lokasi** (tab Pemain).
- Sesi yang sedang berjalan otomatis disalin ke sheet `Riwayat`, `Riwayat Pertandingan`, dan `Riwayat Klasemen` setiap kali skor atau pengaturan disimpan.
- **Buat jadwal baru** memulai sesi baru. Sesi lama tetap ada di riwayat. Sesi yang belum punya skor sama sekali dibuang supaya tidak menumpuk.
- Tab **Riwayat** menampilkan semua sesi (bisa dicari), detail klasemen, dan semua pertandingan per ronde. Sesi lama bisa dihapus dengan PIN. Sesi yang sedang berjalan tidak bisa dihapus.

## Keamanan

- Membaca jadwal dan klasemen terbuka untuk siapa pun yang tahu URL.
- Menyimpan skor, pemain, dan membuat jadwal butuh PIN. PIN dicek di server dan disimpan di `localStorage` HP panitia setelah diisi sekali.
- PIN tidak disimpan di repo. Ganti di Script properties kapan saja.

## Tes

```powershell
cd tests
npm install
node ui.test.js
```

Tes menjalankan `Code.gs` asli di atas spreadsheet palsu (`tests/fake-sheets.js`) dan `index.html` di Chromium dengan viewport HP. Jika versi browser Playwright tidak cocok, set `CHROME_PATH` ke `chrome.exe` yang ada.
