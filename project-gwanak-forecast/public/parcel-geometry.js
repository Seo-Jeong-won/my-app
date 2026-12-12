// QGIS SVG 경로의 안쪽 판정. 여러 외곽선과 구멍은 even-odd 규칙을 쓴다.
export function pathRings(path){
  return (path.match(/M[^Z]+Z/g)||[]).map(ring=>[...ring.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]));
}
export function containsPoint(rings,x,y){
  let inside=false;
  for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
export function shapeBounds(rings){
  const b=[Infinity,Infinity,-Infinity,-Infinity];
  for(const ring of rings)for(const [x,y]of ring){b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}
  return b;
}
export function interiorPoint(rings){
  const b=shapeBounds(rings),mid=[(b[0]+b[2])/2,(b[1]+b[3])/2];
  if(containsPoint(rings,...mid))return mid;
  let best=null,width=-1;
  for(const fraction of [.5,.35,.65,.2,.8,.1,.9,.01,.99]){
    const y=b[1]+(b[3]-b[1])*fraction,xs=[];
    for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],c=ring[j];if((a[1]>y)!==(c[1]>y))xs.push(a[0]+(c[0]-a[0])*(y-a[1])/(c[1]-a[1]));
    }
    xs.sort((a,c)=>a-c);
    for(let i=0;i+1<xs.length;i+=2)if(xs[i+1]-xs[i]>width){width=xs[i+1]-xs[i];best=[(xs[i]+xs[i+1])/2,y];}
  }
  return best||rings[0][0];
}
export function parcelPath(record,basemap){return basemap.parcels.chunks[record[0]].path.slice(record[1],record[2]);}
export function nearbyFacilities(records,x,y,radius){
  const r=radius/10;
  return records.filter(p=>(p[0]-x)**2+(p[1]-y)**2<=r*r);
}
function segmentsCross(a,b,c,d){
  const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const e=1e-8,abC=cross(a,b,c),abD=cross(a,b,d),cdA=cross(c,d,a),cdB=cross(c,d,b);
  if(Math.max(a[0],b[0])+e<Math.min(c[0],d[0])||Math.max(c[0],d[0])+e<Math.min(a[0],b[0])||Math.max(a[1],b[1])+e<Math.min(c[1],d[1])||Math.max(c[1],d[1])+e<Math.min(a[1],b[1]))return false;
  return abC*abD<=e&&cdA*cdB<=e;
}
export function shapesOverlap(a,b){
  const x=shapeBounds(a),y=shapeBounds(b);
  if(x[2]<y[0]||x[0]>y[2]||x[3]<y[1]||x[1]>y[3])return false;
  if(a.some(r=>r.some(p=>containsPoint(b,...p)))||b.some(r=>r.some(p=>containsPoint(a,...p))))return true;
  for(const r of a)for(const s of b)for(let i=1;i<r.length;i++)for(let j=1;j<s.length;j++)if(segmentsCross(r[i-1],r[i],s[j-1],s[j]))return true;
  return false;
}
export function shapeContained(a,b){
  function covered(p){
    if(containsPoint(b,...p))return true;
    for(const r of b)for(let i=1;i<r.length;i++){
      const u=r[i-1],v=r[i],cross=(v[0]-u[0])*(p[1]-u[1])-(v[1]-u[1])*(p[0]-u[0]);
      if(Math.abs(cross)<1e-7&&p[0]>=Math.min(u[0],v[0])-1e-7&&p[0]<=Math.max(u[0],v[0])+1e-7&&p[1]>=Math.min(u[1],v[1])-1e-7&&p[1]<=Math.max(u[1],v[1])+1e-7)return true;
    }
    return false;
  }
  const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  for(const r of a)for(let i=1;i<r.length;i++){
    const u=r[i-1],v=r[i];if(!covered(u)||!covered([(u[0]+v[0])/2,(u[1]+v[1])/2]))return false;
    for(const s of b)for(let j=1;j<s.length;j++)if(cross(u,v,s[j-1])*cross(u,v,s[j])<-1e-10&&cross(s[j-1],s[j],u)*cross(s[j-1],s[j],v)<-1e-10)return false;
  }
  for(const r of b){const p=interiorPoint([r]);if(!covered(p)&&containsPoint(a,...p))return false;}
  return true;
}
