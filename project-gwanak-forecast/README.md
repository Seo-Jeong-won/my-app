# 집의 다음 주인 — 관악구 소유권 이전 아틀라스

팀 LauD(박병주·서정원·이수경), 2026 스마트도시 데이터.

- 발행 주소: https://gwanak-property-forecast.tnrud3.workers.dev
- 코드: https://github.com/slee716-sk/assignment/tree/main/project-gwanak-forecast
- 버전: **2026-12-12 사용자 확인본** · GitHub main → Cloudflare Workers.
- 로컬 확인: http://127.0.0.1:8766/

## 발표와 탐색

페이지와 상단 메뉴는 **주제 → 선정 이유 → 데이터·전처리 → 지표와 식 → 분석 그림 → 지도 탐색 → 결론 → 필지 정보** 순서다. 앞부분은 핵심 요약과 대표 그림 3장으로 줄이고, 자료 출처·전처리 상세·9개 계산식·전체 그림·해석 범위는 펼침으로 제공한다.

분석 지도의 한 점은 건물 한 동이며, 같은 필지의 여러 건물도 각각 표시한다. **100m 격자는 핫스팟 화면에만** 사용한다. 필지·도로 경계는 백지도로 유지한다.
어디에 이전이 몰리는가 → 정비사업과 얼마나 겹치는가 → 정비 관련성을 구분한 뒤 남는 입지 차이는 무엇인가의 순서로 탐색한다.

상단 **5단계 메뉴**로 집별 이전 분포 → 정비 이력 비교 → 집별 입지 관계 → 100m 핫스팟 → 사례의 집 확인을 이동한다. 각 단계에서 조작 조건·질문·결과 패널을 함께 바꾼다. 연도·유형·입지 구간과 지도 위치는 일반 단계 전환에서 유지하며, 사례를 고르면 해당 장소와 근거 연도로 이동한다. 모바일은 조건/결과를 번갈아 열고, 발표 모드에서도 단계 메뉴를 유지한다.

- 입지: 지가·건축연령·연면적·지하철/공원/도림천 거리·혼합도 범위, 주택 유형, 도로접면, 경사.
- 사용자 구간: 쉼표로 경계를 입력해 같은 유형·입지 필터의 **밖·안을 같은 축으로 비교**. 지도 강조 범위를 바꾸어도 비교 그래프는 두 집단을 함께 유지한다.
- 정비 범위 분리: 기본은 **전체**. 후보·해제·관련사업 경계 안·밖과 선택연도 말 법정 지정 안·밖을 선택할 수 있다. 지도 위치와 입지 조건은 유지한다.
- 안·밖 비교: 현재 유형·입지 필터를 동일하게 적용한 전체/밖/안의 표본 수와 실제 이전 비율을 함께 표시. 판정 미확인은 따로 집계한다.
- 지표별 분석: 14개 지표 해설에서 기존 회귀·집단 비교·관계 결과 미확인을 구분. 구역 밖만으로 회귀를 재추정한 것처럼 표시하지 않는다.
- 정비구역: 2015–2025 연말 지정상태, 특정 구역, 현재 사업범주, 지정·해제 경계 전환.
- 제안서 RQ3: 지정 중·해제 후·자료상 이력 없음·지정 전·경계 미확인 상태별 집단 비교를 별도로 제공.
- 정성 분석: 11개 사례의 위치 이동·근거 연도·관측 패턴·해석·공식 근거 링크·원본 그림.
- 집 선택: 점을 누르면 그 건물의 50m·500m 혼합도, 이전 횟수·비율, 입지와 연도별 추이를 표시. 겹치거나 가까운 집도 목록에서 개별 선택한다.
- 발표 화면: 지도를 확장하고 조건·결과 패널을 각각 접기.
- QGIS 백지도: 필지 경계 45,064개·도로 필지 6,484개를 배경으로 켜고 끄기. 도로 중심선도 별도 선택.
- 관계 보기: 혼합도·연면적·지가·역거리 등 팀 분석 근거가 있는 8개 관계의 기본조건을 지도에 적용. 회귀와 기술 통계를 구분해 설명.
- 혼합도 유형별 비교: 단독·다가구·다세대를 선택하면 50m·500m의 기존 회귀 방향과 해석을 함께 표시. 선택연도의 두 반경 그래프는 공통 표본·구간·비율 축을 사용하고 CSV로도 내려받는다.
- 지도 색상: 입지 지표를 골라도 집의 이전 결과를 유지한다. 혼합도 반경은 각 집 주변의 측정 범위다. 100m Gi*·반복 연수는 핫스팟 원본 분석이며, 필터는 해당 주택이 있는 격자를 강조한다.
- 내보내기: 현재 조건의 구간별 집계 CSV, 원본 PNG 23장.

