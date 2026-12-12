// For each building, list the years a dated legal designation began at its point.
import {readFileSync} from 'node:fs';
import {containsPoint,pathRings,shapeBounds} from '../public/parcel-geometry.js';
const read=name=>JSON.parse(readFileSync(new URL('../public/data/'+name+'.json',import.meta.url)));
const points=read('points').points;
const byYear={};
const referenceDate=read('service-renewal').referenceDate;
for(const zone of read('service-renewal').legal){
  if(!zone.start || zone.start>referenceDate || (zone.boundaryStart && zone.boundaryStart>zone.start))continue;
  const year=Number(zone.start.slice(0,4));
  if(year<2016)continue;
  const members=byYear[year]??=new Set();
  for(const i of inside(zone))members.add(i);
}
function inside(zone){
  const rings=pathRings(zone.path), [left,top,right,bottom]=shapeBounds(rings);
  const members=new Set();
  points.forEach(([x,y],i)=>{
    if(x>=left && x<=right && y>=top && y<=bottom && containsPoint(rings,x,y))members.add(i);
  });
  return members;
}
const reference=read('service-renewal').projects.filter(z=>z.name==='신림10구역');
if(reference.length!==1)throw Error('신림10구역 경계를 확인하세요.');
byYear.sillim10=inside(reference[0]);
console.log(JSON.stringify(Object.fromEntries(Object.entries(byYear).map(([y,ids])=>[y,[...ids]]))));
