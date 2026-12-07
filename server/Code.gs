/** 은찬·차니 합동 비서실 — 무료 JSON 저장 웹앱 (v5 · 공유 토큰 지원)
 *  GET  ?op=ping                      → {ok, tokenRequired}   (토큰 없이 호출 가능)
 *  GET  ?op=get&token=<TOKEN>          → {ok, state}
 *  ※ 스크립트 속성 OFFICE_TOKEN 이 비어 있으면 토큰 검사 없이 예전처럼 동작합니다.
 *    값이 들어 있는 순간부터 (ping 제외) 모든 op 에 올바른 token 이 필요합니다.
 *  GET  ?op=patch&path=a/b&v=<json>   → 경로에 값 저장 (짧은 값용 · 긴 글은 POST 로)
 *  GET  ?op=del&path=a/b              → 경로 삭제
 *  POST {"op":"patch","path":...,"value":...}  → 긴 글도 URL 길이 제한 없이 저장 (권장)
 *  POST {"op":"del","path":...}                  → 삭제
 *  POST ?op=upload  또는  body.op="upload"  (Content-Type: text/plain, body = JSON)
 *       {"op":"upload","fileName":"a.png","mimeType":"image/png","data":"<base64 또는 dataURL>"}
 *       → Drive 「pickle-office-files」 폴더에 저장 후 {ok, file:{id,name,mimeType,size,viewUrl,downloadUrl}}
 *  상태(전체 JSON)는 Drive 「pickle-office-files/pickle-office-db.json」 한 파일에 저장합니다.
 *  (저장 함수는 Storage.gs · 읽기는 CacheService 캐시를 먼저 봄)
 *  첨부 파일은 스크립트 소유자(차니) 드라이브의 pickle-office-files 폴더에 저장되고
 *  「링크가 있는 모든 사용자」 보기 권한으로 공유됩니다. (비서가 curl 로 바로 읽기 위함)
 */
var P = PropertiesService.getScriptProperties();
var FILE_FOLDER_NAME = 'pickle-office-files';
var TOKEN_PROP = 'OFFICE_TOKEN';   // 스크립트 속성 > 프로젝트 설정 > 스크립트 속성 에 값을 넣으면 토큰 필수

/* 토큰이 설정돼 있는지 (비어 있으면 검사 안 함 = 기존 동작 유지) */
function tokenRequired(){
  return String(P.getProperty(TOKEN_PROP) || '').trim() !== '';
}
/* 요청에서 토큰 꺼내기 — ?token=<값> 쿼리 또는 본문 {"token":"<값>"} (Apps Script 는 헤더를 못 봅니다) */
function tokenFrom(e, p, bodyIn){
  var t = '';
  if (p && p.token) t = p.token;
  if (!t && bodyIn && bodyIn.token) t = bodyIn.token;
  return String(t || '').trim();
}
function tokenOk(e, p, bodyIn){
  if (!tokenRequired()) return true;
  var need = String(P.getProperty(TOKEN_PROP) || '').trim();
  return tokenFrom(e, p, bodyIn) === need;
}

function doGet(e){ return handle(e); }
function doPost(e){ return handle(e); }

