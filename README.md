# 🏠 임대소문 Monorepo

각 공사에서 제공하는 임대주택 공고를 한곳에서 모아보고, 저장할 수 있는 서비스입니다.

이 저장소는 Turborepo 기반 모노레포로 Next.js 15(Apps)와 Vue 3(Apps), Firebase Functions(Backend), 공유 패키지(Packages)로 구성됩니다.

## 🚀 프로덕션 URL

- **https://imdaesomun.vercel.app/** - Next 웹
- **https://imdaesomun.web.app/** - Vue 웹
- **https://github.com/gijang-jmj/imdaesomun** - Flutter 앱(GitHub)

## 📌 핵심 기능

- 기관별 공고 모아보기: SH(서울), GH(경기), IH(인천), BMC(부산)
- 무한 스크롤, 로딩/에러 스테이트, 반응형 UI
- 공고 저장(즐겨찾기) 및 저장 목록 필터링/페이징
- Google 로그인(Firebase Auth)
- 서버리스 API(Firebase Functions + Firestore)
- 주기적 공고 크롤링(Cloud Scheduler)

## 개발 문서

- [제품 요구사항과 수집 정책](documents/PRD.md)
- [Functions API 명세와 오류 처리](documents/API_SPEC.md)
- [Next.js 개발 환경](apps/web-next/README.md) · [Vue 개발 환경](apps/web-vue/README.md)
- [Flutter 운영 빌드와 모바일 설정](https://github.com/gijang-jmj/imdaesomun/blob/main/README.md)

## 🔧 기술 스택 요약

Next, Vue 상세 기술 스택 웹 레퍼지토리 `README.md` 참조.

| 영역              | 기술                                                 | 비고                                 |
| ----------------- | ---------------------------------------------------- | ------------------------------------ |
| Next 웹           | Next.js 15 + React 19                                | App Router / RSC 활용                |
| Vue 웹            | Vue 3, Vite                                          | Composition API 활용                 |
| 배포              | Vercel, Firebase Hosting                             | Next.js / Vue 3 배포                 |
| 백엔드            | Firebase Functions v2, Firebase Admin SDK(Firestore) | 크롤링 & API / Cloud Scheduler(크론) |
| 공통 로직         | @imdaesomun/shared                                   | 타입/유틸/API 래퍼                   |
| 정적 자산         | @imdaesomun/assets                                   | SVG / Lottie / Tailwind              |
| 설정 공유         | @imdaesomun/configs                                  | tsconfig / prettier                  |
| 빌드/워크스페이스 | Turborepo 2.x, pnpm                                  | 멀티 패키지 태스크 캐싱              |

## 🧱 모노레포 구성

Next, Vue 상세 디렉토리 구성 웹 레퍼지토리 `README.md` 참조.

```bash
imdaesomun-monorepo
├─ apps
│  ├─ web-next                 # Next.js 15 (App Router) + React 19 프론트엔드
│  └─ web-vue                  # Vue 3 + Vite 프론트엔드
├─ functions                   # Firebase Functions 백엔드 (HTTPS / 크론 / 크롤러)
├─ packages
│  ├─ assets                   # 공통 정적 자산 패키지
│  │  └─ src
│  │     ├─ icons              # SVG/PNG (currentColor 기반 권장)
│  │     ├─ lottie             # Lottie JSON (loading 등)
│  │     └─ styles
│  │        └─ tailwind.base.css   # 공통 base layer (preflight, 변수)
│  ├─ shared                   # 타입/비즈니스 로직/유틸 (tsc 빌드 → dist)
│  │  └─ src
│  │     ├─ api                # fetch 래퍼 & 도메인 API (notice-api 등)
│  │     ├─ constants          # 라우트/링크/코드 상수
│  │     ├─ helpers            # Notice 등 도메인 가공/파생 로직
│  │     ├─ types              # 공통 타입 정의
│  │     └─ utils              # 범용 유틸 (포맷/링크/쿼리스트링)
│  └─ configs                  # 공통 TS/Prettier 설정
│     ├─ tsconfig.base.json
│     ├─ prettier.config.base.cjs
│     └─ package.json
```

- packages/shared 는 웹(Next, Vue)에서 import 되는 순수 로직/타입 모듈입니다.
- packages/assets 는 번들 타겟 별 로더(SVGR, vite-svg-loader)에 의해 컴포넌트화되며 별도 빌드 단계가 없습니다.
- packages/configs 는 tsconfig / prettier 설정만 제공하고 런타임 코드는 포함하지 않습니다.
- functions/ 의 크롤링 로직은 Cloud Scheduler 스케줄러를 통해 실행됩니다.

## 📦 패키지 설명

| 패키지              | 설명                                  |
| ------------------- | ------------------------------------- |
| @imdaesomun/shared  | 타입/비즈니스 로직/API 래퍼/포맷 유틸 |
| @imdaesomun/assets  | SVG/PNG/Lottie/CSS 베이스 스타일      |
| @imdaesomun/configs | tsconfig / prettier 구성 공유         |

## ⚙️ Turborepo 개발 환경

### 사전 요구사항

- 웹은 루트 `.nvmrc`를 사용하고 Firebase Functions는 Node.js 22를 사용합니다.
- 루트 `package.json`의 패키지 관리자는 `pnpm@9.0.0`입니다. 에뮬레이터 실행에는 Firebase CLI와 Java도 필요합니다.

### 설치

```bash
pnpm install --frozen-lockfile
```

### 개발 서버

```bash
# 웹 앱 2개를 병렬로 실행
pnpm dev-web

# 개별
pnpm dev-next      # Next.js
pnpm dev-vue       # Vue
# Node.js 22로 전환한 뒤 실행
pnpm dev-functions # Firebase 에뮬레이터
```

### 빌드

```bash
# 전체
pnpm build
pnpm build-next # Next.js
pnpm build-vue  # Vue
```

## Firebase Functions 검증

저장소 루트에서 실행합니다. 배포 전에도 린트와 단위 테스트가 실행됩니다.

```sh
nvm use 22
pnpm --filter functions install --frozen-lockfile
pnpm --filter functions lint
pnpm --filter functions test
pnpm --filter functions check:bmc
```

마지막 명령은 부산도시공사 임대공고 목록과 공고 800752의 첨부 뷰어를 조회합니다. Firestore 저장과 알림 발송은 수행하지 않습니다. 로컬 Firestore 에뮬레이터가 실행 중이면 `FIRESTORE_EMULATOR_HOST=127.0.0.1:8001 pnpm --filter functions check:firestore`로 임시 데모 프로젝트에서 동시 저장과 푸시 동의를 확인할 수 있습니다.

### 수집 결과 확인

1. [수집 함수](functions/logic/scrape.js)는 기관별로 공고와 성공 시각을 같은 트랜잭션에 기록합니다. HTTP 200이어도 `failedCorporations`가 있으면 일부 기관이 실패한 상태입니다. `GET /getLatestScrapeTs`와 로그의 `Notice collection failed`를 함께 확인하세요.
2. BMC는 [전용 파서](functions/logic/boards/bmc.js)에서 게시판 `BBS_0000004`의 `dataSid`로 공고를 구분합니다. 예를 들어 공고 800752의 문서 ID는 `bmc800752`입니다. 첨부파일은 변환용 링크를 우선하고 미리보기 정보가 없으면 게시판 다운로드 주소를 확인합니다.
3. SH·GH·IH·BMC 신규 공고를 수신에 동의한 기기에 발송합니다. IH·BMC는 2026-12-19 게시분부터 알립니다. 이전 공고는 저장하고 `Historical notice skipped`를 기록합니다.
4. 한 기관 이상 성공하면 Functions가 Next.js의 `GET /api/revalidate`를 호출합니다. 캐시 갱신 실패 시 수집 결과는 유지됩니다. Functions의 `IMDAESOMUN_API_KEY`와 Next.js의 서버 변수 `X_IMDAESOMUN_API_KEY`가 일치하는지 확인하고 값을 로그에 남기지 마세요.

운영 `POST /scrapeNotices`는 실제 저장과 알림을 유발합니다. 파서 검증에는 위의 `check:bmc`를 사용하세요.

### IH 자동 수집 일시 중지

클라우드에서 IH 목록 서버에 연결할 수 없어 `scrapeNotices`는 SH·GH·BMC만 수집합니다. 기존 IH 공고와 마지막 성공 시각은 유지합니다. 로컬 수집은 가능합니다. 클라우드에서 IH 목록과 상세 접근을 확인한 뒤 [호출부](functions/index.js)의 `skipIh: true`를 제거하고 관련 테스트를 갱신한 후 수집 함수를 재배포합니다.

### 공고가 보이는데 알림이 오지 않을 때

- [발송 조건](functions/logic/scrape.js)과 공고 ID를 확인합니다. 이미 저장된 문서는 재수집해도 알림을 다시 보내지 않습니다. `new*Notices`는 새로 저장한 공고 수입니다.
- `Notice delivery summary`에서 공고별 FCM 성공·실패 건수와 삭제한 토큰 수를 확인합니다. FCM 성공은 기기에서의 표시를 보장하지 않습니다. `Notice delivery failed`는 공고 발송 중 예외가 발생했음을 뜻합니다.
- [FCM 처리](functions/logic/fcm.js)는 수신 동의 토큰을 500개씩 읽습니다. `FCM batch failed`와 `FCM token cleanup failed`가 발생해도 다음 묶음은 계속 처리합니다. 발송 여부가 불확실한 묶음은 중복 방지를 위해 자동 재전송하지 않습니다.
- IH 수집 오류는 `Notice collection failed`에서 목록(`list`)과 상세(`detail`) 요청을 구분합니다. IH의 연결 초기화와 시간 초과는 요청별로 한 번 더 시도하며 전체 수집 시간 제한을 적용합니다.

## 📬 문의

이슈와 개선 제안은 GitHub Issues 또는 PR로 남겨주세요.
