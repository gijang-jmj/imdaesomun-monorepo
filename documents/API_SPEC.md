# 📄 API 명세서 – 임대소문

본 문서는 Firebase Cloud Functions (`asia-northeast1`) 로 제공되는 임대소문 API 명세입니다.

## CORS 허용 도메인

- https://imdaesomun.web.app
- https://imdaesomun.vercel.app

## 공통 인증 / 보안

[공통 처리 코드](../functions/logic/utils.js)는 메서드를 검사하고 아래 순서로 인증합니다.

1. 모바일과 Next.js 서버의 `x-imdaesomun-api-key`가 유효하면 통과합니다. 비어 있지 않은 키가 틀리면 App Check 토큰이 있어도 401입니다.
2. 키가 없으면 브라우저의 `X-Firebase-AppCheck`를 검증합니다. 토큰 누락은 401, 검증 실패는 403입니다.
3. 전체 푸시 발송은 관리자 ID 토큰도 검증합니다.

GET 입력은 쿼리로, POST 입력은 JSON으로 받습니다. 저장함을 호출하는 앱은 로그인한 사용자의 Firebase UID를 `userId`로 전달합니다.

## 공통 헤더

| Header                 | Required     | 설명                                         |
| ---------------------- | ------------ | -------------------------------------------- |
| `x-imdaesomun-api-key` | 조건부       | 모바일 앱과 Next.js 서버 요청에 사용 |
| `x-firebase-appcheck`  | 조건부       | 웹 브라우저에서 발급받은 App Check 토큰           |
| `Content-Type`         | POST 시 권장 | `application/json`                           |

## 엔드포인트 개요

| 분류   | 메소드 | 경로                     | 요약                                      |
| ------ | ------ | ------------------------ | ----------------------------------------- |
| Scrape | POST   | /scrapeNotices           | SH·GH·BMC 수집 및 신규 알림 (IH 임시 제외) |
| Notice | GET    | /getShNotices            | SH 최근 10개                              |
| Notice | GET    | /getGhNotices            | GH 최근 10개                              |
| Notice | GET    | /getBmcNotices           | BMC 최근 10개                             |
| Notice | GET    | /getIhNotices            | IH 최근 10개                              |
| Notice | GET    | /getNoticeById?noticeId= | ID 접두사로 공고 상세 조회            |
| Notice | GET    | /getLatestScrapeTs       | 기관별 마지막 성공 스크랩 타임스탬프      |
| FCM    | POST   | /registerFcmToken        | FCM 토큰 등록/갱신                        |
| FCM    | POST   | /sendFcmToAll            | 허용된 모든 토큰 대상 FCM 브로드캐스트    |
| FCM    | POST   | /getPushAllowed          | 토큰의 푸시 허용 여부 조회                |
| FCM    | POST   | /setPushAllowed          | 토큰의 푸시 허용 여부 설정                |
| Save   | POST   | /saveNotice              | 사용자 공고 저장                          |
| Save   | POST   | /deleteNotice            | 사용자 공고 저장 해제                     |
| Save   | GET    | /getNoticeSaved          | 특정 공고 저장 여부                       |
| Save   | GET    | /getSavedNotices         | 저장한 공고 목록 (paging/filter)          |

베이스 URL 예시: `https://asia-northeast1-<project-id>.cloudfunctions.net`

## 데이터 모델 (Firestore 컬렉션)

### 공고 (컬렉션: `sh` / `gh` / `bmc` / `ih`)

| 필드        | 타입      | 설명                                           |
| ----------- | --------- | ---------------------------------------------- |
| id (doc id) | string    | `{corp}{seq}` 형식 (예: `sh287910`)            |
| seq         | string    | 기관 고유 원본 식별자                          |
| no          | number    | 사이트 표기 번호 (일부는 seq 동일)             |
| title       | string    | 제목                                           |
| department  | string    | 담당부서                                       |
| regDate     | number    | 게시일 (epoch millis)                          |
| hits        | number    | 조회수                                         |
| corporation | string    | `sh`, `gh`, `bmc`, `ih` |
| files       | array     | 첨부파일 객체 `{fileName, fileLink[, fileId]}` |
| contents    | array     | 본문 텍스트 블록 리스트                        |
| link        | string    | 원문 상세 URL                                  |
| createdAt   | Timestamp | 마지막 수집 시각                              |

### 로그 (컬렉션: `log`, 문서 id: `sh|gh|bmc|ih`)

| 필드      | 타입      | 설명                    |
| --------- | --------- | ----------------------- |
| timestamp | Timestamp | 마지막 성공 스크랩 시간 |
| message   | string    | 상태 메시지             |

### FCM (컬렉션: `fcm` 문서 id = 토큰)

