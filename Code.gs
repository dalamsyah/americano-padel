/**
 * Americano Padel - Google Apps Script (container-bound ke Google Sheets)
 *
 * Sheet:
 *  - Pengaturan : nama turnamen, jumlah lapangan, jumlah ronde
 *  - Pemain     : daftar nama pemain (kolom A, mulai baris 2, nama harus unik)
 *  - Jadwal     : jadwal rotasi pasangan + input skor
 *  - Klasemen   : peringkat otomatis (update saat skor diisi)
 *  - Riwayat, Riwayat Pertandingan, Riwayat Klasemen :
 *      arsip semua sesi main (tanggal + lokasi). Sesi berjalan disinkronkan otomatis
 *      setiap kali skor/pengaturan disimpan, jadi sesi lama tetap ada saat jadwal baru dibuat.
 */

var SH_SET = 'Pengaturan';
var SH_PLAYER = 'Pemain';
var SH_JADWAL = 'Jadwal';
var SH_KLASEMEN = 'Klasemen';
var SH_EVENT = 'Riwayat';
var SH_HMATCH = 'Riwayat Pertandingan';
var SH_HRANK = 'Riwayat Klasemen';

var EVENT_HEADER = ['ID', 'Tanggal', 'Lokasi', 'Nama turnamen', 'Lapangan', 'Ronde', 'Pemain',
                    'Pertandingan selesai', 'Total pertandingan', 'Juara', 'Diperbarui'];
var HMATCH_HEADER = ['Event ID', 'Ronde', 'Lapangan', 'Tim A - Pemain 1', 'Tim A - Pemain 2', 'Skor A', 'Skor B',
                     'Tim B - Pemain 1', 'Tim B - Pemain 2', 'Istirahat'];
var HRANK_HEADER = ['Event ID', 'Peringkat', 'Nama', 'Main', 'Menang', 'Seri', 'Kalah', 'Total Poin', 'Poin Lawan', 'Selisih'];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Americano Padel')
    .addItem('1. Setup sheet', 'setupSheets')
    .addItem('2. Generate jadwal', 'generateSchedule')
    .addItem('3. Refresh klasemen', 'updateKlasemen')
    .addToUi();
}

/** Update klasemen otomatis saat skor di sheet Jadwal diubah. */
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet();
  if (sh.getName() === SH_JADWAL && e.range.getColumn() >= 5 && e.range.getColumn() <= 6) {
    updateKlasemen();
    syncHistory_();
  }
}

function setupSheets() {
  ensureSheets_();
  SpreadsheetApp.getUi().alert(
    'Setup selesai.\nIsi daftar nama di sheet "Pemain" (min. 4 nama) dan atur lapangan/ronde di "Pengaturan", lalu pilih menu "2. Generate jadwal".'
  );
}

function ensureSheets_() {
  var ss = SpreadsheetApp.getActive();

  var set = ss.getSheetByName(SH_SET) || ss.insertSheet(SH_SET);
  if (set.getLastRow() === 0) {
    set.getRange('A1:B3').setValues([
      ['Nama turnamen', 'Americano Padel'],
      ['Jumlah lapangan', 2],
      ['Jumlah ronde', 8]
    ]);
    set.getRange('A1:A3').setFontWeight('bold');
    set.setColumnWidth(1, 160);
    set.setColumnWidth(2, 200);
  }
  if (!set.getRange('A4').getValue()) {
    set.getRange('A4:A6').setValues([['Tanggal'], ['Lokasi / venue'], ['Event ID (otomatis)']]).setFontWeight('bold');
    if (!set.getRange('B4').getValue()) set.getRange('B4').setNumberFormat('@').setValue(today_());
  }

  sheetWithHeader_(SH_EVENT, EVENT_HEADER);
  sheetWithHeader_(SH_HMATCH, HMATCH_HEADER);
  sheetWithHeader_(SH_HRANK, HRANK_HEADER);

  var pl = ss.getSheetByName(SH_PLAYER) || ss.insertSheet(SH_PLAYER);
  if (pl.getLastRow() === 0) {
    pl.getRange('A1').setValue('Nama pemain').setFontWeight('bold');
    pl.setColumnWidth(1, 200);
  }

  ss.getSheetByName(SH_JADWAL) || ss.insertSheet(SH_JADWAL);
  ss.getSheetByName(SH_KLASEMEN) || ss.insertSheet(SH_KLASEMEN);

  // Hapus sheet default kosong jika ada
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Sheet 1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
}

