import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const read = name => JSON.parse(readFileSync(path.join(root, 'data', name), 'utf8'));
const data = read('analysis.json');
const map = read('map.json');
const figures = read('figures.json');
assert.equal(data.records.length, 8744, '공개 집계 행 수');
assert.equal(map.cells.length, 807, '고유 분석 격자');
assert.equal(figures.length, 23, '그림 23장');
assert.equal(new Set(map.cells.map(cell => cell.id)).size, map.cells.length);
const keys = new Set();
for (const row of data.records) {
  const key = row[0] + '_' + row[1];
  assert(!keys.has(key), '격자·연도는 고유해야 함'); keys.add(key);
  assert.equal(row.length, data.fields.length);
  assert(row.every(Number.isFinite));
  assert(map.cells[row[0]]);
  assert(row[2] >= 10 && row[4] >= 5, '관측량 기준');
  assert(row[5] >= 0 && row[6] >= 0 && row[7] >= 0);
  assert(row[10] >= 0 && row[10] <= 1);
}
for (const summary of data.summaries) {
  const records = data.records.filter(row => row[1] === summary.year);
  assert.equal(records.length, summary.cells, `${summary.year} 분석 격자 요약 일치`);
  assert.equal(records.filter(row => row[summary.adjusted ? 9 : 8] >= 1.96).length, summary.hotspots, `${summary.year} 조정 ${summary.adjusted} 핫스팟 수`);
}
for (const [index, expected] of [[8, 40], [9, 1]]) {
  const counts = new Map();
  for (const row of data.records) if (row[index] >= 1.96) counts.set(row[0], (counts.get(row[0]) || 0) + 1);
  assert.equal([...counts.values()].filter(n => n >= 4).length, expected, '4년 이상 반복 40→1');
}
assert.equal(data.summaries.find(s => s.year === 2021 && !s.adjusted).moran, .188);
assert.equal(data.summaries.find(s => s.year === 2021 && s.adjusted).moran, .041);
for (const cell of map.cells) assert(cell.x >= 0 && cell.x < 880 && cell.y >= 0 && cell.y < 750, '지도 범위');
assert(map.boundary.startsWith('M') && !map.boundary.includes('NaN'));
for (const figure of figures) assert(existsSync(path.join(root, figure.src)), '그림 파일 누락');
for (const field of data.fields) assert(!/name|address|owner|pnu|pk|주민|주소|성명/i.test(field), '공개 집계 열');
const html = readFileSync(path.join(root, 'index.html'), 'utf8');
for (const match of html.matchAll(/(?:href|src)="([^"#][^"]*)"/g)) {
  if (/^(https?:|data:)/.test(match[1])) continue;
  assert(existsSync(path.join(root, match[1])), '정적 파일 누락: ' + match[1]);
}
for (const id of ['about', 'why', 'data', 'metrics', 'relations', 'explore']) assert(html.includes('id="' + id + '"'));
console.log('PASS: 8,744 records / 807 cells / 22 annual summaries / 40→1 persistence / 23 figures / public fields / static links');