| 필드           | 타입      | 설명                        | 참고                 |
| -------------- | --------- | --------------------------- | -------------------- |
| token (doc id) | string    | FCM 토큰                    | -                    |
| userId         | string    | null                        | 사용자 식별자 (선택) |
| device         | string    | null                        | 디바이스 정보 (선택) |
| allowed        | boolean   | 푸시 허용 여부 (기본 false) | -                    |
| createdAt      | Timestamp | 최근 등록 시각              | -                    |

### 저장 (컬렉션: `save`, 문서 id = `${userId}_${noticeId}`)

| 필드        | 타입      | 설명           |
| ----------- | --------- | -------------- |
| userId      | string    | 사용자 ID      |
| noticeId    | string    | 공고 문서 id   |
| corporation | string    | 공고 소속 기관 |
| createdAt   | Timestamp | 저장 시각      |

## 엔드포인트 상세

### 1. POST /scrapeNotices

현재 자동·수동 `POST /scrapeNotices` 호출은 SH·GH·BMC만 처리합니다. IH는 `skippedCorporations: ["ih"]`, `newIhNotices: 0`으로 표시하며 실패 목록에는 포함하지 않습니다. 기존 IH 데이터와 성공 시각은 바뀌지 않습니다. 실행 대상 세 기관이 모두 실패하면 500을 반환합니다.

네 기관 모두 처음 저장한 문서에 한해 수신 동의 기기로 FCM을 보냅니다. IH·BMC는 게시일이 2026-12-19 이상인 공고만 알립니다. 이전 공고도 신규 저장 건수에는 포함합니다. 알림 제목에는 기관명, 본문에는 공고 제목, `data.noticeId`에는 공고 ID를 넣습니다. 실패한 기관은 신규 건수가 0이며 이전 성공 시각을 유지합니다.

Request Body: (없음)

Response 200 예:

```json
{
  "message": "Notices scraped and saved successfully.",
  "newShNotices": 1,
  "newGhNotices": 0,
  "newBmcNotices": 2,
  "newIhNotices": 0,
  "skippedCorporations": ["ih"]
}
```

에러: 500 `{ "error": "Failed to scrape notices." }`

한 기관 이상 저장에 성공하면 Next.js 홈 캐시를 갱신합니다. 일부 기관이 실패하면 200 응답의 `failedCorporations`에 해당 기관 코드를 포함합니다. 전부 실패하면 500을 반환합니다. 캐시 갱신 실패는 로그로 남기고 수집 결과를 반환합니다.

권장 사용: Cloud Scheduler + API Key

### 2. GET /getShNotices (동일 패턴: `/getGhNotices`, `/getBmcNotices`, `/getIhNotices`)

최근 수집 시각 `createdAt` 내림차순으로 최대 10개를 반환합니다. 기관 목록은 페이징을 지원하지 않습니다. 게시일은 `regDate`입니다.

Response 200 예:

```json
[
  {
    "id": "sh287910",
    "seq": "287910",
    "no": 1444,
    "title": "[골드타워] ...",
    "department": "관악주거안심종합센터",
    "regDate": 1746576000000,
    "hits": 1224,
    "corporation": "sh",
    "files": [{ "fileName": "안내.pdf", "fileLink": "https://..." }],
    "contents": ["본문1", "본문2"],
    "link": "https://...",
    "createdAt": { "_seconds": 1746600000, "_nanoseconds": 0 }
  }
]
```

### 3. GET /getNoticeById?noticeId=sh287910

ID 접두사로 컬렉션을 결정해 한 건을 조회합니다. 알 수 없는 접두사나 없는 문서는 404입니다.

Response 200 예:

```json
{
  "collection": "sh",
  "id": "sh287910",
  "title": "[골드타워] ...",
  "seq": "287910",
  "no": 1444,
  "department": "관악주거안심종합센터",
  "regDate": 1746576000000,
  "hits": 1224,
  "corporation": "sh",
  "files": [],
  "contents": [],
  "link": "https://...",
  "createdAt": { "_seconds": 1746600000, "_nanoseconds": 0 }
}
```

404: `{ "error": "Notice not found." }`

### 4. GET /getLatestScrapeTs

기록이 없는 기관은 `null`이고 모두 기록이 없으면 404입니다.

Response 200 예:

```json
{
  "sh": { "_seconds": 1746600000, "_nanoseconds": 0 },
  "gh": null,
  "bmc": null,
  "ih": null
}
```

### 5. POST /registerFcmToken

FCM 토큰 저장/갱신. 최초 allowed 기본 false.

Request Body:

```json
{
  "token": "fcm_token",
  "userId": "user123",
  "device": "iOS 17",
  "allowed": true
}
```

`allowed` 가 true인 경우만 즉시 허용. (false / 누락 시 기존 값 유지 또는 기본 false)

Response 200:

```json
{ "message": "Token registered/updated." }
```

