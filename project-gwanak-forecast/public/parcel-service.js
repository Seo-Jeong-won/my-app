import {loadJSON} from './data-store.js';
import {pathRings,containsPoint,interiorPoint,parcelPath,shapesOverlap} from './parcel-geometry.js';
import {parcelRenewal,facilitySummary,floorFacilitySummary} from './parcel-info.js';
import {renewalReferenceLayers} from './renewal-reference.js';

const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:d,minimumFractionDigits:d}):'자료 없음';
const parcelName=i=>'필지 #'+String(i+1).padStart(5,'0');
const houseName=i=>'집 #'+String(i+1).padStart(5,'0');
let forecast,data,base,parcels,areas,neighbors,context,floors,parcelPrices,renewalData,map,rows,canvas,ctx,stage,transform,currentFloorSummary,animation=0,frame=0;
const s={dong:null,parcel:null,building:null,radius:50,facilityUse:'all',renewalDate:'2026-11-29',renewalLayer:'all',view:[0,0,880,750]};
const shapes=new Map(),paint=new Map(),parcelLists=new Map();
let dongRings=[],zoneRings=[],currentParcels=[],activeFacilities=[],drag=null,started=false,hoverDong=-1;

function boundsFor(items){
  return items.reduce((b,a)=>[Math.min(b[0],a[0]),Math.min(b[1],a[1]),Math.max(b[2],a[2]),Math.max(b[3],a[3])],[Infinity,Infinity,-Infinity,-Infinity]);
}
function viewForBounds(b,minSize=0){
  const w=Math.max(minSize,b[2]-b[0]),h=Math.max(minSize,b[3]-b[1]),cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2;
  return [cx-w*.64,cy-h*.68,w*1.28,h*1.36];
}
function selectedCenter(){
  if(s.building!==null)return data.points[s.building].slice(0,2);
  return s.parcel!==null?interiorPoint(ringsFor(s.parcel)):null;
}
function ringsFor(i){if(!shapes.has(i))shapes.set(i,pathRings(parcelPath(parcels.records[i],base)));return shapes.get(i);}
function paintFor(i){if(!paint.has(i))paint.set(i,new Path2D(parcelPath(parcels.records[i],base)));return paint.get(i);}
function dongName(){return s.dong===-1?'행정동 경계 확인 필요':areas.dongs[s.dong]?.name||'관악구';}
function currentBounds(){
  if(s.parcel!==null){
    const p=selectedCenter(),r=s.radius===500?60:15,b=parcels.records[s.parcel].slice(3,7);
    return [Math.min(b[0],p[0]-r),Math.min(b[1],p[1]-r),Math.max(b[2],p[0]+r),Math.max(b[3],p[1]+r)];
  }
  if(s.dong!==null){
    if(s.dong>=0)return areas.dongs[s.dong].bounds;
    return boundsFor(currentParcels.map(i=>parcels.records[i].slice(3,7)));
  }
  return boundsFor(areas.dongs.map(d=>d.bounds));
}
function queueDraw(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}
function animateTo(view){
  cancelAnimationFrame(animation);
  const from=s.view.slice(),start=performance.now(),duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:460;
  stage.dataset.animating='true';
  function tick(now){
    const p=duration?Math.min(1,(now-start)/duration):1,e=1-(1-p)**3;
    s.view=view.map((v,i)=>from[i]+(v-from[i])*e);draw();
    if(p<1)animation=requestAnimationFrame(tick);else{stage.dataset.animating='false';animation=0;}
  }
  animation=requestAnimationFrame(tick);
}
function fit(){animateTo(viewForBounds(currentBounds()));}
function zoom(factor){
  const [x,y,w,h]=s.view,newW=Math.max(8,Math.min(1600,w/factor)),ratio=newW/w;
  animateTo([x+(w-newW)/2,y+(h-h*ratio)/2,newW,h*ratio]);
}
function visible(b){const v=s.view;return b[2]>=v[0]&&b[0]<=v[0]+v[2]&&b[3]>=v[1]&&b[1]<=v[1]+v[3];}
function draw(){
  if(!ctx||!stage.clientWidth)return;
  const w=stage.clientWidth,h=stage.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
  const [vx,vy,vw,vh]=s.view,k=Math.min(w/vw,h/vh),tx=(w-vw*k)/2-vx*k,ty=(h-vh*k)/2-vy*k;
  transform={k,tx,ty};ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.fillStyle='#f4f2ed';ctx.fillRect(0,0,w,h);
  ctx.setTransform(dpr*k,0,0,dpr*k,dpr*tx,dpr*ty);
  if(s.dong!==null){
    for(const chunk of base.parcels.chunks){if(!visible(chunk.bounds))continue;if(!chunk.paint)chunk.paint=new Path2D(chunk.path);ctx.fillStyle='#faf9f6';ctx.fill(chunk.paint,'evenodd');ctx.strokeStyle='#d2cdc3';ctx.lineWidth=.45/k;ctx.stroke(chunk.paint);}
    for(const chunk of base.roads.chunks){if(!visible(chunk.bounds))continue;if(!chunk.paint)chunk.paint=new Path2D(chunk.path);ctx.fillStyle='#e5e2db';ctx.fill(chunk.paint,'evenodd');}
    ctx.lineWidth=.6/k;
    for(const i of currentParcels){
      const record=parcels.records[i];if(!visible(record.slice(3,7)))continue;
      const path=paintFor(i);ctx.fillStyle=record[7].length?'#f2dfd1':'#faf9f6';ctx.strokeStyle=record[7].length?'#ba9e88':'#bcb7ae';ctx.fill(path,'evenodd');ctx.stroke(path);
    }
    if(s.parcel!==null){
      const center=selectedCenter(),r=s.radius/10;
      ctx.beginPath();ctx.arc(...center,r,0,Math.PI*2);ctx.fillStyle='rgba(206,78,11,.035)';ctx.fill();ctx.strokeStyle='#ce4e0b';ctx.lineWidth=1.2/k;ctx.setLineDash([5/k,4/k]);ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle=s.facilityUse==='all'?'#514b44':'#ce4e0b';let facilityCount=0;
      for(const p of activeFacilities){if(Math.hypot(p[0]-center[0],p[1]-center[1])>r)continue;ctx.beginPath();ctx.arc(p[0],p[1],2.5/k,0,Math.PI*2);ctx.fill();facilityCount++;}
      canvas.dataset.facilityCount=facilityCount;canvas.dataset.facilitySource='floor';canvas.dataset.facilityUse=s.facilityUse;
      ctx.fillStyle='rgba(206,78,11,.3)';ctx.strokeStyle='#ce4e0b';ctx.lineWidth=2.2/k;ctx.fill(paintFor(s.parcel),'evenodd');ctx.stroke(paintFor(s.parcel));
      const members=parcels.records[s.parcel][7];
      for(const i of members){const p=data.points[i];ctx.fillStyle=i===s.building?'#ce4e0b':'#191919';ctx.fillRect(p[0]-3/k,p[1]-3/k,6/k,6/k);ctx.strokeStyle='#fff';ctx.lineWidth=1/k;ctx.strokeRect(p[0]-3/k,p[1]-3/k,6/k,6/k);}
      if(!members.length){ctx.beginPath();ctx.arc(...center,3/k,0,Math.PI*2);ctx.fillStyle='#ce4e0b';ctx.fill();}
    }
  }
  const svg=$('service-vector');svg.setAttribute('viewBox',s.view.join(' '));svg.style.setProperty('--service-label-size',12/k+'px');
  stage.dataset.view=s.view.map(v=>+v.toFixed(3)).join(',');
  const metres=100/k*10,nice=metres>=1000?1000:metres>=500?500:metres>=200?200:metres>=100?100:50;
  $('service-map-scale').textContent=number(nice)+'m';$('service-map-scale').style.width=nice/10*k+'px';
}
function renderVector(){
  $('service-dong-shapes').setAttribute('aria-hidden',String(s.dong!==null));hoverDong=-1;
  $('service-dong-shapes').innerHTML=areas.dongs.map((d,i)=>`<path d="${d.path}" data-service-dong="${i}" class="${s.dong===null?'service-dong-choice':s.dong===i?'service-dong-selected':'service-dong-context'}" role="button" tabindex="${s.dong===null?'0':'-1'}" aria-label="${esc(d.name)} 선택, ${number(d.parcels)}필지"/>`).join('');
  const layers=renewalReferenceLayers(renewalData,s.renewalDate);
  $('service-renewal-count').textContent=`법정 ${layers.legal.length} · 참고 ${layers.related.length}도형`;
  const reference=s.renewalLayer==='all'?layers.related.map(z=>`<path d="${z.path}" class="service-renewal-line service-renewal-reference" data-renewal-name="${esc(z.name)}" data-renewal-kind="${z.referenceKind}"/>`).join(''):'';
  const legal=s.renewalLayer!=='off'?layers.legal.map(z=>`<path d="${z.path}" class="service-renewal-line service-renewal-legal" data-renewal-name="${esc(z.name)}" data-renewal-kind="legal"/>`).join(''):'';
  $('service-renewal-shapes').innerHTML=reference+legal;
  stage.dataset.renewalDate=s.renewalDate;stage.dataset.legalZones=layers.legal.length;
  const dongs=s.dong===null?areas.dongs:s.parcel===null&&s.dong>=0?[areas.dongs[s.dong]]:[];
  let labels=dongs.map(d=>`<text x="${d.label[0]}" y="${d.label[1]}" class="service-dong-label">${esc(d.name)}</text>`).join('');
  if(s.dong!==null)for(const station of map.stations){if(station.opened>'2025-12-31')continue;labels+=`<text x="${station.x}" y="${station.y}" class="service-station-label">▪ ${esc(station.name)}역</text>`;}
  $('service-map-labels').innerHTML=labels;
}
function chooseDong(index){
  cancelAnimationFrame(animation);s.dong=index;s.parcel=null;s.building=null;s.radius=50;activeFacilities=[];
  currentParcels=parcelLists.get(index)||[];
  $('service-parcel-select').innerHTML='<option value="">지도에서 필지를 선택하세요</option>'+currentParcels.filter(i=>parcels.records[i][7].length).map(i=>`<option value="${i}">${parcelName(i)} · 주택 ${parcels.records[i][7].length}동</option>`).join('');
  render();fit();
}
function goHome(){s.dong=null;s.parcel=null;s.building=null;currentParcels=[];activeFacilities=[];render();fit();}
function chooseParcel(index){
  s.parcel=index;s.building=parcels.records[index][7][0]??null;s.radius=50;s.facilityUse='all';
  render();$('service-panel').scrollTop=0;fit();
}
function chooseBuilding(index){s.building=index;render();fit();}
function render(){
  const level=s.parcel!==null?'parcel':s.dong!==null?'dong':'district';
  stage.dataset.level=level;stage.dataset.selectedParcel=s.parcel??'';stage.dataset.selectedBuilding=s.building??'';
  $('service-dong-select').value=s.dong===null?'':s.dong;
  $('service-dong-back').textContent=s.dong===null?'행정동 선택':dongName();$('service-dong-back').disabled=s.dong===null||s.parcel===null;
  $('service-parcel-crumb').textContent=s.parcel!==null?parcelName(s.parcel):'필지 선택';
  $('service-level-label').textContent=level==='district'?'01 관악구 전체':level==='dong'?'02 '+dongName():'03 '+parcelName(s.parcel);
  $('service-map-prompt').textContent=level==='district'?'지도에서 행정동을 선택하세요':level==='dong'?'필지를 누르면 정보를 확인할 수 있어요':dongName()+' · 선택한 필지와 주변 '+s.radius+'m';
  $('service-map-status').textContent=level==='district'?'21개 행정동 · 동네를 클릭해 확대':level==='dong'?`${dongName()} · ${number(currentParcels.length)}필지 · 옅은 주황은 분석 주택이 연결된 필지`:`${parcelName(s.parcel)} · ${number(parcels.records[s.parcel][7].length)}동 연결 · 작은 점은 층별 용도 기재 건물`;
  $('service-panel-step').textContent=level==='district'?'관악구 → 행정동 → 필지':level==='dong'?'관악구 → '+dongName():'관악구 → '+dongName()+' → 필지';
  $('service-selection-title').textContent=level==='district'?'먼저 동네를 선택하세요.':level==='dong'?dongName()+'의 필지를 선택하세요.':parcelName(s.parcel);
  $('service-selection-description').textContent=level==='district'?'지도에서 행정동을 누르면 필지 경계가 펼쳐집니다.':level==='dong'?'필지 경계를 누르면 정비 이력과 주변 환경을 확인할 수 있습니다.':'같은 필지에 여러 건물이 있으면 건물을 바꾸어 확인하세요.';
  $('service-dong-guide').hidden=level!=='district';$('service-parcel-picker').hidden=level==='district';$('service-parcel-select').value=s.parcel??'';
  $('service-parcel-details').hidden=level!=='parcel';$('service-radius-tools').hidden=level!=='parcel';
  $('service-probability').closest('section').hidden=level!=='parcel';
  const probability = forecast.probabilities[s.parcel];
  const ref=forecast.districtReference[s.dong];
  if(Number.isFinite(probability)){
    const updated=forecast.scenarioProbabilities[s.parcel];
    $('service-probability').textContent=number(100*probability,1)+'%';
    $('service-probability-note').textContent=`2025년 말 기준 예측입니다. 2026년 신규 지정 반영 시 ${number(updated*100,1)}%. ${forecast.affectedParcels.includes(s.parcel)?'연결 주택이 올해 지정된 경계 안에 있습니다.':'연결된 관측 주택에 올해 신규 지정이 확인되지 않았습니다.'}`;
    const assumed=forecast.sillimProbabilities[s.parcel];
    if(Number.isFinite(assumed))$('service-probability-note').textContent+=` 신림10구역 지정까지 가정하면 ${number(100*assumed,1)}%입니다.`;
  }else{
    $('service-probability').textContent='개별 확률 자료 없음';
    const reason=parcels.records[s.parcel]?.[7].length?'연결 주택에 2025년 관측 기록이 없습니다.':'분석 주택과 이 필지를 연결한 기록이 없습니다.';
    $('service-probability-note').textContent=reason+(ref?` 비교 참고용으로, ${ref.name}에서 관측된 ${number(ref.n,0)}필지의 평균 예측 확률은 ${number(ref.mean*100,1)}%입니다.`:'');
  }
  document.querySelectorAll('[data-service-radius]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.serviceRadius===s.radius)));
  if(level==='parcel')renderDetails();
  renderVector();queueDraw();
}
function renderDetails(){
  const record=parcels.records[s.parcel],members=record[7],center=selectedCenter(),p=s.building===null?null:data.points[s.building],r=s.building===null?null:rows[s.building];
  const renewal=parcelRenewal(ringsFor(s.parcel),zoneRings,s.renewalDate),facilities=facilitySummary(context,center);
  currentFloorSummary=floorFacilitySummary(floors,center);
  if(s.facilityUse!=='all'&&!currentFloorSummary.counts.some(v=>v.index===+s.facilityUse))s.facilityUse='all';
  const relatedZones=renewalReferenceLayers(renewalData,s.renewalDate).related;
  const related=relatedZones.filter(z=>shapesOverlap(ringsFor(s.parcel),z.rings));
  const relatedTypes=[...new Set(related.map(z=>z.type))],dateLabel=s.renewalDate==='2025-12-31'?'2025년 말':'2026 확보 자료';
  const mix=s.building===null?[null,null]:neighbors.records[s.building];
  const parcelPrice=parcelPrices.records[s.parcel];
  let html=`<section class="service-detail-section" id="service-parcel-basics"><h4>이 필지의 공시지가·정비구역</h4><dl class="service-detail-list"><div><dt>개별공시지가<small>2025년 · 토지 1㎡당</small></dt><dd class="service-price-value" id="service-parcel-price" data-year="2025">${parcelPrice===null?'자료 없음':`<b>${number(parcelPrice/10000,2)} 만원/㎡</b><small>${number(parcelPrice)} 원/㎡</small>`}</dd></div><div><dt>법정 정비구역<small>${dateLabel}</small></dt><dd class="service-renewal-state">${renewal.state}</dd></div>${renewal.names.length?`<div><dt>구역명</dt><dd>${renewal.names.map(esc).join(' · ')}</dd></div>`:''}<div><dt>관련사업 경계</dt><dd>${relatedTypes.length?relatedTypes.map(esc).join(' · '):'확인된 참고 경계와 겹침 없음'}</dd></div></dl>${related.length?`<details class="service-related-projects" open><summary>겹치는 사업 이름 · ${related.length}개 경계</summary><ul>${related.map(z=>`<li><b>${esc(z.name)}</b><span>${esc(z.type)} · ${esc(z.stage||'단계 미확인')}${z.canceled?' · 조합 취소 '+esc(z.canceled):''}</span>${z.start&&z.dateMeaning?`<small>${esc(z.dateMeaning)} ${esc(z.start)}</small>`:''}</li>`).join('')}</ul></details>`:''}<p class="micro">법정 지정 여부는 ${dateLabel} 기준입니다. 후보지·모아타운·소규모·해제·취소 검토 등은 2026 확보 자료의 참고 경계로 별도 표시합니다. 법정 구역 밖이어도 관련사업과 겹칠 수 있습니다.</p></section>`;
  if(members.length){
    html+=`<section class="service-detail-section"><h4>이 필지의 집</h4><label for="service-building-select" class="sr-only">필지 안에서 조회할 건물</label><select id="service-building-select">${members.map(i=>`<option value="${i}"${i===s.building?' selected':''}>${houseName(i)} · ${esc(data.dictionaries.kinds[data.points[i][2]])}</option>`).join('')}</select><dl class="service-detail-list"><div><dt>주택유형</dt><dd>${esc(data.dictionaries.kinds[p[2]])}</dd></div><div><dt>지하철 보행거리</dt><dd id="service-subway-distance">${r[8]===null?'자료 없음':number(r[8],1)+' m'}</dd></div><div><dt>건축연령</dt><dd>${p[3]===null?'자료 없음':number(2025-p[3])+'년'}</dd></div><div><dt>연면적</dt><dd>${p[4]===null?'자료 없음':number(p[4],1)+' ㎡'}</dd></div><div><dt>건물 정비 이력<small>2025년 말 · 분석표</small></dt><dd>${esc(data.dictionaries.states[r[5]]||'자료 없음')}</dd></div></dl><p class="micro">2025년 자료 · 거리는 기존 보행망 최단거리입니다. 필지 안 건물의 값이며, 여러 건물을 평균내지 않습니다.</p></section>`;
  }else html+='<p class="service-empty-note">이 필지에는 분석 대상 주택이 연결되지 않았습니다. 지하철 보행거리와 용도혼합도 자료는 없으며, 주변 시설은 필지 내부 대표점을 중심으로 확인합니다.</p>';
  html+=`<section class="service-detail-section" id="service-neighborhood-info"><h4>주변 50m · 500m의 용도 구성</h4><p class="micro">${s.building===null?'필지 내부 대표점':houseName(s.building)} 중심 · 혼합도는 선택한 건물 제외</p><table><thead><tr><th scope="col">지표</th><th scope="col">50m</th><th scope="col">500m</th></tr></thead><tbody>${[
    ['주변 건물 수',0,'동',0],['용도혼합도',6,'',3],['주거 비중',2,'%',1],['상업 비중',3,'%',1],['업무 비중',4,'%',1],['기타 비중',5,'%',1]
  ].map(([name,index,unit,d])=>`<tr><th scope="row">${name}</th>${mix.map(row=>`<td>${row&&row[index]!==null?number(row[index]*(unit==='%'?100:1),d)+unit:'자료 없음'}</td>`).join('')}</tr>`).join('')}</tbody></table><p class="micro">2025년 지표: 2024년 말까지 사용승인된 건물. 비중은 주변 연면적 기준이며, 혼합도가 높을수록 네 용도의 비중이 고릅니다.</p></section>`;
  html+=`<section class="service-detail-section" id="service-facility-info"><h4>층별 용도로 본 주변 시설</h4><p class="micro">2026.10 건축물대장 층별개요 · 주택 안의 상가층 포함</p><label class="service-floor-label" for="service-facility-use">지도에 표시할 시설 용도</label><select id="service-facility-use"><option value="all">층별 세부 용도 전체</option>${currentFloorSummary.counts.map(v=>`<option value="${v.index}"${String(v.index)===s.facilityUse?' selected':''}>${esc(v.name)} · 500m ${number(v.values[1])}동</option>`).join('')}</select><p class="micro service-floor-filter-status" id="service-floor-filter-status" role="status"></p>${currentFloorSummary.counts.length?`<table id="service-floor-table"><thead><tr><th scope="col">층별 기재 용도</th><th scope="col">50m</th><th scope="col">500m</th></tr></thead><tbody>${currentFloorSummary.counts.map(v=>`<tr data-floor-row="${v.index}"><th scope="row"><button type="button" data-floor-use="${v.index}" aria-pressed="false">${esc(v.name)}</button></th><td title="용도 기재 면적 ${number(v.areas[0],1)}㎡">${number(v.values[0])}동</td><td title="용도 기재 면적 ${number(v.areas[1],1)}㎡">${number(v.values[1])}동</td></tr>`).join('')}</tbody></table>`:'<p class="micro">확보한 층별개요에서 반경 500m 안의 비주거 용도 기재가 확인되지 않습니다.</p>'}<p class="micro">같은 건물의 같은 용도는 한 번 셉니다. 한 건물에 여러 용도가 있을 수 있으며, 선택한 건물도 반경 집계에 포함됩니다. 업소 수·상호·영업 여부를 뜻하지 않습니다.${currentFloorSummary.approximate?` 500m 안 ${number(currentFloorSummary.approximate)}동은 필지 내 대표위치로 대체했습니다.`:''}</p><details class="service-main-use-reference"><summary>건물 주용도 기준 참고표</summary>${facilities.counts.length?`<table><thead><tr><th scope="col">건물 주용도</th><th scope="col">50m</th><th scope="col">500m</th></tr></thead><tbody>${facilities.counts.map(v=>`<tr><th scope="row">${esc(v.name)}</th><td>${number(v.values[0])}동</td><td>${number(v.values[1])}동</td></tr>`).join('')}</tbody></table>`:'<p class="micro">확인된 비주거 주용도 건물 없음</p>'}<p class="micro">QGIS 건물 주용도 기준으로, 주택 안의 상가층을 별도로 구분하지 않는 참고 집계입니다.</p></details>`;
  const parks=context.parks.filter(q=>Math.hypot(q.x-center[0],q.y-center[1])<=50).map(q=>({name:q.name,distance:Math.hypot(q.x-center[0],q.y-center[1])*10})).sort((a,b)=>a.distance-b.distance);
  html+=`<div class="service-nearby-parks"><b>500m 안의 공원</b>${parks.length?parks.map(q=>`<span>${esc(q.name)} <small>${number(q.distance)}m${q.distance<=50?' · 50m 안':''}</small></span>`).join(''):'<span>등록 위치 기준으로 확인된 공원 없음</span>'}</div><p class="micro">시설·공원 대표점의 직선 반경입니다. 2025년 혼합도와 2026.10 층별 시설은 자료의 기준 시점·포함 대상이 다릅니다.</p></section>`;
  $('service-parcel-details').innerHTML=html;
  $('service-building-select')?.addEventListener('change',e=>chooseBuilding(+e.target.value));
  $('service-facility-use').addEventListener('change',e=>{s.facilityUse=e.target.value;renderFloorSelection();queueDraw();});
  $('service-floor-table')?.addEventListener('click',e=>{const button=e.target.closest('[data-floor-use]');if(button){s.facilityUse=s.facilityUse===button.dataset.floorUse?'all':button.dataset.floorUse;renderFloorSelection();queueDraw();}});
  renderFloorSelection();
}
function renderFloorSelection(){
  activeFacilities=currentFloorSummary.around.filter(row=>s.facilityUse==='all'||row[2].some(([i])=>i===+s.facilityUse));
  const center=selectedCenter(),near=activeFacilities.filter(p=>Math.hypot(p[0]-center[0],p[1]-center[1])<=5).length;
  $('service-facility-use').value=s.facilityUse;
  $('service-floor-filter-status').textContent=(s.facilityUse==='all'?'전체 시설 용도':floors.uses[+s.facilityUse].name)+` · 50m ${number(near)}동 / 500m ${number(activeFacilities.length)}동`;
  $('service-floor-table')?.querySelectorAll('[data-floor-use]').forEach(b=>{const active=b.dataset.floorUse===s.facilityUse;b.setAttribute('aria-pressed',String(active));b.closest('tr').classList.toggle('service-floor-active',active);});
}
function worldAt(event){const box=canvas.getBoundingClientRect();return [(event.clientX-box.left-transform.tx)/transform.k,(event.clientY-box.top-transform.ty)/transform.k];}
function parcelAt(p){
  let found=null,area=Infinity;
  for(const i of currentParcels){const f=parcels.records[i];if(p[0]<f[3]||p[0]>f[5]||p[1]<f[4]||p[1]>f[6])continue;const a=(f[5]-f[3])*(f[6]-f[4]);if(a<area&&containsPoint(ringsFor(i),...p)){found=i;area=a;}}
  return found;
}
function bind(){
  $('service-home').addEventListener('click',goHome);
  $('service-dong-back').addEventListener('click',()=>chooseDong(s.dong));
  $('service-dong-select').addEventListener('change',e=>e.target.value===''?goHome():chooseDong(+e.target.value));
  $('service-parcel-select').addEventListener('change',e=>{if(e.target.value!=='')chooseParcel(+e.target.value);});
  $('service-renewal-date').addEventListener('change',e=>{s.renewalDate=e.target.value;render();});
  $('service-renewal-layer').addEventListener('change',e=>{s.renewalLayer=e.target.value;renderVector();queueDraw();});
  $('service-zoom-in').addEventListener('click',()=>zoom(1.7));$('service-zoom-out').addEventListener('click',()=>zoom(1/1.7));$('service-fit').addEventListener('click',fit);
  document.querySelectorAll('[data-service-radius]').forEach(b=>b.addEventListener('click',()=>{s.radius=+b.dataset.serviceRadius;render();fit();}));
  $('service-dong-shapes').addEventListener('keydown',e=>{const p=e.target.closest('[data-service-dong]');if(p&&['Enter',' '].includes(e.key)){e.preventDefault();chooseDong(+p.dataset.serviceDong);}});
  $('service-dong-shapes').addEventListener('click',e=>{const p=e.target.closest('[data-service-dong]');if(p&&s.dong===null)chooseDong(+p.dataset.serviceDong);});
  canvas.addEventListener('pointerdown',e=>{cancelAnimationFrame(animation);stage.dataset.animating='false';drag={x:e.clientX,y:e.clientY,view:s.view.slice(),moved:false};canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{
    if(!drag){
      const p=worldAt(e),i=s.dong===null?dongRings.findIndex(r=>containsPoint(r,...p)):parcelAt(p);
      canvas.style.cursor=i!==null&&i>=0?'pointer':'grab';
      if(s.dong===null&&hoverDong!==i){hoverDong=i;$('service-dong-shapes').querySelectorAll('[data-service-dong]').forEach(el=>el.classList.toggle('service-dong-hover',+el.dataset.serviceDong===i));}
      return;
    }
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;
    if(drag.moved){s.view=[drag.view[0]-dx/transform.k,drag.view[1]-dy/transform.k,drag.view[2],drag.view[3]];queueDraw();}
  });
  canvas.addEventListener('pointerup',e=>{
    if(!drag)return;const moved=drag.moved;drag=null;if(moved)return;
    const p=worldAt(e);
    if(s.dong===null){const i=dongRings.findIndex(r=>containsPoint(r,...p));if(i>=0)chooseDong(i);}
    else{const i=parcelAt(p);if(i!==null)chooseParcel(i);}
  });
  canvas.addEventListener('pointercancel',()=>drag=null);
  canvas.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();zoom(e.deltaY<0?1.2:1/1.2);},{passive:false});
  canvas.addEventListener('keydown',e=>{if(['+','=','-','Escape'].includes(e.key)){e.preventDefault();if(e.key==='Escape'){if(s.parcel!==null)chooseDong(s.dong);else goHome();}else zoom(e.key==='-'?1/1.7:1.7);}});
  new ResizeObserver(queueDraw).observe(stage);
}
async function init(){
  if(started)return;started=true;
  try{
    [forecast,data,base,parcels,areas,neighbors,context,floors,parcelPrices,renewalData,map,rows]=await Promise.all(['forecast-2026','points','basemap','parcels','service-areas','service-neighborhoods','service-facilities','service-floor-uses','service-parcel-prices','service-renewal','map','years/2025'].map(n=>loadJSON('data/'+n+'.json')));
    dongRings=areas.dongs.map(d=>pathRings(d.path));zoneRings=renewalData.legal.map(z=>({...z,rings:pathRings(z.path)}));
    renewalData={...renewalData,legal:zoneRings,projects:renewalData.projects.map(z=>({...z,rings:pathRings(z.path)})),canceled:renewalData.canceled.map(z=>({...z,rings:pathRings(z.path)}))};
    map={...map,zones:map.zones.map(z=>({...z,rings:pathRings(z.path)}))};
    areas.parcelDongs.forEach((d,i)=>{if(!parcelLists.has(d))parcelLists.set(d,[]);parcelLists.get(d).push(i);});
    $('service-dong-select').innerHTML='<option value="">행정동 바로 선택</option>'+areas.dongs.map((d,i)=>`<option value="${i}">${esc(d.name)} · ${number(d.parcels)}필지</option>`).join('')+(areas.unassignedParcels?`<option value="-1">행정동 경계 확인 필요 · ${number(areas.unassignedParcels)}필지</option>`:'');
    stage=$('service-stage');canvas=$('service-canvas');ctx=canvas.getContext('2d');s.view=viewForBounds(currentBounds());
    bind();render();draw();stage.setAttribute('aria-busy','false');$('service-loading').hidden=true;
  }catch(error){
    console.error(error);$('service-loading').innerHTML='<p>필지 지도 자료를 불러오지 못했습니다.</p><button type="button" id="service-retry">다시 불러오기</button>';
    $('service-retry').addEventListener('click',()=>{started=false;init();});
  }
}
const lazy=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){lazy.disconnect();init();}},{rootMargin:'450px'});
lazy.observe($('parcel-service'));
