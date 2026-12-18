/**
 * 義烏旅程消費記錄 — Google Sheet 橋接
 * 部署：部署 → 新增部署作業 → 類型「網頁應用程式」
 *       執行身分：我　|　誰可以存取：任何人
 * 部署後把 /exec 結尾的網址貼回 App 的「設定 → 連接 Google Sheet」
 */
// Sheet ID 唔寫喺 code。喺 Apps Script 編輯器「設定 → 指令碼屬性」新增 SHEET_ID。
const SHEET_ID = PropertiesService.getScriptProperties().getProperty('SHEET_ID') || '';
const TOTAL_LABEL = '合計';

function sh_() {
  if (!SHEET_ID) throw new Error('未設定 SHEET_ID：請喺 Apps Script 設定頁新增指令碼屬性 SHEET_ID');
  return SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    if (p.action === 'ping') return out_({ ok: true, pong: Date.now() });
    return out_({ ok: true, rows: readRows_(), meta: meta_() });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = body.action || 'append';
    if (action === 'append') return out_(appendRows_(body.rows || []));
    if (action === 'delete') return out_(deleteRow_(body.row, body.check));
    if (action === 'ping') return out_({ ok: true, pong: Date.now() });
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

function findTotalRow_(sh) {
  var last = sh.getLastRow();
  if (last < 1) return 0;
  var col = sh.getRange(1, 1, last, 2).getValues();
  for (var i = last - 1; i >= 0; i--) {
    if (String(col[i][1]).trim() === TOTAL_LABEL) return i + 1;
  }
  return 0;
}

function fmtDate_(v) {
  if (v instanceof Date) {
    return v.getFullYear() + '/' +
      ('0' + (v.getMonth() + 1)).slice(-2) + '/' +
      ('0' + v.getDate()).slice(-2);
  }
  return String(v || '').trim();
}

function num_(v) {
  if (v === '' || v === null || v === undefined) return '';
  var n = Number(String(v).replace(/,/g, ''));
  return isNaN(n) ? '' : n;
}

function readRows_() {
  var sh = sh_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var raw = sh.getRange(2, 1, last - 1, 8).getValues();
  var rows = [];
  for (var i = 0; i < raw.length; i++) {
    var r = raw[i];
    var title = String(r[1] || '').trim();
    var date = fmtDate_(r[0]);
    if (!title && !date) continue;
    if (title === TOTAL_LABEL) continue;
    rows.push({
      row: i + 2,
      date: date,
      title: title,
      cat: String(r[2] || '').trim(),
      hkd: num_(r[3]),
      cny: num_(r[4]),
      payer: String(r[5] || '').trim(),
      pay: String(r[6] || '').trim(),
      note: String(r[7] || '').trim()
    });
  }
  return rows;
}

function meta_() {
  var sh = sh_();
  var totalRow = findTotalRow_(sh);
  return {
    sheet: sh.getName(),
    totalRow: totalRow,
    lastRow: sh.getLastRow(),
    headers: sh.getRange(1, 1, 1, 8).getValues()[0].map(String)
  };
}

function toDate_(s) {
  var m = String(s || '').match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/);
  if (!m) return new Date();
  // 用中午 12 點，避免腳本時區同試算表時區唔同而跳日
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function appendRows_(rows) {
  var sh = sh_();
  if (!rows.length) return { ok: true, added: [], count: 0 };

  var totalRow = findTotalRow_(sh);
  var insertAt = totalRow || (sh.getLastRow() + 1);
  var added = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    sh.insertRowBefore(insertAt);
    var range = sh.getRange(insertAt, 1, 1, 8);
    var d = toDate_(r.date);
    range.setValues([[
      d,
      r.title || '',
      r.cat || '',
      r.hkd === '' || r.hkd === null || r.hkd === undefined ? '' : Number(r.hkd),
      r.cny === '' || r.cny === null || r.cny === undefined ? '' : Number(r.cny),
      r.payer || '',
      r.pay || '',
      r.note || ''
    ]]);
    range.setNumberFormats([[
      'yyyy/mm/dd', '@', '@', '#,##0.00', '#,##0.00', '@', '@', '@'
    ]]);
    added.push({ row: insertAt, title: r.title || '' });
    insertAt++;
  }

  return { ok: true, added: added, count: added.length };
}

function deleteRow_(row, check) {
  if (!row) return { ok: false, error: 'missing row' };
  var sh = sh_();
  var cur = sh.getRange(Number(row), 1, 1, 8).getValues()[0];
  var title = String(cur[1] || '').trim();
  if (check && title !== String(check).trim()) {
    return { ok: false, error: 'row mismatch', found: title };
  }
  sh.deleteRow(Number(row));
  return { ok: true, row: Number(row) };
}
