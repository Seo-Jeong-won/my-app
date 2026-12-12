import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {floorFacilitySummary} from '../public/parcel-info.js';
const read=name=>JSON.parse(readFileSync(new URL('../public/data/'+name+'.json',import.meta.url),'utf8'));
const floor=read('service-floor-uses'),points=read('points'),manifest=read('manifest');
assert.deepEqual(floor.fields,['x','y','uses','location','targetBuilding']);
assert.equal(floor.records.length,27976);assert.equal(floor.uses.length,257);assert.equal(floor.stats.sourceBuildings,floor.records.length+floor.stats.unmatched);
assert.equal(new Set(floor.uses.map(r=>r.name)).size,floor.uses.length);
for(const name of ['소매점','휴게음식점','일반음식점','의원','학원'])assert(floor.uses.some(u=>u.name===name));
let exact=0,totalArea=0;
for(const r of floor.records){
 assert.equal(r.length,5);assert(r.slice(0,2).every(Number.isFinite));assert(r[3]>=0&&r[3]<floor.locationMethods.length);
 assert.equal(new Set(r[2].map(u=>u[0])).size,r[2].length);
 for(const [i,a]of r[2]){assert(Number.isInteger(i)&&floor.uses[i]);assert(Number.isFinite(a)&&a>0);totalArea+=a;}
 if(r[4]>=0){assert.equal(r[3],0);assert.deepEqual(r.slice(0,2),points.points[r[4]].slice(0,2));exact++;}
}
assert.equal(exact,4942);assert.equal(exact,floor.stats.housingBuildingsWithFacilities);
assert(Math.abs(totalArea-floor.stats.sourceFloorArea)<10);assert.equal(floor.stats.methodCounts.reduce((a,b)=>a+b,0),floor.records.length);
const fixture={uses:[{name:'소매점'},{name:'학원'}],records:[[0,0,[[0,20],[1,10]],0,1],[5,0,[[0,30]],1,-1],[50,0,[[1,40]],1,-1],[50.01,0,[[0,50]],4,-1]]};
const summary=floorFacilitySummary(fixture,[0,0]);
assert.equal(summary.around.length,3);assert.deepEqual(summary.counts.find(v=>v.name==='소매점').values,[2,2]);
assert.deepEqual(summary.counts.find(v=>v.name==='학원').values,[1,2]);assert.deepEqual(summary.counts.find(v=>v.name==='학원').areas,[10,50]);
assert.equal(manifest.parcelService.floorFacilities.buildings,floor.records.length);
const actual=floorFacilitySummary(floor,points.points[12806].slice(0,2));
assert(actual.counts.some(c=>c.name==='소매점'&&c.values[0]>0));assert(actual.counts.some(c=>c.name==='일반음식점'&&c.values[1]>0));
console.log('PASS: 27,976 buildings / 257 detailed floor uses / 4,942 housing buildings with nonresidential floors / exact target locations / unique building-use counts / 50m & 500m boundary and area totals');
console.log(JSON.stringify({exampleParcel:84,counts:actual.counts.filter(c=>['소매점','휴게음식점','일반음식점','의원','학원'].includes(c.name)).map(c=>({name:c.name,index:c.index,counts:c.values})),around:actual.around.length}));
