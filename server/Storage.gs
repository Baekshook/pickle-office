/** 은찬·차니 합동 비서실 — 상태 저장소 (v4)
 *
 *  전체 상태(JSON)를 Drive 「pickle-office-files/pickle-office-db.json」 한 파일에 저장합니다.
 *  예전(v3) 스크립트 속성 8KB 청크는 처음 한 번 읽어 자동으로 옮기고, 그 뒤로는 쓰지 않습니다.
 *  읽기는 CacheService 캐시(압축)를 먼저 보고, 없으면 Drive 파일을 읽습니다.
 *
 *  왜 바꿨나: 스크립트 속성은 1개 9KB·합계 500KB 한도가 있어 긴 메시지가 쌓이면
 *  저장이 실패할 수 있었습니다. Drive 파일은 크기 한도가 사실상 없어
 *  50,000자 메시지가 여러 개 쌓여도 안전합니다. 쓰기는 LockService 로 한 번에 하나씩.
 */
var DB_FILE_NAME = 'pickle-office-db.json';
var DB_CACHE_SEC = 21600;   // 6시간 (CacheService 최대치)

/* ----- 읽기 ----- */
function readState(){
  var cached = dbCacheRead();
  if (cached) return cached;

  var text = '';
  var f = dbFile(false);
  if (f){
    try { text = f.getBlob().getDataAsString('UTF-8') || ''; } catch (err) { text = ''; }
  }
  if (!text){
    // 예전 속성 저장소에서 한 번 옮겨 온다
    var legacy = legacyReadState();
    try { text = JSON.stringify(legacy || {}); } catch (err) { text = ''; }
    if (text && text !== '{}'){
      try { dbFile(true).setContent(text); } catch (err) {}
    }
  }
  var obj = {};
  if (text){
    try { obj = JSON.parse(text) || {}; } catch (err) { obj = {}; }
    dbCacheWrite(text);
  }
  return obj;
}

/* ----- 쓰기 ----- */
function writeState(obj){
  var s = JSON.stringify(obj);
  var f = dbFile(true);
  if (!f) throw new Error('DB 파일을 열지 못했어요');
  f.setContent(s);              // 여기서 실패하면 파일의 예전 내용이 그대로 남습니다
  dbCacheWrite(s);
  try {
    P.setProperty('SIZE', String(s.length));
    P.setProperty('UPDATED', String(Date.now()));
  } catch (err) {}
  return s.length;
}

/* ----- DB 파일 ----- */
function dbFile(create){
  var id = '';
  try { id = P.getProperty('DB_FILE_ID') || ''; } catch (err) { id = ''; }
  if (id){
    try { return DriveApp.getFileById(id); }
    catch (err) { try { P.deleteProperty('DB_FILE_ID'); } catch (e) {} }
  }
  if (!create) return null;
  var folder = getFileFolder();
  var it = folder.getFilesByName(DB_FILE_NAME);
  var f = it.hasNext() ? it.next() : folder.createFile(DB_FILE_NAME, '{}', MimeType.PLAIN_TEXT);
  try { P.setProperty('DB_FILE_ID', f.getId()); } catch (err) {}
  return f;
}

/* ----- 캐시 (gzip + base64, 8만 자씩 쪼개기) ----- */
function dbCacheRead(){
  try {
    var c = CacheService.getScriptCache();
    var n = Number(c.get('SN') || 0), i;
    if (!n) return null;
    var keys = [];
    for (i = 0; i < n; i++) keys.push('S' + i);
    var m = c.getAll(keys), zipped = '';
    for (i = 0; i < n; i++){
      var v = m['S' + i];
      if (v == null) return null;
      zipped += v;
    }
    var json = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(zipped))).getDataAsString('UTF-8');
    return JSON.parse(json);
  } catch (err) { return null; }
}

function dbCacheWrite(s){
  try {
    var c = CacheService.getScriptCache();
    var zipped = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(s, 'application/json')).getBytes());
    var size = 80000, n = Math.ceil(zipped.length / size), i, map = {};
    if (n > 5){ try { c.remove('SN'); } catch (e) {} return; }
    for (i = 0; i < n; i++) map['S' + i] = zipped.substr(i * size, size);
    c.putAll(map, DB_CACHE_SEC);
    c.put('SN', String(n), DB_CACHE_SEC);
  } catch (err) {}
}