function handle(e){
  var p = (e && e.parameter) || {};
  var bodyIn = null;
  try { bodyIn = JSON.parse((e.postData && e.postData.contents) || 'null'); } catch (err) { bodyIn = null; }
  if (!p.op && bodyIn && bodyIn.op) p.op = bodyIn.op;
  var op = p.op || 'get';
  if (op === 'ping') return out({ ok: true, tokenRequired: tokenRequired(), version: 'v5-token' });
  if (!tokenOk(e, p, bodyIn)) return out({ ok: false, error: 'unauthorized' });
  if (op === 'upload') return uploadFile(e);
  var lock = LockService.getScriptLock();
  try { lock.waitLock(8000); } catch (err) {}
  try {
    var st = readState();
    if (op === 'get') return out({ ok: true, state: st });

    if (op === 'set') {
      var body0 = bodyIn || {};
      var s0 = body0.state || (p.v ? JSON.parse(p.v) : {});
      writeState(s0);
      return out({ ok: true, chunks: String(s0).length });
    }

    if (op === 'patch' || op === 'del') {
      var path = p.path || (bodyIn && bodyIn.path) || '';
      if (!path) return out({ ok: false, error: 'path required' });
      if (op === 'del') {
        delPath(st, path);
      } else {
        var raw = p.v;
        if (raw === undefined && bodyIn){
          if (typeof bodyIn.v === 'string') raw = bodyIn.v;
          else if (bodyIn.value !== undefined) raw = JSON.stringify(bodyIn.value);
        }
        if (raw === undefined) return out({ ok: false, error: 'value required' });
        var val;
        try { val = JSON.parse(raw); } catch (err) { val = raw; }
        setPath(st, path, val);
      }
      writeState(st);
      return out({ ok: true });
    }

    return out({ ok: false, error: 'unknown op' });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

/* ---------- 파일 업로드 ----------
   브라우저 fetch 가 CORS 프리플라이트 없이 보내도록 text/plain POST 로 받습니다.
   body: {"fileName","mimeType","data"(base64 또는 dataURL)}
   → Drive 에 저장 + 링크 공유 + 열기/다운로드 주소 반환 */
function uploadFile(e){
  var p = (e && e.parameter) || {};
  var bodyTk = null;
  try { bodyTk = JSON.parse((e.postData && e.postData.contents) || 'null'); } catch (err) { bodyTk = null; }
  if (!tokenOk(e, p, bodyTk)) return out({ ok: false, error: 'unauthorized' });
  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (err) {}
  try {
    var b = {};
    try { b = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { b = {}; }
    var name = String(b.fileName || p.fileName || 'file');
    name = name.replace(/[\\\/:*?"<>|\r\n\t]/g, '_').slice(0, 120) || 'file';
    var mime = String(b.mimeType || p.mimeType || 'application/octet-stream');
    var data = String(b.data || p.data || '');
    var i = data.indexOf('base64,');
    if (i >= 0) data = data.slice(i + 7);
    data = data.replace(/\s+/g, '');
    if (!data) return out({ ok: false, error: 'no data' });
    var bytes;
    try { bytes = Utilities.base64Decode(data); } catch (err) { return out({ ok: false, error: 'bad base64: ' + err }); }
    var blob = Utilities.newBlob(bytes, mime, name);
    var folder = getFileFolder();
    var file = folder.createFile(blob);
    var id = file.getId();
    var shared = true;
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (err) {
      shared = false;
      try { file.setSharing(DriveApp.Access.ANYONE, DriveApp.Permission.VIEW); } catch (err2) { shared = false; }
    }
    return out({ ok: true, file: {
      id: id,
      name: file.getName(),
      mimeType: file.getMimeType(),
      size: file.getSize(),
      shared: shared,
      viewUrl: 'https://drive.google.com/file/d/' + id + '/view',
      downloadUrl: 'https://drive.google.com/uc?export=download&id=' + id,
      previewUrl: 'https://drive.google.com/thumbnail?id=' + id + '&sz=w600'
    }});
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

function getFileFolder(){
  var it = DriveApp.getFoldersByName(FILE_FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(FILE_FOLDER_NAME);
}

function out(o){
  var r = ContentService.createTextOutput(JSON.stringify(o));
  r.setMimeType(ContentService.MimeType.JSON);
  return r;
}

function keys(path){
  var k = String('' + path).split('/'), out2 = [], i;
  for (i = 0; i < k.length; i++) if (k[i]) out2.push(k[i]);
  return out2;
}

function setPath(o, path, v){
  var k = keys(path), cur = o, i;
  for (i = 0; i < k.length - 1; i++) {
    if (typeof cur[k[i]] !== 'object' || cur[k[i]] === null) cur[k[i]] = {};
    cur = cur[k[i]];
  }
  cur[k[k.length - 1]] = v;
}

function delPath(o, path){
  var k = keys(path), cur = o, i;
  for (i = 0; i < k.length - 1; i++) {
    if (typeof cur[k[i]] !== 'object' || cur[k[i]] === null) return;
    cur = cur[k[i]];
  }
  delete cur[k[k.length - 1]];
}

/* 예전(v3) 저장 방식 — 스크립트 속성 8KB 청크. 첫 실행 때 Storage.gs 가 읽어서
   Drive 파일로 옮긴 뒤로는 쓰지 않습니다. (마이그레이션용으로만 남겨 둠) */
function legacyReadState(){
  var n = Number(P.getProperty('N') || 0), s = '';
  for (var i = 0; i < n; i++) s += (P.getProperty('C' + i) || '');
  if (!s) return {};
  try { return JSON.parse(s); } catch (err) { return {}; }
}

/* 예전(v3) 쓰기 방식 — 더 이상 쓰지 않습니다. (호출 없음 · 참고용) */
function legacyWriteState(obj){
  var s = JSON.stringify(obj), size = 8000, chunks = [];
  for (var i = 0; i < s.length; i += size) chunks.push(s.substr(i, size));
  var old = Number(P.getProperty('N') || 0);
  for (var j = 0; j < chunks.length; j++) P.setProperty('C' + j, chunks[j]);
  for (var k = chunks.length; k < old; k++) P.deleteProperty('C' + k);
  P.setProperty('N', String(chunks.length));
  P.setProperty('UPDATED', String(Date.now()));
}
