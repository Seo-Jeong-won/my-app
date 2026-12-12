'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (value, digits = 2) => Number.isFinite(value) ? value.toLocaleString('ko-KR', {maximumFractionDigits:digits,minimumFractionDigits:digits}) : '—';
  const years = Array.from({length:11},(_,i)=>2015+i);
  const definitions = {
    price:{label:'공시지가',unit:'만원/㎡',edges:[0,300,600],step:1},
    age:{label:'건축연령',unit:'년',edges:[0,10,20,30,40],step:1},
    area:{label:'연면적',unit:'㎡',edges:[0,100,200,400,800],step:1},
    subway:{label:'지하철 보행거리',unit:'m',edges:[0,400,800,1200],step:10},
    park:{label:'공원 보행거리',unit:'m',edges:[0,200,400,800],step:10},
    river:{label:'도림천 보행거리',unit:'m',edges:[0,400,800,1200],step:10},
    mix:{label:'용도혼합도',unit:'0~1',edges:[0,.25,.5,.75],step:.01}
  };
  const s = {year:2021,metric:'rate',adjusted:false,ranges:{},kinds:new Set(),road:'all',slope:'all',legal:'all',zone:'all',category:'all',mixRadius:100,observed:true,compare:'price',edges:[0,300,600],caseId:null,caseOnly:false,selected:null,zoom:1,center:[440,375],zones:'active',reference:false,stations:true};
  Object.assign(s,{scope:'all',scopeBasis:'related',guide:'rate',view:'building',cell:null,step:'distribution'});
  let data, map, grid, byYear, gridByYear, repeats, stage, canvas, ctx, transform, visible=[],matched=new Set(),buckets=new Map(),timer=null,drag=null,moved=false,resizeObserver;
  let filtersOpen = innerWidth > 680, summaryOpen = innerWidth > 1050;
  let basemap=null,relationships=[],baseCanvas,baseContext,lastBaseKey='',activeRelationship=null,relationshipCustomized=false,applyingRelationship=false;
  const baseLayers={parcels:true,roads:true,centerlines:false};
  let forecast, forecasting=false, observationYear, designationScenario="sillim10";
  const predictionCells=()=>designationScenario==="sillim10"?forecast.sillimCells:designationScenario==="designation"?forecast.scenarioCells:forecast.cells;
  let mixEvidence=null;
  let renewal,scopeDefinitions,indicatorEvidence;
  let viewMath,buildingPaint=[],comparisonGroups;
  let journeyModule,journeyUI;
  const visitedSteps=new Set(['distribution']);
  const hotspotPreference={metric:'hotspot',adjusted:false};
  const scopeLabel=(scope=s.scope)=>scope==='all'?'전체':scopeDefinitions[s.scopeBasis][scope];
  const scopeMatches=(index,year=s.year,scope=s.scope)=>scope==='all'||renewal.classify(index,year,s.scopeBasis)===(scope==='outside'?0:1);
  const pointState = row => data.dictionaries.states[row[5]] || '자료 미상';
  const sourceRow = (index,year=s.year) => byYear.get(year)[index];
  const rate = (row,adjusted=s.adjusted) => row && row[0] > 0 ? 100*(row[1]-(adjusted?row[4]:0))/row[0] : null;
  function value(key,p,row,year=s.year,radius=s.mixRadius) {
    if (key==='price') return row[7];
    if (key==='age') return p[3]===null ? null : year-p[3];
    if (key==='area') return p[4];
    if (key==='subway') return row[8];
    if (key==='park') return p[6];
    if (key==='river') return p[7];
    if (key==='mix') return row[{50:9,100:10,500:11}[radius]];
    return null;
  }
  function caseMatches(index,item,year=s.year) {
    const p=data.points[index], row=sourceRow(index,year);
    if (item.group!==undefined) return p[12]===item.group;
    if (item.zone!==undefined) return row[6]===item.zone;
    return item.radius ? Math.hypot(p[0]-item.center[0],p[1]-item.center[1])<=item.radius : false;
  }
  function matches(index,year=s.year,includeScope=true) {
    const p=data.points[index],r=sourceRow(index,year);
    if(includeScope&&!scopeMatches(index,year))return false;
    if(s.observed && !(r[0]>0)) return false;
    if(!s.kinds.has(p[2])) return false;
    if(s.road!=='all' && p[8]!==+s.road || s.slope!=='all' && p[9]!==+s.slope) return false;
    if(s.legal!=='all' && r[5]!==+s.legal || s.zone!=='all' && r[6]!==+s.zone || s.category!=='all' && r[13]!==+s.category) return false;
    for(const [key,range] of Object.entries(s.ranges)) {
      const v=value(key,p,r,year);
      if(v===null || !Number.isFinite(v) || range[0]!==null && v<range[0] || range[1]!==null && v>range[1]) return false;
    }
    const item=data.cases.find(c=>c.id===s.caseId);
    return !(s.caseOnly && item && !caseMatches(index,item,year));
  }
  function total(indices,year=s.year) {
    return viewMath.aggregateRows(byYear.get(year),indices,s.adjusted);
  }
  function allObserved(year=s.year) { const rows=byYear.get(year),result=[];for(let i=0;i<rows.length;i++)if(rows[i][0]>0)result.push(i);return result; }
  function scopeObserved(year=s.year){return allObserved(year).filter(i=>scopeMatches(i,year));}
  function zoneStatus(zone,end=s.year+'-12-31') {
    if(zone.boundaryStart && zone.boundaryStart>end)return 'uncertain';
    if(!zone.start)return 'uncertain';
    if(zone.start>end)return 'before';
    if(zone.end && zone.end<=end)return 'released';
    return 'current';
  }
  const stateLabel={current:'지정 중',released:'해제 후',before:'지정 전',uncertain:'과거 경계 미확인'};
  function polygonLabel(path) {
    const coords=[...path.matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
    return coords.length?[coords.reduce((a,p)=>a+p[0],0)/coords.length,coords.reduce((a,p)=>a+p[1],0)/coords.length]:[0,0];
  }
  function renderBackground() {
    const parts=[`<defs><clipPath id="point-district"><path d="${map.boundary}"/></clipPath></defs><path d="${map.boundary}" fill="none" stroke="#aaa397" stroke-width="1" vector-effect="non-scaling-stroke"/>`];
    if(baseLayers.centerlines)parts.push(`<path d="${map.roads}" fill="none" stroke="#c7c0b5" stroke-width="1.2" vector-effect="non-scaling-stroke" clip-path="url(#point-district)"/>`);
    if(!forecasting&&s.reference)for(const z of map.zones)parts.push(`<path d="${z.path}" class="map-reference-zone" clip-path="url(#point-district)"/>`);
    let active=0,unknown=0;
    map.legalZones.forEach((zone,index)=>{
      const status=zoneStatus(zone);if(status==='current')active++;if(status==='uncertain')unknown++;
      if(forecasting || s.zones==='off' || s.zones==='active' && status!=='current' && String(index)!==s.zone)return;
      const [x,y]=zone.label;
      parts.push(`<path d="${zone.path}" class="map-historic-zone zone-${status}"/><text x="${x}" y="${y}" class="map-zone-label" text-anchor="middle" style="font-size:${10/Math.sqrt(s.zoom)}px">${esc(zone.name.replaceAll('구역','').replace(' 주택재건축 정비',''))}${status==='current'?'':' · '+stateLabel[status]}</text>`);
    });
    if(s.stations)for(const station of map.stations)if((station.opened||'1900')<=s.year+'-12-31')parts.push(`<rect x="${station.x-2}" y="${station.y-2}" width="4" height="4" fill="#24221d"/><text x="${station.x+4}" y="${station.y-4}" class="point-station-label" style="font-size:${10/Math.sqrt(s.zoom)}px">${esc(station.name)}</text>`);
    const item=data.cases.find(c=>c.id===s.caseId);
    if(item)parts.push(`<circle cx="${item.center[0]}" cy="${item.center[1]}" r="${item.radius||24}" fill="none" stroke="#ce4e0b" stroke-width="1.2" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>`);
    $('map-world').innerHTML=parts.join('');
    $('zone-year-explanation').innerHTML=`<b>${s.year}년 말</b> 지정 중인 확인 구역 ${active}곳${unknown?' · 과거 경계 미확인 '+unknown+'곳':''}<div class="zone-event-row">${s.reference?'현재 후보지·모아타운 경계도 참고로 켜져 있습니다.':'현재 후보지 참고 경계는 꺼져 있습니다.'}</div>`;
    if(s.zone!=='all') {
      const zone=map.legalZones[+s.zone];
      $('zone-year-explanation').innerHTML+=`<div class="zone-event-row"><strong>${esc(zone.name)} · ${stateLabel[zoneStatus(zone)]}</strong><span>지정 ${zone.start||'미확인'} / 해제 ${zone.end||'기록 없음'}</span>${zone.boundaryStart?'<span>경계 적용 시작 '+zone.boundaryStart+'</span>':''}</div>`;
    }
    $('point-map-subtitle').textContent=forecasting?'100m 핫스팟 · 2026년 예측':`${s.view==='building'?'집 이전':'100m 핫스팟'} · ${s.year}년 · ${s.adjusted?'정비 조정 후':'조정 전'}`;
  }
  function projection() {
    const width=stage.clientWidth,height=stage.clientHeight,mobile=width<700;
    const left=!forecasting&&!mobile&&filtersOpen?$('point-controls').offsetWidth+36:22;
    const right=!mobile&&summaryOpen?$('point-summary').offsetWidth+36:22;
    const headerHeight=document.querySelector('.atlas-topbar').offsetHeight,scopeHeight=$('analysis-scopebar')?.offsetHeight||44;
    stage.style.setProperty('--atlas-topbar-height',headerHeight+'px');stage.style.setProperty('--map-panel-top',(headerHeight+scopeHeight+18)+'px');
    const top=headerHeight+scopeHeight+26,bottom=90;
    const aw=Math.max(150,width-left-right),ah=Math.max(180,height-top-bottom);
    const scale=Math.min(aw/880,ah/750)*s.zoom;
    return {width,height,scale,x:left+aw/2-s.center[0]*scale,y:top+ah/2-s.center[1]*scale};
  }
  function draw() {
    if(!data)return;
    $('point-tooltip').hidden=true;
    transform=projection();const t=transform,dpr=Math.min(devicePixelRatio||1,2);
    drawCadastral(t,dpr);
    canvas.width=Math.round(t.width*dpr);canvas.height=Math.round(t.height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,t.width,t.height);
    $('point-background').setAttribute('viewBox',`0 0 ${t.width} ${t.height}`);
    $('map-world').setAttribute('transform',`translate(${t.x},${t.y}) scale(${t.scale})`);
    buckets=new Map();
    if(s.view==='building')drawBuildings(t,dpr);else drawGrid(t,dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    for(const i of visible) {
      const p=data.points[i],x=p[0]*t.scale+t.x,y=p[1]*t.scale+t.y;
      if(x<0||x>t.width||y<0||y>t.height)continue;
      const key=Math.floor(x/12)+','+Math.floor(y/12);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push([i,x,y]);
    }
    ctx.globalAlpha=1;
    if(s.view==='building'&&s.selected!==null) {
      const p=data.points[s.selected],x=p[0]*t.scale+t.x,y=p[1]*t.scale+t.y;
      ctx.strokeStyle='#191919';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(x,y,6,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#ce4e0b';ctx.beginPath();ctx.arc(x,y,2.5,0,Math.PI*2);ctx.fill();
    }
    $('point-zoom-out').disabled=s.zoom<=1;$('point-zoom-in').disabled=s.zoom>=12;
  }
  function drawBuildings(t,dpr){
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalAlpha=.9;
    const radius=Math.min(3.6,1.6+Math.log2(s.zoom)*.6);
    for(const item of buildingPaint){
      const x=item.x*t.scale+t.x,y=item.y*t.scale+t.y;
      if(x<0||x>t.width||y<0||y>t.height)continue;
      ctx.fillStyle=!item.observed?'#bbb6ad':s.metric==='events'?(item.events===0?'#d3cec3':item.events===1?'#e88646':item.events===2?'#c44c10':'#7e2905'):viewMath.rateColor(item.rate,s.adjusted);
      ctx.beginPath();ctx.arc(x,y,radius,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;canvas.dataset.geometry='building-points';canvas.dataset.featureCount=buildingPaint.length;
  }
  function drawGrid(t,dpr){
    const focus=new Set(visible.map(i=>data.points[i][11]));ctx.setTransform(dpr*t.scale,0,0,dpr*t.scale,dpr*t.x,dpr*t.y);
    const recordMap=gridByYear.get(s.year);let count=0;
    map.cells.forEach((cell,id)=>{
      const r=recordMap.get(id), prediction=forecasting?predictionCells()[id]:null;
      if(forecasting ? !prediction : !r&&s.metric!=='repeat')return;count++;
      const n=repeats[s.adjusted?1:0].get(id)||0;
      ctx.fillStyle=forecasting?(prediction.hotspot?'#c44c10':'#d9d3c7'):s.metric==='repeat'?(n===0?'#d9d3c7':n<2?'#f1b086':n<4?'#e47635':n<6?'#ba470e':'#792604'):viewMath.hotspotColor(r[s.adjusted?9:8]);
      ctx.globalAlpha=forecasting||focus.has(id)?.88:.2;ctx.fillRect(cell.x,cell.y,map.cellSize,map.cellSize);
      ctx.strokeStyle='#faf9f6';ctx.lineWidth=.35/t.scale;ctx.strokeRect(cell.x,cell.y,map.cellSize,map.cellSize);
    });
    if(forecasting)drawForecastZones(t.scale);
    ctx.globalAlpha=1;
    if(s.cell!==null){const cell=map.cells[s.cell];ctx.strokeStyle='#191919';ctx.lineWidth=2/t.scale;ctx.strokeRect(cell.x,cell.y,map.cellSize,map.cellSize);}
    canvas.dataset.geometry='100m-grid';canvas.dataset.featureCount=count;
  }
  function drawForecastZones(scale){
    const date=designationScenario==='prior'?'2025-12-31':'2026-11-29';
    const zones=map.legalZones.filter(z=>zoneStatus(z,date)==='current');
    const sillim=map.zones.find(z=>z.name==='신림10구역');
    if(designationScenario==='sillim10' && sillim)zones.push(sillim);
    ctx.save();ctx.globalAlpha=1;ctx.lineJoin='round';ctx.strokeStyle='#573476';
    ctx.lineWidth=2/scale;
    for(const zone of zones){
      ctx.setLineDash(zone===sillim?[5/scale,3/scale]:[]);
      ctx.stroke(new Path2D(zone.path));
    }
    ctx.setLineDash([]);ctx.font=`bold ${12/scale}px sans-serif`;
    ctx.textAlign='center';ctx.textBaseline='middle';
    const placed=[];
    for(const zone of zones){
      const [x,y]=zone.label||polygonLabel(zone.path);
      const name=/^(신림|봉천)[0-9-]+$/.test(zone.name)?zone.name+'구역':zone.name;
      const half=ctx.measureText(name).width/2+2/scale,step=15/scale;
      let labelY=y;
      for(let offset=0;placed.some(p=>Math.abs(p.x-x)<p.half+half && Math.abs(p.y-labelY)<step);offset++){
        labelY=y+(offset%2===0?-1:1)*(Math.floor(offset/2)+1)*step;
      }
      placed.push({x,y:labelY,half});
      if(labelY!==y){
        ctx.strokeStyle='#573476';ctx.lineWidth=1/scale;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,labelY);ctx.stroke();
      }
      ctx.strokeStyle='#fff';ctx.lineWidth=3/scale;ctx.strokeText(name,x,labelY);
      ctx.fillStyle='#47265b';ctx.fillText(name,x,labelY);
    }
    ctx.restore();
  }
  function cellAtWorld(x,y){return map.cells.findIndex(c=>x>=c.x&&x<c.x+map.cellSize&&y>=c.y&&y<c.y+map.cellSize);}
  function selectCell(id){s.cell=id;s.selected=null;summaryOpen=true;if(innerWidth<850)filtersOpen=false;togglePanels();renderSelected();renderCell();$('journey-results').scrollTop=0;draw();}
  function drawCadastral(t,dpr){
    if(!baseContext)return;
    const key=[t.width,t.height,t.scale,t.x,t.y,dpr,baseLayers.parcels,baseLayers.roads].join('|');
    if(key===lastBaseKey)return;lastBaseKey=key;
    baseCanvas.width=Math.round(t.width*dpr);baseCanvas.height=Math.round(t.height*dpr);
    baseContext.setTransform(dpr*t.scale,0,0,dpr*t.scale,dpr*t.x,dpr*t.y);
    if(!basemap)return;
    const extent=[-t.x/t.scale,-t.y/t.scale,(t.width-t.x)/t.scale,(t.height-t.y)/t.scale];
    function paint(layer,fill,stroke,width,alpha){
      baseContext.fillStyle=fill;baseContext.strokeStyle=stroke;baseContext.lineWidth=width/t.scale;baseContext.globalAlpha=alpha;
      for(const chunk of layer.chunks){
        const b=chunk.bounds;if(b[2]<extent[0]||b[0]>extent[2]||b[3]<extent[1]||b[1]>extent[3])continue;
        if(!chunk.drawable)chunk.drawable=new Path2D(chunk.path);
        if(fill)baseContext.fill(chunk.drawable,'evenodd');
        baseContext.stroke(chunk.drawable);
      }
    }
    if(baseLayers.parcels)paint(basemap.parcels,null,'#a9a297',s.zoom>=3?.5:.3,s.zoom>=3?.64:.48);
    if(baseLayers.roads)paint(basemap.roads,'#e9e5dc','#8d877d',s.zoom>=3?.75:.55,.86);
    baseContext.globalAlpha=1;
  }
  function setView(view,metric){
    leaveForecast();stop();if(s.step!=='cases'){if(view==='hotspot')s.step='hotspot';else if(s.step==='hotspot')s.step='distribution';}
    else s.adjusted=view==='hotspot';
    s.view=view;s.metric=metric||(view==='building'?'rate':'hotspot');s.selected=null;s.cell=null;
    s.guide=view==='hotspot'?'hotspot':s.compare;render();
  }
  function goStep(id,options={}){
    if(!journeyModule.journeySteps.some(step=>step.id===id))return;
    leaveForecast();stop();if(s.step==='hotspot'){hotspotPreference.metric=s.metric;hotspotPreference.adjusted=s.adjusted;}
    const first=!visitedSteps.has(id);visitedSteps.add(id);s.step=id;s.selected=null;s.cell=null;
    if(id!=='cases'){s.caseId=null;s.caseOnly=false;$('case-only').checked=false;}
    s.view=journeyModule.journeyView(id,options.view||s.view);
    if(id==='hotspot'){s.metric=hotspotPreference.metric;s.adjusted=hotspotPreference.adjusted;s.guide='hotspot';}
    else if(id!=='cases'){
      s.metric='rate';s.adjusted=false;s.guide=id==='distribution'?'rate':id==='renewal'?'state':s.compare;
      if(id==='renewal'&&first){s.zones='history';$('zone-layer-mode').value='history';}
      if(id==='location'&&first){s.compare='mix';s.edges=[0,.25,.5,.75];s.mixRadius=500;s.guide='mix';$('compare-variable').value='mix';$('compare-edges').value=s.edges.join(',');$('mix-radius').value='500';}
    }
    if(id==='cases'){
      if(options.autoCase!==false&&!s.caseId){chooseCase(data.cases.find(item=>item.group!==undefined)?.id||data.cases[0].id);return;}
      s.metric=s.view==='hotspot'?'hotspot':'rate';s.adjusted=s.view==='hotspot';s.guide=s.view==='hotspot'?'hotspot':s.compare;
    }
    filtersOpen=true;summaryOpen=innerWidth>850;togglePanels();render();
  }
  function syncMetricOptions(){
    const select=$('point-metric');if(select.dataset.view===s.view)return;
    select.dataset.view=s.view;select.innerHTML=s.view==='hotspot'?'<option value="hotspot">연도별 핫스팟</option><option value="repeat">11년 반복 핫스팟</option>':'<option value="rate">집별 이전 비율</option><option value="events">집별 이전 횟수</option>';
  }
  function renderJourney(){
    if(!journeyUI)return;
    const raw=grid.summaries.find(item=>item.year===s.year&&!item.adjusted),adjusted=grid.summaries.find(item=>item.year===s.year&&item.adjusted),current=s.adjusted?adjusted:raw;
    const persistent=repeats.map(list=>[...list.values()].filter(n=>n>=4).length),period=s.metric==='repeat';
    $('journey-hotspot-results').innerHTML=`<h3>${period?'2015–2025 반복 집중':s.year+'년 원본 핫스팟'}</h3><div class="hotspot-kpi-grid"><div><b>${fmt(period?persistent[s.adjusted?1:0]:current?.hotspots,0)}</b><span>${period?'4개 연도 이상 반복 격자':'95% 핫스팟 격자'}</span></div><div><b>${fmt(period?map.cells.length:current?.cells,0)}</b><span>${period?'전체 기간 분석 격자':'해당 연도 적격 격자'}</span></div><div><b>${fmt(current?.moran,3)}</b><span>${s.year}년 Moran’s I</span></div><div><b>${s.adjusted?'조정 후':'조정 전'}</b><span>현재 지도에 표시한 원본 결과</span></div></div><h4>같은 원본의 조정 전·후</h4><table><thead><tr><th>지표</th><th>조정 전</th><th>조정 후</th></tr></thead><tbody><tr><th>${s.year}년 핫스팟</th><td>${fmt(raw?.hotspots,0)}</td><td>${fmt(adjusted?.hotspots,0)}</td></tr><tr><th>4년 이상 반복</th><td>${persistent[0]}</td><td>${persistent[1]}</td></tr><tr><th>${s.year}년 Moran’s I</th><td>${fmt(raw?.moran,3)}</td><td>${fmt(adjusted?.moran,3)}</td></tr></tbody></table><p class="micro">유형·입지 조건은 대상 위치만 강조합니다. Gi*·Moran’s I·반복 횟수는 기존 전체표본 결과입니다. 반복은 11년 중 해당 연도 수이며 연속 연수와 다릅니다.</p>`;
    const filterLabels=Object.entries(s.ranges).map(([key,limits])=>`${definitions[key].label}${key==='mix'?'('+s.mixRadius+'m)':''} ${limits[0]??'제한 없음'}~${limits[1]??'제한 없음'} ${definitions[key].unit}`);
    if(s.road!=='all')filterLabels.push('도로접면 '+(data.dictionaries.roads[+s.road]||'미상'));if(s.slope!=='all')filterLabels.push('경사 '+(data.dictionaries.slopes[+s.slope]||'미상'));
    if(s.zone!=='all')filterLabels.push(map.legalZones[+s.zone].name);if(s.legal!=='all')filterLabels.push(pointState([0,0,0,0,0,+s.legal]));if(s.category!=='all')filterLabels.push(data.dictionaries.categories[+s.category]||'정비범주 미상');if(s.caseOnly&&s.caseId)filterLabels.push('선택 사례의 위치만');
    journeyUI.update({step:s.step,view:s.view,metric:s.metric,adjusted:s.adjusted,caseId:s.caseId,year:s.year,kinds:[...s.kinds].map(i=>data.dictionaries.kinds[i].replace('주택','')).join('·')||'유형 선택 없음',scope:scopeLabel(),houseCount:fmt(total(visible).count,0),filters:filterLabels.join(' · ')});
  }
  function explainForecastCell(row,id){
    const local=forecast.cellContext[id],ref=forecast.contextReference;
    const sentences=[];
    if(designationScenario==='sillim10' && local.sillim){
      sentences.push(`신림10구역 후보지 안에 분석 주택이 있는 ${local.sillim}필지는 이번 예측에서 정비구역으로 지정된다고 가정했습니다.`);
    }else if(designationScenario!=='prior' && local.new){
      sentences.push(`이 격자의 ${row.parcels}필지 중 ${local.new}필지에 있는 분석 주택이 2026년에 새로 지정된 정비구역에 들어갑니다.`);
    }else if(row.active){
      sentences.push(`이 격자의 ${row.parcels}필지 중 ${row.active}필지에 이미 정비구역으로 지정된 곳의 주택이 있습니다.`);
    }
    if(local.ageKnown && local.old/local.ageKnown>=Math.max(0.5,ref.oldShare)){
      sentences.push(`건축연도를 확인한 주택 ${local.ageKnown}동 중 ${local.old}동이 지어진 지 30년 이상 된 건물입니다.`);
    }
    if(local.mix!==null && local.mix>ref.mixUpper){
      sentences.push('집 주변 50m에는 여러 용도의 건물이 섞여 있어, 이 격자의 대표 용도혼합도가 관악구 분석 주택의 상위 25% 수준입니다.');
    }
    if(local.price!==null){
      const price=fmt(local.price,0),reference=fmt(ref.price,0);
      const comparison=price===reference?'과 비슷한 수준':local.price>ref.price?'보다 높은 수준':'보다 낮은 수준';
      const delta=row.sensitivity['공시지가'];
      const ending=Math.abs(delta)>=0.05?`${comparison}이며, 이곳의 지가를 적용한 모형은 이전 가능성을 더 ${delta>0?'높게':'낮게'} 봤습니다`:`${comparison}입니다`;
      sentences.push(`이곳의 대표 공시지가는 ㎡당 ${price}만원으로 관악구 분석 필지의 중앙값(${reference}만원)${ending}.`);
    }
    sentences.push(row.priorEvents?`지난해에는 이 격자 ${row.parcels}필지 중 ${row.priorEvents}필지에서 실제로 소유권이 바뀌었습니다.`:'지난해 이 격자의 분석 주택에서는 소유권 이전이 기록되지 않았습니다.');
    sentences.push(`올해 모형이 추정한 필지당 평균 이전 확률은 ${fmt(100*row.expected/row.parcels,1)}%입니다.`);
    return '<h4>이 격자의 특징</h4>'+sentences.slice(0,2).map(text=>`<p>${text}</p>`).join('');
  }
  function renderCell(){
    const box=$('selected-cell-info');box.hidden=s.view!=='hotspot'||s.cell===null;if(box.hidden)return;
    const r=gridByYear.get(s.year).get(s.cell),cell=map.cells[s.cell],n=visible.filter(i=>data.points[i][11]===s.cell&&sourceRow(i)[0]>0).length;
    if(forecasting){
      const prediction=predictionCells()[s.cell];
      box.innerHTML=`<h3>100m 격자 #${s.cell+1} · 2026 예측</h3><p>${prediction?esc(prediction.dong)+' · '+(prediction.hotspot?'예측 핫스팟':'상위 10% 밖'):'예측 대상 필지 없음'}</p>${prediction?`<dl><div><dt>예상 이전 필지</dt><dd>${fmt(prediction.expected,1)}필지</dd></div><div><dt>분석 대상</dt><dd>${fmt(prediction.parcels,0)}필지</dd></div></dl>`:''}`;
      if(prediction)box.insertAdjacentHTML('beforeend',explainForecastCell(prediction,s.cell));
      return;
    }
    const z=r?.[s.adjusted?9:8],repeated=repeats[s.adjusted?1:0].get(s.cell)||0;
    box.innerHTML=`<h3>100m 격자 #${String(s.cell+1).padStart(3,'0')}</h3><p>${s.year}년 · ${s.adjusted?'정비 조건 조정 후':'조정 전'} · ${!r?'그해 Gi* 판정 없음':z>=1.96?'핫스팟':z<=-1.96?'콜드스팟':'유의한 군집 미확인'}</p>${r?`<dl><div><dt>원본 관측 건물-연</dt><dd>${fmt(r[4],2)}</dd></div><div><dt>원본 실제 이전 비율</dt><dd>${fmt(100*r[5]/r[4])}%</dd></div><div><dt>원본 조정 후 초과 비율</dt><dd>${fmt(100*(r[5]-r[7])/r[4])}%p</dd></div><div><dt>Gi* z</dt><dd>${fmt(z,3)}</dd></div><div><dt>11년 중 반복 핫스팟</dt><dd>${repeated}개 연도</dd></div></dl>`:'<p>관측량 기준을 통과하지 않은 해는 0으로 표시하지 않습니다.</p>'}<p class="micro">현재 입지·유형·정비 범위에 맞는 집 ${fmt(n,0)}동. 위 Gi*와 격자 수치는 원본 전체표본 결과이며 필터 후 재계산한 값이 아닙니다.</p><button type="button" id="inspect-cell-buildings">이 격자의 집 살펴보기 ↗</button>`;
    $('clear-point').hidden=false;
    if(!r)box.querySelector('p').insertAdjacentHTML('afterend',`<p>2015~2025년 중 핫스팟 ${repeated}개 연도</p>`);
    $('inspect-cell-buildings').addEventListener('click',()=>{s.center=[cell.x+5,cell.y+5];s.zoom=8;goStep('cases',{view:'building',autoCase:false});});
  }
  function renderMapReading(){
    document.querySelectorAll('[data-map-view]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.mapView===s.view));
    $('map-view-question').textContent=s.view==='building'?'어디에서 소유권 이전이 많았나?':s.adjusted?'정비 조건을 맞춘 뒤에도 집중이 남는가?':'이전이 주변과 함께 집중된 곳은 어디인가?';
    $('point-scale').textContent=s.view==='building'?'한 점=집 한 동 · 다세대는 건물 안 호별 기록 합산':'100m 격자 · Gi* 이웃 250m · 원본 결과';
    canvas.setAttribute('aria-label',s.view==='building'?'관악구 집별 소유권 이전 지도. 한 점은 건물 한 동입니다. 점을 클릭하거나 방향키와 Enter로 집을 선택하세요.':'관악구 100m 격자 핫스팟 지도. 격자를 클릭하거나 방향키와 Enter로 원본 결과를 확인하세요.');
    if(s.view==='building'){
      $('map-reading').innerHTML=`<h3>집별 ${s.metric==='events'?'이전 횟수':s.adjusted?'초과 이전 비율':'실제 이전 비율'}</h3><p>현재 조건의 집 ${fmt(buildingPaint.length,0)}동을 각각 표시합니다. 한 점은 건물 한 동이며, 같은 필지의 여러 건물도 개별 값으로 표시합니다.</p><p class="micro">집을 클릭해 이전·혼합도·입지 값을 확인합니다. 다세대의 호별 기록은 해당 건물 안에서 합산하며, 필지·도로 경계는 배경으로만 사용합니다.</p>`;
    }else{
      const record=grid.summaries.find(row=>row.year===s.year&&row.adjusted===s.adjusted);
      $('map-reading').innerHTML=`<h3>100m · ${s.metric==='repeat'?'11년 반복 핫스팟':'연도별 핫스팟'}</h3><p>${s.year}년 원본 적격 격자 ${fmt(record?.cells,0)}개 · 핫스팟 ${fmt(record?.hotspots,0)}개 · Moran’s I ${fmt(record?.moran,3)}</p><p class="micro">입지·유형·정비 범위는 해당 주택이 있는 격자를 진하게 강조합니다. 원본 Gi*와 반복 연수는 그대로이며, 범위 제외와 정비 조건 조정은 서로 다른 작업입니다.</p>`;
      if(s.metric==='repeat')$('map-reading').querySelector('p').textContent=`2015~2025년 · 4개 연도 이상 반복 핫스팟 ${[...repeats[s.adjusted?1:0].values()].filter(n=>n>=4).length}격자 · 연도 선택은 강조할 주택에 적용합니다.`;
    }
  }
  function legend() {
    let items;
    if(s.metric==='rate')items=s.adjusted?[['#aaa49a','평균보다 적음'],['#edc3a7','0~5%p'],['#de742f','5~50%p'],['#a73a09','50%p 이상']]:[['#d3cec3','이전 없음'],['#eeb897','0~10%'],['#df7b3c','10~50%'],['#b3410b','50% 이상']];
    else if(s.metric==='hotspot')items=[['#d9d3c7','유의하지 않음'],['#6f6a62','콜드스팟 95%'],['#e86721','핫스팟 95%'],['#8d2c05','99%']];
    else if(s.metric==='repeat')items=[['#d9d3c7','0년'],['#f1b086','1년'],['#e47635','2~3년'],['#ba470e','4~5년'],['#792604','6년 이상']];
    else if(s.metric==='events')items=[['#d3cec3','0건'],['#e88646','1건'],['#c44c10','2건'],['#7e2905','3건 이상']];
    else if(s.metric==='state')items=[['#ce4e0b','지정 중'],['#5f5a52','해제 후'],['#b6afa3','경계 미확인'],['#d5cfc4','지정 전·이력 없음']];
    else {const d=definitions[s.metric];items=d.edges.map((edge,i)=>[['#efc9ae','#e89760','#ce5c1b','#8d3007','#642005'][Math.min(i,4)],i===d.edges.length-1?`${fmt(edge,edge<1?2:0)}+ ${d.unit}`:`${fmt(edge,edge<1?2:0)}~${fmt(d.edges[i+1],d.edges[i+1]<1?2:0)} ${d.unit}`]);}
    items.push(['#e1ddd4',s.view==='building'?'회색 점=관측 불가 · 조건 밖의 집은 숨김':'옅은 격자=현재 조건의 집 없음']);
    if(s.view==='hotspot')items.push(['#faf9f6','빈 칸=그해 Gi* 판정 없음']);
    $('point-legend').innerHTML=items.map(([c,label])=>`<span><i style="background:${c}" aria-hidden="true"></i>${label}</span>`).join('');
  }
  function chartBins(indices,options={}) {
    const edges=options.edges||s.edges,variable=options.variable||s.compare,radius=options.radius||s.mixRadius;
    const bins=edges.map((edge,i)=>({low:edge,high:edges[i+1]??Infinity,selected:[],baseline:[]}));
    function place(index,list) {
      const row=sourceRow(index);if(!(row[0]>0))return;
      const v=value(variable,data.points[index],row,s.year,radius);if(v===null||!Number.isFinite(v))return;
      const bin=bins.find(b=>v>=b.low&&v<b.high);if(bin)bin[list].push(index);
    }
    for(const i of options.baseline||scopeObserved())place(i,'baseline');for(const i of indices)place(i,'selected');
    return bins.map(bin=>({...bin,selected:total(bin.selected),baseline:total(bin.baseline),label:Number.isFinite(bin.high)?`${fmt(bin.low,bin.low<1&&bin.low>0?2:0)}~${fmt(bin.high,bin.high<1?2:0)}`:`${fmt(bin.low,bin.low<1&&bin.low>0?2:0)} 이상`}));
  }
  function relationshipBins(options={}){return chartBins(comparisonGroups.outside,{...options,baseline:comparisonGroups.inside});}
  function binSvg(bins,sharedRange=null) {
    const numbers=bins.flatMap(b=>[b.selected.rate,b.baseline.rate]).filter(Number.isFinite);
    if(!numbers.length)return '<p class="micro">설정한 구간에 관측 가능한 자료가 없습니다.</p>';
    const lo=sharedRange?sharedRange[0]:Math.min(0,...numbers),hi=sharedRange?sharedRange[1]:Math.max(1,...numbers),scale=150/(hi-lo),x=v=>76+(v-lo)*scale;
    const height=bins.length*43+23;
    let svg=`<svg viewBox="0 0 267 ${height}" role="img" aria-label="동일 유형·입지 필터의 구역 밖과 구역 안 이전 비율 비교. 주황은 밖, 회색은 안입니다."><path d="M${x(0)},5V${height-18}" stroke="#c5beb1" stroke-width=".7"/>`;
    bins.forEach((bin,i)=>{
      const y=12+i*43;svg+=`<text x="0" y="${y+5}" font-size="9" fill="#46443f">${bin.label}</text><text x="0" y="${y+20}" font-size="8" fill="#888176">n=${fmt(bin.selected.count,0)}/${fmt(bin.baseline.count,0)}</text>`;
      for(const [group,color,offset,h] of [[bin.baseline,'#b9b5ad',-3,5],[bin.selected,'#ce4e0b',5,7]])if(Number.isFinite(group.rate))svg+=`<rect x="${Math.min(x(0),x(group.rate))}" y="${y+offset}" width="${Math.max(1,Math.abs(x(group.rate)-x(0)))}" height="${h}" fill="${color}"/>`;
      svg+=`<text x="263" y="${y+1}" font-size="9" fill="#77736d" text-anchor="end">${fmt(bin.baseline.rate,1)}</text><text x="263" y="${y+16}" font-size="9" fill="#ce4e0b" text-anchor="end">${fmt(bin.selected.rate,1)}</text>`;
    });return svg+'</svg>';
  }
  function trendSvg(values) {
    const valid=values.filter(v=>Number.isFinite(v.value));if(!valid.length)return '<p class="micro">관측 가능한 해가 없습니다.</p>';
    const lo=Math.min(0,...valid.map(v=>v.value)),hi=Math.max(1,...valid.map(v=>v.value));
    const x=y=>28+(y-2015)*21.3,y=v=>100-(v-lo)/(hi-lo||1)*77;
    let path='',segment=false;for(const v of values){if(!Number.isFinite(v.value)){segment=false;continue;}path+=(segment?'L':'M')+x(v.year)+','+y(v.value);segment=true;}
    return `<svg viewBox="0 0 267 128" role="img" aria-label="2015~2025년 현재 조건의 이전 비율 추이"><g fill="#847e73" font-size="8"><text x="0" y="25">${fmt(hi,1)}</text><text x="0" y="101">${fmt(lo,1)}</text><text x="27" y="121">2015</text><text x="128" y="121">2020</text><text x="224" y="121">2025</text></g><path d="M28,23H242M28,100H242" stroke="#ddd6c9" fill="none"/><path d="${path}" fill="none" stroke="#ce4e0b" stroke-width="1.7"/>${valid.map(v=>`<circle cx="${x(v.year)}" cy="${y(v.value)}" r="${v.year===s.year?3.5:1.8}" fill="${v.year===s.year?'#191919':'#ce4e0b'}"><title>${v.year}: ${fmt(v.value)}${s.adjusted?'%p':'%'}</title></circle>`).join('')}</svg>`;
  }
  function renderSelected() {
    const box=$('selected-point-info');$('clear-point').hidden=s.selected===null;
    if(s.view==='hotspot'){box.hidden=true;$('clear-point').hidden=s.cell===null;return;}
    if(s.selected===null){box.hidden=true;return;}
    const index=s.selected,p=data.points[index],r=sourceRow(index),zone=map.legalZones[r[6]],actual=rate(r,false);
    const neighbors=visible.filter(i=>Math.hypot(data.points[i][0]-p[0],data.points[i][1]-p[1])*transform.scale<=6);
    if(!neighbors.includes(index))neighbors.unshift(index);
    box.hidden=false;box.className='selected-point-info building-inspector';box.dataset.building=String(index);
    box.innerHTML=`<h3>집 #${String(index+1).padStart(5,'0')} · ${esc(data.dictionaries.kinds[p[2]])}</h3><p class="micro">${s.year}년 · 건물 한 동 기준입니다. 다세대는 이 건물 안의 호별 기록을 합산합니다.</p><dl class="mix-value-pair"><div><dt>50m 혼합도</dt><dd>${fmt(r[9],4)}</dd></div><div><dt>500m 혼합도</dt><dd>${fmt(r[11],4)}</dd></div></dl><p>이전 <b>${fmt(r[2],0)}건</b> · 실제 비율 ${actual===null?'—':fmt(actual)+'%'}${s.adjusted?` · 초과 ${fmt(rate(r,true))}%p`:''}</p><p>이전 건물 몫 ${fmt(r[1],3)} / 관측 ${fmt(r[0],3)}건물-연 · 분석 대상 ${fmt(p[10],0)}호</p><p>${matched.has(index)?'현재 조건에 포함':'현재 조건 밖'} · ${pointState(r)}</p><p>100m 반경 혼합도 ${fmt(r[10],4)} · 건축연령 ${fmt(value('age',p,r),0)}년 · 연면적 ${fmt(p[4],1)}㎡</p><p>지가 ${fmt(r[7],0)}만원/㎡ · 역 보행 ${fmt(r[8],0)}m</p><p>공원 보행 ${fmt(p[6],0)}m · 도림천 보행 ${fmt(p[7],0)}m</p><p>도로접면 ${esc(data.dictionaries.roads[p[8]]||'미상')} · 경사 ${esc(data.dictionaries.slopes[p[9]]||'미상')}</p>${zone?`<p>${esc(zone.name)} · 지정 ${zone.start||'미확인'}${zone.end?' · 해제 '+zone.end:''}</p>`:''}<button type="button" id="selected-point-trend-button">이 집의 연도별 변화 보기</button>${neighbors.length>1?`<details class="nearby-buildings"><summary>겹치거나 가까운 집 ${neighbors.length}동 · 개별 선택</summary><div>${neighbors.map(i=>`<button type="button" data-building-select="${i}" aria-pressed="${i===index}">집 #${String(i+1).padStart(5,'0')} · ${esc(data.dictionaries.kinds[data.points[i][2]])}</button>`).join('')}</div></details>`:''}`;
    box.querySelectorAll('[data-building-select]').forEach(button=>button.addEventListener('click',()=>selectPoint(+button.dataset.buildingSelect)));
    $('selected-point-trend-button').addEventListener('click',()=>{
      const index=s.selected;$('point-trend-title').textContent='선택 건물의 연도별 이전 비율';
      $('point-trend').innerHTML=trendSvg(years.map(year=>({year,value:rate(sourceRow(index,year))})));
      $('point-trend-note').textContent='다세대는 해당 건물의 호를 합산한 비율입니다. 미관측 연도는 선을 잇지 않습니다.';
    });
  }
  function renderCase() {
    const item=data.cases.find(c=>c.id===s.caseId),box=$('case-detail');
    document.querySelectorAll('[data-case]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.case===s.caseId));
    if(!item){box.hidden=true;return;}box.hidden=false;
    box.innerHTML=`<span class="eyebrow">HOTSPOT FIELD NOTES</span><h3>${esc(item.title)}<br>${esc(item.headline)}</h3><h4>기존 분석에서 확인한 패턴</h4><p class="evidence">${esc(item.evidence)}</p><h4>정성적 해석</h4><p>${esc(item.text)}</p><p class="case-year-message">${item.years.includes(s.year)?'선택연도는 이 사례의 분석 대상 해입니다.':'선택연도는 아래 근거 연도에 포함되지 않습니다.'}</p><div class="case-years">${item.years.map(year=>`<button type="button" data-case-year="${year}" aria-pressed="${year===s.year}">${year}</button>`).join('')}</div><p class="case-confidence">${esc(item.confidence)}. 입지 조건으로 골라진 일부 집이 기존 사례 전체를 대표하는 것은 아닙니다.</p>${(item.sources||[]).map(source=>`<a href="${esc(source.url)}" target="_blank" rel="noopener">${esc(source.title)} ↗</a>`).join('')}<button type="button" data-figure="${item.figure}">근거 그림 ${item.figure} 확대 ↗</button>`;
    box.querySelectorAll('[data-case-year]').forEach(b=>b.addEventListener('click',()=>{stop();s.year=+b.dataset.caseYear;render();}));
  }
  function renderScopeComparison(){
    $('renewal-basis').value=s.scopeBasis;
    $('renewal-scope-definition').textContent=scopeDefinitions[s.scopeBasis].definition;
    document.querySelectorAll('[data-renewal-scope]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.renewalScope===s.scope));
    $('point-summary-title').textContent=scopeLabel()+' · 현재 조건';
    const groups={all:[],outside:[],inside:[],unknown:[]};
    for(let i=0;i<data.points.length;i++){
      if(!matches(i,s.year,false)||!(sourceRow(i)[0]>0))continue;
      groups.all.push(i);groups[['outside','inside','unknown'][renewal.classify(i,s.year,s.scopeBasis)]].push(i);
    }
    comparisonGroups=groups;
    const stats=Object.fromEntries(Object.entries(groups).map(([key,indices])=>[key,total(indices)]));
    const max=Math.max(1,...Object.values(stats).map(stat=>stat.actual||0));
    const ratio=stats.outside.actual>0&&stats.inside.actual!==null?stats.inside.actual/stats.outside.actual:null;
    $('scope-comparison').innerHTML=`<h3>같은 조건에서 범위 비교</h3><p class="micro">${s.year}년 · 유형·입지 조건 유지 · 실제 이전 비율</p>${['all','outside','inside'].map(key=>`<button type="button" class="scope-stat-row" data-scope-result="${key}" aria-pressed="${s.scope===key}"><span>${scopeLabel(key)}<small>${fmt(stats[key].count,0)}동</small></span><i aria-hidden="true" style="width:${Math.max(0,(stats[key].actual||0)/max*38)}%"></i><b>${stats[key].actual===null?'—':fmt(stats[key].actual)+'%'}</b></button>`).join('')}${ratio===null?'':`<p class="scope-ratio">같은 조건에서 안의 실제 비율은 밖의 ${fmt(ratio)}배</p>`}${stats.unknown.count?`<p class="micro">판정 미확인 ${fmt(stats.unknown.count,0)}동은 전체에 포함하고 안·밖에서는 제외합니다.</p>`:''}<p class="micro">범위 제외는 분석 대상을 고르는 것이고, ‘정비 조정 후’는 기존 기대값을 뺀 지표입니다.</p>`;
    const labels=[...data.dictionaries.states,'자료 미상'];
    $('legal-history-table').innerHTML='<table><thead><tr><th>연말 상태</th><th>건물 수</th><th>실제 비율</th></tr></thead><tbody>'+labels.map((label,state)=>{const stat=total(groups.all.filter(i=>sourceRow(i)[5]===(state===labels.length-1?-1:state)));return `<tr><th scope="row">${esc(label)}</th><td>${fmt(stat.count,0)}</td><td>${stat.actual===null?'—':fmt(stat.actual)+'%'}</td></tr>`;}).join('')+'</tbody></table>';
  }
  function summary() {
    const current=total(visible),baseline=total(scopeObserved());
    renderScopeComparison();
    $('point-count').textContent=fmt(current.count,0);$('point-rate').textContent=current.rate===null?'—':fmt(current.rate,2)+(s.adjusted?'%p':'%');
    $('point-rate-label').textContent=s.adjusted?'실제 − 기대 이전 비율':'건물 환산 이전 비율';
    $('point-rate-label').title='이전된 건물 몫 ÷ 관측 건물-연 × 100. 8호 다세대에서 2호가 이전되면 0.25동 분량이며, 같은 호의 연내 반복 이전은 한 번만 반영합니다.';
    const ratio=current.actual!==null&&baseline.actual>0?current.actual/baseline.actual:null;
    $('relationship-sentence').innerHTML=current.count?`${scopeLabel()} 전체 관측 집 ${fmt(baseline.actual)}%에 비해 현재 조건의 집은 ${fmt(current.actual)}%${ratio===null?'':` · <strong>${fmt(ratio)}배</strong>`}.<br><span class="micro">관측된 집단 차이이며 인과효과가 아닙니다.</span>`:'조건에 맞는 관측 집이 없습니다. 특정 정비구역 조건을 해제하거나 변수 범위·분석 범위를 넓혀보세요.';
    document.querySelector('#main-bin-section .chart-key').innerHTML=`<i></i>${scopeLabel('outside')} <i class="baseline-key"></i>${scopeLabel('inside')}`;
    $('point-stat-list').innerHTML=[['관측 건물-연',fmt(current.exposure,1)],['이전 건물 몫',fmt(current.share,2)],['실제 이전 횟수',fmt(current.events,0)+'건'],['기대 이전 비율',current.exposure?fmt(100*current.expected/current.exposure)+'%':'—']].map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('');
    const bins=relationshipBins(),d=definitions[s.compare];
    $('bin-chart-title').textContent=d.label+' 구간별 '+(s.adjusted?'초과 이전 비율':'이전 비율');
    $('bin-chart').innerHTML=binSvg(bins);$('bin-chart-note').textContent=`${s.year}년 · 같은 유형·입지 필터의 밖/안 비교 · 지도 범위와 별도로 두 집단을 표시 · 단위 ${d.unit}, ${s.adjusted?'%p':'%'} · n=밖/안 건물 수 · 구간 밖·결측 제외`;
    $('bin-table').innerHTML='<table><caption class="sr-only">동일 입지 구간별 정비구역 밖과 안 이전 비율</caption><thead><tr><th>구간</th><th>밖 n</th><th>밖 비율</th><th>안 n</th><th>안 비율</th></tr></thead><tbody>'+bins.map(b=>`<tr><th scope="row">${b.label}</th><td>${fmt(b.selected.count,0)}</td><td>${fmt(b.selected.rate)}</td><td>${fmt(b.baseline.count,0)}</td><td>${fmt(b.baseline.rate)}</td></tr>`).join('')+'</tbody></table>';
    const trend=years.map(year=>{const indices=[];for(let i=0;i<data.points.length;i++)if(matches(i,year))indices.push(i);return{year,value:total(indices,year).rate};});
    $('point-trend-title').textContent='같은 조건의 연도별 '+(s.adjusted?'초과 이전 비율':'이전 비율');$('point-trend').innerHTML=trendSvg(trend);
    $('point-trend-note').textContent=`${scopeLabel()} · 입지 구간·정비상태를 각 연도의 값에 다시 적용합니다. 같은 집을 고정한 패널 추이가 아닙니다.`;
    renderSelected();renderCell();renderMapReading();renderCase();renderRelationship();renderMixOverview();
  }
  function isMixView(){return s.compare==='mix'||s.guide==='mix';}
  function mixedBins(){
    const both=index=>{const r=sourceRow(index);return r[0]>0&&r[9]!==null&&r[11]!==null;};
    const common=comparisonGroups.outside.filter(both),baseline=comparisonGroups.inside.filter(both),edges=s.compare==='mix'?s.edges:definitions.mix.edges;
    const a=chartBins(common,{variable:'mix',radius:50,edges,baseline}),b=chartBins(common,{variable:'mix',radius:500,edges,baseline});
    const values=[...a,...b].flatMap(bin=>[bin.selected.rate,bin.baseline.rate]).filter(Number.isFinite);
    return {common,baseline,a,b,range:[Math.min(0,...values),Math.max(1,...values)]};
  }
  function renderMixOverview(){
    const on=s.step==='location'&&isMixView(),compare=s.step==='location'&&s.compare==='mix',box=$('mix-overview');box.hidden=!on;$('mix-dual-section').hidden=!compare;$('main-bin-section').hidden=compare;
    $('bin-table').closest('details').hidden=compare;
    if(!on)return;
    const types=mixEvidence.types.filter(item=>s.kinds.has(data.dictionaries.kinds.indexOf(item.kind)));
    box.innerHTML=`<h3>유형별로 50m·500m 함께 읽기</h3><div class="mix-kind-buttons" role="group" aria-label="혼합도 비교 주택 유형"><button type="button" data-mix-kind="all" aria-pressed="${s.kinds.size===data.dictionaries.kinds.length}">전체</button>${mixEvidence.types.map(item=>{const i=data.dictionaries.kinds.indexOf(item.kind);return `<button type="button" data-mix-kind="${i}" aria-pressed="${s.kinds.size===1&&s.kinds.has(i)}">${item.kind.replace('주택','')}</button>`;}).join('')}</div><p class="micro">기존 팀 회귀 · 2015~2025 통합 분석</p><table class="mix-evidence-table"><thead><tr><th scope="col">유형</th><th scope="col">50m</th><th scope="col">500m</th></tr></thead><tbody>${types.map(item=>`<tr><th scope="row">${item.kind.replace('주택','')}</th><td class="mix-${item['50'].direction}">${item['50'].label}</td><td class="mix-${item['500'].direction}">${item['500'].label}</td></tr>`).join('')}</tbody></table>${types.length?types.map(item=>`<p class="mix-type-description"><b>${item.kind.replace('주택','')}</b> ${item.description}</p>`).join(''):'<p>주택 유형을 선택해주세요.</p>'}<div class="mix-map-radius" role="group" aria-label="범위 필터에 적용할 혼합도 반경"><span>혼합도 필터 반경</span><button type="button" data-mix-radius="50" aria-pressed="${s.mixRadius===50}">50m</button><button type="button" data-mix-radius="500" aria-pressed="${s.mixRadius===500}">500m</button></div><p class="micro">${esc(mixEvidence.note)}</p><button type="button" data-figure="02" class="mix-source-button">회귀 결과 원본 02 ↗</button>`;
    box.insertAdjacentHTML('beforeend',`<p class="evidence-cohort-note">원본은 기존 통합 회귀의 표본입니다. ${scopeLabel()}만으로 회귀를 다시 추정하지 않았으며, 현재 범위의 차이는 아래 구간 집계에서 확인합니다.</p>`);
    if(!compare)return;
    const bins=mixedBins();$('mix-chart-50').innerHTML=binSvg(bins.a,bins.range);$('mix-chart-500').innerHTML=binSvg(bins.b,bins.range);
    document.querySelector('#mix-dual-section .chart-key').innerHTML=`<i></i>${scopeLabel('outside')} <i class="baseline-key"></i>${scopeLabel('inside')}`;
    $('mix-common-note').textContent=`${s.year}년 · 동일 유형·입지 필터에서 두 반경 값이 모두 있는 집: 밖 ${fmt(bins.common.length,0)}동 / 안 ${fmt(bins.baseline.length,0)}동. 각 집단은 50m·500m에서 같은 표본·구간·비율 축을 사용합니다. 지도 범위와 별도로 안·밖을 함께 비교합니다.${s.ranges.mix?' 혼합도 범위 조건은 '+s.mixRadius+'m 값에 적용됩니다.':''} 단위 ${s.adjusted?'%p':'%'}.`;
    $('mix-dual-table').innerHTML='<table><caption class="sr-only">공통 표본의 50m·500m 정비구역 안밖 비교</caption><thead><tr><th>반경</th><th>구간</th><th>밖 n</th><th>밖 비율</th><th>안 n</th><th>안 비율</th></tr></thead><tbody>'+[[50,bins.a],[500,bins.b]].flatMap(([radius,list])=>list.map(bin=>`<tr><th scope="row">${radius}m</th><td>${bin.label}</td><td>${fmt(bin.selected.count,0)}</td><td>${fmt(bin.selected.rate)}</td><td>${fmt(bin.baseline.count,0)}</td><td>${fmt(bin.baseline.rate)}</td></tr>`)).join('')+'</tbody></table>';
  }
  function renderRelationship(){
    const item=relationships.find(r=>r.id===activeRelationship),box=$('relationship-detail');
    $('relationship-preset').value=activeRelationship||'custom';
    $('indicator-focus').value=s.guide;
    $('relationship-caption').textContent=item?(relationshipCustomized?'기본조건 조정 중':`${item.evidenceType} · 기본조건 적용`):'지표별 분석 보기에서 근거를 읽고, 관계 보기는 관련 조건을 함께 설정합니다.';
    if(relationshipCustomized&&item)$('relationship-caption').textContent='기본 관계에서 조건을 직접 조정한 상태입니다.';
    const guide=indicatorEvidence[s.guide];box.hidden=!guide||s.guide==='mix'&&isMixView();if(box.hidden)return;
    const usePreset=item&&item.variable===s.guide;
    let current='';
    if(s.guide===s.compare&&s.compare!=='mix'){
      const bins=relationshipBins().filter(bin=>bin.selected.count>0||bin.baseline.count>0),a=bins[0];
      current=a?`${s.year}년 동일 필터 · ${a.label} 구간: 밖 ${fmt(a.selected.rate)}${s.adjusted?'%p':'%'} (${fmt(a.selected.count,0)}동), 안 ${fmt(a.baseline.rate)}${s.adjusted?'%p':'%'} (${fmt(a.baseline.count,0)}동). 다른 구간도 아래에서 함께 비교합니다.`:'현재 조건에 관측 가능한 구간이 없습니다.';
    }
    const cohortNote=guide.level.includes('미확인')?'현재 선택 집단의 탐색 지표입니다. 관계의 유의성은 검정하지 않았습니다.':guide.level.includes('회귀')?`원본 분석의 표본 범위는 유지됩니다. ${scopeLabel()}만으로 회귀를 다시 추정한 결과가 아닙니다.`:'기존 분석과 현재 선택 범위의 집계는 표본·기간·분모가 다를 수 있습니다.';
    box.innerHTML=`<p class="eyebrow">지표별 분석 근거 · ${esc(guide.level)}</p><h3>${esc(usePreset?item.title:guide.title)}</h3><h4>기존 자료에서 확인한 내용</h4><p>${esc(usePreset?item.finding:guide.finding)}</p><h4>${scopeLabel()}에서 함께 볼 것</h4><p>${esc(guide.read)}</p>${current?`<p class="indicator-current">${esc(current)}<small>현재 선택 집단의 기술통계 · 유의성 재검정 없음</small></p>`:''}<p class="evidence-cohort-note">${esc(cohortNote)}</p><p class="micro">${esc(usePreset?item.limit:guide.limit)}</p><div class="indicator-source-links">${guide.figures.map(id=>`<button type="button" data-figure="${id}">근거 ${id} ↗</button>`).join('')}<a href="#metrics">지표와 식 ↓</a></div>`;
  }
  function chooseRelationship(id){
    if(id==='custom'){activeRelationship=null;relationshipCustomized=false;renderRelationship();renderMixOverview();return;}
    const item=relationships.find(r=>r.id===id);if(!item)return;
    stop();document.querySelectorAll('.location-range-row input').forEach(input=>input.value='');
    for(const [key,limits]of Object.entries(item.ranges||{}))for(let i=0;i<2;i++)if(limits[i]!==null)$('range-'+key+'-'+(i?'max':'min')).value=limits[i];
    document.querySelectorAll('[data-kind]').forEach(input=>input.checked=item.kinds.includes(data.dictionaries.kinds[+input.dataset.kind]));
    for(const control of ['point-road','point-slope','point-legal-state','point-zone','point-category'])$(control).value='all';
    $('mix-radius').value=String(item.radius||100);$('compare-variable').value=item.variable;$('compare-edges').value=item.edges.join(',');$('observed-only').checked=true;$('case-only').checked=false;
    activeRelationship=id;relationshipCustomized=false;s.step='location';s.view='building';s.guide=item.variable;s.caseId=null;s.selected=null;s.cell=null;s.metric='rate';s.adjusted=!!item.adjusted;
    summaryOpen=true;if(innerWidth<850)filtersOpen=false;togglePanels();
    applyingRelationship=true;applyFilters();applyingRelationship=false;$('journey-results').scrollTop=0;
  }
  function countFilters() {
    return Object.keys(s.ranges).length+['road','slope','legal','zone','category'].filter(key=>s[key]!=='all').length+Number(s.scope!=='all')+Number(s.kinds.size!==data.dictionaries.kinds.length)+Number(s.caseOnly&&!!s.caseId);
  }
  function leaveForecast(){
    if(forecasting){forecasting=false;s.year=observationYear;s.cell=null;}
  }
  function renderForecast(){
    const cells=predictionCells().filter(Boolean), hot=cells.filter(c=>c.hotspot);
    $('point-summary-title').textContent='2026년 이전 집중 예측';
    $('journey-context').textContent='관악구 전체 · 2025년에 관측된 분석 주택 연결 필지';
    $('point-status').textContent='2026년 예측 · 격자를 선택하면 예상 이전 필지 수를 확인합니다.';
    $('point-scale').textContent='100m 격자 · 예상 이전 필지 수 기준';
    canvas.setAttribute('aria-label','2026년 예측 지도. 방향키로 격자별 예상 이전 필지 수를 확인하세요.');
    $('point-legend').innerHTML='<span><i style="background:#c44c10"></i>예측 핫스팟 · 상위 10%</span><span><i style="background:#d9d3c7"></i>그 밖의 예측 격자</span><span>빈 곳 · 격자 예측값 없음</span>';
    const top=predictionCells().map((c,id)=>({c,id})).filter(row=>row.c).sort((a,b)=>b.c.expected-a.c.expected).slice(0,5);
    const last=forecast.validation.at(-1);
    const check=designationScenario==='prior'?last.prior:last.scenario;
    $('journey-hotspot-results').innerHTML=`<h3>2026년 예상 이전 필지</h3><label for="forecast-scenario">정비구역 기준</label><select id="forecast-scenario"><option value="prior">2025년 말 정보만</option><option value="designation" ${designationScenario==='designation'?'selected':''}>2026년 신규 지정 반영</option><option value="sillim10" ${designationScenario==='sillim10'?'selected':''}>신규 지정 + 신림10구역 지정 가정</option></select><p>${designationScenario!=='prior'?'신림5·8(2월 26일), 신림6(5월 28일) 경계 내 관측 주택을 지정 상태로 가정했습니다. 지정 시점 이후의 정보를 활용한 조건부 추정입니다.':'직전 연말의 이전 이력·공시지가·주택 특성·정비상태를 사용합니다.'}</p>${designationScenario==='sillim10'?'<p>보라색 실선은 지정구역, 보라색 점선은 신림10구역입니다. 신속통합기획 대상지 경계 안의 관측 주택에도 지정 상태를 적용했습니다. 아래 과거 검증은 당시 실제 지정 이력 기준입니다.</p>':''}<p>각 필지에서 한 번 이상 이전이 기록될 확률을 더했습니다. 원본 100m 격자 ${cells.length}개 중 예상 이전 필지 수 상위 ${hot.length}개를 강조합니다. 격자에 연결되지 않은 ${fmt(forecast.unmapped,0)}필지는 아래 필지 지도에서 조회할 수 있습니다.</p>
      <h4>예상 이전 필지가 많은 격자</h4><table><thead><tr><th>대표 행정동 · 격자</th><th>예상 필지 수</th></tr></thead><tbody>${top.map(({c,id})=>`<tr><th><button type="button" data-forecast-cell="${id}">${esc(c.dong)} #${id+1} ↗</button></th><td>${fmt(c.expected,1)}</td></tr>`).join('')}</tbody></table>
      <h4>이 지도는 어떻게 예측했나요?</h4>
      <ol><li>필지마다 연결된 분석 주택에 다음 해 한 번이라도 이전이 기록되면 1, 관측했지만 이전이 없으면 0으로 셌습니다. 같은 해 여러 번 이전해도 한 필지입니다.</li>
      <li>과거 연도에서 전년 말 이전 이력·공시지가·정비상태·주택 유형·연령·역거리와 다음 해 결과를 짝지었습니다. 여러 결정나무를 순서대로 학습하는 모형으로 2025년 말 관측 필지의 2026년 확률을 구했습니다.</li>
      <li>100m 격자 안의 필지 확률을 더해 예상 이전 필지 수를 구했습니다. 예를 들어 10%인 필지 10개는 합계 1필지입니다. 그중 어느 필지가 이전할지는 특정할 수 없습니다. 대상 필지가 많은 격자도 상위에 들 수 있습니다.</li></ol>
      <h4>전년 말 자료로 다음 해를 얼마나 맞혔나?</h4>
      <p>각 검증 연도의 결과를 가리고 그 전까지의 자료로 예측한 뒤 실제 기록과 비교했습니다. 확률 순위 상위 10%를 골랐습니다. 이는 확률이 10%를 넘는다는 뜻과 다릅니다.</p>
      <p><b>적중률 · 고른 곳 중 몇 곳에서 이전됐나?</b><br>${last.year}년에는 상위 ${fmt(check.selected,0)}필지 중 ${fmt(check.hits,0)}필지에서 이전됐습니다. ${fmt(check.hits,0)} ÷ ${fmt(check.selected,0)} = <b>${fmt(100*check.precision,1)}%</b>. 상위에 들었지만 그해 이전 기록이 없었던 곳은 ${fmt(check.selected-check.hits,0)}필지입니다.</p>
      <p><b>포착률 · 실제 이전된 곳 중 몇 곳을 찾았나?</b><br>같은 해 실제 이전된 ${fmt(check.actual,0)}필지 가운데 상위 목록에 든 곳은 같은 ${fmt(check.hits,0)}필지입니다. ${fmt(check.hits,0)} ÷ ${fmt(check.actual,0)} = <b>${fmt(100*check.recall,1)}%</b>. 나머지 ${fmt(check.actual-check.hits,0)}필지는 상위 10% 밖에서 이전됐습니다.</p>
      <p><b>어디에 쓸 수 있나요?</b> 전체 검증 필지의 이전 비율은 ${fmt(last.observed*100,1)}%였고, 상위 목록에서는 그 비율이 ${fmt(check.precision/last.observed,1)}배였습니다. 현장 조사 지역을 좁히는 데 쓸 수 있지만, 이 목록만 조사하면 실제 이전의 절반 이상을 놓칠 수 있습니다.</p>
      <details><summary>왜 예측과 실제가 어긋나나요?</summary><p>상위 10%는 조사할 수 있는 범위를 정한 기준입니다. 경계선 바로 아래에서 이전한 필지도 ‘놓침’으로 집계됩니다. 조사 범위를 넓히면 더 많은 이전을 찾을 수 있지만 확인할 필지도 늘어납니다.</p>
      <p>지가·건축연령·정비상태가 비슷해도 소유자의 매도 결정과 등기 시점은 다를 수 있습니다. 자료에는 개별 투자 동기가 없고, 현재 남아 있는 주택을 따라 과거를 복원해 일부 철거 주택도 빠집니다. 어느 요인이 특정 필지의 오차를 만들었는지는 이 기록만으로 분리할 수 없습니다.</p>
      <p>2026년 신규 지정과 신림10구역 가정은 같은 모형에서 정비상태를 바꿔 본 결과입니다. 두 확률의 차이로 지정의 인과효과를 판단할 수 없습니다. 2026년 적중률과 포착률은 해당 연도 실제 이전 기록과 대조해야 알 수 있습니다.</p></details>
      <table><thead><tr><th>입력→검증</th><th>적중률</th><th>포착률</th><th>격자 일치율</th></tr></thead><tbody>${forecast.validation.map(v=>{
        const m=designationScenario!=='prior'?v.scenario:v.prior;
        return `<tr><th>${v.year-1}→${v.year}</th><td>${fmt(100*m.precision,1)}%</td><td>${fmt(100*m.recall,1)}%</td><td>${fmt(100*m.gridHits/m.gridSelected,1)}%</td></tr>`;
      }).join('')}</tbody></table><p>격자 일치율은 예상 상위 10% 격자 중 실제 이전 필지 수 상위 10%에도 든 비율입니다. 동률은 익명 순번으로 정렬했습니다.</p>
      <details><summary>다음 해 지정 정보를 반영하면?</summary><p>그해 실제 지정된 경계가 주어졌다고 가정한 비교입니다. 지정 여부 자체를 예측한 성적은 아닙니다. 같은 해 이전 실적은 검증에만 썼습니다.</p>
      <table><thead><tr><th>검증 연도</th><th>신규 지정 필지</th><th>실제 이전율</th><th>기본→반영 평균 확률</th></tr></thead><tbody>${forecast.validation.map(v=>`<tr><th>${v.year}</th><td>${v.affected}</td><td>${v.affected?fmt(100*v.affectedHits/v.affected,1)+'%':'—'}</td><td>${v.affected?fmt(100*v.affectedBase,1)+'→'+fmt(100*v.affectedScenario,1)+'%':'—'}</td></tr>`).join('')}</tbody></table></details>`;
    $('forecast-scenario').onchange=e=>{designationScenario=e.target.value;render();$('forecast-scenario').focus();};
  }
  function render() {
    stage.dataset.forecast=String(forecasting);
    $('point-forecast').hidden=s.step!=='hotspot';
    $('point-next').hidden=s.step==='hotspot' && s.year===2025;
    $('point-forecast').setAttribute('aria-pressed',String(forecasting));
    $('point-forecast').textContent=forecasting?'2026 예측 · 관측으로 돌아가기':'2026 예측';
    if(forecasting){
      renderBackground();draw();renderSelected();renderCell();renderForecast();
      return;
    }
    visible=[];for(let i=0;i<data.points.length;i++)if(matches(i))visible.push(i);matched=new Set(visible);
    buildingPaint=viewMath.buildingFeatures(data.points,byYear.get(s.year),visible,s.adjusted);
    syncMetricOptions();$('point-year').value=s.year;$('point-year-output').value=s.year;$('point-metric').value=s.metric;$('point-adjustment').value=s.adjusted?'adjusted':'base';
    $('point-prev').disabled=s.year===2015;$('point-next').disabled=s.year===2025;
    const n=countFilters();$('active-filter-count').textContent=n?`${n}개 조건 적용`:'전체 조건';
    $('point-status').textContent=`${s.year}년 · ${scopeLabel()} · 조건에 맞는 집 ${fmt(visible.length,0)}동${s.view==='building'?' · 한 점=건물 한 동':' · 100m Gi* 원본 결과에 선택 위치 강조'}`;
    renderBackground();legend();draw();summary();renderJourney();
  }
  function applyFilters() {
    const ranges={};
    for(const key of Object.keys(definitions)) {
      const low=$('range-'+key+'-min').value.trim(),high=$('range-'+key+'-max').value.trim();
      const a=low===''?null:Number(low),b=high===''?null:Number(high);
      if(a!==null&&(!Number.isFinite(a)||a<0)||b!==null&&(!Number.isFinite(b)||b<0)||a!==null&&b!==null&&a>b || key==='mix'&&(a!==null&&a>1||b!==null&&b>1))return filterError('변수 범위를 확인하세요. 최솟값 ≤ 최댓값, 혼합도는 0~1입니다.');
      if(a!==null||b!==null)ranges[key]=[a,b];
    }
    const edges=$('compare-edges').value.split(',').map(t=>t.trim()).filter(Boolean).map(Number);
    if(edges.length<1||edges.length>8||edges.some((n,i)=>!Number.isFinite(n)||n<0||i>0&&n<=edges[i-1])||$('compare-variable').value==='mix'&&edges.some(n=>n>=1))return filterError('비교 구간은 작은 값부터 서로 다른 숫자를 1~8개 입력하세요. 혼합도 시작값은 1 미만입니다.');
    s.ranges=ranges;s.edges=edges;s.compare=$('compare-variable').value;s.kinds=new Set([...document.querySelectorAll('[data-kind]:checked')].map(c=>+c.dataset.kind));
    if(activeRelationship&&!applyingRelationship)relationshipCustomized=true;
    s.road=$('point-road').value;s.slope=$('point-slope').value;s.legal=$('point-legal-state').value;s.zone=$('point-zone').value;s.category=$('point-category').value;s.mixRadius=+$('mix-radius').value;s.observed=$('observed-only').checked;s.caseOnly=$('case-only').checked;
    $('filter-error').hidden=true;render();return true;
  }
  function filterError(message){$('filter-error').textContent=message;$('filter-error').hidden=false;return false;}
  function stop(){clearInterval(timer);timer=null;$('point-play').textContent='재생 ▷';$('point-play').setAttribute('aria-pressed','false');}
  function togglePanels(){
    stage.classList.toggle('filters-collapsed',!filtersOpen);stage.classList.toggle('summary-collapsed',!summaryOpen);
    $('toggle-filters').textContent=filtersOpen?'조건 접기':'분석 조건';$('toggle-filters').setAttribute('aria-expanded',filtersOpen);
    $('toggle-summary').textContent=summaryOpen?'결과 접기':'결과·해석';$('toggle-summary').setAttribute('aria-expanded',summaryOpen);draw();
  }
  function zoom(factor){s.zoom=Math.min(12,Math.max(1,s.zoom*factor));if(s.zoom===1)s.center=[440,375];renderBackground();draw();}
  function chooseCase(id){
    const item=data.cases.find(c=>c.id===id);if(!item)return;
    stop();s.step='cases';s.caseId=id;s.caseOnly=true;$('case-only').checked=true;s.selected=null;s.cell=null;s.center=[...item.center];s.zoom=item.radius?2.4:3.2;s.view='building';s.metric='rate';s.guide='rate';s.adjusted=false;s.scopeBasis='related';s.scope=item.zone!==undefined?'inside':item.group!==undefined?'outside':'all';
    if(!item.years.includes(s.year))s.year=item.years.includes(2021)?2021:item.years[0];
    summaryOpen=true;if(innerWidth<850)filtersOpen=false;togglePanels();render();$('journey-results').scrollTop=0;
  }
  function nearest(x,y){
    let best=null,distance=81;const bx=Math.floor(x/12),by=Math.floor(y/12);
    for(let a=bx-1;a<=bx+1;a++)for(let b=by-1;b<=by+1;b++)for(const item of buckets.get(a+','+b)||[]){const d=(item[1]-x)**2+(item[2]-y)**2;if(d<distance){distance=d;best=item[0];}}
    return best;
  }
  function selectPoint(index){s.cell=null;s.selected=index;summaryOpen=true;if(innerWidth<850)filtersOpen=false;togglePanels();renderSelected();renderCell();$('journey-results').scrollTop=0;draw();}
  function download(){
    const d=definitions[s.compare],rows=[['지도강조범위','안밖기준_정의','관측연도','비교변수','단위','반경_m','구간하한_이상','구간상한_미만','밖_건물수','밖_관측건물연','밖_이전건물몫','밖_이전횟수','밖_비율','안_건물수','안_관측건물연','안_이전건물몫','안_이전횟수','안_비율','정비조정']];
    const pair=s.compare==='mix'?mixedBins():null,lists=pair?[[50,pair.a],[500,pair.b]]:[['',relationshipBins()]];
    for(const[radius,list]of lists)for(const bin of list){const a=bin.selected,b=bin.baseline;rows.push([scopeLabel(),scopeDefinitions[s.scopeBasis].definition,s.year,d.label,d.unit,radius,bin.low,Number.isFinite(bin.high)?bin.high:'무한',a.count,a.exposure,a.share,a.events,a.rate,b.count,b.exposure,b.share,b.events,b.rate,s.adjusted?'연도_유형_법정상태_정비범주':'조정전']);}
    const content='\uFEFF'+rows.map(row=>row.map(cell=>'"'+String(cell??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=`LauD_${s.year}_${s.compare==='mix'?'mix50-500':s.compare}_${s.adjusted?'adjusted':'base'}_${s.scopeBasis}_outside-inside_bins.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function buildControls(){
    $('point-metric').innerHTML='<option value="rate">집 · 이전 비율</option><option value="events">집 · 이전 횟수</option><option value="hotspot">100m · 연도별 핫스팟</option><option value="repeat">100m · 반복 핫스팟</option>';
    document.querySelector('.filter-scroll').prepend(document.querySelector('.point-display'));
    $('indicator-focus').innerHTML=Object.entries(indicatorEvidence).map(([key,item])=>`<option value="${key}">${esc(item.title)}</option>`).join('');
    $('relationship-preset').innerHTML='<option value="custom">직접 탐색</option>'+relationships.map(item=>`<option value="${item.id}">${esc(item.label)}</option>`).join('');
    $('location-ranges').innerHTML=Object.entries(definitions).map(([key,d])=>`<div class="location-range-row"><label for="range-${key}-min">${d.label}<small>${d.unit}</small></label><input id="range-${key}-min" type="number" min="0" ${key==='mix'?'max="1"':''} step="${d.step}" placeholder="최솟값" aria-label="${d.label} 최솟값"><input id="range-${key}-max" type="number" min="0" ${key==='mix'?'max="1"':''} step="${d.step}" placeholder="최댓값" aria-label="${d.label} 최댓값"></div>`).join('');
    $('point-kind-options').innerHTML=data.dictionaries.kinds.map((kind,i)=>`<label><input type="checkbox" data-kind="${i}" checked>${esc(kind.replace('주택',''))}</label>`).join('');
    for(const [id,key]of[['point-road','roads'],['point-slope','slopes'],['point-legal-state','states'],['point-category','categories']])$(id).innerHTML='<option value="all">전체</option>'+data.dictionaries[key].map((v,i)=>`<option value="${i}">${esc(v)}</option>`).join('')+'<option value="-1">자료 미상</option>';
    $('point-zone').innerHTML='<option value="all">전체 구역</option>'+map.legalZones.map((zone,i)=>`<option value="${i}">${esc(zone.name)}</option>`).join('');
    $('hotspot-case-list').innerHTML=data.cases.map(item=>`<button type="button" data-case="${item.id}" aria-pressed="false"><span>${esc(item.title)}</span><small>${item.years.length}개 해 ↗</small></button>`).join('');
    s.kinds=new Set(data.dictionaries.kinds.map((_,i)=>i));
    document.querySelector('.point-kpis').after($('selected-point-info'));$('point-stat-list').after($('case-detail'));
    $('clear-point').textContent='선택 해제';
  }
  function bind(){
    document.querySelectorAll('[data-map-view]').forEach(button=>button.addEventListener('click',()=>setView(button.dataset.mapView)));
    function retainScopeSelection(){if(s.selected!==null&&!scopeMatches(s.selected)){s.selected=null;}}
    function setScope(scope){stop();s.scope=scope;retainScopeSelection();render();}
    document.querySelectorAll('[data-renewal-scope]').forEach(button=>button.addEventListener('click',()=>setScope(button.dataset.renewalScope)));
    $('scope-comparison').addEventListener('click',event=>{const button=event.target.closest('[data-scope-result]');if(button)setScope(button.dataset.scopeResult);});
    $('renewal-basis').addEventListener('change',event=>{stop();s.scopeBasis=event.target.value;retainScopeSelection();render();});
    $('indicator-focus').addEventListener('change',event=>{
      const key=event.target.value;s.guide=key;activeRelationship=null;relationshipCustomized=false;
      if(key==='state'){goStep('renewal');return;}if(key==='hotspot'){goStep('hotspot');return;}
      if(definitions[key]){$('compare-variable').value=key;$('compare-edges').value=definitions[key].edges.join(',');}
      else if(key==='hotspot'){s.view='hotspot';s.metric='hotspot';s.selected=null;s.cell=null;}
      else if(['rate','events'].includes(key)){s.view='building';s.metric=key;}
      if(applyFilters()){summaryOpen=true;togglePanels();$('journey-results').scrollTop=0;}
    });
    $('mix-overview').addEventListener('click',event=>{
      const kindButton=event.target.closest('[data-mix-kind]'),radiusButton=event.target.closest('[data-mix-radius]');
      if(kindButton){
        const kind=kindButton.dataset.mixKind;document.querySelectorAll('[data-kind]').forEach(input=>input.checked=kind==='all'||input.dataset.kind===kind);
        if($('compare-variable').value!=='mix'){$('compare-variable').value='mix';$('compare-edges').value=definitions.mix.edges.join(',');}
        if(![50,500].includes(s.mixRadius))$('mix-radius').value='500';
        activeRelationship='mix-by-kind';s.guide='mix';applyFilters();
      }
      if(radiusButton){$('mix-radius').value=radiusButton.dataset.mixRadius;applyFilters();}
    });
    $('relationship-preset').addEventListener('change',event=>chooseRelationship(event.target.value));
    for(const [id,key]of[['base-parcels','parcels'],['base-roads','roads'],['base-centerlines','centerlines']])$(id).addEventListener('change',event=>{baseLayers[key]=event.target.checked;renderBackground();draw();});
    document.querySelectorAll('[data-filtertab]').forEach(tab=>tab.addEventListener('click',()=>{
      const name=tab.dataset.filtertab;goStep(name==='location'?'location':name==='renewal'?'renewal':'cases');
    }));
    document.querySelector('.point-filter-tabs').addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;const tabs=[...document.querySelectorAll('[data-filtertab]')],i=tabs.indexOf(document.activeElement);if(i<0)return;event.preventDefault();const j=event.key==='Home'?0:event.key==='End'?tabs.length-1:(i+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[j].click();tabs[j].focus();});
    $('apply-point-filters').addEventListener('click',applyFilters);
    for(const id of ['point-road','point-slope','point-legal-state','point-zone','point-category','mix-radius','observed-only','case-only'])$(id).addEventListener('change',()=>{if(id==='point-road')s.guide='road';if(id==='point-slope')s.guide='slope';applyFilters();});
    document.querySelectorAll('[data-kind]').forEach(input=>input.addEventListener('change',applyFilters));
    $('location-ranges').addEventListener('keydown',e=>{if(e.key==='Enter')applyFilters();});
    $('compare-edges').addEventListener('keydown',e=>{if(e.key==='Enter')applyFilters();});
    $('compare-variable').addEventListener('change',()=>{s.guide=$('compare-variable').value;$('compare-edges').value=definitions[s.guide].edges.join(',');applyFilters();});
    $('point-metric').addEventListener('change',e=>setView(['hotspot','repeat'].includes(e.target.value)?'hotspot':'building',e.target.value));
    $('point-adjustment').addEventListener('change',e=>{s.adjusted=e.target.value==='adjusted';render();});
    $('point-forecast').addEventListener('click',()=>{
      stop();
      if(forecasting)leaveForecast();
      else {observationYear=s.year;s.year=2025;forecasting=true;s.cell=null;s.selected=null;}
      render();
    });
    $('journey-hotspot-results').addEventListener('click',e=>{
      const button=e.target.closest('[data-forecast-cell]');
      if(!forecasting||!button)return;
      const id=Number(button.dataset.forecastCell),cell=map.cells[id];
      s.center=[cell.x+5,cell.y+5];s.zoom=5;renderBackground();selectCell(id);
    });
    $('point-year').addEventListener('input',e=>{stop();s.year=+e.target.value;render();});
    $('point-prev').addEventListener('click',()=>{stop();s.year=Math.max(2015,s.year-1);render();});$('point-next').addEventListener('click',()=>{stop();s.year=Math.min(2025,s.year+1);render();});
    $('point-play').addEventListener('click',()=>{if(timer){stop();return;}if(s.year===2025)s.year=2015;$('point-play').textContent='멈춤 Ⅱ';$('point-play').setAttribute('aria-pressed','true');render();timer=setInterval(()=>{if(s.year===2025)stop();else{s.year++;render();}},1400);});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
    $('zone-layer-mode').addEventListener('change',e=>{s.zones=e.target.value;renderBackground();draw();});$('show-current-projects').addEventListener('change',e=>{s.reference=e.target.checked;renderBackground();draw();});$('point-stations').addEventListener('change',e=>{s.stations=e.target.checked;renderBackground();draw();});
    $('point-zoom-in').addEventListener('click',()=>zoom(1.5));$('point-zoom-out').addEventListener('click',()=>zoom(1/1.5));$('point-zoom-reset').addEventListener('click',()=>{s.zoom=1;s.center=[440,375];renderBackground();draw();});
    $('toggle-filters').addEventListener('click',()=>{filtersOpen=!filtersOpen;if(innerWidth<850&&filtersOpen)summaryOpen=false;togglePanels();});$('toggle-summary').addEventListener('click',()=>{summaryOpen=!summaryOpen;if(innerWidth<850&&summaryOpen)filtersOpen=false;togglePanels();});
    $('presentation-mode').addEventListener('click',()=>{const on=document.body.classList.toggle('presentation-mode');$('presentation-mode').textContent=on?'발표 종료 ↙':'발표 화면 ↗';$('presentation-mode').setAttribute('aria-pressed',on);$('explore').scrollIntoView({behavior:'instant'});requestAnimationFrame(draw);});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('presentation-mode'))$('presentation-mode').click();});
    $('download-point-csv').addEventListener('click',download);$('clear-point').addEventListener('click',()=>{s.selected=null;s.cell=null;renderSelected();renderCell();draw();});
    document.querySelectorAll('[data-case]').forEach(b=>b.addEventListener('click',()=>chooseCase(b.dataset.case)));
    $('clear-case').addEventListener('click',()=>{s.caseId=null;s.caseOnly=false;$('case-only').checked=false;render();});
    $('reset-point-filters').addEventListener('click',()=>{
      stop();document.querySelectorAll('.location-range-row input').forEach(input=>input.value='');document.querySelectorAll('[data-kind]').forEach(input=>input.checked=true);
      for(const id of ['point-road','point-slope','point-legal-state','point-zone','point-category'])$(id).value='all';
      $('mix-radius').value='100';$('compare-variable').value='price';$('compare-edges').value='0,300,600';$('observed-only').checked=true;$('case-only').checked=false;
      activeRelationship=null;relationshipCustomized=false;s.guide=s.step==='distribution'?'rate':s.step==='renewal'?'state':s.step==='hotspot'?'hotspot':'price';s.caseId=null;s.selected=null;s.cell=null;s.year=2021;s.metric=s.view==='building'?'rate':'hotspot';s.adjusted=false;s.zoom=1;s.center=[440,375];applyFilters();
    });
    canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;stop();moved=false;drag={x:e.clientX,y:e.clientY,center:[...s.center]};canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{
      const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
      if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>4)moved=true;s.center=[drag.center[0]-dx/transform.scale,drag.center[1]-dy/transform.scale];draw();$('point-tooltip').hidden=true;return;}
      const wx=(x-transform.x)/transform.scale,wy=(y-transform.y)/transform.scale,tip=$('point-tooltip');if(e.pointerType==='touch'){tip.hidden=true;return;}
      if(s.view==='hotspot'){
        const id=cellAtWorld(wx,wy);if(id<0){tip.hidden=true;return;}const r=gridByYear.get(s.year).get(id);
        tip.innerHTML=forecasting?`100m 격자 #${id+1} · 2026 예측<br>${predictionCells()[id]?'예상 이전 '+fmt(predictionCells()[id].expected,1)+'필지':'연결된 관측 필지 없음'}`:`100m 격자 #${id+1}<br>${r?'원본 Gi* z '+fmt(r[s.adjusted?9:8],3):'그해 Gi* 판정 없음'}<br>클릭해 원본 집계 확인`;
      }else{
        const index=nearest(x,y);if(index===null){tip.hidden=true;return;}const p=data.points[index],r=sourceRow(index);
        tip.innerHTML=`집 #${String(index+1).padStart(5,'0')} · ${esc(data.dictionaries.kinds[p[2]])}<br>${s.year}년 이전 ${fmt(r[2],0)}건 · 비율 ${fmt(rate(r))}${s.adjusted?'%p':'%'}<br>${pointState(r)}`;
      }
      tip.style.left=Math.max(8,Math.min(x+14,stage.clientWidth-235))+'px';tip.style.top=Math.max(82,Math.min(y-65,stage.clientHeight-140))+'px';tip.hidden=false;
    });
    canvas.addEventListener('pointerup',e=>{
      const box=canvas.getBoundingClientRect();
      if(!moved){const x=e.clientX-box.left,y=e.clientY-box.top,wx=(x-transform.x)/transform.scale,wy=(y-transform.y)/transform.scale;
        if(s.view==='hotspot'){const cell=cellAtWorld(wx,wy);if(cell>=0)selectCell(cell);}
        else{const index=nearest(x,y);if(index!==null)selectPoint(index);}}
      drag=null;
    });
    canvas.addEventListener('pointercancel',()=>drag=null);canvas.addEventListener('pointerleave',()=>$('point-tooltip').hidden=true);
    canvas.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();zoom(e.deltaY<0?1.15:1/1.15);},{passive:false});
    canvas.addEventListener('keydown',e=>{
      if(e.key==='Escape'){s.selected=null;s.cell=null;renderSelected();renderCell();draw();return;}
      if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1.5);return;}if(e.key==='-'){e.preventDefault();zoom(1/1.5);return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key)||(!forecasting&&!visible.length))return;e.preventDefault();
      if(s.view==='hotspot'){
        if(s.cell===null&&forecasting){selectCell(forecast.cells.findIndex(Boolean));return;}
        if(s.cell===null){const first=visible.find(i=>data.points[i][11]>=0);if(first!==undefined)selectCell(data.points[first][11]);return;}
        const c=map.cells[s.cell],dx=e.key==='ArrowLeft'?-10:e.key==='ArrowRight'?10:0,dy=e.key==='ArrowUp'?-10:e.key==='ArrowDown'?10:0;
        const next=cellAtWorld(c.x+5+dx,c.y+5+dy);if(next>=0)selectCell(next);return;
      }
      if(s.selected===null){selectPoint(visible[0]);return;}if(e.key==='Enter'||e.key===' '){selectPoint(s.selected);return;}
      const p=data.points[s.selected],horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight';let best=null,score=Infinity;
      for(const index of visible){const q=data.points[index],dx=q[0]-p[0],dy=q[1]-p[1];if(e.key==='ArrowLeft'&&dx>=0||e.key==='ArrowRight'&&dx<=0||e.key==='ArrowUp'&&dy>=0||e.key==='ArrowDown'&&dy<=0)continue;const n=Math.hypot(dx,dy)+Math.abs(horizontal?dy:dx)*4;if(n<score){score=n;best=index;}}
      if(best!==null)selectPoint(best);
    });
    document.querySelectorAll('[data-story="adjusted"]').forEach(a=>a.addEventListener('click',()=>{leaveForecast();s.step='hotspot';s.view='hotspot';s.metric='repeat';s.guide='hotspot';s.selected=null;s.cell=null;s.adjusted=true;render();}));
    resizeObserver=new ResizeObserver(()=>draw());resizeObserver.observe(stage);
  }
  async function get(url){const {loadJSON}=await import('./data-store.js');return loadJSON(url);}
  async function init(){
    try {
      const [scopeModule,viewModule,storyModule]=await Promise.all([import('./scope.js'),import('./view-analysis.js'),import('./journey.js')]);scopeDefinitions=scopeModule.renewalBasis;viewMath=viewModule;journeyModule=storyModule;
      [forecast,data,map,grid,basemap,relationships,mixEvidence,indicatorEvidence]=await Promise.all([get('data/forecast-2026.json'),get('data/points.json'),get('data/map.json'),get('data/analysis.json'),get('data/basemap.json').catch(()=>null),get('data/relationships.json'),get('data/mix-evidence.json'),get('data/indicator-evidence.json')]);
      const rows=await Promise.all(years.map(year=>get('data/years/'+year+'.json')));byYear=new Map(years.map((year,i)=>[year,rows[i]]));
      if(rows.some(list=>list.length!==data.points.length))throw new Error('Point-year dimensions differ');
      renewal=scopeModule.createRenewalScope(data,byYear);
      gridByYear=new Map(years.map(year=>[year,new Map(grid.records.filter(r=>r[1]===year).map(r=>[r[0],r]))]));repeats=[new Map(),new Map()];
      for(const row of grid.records)for(let k=0;k<2;k++)if(row[k?9:8]>=1.96)repeats[k].set(row[0],(repeats[k].get(row[0])||0)+1);
      map.legalZones.forEach(zone=>zone.label=polygonLabel(zone.path));
      stage=$('point-stage');canvas=$('house-map');ctx=canvas.getContext('2d');baseCanvas=$('cadastral-map');baseContext=baseCanvas.getContext('2d');
      $('basemap-source-note').textContent=basemap?`QGIS 필지 ${fmt(basemap.parcels.count,0)}개 · 도로 필지 ${fmt(basemap.roads.count,0)}개`:'필지·도로 경계를 불러오지 못했습니다. 새로고침해주세요.';
      buildControls();journeyUI=journeyModule.mountJourney({onStep:goStep,onView:setView,onMetric:metric=>setView(['hotspot','repeat'].includes(metric)?'hotspot':'building',metric),onAdjustment:value=>{s.adjusted=value==='adjusted';render();}});bind();togglePanels();render();$('point-loading').hidden=true;
    }catch(error){console.error(error);$('point-loading').innerHTML='지도 자료를 불러오지 못했습니다.<br><button type="button" id="retry-point-load">다시 불러오기</button>';$('retry-point-load').addEventListener('click',()=>location.reload());}
  }
  init();
})();
