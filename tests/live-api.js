// Cek API Apps Script yang ter-deploy tanpa mengubah data.
// Pakai: node live-api.js [PIN]
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const API = /var API_URL = '([^']+)'/.exec(html)[1];
const PIN = process.argv[2] || '';

async function call(fn, args) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8', Origin: 'https://dalamsyah.github.io' },
    body: JSON.stringify({ fn, args }),
    redirect: 'follow',
  });
  const text = await r.text();
  try { return { status: r.status, cors: r.headers.get('access-control-allow-origin'), body: JSON.parse(text) }; }
  catch { return { status: r.status, body: text.slice(0, 200) }; }
}

(async () => {
  let ok = true;
  const t = (name, cond, extra) => { console.log((cond ? 'OK   ' : 'FAIL ') + name + (extra ? '  -> ' + extra : '')); ok = ok && cond; };

  const s = await call('getState', []);
  const v = s.body && s.body.value;
  t('getState berhasil', s.body && s.body.ok === true, JSON.stringify(s.body).slice(0, 200));
  t('header CORS mengizinkan origin lain', s.cors === '*', s.cors);
  if (v) console.log(`     judul="${v.title}", pemain=${v.players.length}, pertandingan=${v.matches.length}, klasemen=${v.standings.length}`);

  t('getState punya field riwayat (eventId/date/venue) -> Code.gs versi baru', !!v && 'eventId' in v && 'date' in v && 'venue' in v);
  const h = await call('getHistory', []);
  t('getHistory berhasil', h.body && h.body.ok === true, h.body && h.body.message);
  if (h.body && h.body.ok) {
    console.log(`     riwayat: ${h.body.value.length} sesi`);
    if (h.body.value[0]) {
      const g = await call('getEvent', [h.body.value[0].id]);
      t('getEvent sesi terbaru berhasil', g.body.ok === true, g.body.message);
    }
  }

  const n = await call('saveScore', [2, 1, 1]);
  t('saveScore tanpa PIN ditolak', n.body.ok === false && /PIN/.test(n.body.message), n.body.message);
  const w = await call('checkPin', ['000000']);
  t('PIN salah ditolak', w.body.ok === false && /PIN salah/.test(w.body.message), w.body.message);
  if (PIN) {
    const c = await call('checkPin', [PIN]);
    t('PIN benar diterima', c.body.ok === true, c.body.message);
  }
  const u = await call('writeSchedule_', []);
  t('fungsi di luar whitelist ditolak', u.body.ok === false, u.body.message);
  process.exit(ok ? 0 : 1);
})();
