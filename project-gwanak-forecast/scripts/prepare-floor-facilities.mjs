import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const temporary=path.resolve(process.argv[2]||path.join(root,'../../.preview/floor-source'));
const source=JSON.parse(readFileSync(path.join(temporary,'floor-uses-private.json'),'utf8'));
const locations=JSON.parse(readFileSync(path.join(temporary,'location-input.json'),'utf8'));
const targets=new Map(locations.targets.map(r=>[r.pk,r]));
const byPnu=new Map();
for(const row of locations.buildings){if(!byPnu.has(row.pnu))byPnu.set(row.pnu,[]);byPnu.get(row.pnu).push(row);}
const names=[...new Set(Object.values(source.uses))].sort((a,b)=>a.localeCompare(b,'ko'));
const nameIndex=new Map(names.map((name,i)=>[name,i]));
const uses=names.map(name=>({name,codes:Object.keys(source.uses).filter(code=>source.uses[code]===name).sort()}));
const methods=['대상 건물 대표점','GIS 건물 단일 후보','사용승인일 일치','사용승인일·연면적 근접','필지 내 건물 대표점 평균'];
const records=[];let unmatched=0,sourceArea=0;
for(const [pk,row]of Object.entries(source.buildings)){
  let point=null,method=-1,target=-1;
  if(targets.has(pk)){const t=targets.get(pk);point=t.point;method=0;target=t.index;}
  else{
    const candidates=byPnu.get(row.pnu)||[];
    if(!candidates.length){unmatched++;continue;}
    const exact=row.approval?candidates.filter(c=>c.approval===row.approval):[];
    if(exact.length===1){point=exact[0].point;method=2;}
    else if(exact.length>1&&Number.isFinite(row.area)){
      const sorted=exact.filter(c=>Number.isFinite(+c.area)).sort((a,b)=>Math.abs(+a.area-row.area)-Math.abs(+b.area-row.area));
      if(sorted.length){point=sorted[0].point;method=3;}
    }
    if(!point&&candidates.length===1){point=candidates[0].point;method=1;}
    if(!point){point=[0,1].map(axis=>candidates.reduce((sum,c)=>sum+c.point[axis],0)/candidates.length);method=4;}
  }
  const totals=new Map();
  for(const [code,area]of Object.entries(row.uses)){const index=nameIndex.get(source.uses[code]);totals.set(index,(totals.get(index)||0)+area);sourceArea+=area;}
  records.push([+point[0].toFixed(2),+point[1].toFixed(2),[...totals].sort((a,b)=>a[0]-b[0]).map(([i,a])=>[i,+a.toFixed(2)]),method,target]);
}
const methodCounts=methods.map((_,i)=>records.filter(r=>r[3]===i).length);
const result={asOf:'2026-10',fields:['x','y','uses','location','targetBuilding'],useFields:['use','floorArea'],uses,locationMethods:methods,records,source:'국토교통부 건축물대장 층별개요·표제부 2026년 10월 + QGIS 건물 위치',meaning:'비주거 층별 용도 코드명으로 분류. 같은 건물의 같은 용도는 한 동으로 세며 층별 면적을 합산. 업소 수·상호·현재 영업 여부가 아님.',locationMeaning:'분석 대상은 기존 건물 대표점, 나머지는 필지·사용승인일·면적으로 GIS 건물에 연결. 복수 후보를 구분할 수 없으면 필지 내 대표위치로 대체.',stats:{sourceFloorRows:source.floorRows,usedFloorRows:source.keptFloors,sourceBuildings:Object.keys(source.buildings).length,buildings:records.length,unmatched,methodCounts,sourceFloorArea:+sourceArea.toFixed(2),housingBuildingsWithFacilities:records.filter(r=>r[4]>=0).length}};
const dir=path.join(root,'public/data');writeFileSync(path.join(dir,'service-floor-uses.json'),JSON.stringify(result));
const manifest=JSON.parse(readFileSync(path.join(dir,'manifest.json'),'utf8'));
manifest.parcelService.floorFacilities={source:result.source,asOf:result.asOf,buildings:records.length,useNames:uses.length,meaning:result.meaning,locationMeaning:result.locationMeaning,publicFields:result.fields};
writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));
console.log(JSON.stringify({...result.stats,useNames:uses.length,bytes:Buffer.byteLength(JSON.stringify(result)),sampleUses:uses.filter(u=>['소매점','휴게음식점','일반음식점','의원','학원'].includes(u.name)).map(u=>u.name)}));