연구 주제·선정 이유·데이터와 전처리·지표와 식·분석 그림은 지도 앞에서 간략히 소개한다.
분석 지도 바로 아래에 **간략한 결론 → 별도 필지 정보 지도**를 추가했다. [필지 정보 지도](https://gwanak-property-forecast.tnrud3.workers.dev/#parcel-service)는 관악구 전체 → 행정동 → 필지를 클릭하며 확대한다. 필지 정비 경계, 연결 건물의 지하철 보행거리·50m/500m 용도 구성, 층별 세부 시설과 공원 정보를 제공한다. 같은 필지의 여러 건물은 개별 선택한다. 2026년 필지별 이전 확률과 100m 격자의 예상 이전 필지 수를 조회한다. [모형·검증·재생성](docs/forecast.md). [자료와 동작 범위](docs/parcel-information-service.md).

주변 시설은 2026년 10월 층별개요의 소매점·휴게음식점·일반음식점·의원·학원 등 257개 용도를 27,976동에 연결했다. 분석 주택 4,942동의 비주거층도 포함한다. 시설 용도를 고르거나 표의 행을 누르면 지도에서 해당 건물을 강조한다. 같은 건물·같은 용도는 한 동으로 세며, 업소 수나 현재 영업 여부를 뜻하지 않는다. 건물 주용도 집계는 접힌 참고표로 제공한다.
흑백·주황·1px 선, 카드·그림자 없는 화면. 원본 PNG의 색·범례는 보존했다.

## 기준 자료와 범위

필지를 선택하면 정보 맨 위에서 **2025년 개별공시지가와 법정 정비구역 안·밖·일부 겹침·경계 미확인**을 함께 확인한다. 공시지가는 필지 원자료에 직접 연결해 건물 선택과 관계없이 유지하며, 45,064필지 중 44,925필지에 값이 있다. 나머지 139필지는 자료 없음으로 표시한다. 화면은 만원/㎡와 원/㎡를 병기한다. 정비 판정은 **2026 확보 자료(기본) / 2025년 말**을 전환하며, 법정 경계와 관련사업 참고 경계를 지도에 구분해 표시한다.

정비구역 누락 점검에서 2026년에 지정된 신림5·신림6·신림8이 2025년 말 판정에서는 구역 밖으로 표시되는 원인을 확인했다. 원본 QGIS의 현재 사업 93건(모아타운 6·소규모 39 포함)은 누락 없이 대조했으며, 별도 취소 검토 2건과 해제 이력을 참고 경계로 표시한다. 필지에는 사업 이름·종류·단계도 표시한다. 2015–2025 분석 지도와 기존 Gi*·정비 분류는 유지한다. ‘건물 비율 이전율’ 표기는 ‘건물 환산 이전 비율’로 명확히 하고 환산 예시를 정비 이력 비교 화면에 추가했다.

[Notion 제안서](https://app.notion.com/p/42032921929280d5b047fc6239985230), [20261127 진행 상황 공유](https://app.notion.com/p/42432921929280069dcbd5dca5b5b89c), 2026-12-11 로컬 정리, 통합 QGIS·실제 분석 산출물을 대조했다.
예측은 2015~2025년 자료를 사용하며 2023~2025년을 한 해씩 앞서 예측해 검증했다.
[현재 화면과 발표 흐름](docs/building-hotspot-explorer.md), [제안서 포함·변경·제외 대조](docs/proposal-coverage.md), [QGIS 대조표](docs/qgis-scope.md).

- 포인트 20,481동, 관측이 한 해 이상 있는 건물 20,421동, 건물-연 212,961행.
- 대상 프레임 36,983채·20,536동과 위치·관측이 가능한 표본은 구분한다.
- 기존 집-연 표의 호수 역수 가중치로 집계. 격자 8,744행의 관측량·이전 몫·기대값과 일치 여부 확인.
- 핫스팟은 기존 100m 격자·250m 이웃 Gi*의 원본 결과를 실제 격자로 표시한다. 건물별 Gi*나 필터 후 재검정이 아니다.
- 연도별 정비구역 상태는 지정·해제일을 적용한다. 과거 경계 변경 전체를 복원하지 않았고 미확인 경계를 구분한다.
- 지도 필터의 지가는 선택연도 값, 건축연령은 해당 연말, 지하철·혼합도는 연도별 산출표, 공원·도림천 거리는 현재 보행망 기준.
- 과거 철거 주택의 누락·현재 용도를 이용한 과거 혼합도·위치 대체·망 연결의 한계를 설명한다.
- [공개 필드와 출처](public/data/manifest.json). 소유자 성명·주민번호·소유자 주소·대장 PK·PNU는 공개하지 않는다.

## 파일 구성

| 파일 | 역할 |
|---|---|
| `public/index.html`, `style.css` | 연구 설명·계산식·그림 보관함 |
| `public/research.css` | 지도 앞의 간략한 연구 요약·펼침 자료·대표 그림 배치 |
| `public/explorer.js`, `explorer.css` | 지도 위 조건·집 포인트·비교·해석·발표 화면 |
| `public/journey.js`, `journey.css` | 5단계 화면 구성·탐색 메뉴·단계별 조건과 결과·모바일 배치 |
| `public/scope.js` | 건물별 정비 관련 경계·선택연도 지정 분류와 정의 |
| `public/view-analysis.js` | 집별 표시 자료·집단 가중 집계·원본 핫스팟 색상 |
| `public/parcel-service.js`, `parcel-service.css` | 구→행정동→필지 확대, 필지·개별 건물 정보와 빈 예측 확률 칸 |
| `public/parcel-geometry.js`, `parcel-info.js`, `data-store.js` | 필지·정비 경계 판정, 주변 시설 집계, 두 지도 자료 공유 |
| `public/app.js` | 그림 목록·확대·목차 |
| `public/data/points.json` | 건물 대표점·허용 속성·사례·사전 |
| `public/data/basemap.json` | QGIS 필지·도로 필지 도형만 포함, 화면 범위별 묶음 |
| `public/data/parcels.json` | 필지 정보 지도의 익명 도형·건물 연결 자료. 기존 집 지도와 별도 |
| `public/data/service-areas.json`, `service-neighborhoods.json`, `service-facilities.json` | 21개 행정동·필지 연결, 2025년 주변 구성, QGIS 시설 주용도·공원 |
| `public/data/service-floor-uses.json` | 2026.10 층별 세부 용도·면적, 익명 건물 위치·연결 방식. 원본 PK·PNU 제외 |
| `public/data/service-parcel-prices.json`, `scripts/prepare-parcel-prices.mjs` | 2025년 필지별 공시지가의 익명 배열·로컬 연결 변환 |
| `public/data/service-renewal.json`, `public/renewal-reference.js`, `scripts/prepare-renewal-reference.mjs` | 20개 법정 이력·93개 관련사업·2개 취소 참고 경계, 기준시점·레이어 전환 |
| `public/data/mix-evidence.json` | 유형별 50m·500m 회귀 방향과 해석 범위 |
| `public/data/relationships.json` | 팀 분석에서 확인한 관계·조건·근거 그림·해석 범위 |
| `public/data/indicator-evidence.json` | 지표별 기존 근거·현재 범위에서 읽을 방법·원본 그림 |
| `public/data/years/2015.json` ~ `2025.json` | 포인트 순서와 일치하는 연도별 집계·입지·정비상태 |
| `public/data/map.json`, `analysis.json` | 배경 경계·역·도로, 기존 주변 핫스팟 결과 |
| `public/assets/figures/` | 주요결과 PNG 23장 |
| `scripts/export-point-analysis.py` | 기존 비식별 집-연 분석표를 건물-연으로 집계 |
| `scripts/prepare-points.mjs` | 공개용 순번·속성·연도 파일 변환 |
| `scripts/verify-points.mjs`, `verify-data.mjs` | 집계·시점·파일 일치 검증 |
| `scripts/verify-scope.mjs` | 후보지·해제·미확인 처리, 연도 전환, 지표 해설 검증 |
| `scripts/verify-view-analysis.mjs` | 집별 독립 표시·동일 좌표 집 구분·결측·100m 핫스팟 검증 |
| `scripts/verify-journey.mjs` | 단계 순서와 집/100m 표현 단위 제약 검증 |
| `scripts/prepare-parcel-service.mjs`, `spatial-source.mjs`, `verify-parcel-service.mjs` | 수업 행정동·기존 QGIS·혼합도 연결 및 필지 정보 검증 |
| `scripts/export-floor-locations.mjs`, `export-floor-uses.py`, `prepare-floor-facilities.mjs`, `verify-floor-facilities.mjs` | 층별 ZIP의 세부 용도 추출·익명 위치 연결·50m/500m 시설 검증 |
| `scripts/prepare-basemap.mjs`, `verify-basemap.mjs`, `verify-mix-parcels.mjs` | 필지·도로 도형과 내부 연결·혼합도 비교 검증 |
| `scripts/serve.mjs` | localhost 서버 |
| `wrangler.jsonc` | 기존 이름 유지, `public/`만 발행 |

## 로컬 확인

Node.js 24 이상. 공개 파일은 추가 라이브러리 없이 실행된다.

```powershell
node scripts/verify-data.mjs
node scripts/verify-points.mjs
node scripts/verify-basemap.mjs
node scripts/verify-mix-parcels.mjs
node scripts/verify-scope.mjs
node scripts/verify-view-analysis.mjs
node scripts/verify-journey.mjs
node scripts/verify-parcel-service.mjs
node scripts/verify-floor-facilities.mjs
node scripts/verify-renewal-reference.mjs
$env:PORT = '8766'
node scripts/serve.mjs
```

브라우저에서 http://127.0.0.1:8766/ 를 연다. JSON 요청이 있으므로 HTML을 파일로 직접 열지 않는다.

## 자료 재생성

연구 폴더 접근 권한과 pandas 3 호환 Python이 필요하다. 기존 `f_adj.pkl`, `H.pkl`, `e_adj.pkl`, `nonzone_cells.pkl` 분석 중간표를 읽으며 소유자 원자료를 읽지 않는다.
중간 CSV는 **저장소 밖** 폴더에 둔다. 기존 변환 1단계 `prepare-data.mjs`는 `prepare-points.mjs`가 함께 실행한다.

```powershell
python scripts/export-point-analysis.py "연구 폴더" "저장소 밖 중간 폴더"
node scripts/prepare-points.mjs "연구 폴더" "저장소 밖 중간 폴더"
node scripts/verify-points.mjs
```

Python은 함수·조건·반복문과 pandas 집계로 작성하며 class·lambda·try/except를 쓰지 않는다.

## 승인 후 제출

사용자 시안 OK 후 `assignment/`에서 실행한다. 작성자 설정은 유지한다.

```powershell
git add project-gwanak-forecast README.md
git commit -m "Add Gwanak ownership atlas and presentation map"
git push
```

과제 폴더에서:

```powershell
npx -y wrangler@4 deploy
curl.exe -sI https://gwanak-property-forecast.tnrud3.workers.dev
```

API 키·`.env`·`.dev.vars`는 커밋하지 않는다. Notion 제출은 사용자가 진행한다.
공간 출처는 본문·manifest에 기재했다. 서울플랜+ 경계는 자료목록상 공공누리 제4유형, OSM은 [© OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright). 과제 지도는 법적 효력이 없다.
