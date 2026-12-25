---
inclusion: always
---

# Aturan wajib: setiap fitur/perubahan harus dites sebelum dilaporkan selesai

Tujuan: user tidak perlu bolak-balik melaporkan bug yang sebenarnya bisa ditemukan oleh tes.

## Alur kerja (wajib, berurutan)

1. **Pahami dulu** kode yang akan diubah (`Code.gs`, `index.html`, `tests/`). Baca juga `project-knowledge.md`.
2. **Implementasi** perubahan.
3. **Tambah/ubah tes** di `tests/ui.test.js` untuk perilaku baru:
   - Cek hasil di UI (Playwright, viewport HP 390x844, `isMobile`, `hasTouch`).
   - Cek hasil di data sheet palsu (`env.ss.getSheetByName(...)`), bukan hanya UI.
   - Cek jalur gagal: PIN salah, input tidak valid, data kosong.
4. **Jalankan seluruh tes** (bukan hanya tes baru):
   ```powershell
   cd tests
   $env:CHROME_PATH = "$env:LOCALAPPDATA\ms-playwright\chromium-1208\chrome-win64\chrome.exe"
   node ui.test.js
   ```
   Harus `0 gagal` dan `tidak ada error JS di console`. Jika gagal, perbaiki lalu ulangi langkah 4.
5. **Lihat screenshot** di `tests/shots/` untuk layar yang berubah (baca file PNG-nya, jangan hanya percaya hasil tes). Cek: teks terpotong, tombol dua baris, elemen tertutup toast/nav, scroll horizontal.
6. **Commit & push** hanya setelah langkah 4 dan 5 lolos.
7. **Jika `Code.gs` berubah**: beri tahu user untuk menimpa `Code.gs` di Apps Script lalu
   *Deploy → Manage deployments → Edit → Version: New version*. Setelah user konfirmasi, jalankan
   `node tests/live-api.js <PIN>` (read-only) untuk memastikan API live sudah versi baru.
8. **Jika `index.html` berubah**: setelah push, tunggu GitHub Pages update lalu jalankan
   `node tests/live-ui.js` (read-only) dan lihat `tests/shots/live-*.png`.

## Larangan

- Jangan melaporkan "selesai" hanya karena kode tidak error / syntax lolos.
- Jangan menulis/mengubah data di spreadsheet asli saat tes. Tes live hanya boleh memanggil
  `getState`, `getHistory`, `getEvent`, `checkPin`, dan panggilan yang pasti ditolak (tanpa PIN / fungsi asing).
- Jangan menghapus atau melemahkan tes lama supaya lulus. Jika perilaku memang berubah, ubah tesnya dan jelaskan.
- Jangan menulis PIN asli ke file di repo.

## Laporan ke user

Sebutkan: jumlah tes lulus/gagal, apa yang dites, apa yang **belum** bisa dites (mis. HP asli,
iPhone Safari, deploy Apps Script), dan langkah yang harus user lakukan.
