/**
 * 義烏旅程消費記錄 — Google Sheet 橋接
 * 部署：部署 → 新增部署作業 → 類型「網頁應用程式」
 *       執行身分：我　|　誰可以存取：任何人
 * 部署後把 /exec 結尾的網址貼回 App 的「設定 → 連接 Google Sheet」
 *
 * 指令碼屬性（設定 → 指令碼屬性）：
 *   SHEET_ID  必填，試算表 ID
 *   SECRET    可選，存取密鑰；設定後 App 要填同一條密鑰先讀寫到。
 *             唔設定就任何攞到 /exec 網址嘅人都可以讀寫刪，唔好公開條網址。
 *
 * 表格格式：A 日期 | B 項目 | C 類別 | D 金額 HKD | E 金額 CNY |
 *           F 付款人 | G 付款方式 | H 備註 | I ID（隱藏欄，App 自動維護）
 * 最底「合計」行嘅公式會自動維護，計晒合計以上所有行。
 */
const PROPS = PropertiesService.getScriptProperties();
const SHEET_ID = PROPS.getProperty('SHEET_ID') || '';
const SECRET = PROPS.getProperty('SECRET') || '';
const TOTAL_LABEL = '合計';
const COLS = 9;

function sh_() {
  if (!SHEET_ID) throw new Error('未設定 SHEET_ID：請喺 Apps Script 設定頁新增指令碼屬性 SHEET_ID');
  return SpreadsheetApp.openById(SHEET_ID).getSheets()[0];
}

function checkKey_(key) {
  if (SECRET && String(key || '') !== SECRET) throw new Error('密鑰不正確');
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    checkKey_(p.key);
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
    checkKey_(body.key);
    var action = body.action || 'append';
    if (action === 'append') return out_(appendRows_(body.rows || []));
    if (action === 'delete') return out_(deleteRow_(body));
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

/* 合計公式用 INDEX+ROW()，插入／刪除行之後都計晒合計以上所有行，
   唔會再出現新入嘅行跌出 SUM 範圍之外。 */
function fixTotalFormulas_(sh) {
  var totalRow = findTotalRow_(sh);
  if (!totalRow || totalRow < 3) return;
  sh.getRange(totalRow, 4).setFormula('=SUM(D2:INDEX(D:D,ROW()-1))');
  sh.getRange(totalRow, 5).setFormula('=SUM(E2:INDEX(E:E,ROW()-1))');
}

function ensureIdHeader_(sh) {
  if (String(sh.getRange(1, 9).getValue() || '').trim() !== 'ID') {
    sh.getRange(1, 9).setValue('ID');
  }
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

/* 防公式注入：文字以 = + - @ 開頭會被 Sheets 當公式，前面加 ' 變純文字 */
function txt_(v) {
  var s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function readRows_() {
  var sh = sh_();
  var last = sh.getLastRow();
  if (last < 2) return [];
  var raw = sh.getRange(2, 1, last - 1, COLS).getValues();
  var rows = [];
  for (var i = 0; i < raw.length; i++) {
    var r = raw[i];
    var title = String(r[1] || '').trim();
    var date = fmtDate_(r[0]);
    if (!title && !date) continue;
    if (title === TOTAL_LABEL) continue;
    rows.push({
      row: i + 2,
      id: String(r[8] || '').trim(),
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
  return {
    sheet: sh.getName(),
    totalRow: findTotalRow_(sh),
    lastRow: sh.getLastRow(),
    headers: sh.getRange(1, 1, 1, COLS).getValues()[0].map(String)
  };
}

function toDate_(s) {
  var m = String(s || '').match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/);
  if (!m) return new Date();
  // 用中午 12 點，避免腳本時區同試算表時區唔同而跳日
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function findRowById_(sh, id) {
  if (!id) return 0;
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var ids = sh.getRange(2, 9, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || '').trim() === String(id).trim()) return i + 2;
  }
  return 0;
}

function appendRows_(rows) {
  var sh = sh_();
  ensureIdHeader_(sh);
  if (!rows.length) return { ok: true, added: [], count: 0 };

  var totalRow = findTotalRow_(sh);
  var insertAt = totalRow || (sh.getLastRow() + 1);
  var added = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var id = String(r.id || '').trim() || Utilities.getUuid();
    var existing = findRowById_(sh, id);
    if (existing) {  // 重試同步唔會重複入賬
      added.push({ row: existing, id: id, title: r.title || '', deduped: true });
      continue;
    }
    sh.insertRowBefore(insertAt);
    var range = sh.getRange(insertAt, 1, 1, COLS);
    range.setValues([[
      toDate_(r.date),
      txt_(r.title || ''),
      txt_(r.cat || ''),
      r.hkd === '' || r.hkd === null || r.hkd === undefined ? '' : Number(r.hkd),
      r.cny === '' || r.cny === null || r.cny === undefined ? '' : Number(r.cny),
      txt_(r.payer || ''),
      txt_(r.pay || ''),
      txt_(r.note || ''),
      id
    ]]);
    range.setNumberFormats([[
      'yyyy/mm/dd', '@', '@', '#,##0.00', '#,##0.00', '@', '@', '@', '@'
    ]]);
    added.push({ row: insertAt, id: id, title: r.title || '' });
    insertAt++;
  }

  fixTotalFormulas_(sh);
  return { ok: true, added: added, count: added.length };
}

function deleteRow_(body) {
  var sh = sh_();
  var row = findRowById_(sh, body.id);
  if (!row && body.row) {
    var cur = sh.getRange(Number(body.row), 1, 1, COLS).getValues()[0];
    var title = String(cur[1] || '').trim();
    if (body.check && title !== String(body.check).trim()) {
      return { ok: false, error: 'row mismatch', found: title };
    }
    if (body.hkd !== null && body.hkd !== undefined && body.hkd !== '' &&
        Math.abs(num_(cur[3]) - Number(body.hkd)) > 0.005) {
      return { ok: false, error: 'row mismatch', found: title };
    }
    row = Number(body.row);
  }
  if (!row) return { ok: false, error: 'not found' };
  sh.deleteRow(row);
  fixTotalFormulas_(sh);
  return { ok: true, row: row };
}
