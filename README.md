# 📸 Smart Image Resizer (`v1.1`)

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-10b981?style=flat-square&logo=github)](https://ranyrany.github.io/photo_Resizer/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](LICENSE)
[![Built with: Vanilla JS & Canvas](https://img.shields.io/badge/Built%20with-HTML5%20Canvas%20%26%20JSZip-6366f1?style=flat-square)](#)
[![Privacy: 100% Client-Side](https://img.shields.io/badge/Privacy-100%25%20Client--Side-f59e0b?style=flat-square)](#)

> **서버 전송 없이 100% 브라우저 내에서 안전하게** 사진 비율·실제 치수(`mm`/`cm`/`inch`/`px`) 변환, 목표 용량(KB) 압축, **AI 없는 선택 색상 배경 삭제(포토샵 마술봉 + 프리미어 컬러키)**, 그리고 개인 `.env` API 키를 활용한 AI 배경 제거까지 한 번에 처리하는 웹 이미지 편집 도구입니다.

👉 **바로 사용하기 (Live Demo)**: [https://ranyrany.github.io/photo_Resizer/](https://ranyrany.github.io/photo_Resizer/)  
🏠 **Powered by**: [컴수리샵.com](https://컴수리샵.com)

---

## ✨ 주요 기능 (Features)

### 1. 🪄 배경 삭제 스튜디오 (AI 없이 0.1초 즉시 처리)
업로드된 각 사진 카드의 **`배경 지우기`** 버튼 또는 미리보기 팝업에서 전용 스튜디오를 열 수 있습니다.
- **🪄 마술봉 (인접 영역만 — 포토샵 방식)**: 클릭한 픽셀과 연결된 배경만 투명하게 제거합니다. *(예: 원형 로고의 바깥 흰 배경만 지우고 안쪽 흰 글자는 그대로 유지)*
- **🎯 컬러키 (전체 동일색 — 프리미어 프로 Ultra Key 방식)**: 선택한 색상과 유사한 영역을 이미지 전체에서 한꺼번에 제거합니다.
- **🧹 수동 지우개 & 🖌️ 원본 복원 브러시**: 남은 잡티를 직접 문질러 지우거나, 과하게 지워진 부분을 원본 픽셀로 되살릴 수 있습니다.
- **⚡ 모서리 자동 지우기**: 이미지 네 모서리 색상을 감지해 단색 배경을 원클릭으로 제거합니다.
- **실시간 미세 보정**: **허용 오차(유사도)** 및 **가장자리 부드럽게(경계 정리)** 슬라이더 조절 시 직전 클릭 영역에 실시간 반영됩니다.
- **편의 도구**: 배경 확인 전환(체커보드 / 검정 / 흰색 / 초록), 원본 비교(누르고 있기), 실행 취소(`Ctrl + Z`, 최대 15단계), 초기화, **투명 PNG 바로 저장** 및 **리사이저 자동 연동(투명 여백 자동 전환)**.

### 2. 🔑 개인 AI 키 `.env` 적용 (선택 기능)
- 상단 헤더 또는 배경 삭제 스튜디오의 **`.env 적용`** 버튼으로 본인 PC의 `.env` 파일을 불러와 AI 자동 배경 제거를 사용할 수 있습니다.
- **보안 설계**: 불러온 `.env` 파일은 **현재 브라우저 탭의 메모리에서만** 읽히며, 서버·깃허브·로컬 스토리지에 저장되지 않습니다(새로고침 시 자동 초기화).
- **자동 키 판별 및 다중 서비스 지원**:
  - `GEMINI_API_KEY` / `GOOGLE_API_KEY` *(Google `AIza...` / `AQ....` 형식 자동 감지 — 1단계 `gemini-2.5-flash` 세그멘테이션 + 2단계 이미지 모델 자동 탐색)*
  - `REMOVE_BG_API_KEY` *(remove.bg)*
  - `PHOTOROOM_API_KEY` *(PhotoRoom)*
  - `CLIPDROP_API_KEY` *(Clipdrop)*
  - `OPENAI_API_KEY` *(OpenAI — 브라우저 CORS 제한 시 `OPENAI_BASE_URL` 프록시 연동 지원)*
- 하나의 `.env`에 여러 키가 들어있는 경우, 모달 내 드롭다운으로 사용할 AI 서비스를 전환할 수 있습니다.

### 3. 📐 2가지 리사이즈 모드 & 비율 고정
- **화면 비율 맞춤 모드**: `1:1`(인스타), `3:4`(증명), `4:3`, `9:16`(쇼츠/릴스), `16:9`(유튜브), **원본 비율 유지**, **커스텀 W:H**
- **실제 규격 치수 모드**: `mm`, `cm`, `inch`, `px` 단위 및 `300 / 150 / 72 DPI` 인쇄 해상도 지원
  - 빠른 프리셋: 🪪 여권(`35×45mm`), 📄 반명함(`30×40mm`), 💳 명함(`90×50mm`), 🖼️ 4×6 인화, 🖥️ 웹 FHD(`1920×1080px`), 📱 인스타(`1080×1080px`)
  - **가로/세로 비율 고정 버튼**, 업로드 원본 크기 감지 적용, 빠른 크기 조절(`75%`, `50%`, `25%`, `200%`)

### 4. 🎨 맞춤 방식 (Padding vs Crop)
- **Padding (여백 채우기)**: 원본 사진이 잘리지 않도록 보존하며 남는 공간을 원하는 색상(흰색·검정·파스텔·커스텀 컬러) 또는 **투명 알파(자동 `.png` 변환)**로 채웁니다.
- **Crop (비율 맞춰 자르기)**: 여백 없이 목표 캔버스를 꽉 채우도록 중앙 기준으로 깔끔하게 크롭합니다.

### 5. 🎯 스마트 압축 & 목표 용량(KB) 자동 맞춤
- **스마트 화질 압축**: 20% ~ 100% 품질 슬라이더로 선명도와 용량 균형 조절
- **목표 용량 이하 맞춤 (이진 탐색 알고리즘)**: `100KB`, `200KB`, `300KB`, `500KB`, `1MB` 또는 직접 입력한 용량을 초과하지 않도록 최적 화질을 자동 탐색 (이력서·공공기관·시험 접수용)

### 6. ⚡ 작업 흐름 및 편의 기능
- **다중 업로드**: 파일 선택, 드래그 앤 드롭, **클립보드 즉시 붙여넣기(`Ctrl + V`)** 지원 (`JPG`, `PNG`, `WEBP`, `BMP`, `GIF`)
- **90° 좌/우 회전**: 누워있는 스마트폰 사진을 클릭 한 번으로 회전 후 즉시 재변환
- **대형 미리보기 모달**: 썸네일 클릭 시 체커보드 배경 위에서 고화질 결과물 확인
- **실시간 프로그레스 바 & ZIP 일괄 다운로드**: 각 파일 개별 저장 및 `JSZip` 기반 전체 `resized_images.zip` 일괄 다운로드

---

## 📁 프로젝트 구조

```text
photo_Resizer/
├── index.html              # 메인 UI, .env 설정 모달, 배경 삭제 스튜디오 모달
├── logo.png                # 상단 헤더 로고 및 파비콘 (컴수리샵)
├── css/
│   ├── main.css            # 기본 레이아웃, 리사이저 컨트롤, 작업 목록, 미리보기 모달
│   └── studio.css          # .env 설정 모달 및 배경 삭제 스튜디오 전용 스타일
├── js/
│   ├── utils.js            # 공통 유틸(이미지 디코딩, 다운로드, 포맷, 토스트)
│   ├── resize-engine.js    # 비율/치수 계산, 캔버스 렌더링, 목표 용량 이진 탐색 압축
│   ├── bg-engine.js        # 순수 캔버스 알고리즘(마술봉, 컬러키, 경계 정리, 브러시)
│   ├── env-ai.js           # 범용 .env 파서 및 다중 AI(Gemini/remove.bg 등) 어댑터
│   ├── bg-studio.js        # 배경 삭제 스튜디오 & .env 모달 UI 컨트롤러
│   └── app.js              # 메인 화면, 업로드/붙여넣기, 큐, ZIP 일괄 다운로드
├── libs/
│   └── jszip.min.js        # 오프라인 일괄 ZIP 압축 라이브러리
├── .gitignore              # .env 및 시스템 임시 파일 커밋 방지
├── LICENSE                 # MIT 라이선스
└── README.md               # 프로젝트 문서
```

---

## 🔑 `.env` 파일 작성 예시 (선택)

AI 자동 배경 제거 기능을 개인 API 키로 사용하려면, 로컬 PC에 `.env` 파일을 만들어 아래 중 보유하신 키 1개 이상을 입력한 뒤 웹 앱의 **`.env 적용`** 버튼으로 불러오세요.

```env
# 보유하신 API 키 중 1개 이상 입력
GEMINI_API_KEY=AIza...
# REMOVE_BG_API_KEY=...
# PHOTOROOM_API_KEY=...
# CLIPDROP_API_KEY=...
# OPENAI_API_KEY=sk-...
```

> ⚠️ 개인 API 키가 담긴 `.env` 파일은 절대 GitHub 저장소에 커밋하지 마세요. (`.gitignore`에 `.env` 차단 규칙이 기본 포함되어 있습니다.)

---

## 🚀 로컬 실행 및 배포

### 로컬 실행
별도 설치나 빌드 없이 브라우저에서 `index.html` 파일을 바로 열어 사용할 수 있습니다.
```text
photo_Resizer/index.html
```

### GitHub Pages 배포
1. 저장소의 **Settings → Pages**로 이동합니다.
2. **Build and deployment**에서 Branch를 `main`, 폴더를 `/(root)`로 선택한 뒤 **Save**를 클릭합니다.
3. 1~2분 뒤 `https://<아이디>.github.io/<저장소명>/` 주소로 자동 배포됩니다.

---

## 📄 라이선스 (License)

이 프로젝트는 [MIT License](LICENSE)에 따라 자유롭게 사용, 수정 및 배포할 수 있습니다.
