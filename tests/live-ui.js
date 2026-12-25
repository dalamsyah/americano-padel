// Buka halaman GitHub Pages asli di viewport HP (hanya baca, tidak menyimpan apa pun).
const { chromium } = require('playwright');
const path = require('path');
const URL = 'https://dalamsyah.github.io/americano-padel/';

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const page = await (await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().slice(0, 120)); });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('#tab-jadwal').textContent.includes('Memuat'), null, { timeout: 30000 });
  const info = await page.evaluate(() => ({
    title: document.getElementById('title').textContent,
    cards: document.querySelectorAll('#tab-jadwal .mcard').length,
    chips: document.querySelectorAll('#chips .chip').length,
    nav: document.getElementById('nav').getBoundingClientRect().bottom,
    vh: innerHeight, vw: innerWidth,
    sw: document.documentElement.scrollWidth,
    msg: document.getElementById('msg').textContent,
  }));
  console.log(JSON.stringify(info));
  await page.screenshot({ path: path.join(__dirname, 'shots', 'live-jadwal.png') });
  await page.click('#nav button[data-tab=klasemen]');
  await page.screenshot({ path: path.join(__dirname, 'shots', 'live-klasemen.png') });
  console.log('errors:', errors.length ? errors.join(' | ') : 'none');
  await browser.close();
})();
