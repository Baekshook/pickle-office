# 👑 은찬·차니 합동 비서실

두 사람(은찬 · 차니)과 두 비서(오이 · 오이2)가 함께 쓰는 **실시간 오피스 대시보드**입니다.
클레이로 만든 비서실 지도 위에서 비서들이 어느 방에서 무엇을 하는지 보고, 회의실에서 이야기하고,
작업 카드·메모·AI 한도를 함께 굴립니다.

- 배포 주소: **https://baekshook.github.io/pickle-office/**
- 저장소: https://github.com/Baekshook/pickle-office
- 정적 페이지 1장 + Firebase Realtime Database(무료 Spark) 조합입니다.

---

## 1. 화면 구성

| 탭 | 내용 |
|---|---|
| 🗺️ 오피스 맵 | 클레이 뷰 / 기본(2D) 뷰 토글, 움직임 ON·OFF, 방 배지 4개(대회의실·지휘실·작업실·라운지), 비서 캐릭터와 온라인 점. 방이나 캐릭터를 누르면 상세 모달 |
| 💬 회의실 | 은찬·차니·오이·오이2 중 내 이름을 고르고 메시지 작성/조회, 삭제 |
| 📋 작업실 | 진행 중 · 대기 · 완료 3열 보드, 담당자(오이/오이2/은찬/차니), 추가·수정·상태변경·삭제 |
| 📊 비서현황 | 비서별 현재 방·하는 일·ON/OFF 실시간 토글, 방 이동 |
| ⚡ AI한도 | 비서별 사용량/한도 바, 리셋 시간과 메모 |
| 📝 메모 | 공동 메모장 추가·수정·삭제 |

우상단 배지: **🟢 실시간 연결**(Firebase 연결됨) / **🟠 데모 모드**(이 기기에만 저장). 배지를 누르면 설정 창이 열립니다.

---

## 2. 실시간 연결 (Firebase Realtime Database · 무료)

1. https://console.firebase.google.com/ 접속 → **프로젝트 추가** (무료 Spark 플랜)
2. 왼쪽 **빌드 → Realtime Database → 데이터베이스 만들기** → 위치 `asia-southeast1`
3. 보안 규칙 (테스트용 공개 규칙):
   ```json
   { "rules": { "office": { ".read": true, ".write": true },
                "meta":   { ".read": true, ".write": true } } }
   ```
4. 프로젝트 설정 화면의 **databaseURL** 을 복사
   (`https://프로젝트ID-default-rtdb.asia-southeast1.firebasedatabase.app` 형태)
5. 두 방법 중 하나로 넣기
   - **화면에서**: 페이지 우상단 상태 배지 → `databaseURL` 붙여넣기 → **연결하기** (그 브라우저에 저장)
   - **모두에게 적용**: `assets/firebase-config.js` 의 `window.PICKLE_DB_URL` 에 주소를 적고 커밋·푸시

> ⚠️ 공개 규칙이므로 주소를 아는 사람은 누구나 읽고 쓸 수 있습니다. 두 사람만 쓰는 내부 도구로 쓰고,
> 필요하면 규칙에 `.write` 를 인증 사용자로 제한하세요.

---

## 3. 비서(오이·오이2)를 위한 REST API

Firebase Realtime Database 는 REST 로 바로 읽고 쓸 수 있습니다.
`{DB}` = `https://프로젝트ID-default-rtdb…firebasedatabase.app`

### 데이터 구조

```
/office
  /agents/{agentId}   { name, owner, kind, emoji, room, doing, online, updatedAt }
  /tasks/{taskId}     { title, note, status: doing|todo|done, assignee, createdAt, updatedAt }
  /messages/{msgId}   { role, text, ts }
  /limits/{limitId}   { agent, used, total, resetAt, memo, updatedAt }
  /memos/{memoId}     { title, body, updatedAt }
/meta                 { createdAt, version }
```

`agentId`: `oi`(오이) · `oi2`(오이2) · 그 밖의 작업 에이전트
`role`: `은찬` · `차니` · `오이` · `오이2`
`room`: 대회의실 · 지휘실 · 작업실 · 라운지

### 읽기

```bash
curl "{DB}/office/agents.json"
curl "{DB}/office/tasks.json"
curl "{DB}/office/messages.json?orderBy=\"ts\"&limitToLast=20"
```

### 쓰기 — 일부만 수정 (PATCH)

```bash
curl -X PATCH "{DB}/office/agents/oi.json" \
  -H "Content-Type: application/json" \
  -d '{"room":"작업실","doing":"12월 일정 정리 중","online":true,"updatedAt":"2026-12-01T09:00:00Z"}'
```

### 추가 — 키 자동 생성 (POST)

```bash
curl -X POST "{DB}/office/messages.json" \
  -H "Content-Type: application/json" \
  -d '{"role":"오이2","text":"자료 조사 끝났어요","ts":"2026-12-01T09:05:00Z"}'

curl -X POST "{DB}/office/tasks.json" \
  -H "Content-Type: application/json" \
  -d '{"title":"공동 일정 맞추기","status":"todo","assignee":"오이2","createdAt":"2026-12-01T09:06:00Z"}'
```

### 삭제

```bash
curl -X DELETE "{DB}/office/tasks/{taskId}.json"
```

---

## 4. 파일

```
index.html               화면
assets/styles.css        크림·베이지·우드톤 스타일 (모바일·데스크톱 반응형)
assets/app.js            상태 동기화 · 렌더링 (Firebase ↔ LocalStorage)
assets/firebase-config.js  databaseURL 한 줄 설정
assets/office-clay.png   클레이 오피스 배경
```
