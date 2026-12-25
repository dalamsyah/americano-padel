// Tes UI Index.html dengan Playwright (viewport HP). Server = Code.gs asli di atas spreadsheet palsu.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { createEnv } = require('./fake-sheets');

const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PAGE_URL = 'https://tester.github.io/americano-padel/';
const API = 'https://script.google.com/macros/s/TEST/exec';

let pass = 0, failed = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  OK   ' + name); }
  else { failed++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}

(async () => {
  const env = createEnv();
  // Opsional: CHROME_PATH untuk memakai browser yang sudah ada jika build Playwright tidak cocok.
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let pinAnswer = '1234';
  page.on('dialog', (d) => (d.type() === 'prompt' ? d.accept(pinAnswer) : d.accept()));

  // Halaman disajikan seperti di GitHub Pages; API Apps Script diarahkan ke doPost() asli.
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
    .replace(/var API_URL = '[^']*'/, `var API_URL = '${API}'`);
  check('placeholder API_URL ada di index.html', html.includes(API));
  await page.route(PAGE_URL, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  await page.route(API, async (r) => {
    const req = r.request();
    if (req.method() !== 'POST') return r.fulfill({ status: 405, body: '' });
    if (!/^text\/plain/.test(req.headers()['content-type'] || '')) return r.fulfill({ status: 415, body: '' });
    const out = env.ctx.doPost({ postData: { contents: req.postData() } });
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: out.getContent() });
  });

  const shot = (n) => page.screenshot({ path: path.join(SHOTS, n + '.png') });

  // 1. Kondisi awal
  console.log('1. Awal');
  await page.goto(PAGE_URL);
  await page.waitForSelector('#tab-jadwal .empty');
  check('tampil pesan "Belum ada jadwal"', (await page.textContent('#tab-jadwal')).includes('Belum ada jadwal'));
  await shot('01-kosong');

  // 2. Setup pemain + generate
  console.log('2. Setup & generate');
  await page.click('#nav button[data-tab=setup]');
  const names = ['Andi', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fajar', 'Gita', 'Hadi', 'Indra', 'Joko'];
  await page.fill('#f-title', 'Turnamen Uji');
  check('tanggal default terisi', /^\d{4}-\d{2}-\d{2}$/.test(await page.inputValue('#f-date')), await page.inputValue('#f-date'));
  await page.fill('#f-date', '2026-12-08');
  await page.fill('#f-venue', 'Padel ABC');
  await page.fill('#f-courts', '2');
  await page.fill('#f-rounds', '4');
  await page.fill('#f-players', names.join('\n'));
  check('penghitung pemain', (await page.textContent('#f-count')).includes('10 pemain'), await page.textContent('#f-count'));
  await shot('02-setup');
  await page.click('#btn-gen');
  await page.waitForSelector('#chips .chip');
  check('judul berubah', (await page.textContent('#title')) === 'Turnamen Uji');
  check('4 chip ronde', (await page.$$('#chips .chip')).length === 4);
  check('2 kartu pertandingan ronde 1', (await page.$$('#tab-jadwal .mcard')).length === 2);
  check('info istirahat tampil (10 pemain, 2 lapangan)', !!(await page.$('#tab-jadwal .rest')));
  check('tab jadwal aktif setelah generate', !(await page.isHidden('#tab-jadwal')));
  await shot('03-jadwal');

  // 2b. Validasi jadwal dari sheet asli
  const jd = env.ss.getSheetByName('Jadwal');
  const rows = jd.getRange(2, 1, jd.getLastRow() - 1, 9).getValues();
  check('8 baris jadwal (4 ronde x 2 lapangan)', rows.length === 8, rows.length);
  let noDup = true; const partner = {}; const played = {}; const rest = {};
  names.forEach((n) => { played[n] = 0; rest[n] = 0; });
  for (let r = 1; r <= 4; r++) {
    const seen = new Set();
    rows.filter((x) => x[0] === r).forEach((x) => {
      [x[2], x[3], x[6], x[7]].forEach((n) => { if (seen.has(n)) noDup = false; seen.add(n); played[n]++; });
      [[x[2], x[3]], [x[6], x[7]]].forEach((p) => { const k = p.slice().sort().join('|'); partner[k] = (partner[k] || 0) + 1; });
    });
  }
  check('tidak ada pemain ganda dalam satu ronde', noDup);
  const pc = Object.values(played);
  check('jumlah main merata (selisih <= 1)', Math.max(...pc) - Math.min(...pc) <= 1, JSON.stringify(played));
  check('tidak ada pasangan yang sama berulang', Math.max(...Object.values(partner)) === 1, JSON.stringify(partner));

  // 3. Input skor lewat layar penuh
  console.log('3. Input skor');
  await page.click('#tab-jadwal .mcard >> nth=0');
  check('layar skor terbuka', await page.isVisible('#scorer'));
  await shot('04-scorer-kosong');
  for (let i = 0; i < 12; i++) await page.tap('#va');
  for (let i = 0; i < 10; i++) await page.tap('#plb');
  await page.tap('#mb');
  check('skor A = 12', (await page.textContent('#va')) === '12');
  check('skor B = 9 setelah minus', (await page.textContent('#vb')) === '9', await page.textContent('#vb'));
  await page.tap('#plb');
  await shot('05-scorer-isi');
  await page.click('#sc-save');
  await page.waitForSelector('#scorer:not(.open)', { state: 'attached' });
  check('layar skor tertutup', !(await page.isVisible('#scorer')));
  const first = page.locator('#tab-jadwal .mcard').nth(0);
  check('kartu menampilkan 12 : 10', (await first.locator('.mscore').textContent()).trim() === '12 : 10');
  check('badge Selesai', (await first.locator('.badge').textContent()) === 'Selesai');
  check('skor tertulis di sheet', rowScore(env) === '12,10', rowScore(env));
  await shot('06-jadwal-skor');

  // 4. Lapangan 2 seri + klasemen
  await page.click('#tab-jadwal .mcard >> nth=1');
  for (let i = 0; i < 5; i++) { await page.tap('#va'); await page.tap('#vb'); }
  await page.click('#sc-save');
  await page.waitForSelector('#scorer:not(.open)', { state: 'attached' });
  await page.waitForFunction(() => document.querySelector('#chips .chip.done'));
  check('chip ronde 1 bertanda selesai', !!(await page.$('#chips .chip.done')));

  console.log('4. Klasemen');
  await page.click('#nav button[data-tab=klasemen]');
  const ranks = await page.$$('#tab-klasemen .rank');
  check('10 baris klasemen', ranks.length === 10, ranks.length);
  const top = await ranks[0].textContent();
  check('juara 1 punya 12 poin', top.includes('12') , top);
  const pts = await page.$$eval('#tab-klasemen .rank .pt b', (e) => e.map((x) => +x.textContent));
  check('klasemen terurut turun', pts.every((v, i) => i === 0 || pts[i - 1] >= v), pts.join(','));
  check('total poin = 2*12 + 2*10 + 4*5 = 64', pts.reduce((a, b) => a + b, 0) === 64, pts.reduce((a, b) => a + b, 0));
  await shot('07-klasemen');

  // 5. Ganti ronde
  console.log('5. Navigasi ronde');
  await page.click('#nav button[data-tab=jadwal]');
  check('ronde otomatis ke 2 tidak dipaksa (tetap 1)', (await page.textContent('#tab-jadwal .section-title h2')) === 'Ronde 1');
  await page.click('#chips .chip >> nth=2');
  check('chip ronde 3 -> judul Ronde 3', (await page.textContent('#tab-jadwal .section-title h2')) === 'Ronde 3');
  await page.click('#tab-jadwal .two button >> nth=1');
  check('tombol berikutnya -> Ronde 4', (await page.textContent('#tab-jadwal .section-title h2')) === 'Ronde 4');
  check('tombol berikutnya nonaktif di ronde terakhir', await page.isDisabled('#tab-jadwal .two button >> nth=1'));
  // swipe kiri/kanan
  await page.evaluate(() => {
    const t = (type, x) => document.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: [{ clientX: x, clientY: 300 }], changedTouches: [{ clientX: x, clientY: 300 }] }));
    t('touchstart', 100); t('touchend', 300);
  });
  check('swipe kanan -> Ronde 3', (await page.textContent('#tab-jadwal .section-title h2')) === 'Ronde 3');

  // 6. Hapus skor
  console.log('6. Hapus skor');
  await page.click('#chips .chip >> nth=0');
  await page.click('#tab-jadwal .mcard >> nth=1');
  await page.click('#sc-clear');
  await page.waitForSelector('#scorer:not(.open)', { state: 'attached' });
  check('skor dihapus dari sheet', rowScore(env, 3) === ',', rowScore(env, 3));
  check('kartu kembali "VS"', (await page.locator('#tab-jadwal .mcard').nth(1).locator('.mscore').textContent()).trim() === 'VS');

  // 7. Papan skor
  console.log('7. Papan skor');
  await page.click('#btn-tv');
  check('papan skor terbuka', await page.isVisible('#tv'));
  check('papan skor menampilkan klasemen', (await page.$$('#tv .tv-row')).length === 10);
  check('papan skor menampilkan ronde', (await page.textContent('#tv-round')).startsWith('R'));
  await shot('08-papan-portrait');
  await page.setViewportSize({ width: 844, height: 390 });
  await shot('09-papan-landscape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click('#tv-close');
  check('papan skor tertutup', !(await page.isVisible('#tv')));

  // 8. Validasi error (nama kembar)
  console.log('8. Validasi');
  await page.click('#nav button[data-tab=setup]');
  await page.fill('#f-players', 'Andi\nandi\nBudi\nCitra');
  await page.click('#btn-save');
  await page.waitForFunction(() => /Gagal/.test(document.getElementById('msg').textContent), null, { timeout: 5000 }).catch(() => {});
  check('toast error nama kembar', (await page.textContent('#msg')).includes('duplikat'), await page.textContent('#msg'));
  await shot('10-error');

  // 8b. PIN salah ditolak dan tidak mengubah data
  console.log('8b. PIN');
  await page.evaluate(() => localStorage.removeItem('americano_pin'));
  pinAnswer = '0000';
  await page.click('#nav button[data-tab=jadwal]');
  const before = rowScore(env);
  await page.click('#tab-jadwal .mcard >> nth=0');
  await page.tap('#va');
  await page.click('#sc-save');
  await page.waitForFunction(() => /PIN salah/.test(document.getElementById('msg').textContent));
  check('PIN salah -> pesan error', true);
  check('PIN salah -> skor di sheet tidak berubah', rowScore(env) === before, rowScore(env));
  check('PIN salah dihapus dari localStorage', (await page.evaluate(() => localStorage.getItem('americano_pin'))) === null);
  pinAnswer = '1234';
  await page.click('#sc-save');
  await page.waitForSelector('#scorer:not(.open)', { state: 'attached' });
  check('PIN benar -> skor tersimpan (13)', rowScore(env).startsWith('13,'), rowScore(env));
  const direct = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify({ fn: 'saveScore', args: [2, 1, 1] }) } }).getContent());
  check('API tanpa PIN ditolak', direct.ok === false && /PIN/.test(direct.message), JSON.stringify(direct));
  const unknown = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify({ fn: 'writeSchedule_', args: [] }) } }).getContent());
  check('API menolak fungsi di luar whitelist', unknown.ok === false, JSON.stringify(unknown));

  // 9. Overflow horizontal
  console.log('9. Layout');
  // 10. Riwayat
  console.log('10. Riwayat');
  const events = () => env.ss.getSheetByName('Riwayat').getRange(2, 1, Math.max(1, env.ss.getSheetByName('Riwayat').getLastRow() - 1), 11).getValues().filter((r) => r[0] !== '');
  const countRows = (sheet, id) => { const sh = env.ss.getSheetByName(sheet); return sh.getLastRow() < 2 ? 0 : sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().filter((r) => r[0] === id).length; };
  let ev = events();
  check('sesi 1 tersimpan otomatis di Riwayat', ev.length === 1, ev.length);
  const id1 = ev[0][0];
  check('sesi 1: tanggal 2026-12-08, lokasi Padel ABC', ev[0][1] === '2026-12-08' && ev[0][2] === 'Padel ABC', ev[0].slice(0, 3).join('|'));
  check('sesi 1: 8 pertandingan tersalin', countRows('Riwayat Pertandingan', id1) === 8);
  check('sesi 1: 10 baris klasemen tersalin', countRows('Riwayat Klasemen', id1) === 10);
  check('subtitle header tampil tanggal & lokasi', (await page.textContent('#subtitle')).includes('8 Des 2026') && (await page.textContent('#subtitle')).includes('Padel ABC'), await page.textContent('#subtitle'));

  // Sesi 2: tanggal & lokasi lain
  await page.click('#nav button[data-tab=setup]');
  await page.fill('#f-players', names.join('\n'));
  await page.fill('#f-date', '2026-12-15');
  await page.fill('#f-venue', 'Padel XYZ');
  await page.click('#btn-gen');
  await page.waitForFunction(() => document.getElementById('subtitle').textContent.includes('Padel XYZ'));
  ev = events();
  const e1 = ev.find((r) => r[0] === id1), e2 = ev.find((r) => r[0] !== id1);
  check('ada 2 sesi di Riwayat', ev.length === 2, ev.length);
  check('sesi 1 tetap 8 Des / Padel ABC', e1 && e1[1] === '2026-12-08' && e1[2] === 'Padel ABC', e1 && e1.slice(0, 3).join('|'));
  check('sesi 1 skornya tetap ada', e1 && e1[7] >= 1, e1 && e1[7]);
  check('sesi 2: 15 Des / Padel XYZ, belum ada skor', e2 && e2[1] === '2026-12-15' && e2[2] === 'Padel XYZ' && e2[7] === 0, e2 && e2.join('|'));
  check('jadwal sesi 2 kosong skornya', !(await page.$('#tab-jadwal .badge.ok')));

  // Buat ulang sesi 2 tanpa skor -> sesi kosong lama dibuang, tidak menumpuk
  await page.click('#nav button[data-tab=setup]');
  await Promise.all([page.waitForResponse(API), page.click('#btn-gen')]);
  await page.waitForTimeout(300);
  check('generate ulang tanpa skor tidak menambah sesi', events().length === 2, events().length);

  // UI riwayat
  await page.click('#nav button[data-tab=riwayat]');
  await page.waitForSelector('#tab-riwayat .ev');
  const cards = await page.$$('#tab-riwayat .ev');
  check('2 kartu riwayat', cards.length === 2, cards.length);
  check('kartu teratas = sesi terbaru (15 Des), badge Berjalan', (await cards[0].textContent()).includes('15 Des 2026') && (await cards[0].textContent()).includes('Berjalan'), await cards[0].textContent());
  await shot('11-riwayat');
  await page.fill('#tab-riwayat .search', 'abc');
  check('cari "abc" -> 1 kartu', (await page.$$('#tab-riwayat .ev')).length === 1);
  await page.click('#tab-riwayat .ev');
  await page.waitForSelector('#tab-riwayat .rank');
  check('detail: lokasi Padel ABC', (await page.textContent('#tab-riwayat .ev-head')).includes('Padel ABC'));
  check('detail: 10 baris klasemen', (await page.$$('#tab-riwayat .rank')).length === 10);
  await shot('12-riwayat-detail');
  await page.click('#tab-riwayat .seg button >> nth=1');
  check('detail: 8 pertandingan', (await page.$$('#tab-riwayat .hm')).length === 8);
  check('detail: skor 13 : 10 tersimpan', (await page.textContent('#tab-riwayat')).includes('13 : 10'));
  await shot('13-riwayat-pertandingan');
  check('sesi lama bisa dihapus (tombol ada)', !!(await page.$('#tab-riwayat .btn.danger')));
  await page.click('#tab-riwayat .btn.danger');
  await page.waitForFunction(() => !document.querySelector('#tab-riwayat .ev-head'));
  check('hapus: sisa 1 sesi', events().length === 1, events().length);
  check('hapus: baris pertandingan & klasemen ikut terhapus', countRows('Riwayat Pertandingan', id1) === 0 && countRows('Riwayat Klasemen', id1) === 0);
  await page.fill('#tab-riwayat .search', '');
  await page.click('#tab-riwayat .ev');
  await page.waitForSelector('#tab-riwayat .ev-head');
  check('sesi berjalan tidak bisa dihapus (tombol tidak ada)', !(await page.$('#tab-riwayat .btn.danger')));
  const curId = String(env.ss.getSheetByName('Pengaturan').getRange('B6').getValue());
  const delCur = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify({ fn: 'deleteEvent', args: [curId, '1234'] }) } }).getContent());
  check('API menolak hapus sesi berjalan', delCur.ok === false, JSON.stringify(delCur));
  await page.click('#tab-riwayat .back');

  for (const tab of ['jadwal', 'klasemen', 'riwayat', 'setup']) {
    await page.click(`#nav button[data-tab=${tab}]`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check(`tidak ada scroll horizontal di tab ${tab}`, !over);
  }

  check('tidak ada error JS di console', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(`\nHasil: ${pass} lulus, ${failed} gagal. Screenshot di ${SHOTS}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });

function rowScore(env, row) {
  const jd = env.ss.getSheetByName('Jadwal');
  return jd.getRange(row || 2, 5, 1, 2).getValues()[0].join(',');
}
