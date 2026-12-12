// 원본 식별자가 있는 위치 연결표는 공개 폴더 밖 중간파일로만 저장한다.
import {DatabaseSync} from 'node:sqlite';
import {writeFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {decodeGeometry,geometryRings} from './spatial-source.mjs';
import {interiorPoint} from '../public/parcel-geometry.js';
const root=fileURLToPath(new URL('..',import.meta.url));
const research=path.resolve(process.argv[2]||path.join(root,'../../../스마트도시'));
const dir=path.resolve(process.argv[3]||path.join(root,'../../.preview/floor-source'));
if(dir===path.join(root,'public')||dir.startsWith(path.join(root,'public')+path.sep))throw new Error('Private lookup must stay outside public');
mkdirSync(dir,{recursive:true});
const db=new DatabaseSync(path.join(research,'QGIS/관악구_지도.gpkg'),{readOnly:true});
const buildings=db.prepare('SELECT geom,pnu,사용승인일 AS approval,연면적 AS area FROM 건물_전체 ORDER BY fid').all().map(r=>({pnu:String(r.pnu),approval:String(r.approval||'').replaceAll('-','').slice(0,8),area:r.area,point:interiorPoint(geometryRings(decodeGeometry(r.geom)))}));
const targets=db.prepare('SELECT geom,"표제부PK(bldrgst)" AS pk,pnu FROM 대상건물_점 ORDER BY fid').all().map((r,i)=>({pk:String(r.pk),pnu:String(r.pnu),point:decodeGeometry(r.geom).coordinates,index:i}));
writeFileSync(path.join(dir,'location-input.json'),JSON.stringify({buildings,targets}));
db.close();console.log(JSON.stringify({buildings:buildings.length,targets:targets.length}));