function readSettings_() {
  var ss = SpreadsheetApp.getActive();
  var set = ss.getSheetByName(SH_SET);
  var pl = ss.getSheetByName(SH_PLAYER);
  if (!set || !pl) throw new Error('Jalankan "1. Setup sheet" dulu.');

  var courts = parseInt(set.getRange('B2').getValue(), 10);
  var rounds = parseInt(set.getRange('B3').getValue(), 10);
  var title = String(set.getRange('B1').getValue() || 'Americano Padel');

  var names = [];
  if (pl.getLastRow() > 1) {
    pl.getRange(2, 1, pl.getLastRow() - 1, 1).getValues().forEach(function (r) {
      var n = String(r[0]).trim();
      if (n) names.push(n);
    });
  }
  var uniq = {};
  names.forEach(function (n) {
    if (uniq[n.toLowerCase()]) throw new Error('Nama pemain duplikat: ' + n);
    uniq[n.toLowerCase()] = true;
  });

  if (names.length < 4) throw new Error('Minimal 4 pemain.');
  if (!(courts >= 1)) throw new Error('Jumlah lapangan tidak valid.');
  if (!(rounds >= 1)) throw new Error('Jumlah ronde tidak valid.');

  courts = Math.min(courts, Math.floor(names.length / 4));
  return { title: title, courts: courts, rounds: rounds, players: names };
}

