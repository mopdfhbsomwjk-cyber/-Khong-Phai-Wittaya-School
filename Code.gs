/** API สำหรับหนังสือรุ่น โรงเรียนโค้งไผ่วิทยา (ใช้คู่กับหน้าเว็บบน GitHub Pages)
 *  ตั้งค่า: Project Settings > Script Properties > เพิ่ม ADMIN_PASSWORD = รหัสผ่านผู้ดูแล */

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, msg: 'Khong Phai yearbook API' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var out;
  try {
    var r = JSON.parse(e.postData.contents);
    var allowed = { getEditions: getEditions, login: login, checkToken: checkToken,
                    saveImage: saveImage, saveEdition: saveEdition, deleteEdition: deleteEdition };
    var fn = allowed[r.fn];
    if (!fn) throw new Error('ไม่รู้จักคำสั่ง');
    out = { ok: true, data: fn.apply(null, r.args || []) };
  } catch (err) {
    out = { ok: false, error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function folder_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (err) {} }
  const f = DriveApp.createFolder('KhongPhai-Yearbook');
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}
function read_() {
  const it = folder_().getFilesByName('editions.json');
  return it.hasNext() ? JSON.parse(it.next().getBlob().getDataAsString()) : [];
}
function write_(list) {
  const f = folder_(), json = JSON.stringify(list), it = f.getFilesByName('editions.json');
  if (it.hasNext()) it.next().setContent(json); else f.createFile('editions.json', json, 'application/json');
}
function trash_(ids) {
  (ids || []).forEach(function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (err) {} });
}

// ---------- สาธารณะ ----------
function getEditions() {
  return read_().sort(function (a, b) { return b.year - a.year || b.no - a.no; });
}

// ---------- ผู้ดูแล ----------
function login(pw) {
  const real = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD');
  if (!real) return { ok: false, msg: 'ยังไม่ได้ตั้งค่า ADMIN_PASSWORD ใน Script Properties' };
  if (String(pw) !== real) { Utilities.sleep(1000); return { ok: false, msg: 'รหัสผ่านไม่ถูกต้อง' }; }
  const t = Utilities.getUuid();
  CacheService.getScriptCache().put('t_' + t, '1', 21600); // 6 ชั่วโมง
  return { ok: true, token: t };
}
function checkToken(t) { return !!t && !!CacheService.getScriptCache().get('t_' + t); }
function need_(t) { if (!checkToken(t)) throw new Error('หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่'); }

function saveImage(t, no, i, data) {
  need_(t);
  const m = /^data:image\/jpeg;base64,(.+)$/.exec(data);
  if (!m) throw new Error('ไฟล์ภาพไม่ถูกต้อง');
  const name = 'ed' + Number(no) + '_' + ('000' + Number(i)).slice(-3) + '.jpg';
  const f = folder_().createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', name));
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return f.getId();
}
function saveEdition(t, no, year, ids) {
  need_(t);
  no = Number(no); year = Number(year);
  if (!no || !year || !Array.isArray(ids)) throw new Error('ข้อมูลไม่ถูกต้อง');
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const list = read_();
    list.filter(function (e) { return e.no === no; }).forEach(function (e) { trash_(e.pages); });
    const nl = list.filter(function (e) { return e.no !== no; });
    nl.push({ no: no, year: year, pages: ids.map(String) });
    write_(nl);
  } finally { lock.releaseLock(); }
}
function deleteEdition(t, no) {
  need_(t); no = Number(no);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const list = read_();
    list.filter(function (e) { return e.no === no; }).forEach(function (e) { trash_(e.pages); });
    write_(list.filter(function (e) { return e.no !== no; }));
  } finally { lock.releaseLock(); }
}
