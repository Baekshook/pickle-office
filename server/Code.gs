/** 은찬·차니 합동 비서실 — 무료 JSON 저장 웹앱 (v2)
 *  GET  ?op=get                       → {ok, state}
 *  GET  ?op=patch&path=a/b&v=<json>   → 경로에 값 저장
 *  GET  ?op=del&path=a/b              → 경로 삭제
 *  POST {"op":"patch","path":...}     → (curl용) 같은 동작
 *  상태는 스크립트 속성에 8KB 청크로 나눠 저장합니다.
 */
var P = PropertiesService.getScriptProperties();

function doGet(e){ return handle(e); }
function doPost(e){ return handle(e); }

function handle(e){
  var p = (e && e.parameter) || {};
  var op = p.op || 'get';
  var lock = LockService.getScriptLock();
  try { lock.waitLock(8000); } catch (err) {}
  try {
    var st = readState();
    if (op === 'get') return out({ ok: true, state: st });

    if (op === 'set') {
      var body0 = {};
      try { body0 = JSON.parse((e.postData && e.postData.contents) || '{}'); } catch (err) {}
      var s0 = body0.state || (p.v ? JSON.parse(p.v) : {});
      writeState(s0);
      return out({ ok: true, chunks: String(s0).length });
    }

    if (op === 'patch' || op === 'del') {
      var path = p.path || '';
      if (!path) return out({ ok: false, error: 'path required' });
      if (op === 'del') {
        delPath(st, path);
      } else {
        var raw = p.v;
        if (raw === undefined) {
          try { raw = JSON.parse(e.postData.contents).value; } catch (err) { raw = undefined; }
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