function generateSchedule() {
  var ui = SpreadsheetApp.getUi();
  var cfg;
  try {
    cfg = readSettings_();
  } catch (err) {
    ui.alert(err.message);
    return;
  }

  var ss = SpreadsheetApp.getActive();
  var jd = ss.getSheetByName(SH_JADWAL);
  if (jd.getLastRow() > 1) {
    var ok = ui.alert('Jadwal sekarang disimpan ke Riwayat lalu diganti jadwal baru. Lanjut?', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
  }

  ensureSheets_();
  syncHistory_();
  startNewEvent_(cfg);
  ss.setActiveSheet(jd);
}

/**
 * Mulai sesi baru: sesi lama disimpan dulu ke riwayat (atau dibuang kalau belum ada skor),
 * lalu jadwal baru dibuat dengan Event ID baru.
 */
// Pemanggil wajib menjalankan syncHistory_() sebelum mengubah pengaturan (tanggal/lokasi),
// supaya sesi lama tersimpan dengan data aslinya.
function startNewEvent_(cfg) {
  var set = SpreadsheetApp.getActive().getSheetByName(SH_SET);
  var oldId = String(set.getRange('B6').getValue() || '');
  if (oldId && countScored_() === 0) removeEvent_(oldId);
  set.getRange('B6').setValue(newEventId_());
  writeSchedule_(cfg);
  syncHistory_();
}

function writeSchedule_(cfg) {
  var ss = SpreadsheetApp.getActive();
  var jd = ss.getSheetByName(SH_JADWAL) || ss.insertSheet(SH_JADWAL);
  var rounds = buildRounds_(cfg.players.length, cfg.courts, cfg.rounds);

  var rows = [];
  rounds.forEach(function (rd, i) {
    var rest = rd.rest.map(function (p) { return cfg.players[p]; }).join(', ');
    rd.matches.forEach(function (m, c) {
      rows.push([
        i + 1, c + 1,
        cfg.players[m[0]], cfg.players[m[1]], '', '',
        cfg.players[m[2]], cfg.players[m[3]],
        c === 0 ? rest : ''
      ]);
    });
  });

  jd.clear();
  jd.clearConditionalFormatRules();
  var header = ['Ronde', 'Lapangan', 'Tim A - Pemain 1', 'Tim A - Pemain 2', 'Skor A', 'Skor B',
                'Tim B - Pemain 1', 'Tim B - Pemain 2', 'Istirahat'];
  jd.getRange(1, 1, 1, header.length).setValues([header])
    .setFontWeight('bold').setBackground('#1a73e8').setFontColor('#ffffff');
  jd.getRange(2, 1, rows.length, header.length).setValues(rows);
  jd.setFrozenRows(1);

  var rule = SpreadsheetApp.newDataValidation()
    .requireNumberGreaterThanOrEqualTo(0).setAllowInvalid(false)
    .setHelpText('Isi dengan angka >= 0').build();
  jd.getRange(2, 5, rows.length, 2).setDataValidation(rule).setBackground('#fff8e1')
    .setHorizontalAlignment('center');
  jd.getRange(2, 1, rows.length, 2).setHorizontalAlignment('center');

  // Garis pemisah tiap ronde
  var perRound = cfg.courts;
  for (var r = perRound; r <= rows.length; r += perRound) {
    jd.getRange(r + 1, 1, 1, header.length).setBorder(null, null, true, null, null, null);
  }
  jd.autoResizeColumns(1, header.length);

  updateKlasemen();
}

/**
 * Buat jadwal ronde dengan meminimalkan pengulangan partner dan lawan.
 * Pemain istirahat dipilih dari yang paling banyak sudah bermain.
 * Return: [{ rest:[idx], matches:[[a1,a2,b1,b2], ...] }]
 */
function buildRounds_(n, courts, roundCount) {
  var partner = zeros_(n), opp = zeros_(n), played = [], rested = [];
  for (var i = 0; i < n; i++) { played.push(0); rested.push(0); }
  var perRound = courts * 4;
  var result = [];

  for (var r = 0; r < roundCount; r++) {
    // pilih yang bermain: yang paling sedikit bermain, tie-break acak
    var order = shuffle_(range_(n)).sort(function (a, b) { return played[a] - played[b]; });
    var playing = order.slice(0, perRound);
    var rest = order.slice(perRound);

    var best = null, bestCost = Infinity;
    for (var t = 0; t < 400; t++) {
      var s = shuffle_(playing.slice());
      var cost = 0, ms = [];
      for (var c = 0; c < courts; c++) {
        var a = s[c * 4], b = s[c * 4 + 1], x = s[c * 4 + 2], y = s[c * 4 + 3];
        cost += 10 * (partner[a][b] + partner[x][y]);
        cost += opp[a][x] + opp[a][y] + opp[b][x] + opp[b][y];
        ms.push([a, b, x, y]);
      }
      if (cost < bestCost) { bestCost = cost; best = ms; if (cost === 0) break; }
    }

    best.forEach(function (m) {
      partner[m[0]][m[1]]++; partner[m[1]][m[0]]++;
      partner[m[2]][m[3]]++; partner[m[3]][m[2]]++;
      [m[0], m[1]].forEach(function (p) {
        [m[2], m[3]].forEach(function (q) { opp[p][q]++; opp[q][p]++; });
      });
      m.forEach(function (p) { played[p]++; });
    });
    rest.forEach(function (p) { rested[p]++; });
    result.push({ rest: rest, matches: best });
  }
  return result;
}

/** Hitung dan tulis klasemen ke sheet Klasemen. */
function updateKlasemen() {
  var ss = SpreadsheetApp.getActive();
  var out = computeStandings_();
  var kl = ss.getSheetByName(SH_KLASEMEN) || ss.insertSheet(SH_KLASEMEN);
  var header = ['Peringkat', 'Nama', 'Main', 'Menang', 'Seri', 'Kalah', 'Total Poin', 'Poin Lawan', 'Selisih'];

  kl.clear();
  kl.getRange(1, 1, 1, header.length).setValues([header])
    .setFontWeight('bold').setBackground('#188038').setFontColor('#ffffff');
  if (out.length) {
    kl.getRange(2, 1, out.length, header.length).setValues(out);
    kl.getRange(2, 1, out.length, header.length).setHorizontalAlignment('center');
    kl.getRange(2, 2, out.length, 1).setHorizontalAlignment('left');
    kl.getRange(2, 1, Math.min(3, out.length), header.length).setFontWeight('bold');
  }
  kl.setFrozenRows(1);
  kl.autoResizeColumns(1, header.length);
  return out;
}

/**
 * Hitung klasemen tanpa menulis ke sheet.
 * Baris: [peringkat, nama, main, menang, seri, kalah, poin, poinLawan, selisih]
 */
function computeStandings_() {
  var ss = SpreadsheetApp.getActive();
  var jd = ss.getSheetByName(SH_JADWAL);
  var pl = ss.getSheetByName(SH_PLAYER);
  if (!jd || !pl) return [];

  var stats = {};
  var order = [];
  if (pl.getLastRow() > 1) {
    pl.getRange(2, 1, pl.getLastRow() - 1, 1).getValues().forEach(function (r) {
      var n = String(r[0]).trim();
      if (n && !stats[n]) {
        stats[n] = { main: 0, poin: 0, kebobolan: 0, menang: 0, seri: 0, kalah: 0 };
        order.push(n);
      }
    });
  }

  if (jd.getLastRow() > 1) {
    jd.getRange(2, 1, jd.getLastRow() - 1, 8).getValues().forEach(function (r) {
      var sa = r[4], sb = r[5];
      if (sa === '' || sb === '' || isNaN(sa) || isNaN(sb)) return;
      sa = Number(sa); sb = Number(sb);
      var teamA = [String(r[2]).trim(), String(r[3]).trim()];
      var teamB = [String(r[6]).trim(), String(r[7]).trim()];
      apply_(stats, teamA, sa, sb);
      apply_(stats, teamB, sb, sa);
    });
  }

  var list = order.map(function (n) {
    var s = stats[n];
    return [n, s.main, s.menang, s.seri, s.kalah, s.poin, s.kebobolan, s.poin - s.kebobolan];
  });
  // Urut: poin, lalu selisih, lalu menang
  list.sort(function (a, b) { return b[5] - a[5] || b[7] - a[7] || b[2] - a[2]; });

  return list.map(function (r, i) { return [i + 1].concat(r); });
}

function apply_(stats, team, own, other) {
  team.forEach(function (n) {
    var s = stats[n];
    if (!s) return;
    s.main++;
    s.poin += own;
    s.kebobolan += other;
    if (own > other) s.menang++;
    else if (own < other) s.kalah++;
    else s.seri++;
  });
}

// ---------- util ----------
function zeros_(n) {
  var m = [];
  for (var i = 0; i < n; i++) { m.push(range_(n).map(function () { return 0; })); }
  return m;
}
function range_(n) {
  var a = [];
  for (var i = 0; i < n; i++) a.push(i);
  return a;
}
function shuffle_(a) {
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// ---------- Web app & API ----------
//
// Dua cara pakai:
//  1. HtmlService (buka URL /exec tanpa parameter) -> tampil Index.html di iframe Google.
//  2. API JSON untuk index.html di GitHub Pages:
//     POST /exec, body (text/plain): {"fn":"getState","args":[]}
//     Respons: {"ok":true,"value":...} atau {"ok":false,"message":"..."}
//
// Fungsi yang mengubah data butuh PIN. Set di Project Settings -> Script properties:
//   key = PIN, value = PIN pilihanmu. Tanpa PIN, semua perubahan ditolak.

var API_FUNCTIONS = {
  getState: function (args) { return getState(); },
  checkPin: function (args) { return checkPin(args[0]); },
  saveSetup: function (args) { return saveSetup(args[0], args[1]); },
  generateFromWeb: function (args) { return generateFromWeb(args[0], args[1]); },
  saveScore: function (args) { return saveScore(args[0], args[1], args[2], args[3]); },
  getHistory: function (args) { return getHistory(); },
  getEvent: function (args) { return getEvent(args[0]); },
  deleteEvent: function (args) { return deleteEvent(args[0], args[1]); }
};

function doGet(e) {
  if (e && e.parameter && e.parameter.fn === 'getState') return json_({ ok: true, value: getState() });
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Americano Padel')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var fn = API_FUNCTIONS.hasOwnProperty(req.fn) ? API_FUNCTIONS[req.fn] : null;
    if (!fn) throw new Error('Fungsi tidak dikenal.');
    var args = Array.isArray(req.args) ? req.args : [];
    return json_({ ok: true, value: fn(args) });
  } catch (err) {
    return json_({ ok: false, message: err && err.message ? err.message : String(err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Cek PIN. Lempar error kalau salah atau belum diset. */
function requirePin_(pin) {
  var expected = PropertiesService.getScriptProperties().getProperty('PIN');
  if (!expected) throw new Error('PIN belum diset di Script properties.');
  if (String(pin || '') !== String(expected)) throw new Error('PIN salah.');
}

function checkPin(pin) {
  requirePin_(pin);
  return true;
}

/** Jalankan fn dengan lock supaya dua HP yang menyimpan bersamaan tidak saling timpa. */
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Server sibuk, coba lagi.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/** Semua data yang dibutuhkan UI. */
function getState() {
  var ss = SpreadsheetApp.getActive();
  var set = ss.getSheetByName(SH_SET);
  var pl = ss.getSheetByName(SH_PLAYER);
  var jd = ss.getSheetByName(SH_JADWAL);

  var state = { title: 'Americano Padel', courts: 2, rounds: 8, date: today_(), venue: '', eventId: '',
                players: [], matches: [], standings: [] };
  if (set) {
    state.title = String(set.getRange('B1').getValue() || state.title);
    state.courts = Number(set.getRange('B2').getValue()) || 2;
    state.rounds = Number(set.getRange('B3').getValue()) || 8;
    state.date = dateStr_(set.getRange('B4').getValue()) || state.date;
    state.venue = String(set.getRange('B5').getValue() || '');
    state.eventId = String(set.getRange('B6').getValue() || '');
  }
  if (pl && pl.getLastRow() > 1) {
    pl.getRange(2, 1, pl.getLastRow() - 1, 1).getValues().forEach(function (r) {
      var n = String(r[0]).trim();
      if (n) state.players.push(n);
    });
  }
  if (jd && jd.getLastRow() > 1) {
    var lastRest = '';
    jd.getRange(2, 1, jd.getLastRow() - 1, 9).getValues().forEach(function (r, i) {
      if (r[8] !== '' || r[1] === 1) lastRest = String(r[8]);
      state.matches.push({
        row: i + 2, round: r[0], court: r[1],
        a: [r[2], r[3]], b: [r[6], r[7]],
        sa: r[4], sb: r[5], rest: r[1] === 1 ? lastRest : ''
      });
    });
  }
  state.standings = computeStandings_();
  return state;
}

/** Simpan pengaturan dan daftar pemain dari UI. */
function saveSetup(data, pin) {
  requirePin_(pin);
  return withLock_(function () { return saveSetupAndSync_(data || {}); });
}

function saveSetup_(data) {
  ensureSheets_();
  var ss = SpreadsheetApp.getActive();
  var courts = parseInt(data.courts, 10), rounds = parseInt(data.rounds, 10);
  if (!(courts >= 1) || !(rounds >= 1)) throw new Error('Lapangan dan ronde harus >= 1.');

  var names = [], seen = {};
  (data.players || []).forEach(function (n) {
    n = String(n).trim();
    if (!n) return;
    if (seen[n.toLowerCase()]) throw new Error('Nama pemain duplikat: ' + n);
    seen[n.toLowerCase()] = true;
    names.push(n);
  });

  var date = String(data.date || '').trim() || today_();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Format tanggal harus YYYY-MM-DD.');

  var set = ss.getSheetByName(SH_SET);
  set.getRange('B1:B3').setValues([[String(data.title || 'Americano Padel').substring(0, 100)], [courts], [rounds]]);
  set.getRange('B4').setNumberFormat('@').setValue(date);
  set.getRange('B5').setValue(String(data.venue || '').trim().substring(0, 100));

  var pl = ss.getSheetByName(SH_PLAYER);
  if (pl.getLastRow() > 1) pl.getRange(2, 1, pl.getLastRow() - 1, 1).clearContent();
  if (names.length) pl.getRange(2, 1, names.length, 1).setValues(names.map(function (n) { return [n]; }));
}

/**
 * Simpan pengaturan untuk sesi berjalan. Perubahan tanggal/lokasi ikut ke riwayat sesi ini.
 */
function saveSetupAndSync_(data) {
  saveSetup_(data);
  syncHistory_();
  return getState();
}

/**
 * Buat sesi baru dari UI. Sesi lama tetap tersimpan di riwayat.
 * data = isi form (judul, tanggal, lokasi, lapangan, ronde, pemain). Opsional.
 */
function generateFromWeb(data, pin) {
  if (pin === undefined && typeof data !== 'object') { pin = data; data = null; }
  requirePin_(pin);
  return withLock_(function () {
    ensureSheets_();
    syncHistory_();             // simpan sesi lama apa adanya sebelum pengaturan berubah
    if (data) saveSetup_(data);
    startNewEvent_(readSettings_());
    return getState();
  });
}

// ---------- Riwayat ----------

/** Daftar semua sesi, terbaru dulu. */
function getHistory() {
  var sh = SpreadsheetApp.getActive().getSheetByName(SH_EVENT);
  if (!sh) return [];
  var list = readRows_(sh, EVENT_HEADER.length).filter(function (r) { return r[0] !== ''; }).map(eventObj_);
  list.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.updated < b.updated ? 1 : -1); });
  return list;
}

/** Detail satu sesi: info, pertandingan, klasemen. */
function getEvent(id) {
  id = String(id || '');
  var ss = SpreadsheetApp.getActive();
  var evSh = ss.getSheetByName(SH_EVENT);
  if (!id || !evSh) throw new Error('Sesi tidak ditemukan.');
  var ev = readRows_(evSh, EVENT_HEADER.length).filter(function (r) { return String(r[0]) === id; })[0];
  if (!ev) throw new Error('Sesi tidak ditemukan.');

  var matches = readRows_(ss.getSheetByName(SH_HMATCH), HMATCH_HEADER.length)
    .filter(function (r) { return String(r[0]) === id; })
    .map(function (r) {
      return { round: r[1], court: r[2], a: [r[3], r[4]], b: [r[7], r[8]], sa: r[5], sb: r[6], rest: String(r[9] || '') };
    });
  var standings = readRows_(ss.getSheetByName(SH_HRANK), HRANK_HEADER.length)
    .filter(function (r) { return String(r[0]) === id; })
    .map(function (r) { return r.slice(1); });
  return { event: eventObj_(ev), matches: matches, standings: standings };
}

/** Hapus satu sesi dari riwayat. Sesi yang sedang berjalan tidak bisa dihapus. */
function deleteEvent(id, pin) {
  requirePin_(pin);
  return withLock_(function () {
    id = String(id || '');
    var set = SpreadsheetApp.getActive().getSheetByName(SH_SET);
    if (set && String(set.getRange('B6').getValue()) === id) throw new Error('Sesi yang sedang berjalan tidak bisa dihapus.');
    removeEvent_(id);
    return getHistory();
  });
}

/** Salin sesi berjalan (Jadwal + klasemen) ke sheet riwayat. Menimpa data sesi yang sama. */
function syncHistory_() {
  var ss = SpreadsheetApp.getActive();
  var set = ss.getSheetByName(SH_SET);
  var jd = ss.getSheetByName(SH_JADWAL);
  if (!set || !jd || jd.getLastRow() < 2) return null;

  var id = String(set.getRange('B6').getValue() || '');
  if (!id) { id = newEventId_(); set.getRange('B6').setValue(id); }
  var date = dateStr_(set.getRange('B4').getValue()) || today_();
  var venue = String(set.getRange('B5').getValue() || '');
  var title = String(set.getRange('B1').getValue() || 'Americano Padel');

  var rows = jd.getRange(2, 1, jd.getLastRow() - 1, 9).getValues().filter(function (r) { return r[0] !== ''; });
  var standings = computeStandings_();
  var done = rows.filter(isScored_).length;
  var courts = 0, rounds = 0;
  rows.forEach(function (r) { courts = Math.max(courts, Number(r[1]) || 0); rounds = Math.max(rounds, Number(r[0]) || 0); });
  var champion = done && standings.length ? standings[0][1] : '';
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');

  upsert_(SH_EVENT, EVENT_HEADER, id,
    [[id, date, venue, title, courts, rounds, standings.length, done, rows.length, champion, now]], [1, 10]);
  upsert_(SH_HMATCH, HMATCH_HEADER, id, rows.map(function (r) {
    return [id, r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8]];
  }));
  upsert_(SH_HRANK, HRANK_HEADER, id, standings.map(function (r) { return [id].concat(r); }));
  return id;
}

function removeEvent_(id) {
  upsert_(SH_EVENT, EVENT_HEADER, id, [], [1, 10]);
  upsert_(SH_HMATCH, HMATCH_HEADER, id, []);
  upsert_(SH_HRANK, HRANK_HEADER, id, []);
}

/**
 * Ganti semua baris milik event `id` di sheet `name` dengan `rows`.
 * textCols = indeks kolom (0-based) yang harus disimpan sebagai teks (tanggal).
 */
function upsert_(name, header, id, rows, textCols) {
  var sh = sheetWithHeader_(name, header);
  var n = header.length;
  var keep = readRows_(sh, n).filter(function (r) { return r[0] !== '' && String(r[0]) !== String(id); });
  var all = keep.concat(rows);
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, n).clearContent();
  if (!all.length) return;
  (textCols || []).forEach(function (c) { sh.getRange(2, c + 1, all.length, 1).setNumberFormat('@'); });
  all = all.map(function (r) {
    return r.map(function (v, i) { return (textCols || []).indexOf(i) >= 0 ? dateStr_(v, i === 10) : v; });
  });
  sh.getRange(2, 1, all.length, n).setValues(all);
}

function eventObj_(r) {
  return {
    id: String(r[0]), date: dateStr_(r[1]), venue: String(r[2] || ''), title: String(r[3] || ''),
    courts: Number(r[4]) || 0, rounds: Number(r[5]) || 0, players: Number(r[6]) || 0,
    done: Number(r[7]) || 0, total: Number(r[8]) || 0, champion: String(r[9] || ''), updated: dateStr_(r[10], true)
  };
}

function sheetWithHeader_(name, header) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readRows_(sh, n) {
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, n).getValues();
}

