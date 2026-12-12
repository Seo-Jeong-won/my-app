import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const research = path.resolve(process.argv[2] || path.join(root, '../../../스마트도시'));
const publicDir = path.join(root, 'public');
const dataDir = path.join(publicDir, 'data');
const figureDir = path.join(publicDir, 'assets/figures');
mkdirSync(dataDir, { recursive: true });
mkdirSync(figureDir, { recursive: true });

function csv(file) {
  const source = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"') {
      if (quoted && source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === ',' || char === '\n')) {
      row.push(cell.replace(/\r$/, '')); cell = '';
      if (char === '\n') { if (row.some(Boolean)) rows.push(row); row = []; }
    } else cell += char;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const header = rows.shift();
  return rows.map(values => Object.fromEntries(header.map((key, i) => [key, values[i] ?? ''])));
}
const aggregationDir = path.join(research, '분석_이전_핫스팟/건물비율');
const input = path.join(aggregationDir, '격자_연도별_GiStar_건물비율.csv');
const rows = csv(input);
const ids = [...new Set(rows.map(row => row['격자ID']))].sort();
const idIndex = new Map(ids.map((id, index) => [id, index]));
const fields = ['cell', 'year', 'houseYears', 'transferredHouseYears', 'buildingYears', 'buildingShare', 'expectedBase', 'expectedAdjusted', 'zBase', 'zAdjusted', 'relatedShare'];
const records = rows.map(row => [
  idIndex.get(row['격자ID']), +row['연도'], +row['관측집연'], +row['이전집'],
  +row['관측건물연'], +row['이전건물몫'], +row['WE_원래'], +row['WE_둘다'],
  +row['z_원래'], +row['z_둘다'], +row['정비관련비율']
]);

const db = new DatabaseSync(path.join(research, 'QGIS/관악구_지도.gpkg'), { readOnly: true });
const origin = [946500, 1944450];
const scale = 0.1;
const point = p => [Math.round((p[0] - origin[0]) * scale * 100) / 100, Math.round((origin[1] - p[1]) * scale * 100) / 100];

