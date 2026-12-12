import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../public/',import.meta.url));
const read=name=>JSON.parse(readFileSync(path.join(root,'data',name),'utf8'));
const base=read('basemap.json'),map=read('map.json'),relations=read('relationships.json');
assert.deepEqual(base.origin,map.origin);assert.equal(base.scale,map.scale);assert.equal(base.crs,map.crs);
assert.equal(base.parcels.count,45064);assert.equal(base.roads.count,6484);
for(const layer of[base.parcels,base.roads]){
  assert.equal(layer.chunks.reduce((sum,chunk)=>sum+chunk.count,0),layer.count);
  for(const chunk of layer.chunks){
    assert.deepEqual(Object.keys(chunk).sort(),['bounds','count','path']);
    assert(chunk.bounds.every(Number.isFinite));assert(chunk.bounds[0]>=0&&chunk.bounds[2]<=880&&chunk.bounds[1]>=0&&chunk.bounds[3]<=750);
    assert(chunk.path.startsWith('M')&&chunk.path.endsWith('Z'));assert(!/NaN|undefined|Infinity/.test(chunk.path));
  }
}
assert.equal(relations.length,8);
const html=readFileSync(path.join(root,'index.html'),'utf8');
for(const item of relations){assert(existsSync(path.join(root,'assets/figures',item.figure+'.png')));assert(html.includes('value="'+item.metric+'"'));assert(item.edges.every((n,i)=>Number.isFinite(n)&&(i===0||n>item.edges[i-1])));assert(item.finding&&item.limit);}
assert.equal(relations.find(r=>r.id==='mix50-multi').radius,50);
assert.equal(relations.find(r=>r.id==='mix500-single').radius,500);
assert.equal(relations.find(r=>r.id==='price-adjusted').adjusted,true);
console.log('PASS: QGIS 45,064 parcels / 6,484 road parcels / geometry-only fields / shared coordinates / 8 evidence-based presets');
