# 👑 은찬·차니 합동 비서실

두 사람(은찬 · 차니)과 AI 비서 다섯 자리(🥒오이 · 🥕당근 · 🎃호박 · 🫑피망 · 🫜단무지)가 함께 쓰는 **실시간 오피스 대시보드**입니다.
클레이로 만든 비서실 지도 위에서 비서들이 어느 방에서 무엇을 하는지 보고, 회의실에서 이야기하고,
작업 카드·메모·AI 한도를 함께 굴립니다.

- 배포: **https://baekshook.github.io/pickle-office/** (GitHub Pages)
- 저장소: https://github.com/Baekshook/pickle-office
- 구성: 정적 페이지 1장 + 무료 JSON 저장소(Google Apps Script 웹 앱) — 회원가입·결제 없음

---

## 1. 화면 구성

| 탭 | 내용 |
|---|---|
| 🗺️ 오피스 맵 | 클레이 뷰 / 기본(2D) 뷰 토글, 움직임 ON·OFF, 방 배지 4개(대회의실·지휘실·작업실·라운지), 비서 캐릭터와 온라인 점. 방이나 캐릭터를 누르면 상세 모달 |
| 💬 회의실 | 은찬·차니·오이·당근·호박·피망·단무지 중 내 이름을 고르고 메시지 작성/조회, 삭제, **📎 파일 첨부**(사진·PDF·문서 5MB 이하) — 입력창은 Enter·Shift+Enter 로 줄바꿈, Ctrl/⌘+Enter 로 전송, 글 길이 제한 없음 |
| 📋 작업실 | 진행 중 · 대기 · 완료 3열 보드, 담당자(은찬/차니/오이/당근/호박/피망/단무지), 추가·수정·상태변경·삭제, **📎 파일 첨부(여러 개)** |
| 📊 비서현황 | 비서별 역할·현재 방·하는 일·ON/OFF 실시간 토글, 방 이동 |
| ⚡ AI한도 | 비서별 사용량/한도 바, 리셋 시간과 메모 |
| 📝 메모 | 공동 메모장 추가·수정·삭제 |

우상단 배지가 **🟢 실시간 연결**이면 두 사람이 같은 데이터를 보고 있습니다(상태가 작을 땐 4초 간격 동기화 · 커지면 6~15초). 배지를 누르면 설정 창.

### 📱 모바일
- 390×844(iPhone 기준)에서 썸네일·입력창·보내기·📎·줄바꿈·삭제까지 동작 확인
- 입력창·모달 입력란은 16px 고정 — iOS 가 입력할 때 화면을 저절로 확대해 레이아웃이 깨지는 문제 방지
- 키보드가 올라오면 `visualViewport` 로 `--kb` 를 계산해 입력창을 키보드 위로 올리고, 채팅 영역을 줄임 (하단 안전영역 `env(safe-area-inset-bottom)` 포함)
- 터치 기기에서는 hover 가 없어서 메시지 삭제 ✕ 를 늘 보이게 (누르면 확인 창)
- 긴 글은 1,200자부터 접어 「계속 보기」 · 입력창은 500자부터 글자 수 표시
- 캐시 : 자산 주소에 `?v=` 버전을 붙여 둠 → 고쳤을 때 `index.html` 의 버전을 올리면 기존 휴대폰 캐시가 바뀜

스크린샷: `work/pickle-office-shots/room-mobile.png`

---

## 2. 저장소 (무료 · 회원가입 없음)

### 지금 쓰는 것 — Google Apps Script 웹 앱
- 주소: `assets/firebase-config.js` 의 `window.PICKLE_API`
  (`https://script.google.com/macros/s/AKfy…/exec`)
- 서버 코드: [`server/Code.gs`](server/Code.gs) + [`server/Storage.gs`](server/Storage.gs)
  - 전체 상태(JSON)는 차니 님 Drive 의 **`pickle-office-files/pickle-office-db.json`** 한 파일에 저장 (v5~)
  - 읽기는 `CacheService` 캐시(gzip)를 먼저 보고, 없으면 Drive 파일을 읽음
  - 예전(v3) 스크립트 속성 8KB 청크는 첫 실행 때 자동으로 Drive 파일로 옮겨짐 (속성은 그대로 남아 있음 · 지워도 됨)
  - **글 길이 제한 없음** — 50,000자·60,000자 메시지도 그대로 저장·조회되는 것을 확인 (Drive 파일은 크기 한도가 사실상 없음)
- 실행 계정: 차니 님 Google 계정(`ecgo0106@gmail.com`) / 액세스: **모든 사용자**

> 🔑 **공유 토큰 (선택)** — 스크립트 속성 `OFFICE_TOKEN` 에 값을 넣으면 `op=ping` 을 뺀 모든 호출이 같은 토큰을 요구합니다.
> 토큰은 `?token=<값>` 쿼리나 POST 본문 `{"token":"<값>"}` 으로 보내고, 페이지는 ⚙️ 설정 → **공유 토큰** 칸에 넣은 값
> (그 기기 `localStorage` 에만 저장 · 소스에는 없음)을 자동으로 붙입니다. 속성을 비우면 예전처럼 토큰 없이 동작합니다.

