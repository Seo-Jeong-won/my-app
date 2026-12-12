import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const research=path.resolve(process.argv[2]||path.join(root,'../../../스마트도시'));
const db=new DatabaseSync(path.join(research,'QGIS/관악구_지도.gpkg'),{readOnly:true});
const origin=[946500,1944450],scale=.1;

function decode(blob){
  const b=Buffer.from(blob),envelope=(b[3]>>1)&7;
  let offset=8+[0,32,48,48,64][envelope],vertices=0;
  const bounds=[Infinity,Infinity,-Infinity,-Infinity];
  function shape(){
    const little=b.readUInt8(offset++)===1;
    const integer=()=>{const v=little?b.readUInt32LE(offset):b.readUInt32BE(offset);offset+=4;return v;};
    const double=()=>{const v=little?b.readDoubleLE(offset):b.readDoubleBE(offset);offset+=8;return v;};
    const raw=integer(),base=raw&0xffff,type=base%1000;
    const dims=2+Number(!!(raw&0x80000000)||base>=1000&&base<2000||base>=3000)+Number(!!(raw&0x40000000)||base>=2000);
    function ring(){
      const n=integer();let result='';
      for(let i=0;i<n;i++){
        const x=+((double()-origin[0])*scale).toFixed(2),y=+((origin[1]-double())*scale).toFixed(2);
        for(let d=2;d<dims;d++)double();
        bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);
        result+=(i?'L':'M')+x+','+y;vertices++;
      }return result+'Z';
    }
    if(type===3){const n=integer();let result='';for(let i=0;i<n;i++)result+=ring();return result;}
    if(type===6){const n=integer();let result='';for(let i=0;i<n;i++)result+=shape();return result;}
    throw new Error('Expected QGIS polygon layer: '+type);
  }
  return {path:shape(),bounds,vertices};
}
function layer(table){
  const groups=new Map(),features=[];let count=0,vertices=0;
  // 도형과 로컬 연결용 PNU만 읽는다. PNU·주소·공시지가 등 필지 속성은 내보내지 않는다.
  const select=table==='지적도_필지'?'SELECT geom,pnu FROM "지적도_필지" ORDER BY fid':'SELECT geom FROM "'+table+'" ORDER BY fid';
  for(const row of db.prepare(select).iterate()){
    const geometry=decode(row.geom),a=geometry.bounds;
    const key=Math.floor((a[0]+a[2])/200)+'_'+Math.floor((a[1]+a[3])/200);
    if(!groups.has(key))groups.set(key,{index:groups.size,bounds:[Infinity,Infinity,-Infinity,-Infinity],path:'',count:0});
    const tile=groups.get(key),start=tile.path.length;tile.path+=geometry.path;tile.count++;count++;vertices+=geometry.vertices;
    if(table==='지적도_필지')features.push([tile.index,start,tile.path.length,...a,buildingsByPnu.get(String(row.pnu).trim())||[]]);
    tile.bounds=[Math.min(tile.bounds[0],a[0]),Math.min(tile.bounds[1],a[1]),Math.max(tile.bounds[2],a[2]),Math.max(tile.bounds[3],a[3])];
  }
  return {count,vertices,chunks:[...groups.values()].map(({index,...chunk})=>chunk),features};
}
// PNU는 로컬 연결에만 사용하고 공개 파일에는 순번·도형 위치·건물 순번만 기록한다.
const buildingsByPnu=new Map();
const pointRows=db.prepare('SELECT pnu FROM 대상건물_점 ORDER BY fid').all();
pointRows.forEach((row,index)=>{const key=String(row.pnu??'').trim();if(!/^\d{19}$/.test(key))return;if(!buildingsByPnu.has(key))buildingsByPnu.set(key,[]);buildingsByPnu.get(key).push(index);});
const parcels=layer('지적도_필지'),roads=layer('도로_필지');
const parcelFeatures=parcels.features;delete parcels.features;delete roads.features;
const result={crs:'EPSG:5179',origin,scale,precisionMetres:.1,asOf:'2026-12-12',parcels,roads,source:'QGIS 관악구_지도.gpkg · 지적도_필지 / 도로_필지',roadMeaning:'도로 경계는 지목이 도로인 필지의 윤곽. 도로 중심선과 구분.',attributes:'도형만 포함. PNU·지번·주소 등 필지 속성 제외.'};
const dir=path.join(root,'public/data');writeFileSync(path.join(dir,'basemap.json'),JSON.stringify(result));
writeFileSync(path.join(dir,'parcels.json'),JSON.stringify({fields:['chunk','start','end','minX','minY','maxX','maxY','buildings'],records:parcelFeatures,link:'QGIS 필지와 대상 건물의 PNU를 로컬에서 연결. 공개 파일에는 PNU·주소 제외.',asOf:'2026-12-12'}));
const manifest=JSON.parse(readFileSync(path.join(dir,'manifest.json'),'utf8'));
manifest.basemap={source:result.source,parcelCount:parcels.count,roadCount:roads.count,roadMeaning:result.roadMeaning,attributes:result.attributes,asOf:result.asOf};
manifest.parcelSelection={count:parcelFeatures.length,link:'로컬 PNU 일치',publicFields:['익명 순번','도형 경로 위치','경계 범위','연결 건물 순번'],mixUnit:'혼합도는 필지 자체의 값이 아닌 연결 건물의 주변 연면적 지표. 여러 건물이면 각각 표시.',status:'별도 필지 정보 지도에서 사용. 기존 5단계 분석 지도는 집 단위 유지.'};
writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));db.close();
console.log(JSON.stringify({parcels:parcels.count,roads:roads.count,linkedBuildings:new Set(parcelFeatures.flatMap(f=>f[7])).size,multiBuildingParcels:parcelFeatures.filter(f=>f[7].length>1).length,vertices:parcels.vertices+roads.vertices,bytes:Buffer.byteLength(JSON.stringify(result))}));
