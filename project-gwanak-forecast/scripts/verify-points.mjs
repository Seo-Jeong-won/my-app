import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const dir=fileURLToPath(new URL('../public/data/',import.meta.url));
const read=name=>JSON.parse(readFileSync(path.join(dir,name),'utf8'));
const meta=read('points.json'),map=read('map.json'),grid=read('analysis.json');
assert.equal(meta.points.length,20481);
assert.equal(map.legalZones.length,20);
assert.equal(meta.cases.length,11);
for(const field of [...meta.fields,...meta.yearFields])assert(!/address|owner|pnu|pk|성명|주민|주소/i.test(field),'공개 필드');
const years=new Map();let observedRows=0;
for(let year=2015;year<=2025;year++) {
  const rows=read('years/'+year+'.json');years.set(year,rows);assert.equal(rows.length,meta.points.length);
  const cells=new Map();
  rows.forEach((row,index)=>{
    assert.equal(row.length,meta.yearFields.length);
    assert(row.every(v=>v===null||Number.isFinite(v)));
    if(!(row[0]>0)){assert.equal(row[1],null);return;}
    observedRows++;
    assert(row[1]>=0&&row[1]<=1.000001);assert(row[2]>=0&&Number.isInteger(row[2]));
    assert(row[0]<=1.000001&&row[0]>0);
    assert(row[3]>=0&&row[4]>=0);
    const point=meta.points[index],cell=point[11];
    // 관측 가능한 집도 주변 격자의 관측량이 작으면 Gi* 판정은 없을 수 있다.
    if(cell<0)return;
    assert(point[0]>=map.cells[cell].x-.02&&point[0]<=map.cells[cell].x+10.02);
    assert(point[1]>=map.cells[cell].y-.02&&point[1]<=map.cells[cell].y+10.02);
    if(!cells.has(cell))cells.set(cell,[0,0,0,0]);
    const sum=cells.get(cell);sum[0]+=row[0];sum[1]+=row[1];sum[2]+=row[3];sum[3]+=row[4];
  });
  for(const row of grid.records.filter(row=>row[1]===year)) {
    const sum=cells.get(row[0]);assert(sum);
    for(const [source,column]of[[4,0],[5,1],[6,2],[7,3]])assert(Math.abs(row[source]-sum[column])<.0012,'기존 격자와 건물 집계 일치');
  }
}
assert.equal(observedRows,212961);
assert.equal(map.stations.find(s=>s.name==='신림').opened,'1900-01-01');
assert.equal(map.stations.find(s=>s.name==='서울대벤처타운').opened,'2022-05-28');
const zoneIndex=map.legalZones.findIndex(z=>z.id==='A011');
assert.equal(map.legalZones[zoneIndex].start,'2024-09-26');
const active=meta.dictionaries.states.indexOf('지정 중');
const activeIn=(year)=>years.get(year).filter(row=>row[0]>0&&row[6]===zoneIndex&&row[5]===active).length;
assert.equal(activeIn(2023),0);assert(activeIn(2024)>0);
for(const item of meta.cases)assert(item.center.every(Number.isFinite)&&item.years.length>0);
const rows=years.get(2021);
const rangeCount=rows.filter((r,i)=>r[0]>0&&r[7]!==null&&r[7]>=300&&r[7]<=600&&meta.points[i][3]!==null&&2021-meta.points[i][3]>=30&&r[8]!==null&&r[8]<=800).length;
const html=readFileSync(path.join(dir,'../index.html'),'utf8');
assert(html.indexOf('id="explore"')<html.indexOf('id="home"'));
assert(!html.includes('id="atlas-map"'));
assert(!html.includes('relation-tabs'));
console.log('PASS: 20,481 points / 212,961 observed building-years / 8,744 matching grid-years / historical designation / station dates / 11 qualitative cases / safe fields');
console.log(JSON.stringify({baseline2021:rows.filter(r=>r[0]>0).length,rangePrice300to600Age30Subway800:rangeCount,sillim7Active2023:activeIn(2023),sillim7Active2024:activeIn(2024),sillim7ZoneIndex:zoneIndex,activeStateIndex:active}));
