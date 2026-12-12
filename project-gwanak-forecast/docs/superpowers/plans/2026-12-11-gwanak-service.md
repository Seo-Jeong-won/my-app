# Gwanak Ownership Explorer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기존 제안 페이지를 연구 설명과 실제 격자 탐색을 제공하는 서비스로 확장한다.

**Architecture:** 로컬 집계 CSV와 GeoPackage의 공간 경계만 Node.js로 변환한다. 공개 HTML/CSS/JS가 변환 JSON을 읽어 SVG 지도·그래프·다운로드를 제공한다.

**Tech Stack:** HTML, CSS, browser JavaScript, Node.js 24 built-in SQLite, Cloudflare static assets.

**Spec:** ../../service-design.md (이 계획에서 상대 경로)

## Global Constraints

- 사용자 순서: 만들기 → 시안 확인(사용자 OK) → GitHub 푸시 → Cloudflare 발행 → 주소 확인.
- 흑백 + 주황 포인트 하나, 1px 선, 카드·그림자 없음, 한글 글꼴.
- 소유자 개인정보·API 키·개별 주택 식별자를 공개 파일에 넣지 않는다.
- 커밋·푸시·발행은 로컬 시안 OK 후에만 한다. 사용자 지정 절차가 단계별 커밋·별도 사전 승인 절차보다 우선한다.
- 이 세션에서 직접 작업한다. Python·추가 패키지 설치 없이 기존 집계값을 사용한다.

## Review Focus

- 해당 연도에 없는 격자는 0과 구분해 미관측 표시.
- 조정 전후 전환은 같은 선택 격자를 유지하고 그래프·범례·통계를 함께 변경.
- 다년 반복은 11년 중 해당 연도 수이며 연속 연수가 아님을 명시.
- 지도 가중 집계와 PNG 팀 횟수 집계의 수치 차이를 설명.
- 모바일에서 지도·계산식·표·확대 그림에 가로 넘침이나 조작 불가가 없어야 한다.

### Task 1: 공개 집계와 공간 파일 준비

**Files:** scripts/prepare-data.mjs, public/data/*.json, public/assets/figures/*.png

**Interfaces:** 입력은 연구 폴더 경로 한 개. 출력은 격자·연도별 배열과 SVG 경계 경로, 23장 그림 목록, SHA-256 원본 기록.

- [ ] CSV 허용 필드를 고정하고 경계·도로·역 열만 SQL로 선택한다.
- [ ] 분석 가능한 격자의 좌표·집계·z·기대값을 내보낸다.
- [ ] 연도별 적격 격자·핫스팟 수와 요약 CSV가 일치하고 반복 40→1인지 확인한다.

### Task 2: 설명과 탐색 화면 구현

**Files:** public/index.html, public/style.css, public/app.js

**Interfaces:** public/data/map.json, public/data/analysis.json, public/data/figures.json.

- [ ] 여섯 요청 내용을 문장·표·식·원본 그림과 연결한다.
- [ ] 지도 연도·지표·조정 조건, 격자 선택, 그래프, 확대·축소, CSV, 그림 갤러리를 구현한다.
- [ ] 키보드 선택, 오류 상태, 무관측 상태, 작은 화면을 지원한다.

### Task 3: 로컬 시안 검토와 문서

**Files:** README.md, ../README.md, scripts/serve.mjs, scripts/verify-data.mjs

- [ ] 집계 일치와 정적 자산 링크를 확인하고 서버를 localhost에서 연다.
- [ ] 브라우저로 연도·조정·선택·다운로드·모바일 동작을 확인한다.
- [ ] 시안을 사용자에게 보여주고 OK를 기다린다.
- [ ] OK 후에만 사용자 명령 순서대로 커밋·푸시·발행하고 HTTP 200 확인.
