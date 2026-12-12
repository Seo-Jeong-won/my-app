import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathRings,parcelPath,shapeBounds} from '../public/parcel-geometry.js';
import {renewalStatus,renewalReferenceLayers} from '../public/renewal-reference.js';
import {parcelRenewal} from '../public/parcel-info.js';
const read=name=>JSON.parse(readFileSync(new URL('../public/data/'+name+'.json',import.meta.url),'utf8'));
const data=read('service-renewal'),map=read('map'),parcels=read('parcels'),base=read('basemap'),areas=read('service-areas'),years=read('years/2025');
assert.equal(data.legal.length,20);assert.equal(data.projects.length,93);assert.equal(data.canceled.length,2);
assert.equal(data.projects.filter(z=>z.type==='모아타운').length,6);
assert.equal(data.projects.filter(z=>/가로주택|소규모|자율주택/.test(z.type)).length,39);
assert.deepEqual(data.projects.map(z=>z.name+'|'+z.type).sort(),map.zones.map(z=>z.name+'|'+z.type).sort());
assert.deepEqual(data.legal,map.legalZones);
assert.equal(renewalReferenceLayers(data,2025).legal.length,14);
assert.equal(renewalReferenceLayers(data,data.referenceDate).legal.length,17);
assert.equal(renewalReferenceLayers(data,data.referenceDate).related.length,98);
assert(data.canceled.every(z=>!data.legal.some(l=>l.name===z.name)));
const legal=data.legal.map(z=>({...z,rings:pathRings(z.path)})),fixtures=[];
for(const name of ['신림5','신림6구역','신림8']){
 const index=legal.findIndex(z=>z.name===name),zone=legal[index];assert(zone);
 assert.equal(renewalStatus(zone,2025),'before');assert.equal(renewalStatus(zone,data.referenceDate),'current');
 let fixture=null;
 for(let p=0;p<parcels.records.length;p++){
  const record=parcels.records[p];if(!record[7].some(i=>years[i][6]===index)||areas.parcelDongs[p]<0)continue;
  const rings=pathRings(parcelPath(record,base)),before=parcelRenewal(rings,legal,2025),after=parcelRenewal(rings,legal,data.referenceDate);
  if(before.state==='구역 밖'&&after.state==='구역 안'&&after.names.includes(name)){fixture={name,parcel:p,dong:areas.parcelDongs[p],bounds:shapeBounds(rings),before:before.state,after:after.state};break;}
 }
 assert(fixture,'No parcel reproduces '+name+' date change');fixtures.push(fixture);
}
const hotspot=read('analysis');assert.equal(hotspot.records.length,8744);
console.log('PASS: all 93 original project boundaries, 6 Moa and 39 small projects, 20 dated legal zones, 2 separately marked cancellation references; legal 14→17 by date; Shinlim 5/6/8 parcel regressions; historical analysis unchanged');
console.log(JSON.stringify({fixtures}));