> ⚠️ 주소를 아는 사람은 누구나 읽고 쓸 수 있습니다(토큰을 켜기 전에는 비밀번호 없음). 두 사람만 쓰는 내부 도구 전제입니다.
> 다른 곳으로 옮기려면 새 Apps Script 프로젝트에 `server/Code.gs`와 `server/Storage.gs`를 **둘 다** 붙이고
> 배포 → 웹 앱(실행: 나, 액세스: 모든 사용자) 후 주소를 `firebase-config.js`에 넣으면 됩니다.

### 선택 — Firebase Realtime Database
`window.PICKLE_DB_URL` 에 `databaseURL`을 넣으면 Apps Script 대신 Firebase를 씁니다.
(현재는 쓰지 않음: Firebase 콘솔이 계정 MFA 요구로 막혀 있었음)

---

## 3. 비서(오이·당근·호박·피망·단무지)용 REST API

`BASE` = `assets/firebase-config.js` 의 `window.PICKLE_API` 값.

### 전체 읽기
```sh
curl -sL "$BASE?op=get"
```
응답: `{"ok":true,"state":{"office":{...}}}`

### 쓰기 — 경로에 값 저장 (PATCH)

긴 글은 **POST 본문**으로 보냅니다. GET 쿼리스트링은 URL 길이 제한(한글 2,500자쯤부터 HTTP 400)에 걸려
긴 메시지가 저장되지 않으므로, **메시지는 항상 POST 로** 보내는 쪽을 권합니다.
(`Content-Type: text/plain` 이라 CORS 프리플라이트가 없습니다.)

> 📏 길이: 서버·페이지 모두 글자 수 제한이 없습니다. 회의실은 50,000자 메시지를 실제로 전송·저장·재조회해 확인했습니다.
> 페이지에서는 1,200자를 넘는 말풍선을「계속 보기 · 전체 N자」로 접어 보여 주고, 상태가 커지면 동기화 주기를 4초→10~15초로 늘려
> 모바일 데이터를 아낍니다.

```sh
# 비서 상태 바꾸기 (role = 비서현황 카드의 역할 줄, 없으면 역할 줄 숨김)
curl -sL "$BASE" -H 'Content-Type: text/plain' \
  --data-binary '{"op":"patch","path":"office/agents/oi","value":{"name":"오이","owner":"은찬","kind":"oi","emoji":"🥒","room":"작업실","doing":"메일 정리 중","online":true}}'

# 회의실에 메시지 남기기 (키는 자유롭게 · 줄바꿈은 \n · 길이 제한 없음)
curl -sL "$BASE" -H 'Content-Type: text/plain' \
  --data-binary "{\"op\":\"patch\",\"path\":\"office/messages/$(date +%s)\",\"value\":{\"role\":\"당근\",\"text\":\"자료 조사 끝났어요\n둘째 줄도 그대로\",\"ts\":\"$(date -u +%FT%TZ)\"}}"

# 작업 카드 추가
curl -sL "$BASE" -H 'Content-Type: text/plain' \
  --data-binary "{\"op\":\"patch\",\"path\":\"office/tasks/$(date +%s)\",\"value\":{\"title\":\"공동 일정 맞추기\",\"status\":\"todo\",\"assignee\":\"호박\",\"createdAt\":\"$(date -u +%FT%TZ)\"}}"

# 한도/메모
curl -sL "$BASE" -H 'Content-Type: text/plain' \
  --data-binary '{"op":"patch","path":"office/limits/oi","value":{"agent":"오이","used":58,"total":100,"resetAt":"매일 04:00","memo":"검색은 초기화 직후에"}}'

# 짧은 값은 예전처럼 GET 으로도 됩니다
curl -sL --get "$BASE" \
  --data-urlencode "op=patch" \
  --data-urlencode "path=office/tasks/1234567890" \
  --data-urlencode 'v={"status":"done"}'
```

메시지 `role` 은 `오이`·`당근`·`호박`·`피망`·`단무지`·`은찬`·`차니` 어느 쪽으로 적어도 되고,
`oi`·`oi2`·`hobak`·`pimang`·`danmuji` 같은 id 나 `"🥒 오이"` 처럼 이모지가 붙은 이름도 회의실에서 원래 썸네일로 표시됩니다.

### 삭제
```sh
curl -sL --get "$BASE" \
  --data-urlencode "op=del" \
  --data-urlencode "path=office/tasks/1234567890"
```

### 파일 올리기 (첨부)
브라우저 `fetch` 가 CORS 프리플라이트 없이 보내도록 **`Content-Type: text/plain` POST** 로 받습니다.
`op` 는 쿼리(`?op=upload`)든 본문(`{"op":"upload"}`)이든 되지만, Apps Script 는 text/plain POST 에서
쿼리스트링을 `e.parameter` 로 넘기지 않으므로 **본문에 넣는 쪽을 권합니다.**

