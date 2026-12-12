import {DatabaseSync} from 'node:sqlite';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const research=path.resolve(process.argv[2]||path.join(root,'../../../스마트도시'));
const dir=path.join(root,'public/data'),parcels=JSON.parse(readFileSync(path.join(dir,'parcels.json'),'utf8'));
const db=new DatabaseSync(path.join(research,'QGIS/관악구_지도.gpkg'),{readOnly:true});
const source=db.prepare('SELECT PNU AS pnu,"공시지가_2025_원m2" AS price FROM 개별공시지가_필지_연도별 ORDER BY fid').all();
const prices=new Map();
for(const r of source){
  const key=String(r.pnu??'').trim(),value=Number(r.price)>0?Number(r.price):null;
  if(prices.has(key)&&prices.get(key)!==value)throw new Error('Conflicting parcel-year prices');
  prices.set(key,value);
}
const keys=db.prepare('SELECT pnu FROM 지적도_필지 ORDER BY fid').all();
if(keys.length!==parcels.records.length)throw new Error('Parcel order/count changed');
const records=keys.map(r=>prices.get(String(r.pnu??'').trim())??null);
const result={year:2025,unit:'원/㎡',displayUnit:'만원/㎡',records,source:'QGIS 개별공시지가_필지_연도별 · 공시지가_2025_원m2',link:'지적도 필지 순서와 일치하는 익명 배열. PNU는 로컬 연결에만 사용.',meaning:'선택 필지의 토지 1㎡당 개별공시지가. 미연결·0 이하 원자료는 null로 표시.'};
writeFileSync(path.join(dir,'service-parcel-prices.json'),JSON.stringify(result));
const manifest=JSON.parse(readFileSync(path.join(dir,'manifest.json'),'utf8'));
manifest.parcelService.parcelPrice={year:result.year,unit:result.unit,source:result.source,count:records.filter(v=>v!==null).length,meaning:result.meaning};
writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));db.close();
console.log(JSON.stringify({parcels:records.length,withPrice:records.filter(v=>v!==null).length,missing:records.filter(v=>v===null).length,sampleParcel84:records[83],sampleNoHousingParcel11:records[10]}));
