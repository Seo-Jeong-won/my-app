import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRenewalScope} from '../public/scope.js';
const read=name=>JSON.parse(readFileSync(new URL('../public/data/'+name,import.meta.url),'utf8'));
const states=['자료상 이력 없음','지정 중','해제 이후','지정 전','과거 경계 미확인'];
const fixture={points:Array.from({length:9},()=>Array(16).fill(-1)),dictionaries:{states,categories:['8 없음','3 신속통합기획 후보지','1 재개발·재건축·촉진구역','7 기타(재생·역세권·청년주택 등)']}};
fixture.points[6][15]=0;
const rows=Array.from({length:9},()=>Array(14).fill(-1));
for(const r of rows){r[5]=0;r[13]=0;}
Object.assign(rows[1],{5:3,6:0,13:1});Object.assign(rows[2],{5:1,6:0,13:2});Object.assign(rows[3],{5:2,6:0,13:2});
Object.assign(rows[4],{5:4,6:0});rows[5][13]=3;Object.assign(rows[7],{5:-1,13:-1});
const future=rows.map(r=>[...r]);future[8][13]=1;
const sample=createRenewalScope(fixture,new Map([[2021,rows],[2024,future]]));
assert.deepEqual([...sample.related],[0,1,1,1,1,1,1,2,1]);
assert.deepEqual(rows.map((_,i)=>sample.classify(i,2021,'active')),[0,0,1,0,2,0,0,2,0]);
const meta=read('points.json'),years=new Map(Array.from({length:11},(_,i)=>[2015+i,read('years/'+(2015+i)+'.json')]));
const scope=createRenewalScope(meta,years),counts={};
for(const basis of ['related','active']){
  counts[basis]=[0,0,0];
  years.get(2021).forEach((r,i)=>{if(r[0]>0)counts[basis][scope.classify(i,2021,basis)]++;});
  assert.equal(counts[basis].reduce((a,b)=>a+b,0),19864);
}
assert.deepEqual(counts.active,[17866,1917,81]);
assert(counts.related[0]<counts.active[0]);
assert.equal(meta.points.filter((_,i)=>scope.classify(i,2015,'related')!==scope.classify(i,2025,'related')).length,0);
const map=read('map.json'),sillim7=map.legalZones.findIndex(z=>z.id==='A011');
const newlyActive=[];
years.get(2024).forEach((r,i)=>{if(r[0]>0&&r[6]===sillim7&&scope.classify(i,2024,'active')===1)newlyActive.push(i);});
assert.equal(newlyActive.length,363);assert(newlyActive.every(i=>scope.classify(i,2023,'active')===0&&scope.classify(i,2023,'related')===1));
const guides=read('indicator-evidence.json');
for(const key of ['price','age','area','subway','park','river','mix','road','slope','kind','state','hotspot','rate','events']){
  const g=guides[key];assert(g.finding&&g.level&&g.read&&g.limit);
  for(const id of g.figures)assert(existsSync(new URL('../public/assets/figures/'+id+'.png',import.meta.url)));
}
for(const key of ['park','river','road','slope'])assert(guides[key].level.includes('미확인'));
console.log('PASS: candidate/released/current/unknown fixtures, fixed related boundaries, year-specific designation, 14 indicator evidence entries, source figures');
console.log(JSON.stringify({counts2021:{outside_inside_unknown:counts},outsideRelated2021:counts.related[0],outsideActive2021:counts.active[0],insideActive2021:counts.active[1],sillim7NewlyActive2024:newlyActive.length}));
