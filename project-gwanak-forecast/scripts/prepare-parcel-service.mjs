import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathRings,containsPoint,shapeBounds,interiorPoint,parcelPath} from '../public/parcel-geometry.js';
import {decodeGeometry,geometryRings,ringsPath,worldPoint} from './spatial-source.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const research=path.resolve(process.argv[2]||path.join(root,'../../../스마트도시'));
const dongFile=path.resolve(process.argv[3]||path.join(root,'../../code-main/lecture06_living_population/data/HangJeongDong_ver20250101.geojson'));
const proj=process.argv[4]||'C:/Program Files/QGIS 3.44.7/bin/proj.exe';
if(!existsSync(proj))throw new Error('Pass the QGIS proj.exe path as the fourth argument.');
const dir=path.join(root,'public/data'),read=name=>JSON.parse(readFileSync(path.join(dir,name+'.json'),'utf8'));
const points=read('points'),base=read('basemap'),parcels=read('parcels');
const db=new DatabaseSync(path.join(research,'QGIS/관악구_지도.gpkg'),{readOnly:true});
const source=JSON.parse(readFileSync(dongFile,'utf8')).features.filter(f=>f.properties.sgg==='11620');
if(source.length!==21)throw new Error('Expected 21 Gwanak administrative dongs');
const input=[],structures=[];
for(const f of source){
  const polygons=f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[f.geometry.coordinates];
  structures.push(polygons.map(p=>p.map(r=>{const start=input.length;input.push(...r);return [start,r.length];})));
}
const projected=execFileSync(proj,['+proj=tmerc','+lat_0=38','+lon_0=127.5','+k=0.9996','+x_0=1000000','+y_0=2000000','+ellps=GRS80','+units=m','-f','%.4f'],{input:input.map(p=>p.join(' ')).join('\n')+'\n',encoding:'utf8',maxBuffer:8e6,windowsHide:true}).trim().split(/\r?\n/).map(line=>worldPoint(line.trim().split(/\s+/).slice(0,2).map(Number)));
if(projected.length!==input.length||projected.some(p=>p.some(v=>!Number.isFinite(v))))throw new Error('Projection failed');
const dongs=source.map((f,i)=>{
  const rings=structures[i].flatMap(p=>p.map(([start,length])=>projected.slice(start,start+length)));
  return {name:f.properties.adm_nm.split(' ').at(-1),path:ringsPath(rings),bounds:shapeBounds(rings),label:interiorPoint(rings)};
});
const dongRings=dongs.map(d=>pathRings(d.path));
function districtAt(p){
  return dongs.findIndex((d,i)=>p[0]>=d.bounds[0]&&p[0]<=d.bounds[2]&&p[1]>=d.bounds[1]&&p[1]<=d.bounds[3]&&containsPoint(dongRings[i],...p));
}
const parcelDongs=parcels.records.map(f=>districtAt(interiorPoint(pathRings(parcelPath(f,base)))));
const buildingDongs=points.points.map(p=>districtAt(p));
dongs.forEach((d,i)=>{d.parcels=parcelDongs.filter(v=>v===i).length;d.buildings=buildingDongs.filter(v=>v===i).length;});

// 주변 시설은 GIS 건물의 주용도 분류다. 업소 명칭·주소·원자료 식별자는 내보내지 않는다.
const uses=[],facilities=[];
for(const row of db.prepare('SELECT geom,용도 FROM 건물_전체 WHERE 용도 IS NOT NULL AND 용도 NOT IN (\'단독주택\',\'공동주택\') ORDER BY fid').iterate()){
  if(!uses.includes(row.용도))uses.push(row.용도);
  const p=interiorPoint(geometryRings(decodeGeometry(row.geom)));
  facilities.push([+p[0].toFixed(2),+p[1].toFixed(2),uses.indexOf(row.용도)]);
}
const parks=[];
for(const row of db.prepare('SELECT geom,공원명 AS name FROM 공원_관악구_도시공원 ORDER BY fid').iterate()){
  const g=decodeGeometry(row.geom),p=g.type==='point'?g.coordinates:interiorPoint(geometryRings(g));
  parks.push({name:row.name,x:p[0],y:p[1]});
}
// 같은 순서로 내보낸 건물과 기존 혼합도 CSV를 로컬에서만 PK로 연결한다.
const metadata=db.prepare('SELECT "표제부PK(bldrgst)" AS pk FROM 대상건물_점 ORDER BY fid').all();
const pkIndex=new Map(metadata.map((r,i)=>[String(r.pk),i]));
const neighborhoods=points.points.map(()=>[null,null]);
const csvFile=path.join(research,'분석_근린환경_용도혼합/대상건물_연도별_용도혼합도.csv');
const lines=readFileSync(csvFile,'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/);
const header=lines.shift().split(','),col=Object.fromEntries(header.map((k,i)=>[k,i]));
for(const line of lines){
  const r=line.split(',');if(r[col['연도']]!=='2025'||!['50','500'].includes(r[col['반경']]))continue;
  const i=pkIndex.get(r[col['표제부PK']]);if(i===undefined)continue;
  neighborhoods[i][r[col['반경']]==='50'?0:1]=['주변건물수','주변연면적','주거_비중','상업_비중','업무_비중','기타_비중','용도혼합도'].map(k=>r[col[k]]===''?null:+r[col[k]]);
}
const areas={asOf:'2025-01-01',source:'수업 제공 HangJeongDong_ver20250101.geojson · 관악구 21개 행정동',crs:'EPSG:5179',dongs,parcelDongs,buildingDongs,unassignedParcels:parcelDongs.filter(v=>v<0).length};
const neighbors={year:2025,referenceDate:'2024-12-31',fields:['buildings','floorArea','residential','commercial','office','other','mix'],radii:[50,500],records:neighborhoods,source:'기존 대상건물_연도별_용도혼합도.csv. 해당 건물 제외, 대표점 직선 반경, 전년 말까지 사용승인된 주변 건물.',useCaveat:'2026년 10월 층별 용도 자료로 과거의 건물 구성을 근사함.'};
const context={asOf:'2026-12-12',asOfMeaning:'QGIS 확보본을 서비스로 내보낸 날짜',uses,facilities,parks,fields:['x','y','use'],source:'QGIS 건물_전체의 주용도·도형, 공원_관악구_도시공원',meaning:'시설 용도 건물의 대표점이 반경 안에 있는지 집계. 업소 수가 아니며 용도 미상 건물은 제외. 공원은 등록 위치 기준. 혼합도 산출 표본·시점과 다름.'};
for(const [name,value]of [['service-areas',areas],['service-neighborhoods',neighbors],['service-facilities',context]])writeFileSync(path.join(dir,name+'.json'),JSON.stringify(value));
const manifest=read('manifest');
manifest.parcelService={...(manifest.parcelService||{}),areaSource:areas.source,areaAsOf:areas.asOf,selection:'관악구 → 행정동 → 필지. 필지 안 여러 건물의 속성은 개별 제공.',neighborhoodYear:2025,neighborhoodReferenceDate:neighbors.referenceDate,facilitiesSource:context.source,facilitiesMeaning:context.meaning};
manifest.parcelSelection.status='별도 필지 정보 지도에서 사용. 기존 5단계 분석 지도는 집 단위 유지.';
writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));
db.close();
console.log(JSON.stringify({dongs:dongs.length,parcels:parcels.records.length,unassignedParcels:areas.unassignedParcels,unassignedBuildings:buildingDongs.filter(v=>v<0).length,facilities:facilities.length,uses:uses.length,parks:parks.length,neighborhoods:neighborhoods.filter(r=>r[0]&&r[1]).length}));
