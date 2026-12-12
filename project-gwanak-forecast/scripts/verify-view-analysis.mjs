import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {aggregateRows,buildingFeatures,rateColor,hotspotColor} from '../public/view-analysis.js';
const read=name=>JSON.parse(readFileSync(new URL('../public/data/'+name,import.meta.url),'utf8'));
const sample=[[1,1,2,.2,.25],[.5,0,0,.1,.125],[null,null,null,null,null]];
const a=aggregateRows(sample,[0,1,2]);assert.equal(a.count,2);assert.equal(a.events,2);assert.equal(a.exposure,1.5);assert.equal(a.rate,100/1.5);
const b=aggregateRows(sample,[0,1,2],true);assert(Math.abs(b.rate-100*.625/1.5)<1e-12);
assert.equal(aggregateRows(sample,[2]).rate,null);
assert.equal(rateColor(null),'#e1ddd4');assert.notEqual(rateColor(0),rateColor(100));assert.equal(rateColor(-1,true),'#aaa49a');
assert.equal(hotspotColor(1.9599),'#d9d3c7');assert.equal(hotspotColor(1.96),'#e86721');assert.equal(hotspotColor(2.58),'#8d2c05');assert.equal(hotspotColor(-1.96),'#6f6a62');
const coincident=buildingFeatures([[1,2],[1,2],[3,4]],sample,[0,1,2]);
assert.equal(coincident.length,3);assert.equal(coincident[0].rate,100);assert.equal(coincident[1].rate,0);assert.equal(coincident[2].rate,null);assert.equal(coincident[2].events,null);
assert.deepEqual(coincident.map(p=>p.index),[0,1,2]);
const points=read('points.json'),rows=read('years/2021.json'),map=read('map.json'),grid=read('analysis.json');
const all=rows.flatMap((r,i)=>r[0]>0?[i]:[]),list=buildingFeatures(points.points,rows,all);
assert.equal(list.length,19864);assert.equal(new Set(list.map(p=>p.index)).size,19864);
for(const feature of list){const r=rows[feature.index],p=points.points[feature.index];assert.equal(feature.rate,100*r[1]/r[0]);assert.equal(feature.events,r[2]);assert.equal(feature.x,p[0]);assert.equal(feature.y,p[1]);}
const adjusted=buildingFeatures(points.points,rows,all,true);for(const feature of adjusted){const r=rows[feature.index];assert.equal(feature.rate,100*(r[1]-r[4])/r[0]);}
assert.equal(buildingFeatures(points.points,rows,[]).length,0);
assert.equal(map.cellSize/map.scale,100);
for(const year of points.years){const records=grid.records.filter(r=>r[1]===year),summary=grid.summaries.find(s=>s.year===year&&!s.adjusted);assert.equal(records.length,summary.cells);assert.equal(records.filter(r=>r[8]>=1.96).length,summary.hotspots);}
const repeat=[new Map(),new Map()];for(const r of grid.records)for(let k=0;k<2;k++)if(r[k?9:8]>=1.96)repeat[k].set(r[0],(repeat[k].get(r[0])||0)+1);
assert.deepEqual(repeat.map(m=>[...m.values()].filter(n=>n>=4).length),[40,1]);
console.log('PASS: one point per building, coincident buildings kept separate, missing values, weighted group denominator, 100m geometry only for original Gi*, 40→1 persistence');
console.log(JSON.stringify({buildings2021:list.length,coincidentRates:coincident.map(p=>p.rate),annual2021:grid.summaries.filter(s=>s.year===2021)}));