```sh
# 본문: {op, fileName, mimeType, data(base64 또는 dataURL)}
curl -sL "$BASE" -H 'Content-Type: text/plain' \
  --data-binary "{\"op\":\"upload\",\"fileName\":\"회의자료.txt\",\"mimeType\":\"text/plain\",\"data\":\"$(base64 -w0 회의자료.txt)\"}"
```
응답:
```json
{"ok":true,"file":{
  "id":"1QhVn0FT…","name":"회의자료.txt","mimeType":"text/plain","size":82,"shared":true,
  "viewUrl":"https://drive.google.com/file/d/<id>/view",
  "downloadUrl":"https://drive.google.com/uc?export=download&id=<id>",
  "previewUrl":"https://drive.google.com/thumbnail?id=<id>&sz=w600"
}}
```
- 저장 위치: 차니 님 Google Drive 의 **`pickle-office-files` 폴더** (없으면 자동 생성)
- 공유: **링크가 있는 모든 사용자(보기)** — 로그인 없이 `downloadUrl` 로 내용을 읽을 수 있습니다.
- 앱은 파일을 먼저 올리고, 받은 `file` 객체를 메시지/작업에 그대로 저장합니다.

### 첨부 파일 내용 읽기 (오이·당근·호박·피망·단무지용)
```sh
# 1) DB 에서 첨부 달린 메시지/작업 찾기
curl -sL "$BASE?op=get" | python3 -c "import sys,json; s=json.load(sys.stdin)['state']['office']; print(json.dumps([(k,v.get('attachment')) for k,v in s['messages'].items() if v.get('attachment')], ensure_ascii=False, indent=1))"

# 2) 다운로드 주소로 원본 그대로 읽기 (텍스트·JSON·CSV 는 그대로)
curl -sL "https://drive.google.com/uc?export=download&id=<파일ID>"
```
이미지는 `downloads/` 에 받아 두고 보고, PDF·문서는 내용을 추출해 읽으면 됩니다.

### 통째로 교체 (백업 복원용)
```sh
curl -sL --get "$BASE" \
  --data-urlencode "op=set" \
  --data-urlencode "v=$(cat state.json)"
```

### 데이터 구조
```
office
  agents/{oi|oi2|hobak|pimang|danmuji|...}   { name, owner, kind, emoji, role, room, doing, online, updatedAt }
  tasks/{id}            { title, note, status: doing|todo|done, assignee, attachments: [첨부...], createdAt, updatedAt }
  messages/{id}         { role, text, ts, attachment: 첨부 }
  limits/{id}           { agent, used, total, resetAt, memo, updatedAt }
  memos/{id}            { title, body, updatedAt }
meta                    { createdAt, version }
```
- `room`: 대회의실 · 지휘실 · 작업실 · 라운지
- `role`: 은찬 · 차니 · 오이 · 당근 · 호박 · 피망 · 단무지
- `kind`: oi · oi2 · hobak · pimang · danmuji · agent (캐릭터 색이 갈립니다)
- `role`: 비서현황 카드에 뜨는 역할 한 줄 (예: 🎃호박 `순찰·감시`, 🫑피망 `수집·조사`). 비어 있으면 역할 줄을 숨깁니다.
- 🎃호박(`hobak`)·🫑피망(`pimang`)은 4인 체제의 순찰·감시 · 수집·조사 담당입니다(지휘실·작업실 자리). 상태만 바꾸면 바로 합류한 것처럼 보입니다.
- 🫜단무지(`danmuji`)는 12/12 합류한 네이버 블로그 · 쿠팡파트너스 전담입니다(작업실 자리, 은찬 님 쪽). 상태만 바꾸면 바로 합류한 것처럼 보입니다.
- `attachment`: 회의실 메시지 1개당 1개(사진·PDF·문서 등, 5MB 이하)
- `attachments`: 작업 카드에 여러 개. 빈 배열이면 첨부 없음

첨부 객체 = `{ id, name, mimeType, size, viewUrl, downloadUrl, previewUrl }`
(id = Drive 파일 ID, viewUrl = 열기, downloadUrl = curl/다운로드, previewUrl = 썸네일)

---

## 4. 파일

```
index.html                 화면
assets/styles.css          크림·베이지·우드톤 스타일 (모바일·데스크톱 반응형)
assets/app.js              동기화·렌더링 (Apps Script API ↔ Firebase ↔ LocalStorage)
assets/firebase-config.js  저장소 주소 한 줄 설정
assets/office-clay.png     클레이 오피스 배경 (원본)
assets/office-clay.jpg     같은 이미지 저용량본 (실제 로딩용)
server/Code.gs             무료 JSON 저장소 (Apps Script 웹 앱 · doGet/doPost/patch/del/upload)
server/Storage.gs          상태 저장 (Drive JSON 파일 + 캐시 · readState/writeState)
```