// GeoPackage header followed by standard WKB. Only geometry and public context columns are read.
function geometry(blob) {
  const buffer = Buffer.from(blob);
  const envelope = (buffer[3] >> 1) & 7;
  let offset = 8 + [0, 32, 48, 48, 64][envelope];
  function readGeometry() {
    const little = buffer.readUInt8(offset++) === 1;
    const uint = () => { const value = little ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset); offset += 4; return value; };
    const double = () => { const value = little ? buffer.readDoubleLE(offset) : buffer.readDoubleBE(offset); offset += 8; return value; };
    const rawType = uint();
    const type = (rawType & 0xffff) % 1000;
    const dimensions = 2 + Number((rawType & 0x80000000) !== 0 || (rawType & 0xffff) >= 1000 && (rawType & 0xffff) < 2000 || (rawType & 0xffff) >= 3000) + Number((rawType & 0x40000000) !== 0 || (rawType & 0xffff) >= 2000);
    function coordinate() {
      const value = [double(), double()];
      for (let d = 2; d < dimensions; d++) double();
      return point(value);
    }
    if (type === 1) return { type: 'point', coordinates: coordinate() };
    if (type === 2) return { type: 'line', coordinates: Array.from({ length: uint() }, coordinate) };
    if (type === 3) return { type: 'polygon', coordinates: Array.from({ length: uint() }, () => Array.from({ length: uint() }, coordinate)) };
    if ([4, 5, 6, 7].includes(type)) return { type: 'multi', coordinates: Array.from({ length: uint() }, readGeometry) };
    throw new Error('Unsupported public geometry type: ' + type);
  }
  return readGeometry();
}
function linePath(points, close = false) {
  return points.map((p, index) => (index ? 'L' : 'M') + p.join(',')).join('') + (close ? 'Z' : '');
}
function svgPath(g) {
  if (g.type === 'line') return linePath(g.coordinates);
  if (g.type === 'polygon') return g.coordinates.map(p => linePath(p, true)).join('');
  if (g.type === 'multi') return g.coordinates.map(svgPath).join('');
  return '';
}
const boundary = db.prepare('SELECT geom FROM "관악구_경계"').all().map(row => svgPath(geometry(row.geom))).join('');
const zones = db.prepare('SELECT geom, "구역명" AS name, "사업유형" AS type FROM "정비사업_현재"').all().map(row => ({ name: row.name.trim(), type: row.type.trim(), path: svgPath(geometry(row.geom)) }));
const allStations = db.prepare('SELECT geom, "역" AS name FROM "지하철_역"').all();
const stationNames = new Set();
const stations = [];
for (const row of allStations) {
  const [x, y] = geometry(row.geom).coordinates;
  if (!stationNames.has(row.name) && x >= 0 && x <= 880 && y >= 0 && y <= 750) {
    stations.push({ name: row.name, x, y }); stationNames.add(row.name);
  }
}
const roads = db.prepare('SELECT geom FROM "도로_중심선" WHERE "ROAD_RANK" IN (\'101\',\'102\',\'103\',\'104\')').all().map(row => svgPath(geometry(row.geom))).join('');
db.close();
const cells = ids.map(id => {
  const [x, y] = id.split('_').map(Number);
  const position = point([x, y + 100]);
  return { id, x: position[0], y: position[1] };
});
const summaryFile = path.join(aggregationDir, '판별_핫스팟_요약_건물비율.csv');
const summaries = csv(summaryFile).filter(row => ['원래', '둘다'].includes(row['판'])).map(row => ({ year: +row['연도'], adjusted: row['판'] === '둘다', cells: +row['분석격자'], hotspots: +row['핫스팟95'], moran: +row.MoranI }));
const dmOut = path.join(research, '분석_작업파일/dm_out');
const zoneTrends = csv(path.join(dmOut, 'sum_zone.csv')).map(row => ({ name: row['구역명'], values: Array.from({ length: 11 }, (_, i) => +row[2015 + i]) }));
const figureTitles = {
  '00': ['주요 결과 한눈에', 'overview'], '01': ['주택 유형별 이전 빈도', 'housing'],
  '02': ['건축·입지 변수와 이전 빈도', 'housing'], '03': ['노후 다세대와 지하철 거리', 'housing'],
  '04': ['다세대 공시지가별 이전 빈도', 'housing'], '05': ['정비구역 상태와 다세대 이전', 'renewal'],
  '06': ['신림7 지정 고시와 이전', 'renewal'], '07': ['집계 방식·정비 효과와 핫스팟', 'hotspot'],
  '08': ['조정 전후 반복 핫스팟 지도', 'hotspot'], '08b': ['조정 후 연도별 핫스팟 지도', 'hotspot'],
  '09': ['정비 상태별 연도 추이', 'renewal'], '10': ['신림5·신림10 후보지 선정 전후', 'renewal'],
  '11': ['낙성대의 건물 통째 이전', 'hotspot'], '12': ['이전 뒤 용도변경', 'change'],
  '13': ['이전 뒤 신축 인허가', 'change'], '14': ['공시지가와 정비구역의 관계', 'housing'],
  '15': ['이전 비율과 정비구역 지도', 'hotspot'], '16': ['신림5·신림10 선정 전후 지도', 'renewal'],
  '17': ['낙성대 핫스팟과 통째 이전 지도', 'hotspot'], '18': ['이전 뒤 용도변경 지도', 'change'],
  '19': ['공시지가와 정비구역 지도', 'housing'], '20': ['노후 다세대와 역 거리 지도', 'housing'],
  '21': ['정비구역 밖 핫스팟 지도', 'hotspot']
};
const figures = [];
for (const filename of readdirSync(path.join(research, '주요결과_PNG')).filter(name => name.endsWith('.png')).sort()) {
  const id = filename.split('_')[0];
  const [title, category] = figureTitles[id];
  copyFileSync(path.join(research, '주요결과_PNG', filename), path.join(figureDir, id + '.png'));
  figures.push({ id, title, category, src: 'assets/figures/' + id + '.png', basis: /^(0[1-6]|20)$/.test(id) ? '팀 분석 · 횟수·호 단위 집계' : '건물 비율 분석 · 신탁 일괄등기 제외' });
}
function write(name, value) { writeFileSync(path.join(dataDir, name), JSON.stringify(value)); }
write('analysis.json', { schemaVersion: 1, asOf: '2026-12-11', fields, records, summaries, zoneTrends });
write('map.json', { crs: 'EPSG:5179', viewBox: [0, 0, 880, 750], origin, scale, cellSize: 10, boundary, zones, stations, roads, cells });
write('figures.json', figures);
const manifest = {
  observation: ['2015-01-01', '2025-12-31'], asOf: '2026-12-11',
  inputFiles: [input, summaryFile].map(file => ({ name: path.basename(file), sha256: createHash('sha256').update(readFileSync(file)).digest('hex') })),
  publicData: '100m 격자 집계와 공개 공간 경계만 포함. 주택·소유자 원자료 없음.',
  fields, units: { buildingYears: '가중 관측 건물-연', buildingShare: '해당 연도에 1회 이상 이전된 주택의 가중 합', expectedBase: '연도 평균으로 계산한 기대 건물 몫', expectedAdjusted: '연도×유형×법정상태×정비범주로 계산한 기대 건물 몫' },
  sources: ['건축물대장 소유자 변동 이력(사용자 제공, Auri 코드표)', '건축HUB 2026년 10월 대장', 'V-world 토지특성정보', '서울 열린데이터광장 서울플랜+ 2026년 9월 경계', '서울시 정비사업 고시 및 토지이음 수동 확인', 'OpenStreetMap 역·도로 및 국토교통부 도로 중심선'],
  licenses: '서울플랜+ 경계는 자료목록상 공공누리 제4유형. OSM © OpenStreetMap contributors (ODbL). 정비 경계는 현재 경계이며 법적 효력이 없음.'
};
write('manifest.json', manifest);
const totals = new Map();
for (const record of records) {
  const value = totals.get(record[0]) || [0, 0]; value[0] += record[5]; value[1] += record[4]; totals.set(record[0], value);
}
const colors = ['#f9d9c4', '#ef9d68', '#df6525', '#953509'];
const grid = cells.map((cell, i) => {
  const [share, years] = totals.get(i); const rate = 100 * share / years;
  return `<rect x="${cell.x}" y="${cell.y}" width="10" height="10" fill="${colors[rate < 3 ? 0 : rate < 5 ? 1 : rate < 7 ? 2 : 3]}" stroke="#fff" stroke-width=".5"/>`;
}).join('');
writeFileSync(path.join(publicDir, 'assets/hero-map.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 750"><title>관악구 100m 격자의 2015–2025년 이전 비율</title><defs><clipPath id="gu"><path d="${boundary}"/></clipPath></defs><path d="${boundary}" fill="#faf9f6"/><g clip-path="url(#gu)"><path d="${roads}" fill="none" stroke="#e4e2dd" stroke-width="2"/>${grid}</g><path d="${boundary}" fill="none" stroke="#252525" stroke-width="1.3"/>${zones.filter(z => ['재개발(주택정비형)', '재정비촉진구역', '신속통합기획', '모아타운'].includes(z.type)).map(z => `<path d="${z.path}" fill="none" stroke="#252525" stroke-width="1"/>`).join('')}</svg>`);
console.log(JSON.stringify({ records: records.length, cells: cells.length, figures: figures.length, stations: stations.length, zones: zones.length }));
export { csv, geometry, svgPath, point, research, root };
