import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathRings,containsPoint,interiorPoint,parcelPath,shapesOverlap,shapeContained} from '../public/parcel-geometry.js';
import {parcelRenewal,facilitySummary} from '../public/parcel-info.js';
const read=name=>JSON.parse(readFileSync(new URL('../public/data/'+name+'.json',import.meta.url),'utf8'));
const areas=read('service-areas'),near=read('service-neighborhoods'),context=read('service-facilities'),points=read('points'),y=read('years/2025'),parcels=read('parcels'),base=read('basemap'),manifest=read('manifest');
assert.equal(areas.dongs.length,21);assert.equal(new Set(areas.dongs.map(d=>d.name)).size,21);
assert.equal(areas.parcelDongs.length,45064);assert.equal(areas.buildingDongs.length,20481);
assert.equal(areas.dongs.reduce((n,d)=>n+d.parcels,0)+areas.unassignedParcels,parcels.records.length);
assert(areas.parcelDongs.every(i=>Number.isInteger(i)&&i>=-1&&i<21));
for(const d of areas.dongs)assert(containsPoint(pathRings(d.path),...d.label));
assert.equal(near.records.length,points.points.length);assert.deepEqual(near.radii,[50,500]);assert.equal(near.referenceDate,'2024-12-31');
let empty50=0;
for(let i=0;i<near.records.length;i++){
  const [a,b]=near.records[i];assert.equal(a.length,7);assert.equal(b.length,7);assert(b[0]>=a[0]);
  assert.equal(a[6],y[i][9]);assert.equal(b[6],y[i][11]);
  for(const r of [a,b]){
    if(r[1]>0)assert(Math.abs(r.slice(2,6).reduce((n,v)=>n+v,0)-1)<.00021);
    else assert.equal(r[6],null);
  }
  if(a[6]===null)empty50++;
}
assert.equal(context.facilities.length,15798);assert.equal(context.parks.length,75);
for(const f of context.facilities){assert.equal(f.length,3);assert(f.every(Number.isFinite));assert(Number.isInteger(f[2])&&f[2]>=0&&f[2]<context.uses.length);}
assert.equal(manifest.parcelService.probability2026,'forecast-2026.json');
const forecast=read('forecast-2026');
assert.equal(forecast.through,2025);
assert.equal(forecast.probabilities.length,parcels.records.length);
const gridTotals=read('map').cells.map(()=>({parcels:0,expected:0}));
let unmapped=0;
parcels.records.forEach((parcel,index)=>{
  const prob=forecast.probabilities[index];
  if(!parcel[7].some(i=>y[i][0]>0))return assert.equal(prob,null);
  assert(Number.isFinite(prob)&&prob>=0&&prob<=1);
  const cell=parcel[7].map(i=>points.points[i][11]).find(i=>i>=0);
  if(cell===undefined){unmapped++;return;}
  gridTotals[cell].parcels++;gridTotals[cell].expected+=prob;
});
assert.equal(forecast.unmapped,unmapped);
assert.equal(forecast.cells.length,gridTotals.length);
gridTotals.forEach(({parcels,expected},i)=>{
  if(!parcels)return assert.equal(forecast.cells[i],null);
  assert.equal(forecast.cells[i].parcels,parcels);
  assert(Math.abs(forecast.cells[i].expected-expected)<0.00006+parcels*0.0000005);
});
const ranked=forecast.cells.filter(Boolean).sort((a,b)=>b.expected-a.expected);
ranked.forEach((c,i)=>assert.equal(c.hotspot,i<Math.ceil(ranked.length/10)));
assert.deepEqual(forecast.validation.map(v=>v.year),Array.from({length:9},(_,i)=>2017+i));
const newlyDesignated=new Set(forecast.affectedParcels);
assert(newlyDesignated.size>0);
const scenarioTotals=new Float64Array(gridTotals.length);
forecast.probabilities.forEach((base,i)=>{
  const p=forecast.scenarioProbabilities[i];
  if(!newlyDesignated.has(i))assert.equal(p,base);
  if(base===null)return;
  assert(Number.isFinite(p)&&p>=0&&p<=1);
  const cell=parcels.records[i][7].map(b=>points.points[b][11]).find(c=>c>=0);
  if(cell!==undefined)scenarioTotals[cell]+=p;
});
forecast.scenarioCells.forEach((c,i)=>{
  if(c)assert(Math.abs(c.expected-scenarioTotals[i])<0.00006+c.parcels*0.0000005);
});
for(const v of forecast.validation){
  for(const m of [v.prior,v.scenario]){
    assert.equal(m.precision,m.hits/m.selected);assert.equal(m.recall,m.hits/m.actual);
    assert(m.gridHits>=0&&m.gridHits<=m.gridSelected);
  }
  if(!v.affected)assert.deepEqual(v.scenario,v.prior);
}
const square=pathRings('M0,0L10,0L10,10L0,10L0,0Z'),inside=pathRings('M1,1L2,1L2,2L1,2L1,1Z');
const crossing=pathRings('M5,-1L6,-1L6,11L5,11L5,-1Z');
assert(shapesOverlap(square,crossing));assert(!shapeContained(crossing,square));assert(shapeContained(square,square));
const holed=pathRings('M0,0L10,0L10,10L0,10L0,0ZM4,4L6,4L6,6L4,6L4,4Z');
assert(!shapeContained(square,holed));assert(shapeContained(inside,holed));
const zone={name:'검증구역',start:'2020-01-01',end:null,rings:square};
assert.equal(parcelRenewal(inside,[zone]).state,'구역 안');assert.equal(parcelRenewal(crossing,[zone]).state,'일부 겹침');
assert.equal(parcelRenewal(inside,[{...zone,end:'2024-01-01'}]).state,'구역 밖');
assert.equal(parcelRenewal(inside,[{...zone,boundaryStart:'2026-01-01'}]).state,'경계 확인 필요');
const sample=facilitySummary({uses:['교육','상업'],facilities:[[0,0,0],[5,0,1],[50,0,1],[50.01,0,1]]},[0,0]);
assert.deepEqual(sample.counts.find(c=>c.name==='상업').values,[1,2]);
const multi=parcels.records.findIndex(r=>r[7].includes(12806));assert(multi>=0);assert.deepEqual(parcels.records[multi][7],[12806,12807,12808]);
assert.notEqual(near.records[12806][0][6],near.records[12808][0][6]);
const rings=pathRings(parcelPath(parcels.records[multi],base)),center=interiorPoint(rings);assert(containsPoint(rings,...center));
const info=facilitySummary(context,points.points[12806].slice(0,2));assert(info.counts.every(c=>c.values[1]>=c.values[0]));
console.log('PASS: 21 administrative dongs / 45,064 parcels / 20,481 paired neighborhood records match 2025 source / parcel forecasts and grid totals / partial & released zone classification / coincident parcel buildings stay distinct / 50–500m nested facility counts');
console.log(JSON.stringify({unassignedParcels:areas.unassignedParcels,missingMix50:empty50,fixture:{parcel:multi,dong:areas.parcelDongs[multi],center,members:parcels.records[multi][7]}}));
