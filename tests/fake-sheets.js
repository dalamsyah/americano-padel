// Spreadsheet palsu di memori + loader Code.gs, supaya logika server asli bisa dites tanpa Google.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function colToNum(s) { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
function parseA1(a1) {
  const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(a1);
  if (!m) throw new Error('A1 tidak valid: ' + a1);
  const c1 = colToNum(m[1]), r1 = +m[2];
  const c2 = m[3] ? colToNum(m[3]) : c1, r2 = m[4] ? +m[4] : r1;
  return { r: r1, c: c1, nr: r2 - r1 + 1, nc: c2 - c1 + 1 };
}

class Sheet {
  constructor(name) { this.name = name; this.cells = new Map(); }
  _k(r, c) { return r + ',' + c; }
  getName() { return this.name; }
  getLastRow() { let m = 0; this.cells.forEach((v, k) => { if (v !== '' && v !== null) m = Math.max(m, +k.split(',')[0]); }); return m; }
  getRange(a, b, c, d) {
    const p = typeof a === 'string' ? parseA1(a) : { r: a, c: b, nr: c || 1, nc: d || 1 };
    return new Range(this, p);
  }
  clear() { this.cells.clear(); return this; }
  clearConditionalFormatRules() {}
  setFrozenRows() {} setColumnWidth() {} autoResizeColumns() {}
}

class Range {
  constructor(sheet, p) { this.sheet = sheet; this.p = p; }
  getValue() { const v = this.sheet.cells.get(this.sheet._k(this.p.r, this.p.c)); return v === undefined ? '' : v; }
  getValues() {
    const out = [];
    for (let i = 0; i < this.p.nr; i++) {
      const row = [];
      for (let j = 0; j < this.p.nc; j++) {
        const v = this.sheet.cells.get(this.sheet._k(this.p.r + i, this.p.c + j));
        row.push(v === undefined ? '' : v);
      }
      out.push(row);
    }
    return out;
  }
  setValue(v) { this.sheet.cells.set(this.sheet._k(this.p.r, this.p.c), v); return this; }
  setValues(vals) {
    if (vals.length !== this.p.nr || vals[0].length !== this.p.nc)
      throw new Error(`Ukuran setValues ${vals.length}x${vals[0].length} tidak cocok dengan range ${this.p.nr}x${this.p.nc}`);
    vals.forEach((row, i) => row.forEach((v, j) => this.sheet.cells.set(this.sheet._k(this.p.r + i, this.p.c + j), v)));
    return this;
  }
  clearContent() {
    for (let i = 0; i < this.p.nr; i++) for (let j = 0; j < this.p.nc; j++) this.sheet.cells.delete(this.sheet._k(this.p.r + i, this.p.c + j));
    return this;
  }
  setFontWeight() { return this; } setBackground() { return this; } setFontColor() { return this; }
  setHorizontalAlignment() { return this; } setBorder() { return this; } setDataValidation() { return this; }
  setNumberFormat() { return this; }
}

// Format sederhana untuk pola yang dipakai Code.gs. Jam di-geser ke WIB (UTC+7).
function fakeFormat(d, fmt) {
  const w = new Date(d.getTime() + 7 * 3600 * 1000);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return fmt
    .replace('yyyy', w.getUTCFullYear()).replace('MM', p(w.getUTCMonth() + 1)).replace('dd', p(w.getUTCDate()))
    .replace('HH', p(w.getUTCHours())).replace('mm', p(w.getUTCMinutes())).replace('ss', p(w.getUTCSeconds()));
}

function createEnv() {
  const sheets = [new Sheet('Sheet1')];
  const ss = {
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new Sheet(n); sheets.push(s); return s; },
    deleteSheet: (s) => { sheets.splice(sheets.indexOf(s), 1); },
    getSheets: () => sheets,
    setActiveSheet: () => {},
  };
  const builder = { requireNumberGreaterThanOrEqualTo() { return this; }, setAllowInvalid() { return this; }, setHelpText() { return this; }, build() { return {}; } };
  const props = { PIN: '1234' };
  const ctx = {
    SpreadsheetApp: { getActive: () => ss, newDataValidation: () => builder, getUi: () => ({ alert() {}, ButtonSet: {}, Button: {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => (k in props ? props[k] : null) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (s) => ({ text: s, setMimeType() { return this; }, getContent() { return this.text; } }),
    },
    Utilities: { formatDate: (d, tz, fmt) => fakeFormat(d, fmt) },
    Session: { getScriptTimeZone: () => 'Asia/Jakarta' },
    HtmlService: {}, console, Math, Number, String, Object, Array, JSON, Date, parseInt, isNaN, Infinity, Error,
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), ctx);
  return { ctx, ss, sheets, props };
}

module.exports = { createEnv };