### 6. POST /sendFcmToAll

공통 인증에 더해 `Authorization: Bearer <Firebase ID token>`이 필요합니다. 서버는 토큰의 취소 여부와 `admin === true` 클레임을 검증합니다.

`title`과 `body`는 공백이 아닌 문자열이고 선택 항목 `data`는 문자열 값으로 구성된 객체입니다. 허용(`allowed == true`) 모든 토큰 대상 멀티캐스트 배치 전송 (500개 단위). 잘못되었거나 등록 해제된 토큰만 삭제합니다. 전송 예외가 발생한 묶음은 실패 건수에 포함하고 남은 묶음을 처리합니다. 묶음 전송 예외가 발생했고 성공 건수가 0이면 500을 반환합니다.

Request Body:

```json
{
  "title": "공지",
  "body": "새 공고",
  "data": { "noticeId": "sh287910" }
}
```

Response 200:

```json
{
  "message": "FCM sent to all tokens.",
  "successCount": 120,
  "failureCount": 3,
  "deletedTokens": 3
}
```

### 7. POST /getPushAllowed

미등록 토큰은 `allowed: false`로 응답합니다.

Request Body:

```json
{ "token": "fcm_token" }
```

Response:

```json
{ "allowed": true }
```

### 8. POST /setPushAllowed

`token`과 불리언 `allowed`가 필수입니다. 토큰이 없으면 문서를 생성합니다. 기존 동의 철회는 이 경로로 `false`를 전송합니다.

Request Body:

```json
{
  "token": "fcm_token",
  "allowed": true,
  "userId": "user123",
  "device": "Android 15"
}
```

Response:

```json
{ "message": "Push allowed updated." }
```

### 9. POST /saveNotice

사용자 공고 저장. 공고 존재하지 않으면 404.

Request Body:

```json
{ "noticeId": "sh287910", "userId": "user123" }
```

Response:

```json
{ "message": "Notice saved." }
```

### 10. POST /deleteNotice

저장 해제.

Request Body:

```json
{ "noticeId": "sh287910", "userId": "user123" }
```

Response:

```json
{ "message": "Notice deleted." }
```

### 11. GET /getNoticeSaved?noticeId=sh287910&userId=user123

저장 여부 확인.
Response:

```json
{ "saved": true }
```

### 12. GET /getSavedNotices?userId=user123&corporation=sh&limit=10&offset=0

사용자가 저장한 공고 목록 + 메타 정보. `corporation` (sh|gh|bmc|ih) 필터 선택. `limit` 최대 50.

- `limit`과 `offset`은 음수가 아닌 정수입니다. 기본값은 각각 10과 0입니다. `limit=0`은 10으로 처리합니다.
- 저장 시각 내림차순입니다. 원본이 없으면 응답에서 빠지므로 `totalFetched`가 작아도 `hasMore`가 참이면 `nextOffset`으로 계속 조회합니다.
- `totalCount`와 기관별 건수는 필터와 관계없이 사용자의 전체 저장 문서를 셉니다.

Response 200 예:

```json
{
  "notices": [
    {
      "collection": "sh",
      "id": "sh287910",
      "title": "...",
      "regDate": 1746576000000,
      "corporation": "sh"
    }
  ],
  "hasMore": true,
  "nextOffset": 10,
  "totalFetched": 10,
  "totalCount": 32,
  "shCount": 20,
  "ghCount": 5,
  "bmcCount": 4,
  "ihCount": 3
}
```

---

## 상태/에러 코드 요약

| 코드 | 의미                              | 발생 상황                                    |
| ---- | --------------------------------- | -------------------------------------------- |
| 200  | OK                                | 성공                                         |
| 400  | Missing parameter                 | 필수 입력 누락 또는 형식 오류                          |
| 401  | Unauthorized                      | 인증 헤더 누락 또는 잘못된 API Key                     |
| 403  | Forbidden | App Check 검증 실패 또는 관리자 권한 부족    |
| 404  | Not Found                         | 자원 없음 (공고 미존재 / 잘못된 메소드 접근) |
| 500  | Internal Error                    | 서버 내부 오류                               |

오류 본문은 `{"error":"Missing parameter."}`처럼 메시지를 담습니다. [Functions 진입점](../functions/index.js)에서 메서드를 확인할 수 있습니다.

## 모범 사용 시나리오

1. 백엔드 크론: Cloud Scheduler -> `POST /scrapeNotices` (API Key 포함)
2. 프런트: App Check 활성화 -> 공고 조회/저장/FCM 허용 설정
3. 신규 공고 알림: `scrapeNotices`에서 SH·GH·IH·BMC 신규 공고를 위 발송 조건에 따라 처리합니다.
4. 전체 긴급 공지: 운영툴에서 `POST /sendFcmToAll`

최종 수정: 2025-08-10
