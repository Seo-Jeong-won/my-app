export const origin=[946500,1944450],scale=.1;
export const worldPoint=([x,y])=>[+((x-origin[0])*scale).toFixed(2),+((origin[1]-y)*scale).toFixed(2)];
export function decodeGeometry(blob){
  const b=Buffer.from(blob),envelope=(b[3]>>1)&7;
  let offset=8+[0,32,48,48,64][envelope];
  function shape(){
    const little=b.readUInt8(offset++)===1;
    const integer=()=>{const v=little?b.readUInt32LE(offset):b.readUInt32BE(offset);offset+=4;return v;};
    const double=()=>{const v=little?b.readDoubleLE(offset):b.readDoubleBE(offset);offset+=8;return v;};
    const raw=integer(),base=raw&0xffff,type=base%1000;
    const dims=2+Number(!!(raw&0x80000000)||base>=1000&&base<2000||base>=3000)+Number(!!(raw&0x40000000)||base>=2000);
    const coordinate=()=>{const p=[double(),double()];for(let d=2;d<dims;d++)double();return worldPoint(p);};
    if(type===1)return {type:'point',coordinates:coordinate()};
    if(type===2)return {type:'line',coordinates:Array.from({length:integer()},coordinate)};
    if(type===3)return {type:'polygon',coordinates:Array.from({length:integer()},()=>Array.from({length:integer()},coordinate))};
    if([4,5,6,7].includes(type))return {type:'multi',coordinates:Array.from({length:integer()},shape)};
    throw new Error('Unsupported geometry '+type);
  }
  return shape();
}
export function geometryRings(g){
  if(g.type==='polygon')return g.coordinates;
  if(g.type==='multi')return g.coordinates.flatMap(geometryRings);
  return [];
}
export const ringsPath=rings=>rings.map(r=>r.map((p,i)=>(i?'L':'M')+p.join(',')).join('')+'Z').join('');
