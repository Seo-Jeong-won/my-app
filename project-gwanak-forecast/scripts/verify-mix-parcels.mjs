import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>JSON.parse(readFileSync(new URL('../public/data/'+name,import.meta.url),'utf8'));
const base=read('basemap.json'),parcels=read('parcels.json'),points=read('points.json'),evidence=read('mix-evidence.json');
assert.deepEqual(Object.keys(parcels).sort(),['asOf','fields','link','records']);
assert.deepEqual(parcels.fields,['chunk','start','end','minX','minY','maxX','maxY','buildings']);
assert.equal(parcels.records.length,45064);
const pieces=new Map(),linked=new Set();let multiple=0;
for(const f of parcels.records){
  assert.equal(f.length,8);const [chunk,start,end,minX,minY,maxX,maxY,members]=f;
  assert(Number.isInteger(chunk)&&chunk>=0&&chunk<base.parcels.chunks.length);
  const path=base.parcels.chunks[chunk].path;
  assert(Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end<=path.length&&end>start);
  const shape=path.slice(start,end);assert(shape.startsWith('M')&&shape.endsWith('Z'));
  const vertices=[...shape.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
  assert(vertices.length>=4);
  assert.deepEqual([Math.min(...vertices.map(p=>p[0])),Math.min(...vertices.map(p=>p[1])),Math.max(...vertices.map(p=>p[0])),Math.max(...vertices.map(p=>p[1]))],[minX,minY,maxX,maxY]);
  if(!pieces.has(chunk))pieces.set(chunk,[]);pieces.get(chunk).push([start,end]);
  assert(Array.isArray(members));assert.equal(new Set(members).size,members.length);
  for(const index of members){assert(Number.isInteger(index)&&index>=0&&index<points.points.length);linked.add(index);}
  if(members.length>1)multiple++;
}
for(const [chunk,list] of pieces){
  list.sort((a,b)=>a[0]-b[0]);let end=0;
  for(const piece of list){assert.equal(piece[0],end);end=piece[1];}
  assert.equal(end,base.parcels.chunks[chunk].path.length);
}
assert.equal(linked.size,20479);assert.equal(multiple,172);
assert.deepEqual(evidence.types.map(t=>[t.kind,t['50'].direction,t['500'].direction]),[
  ['단독주택','ns','positive'],['다가구주택','negative','positive'],['다세대주택','ns','ns']
]);
assert.equal(evidence.sourceFigure,'02');
const y=read('years/2021.json'),counts=Object.fromEntries(points.dictionaries.kinds.map(kind=>[kind,{observed:0,common:0}]));
for(let i=0;i<y.length;i++){
  const r=y[i],group=counts[points.dictionaries.kinds[points.points[i][2]]];
  if(!(r[0]>0))continue;group.observed++;
  if(r[9]!==null&&r[11]!==null)group.common++;
}
assert.equal(Object.values(counts).reduce((n,c)=>n+c.observed,0),19864);
assert.equal(Object.values(counts).reduce((n,c)=>n+c.common,0),19859);
const exampleId=parcels.records.findIndex(f=>f[7].length>1&&f[7].every(i=>y[i][0]>0&&y[i][9]!==null&&y[i][11]!==null));
const example=parcels.records[exampleId];
console.log('PASS: 45,064 selectable polygons / exact geometry offsets / 20,479 linked buildings / 172 multiple-building parcels / 50m & 500m evidence and common-sample counts');
console.log(JSON.stringify({kinds:points.dictionaries.kinds,counts,example:{parcel:exampleId+1,bounds:example.slice(3,7),members:example[7].map(i=>({building:i+1,point:points.points[i].slice(0,3),mix50:y[i][9],mix500:y[i][11],events:y[i][2]}))}}));
