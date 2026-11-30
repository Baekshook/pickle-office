/** 은찬·차니 합동 비서실 — 무료 JSON 저장 웹앱
 *  GET  ?op=get          → {ok, state}
 *  POST {"op":"set","state":{...}} → {ok, rev}
 *  상태는 스크립트 속성에 8KB 청크로 나눠 저장합니다.
 */
var P = PropertiesService.getScriptProperties();

function doGet(e){ return handle(e); }
function doPost(e){ return handle(e); }

function handle(e){
  var p = (e && e.parameter) || {};
  var lock = LockService.getScriptLock();
  try { lock.waitLock(8000); } catch (err) {}
  try {
    if ((p.op || '') === 'set') {
      var body = {};
      try { body = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) { body = {}; }
      var st = body.state || {};
      writeState(st);
      return out({ ok: true, rev: Date.now() });
    }
    return out({ ok: true, state: readState() });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (err) {}
  }
}

function out(o){
  var r = ContentService.createTextOutput(JSON.stringify(o));
  r.setMimeType(ContentService.MimeType.JSON);
  return r;
}

function readState(){
  var n = Number(P.getProperty('N') || 0), s = '';
  for (var i = 0; i < n; i++) s += (P.getProperty('C' + i) || '');
  if (!s) return {};
  try { return JSON.parse(s); } catch (err) { return {}; }
}

function writeState(obj){
  var s = JSON.stringify(obj), size = 8000, chunks = [];
  for (var i = 0; i < s.length; i += size) chunks.push(s.substr(i, size));
  var old = Number(P.getProperty('N') || 0);
  for (var j = 0; j < chunks.length; j++) P.setProperty('C' + j, chunks[j]);
  for (var k = chunks.length; k < old; k++) P.deleteProperty('C' + k);
  P.setProperty('N', String(chunks.length));
  P.setProperty('UPDATED', String(Date.now()));
}
