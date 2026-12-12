/* ============================================================
   은찬·차니 합동 비서실 — app
   저장소: Firebase Realtime Database (databaseURL만 있으면 바로 연결)
           없으면 LocalStorage 데모 모드
============================================================ */

/* ------------------------------------------------------------
   0. 설정
------------------------------------------------------------ */
const API_KEY = 'pickle-office-api-v1';
const DB_URL_KEY = 'pickle-office-dburl-v1';
const ME_KEY = 'pickle-office-me-v1';
const LS_KEY = 'pickle-office-state-v1';
const VIEW_KEY = 'pickle-office-view-v1';
const MOTION_KEY = 'pickle-office-motion-v1';
const TK_KEY = 'pickle-office-token-v1';   // 공유 토큰 (이 기기에만 저장)

/* 오피스 맵 방 정의 — x/y 는 클레이 이미지 위 백분율 좌표 */
const ROOMS = [
  { id:'meeting', name:'대회의실', emoji:'🏛️', tab:'meeting', desc:'둘이 마주 앉아 이야기하는 큰 테이블',
    x:24, y:41, slots:[[14.5,52],[30.5,54]] },
  { id:'command', name:'지휘실', emoji:'🎯', tab:'agents', desc:'비서가 하루 계획을 잡는 대표 책상',
    x:54, y:20.5, slots:[[45,28.5],[58.5,30]] },
  { id:'work', name:'작업실', emoji:'💻', tab:'tasks', desc:'작업 카드를 굴리는 책상 자리',
    x:50, y:49.5, slots:[[37,56.5],[52,62],[66,54],[44,67]] },
  { id:'lounge', name:'라운지', emoji:'☕', tab:'memos', desc:'잠깐 쉬어가는 소파 자리',
    x:61, y:75, slots:[[72,66],[82,71]] },
];
const ROOM_NAMES = ROOMS.map(r=>r.name);

const ROLES = [
  { name:'은찬', emoji:'🙋', kind:'user' },
  { name:'차니', emoji:'🧑', kind:'user' },
  { name:'오이', emoji:'🥒', kind:'oi' },
  { name:'당근', emoji:'🥕', kind:'oi2' },
  { name:'호박', emoji:'🎃', kind:'hobak' },
  { name:'피망', emoji:'🫑', kind:'pimang' },
  { name:'단무지', emoji:'🫜', kind:'danmuji' },
];

/* 비서 종류별 정렬 순서 (숫자가 작을수록 앞) */
const KIND_ORDER = { oi:0, oi2:1, hobak:2, pimang:3, danmuji:4, agent:5 };
const AI_NAMES = ROLES.filter(r=>r.kind !== 'user').map(r=>r.name);

/* ------------------------------------------------------------
   이름표 해석 — 메시지 role 이 한글 이름·id(oi, hobak…)·이모지 섞인
   이름("🥒 오이")·옛 이름(오이2) 어느 형태로 와도 원래 썸네일을 찾는다.
------------------------------------------------------------ */
const ROLE_ALIASES = [
  { keys:['은찬','고은찬','eunchan','koeunchan'], name:'은찬', emoji:'🙋', kind:'user' },
  { keys:['차니','chani','chani93'],              name:'차니', emoji:'🧑', kind:'user' },
  { keys:['오이','오이1','oi','oi1'],             name:'오이', emoji:'🥒', kind:'oi' },
  { keys:['당근','오이2','oi2'],                  name:'당근', emoji:'🥕', kind:'oi2' },
  { keys:['호박','hobak'],                       name:'호박', emoji:'🎃', kind:'hobak' },
  { keys:['피망','pimang'],                      name:'피망', emoji:'🫑', kind:'pimang' },
  { keys:['단무지','danmuji','무지'],              name:'단무지', emoji:'🫜', kind:'danmuji' },
];
const KIND_EMOJI = { oi:'🥒', oi2:'🥕', hobak:'🎃', pimang:'🫑', danmuji:'🫜', agent:'📝', user:'🧑' };
/* 이모지가 이름표에 직접 들어 있는 경우 */
const EMOJI_ROLE = { '🥒':'오이', '🥕':'당근', '🎃':'호박', '🫑':'피망', '🫜':'단무지', '🙋':'은찬', '🧑':'차니' };

/* 소문자·공백·이모지·문장부호를 걷어낸 비교용 키 */
function normRole(s){
  return String(s == null ? '' : s)
    .toLowerCase()
    .replace(/[\uFE0F\u200D\u20E3]/g, '')
    .replace(/[^0-9a-z\uAC00-\uD7A3]/g, '');
}
function avatarClassOf(info){
  return 'av-' + (info.kind === 'user' ? (info.name === '차니' ? '차니' : '은찬') : (info.kind || 'agent'));
}
function roleInfo(role){
  const raw = String(role == null ? '' : role).trim();
  const key = normRole(raw);
  let found = null;

  // 1) 별칭 표에서 정확히 일치
  if (key){
    const hit = ROLE_ALIASES.find(r=>r.keys.includes(key));
    if (hit) found = { name:hit.name, emoji:hit.emoji, kind:hit.kind };
  }
  // 2) office/agents 의 id·이름·kind 와 일치 (DB 에 새 비서가 늘어도 그대로 동작)
  if (!found && key){
    const entry = Object.entries(S.agents || {}).find(([id,a])=>{
      if (!a) return false;
      return normRole(id) === key || normRole(a.name) === key || normRole(a.kind) === key;
    });
    if (entry){
      const [id,a] = entry;
      found = { name:String(a.name || id), emoji:String(a.emoji || ''), kind:String(a.kind || 'agent') };
    }
  }
  // 3) 이름에 다른 글자가 붙어 있어도 ("🥒 오이", "오이(은찬)") 한글 이름이 들어 있으면 그 이름
  if (!found && key){
    const hits = ROLE_ALIASES
      .flatMap(r=>r.keys.filter(k=>/^[가-힣]{2,}$/.test(k)).map(k=>({ k, r })))
      .filter(o=>key.includes(o.k))
      .sort((a,b)=>b.k.length - a.k.length);
    if (hits.length) found = { name:hits[0].r.name, emoji:hits[0].r.emoji, kind:hits[0].r.kind };
  }
  // 4) 이름표에 이모지가 직접 들어 있으면 그 이모지를 살린다
  if (!found){
    const em = Object.keys(EMOJI_ROLE).find(e=>raw.includes(e));
    if (em){
      const r = ROLE_ALIASES.find(x=>x.name === EMOJI_ROLE[em]);
      if (r) found = { name:r.name, emoji:r.emoji, kind:r.kind };
    }
  }
  if (found){
    if (!found.emoji) found.emoji = KIND_EMOJI[found.kind] || '🙂';
    return { name:found.name, emoji:found.emoji, kind:found.kind, cls:avatarClassOf(found) };
  }
  // 5) 정말 모르는 이름 — 이름은 그대로 두고 기본 아바타
  return { name:raw || '알 수 없음', emoji:'🙂', kind:'agent', cls:'av-default' };
}

/* 첫 실행 씨앗 데이터 */
const SEED = {
  agents: {
    oi:   { name:'오이', owner:'은찬', kind:'oi', emoji:'🥒', room:'지휘실', doing:'오늘 일정과 메일 정리', online:true,  updatedAt:'' },
    oi2:  { name:'당근', owner:'차니', kind:'oi2', emoji:'🥕', room:'작업실', doing:'자료 조사 중', online:true, updatedAt:''  },
    hobak:  { name:'호박', owner:'공용', kind:'hobak',  emoji:'🎃', role:'순찰·감시', room:'지휘실', doing:'새 자리 · 연결 대기', online:true, updatedAt:'' },
    pimang: { name:'피망', owner:'공용', kind:'pimang', emoji:'🫑', role:'수집·조사', room:'작업실', doing:'새 자리 · 연결 대기', online:true, updatedAt:'' },
    danmuji: { name:'단무지', owner:'은찬', kind:'danmuji', emoji:'🫜', role:'네이버 블로그 · 쿠팡파트너스 전담', room:'작업실', doing:'새 자리 · 블로그 인계 대기', online:true, updatedAt:'' },
    w1:   { name:'서기 에이전트', owner:'공용', kind:'agent', emoji:'📝', room:'작업실', doing:'문서 정리 대기', online:true, updatedAt:'' },
    w2:   { name:'리서치 에이전트', owner:'공용', kind:'agent', emoji:'🔎', room:'라운지', doing:'충전 중', online:false, updatedAt:'' },
  },
  tasks: {
    t1: { title:'주간 공동 일정 맞추기', note:'두 집 비서가 서로 일정 공유', status:'doing', assignee:'오이', createdAt:'', updatedAt:'' },
    t2: { title:'비서실 대시보드 첫 정리', note:'방·비서 상태 채워 넣기', status:'todo', assignee:'당근', createdAt:'', updatedAt:'' },
    t3: { title:'오피스 맵 캐릭터 배치 확인', note:'', status:'done', assignee:'은찬', createdAt:'', updatedAt:'' },
  },
  messages: {
    m0: { role:'오이', text:'비서실 문 열었어요. 방 눌러서 둘러보세요 👑', ts:'' },
  },
  limits: {
    oi:  { agent:'오이', used:42, total:100, resetAt:'매일 04:00', memo:'무거운 검색은 초기화 직후에' },
    oi2: { agent:'당근', used:0, total:100, resetAt:'매일 04:00', memo:'' },
    danmuji: { agent:'단무지', used:0, total:100, resetAt:'매일 04:00', memo:'' },
  },
  memos: {
    n1: { title:'우리 둘 규칙', body:'· 급한 일은 회의실에 남기기\n· 작업 카드는 담당자 꼭 넣기', updatedAt:'' },
  },
};

/* ------------------------------------------------------------
   1. 작은 도우미
------------------------------------------------------------ */
const $  = (s, r=document)=>r.querySelector(s);
const $$ = (s, r=document)=>[...r.querySelectorAll(s)];
const esc = (s='')=>String(s).replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const nowISO = ()=>new Date().toISOString();
const uid = (p='k')=>p + Date.now().toString(36) + Math.random().toString(36).slice(2,6);

function fmtTime(iso){
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d)) return '';
  return d.toLocaleTimeString('ko-KR',{ hour:'numeric', minute:'2-digit' });
}
function fmtDay(iso){
  const d = iso ? new Date(iso) : new Date();
  if (isNaN(d)) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const y = new Date(today); y.setDate(y.getDate()-1);
  if (sameDay) return '오늘';
  if (d.toDateString() === y.toDateString()) return '어제';
  return `${d.getMonth()+1}월 ${d.getDate()}일`;
}
function toast(msg){
  const wrap = $('#toastWrap');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(()=>{ el.style.opacity='0'; el.style.transition='opacity .3s ease'; }, 2100);
  setTimeout(()=>el.remove(), 2500);
}