function isScored_(r) { return r[4] !== '' && r[5] !== '' && r[4] !== null && r[5] !== null; }

function countScored_() {
  var jd = SpreadsheetApp.getActive().getSheetByName(SH_JADWAL);
  if (!jd || jd.getLastRow() < 2) return 0;
  return jd.getRange(2, 1, jd.getLastRow() - 1, 9).getValues().filter(isScored_).length;
}

function newEventId_() {
  return 'EV' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMddHHmmss') +
    Math.floor(Math.random() * 1000);
}

function today_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** Sheets bisa mengubah teks tanggal jadi Date; kembalikan ke teks. */
function dateStr_(v, withTime) {
  if (v && typeof v.getTime === 'function') {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), withTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  }
  return v === null || v === undefined ? '' : String(v);
}

/** Simpan skor satu pertandingan. Skor kosong = hapus. */
function saveScore(row, sa, sb, pin) {
  requirePin_(pin);
  return withLock_(function () { return saveScore_(row, sa, sb); });
}

function saveScore_(row, sa, sb) {
  var jd = SpreadsheetApp.getActive().getSheetByName(SH_JADWAL);
  row = parseInt(row, 10);
  if (!jd || !(row >= 2) || row > jd.getLastRow()) throw new Error('Baris tidak valid.');
  var vals = [sa, sb].map(function (v) {
    if (v === '' || v === null || v === undefined) return '';
    var n = Number(v);
    if (isNaN(n) || n < 0) throw new Error('Skor harus angka >= 0.');
    return n;
  });
  jd.getRange(row, 5, 1, 2).setValues([vals]);
  var standings = updateKlasemen();
  syncHistory_();
  return standings;
}
