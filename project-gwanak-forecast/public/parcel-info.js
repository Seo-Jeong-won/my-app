import {pathRings,shapesOverlap,shapeContained,nearbyFacilities} from './parcel-geometry.js';
import {renewalStatus} from './renewal-reference.js';
export function parcelRenewal(rings,zones,year=2025){
  const overlaps=[],uncertain=[];
  for(const zone of zones){
    const status=renewalStatus(zone,year);
    if(status==='before'||status==='released')continue;
    const shape=zone.rings||pathRings(zone.path);
    if(!shapesOverlap(rings,shape))continue;
    if(status==='uncertain')uncertain.push(zone.name);
    else overlaps.push({...zone,rings:shape});
  }
  const inside=overlaps.some(zone=>shapeContained(rings,zone.rings));
  return {state:uncertain.length?'경계 확인 필요':inside?'구역 안':overlaps.length?'일부 겹침':'구역 밖',names:[...overlaps.map(z=>z.name),...uncertain]};
}
export function facilitySummary(context,center){
  const around=nearbyFacilities(context.facilities,...center,500);
  const counts=context.uses.map(()=>[0,0]);
  for(const p of around){counts[p[2]][1]++;if(Math.hypot(p[0]-center[0],p[1]-center[1])<=5)counts[p[2]][0]++;}
  return {around,counts:counts.map((count,i)=>({name:context.uses[i],values:count})).filter(r=>r.values[1]>0).sort((a,b)=>b.values[1]-a.values[1])};
}
export function floorFacilitySummary(context,center){
  const around=nearbyFacilities(context.records,...center,500);
  const counts=context.uses.map(()=>({values:[0,0],areas:[0,0]}));
  for(const row of around){
    const close=Math.hypot(row[0]-center[0],row[1]-center[1])<=5;
    for(const [index,area]of row[2]){const c=counts[index];c.values[1]++;c.areas[1]+=area;if(close){c.values[0]++;c.areas[0]+=area;}}
  }
  return {around,counts:counts.map((value,index)=>({...value,index,name:context.uses[index].name})).filter(r=>r.values[1]>0).sort((a,b)=>b.values[1]-a.values[1]),approximate:around.filter(r=>r[3]===4).length};
}
