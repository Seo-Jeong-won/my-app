import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import {renewalBasis} from '../public/scope.js';
import { csv, geometry, svgPath, point, research, root } from './prepare-data.mjs';

const dir = path.join(root, 'public/data');
const temporary = path.resolve(process.argv[3] || path.join(root, '../../.preview/point-source'));
const map = JSON.parse(readFileSync(path.join(dir, 'map.json'), 'utf8'));
const cellIndex = new Map(map.cells.map((c, i) => [c.id, i]));
const db = new DatabaseSync(path.join(research, 'QGIS/관악구_지도.gpkg'), { readOnly: true });
const dictionaries = { kinds: [], roads: [], slopes: [], districts: [], states: [], analysisStates: [], categories: [], projects: [] };
function code(dictionary, value) {
  const text = String(value ?? '').trim();
  if (!text) return -1;
  const values = dictionaries[dictionary];
  let index = values.indexOf(text);
  if (index < 0) { index = values.length; values.push(text); }
  return index;
}
const number = value => value === null || value === undefined || value === '' || !Number.isFinite(+value) ? null : +value;
const rounded = (value, digits = 4) => { const n = number(value); return n === null ? null : +n.toFixed(digits); };
const metadata = db.prepare('SELECT geom, "표제부PK(bldrgst)" AS pk, 구분 AS kind, 사용승인일 AS approval, 소유자자료있는호 AS units FROM 대상건물_점 ORDER BY fid').all();
const pkIndex = new Map(metadata.map((row, i) => [String(row.pk), i]));
function keyed(sql) { return new Map(db.prepare(sql).all().map(row => [String(row.pk), row])); }
const attr = keyed('SELECT 표제부PK AS pk, "연면적㎡" AS area, 지상층수 AS floors, "연결된 용도변경 허가 수" AS permit FROM 대상건물_속성과_소유권이전');
const access = keyed('SELECT 건물PK AS pk, 공원_도보_m AS park, 하천_도보_m AS river FROM 도보접근성_건물');
const landColumns = [];
for (let year = 2015; year <= 2025; year++) landColumns.push(`"공시지가_${year}_원m2" AS p${year}`);
const land = keyed('SELECT 건물PK AS pk, 법정동 AS district, 도로접면 AS road, 경사구분 AS slope, 정비관련_첨부구역 AS projects,' + landColumns.join(',') + ' FROM 필지입지_건물');
const legalZones = db.prepare('SELECT geom, 구역ID AS id, 구역명 AS name, 사업유형 AS type, 지정일 AS start, 해제일 AS end, 경계적용시작일 AS boundaryStart, 경계확인필요 AS uncertain, 고시번호 AS notice, 출처URL AS source FROM 정비구역_판정근거').all().map(row => ({ ...row, geom: undefined, path: svgPath(geometry(row.geom)), start: row.start?.slice(0, 10) ?? null, end: row.end?.slice(0, 10) ?? null, boundaryStart: row.boundaryStart?.slice(0, 10) ?? null }));
const zoneIndex = new Map(legalZones.map((zone, i) => [zone.id, i]));
const casesByCell = new Map(csv(path.join(temporary, 'case-cells.csv')).map(row => [row['격자ID'], +row.grp]));
const cellsByPk = new Map();
const buildingYears = csv(path.join(temporary, 'building-years.csv'));
for (const row of buildingYears) cellsByPk.set(String(row.pk), row['격자ID']);
const fields = ['x', 'y', 'kind', 'built', 'area', 'floors', 'park', 'river', 'road', 'slope', 'units', 'cell', 'group', 'district', 'permit', 'projects'];
const points = metadata.map(row => {
  const pk = String(row.pk), a = attr.get(pk) || {}, l = land.get(pk) || {}, d = access.get(pk) || {};
  const [x, y] = geometry(row.geom).coordinates;
  const year = /(?:19|20)\d{2}/.exec(row.approval || '')?.[0];
  const cell = cellsByPk.get(pk);
  return [x, y, code('kinds', row.kind), number(year), number(a.area), number(a.floors), rounded(d.park, 1), rounded(d.river, 1), code('roads', l.road), code('slopes', l.slope), number(row.units), cellIndex.get(cell) ?? -1, casesByCell.get(cell) ?? -1, code('districts', l.district), number(a.permit), code('projects', l.projects)];
});
const yearFields = ['exposure', 'share', 'events', 'expectedBase', 'expectedAdjusted', 'state', 'zone', 'price', 'subway', 'mix50', 'mix100', 'mix500', 'analysisState', 'category'];
const yearly = new Map();
for (let year = 2015; year <= 2025; year++) yearly.set(year, points.map(() => [null, null, null, null, null, -1, -1, null, null, null, null, null, -1, -1]));
const legalRows = db.prepare('SELECT 건물PK AS pk, 연도 AS year, 연말_정비상태 AS state, 구역ID AS zone FROM 정비구역_이전_연도별').all();
for (const row of legalRows) {
  const index = pkIndex.get(String(row.pk));
  if (index === undefined || !yearly.has(row.year)) continue;
  const item = yearly.get(row.year)[index]; item[5] = code('states', row.state); item[6] = zoneIndex.get(row.zone) ?? -1;
}
for (const row of buildingYears) {
  const index = pkIndex.get(String(row.pk));
  if (index === undefined) continue;
  const item = yearly.get(+row['연도'])[index];
  item[0] = rounded(row.wf, 6); item[1] = rounded(row.wo, 6); item[2] = +row.eventCount;
  item[3] = rounded(row.expectedBase, 7); item[4] = rounded(row.expectedAdjusted, 7);
  item[12] = code('analysisStates', row['법정상태']); item[13] = code('categories', row['정비범주']);
  points[index][10] = +row.units;
}
for (const [pk, row] of land) {
  const index = pkIndex.get(pk); if (index === undefined) continue;
  for (let year = 2015; year <= 2025; year++) yearly.get(year)[index][7] = row['p' + year] > 0 ? rounded(row['p' + year] / 10000, 2) : null;
}
for (const row of csv(path.join(research, '분석_접근성_공시지가/대상건물_연도별_지하철보행거리.csv'))) {
  const index = pkIndex.get(row['표제부PK']); const list = yearly.get(+row['연도']);
  if (index !== undefined && list) list[index][8] = rounded(row['지하철보행거리_m'], 1);
}
for (const row of csv(path.join(research, '분석_근린환경_용도혼합/대상건물_연도별_용도혼합도.csv'))) {
  const index = pkIndex.get(row['표제부PK']); const list = yearly.get(+row['연도']); const radius = +row['반경'];
  const column = { 50: 9, 100: 10, 500: 11 }[radius];
  if (index !== undefined && list && column !== undefined) list[index][column] = rounded(row['용도혼합도']);
}
const openDates = new Map();
for (const row of csv(path.join(research, '접근성_OSM/지하철_역_개통일.csv'))) {
  const date = /\d{4}-\d{2}-\d{2}/.exec(row['개통일'])?.[0] || '1900-01-01';
  if (!openDates.has(row['역']) || date < openDates.get(row['역'])) openDates.set(row['역'], date);
}
map.stations = map.stations.map(station => ({ ...station, opened: openDates.get(station.name) || '1900-01-01' }));
map.legalZones = legalZones;
const caseDescriptions = {
  132: ['대학동 고시촌', '여러 건물에서 반복된 이전', '2015~2025 중 9개 연도에 나타난 묶음입니다. 단독·다가구가 많고 여러 건물에 이전이 분산됩니다. 학생·임대주택 투자 수요라는 설명은 시기와 재고 특성에 근거한 가설입니다.'],
  193: ['봉천동 100 일대', '준공 후 5년 안의 재이전', '준공 후 5년 안 이전 비중 18%로 비교 평균 약 7%보다 높았습니다. 신축 직후 2년은 제외한 결과로, 2~5년차 건물의 재이전 가능성을 살펴볼 수 있습니다.'],
  102: ['봉천동 649 일대', '중간 연식 주택의 구성', '준공 6~15년 건물의 이전이 상대적으로 많았습니다. 표본과 신호가 약해 특정 원인보다 건축연령 구성을 먼저 확인해야 합니다.'],
  35: ['신림중앙·종합시장 인접지', '경계 밖으로 이어진 정비 기대 가능성', '정비사업 옆에 있는 묶음입니다. 법정구역 밖의 이전에 인접 사업의 기대가 반영됐을 가능성은 있으나 기사나 현장으로 확인한 인과 설명은 아닙니다.'],
  0: ['추가 묶음', '여러 해의 패턴을 함께 확인', '단년도 집중보다 반복 여부와 관측량을 확인해야 합니다.']
};
const caseRows = csv(path.join(research, '분석_이전_핫스팟/건물비율/정비구역밖_핫스팟_묶음.csv'));
const cases = [];
for (const row of caseRows) {
  const group = +row['묶음'];
  if (!Number.isInteger(group) || !row['대표주소']) continue;
  const observedYears = row['연도'].split(',').map(value => 2000 + +value);
  if (observedYears.length < 3) continue;
  let description = caseDescriptions[group];
  if (row['대표주소'].includes('신림동 10 ')) description = ['신림동 10 일대', '2000년대 단독주택과 용도변경', '2000년대 준공 단독주택 이전과 용도변경 7.5%가 특징입니다. 입지·유형 필터로 재고를 확인하되 현재 자료에 남은 주택의 결과임을 함께 봐야 합니다.'];
  if (row['대표주소'].includes('봉천동 1572 ')) description = ['봉천동 1572 일대', '이전 이후의 신축 허가', '이전 뒤 3년 안 신축 허가 비중이 약 19%로 비교 평균 0.4%보다 높았습니다. 허가는 실제 준공과 다르며 작은 표본인지도 확인해야 합니다.'];
  if (!description) continue;
  const selected = points.filter(p => p[12] === group);
  if (!selected.length) continue;
  cases.push({ id: 'outside-' + group, group, title: description[0], headline: description[1], text: description[2], years: observedYears, ratio: number(row['실제/기대']), evidence: `기존 묶음 ${row['칸연']}칸-연 · 실제/기대 ${row['실제/기대']} · 구역 밖 건물 구성`, center: [selected.reduce((sum, p) => sum + p[0], 0) / selected.length, selected.reduce((sum, p) => sum + p[1], 0) / selected.length], figure: '21', confidence: '데이터 패턴에 근거한 추정 · 기사·현장 미확인' });
}
for (const [name, title, text, caseYears, figure] of [
  ['신림1', '범주 평균에 남는 사업 속도 차이', '2017~2023년 반복된 정비구역 안 묶음입니다. 구역 전체의 실제/기대는 연도에 따라 약 0.94~1.32배였습니다. 일부 격자의 군집과 구역 전체 평균을 구분하며 같은 범주 내 사업 속도 차이, 기준 미만의 소규모 신탁등기 잔존 가능성을 함께 봐야 합니다.', [2017,2018,2019,2020,2021,2022,2023], '09'],
  ['신림7', '후보지 선정 전후의 매수 패턴', '조정 후 핫스팟은 2020·2021년에 남았습니다. 2021년 12월 후보지 선정, 2024년 9월 법정 지정은 서로 다른 사건입니다. 연도별 정비상태를 바꿔 시점 차이를 확인하세요.', [2020,2021], '06'],
  ['봉천14', '사업 진행과 시장 시기의 결합', '2020·2022·2025년 구역 안 일부가 조정 후 핫스팟으로 남았습니다. 2022년 구역 전체 실제/기대는 0.55여서 일부 지역의 군집과 구역 전체 평균은 다를 수 있습니다. 사업시행인가·분양신청의 정확한 일자는 추가 확인이 필요합니다.', [2020,2022,2025], '09'],
  ['봉천4-1-3', '구역별 진행 단계의 차이', '2020·2025년 조정 후 핫스팟이 남았습니다. 구역 전체 실제/기대 약 1.4·1.9배로, 시장 변동과 사업 진전이 함께 작용했을 가능성을 검토합니다. 인가 일자 대조 전의 가설입니다.', [2020,2025], '09']
]) {
  const zone = legalZones.find(z => z.name.replaceAll('구역','').startsWith(name));
  if (!zone) continue;
  const indices = points.map((p,i)=>i).filter(i=>yearly.get(caseYears[0])[i][6]===zoneIndex.get(zone.id));
  if (!indices.length) continue;
  cases.push({ id: 'zone-' + zone.id, zone: zoneIndex.get(zone.id), title: name, headline: title, text, years: caseYears, evidence: '기존 정비구역 안 핫스팟 분석 · 구역 전체 실제/기대와 국지 군집 구분', center: [indices.reduce((s,i)=>s+points[i][0],0)/indices.length, indices.reduce((s,i)=>s+points[i][1],0)/indices.length], figure, confidence: '시기·데이터 패턴 해석 · 일부 사업 일자 미확인' });
}
const nak = map.stations.find(station => station.name === '낙성대');
if (nak) {
  const analysis = JSON.parse(readFileSync(path.join(dir, 'analysis.json'), 'utf8'));
  const nearby = new Set(map.cells.map((cell,index)=>({cell,index})).filter(({cell})=>Math.hypot(cell.x+5-nak.x,cell.y+5-nak.y)<=100).map(item=>item.index));
  const caseYears = [...new Set(analysis.records.filter(row=>nearby.has(row[0])&&row[9]>=1.96).map(row=>row[1]))].sort();
  cases.push({id:'nak-whole',title:'낙성대 · 통째 이전',headline:'호 단위 집계가 만드는 집중',text:'핫스팟 블록 이전 309건 중 76건(25%)은 소형 다세대 8동의 전 호가 같은 날 이전된 9차례 기록이었습니다. 건물 비율로 바꾸면 대부분의 집중이 사라집니다. 지도 원은 역 1km 참고 범위이며 해당 8동의 정확한 위치를 특정한 표시가 아닙니다.',years:caseYears,evidence:'기존 낙성대 해석: 8동·9차례·76/309건. 주택 구성과 집계 단위의 영향을 비교.',center:[nak.x,nak.y],radius:100,figure:'17',confidence:'전 호 동시 이전이라는 기록 패턴 확인 · 소유자의 의도는 미확인'});
}
const officialCases = {
  'zone-A011': [{title:'서울시 신림7 아카이브 · 후보지 2021.12.28 / 지정 2024.09.26',url:'https://news.seoul.go.kr/citybuild/archives/531133'}],
  'zone-A050': [{title:'서울주거포털 · 신림1 신통기획 심의 통과, 2022.07.08',url:'https://housing.seoul.go.kr/site/main/board/news/9919'}]
};
for (const item of cases) if (officialCases[item.id]) {
  item.sources = officialCases[item.id];
  item.confidence = '기획·지정 사건은 공식 자료 확인 · 이전 군집의 원인 설명은 가설';
}
const write = (name, value) => writeFileSync(path.join(dir, name), JSON.stringify(value));
write('map.json', map);
write('points.json', { fields, yearFields, dictionaries, points, years: [...yearly.keys()], cases, asOf: '2026-12-11', pointUnit: '건물 1동. 다세대는 전유호 합산. 공개용 순번만 사용.' });
mkdirSync(path.join(dir, 'years'), { recursive: true });
for (const [year, rows] of yearly) write('years/' + year + '.json', rows);
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
manifest.publicData = '건물 대표점과 연도별 건물 집계, 입지 변수. 소유자 성명·주민번호·소유자 주소와 대장 PK·PNU는 제외. 점 순번은 이 서비스에서만 사용.';
manifest.pointFields = fields; manifest.pointYearFields = yearFields;
manifest.hotspotInterpretation = '핫스팟 화면은 실제 100m 격자의 기존 Gi* 결과를 표시한다. 입지·유형·정비 범위는 선택 주택이 있는 격자를 강조하며 원본 Gi*·Moran’s I·반복 연수를 재계산하지 않는다.';
manifest.filterTiming = '공시지가는 QGIS 선택연도 값(만원/㎡), 지하철·혼합도는 기존 연도별 산출표, 공원·하천 거리는 현재 보행망, 건축연령은 선택연도 말 기준.';
manifest.renewalScope={default:'all',defaultBasis:'related',unit:'개별 건물',definitions:renewalBasis,unknown:'전체에는 포함하고 안·밖에서는 제외',reference:'동일 유형·입지 필터의 밖·안을 같은 축으로 비교. 지도 강조 범위와 별도로 두 집단 유지.',evidence:'기존 전체표본 회귀와 현재 범위 기술통계를 구분'};
manifest.displayUnits={ownership:'한 점=건물 한 동. 같은 필지의 건물도 개별 값이며 다세대 호별 기록은 해당 건물 안에서 합산.',hotspot:'100m 격자는 원본 Gi*·반복 핫스팟에만 사용',indicator:'입지·정비 비교·상세 조회는 집 단위. 혼합도 50/100/500m는 각 집의 주변 반경.'};
write('manifest.json', manifest);
const heroTotals = points.map(() => [0,0]);
for (const rows of yearly.values()) for (let i=0;i<rows.length;i++) if(rows[i][0]>0) {heroTotals[i][0]+=rows[i][0];heroTotals[i][1]+=rows[i][1];}
const heroPoints = points.map((p,i)=>{const [f,o]=heroTotals[i];const r=f?100*o/f:0;const color=!f||!o?'#d7d0c5':r<3?'#efbb99':r<6?'#e58343':'#ae3d0c';return `<circle cx="${p[0]}" cy="${p[1]}" r="1.4" fill="${color}"/>`;}).join('');
writeFileSync(path.join(root,'public/assets/hero-map.svg'),`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 750"><title>관악구 건물 대표점과 2015~2025년 이전 비율</title><path d="${map.boundary}" fill="#faf9f6" stroke="#777065" stroke-width="1"/><path d="${map.roads}" fill="none" stroke="#e3ddd2" stroke-width="1.2"/>${heroPoints}</svg>`);
db.close();
console.log(JSON.stringify({ points: points.length, years: yearly.size, legalZones: legalZones.length, cases: cases.length, analysisBuildingYears: buildingYears.length }));
await import('./prepare-basemap.mjs');