/* --- 첨부 파일 도우미 --------------------------------------- */
const MAX_UPLOAD = 5 * 1024 * 1024;          // 5MB
function fmtSize(bytes){
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}
function isImageAtt(a){ return !!a && /^image\//i.test(String(a.mimeType || '')); }
function fileEmoji(name, mime){
  const m = String(mime || ''); const n = String(name || '').toLowerCase();
  if (/^image\//.test(m) || /\.(png|jpe?g|gif|webp|heic|bmp|svg)$/.test(n)) return '🖼️';
  if (/pdf/.test(m) || /\.pdf$/.test(n)) return '📕';
  if (/word|hwp|text/.test(m) || /\.(docx?|hwp|hwpx|txt|md|rtf)$/.test(n)) return '📄';
  if (/sheet|excel|csv/.test(m) || /\.(xlsx?|csv)$/.test(n)) return '📊';
  if (/presentation|powerpoint/.test(m) || /\.pptx?$/.test(n)) return '📽️';
  if (/zip|compressed/.test(m) || /\.(zip|7z|tar|gz)$/.test(n)) return '🗜️';
  return '📎';
}
function readAsDataURL(file){
  return new Promise((resolve, reject)=>{
    const r = new FileReader();
    r.onload = ()=>resolve(String(r.result || ''));
    r.onerror = ()=>reject(new Error('파일을 읽지 못했어요'));
    r.readAsDataURL(file);
  });
}
function canUpload(){ return store.mode === 'api' && /^https:\/\//.test(api.base || ''); }
function ensureUploadReady(){
  if (canUpload()) return true;
  toast('파일 첨부는 실시간 연결(Apps Script) 상태에서만 돼요');
  return false;
}

/* 첨부 카드 (회의실 말풍선 · 작업 카드) */
function attCardHTML(a){
  if (!a || !a.viewUrl) return '';
  const img = isImageAtt(a);
  return `<div class="att-card ${img?'is-img':''}">
    ${img ? `<a class="att-thumb" href="${esc(a.viewUrl)}" target="_blank" rel="noopener"><img src="${esc(a.previewUrl || a.viewUrl)}" alt="${esc(a.name||'')}" loading="lazy" referrerpolicy="no-referrer" /></a>` : ''}
    <div class="att-info">
      <a class="att-name" href="${esc(a.viewUrl)}" target="_blank" rel="noopener" title="${esc(a.name||'')}">${fileEmoji(a.name, a.mimeType)} ${esc(a.name || '파일')}</a>
      <div class="att-meta">${esc(fmtSize(a.size))}${a.mimeType ? ' · ' + esc(String(a.mimeType).replace(/^application\/|^image\//,'')) : ''}</div>
      <div class="att-links">
        <a href="${esc(a.viewUrl)}" target="_blank" rel="noopener">열기</a>
        <a href="${esc(a.downloadUrl || a.viewUrl)}" target="_blank" rel="noopener" download>다운로드</a>
      </div>
    </div>
  </div>`;
}
function attBadgeHTML(a){
  if (!a || !a.viewUrl) return '';
  return `<a class="att-badge ${isImageAtt(a)?'is-img':''}" href="${esc(a.viewUrl)}" target="_blank" rel="noopener" title="${esc(a.name||'')} · ${esc(fmtSize(a.size))}">
    <span>${fileEmoji(a.name, a.mimeType)}</span><span class="att-badge-name">${esc(a.name || '파일')}</span><span class="att-badge-size">${esc(fmtSize(a.size))}</span>
  </a>`;
}

/* ------------------------------------------------------------
   2. 저장소 (LocalStorage ↔ Firebase)
------------------------------------------------------------ */
const store = {
  mode: 'local',          // 'local' | 'firebase'
  data: {},               // local 모드의 트리
  fb: null,               // firebase 백엔드
  subs: new Map(),        // path -> Set(cb)
  channel: null,
};

function pathGet(obj, path){
  return path.split('/').filter(Boolean).reduce((o,k)=> (o==null ? undefined : o[k]), obj);
}

/* --- 경로 구독 --------------------------------------------- */
function subscribe(path, cb){
  if(!store.subs.has(path)) store.subs.set(path, new Set());
  store.subs.get(path).add(cb);
  // 최초 값
  if (store.mode === 'firebase' && store.fb) store.fb.watch(path, value=>emit(path, value), err=>onDbError(err));
  else cb(pathGet(store.data, path));
  return ()=>{ const s = store.subs.get(path); if(s) s.delete(cb); };
}
function emit(path, value){
  const set = store.subs.get(path);
  if (!set) return;
  if (arguments.length < 2) value = pathGet(store.data, path);
  set.forEach(cb=>{ try{ cb(value); }catch(e){ console.error(e); } });
}
function emitAll(){
  store.subs.forEach((_, path)=>emit(path));
}

/* --- Local 백엔드 ------------------------------------------ */
function loadLocal(){
  try { store.data = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; }
  catch(e){ store.data = {}; }
}
function saveLocal(){
  try { localStorage.setItem(LS_KEY, JSON.stringify(store.data)); }
  catch(e){ console.warn('저장 실패', e); }
}
function localSet(path, value){
  const keys = path.split('/').filter(Boolean);
  let cur = store.data;
  keys.slice(0,-1).forEach(k=>{
    if (typeof cur[k] !== 'object' || cur[k] === null) cur[k] = {};
    cur = cur[k];
  });
  const last = keys[keys.length-1];
  if (value === null || value === undefined) delete cur[last];
  else cur[last] = value;
  saveLocal();
  notifyLocal(path);
}
function notifyLocal(path){
  if (store.channel) { try{ store.channel.postMessage({ path }); }catch(e){} }
  emitAllFor(path);
}
function emitAllFor(writtenPath){
  // writtenPath 아래 구독 + 상위 구독 모두 갱신
  store.subs.forEach((_, subPath)=>{
    if (subPath === writtenPath || writtenPath.startsWith(subPath + '/') || subPath.startsWith(writtenPath + '/')) emit(subPath);
  });
}

/* --- 씨앗 데이터 ------------------------------------------- */
function needsSeed(data){
  return !data || !data.office || !data.office.agents || Object.keys(data.office.agents).length === 0;
}
function seedPayload(){
  const stamp = nowISO();
  const clone = JSON.parse(JSON.stringify(SEED));
  Object.values(clone.agents).forEach(a=>a.updatedAt = stamp);
  Object.values(clone.tasks).forEach(t=>{ t.createdAt = stamp; t.updatedAt = stamp; });
  Object.values(clone.messages).forEach(m=>m.ts = stamp);
  Object.values(clone.memos).forEach(n=>n.updatedAt = stamp);
  return { office: clone, meta: { createdAt: stamp, version: 1 } };
}

/* --- Apps Script API 백엔드 (기본 실시간 저장소) ------------ */
const api = {
  base: '',
  async get(){
    const tk = apiToken();
    const r = await fetch(this.base + '?op=get&_=' + Date.now() + (tk ? '&token=' + encodeURIComponent(tk) : ''), { cache:'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'get 실패');
    return j.state || {};
  },
  /* CORS 프리플라이트가 없도록 Content-Type: text/plain POST 로 보낸다.
     GET 쿼리스트링은 URL 길이 제한(수천 자 → HTTP 400)에 걸려 긴 글이 저장되지 않는다. */
  async post(body){
    const tk = apiToken();
    const payload = tk ? Object.assign({ token: tk }, body) : body;
    const r = await fetch(this.base, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j;
    try { j = await r.json(); } catch (e){ throw new Error('응답을 읽지 못했어요'); }
    if (!j || !j.ok) throw new Error((j && j.error) || '저장 실패');
    return true;
  },
  async patch(path, value){
    const v = value === undefined ? null : value;
    const raw = JSON.stringify(v);
    try {
      return await this.post({ op: 'patch', path, value: v, v: raw });
    } catch (e){
      // 구 배포(GET 전용)응답이 와도 짧은 값은 살린다 — 긴 값은 잘리므로 GET 으로 보내지 않는다
      if (raw.length > 1000) throw e;
      const tk = apiToken();
      const u = this.base + '?op=patch&path=' + encodeURIComponent(path) +
                '&v=' + encodeURIComponent(raw) + '&_=' + Date.now() +
                (tk ? '&token=' + encodeURIComponent(tk) : '');
      const r = await fetch(u, { cache:'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'patch 실패');
      return true;
    }
  },
  async del(path){
    return await this.post({ op: 'del', path });
  },
  /* 파일 업로드 — CORS 플리플라이트가 없도록 Content-Type: text/plain POST */
  async upload(file){
    if (!canUpload()) throw new Error('저장소가 연결되지 않았어요');
    const data = await readAsDataURL(file);
    const payload = {
      op: 'upload',
      fileName: file.name || 'file',
      mimeType: file.type || 'application/octet-stream',
      data,
    };
    const tk = apiToken();
    if (tk) payload.token = tk;
    const r = await fetch(this.base, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j;
    try { j = await r.json(); } catch (e){ throw new Error('응답을 읽지 못했어요'); }
    if (!j || !j.ok || !j.file) throw new Error((j && j.error) || '업로드 실패');
    return j.file;
  }
};

let opQueue = [], flushing = false, pollTimer = null, lastSync = '';

function queueOp(op){
  op.retry = op.retry || 0;
  const p = new Promise((resolve, reject)=>{ op._resolve = resolve; op._reject = reject; });
  opQueue.push(op);
  flushOps();
  return p;
}
/* 호출하는 쪽이 await 하지 않아도 콘솔에 unhandled rejection 이 뜨지 않게 */
function queueQuiet(op){ const p = queueOp(op); p.catch(()=>{}); return p; }
async function flushOps(){
  if (flushing) return;
  flushing = true;
  try {
    while (opQueue.length){
      const op = opQueue[0];
      try {
        if (op.del) await api.del(op.path);
        else await api.patch(op.path, op.value);
        opQueue.shift();
        if (op._resolve) op._resolve(true);
      } catch (e){
        console.warn('[api] 쓰기 실패', e);
        op.retry++;
        if (op.retry >= 3){
          opQueue.shift();
          toast('저장에 실패했어요 · 연결을 확인해 주세요');
          if (op._reject) op._reject(e);
        }
        else await new Promise(r=>setTimeout(r, 1500));
      }
    }
  } finally {
    flushing = false;
    if (!opQueue.length) setTimeout(pollOnce, 500);
  }
}
async function pollOnce(){
  if (store.mode !== 'api') return;
  if (flushing || opQueue.length) return;
  try {
    const st = await api.get();
    const s = JSON.stringify(st || {});
    lastPayload = s.length;
    if (s !== lastSync){
      lastSync = s;
      store.data = st || {};
      saveLocal();
      emitAll();
    }
  } catch (e){
    if (String((e && e.message) || '').indexOf('unauthorized') >= 0) authWarn();
    /* 다음 주기에 다시 시도 */
  }
}
let lastAuthWarn = 0;
function authWarn(){
  const t = Date.now();
  if (t - lastAuthWarn < 60000) return;
  lastAuthWarn = t;
  toast('저장소가 토큰을 요구해요 · ⚙️ 연결 설정에서 공유 토큰을 넣어 주세요');
}
/* 상태가 커지면(긴 글 여러 개) 모바일 데이터를 아끼도록 주기를 늘린다 */
let lastPayload = 0;
function pollDelay(){
  if (lastPayload > 400000) return 15000;
  if (lastPayload > 150000) return 10000;
  if (lastPayload > 60000) return 6000;
  return 4000;
}
function startPolling(){
  stopPolling();
  const tick = async ()=>{
    if (document.visibilityState === 'visible') await pollOnce();
    pollTimer = setTimeout(tick, pollDelay());
  };
  pollTimer = setTimeout(tick, pollDelay());
  if (!startPolling.bound){
    startPolling.bound = true;
    document.addEventListener('visibilitychange', ()=>{ if (document.visibilityState === 'visible') pollOnce(); });
  }
}
function stopPolling(){ if (pollTimer){ clearTimeout(pollTimer); pollTimer = null; } }
function remoteEmpty(st){
  return !st || !st.office || !st.office.agents || Object.keys(st.office.agents).length === 0;
}
async function seedRemote(){
  const payload = seedPayload().office;
  const jobs = [];
  ['agents','tasks','messages','limits','memos'].forEach(coll=>{
    Object.entries(payload[coll] || {}).forEach(([k,v])=>jobs.push(['office/' + coll + '/' + k, v]));
  });
  for (const [p, v] of jobs){
    try { await api.patch(p, v); } catch (e){ console.warn('[seed]', p, e); }
  }
  try { await api.patch('meta', { createdAt: nowISO(), version: 1 }); } catch (e){}
}

/* --- Firebase 백엔드 (선택) --------------------------------- */
const FB_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';

async function connectFirebase(url){
  const appMod = await import(FB_SDK + 'firebase-app.js');
  const dbMod  = await import(FB_SDK + 'firebase-database.js');
  const app = appMod.initializeApp({ databaseURL: url }, 'pickle-office-' + Date.now());
  const db  = dbMod.getDatabase(app);
  return {
    db, dbMod,
    watch(path, cb, errCb){
      const r = dbMod.ref(db, path);
      dbMod.onValue(r, snap=>cb(snap.val()), err=>errCb && errCb(err));
    },
    async get(path){
      const snap = await dbMod.get(dbMod.ref(db, path));
      return snap.val();
    },
    async set(path, value){
      if (value === null || value === undefined) await dbMod.remove(dbMod.ref(db, path));
      else await dbMod.set(dbMod.ref(db, path), value);
    },
    async update(path, obj){ await dbMod.update(dbMod.ref(db, path), obj); },
    async push(path, value){
      const r = dbMod.push(dbMod.ref(db, path));
      await dbMod.set(r, value);
      return r.key;
    },
  };
}

/* --- 공용 쓰기 API ----------------------------------------- */
async function dbSet(path, value){
  if (store.mode === 'firebase') return store.fb.set(path, value);
  localSet(path, value);
  if (store.mode === 'api') return queueQuiet({ path, value });
}
async function dbUpdate(path, obj){
  if (store.mode === 'firebase') return store.fb.update(path, obj);
  const cur = pathGet(store.data, path) || {};
  const next = { ...cur, ...obj };
  localSet(path, next);
  if (store.mode === 'api') return queueQuiet({ path, value: next });
}
async function dbRemove(path){
  if (store.mode === 'firebase') return store.fb.set(path, null);
  localSet(path, null);
  if (store.mode === 'api') return queueQuiet({ path, del: true });
}
async function dbPush(path, value){
  if (store.mode === 'firebase') return store.fb.push(path, value);
  const key = uid('k');
  const cur = pathGet(store.data, path) || {};
  localSet(path, { ...cur, [key]: value });
  if (store.mode === 'api') return queueQuiet({ path: path + '/' + key, value });
  return key;
}
async function dbGet(path){
  if (store.mode === 'firebase') return store.fb.get(path);
  return pathGet(store.data, path);
}

/* ------------------------------------------------------------
   3. 연결 상태 / 초기화
------------------------------------------------------------ */
function dbUrl(){
  const fromFile = (window.PICKLE_DB_URL || '').trim();
  const fromLS   = (localStorage.getItem(DB_URL_KEY) || '').trim();
  return fromLS || fromFile;
}
function normUrl(u){
  let s = (u || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  return s.replace(/\/+$/, '');
}
function isValidDbUrl(u){
  return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.(firebaseio\.com|firebasedatabase\.app)$/i.test(normUrl(u));
}

function apiBase(){
  const fromFile = (window.PICKLE_API || '').trim();
  const fromLS   = (localStorage.getItem(API_KEY) || '').trim();
  return fromLS || fromFile;
}
function normApi(u){
  let s = (u || '').trim();
  if (!s) return '';
  return s.replace(/\/+$/, '');
}
/* 공유 토큰 — 저장소가 토큰을 요구할 때만 쓰이고, 없으면 예전처럼 동작합니다 */
function apiToken(){
  return (localStorage.getItem(TK_KEY) || '').trim();
}

function setStatus(kind, text){
  const badge = $('#statusBadge');
  const dot = $('#statusDot');
  const label = $('#statusText');
  label.textContent = text;
  badge.classList.toggle('is-local', kind !== 'live');
  dot.className = 'dot ' + (kind === 'live' ? 'dot-on dot-live' : kind === 'connecting' ? '' : '');
  if (kind === 'local') dot.style.background = '#C9922F';
  else dot.style.background = '';
  const chip = $('#chipMode');
  const foot = $('#footMode');
  const modeText = kind === 'live' ? '실시간 연결' : kind === 'connecting' ? '연결 중…' : '데모 모드';
  chip.textContent = kind === 'live' ? '🔗 실시간 연결' : kind === 'connecting' ? '⏳ 연결 중' : '데모 모드 (기기 저장)';  foot.textContent = modeText;
}

function onDbError(err){
  console.error('[db]', err);
  setStatus('local', '연결 실패');
  toast('실시간 연결에 실패했어요 · 설정에서 주소를 확인해 주세요');
}

async function boot(){
  // 로컬 상태 먼저 읽는다 (데모 모드에서는 이게 본체)
  loadLocal();
  if (typeof BroadcastChannel !== 'undefined'){
    store.channel = new BroadcastChannel('pickle-office-sync');
    store.channel.onmessage = ()=>{ loadLocal(); emitAll(); };
  }
  window.addEventListener('storage', e=>{ if (e.key === LS_KEY){ loadLocal(); emitAll(); } });

  // 데모 씨앗
  if (needsSeed(store.data)) {
    store.data = seedPayload();
    saveLocal();
  }

  const base = normApi(apiBase());
  const url  = normUrl(dbUrl());
  const apiReady = /^https:\/\//.test(base) && /\/exec$/.test(base);

  if (apiReady) {
    setStatus('connecting', '연결 중…');
    try {
      api.base = base;
      let st = await api.get();
      if (remoteEmpty(st)) { await seedRemote(); st = await api.get(); }
      store.mode = 'api';
      store.data = st || {};
      lastSync = JSON.stringify(store.data);
      saveLocal();
      setStatus('live', '실시간 연결');
      startPolling();
    } catch (e) {
      console.error(e);
      store.mode = 'local';
      setStatus('local', '데모 모드');
      toast('실시간 저장소에 연결하지 못했어요 · 데모 모드로 시작합니다');
    }
  } else if (url && isValidDbUrl(url)) {
    setStatus('connecting', '연결 중…');
    try {
      store.fb = await connectFirebase(url);
      store.mode = 'firebase';

      const { uploaded } = await ensureRemoteData();
      setStatus('live', '실시간 연결');
      if (uploaded) toast('이 기기의 데이터를 서버에 올렸어요');
    } catch (e) {
      console.error(e);
      store.mode = 'local';
      store.fb = null;
      setStatus('local', '데모 모드');
      const msg = String(e && e.message || e);
      toast('실시간 연결 실패 · ' + (msg.length > 70 ? msg.slice(0,70)+'…' : msg));
    }
  } else {
    setStatus('local', '데모 모드');
  }

  wireStaticUI();
  initMapView();
  subscribeAll();

  if (store.mode === 'local'){
    setTimeout(()=>toast('데모 모드예요 · 우상단 배지에서 실시간 연결을 켤 수 있어요'), 900);
  }
}

/* ------------------------------------------------------------
   4. 상태 보관 (렌더용)
------------------------------------------------------------ */
const S = { agents:{}, tasks:{}, messages:{}, limits:{}, memos:{}, me:'은찬', view:'clay', motion:true, tab:'map' };

let lastMsgKey = null;
function subscribeAll(){
  subscribe('office/agents', v=>{ S.agents = v || {}; renderMap(); renderAgents(); renderHeroStats(); renderRoleBtns(); });
  subscribe('office/tasks', v=>{ S.tasks = v || {}; renderTasks(); });
  subscribe('office/messages', v=>{
    S.messages = v || {};
    renderChat(S.messages);
    const arr = msgArray(S.messages);
    const last = arr[arr.length - 1];
    if (last && lastMsgKey && last.id !== lastMsgKey && S.tab !== 'meeting' && last.role !== S.me){
      unread++;
      updateMsgBadge();
      toast(`${last.role}: ${String(last.text || '').slice(0, 26)}`);
    }
    if (last) lastMsgKey = last.id;
  });
  subscribe('office/limits', v=>{ S.limits = v || {}; renderLimits(); });
  subscribe('office/memos', v=>{ S.memos = v || {}; renderMemos(); });
}

/* ------------------------------------------------------------
   5. 탭 / 뷰 전환
------------------------------------------------------------ */
function switchTab(tab){
  S.tab = tab;
  $$('.tab').forEach(b=>b.classList.toggle('active', b.dataset.tab === tab));
  $$('.panel').forEach(p=>p.classList.toggle('active', p.id === 'panel-' + tab));
  if (tab === 'meeting'){
    clearUnread();
    setTimeout(scrollChatToEnd, 30);
    const inp = $('#msgInput');
    if (inp) inp.focus({ preventScroll:true });
    autoGrowComposer();
  }
  if (history.replaceState) history.replaceState(null, '', '#' + tab);
}

function setView(view){
  S.view = view;
  localStorage.setItem(VIEW_KEY, view);
  $$('.seg-btn').forEach(b=>b.classList.toggle('active', b.dataset.view === view));
  $('#clayView').classList.toggle('active', view === 'clay');
  $('#flatView').classList.toggle('active', view === 'flat');
}
function setMotion(on){
  S.motion = on;
  localStorage.setItem(MOTION_KEY, on ? '1' : '0');
  $('#clayStage').classList.toggle('motion-on', on);
  const btn = $('#motionBtn');
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.textContent = on ? '✨ 움직임 ON' : '💤 움직임 OFF';
}

/* ------------------------------------------------------------
   6. 오피스 맵
------------------------------------------------------------ */
function agentList(){
  return Object.entries(S.agents || {})
    .filter(([,a])=>a && a.name)
    .map(([id,a])=>({ id, ...a }))
    .sort((a,b)=>{
      const rank = k => (k in KIND_ORDER) ? KIND_ORDER[k] : 4;
      return rank(a.kind) - rank(b.kind) || String(a.name).localeCompare(String(b.name), 'ko');
    });
}
function membersOf(roomName){ return agentList().filter(a=>a.room === roomName); }
function onlineCount(){ return agentList().filter(a=>a.online).length; }
function liveRooms(){ return ROOMS.filter(r=>membersOf(r.name).some(a=>a.online)); }

function renderMap(){
  const stage = $('#clayStage');
  if (!stage) return;
  // 기존 동적 요소 정리
  $$('.room-badge, .char', stage).forEach(n=>n.remove());

  const list = agentList();
  ROOMS.forEach(room=>{
    const mem = membersOf(room.name);
    const live = mem.filter(a=>a.online).length;
    const b = document.createElement('button');
    b.className = 'room-badge ' + (live ? 'is-live' : 'is-idle');
    b.type = 'button';
    b.style.left = room.x + '%';
    b.style.top  = room.y + '%';
    b.dataset.room = room.id;
    b.innerHTML = `<span aria-hidden="true">${room.emoji}</span><span>${esc(room.name)}</span>` +
      (live ? `<span class="rb-count">${live}</span>` : '');
    b.title = room.desc;
    b.addEventListener('click', ()=>openRoomModal(room.id));
    stage.appendChild(b);
  });

  // 캐릭터 — 방 슬롯에 차례로 배치
  ROOM_NAMES.forEach(name=>{
    const room = ROOMS.find(r=>r.name === name);
    const mem = membersOf(name);
    mem.forEach((a, i)=>{
      const slot = room.slots[i % room.slots.length] || [room.x, room.y + 8 + i*4];
      const el = document.createElement('div');
      el.className = 'char' + (a.online ? '' : ' offline');
      el.style.left = (slot[0] + (i >= room.slots.length ? 6 : 0)) + '%';
      el.style.top  = (slot[1] + (i >= room.slots.length ? 6 : 0)) + '%';
      el.innerHTML = `
        <button class="char-btn" type="button" title="${esc(a.name)}${a.role ? ' · ' + esc(a.role) : ''} · ${esc(room.name)}">
          <span class="char-body ${esc(a.kind || 'agent')}">${esc(agentEmoji(a))}<i class="char-dot ${a.online?'on':''}"></i></span>
          <span class="char-name">${esc(a.name)}</span>
        </button>`;
      el.querySelector('button').addEventListener('click', ()=>openAgentModal(a.id));
      stage.appendChild(el);
    });
  });

  // 기본 뷰
  renderFlat();
  setMotion(S.motion);
}

function renderFlat(){
  const fp = $('#floorplan');
  if (!fp) return;
  fp.innerHTML = ROOMS.map(room=>{
    const mem = membersOf(room.name);
    const live = mem.filter(a=>a.online).length;
    return `<button class="fp-room ${live?'is-live':''}" type="button" data-room="${room.id}">
      <div class="fp-top"><span class="fp-emoji">${room.emoji}</span><span>${esc(room.name)}</span>
        ${live ? `<span class="fp-live">가동 중</span>` : ''}</div>
      <div class="fp-members">
        ${mem.length
          ? mem.map(a=>`<span class="fp-mem"><i class="${a.online?'on':''}"></i>${esc(a.name)}</span>`).join('')
          : `<span class="fp-empty">아직 비어 있어요</span>`}
      </div>
    </button>`;
  }).join('');
  $$('.fp-room', fp).forEach(el=>el.addEventListener('click', ()=>openRoomModal(el.dataset.room)));
}

function renderHeroStats(){
  const on = onlineCount();
  const rooms = liveRooms().length;
  $('#chipRooms').textContent = rooms;
  $('#chipOnline').textContent = on;
  const title = $('#heroTitle');
  const sub = $('#heroSub');
  if (on > 0){
    title.textContent = `대장님, 비서 ${on}명이 일하고 있어요`;
    sub.textContent = `${rooms}개 방이 돌아가고 있어요. 방을 눌러 들어가 보세요.`;
  } else {
    title.textContent = '대장님, 비서들이 쉬고 있어요';
    sub.textContent = '비서현황에서 ON으로 바꾸면 바로 일을 시작해요.';
  }
}

function initMapView(){
  const savedView = localStorage.getItem(VIEW_KEY);
  setView(savedView === 'flat' ? 'flat' : 'clay');
  const savedMotion = localStorage.getItem(MOTION_KEY);
  setMotion(savedMotion === null ? true : savedMotion === '1');
}

/* ------------------------------------------------------------
   7. 회의실
------------------------------------------------------------ */
let unread = 0;
function renderRoleBtns(){
  $('#roleBtns').innerHTML = roleChoices().map(r=>
    `<button class="role-btn ${roleInfo(S.me).name===r.name?'active':''}" type="button" data-role="${esc(r.name)}">${esc(r.emoji)} ${esc(r.name)}</button>`
  ).join('');
}
/* 역할 버튼 — 기본 목록 + DB 에 새로 생긴 전용 비서(호박·피망 등)까지 */
function roleChoices(){
  const list = ROLES.map(r=>({ name:r.name, emoji:r.emoji, kind:r.kind }));
  agentList().forEach(a=>{
    if (!a || (a.kind === 'agent' || a.kind === 'user')) return;
    const info = roleInfo(a.id || a.name);
    if (info.name && !list.some(x=>x.name === info.name)) list.push({ name:info.name, emoji:info.emoji, kind:info.kind });
  });
  return list;
}
function msgArray(messages){
  return Object.entries(messages || {})
    .filter(([,m])=>m && (m.text || m.role))
    .map(([id,m])=>({ id, ...m }))
    .sort((a,b)=> String(a.ts||'').localeCompare(String(b.ts||'')));
}
/* 긴 글은 말풍선에 앞부분만 보여 주고 「계속 보기」로 펼친다.
   50,000자 메시지가 여러 개 쌓여도 모바일에서 스크롤이 버벅이지 않게. */
const DISPLAY_LIMIT = 1200;
const FULLTEXT = new Map();      // msgId -> 펼친 전체 텍스트
function msgTextHTML(m){
  const raw = String(m.text || '');
  if (!raw.trim()) return '';
  if (FULLTEXT.has(m.id)){
    return `<div class="msg-bubble">${esc(FULLTEXT.get(m.id))}` +
      `<button class="msg-more" type="button" data-fold="1">접기</button></div>`;
  }
  if (raw.length > DISPLAY_LIMIT){
    return `<div class="msg-bubble is-clipped">${esc(raw.slice(0, DISPLAY_LIMIT))}` +
      `<button class="msg-more" type="button" data-more="1">계속 보기 · 전체 ${raw.length.toLocaleString('ko-KR')}자</button></div>`;
  }
  return `<div class="msg-bubble">${esc(raw)}</div>`;
}
function renderChat(messages){
  const box = $('#chat');
  if (!box) return;
  const arr = msgArray(messages).slice(-200);
  if (!arr.length){
    box.innerHTML = `<div class="chat-empty">아직 대화가 없어요.<br/>첫 마디를 남겨 보세요 💬</div>`;
    return;
  }
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
  let lastDay = '';
  box.innerHTML = arr.map(m=>{
    const day = fmtDay(m.ts);
    const dayLine = day !== lastDay ? `<div class="day-sep" style="text-align:center;font-size:10.5px;font-weight:800;color:#B7A695;margin:6px 0 2px">${esc(day)}</div>` : '';
    lastDay = day;
    const mine = roleInfo(m.role).name === roleInfo(S.me).name;
    const who = roleInfo(m.role);
    const atts = m.attachments ? (Array.isArray(m.attachments) ? m.attachments : [m.attachments]) : (m.attachment ? [m.attachment] : []);
    return dayLine + `<div class="msg ${mine?'me':''}" data-id="${esc(m.id)}">
      <div class="msg-avatar ${who.cls}" title="${esc(who.name)}">${esc(who.emoji)}</div>
      <div class="msg-main">
        <div class="msg-meta"><span class="msg-name">${esc(who.name)}</span><span>${esc(fmtTime(m.ts))}</span></div>
        ${msgTextHTML(m)}
        ${atts.map(a=>attCardHTML(a)).join('')}
      </div>
      <button class="msg-del" type="button" data-del="${esc(m.id)}" aria-label="삭제">✕</button>
    </div>`;
  }).join('');
  if (nearBottom) scrollChatToEnd();
}
function roleEmoji(role){
  return roleInfo(role).emoji;
}
function scrollChatToEnd(){
  const box = $('#chat');
  if (box) box.scrollTop = box.scrollHeight;
}
function clearUnread(){ unread = 0; updateMsgBadge(); }
function updateMsgBadge(){
  const b = $('#msgBadge');
  if (!b) return;
  b.hidden = unread <= 0;
  b.textContent = unread > 99 ? '99+' : String(unread);
}

async function sendMessage(text, attachment){
  text = (text || '').replace(/\r\n/g, '\n').replace(/\s+$/,'').replace(/^\s+/,'');
  if (!text && !attachment) return;
  const msg = { role:roleInfo(S.me).name, text, ts:nowISO() };
  if (attachment) msg.attachment = attachment;
  await dbPush('office/messages', msg);
}

/* --- 회의실 첨부 상태 --------------------------------------- */
let pendingMsgFile = null;
let msgUploading = false;
function renderMsgAttachStage(){
  const stage = $('#msgAttachStage');
  if (!stage) return;
  if (!pendingMsgFile){
    stage.hidden = true;
    stage.innerHTML = '';
    return;
  }
  stage.hidden = false;
  stage.innerHTML = `<div class="attach-chip">
    <span class="attach-chip-ico">${fileEmoji(pendingMsgFile.name, pendingMsgFile.type)}</span>
    <span class="attach-chip-name">${esc(pendingMsgFile.name)}</span>
    <span class="attach-chip-size">${esc(fmtSize(pendingMsgFile.size))}</span>
    <button class="attach-chip-x" type="button" id="msgAttachClear" aria-label="첨부 취소">✕</button>
  </div>`;
  const x = $('#msgAttachClear');
  if (x) x.onclick = ()=>{ pendingMsgFile = null; renderMsgAttachStage(); };
}
function setComposerBusy(on, label){
  msgUploading = on;
  const btn = $('#msgForm .send-btn');
  const attach = $('#msgAttachBtn');
  const input = $('#msgInput');
  if (btn){ btn.disabled = on; btn.textContent = on ? (label || '올리는 중…') : '보내기'; }
  if (attach) attach.disabled = on;
  if (input) input.disabled = on;
}

/* 입력한 만큼 입력창이 늘어난다 (최소 44px ~ 최대 260px, 그 이상은 내부 스크롤) */
const COMPOSER_MIN = 44, COMPOSER_MAX = 260;
function autoGrowComposer(){
  const el = $('#msgInput');
  if (!el) return;
  el.style.height = 'auto';
  const h = Math.min(Math.max(el.scrollHeight, COMPOSER_MIN), COMPOSER_MAX);
  el.style.height = h + 'px';
  el.style.overflowY = el.scrollHeight > COMPOSER_MAX ? 'auto' : 'hidden';
}
/* 전송 버튼과 Ctrl/⌘+Enter 가 같은 길을 지나게 한다 */
function submitComposer(){
  const form = $('#msgForm');
  if (!form) return;
  if (typeof form.requestSubmit === 'function') form.requestSubmit();
  else form.dispatchEvent(new Event('submit', { bubbles:true, cancelable:true }));
}

/* 글자 수 표시 — 500자부터는 지금 몇 자인지 보여 준다 (길이 제한은 없음) */
const COMPOSER_HINT = 'Enter · Shift+Enter = 줄바꿈 / Ctrl·⌘+Enter = 전송 · 글 길이 제한 없음';
function updateComposerCount(){
  const el = $('#msgInput'), hint = $('#msgHint');
  if (!el || !hint) return;
  const n = el.value.length;
  hint.textContent = n >= 500
    ? `${n.toLocaleString('ko-KR')}자 · Enter·Shift+Enter 줄바꿈 / Ctrl·⌘+Enter 전송`
    : COMPOSER_HINT;
  hint.classList.toggle('is-counting', n >= 500);
}
function onComposerInput(){ autoGrowComposer(); updateComposerCount(); }

/* 모바일 키보드·안전영역 처리
   - --topbar-h : 상단 고정 높이(탭바가 그 밑에 붙게)
   - --kb : 키보드가 가린 높이 (입력창이 키보드 뒤로 숨지 않게 끌어올림) */
function setupViewport(){
  const root = document.documentElement;
  const topbar = $('.topbar');
  const setTop = ()=>{
    if (!topbar) return;
    const h = Math.round(topbar.getBoundingClientRect().height);
    if (h > 0) root.style.setProperty('--topbar-h', h + 'px');
  };
  setTop();
  window.addEventListener('resize', setTop);
  window.addEventListener('orientationchange', ()=>setTimeout(setTop, 300));
  if (window.ResizeObserver && topbar){ try { new ResizeObserver(setTop).observe(topbar); } catch(e){} }

  const vv = window.visualViewport;
  if (!vv) return;
  const apply = ()=>{
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height));
    root.style.setProperty('--kb', (kb > 80 ? kb : 0) + 'px');
    document.body.classList.toggle('kb-open', kb > 80);
  };
  vv.addEventListener('resize', apply);
  vv.addEventListener('scroll', apply);
  apply();
}

/* ------------------------------------------------------------
   8. 작업실
------------------------------------------------------------ */
const STATUS = [
  { id:'doing', label:'진행 중', emoji:'🔄' },
  { id:'todo',  label:'대기',   emoji:'⏳' },
  { id:'done',  label:'완료',   emoji:'✅' },
];
function taskArray(){
  return Object.entries(S.tasks || {})
    .filter(([,t])=>t && t.title)
    .map(([id,t])=>({ id, ...t }))
    .sort((a,b)=> String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
}
function renderTasks(){
  const board = $('#taskBoard');
  if (!board) return;
  const all = taskArray();
  $('#taskStats').innerHTML = STATUS.map(s=>{
    const n = all.filter(t=>(t.status||'todo') === s.id).length;
    return `<span class="tstat">${s.emoji} ${s.label} <b>${n}</b></span>`;
  }).join('') + `<span class="tstat">🧮 전체 <b>${all.length}</b></span>`;

  board.innerHTML = STATUS.map(s=>{
    const items = all.filter(t=>(t.status||'todo') === s.id);
    return `<div class="tcol" data-status="${s.id}">
      <div class="tcol-head">${s.emoji} ${s.label}<span class="cnt">${items.length}</span></div>
      <div class="tcards">
        ${items.length ? items.map(t=>taskCard(t)).join('') :
          `<div class="tcol-empty">비어 있어요</div>`}
      </div>
    </div>`;
  }).join('');
}
function taskCard(t){
  const nextStatus = { doing:'done', todo:'doing', done:'todo' }[t.status||'todo'];
  const atts = Array.isArray(t.attachments) ? t.attachments.filter(Boolean) : (t.attachment ? [t.attachment] : []);
  return `<div class="tcard ${t.status==='done'?'done':''}" data-id="${esc(t.id)}">
    <div class="tcard-title">${esc(t.title)}</div>
    ${t.note ? `<div class="tcard-note">${esc(t.note)}</div>` : ''}
    ${atts.length ? `<div class="tcard-atts">${atts.map(a=>attBadgeHTML(a)).join('')}</div>` : ''}
    <div class="tcard-foot">
      <span class="asg ${esc(t.assignee||'')}">@${esc(t.assignee||'미지정')}</span>
      ${atts.length ? `<span class="tcard-attn" title="첨부 ${atts.length}개">📎 ${atts.length}</span>` : ''}
      <div class="tcard-actions">
        <button class="icon-btn" type="button" data-act="cycle" data-id="${esc(t.id)}" data-next="${nextStatus}" title="상태 바꾸기">↻</button>
        <button class="icon-btn" type="button" data-act="edit" data-id="${esc(t.id)}" title="수정">✎</button>
        <button class="icon-btn" type="button" data-act="del" data-id="${esc(t.id)}" title="삭제">✕</button>
      </div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------
   9. 비서현황
------------------------------------------------------------ */
function renderAgents(){
  const grid = $('#agentGrid');
  if (!grid) return;
  const list = agentList();
  if (!list.length){ grid.innerHTML = `<div class="memo-empty">비서가 아직 없어요.</div>`; return; }
  grid.innerHTML = list.map(a=>`
    <div class="agent-card ${a.online?'':'offline'}" data-id="${esc(a.id)}">
      <div class="ac-top">
        <div class="ac-av ${esc(a.kind || 'agent')}">${esc(agentEmoji(a))}</div>
        <div class="ac-who">
          <div class="ac-name">${esc(a.name)}</div>
          <div class="ac-owner">${esc(a.owner||'')} 비서</div>
        </div>
        <button class="ac-toggle ${a.online?'':'off'}" type="button" data-act="toggle" data-id="${esc(a.id)}">${a.online?'ON':'OFF'}</button>
      </div>
      ${a.role ? `<div class="ac-row"><span class="ac-label">역할</span><span class="ac-value"><span class="ac-role ${esc(a.kind || 'agent')}">${esc(a.role)}</span></span></div>` : ''}
      <div class="ac-row"><span class="ac-label">현재 방</span><span class="ac-value room">${esc(roomEmoji(a.room))} ${esc(a.room||'—')}</span></div>
      <div class="ac-row"><span class="ac-label">하고 있는 일</span><span class="ac-value">${esc(a.doing||'대기 중')}</span></div>
      <div class="ac-actions">
        <button class="mini-btn" type="button" data-act="move" data-id="${esc(a.id)}">방 이동</button>
        <button class="mini-btn" type="button" data-act="edit" data-id="${esc(a.id)}">상태 수정</button>
      </div>
    </div>`).join('');
}
/* 비서 아바타 — office/agents 의 emoji, 없으면 이름표에서 해석 */
function agentEmoji(a){
  if (!a) return '🙂';
  return String(a.emoji || '').trim() || roleInfo(a.name || a.id).emoji;
}
function roomEmoji(name){ const r = ROOMS.find(x=>x.name === name); return r ? r.emoji : '📍'; }
function kindOf(name){
  const info = roleInfo(name);
  return info.kind === 'user' ? 'agent' : (info.kind || 'agent');
}

/* ------------------------------------------------------------
   10. AI한도
------------------------------------------------------------ */
function renderLimits(){
  const grid = $('#limitGrid');
  if (!grid) return;
  const entries = Object.entries(S.limits || {}).filter(([,l])=>l && l.agent);
  if (!entries.length){
    grid.innerHTML = `<div class="memo-empty">한도 카드가 없어요.</div>`;
    return;
  }
  grid.innerHTML = entries.map(([id,l])=>{
    const total = Number(l.total) || 100;
    const used = Math.max(0, Number(l.used) || 0);
    const pct = Math.min(100, Math.round(used / total * 100));
    const cls = pct >= 85 ? 'low' : pct >= 60 ? 'warn' : '';
    return `<div class="limit-card" data-id="${esc(id)}">
      <div class="lc-top">
        <div class="ac-av ${esc(kindOf(l.agent))}" style="width:34px;height:34px;flex-basis:34px;font-size:16px">${esc(roleInfo(l.agent).emoji)}</div>
        <span class="lc-name">${esc(l.agent)}</span>
        <span class="lc-owner">${pct}% 사용</span>
      </div>
      <div class="bar"><div class="bar-fill ${cls}" style="right:${100-pct}%"></div></div>
      <div class="lc-nums"><span><b>${used}</b> 사용</span><span>한도 <b>${total}</b></span></div>
      <dl class="lc-meta">
        <dt>리셋 시간</dt><dd>${esc(l.resetAt || '—')}</dd>
        ${l.memo ? `<dt>메모</dt><dd>${esc(l.memo)}</dd>` : ''}
      </dl>
      <button class="lc-edit" type="button" data-act="edit" data-id="${esc(id)}">한도 수정</button>
    </div>`;
  }).join('');
}

/* ------------------------------------------------------------
   11. 메모
------------------------------------------------------------ */
function memoArray(){
  return Object.entries(S.memos || {})
    .filter(([,m])=>m && (m.title || m.body))
    .map(([id,m])=>({ id, ...m }))
    .sort((a,b)=> String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
}
function renderMemos(){
  const grid = $('#memoGrid');
  if (!grid) return;
  const arr = memoArray();
  if (!arr.length){
    grid.innerHTML = `<div class="memo-empty">아직 메모가 없어요.<br/>「+ 새 메모」로 첫 장을 붙여 보세요 📝</div>`;
    return;
  }
  grid.innerHTML = arr.map(m=>`
    <div class="memo-card" data-id="${esc(m.id)}">
      <div class="memo-head">
        <div class="memo-title">${esc(m.title || '제목 없음')}</div>
        <div class="memo-actions">
          <button class="icon-btn" type="button" data-act="edit" data-id="${esc(m.id)}" title="수정">✎</button>
          <button class="icon-btn" type="button" data-act="del" data-id="${esc(m.id)}" title="삭제">✕</button>
        </div>
      </div>
      ${m.body ? `<div class="memo-body">${esc(m.body)}</div>` : ''}
      <div class="memo-time">${esc(fmtDay(m.updatedAt))} ${esc(fmtTime(m.updatedAt))}</div>
    </div>`).join('');
}

/* ------------------------------------------------------------
   12. 모달
------------------------------------------------------------ */
function openModal({ title, body, foot, onMount }){
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = body || '';
  $('#modalFoot').innerHTML = foot || '';
  $('#modalBackdrop').hidden = false;
  document.body.style.overflow = 'hidden';
  if (onMount) onMount();
}
function closeModal(){
  $('#modalBackdrop').hidden = true;
  document.body.style.overflow = '';
}
function confirmModal(text, okLabel, onOk){
  openModal({
    title:'확인해 주세요',
    body:`<p style="font-size:14px;color:#4A3527;font-weight:600">${esc(text)}</p>`,
    foot:`<button class="btn-soft" data-x="cancel" type="button">취소</button>
          <button class="btn-primary btn-danger" data-x="ok" type="button">${esc(okLabel||'삭제')}</button>`,
    onMount(){
      $('[data-x="cancel"]').onclick = closeModal;
      $('[data-x="ok"]').onclick = async ()=>{ closeModal(); await onOk(); };
    }
  });
}

/* --- 방 상세 --- */
function openRoomModal(roomId){
  const room = ROOMS.find(r=>r.id === roomId);
  if (!room) return;
  const mem = membersOf(room.name);
  const live = mem.filter(a=>a.online);
  openModal({
    title: `${room.emoji} ${room.name}`,
    body: `
      <div class="room-detail-hero">
        <div class="room-detail-emoji">${room.emoji}</div>
        <div>
          <div class="room-detail-name">${esc(room.name)}</div>
          <div class="room-detail-desc">${esc(room.desc)}</div>
        </div>
      </div>
      <div class="hint" style="margin-bottom:8px">${live.length}명 가동 중 · ${mem.length}명 배치</div>
      <div class="room-mem-list">
        ${mem.length ? mem.map(a=>`
          <div class="room-mem">
            <div class="room-mem-av ${esc(a.kind || 'agent')}">${esc(agentEmoji(a))}</div>
            <div>
              <div class="room-mem-name">${esc(a.name)}</div>
              <div class="room-mem-doing">${esc(a.doing||'대기 중')}</div>
            </div>
            <div class="room-mem-state ${a.online?'':'off'}">${a.online?'ON':'OFF'}</div>
          </div>`).join('') : `<div class="hint">이 방은 지금 비어 있어요.</div>`}
      </div>`,
    foot:`<button class="btn-soft" data-x="close" type="button">닫기</button>
          <button class="btn-primary" data-x="go" type="button">${esc(roomTabLabel(room.tab))} 열기</button>`,
    onMount(){
      $('[data-x="close"]').onclick = closeModal;
      $('[data-x="go"]').onclick = ()=>{ closeModal(); switchTab(room.tab); };
    }
  });
}
function roomTabLabel(tab){
  return { meeting:'💬 회의실', tasks:'📋 작업실', agents:'📊 비서현황', memos:'📝 메모' }[tab] || '이동';
}

/* --- 비서 상세/수정 --- */
function openAgentModal(agentId){
  const a = { id: agentId, ...(S.agents[agentId] || {}) };
  if (!a.name) return;
  openModal({
    title: `${agentEmoji(a)} ${a.name}`,
    body: `
      <div class="field-row">
        <div class="field"><label>현재 방</label>
          <select id="agRoom">${ROOM_NAMES.map(r=>`<option ${a.room===r?'selected':''}>${r}</option>`).join('')}</select>
        </div>
        <div class="field"><label>상태</label>
          <select id="agOnline">
            <option value="1" ${a.online?'selected':''}>ON — 일하는 중</option>
            <option value="0" ${a.online?'':'selected'}>OFF — 쉬는 중</option>
          </select>
        </div>
      </div>
      <div class="field"><label>역할</label>
        <input id="agRole" type="text" value="${esc(a.role||'')}" placeholder="예: 순찰·감시 · 수집·조사" maxlength="24" />
      </div>
      <div class="field"><label>하고 있는 일</label>
        <input id="agDoing" type="text" value="${esc(a.doing||'')}" placeholder="예: 오늘 일정 정리" maxlength="80" />
      </div>
      <div class="hint">${esc(a.owner||'')} 비서 · 마지막 변경 ${esc(fmtTime(a.updatedAt))}</div>`,
    foot:`<button class="btn-soft" data-x="cancel" type="button">취소</button>
          <button class="btn-primary" data-x="save" type="button">저장</button>`,
    onMount(){
      $('[data-x="cancel"]').onclick = closeModal;
      $('[data-x="save"]').onclick = async ()=>{
        const room = $('#agRoom').value;
        const online = $('#agOnline').value === '1';
        const doing = $('#agDoing').value.trim();
        const role = $('#agRole').value.trim();
        closeModal();
        await dbUpdate(`office/agents/${agentId}`, { room, online, doing, role, updatedAt: nowISO() });
        toast('비서 상태를 저장했어요');
      };
    }
  });
}

/* --- 작업 추가/수정 --- */
function openTaskModal(taskId){
  const t = taskId ? { id: taskId, ...(S.tasks[taskId]||{}) } : { title:'', note:'', status:'todo', assignee:AI_NAMES.includes(S.me) ? S.me : '오이' };
  let atts = Array.isArray(t.attachments) ? t.attachments.slice() : (t.attachment ? [t.attachment] : []);
  const listHTML = ()=> atts.length
    ? atts.map((a,i)=>`<div class="att-row"><a class="att-badge ${isImageAtt(a)?'is-img':''}" href="${esc(a.viewUrl||'')}" target="_blank" rel="noopener" title="${esc(a.name||'')}"><span>${fileEmoji(a.name, a.mimeType)}</span><span class="att-badge-name">${esc(a.name||'파일')}</span><span class="att-badge-size">${esc(fmtSize(a.size))}</span></a><button class="att-row-x" type="button" data-att-del="${i}" aria-label="첨부 빼기">✕</button></div>`).join('')
    : `<div class="hint">아직 첨부한 파일이 없어요</div>`;
  openModal({
    title: taskId ? '작업 수정' : '새 작업',
    body: `
      <div class="field"><label>할 일</label>
        <input id="tkTitle" type="text" value="${esc(t.title||'')}" placeholder="예: 12월 공동 일정 정리" maxlength="80" />
      </div>
      <div class="field"><label>메모 (선택)</label>
        <textarea id="tkNote" placeholder="설명이나 링크" maxlength="500">${esc(t.note||'')}</textarea>
      </div>
      <div class="field"><label>첨부 파일 (5MB 이하 · 여러 개 가능)</label>
        <div class="attach-row">
          <button class="attach-line-btn" id="tkAttachBtn" type="button">📎 파일 첨부</button>
          <input type="file" id="tkFile" hidden />
        </div>
        <div class="att-list" id="tkAttList">${listHTML()}</div>
      </div>
      <div class="field-row">
        <div class="field"><label>담당</label>
          <select id="tkAsg">${ROLES.map(r=>r.name).map(r=>`<option ${t.assignee===r?'selected':''}>${r}</option>`).join('')}</select>
        </div>
        <div class="field"><label>상태</label>
          <select id="tkStatus">${STATUS.map(s=>`<option value="${s.id}" ${(t.status||'todo')===s.id?'selected':''}>${s.emoji} ${s.label}</option>`).join('')}</select>
        </div>
      </div>`,
    foot:`<button class="btn-soft" data-x="cancel" type="button">취소</button>
          <button class="btn-primary" data-x="save" type="button">저장</button>`,
    onMount(){
      const refresh = ()=>{ const box = $('#tkAttList'); if (box) box.innerHTML = listHTML(); };
      const btn = $('#tkAttachBtn');
      btn.onclick = ()=>{ if (!ensureUploadReady()) return; $('#tkFile').click(); };
      $('#tkFile').onchange = async ()=>{
        const f = $('#tkFile').files && $('#tkFile').files[0];
        $('#tkFile').value = '';
        if (!f) return;
        if (f.size > MAX_UPLOAD){ toast('첨부는 5MB 이하만 가능해요 · ' + fmtSize(f.size)); return; }
        btn.disabled = true; btn.textContent = '올리는 중…';
        try {
          atts.push(await api.upload(f));
          refresh();
          toast('파일을 첨부했어요');
        } catch (err){
          console.error(err);
          toast('파일 업로드 실패 · ' + String(err && err.message || err).slice(0, 50));
        } finally {
          btn.disabled = false; btn.textContent = '📎 파일 첨부';
        }
      };
      $('#tkAttList').onclick = (e)=>{
        const b = e.target.closest('[data-att-del]');
        if (!b) return;
        atts.splice(Number(b.dataset.attDel), 1);
        refresh();
      };
      $('[data-x="cancel"]').onclick = ()=>{ closeModal(); };
      $('[data-x="save"]').onclick = async ()=>{
        const title = $('#tkTitle').value.trim();
        if (!title){ toast('할 일을 적어 주세요'); return; }
        const payload = {
          title,
          note: $('#tkNote').value.trim(),
          assignee: $('#tkAsg').value,
          status: $('#tkStatus').value,
          attachments: atts,
          updatedAt: nowISO(),
        };
        closeModal();
        if (taskId){ await dbUpdate('office/tasks/' + taskId, payload); toast('작업을 수정했어요'); }
        else { await dbPush('office/tasks', { ...payload, createdAt: nowISO() }); toast('작업을 추가했어요'); }
      };
      setTimeout(()=>$('#tkTitle').focus(), 60);
    }
  });
}

/* --- 한도 수정 --- */
function openLimitModal(limitId){
  const l = { id: limitId, ...(S.limits[limitId]||{}) };
  openModal({
    title: `⚡ ${l.agent||''} 한도`,
    body: `
      <div class="field-row">
        <div class="field"><label>사용량</label><input id="lmUsed" type="number" min="0" value="${Number(l.used)||0}" /></div>
        <div class="field"><label>한도</label><input id="lmTotal" type="number" min="1" value="${Number(l.total)||100}" /></div>
      </div>
      <div class="field"><label>리셋 시간</label>
        <input id="lmReset" type="text" value="${esc(l.resetAt||'')}" placeholder="예: 매일 04:00" maxlength="60" />
      </div>
      <div class="field"><label>메모</label>
        <input id="lmMemo" type="text" value="${esc(l.memo||'')}" placeholder="예: 무거운 검색은 초기화 직후에" maxlength="120" />
      </div>`,
    foot:`<button class="btn-soft" data-x="cancel" type="button">취소</button>
          <button class="btn-primary" data-x="save" type="button">저장</button>`,
    onMount(){
      $('[data-x="cancel"]').onclick = closeModal;
      $('[data-x="save"]').onclick = async ()=>{
        const payload = {
          agent: l.agent,
          used: Math.max(0, Number($('#lmUsed').value) || 0),
          total: Math.max(1, Number($('#lmTotal').value) || 100),
          resetAt: $('#lmReset').value.trim(),
          memo: $('#lmMemo').value.trim(),
          updatedAt: nowISO(),
        };
        closeModal();
        await dbUpdate('office/limits/' + limitId, payload);
        toast('한도를 저장했어요');
      };
    }
  });
}

/* --- 메모 추가/수정 --- */
function openMemoModal(memoId){
  const m = memoId ? { id: memoId, ...(S.memos[memoId]||{}) } : { title:'', body:'' };
  openModal({
    title: memoId ? '메모 수정' : '새 메모',
    body: `
      <div class="field"><label>제목</label>
        <input id="mmTitle" type="text" value="${esc(m.title||'')}" placeholder="예: 이번 주 할 것" maxlength="60" />
      </div>
      <div class="field"><label>내용</label>
        <textarea id="mmBody" placeholder="자유롭게 적어 주세요" maxlength="2000" style="min-height:130px">${esc(m.body||'')}</textarea>
      </div>`,
    foot:`<button class="btn-soft" data-x="cancel" type="button">취소</button>
          <button class="btn-primary" data-x="save" type="button">저장</button>`,
    onMount(){
      $('[data-x="cancel"]').onclick = closeModal;
      $('[data-x="save"]').onclick = async ()=>{
        const title = $('#mmTitle').value.trim();
        const body = $('#mmBody').value.trim();
        if (!title && !body){ toast('내용을 적어 주세요'); return; }
        closeModal();
        const payload = { title, body, updatedAt: nowISO() };
        if (memoId) await dbUpdate('office/memos/' + memoId, payload);
        else await dbPush('office/memos', payload);
        toast('메모를 저장했어요');
      };
      setTimeout(()=>$('#mmTitle').focus(), 60);
    }
  });
}

/* --- 실시간 연결 설정 --- */
function openSetupModal(){
  const mode = store.mode;
  const live = mode === 'api' || mode === 'firebase';
  const currentApi = apiBase();
  const currentFb = dbUrl();
  const base = currentApi || 'https://script.google.com/macros/s/…/exec';
  openModal({
    title: '🔗 실시간 연결 설정',
    body: `
      <div class="setup-status ${live?'':'local'}">
        <i class="dot ${live?'dot-on dot-live':''}" style="${live?'':'background:#C9922F'}"></i>
        ${mode === 'api' ? '실시간 연결됨 · 무료 JSON 저장소(Google Apps Script)' :
          mode === 'firebase' ? '실시간 연결됨 · Firebase Realtime Database' :
          '데모 모드 · 이 기기에만 저장하고 있어요'}
      </div>

      ${live ? `
      <div class="setup-note">
        <b>두 사람 화면이 같은 데이터를 봐요.</b> 변경은 4초 안에 서로에게 반영됩니다.
        아래 주소를 바꾸면 다른 저장소로 옮길 수 있어요.
      </div>` : `
      <div class="setup-note">
        <b>지금은 데모 모드예요.</b> 이 브라우저에만 저장돼서 은찬 님과 차니 님이 서로의 화면을 볼 수 없어요.
        아래에 실시간 저장소 주소를 넣으면 바로 이어집니다.
      </div>`}

      <div class="field">
        <label>실시간 저장소 주소 (Apps Script 웹 앱)</label>
        <input id="apiUrlInput" type="url" value="${esc(currentApi)}" placeholder="https://script.google.com/macros/s/…/exec" />
        <span class="hint">기본값은 비서실 전용 저장소예요. 비워 두면 데모 모드로 돌아갑니다.</span>
      </div>

      <div class="field">
        <label>공유 토큰 (저장소가 요구할 때)</label>
        <input id="apiTokenInput" type="text" value="${esc(apiToken())}" placeholder="비워 두어도 되는 경우가 많아요" autocomplete="off" />
        <span class="hint">은찬 님과 같은 값을 넣어야 실시간 연결이 돼요. 값은 이 기기에만 저장됩니다.</span>
      </div>

      <div class="field">
        <label>Firebase databaseURL (고급 · 선택)</label>
        <input id="dbUrlInput" type="url" value="${esc(currentFb)}" placeholder="https://프로젝트-default-rtdb.firebaseio.com" />
        <span class="hint">적혀 있으면 Apps Script 대신 Firebase를 씁니다.</span>
      </div>

      <div class="hint" style="margin-bottom:6px"><b>비서(🥒오이·🥕당근·🎃호박·🫑피망·🫜단무지)용 명령</b> — 주소만 바꿔서 그대로 쓰면 돼요</div>
      <div class="code-block"># 전체 읽기 (토큰을 켠 저장소라면 끝에 &token=$TOKEN 을 붙입니다)
curl -sL "${base}?op=get"

# 한 항목 쓰기 (PATCH) — 긴 글도 잘리지 않게 POST 본문으로 (권장)
curl -sL "${base}" -H 'Content-Type: text/plain' \\
  --data-binary '{"op":"patch","path":"office/agents/oi","value":{"name":"오이","room":"작업실","online":true,"doing":"메일 정리"}}'

# 메시지 남기기 — \\n 으로 줄바꿈, 길이 제한 없음
curl -sL "${base}" -H 'Content-Type: text/plain' \\
  --data-binary "{\\"op\\":\\"patch\\",\\"path\\":\\"office/messages/m$(date +%s)\\",\\"value\\":{\\"role\\":\\"당근\\",\\"text\\":\\"보고 완료\\n둘째 줄도 그대로 저장됩니다\\",\\"ts\\":\\"$(date -u +%FT%TZ)\\"}}"

# 짧은 값은 예전처럼 GET 으로도 됩니다 (수천 자가 넘으면 400 오류)
curl -sL --get "${base}" --data-urlencode "op=patch" --data-urlencode "path=office/tasks/t9" --data-urlencode 'v={"status":"done"}'

# 삭제
curl -sL "${base}" -H 'Content-Type: text/plain' \\
  --data-binary '{"op":"del","path":"office/tasks/t1"}'

# 파일 올리기 (첨부) — Drive 「pickle-office-files」에 저장되고 주소를 돌려줘요
curl -sL "${base}" -H 'Content-Type: text/plain' \\
  --data-binary "{\\"op\\":\\"upload\\",\\"fileName\\":\\"a.txt\\",\\"mimeType\\":\\"text/plain\\",\\"data\\":\\"$(base64 -w0 a.txt)\\"}"

# 돌려받은 downloadUrl 로 내용 바로 읽기 (로그인 불필요)
curl -sL "https://drive.google.com/uc?export=download&id=파일ID"</div>

      <div class="hint">경로: <code>office/agents</code> · <code>office/tasks</code> · <code>office/messages</code> · <code>office/limits</code> · <code>office/memos</code><br/>
      첨부: <code>messages/{id}.attachment</code> = <code>{ id, name, mimeType, size, viewUrl, downloadUrl }</code> · <code>tasks/{id}.attachments</code> = 그 객체의 배열<br/>
      받은 <code>downloadUrl</code> 을 <code>curl -sL</code> 로 그대로 열면 원본 내용을 읽을 수 있어요.</div>`,
    foot: live
      ? `<button class="btn-soft" data-x="close" type="button">닫기</button>
         <button class="btn-soft btn-danger" data-x="off" type="button">연결 해제(데모)</button>
         <button class="btn-primary" data-x="save" type="button">저장</button>`
      : `<button class="btn-soft" data-x="close" type="button">닫기</button>
         <button class="btn-primary" data-x="save" type="button">저장하고 연결</button>`,
    onMount(){
      const close = $('[data-x="close"]'); if (close) close.onclick = closeModal;
      const save = $('[data-x="save"]');
      if (save) save.onclick = async ()=>{
        const apiVal = normApi($('#apiUrlInput').value);
        const fbVal  = normUrl($('#dbUrlInput').value);
        if (apiVal && !/^https:\/\//.test(apiVal)){ toast('주소는 https:// 로 시작해야 해요'); return; }
        if (fbVal && !isValidDbUrl(fbVal)){ toast('Firebase 주소 형식이 아니에요'); return; }
        const tkEl = $('#apiTokenInput');
        localStorage.setItem(TK_KEY, tkEl ? tkEl.value.trim() : apiToken());
        localStorage.setItem(API_KEY, apiVal);
        localStorage.setItem(DB_URL_KEY, fbVal);
        closeModal();
        toast('연결하는 중…');
        await reconnect({ api: apiVal, fb: fbVal });
      };
      const off = $('[data-x="off"]');
      if (off) off.onclick = ()=>{
        localStorage.setItem(API_KEY, '');
        localStorage.setItem(DB_URL_KEY, '');
        closeModal();
        location.reload();
      };
    }
  });
}

async function ensureRemoteData(){
  const remote = await store.fb.get('office');
  if (remote && remote.agents && Object.keys(remote.agents).length) return { uploaded:false };
  const local = pathGet(store.data, 'office');
  const source = (local && local.agents && Object.keys(local.agents).length)
    ? JSON.parse(JSON.stringify(local)) : seedPayload().office;
  await store.fb.set('office', source);
  try { await store.fb.set('meta', { createdAt: nowISO(), version: 1 }); } catch(e){ /* 규칙에 meta가 없으면 건너뜀 */ }
  return { uploaded:true };
}

async function reconnect({ api: apiVal, fb: fbVal }){
  try {
    setStatus('connecting', '연결 중…');
    if (apiVal){
      api.base = apiVal;
      let st = await api.get();
      if (remoteEmpty(st)) { await seedRemote(); st = await api.get(); }
      store.mode = 'api';
      store.fb = null;
      store.data = st || {};
      lastSync = JSON.stringify(store.data);
      saveLocal();
      setStatus('live', '실시간 연결');
      startPolling();
      emitAll();
      toast('실시간 연결 완료 🎉');
      return;
    }
    if (fbVal){
      store.fb = await connectFirebase(fbVal);
      store.mode = 'firebase';
      const { uploaded } = await ensureRemoteData();
      setStatus('live', '실시간 연결');
      store.subs.forEach((_, path)=> store.fb.watch(path, v=>emit(path, v), onDbError));
      toast(uploaded ? '실시간 연결 완료 · 기본 데이터를 넣었어요 🎉' : '실시간 연결 완료 🎉');
      return;
    }
    store.mode = 'local';
    setStatus('local', '데모 모드');
    toast('데모 모드로 전환했어요');
  } catch(e){
    console.error(e);
    store.mode = 'local';
    setStatus('local', '데모 모드');
    toast('연결 실패 · ' + String(e.message || e).slice(0,60));
  }
}

/* ------------------------------------------------------------
   13. 정적 UI 연결
------------------------------------------------------------ */
function wireStaticUI(){
  setupViewport();
  // 탭
  $$('.tab').forEach(b=>b.addEventListener('click', ()=>switchTab(b.dataset.tab)));
  // 뷰 토글
  $$('.seg-btn').forEach(b=>b.addEventListener('click', ()=>setView(b.dataset.view)));
  $('#motionBtn').addEventListener('click', ()=>setMotion(!S.motion));
  // 상태 배지 / 설정
  $('#statusBadge').addEventListener('click', openSetupModal);
  $('#footSetup').addEventListener('click', openSetupModal);
  // 모달 닫기
  $('#modalClose').addEventListener('click', closeModal);
  $('#modalBackdrop').addEventListener('click', e=>{ if (e.target.id === 'modalBackdrop') closeModal(); });
  document.addEventListener('keydown', e=>{ if (e.key === 'Escape' && !$('#modalBackdrop').hidden) closeModal(); });

  // 역할 선택
  renderRoleBtns();
  $('#rolePicker').addEventListener('click', e=>{
    const b = e.target.closest('.role-btn');
    if (!b) return;
    S.me = b.dataset.role;
    localStorage.setItem(ME_KEY, S.me);
    renderRoleBtns();
    renderChat(S.messages);
  });

  // 메시지 입력창 — Enter·Shift+Enter 는 줄바꿈, Ctrl/⌘+Enter 만 전송
  const msgInput = $('#msgInput');
  if (msgInput){
    msgInput.addEventListener('input', onComposerInput);
    msgInput.addEventListener('keydown', e=>{
      if (e.key === 'Enter' && !e.isComposing && (e.ctrlKey || e.metaKey)){
        e.preventDefault();
        submitComposer();
      }
    });
    // 모바일 키보드가 올라올 때 입력창이 가리지 않게 한 번 더 끌어 올린다
    msgInput.addEventListener('focus', ()=>{ setTimeout(()=>{ try { msgInput.scrollIntoView({ block:'nearest' }); } catch(e){} }, 250); });
    onComposerInput();
  }

  // 메시지 전송 (첨부가 있으면 먼저 Drive 에 올리고 주소를 같이 저장)
  $('#msgForm').addEventListener('submit', async e=>{
    e.preventDefault();
    if (msgUploading) return;
    const input = $('#msgInput');
    const text = input.value;
    const file = pendingMsgFile;
    if (!text.trim() && !file) return;
    if (file && !ensureUploadReady()) return;
    let attachment = null;
    if (file){
      if (file.size > MAX_UPLOAD){ toast('첨부는 5MB 이하만 가능해요'); return; }
      setComposerBusy(true, '올리는 중…');
      try {
        attachment = await api.upload(file);
      } catch (err){
        console.error(err);
        setComposerBusy(false);
        toast('파일 업로드 실패 · ' + String(err && err.message || err).slice(0, 50));
        return;
      }
      setComposerBusy(false);
    }
    // 보내는 동안 입력창을 잠그고, 실패하면 쓴 글을 돌려준다
    setComposerBusy(true, '보내는 중…');
    try {
      await sendMessage(text, attachment);
      input.value = '';
      pendingMsgFile = null;
      renderMsgAttachStage();
      if (attachment) toast('파일을 함께 보냈어요');
    } catch (err){
      console.error(err);
      if (!input.value) input.value = text;
      toast('전송하지 못했어요 · 글이 그대로 남아 있어요 (' + text.length.toLocaleString('ko-KR') + '자)');
    } finally {
      setComposerBusy(false);
      onComposerInput();
    }
  });
  // 📎 첨부 — 숨긴 파일 선택창을 연다
  $('#msgAttachBtn').addEventListener('click', ()=>{
    if (!ensureUploadReady()) return;
    $('#msgFile').click();
  });
  $('#msgFile').addEventListener('change', ()=>{
    const f = $('#msgFile').files && $('#msgFile').files[0];
    $('#msgFile').value = '';
    if (!f) return;
    if (f.size > MAX_UPLOAD){ toast('첨부는 5MB 이하만 가능해요 · ' + fmtSize(f.size)); return; }
    pendingMsgFile = f;
    renderMsgAttachStage();
    $('#msgInput').focus({ preventScroll: true });
  });

  // 메시지 삭제 / 긴 글 접기·펼치기
  $('#chat').addEventListener('click', e=>{
    const fold = e.target.closest('[data-more],[data-fold]');
    if (fold){
      const msgEl = fold.closest('.msg');
      const id = msgEl && msgEl.dataset.id;
      if (!id) return;
      if (fold.hasAttribute('data-fold')) FULLTEXT.delete(id);
      else FULLTEXT.set(id, String((S.messages[id] || {}).text || ''));
      renderChat(S.messages);
      try {
        const sel = window.CSS && CSS.escape ? `.msg[data-id="${CSS.escape(id)}"]` : null;
        const el = sel && $(sel);
        if (el) el.scrollIntoView({ block:'center' });
      } catch (err) {}
      return;
    }
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const id = del.dataset.del;
    confirmModal('이 메시지를 지울까요?', '지우기', async ()=>{
      FULLTEXT.delete(id);
      await dbRemove('office/messages/' + id);
    });
  });

  // 작업실
  $('#taskOpenBtn').addEventListener('click', ()=>openTaskModal());
  $('#taskBoard').addEventListener('click', e=>{
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.act === 'cycle'){
      dbUpdate('office/tasks/' + id, { status: btn.dataset.next, updatedAt: nowISO() });
      toast('상태를 「' + (STATUS.find(s=>s.id===btn.dataset.next)||{}).label + '」로 바꿨어요');
    } else if (btn.dataset.act === 'edit') openTaskModal(id);
    else if (btn.dataset.act === 'del'){
      confirmModal('이 작업을 지울까요?', '지우기', async ()=>{ await dbRemove('office/tasks/' + id); });
    }
  });

  // 비서현황
  $('#agentGrid').addEventListener('click', e=>{
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.act === 'toggle'){
      const cur = S.agents[id] || {};
      dbUpdate('office/agents/' + id, { online: !cur.online, updatedAt: nowISO() });
      toast((cur.name||'비서') + ' ' + (!cur.online ? 'ON' : 'OFF'));
    } else if (btn.dataset.act === 'move') openAgentModal(id);
    else if (btn.dataset.act === 'edit') openAgentModal(id);
  });
  $('#agentsRefresh').addEventListener('click', ()=>{ renderAgents(); toast('새로고침했어요'); });

  // 한도
  $('#limitGrid').addEventListener('click', e=>{
    const btn = e.target.closest('[data-act="edit"]');
    if (btn) openLimitModal(btn.dataset.id);
  });

  // 메모
  $('#memoOpenBtn').addEventListener('click', ()=>openMemoModal());
  $('#memoGrid').addEventListener('click', e=>{
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.act === 'edit') openMemoModal(id);
    else if (btn.dataset.act === 'del'){
      confirmModal('이 메모를 지울까요?', '지우기', async ()=>{ await dbRemove('office/memos/' + id); });
    }
  });

  // 회의실 ⋯
  $('#meetingMore').addEventListener('click', ()=>{
    openModal({
      title:'💬 회의실 안내',
      body:`<p style="color:#4A3527;font-weight:600;font-size:13.5px;line-height:1.75">
        · 위에서 <b>내 이름</b>을 먼저 고르면 그 이름으로 말해요.<br/>
        · 메시지는 두 사람 화면에 바로 나타납니다.<br/>
        · 입력창에서 <b>Enter·Shift+Enter 는 줄바꿈</b>, <b>Ctrl/⌘+Enter 는 전송</b>이에요. 길게 써도 입력창이 늘어나고, 글 길이 제한은 없습니다.<br/>
        · <b>📎 버튼</b>으로 사진·PDF·문서(5MB 이하)를 함께 보낼 수 있어요. 파일은 은찬 님 Drive 의 「pickle-office-files」 폴더에 올라가고, 말풍선 카드에서 열기·다운로드가 돼요.<br/>
        · 🥒오이·🥕당근·🎃호박·🫑피망·🫜단무지는 첨부의 <code>downloadUrl</code> 로 파일 내용을 직접 읽을 수 있습니다.<br/>
        · 지우고 싶은 메시지는 말풍선에 마우스를 올리면 나오는 ✕를 누르세요.</p>`,
      foot:`<button class="btn-primary" data-x="ok" type="button">알겠어요</button>`,
      onMount(){ $('[data-x="ok"]').onclick = closeModal; }
    });
  });

  // 해시로 탭 열기
  const hash = (location.hash || '').replace('#','');
  if (['map','meeting','tasks','agents','limits','memos'].includes(hash)) switchTab(hash);
}

/* ------------------------------------------------------------
   14. 시작
------------------------------------------------------------ */
S.me = localStorage.getItem(ME_KEY) || '은찬';
boot().catch(err=>{
  console.error(err);
  setStatus('local','데모 모드');
  wireStaticUI();
  initMapView();
  subscribeAll();
});
