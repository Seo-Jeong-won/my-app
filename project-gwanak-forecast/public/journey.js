export const journeySteps=[
  {id:'distribution',label:'집별 이전 분포',short:'이전 분포',panel:'distribution',question:'어떤 집에서 이전이 일어났을까?',description:'연도와 주택 유형을 바꾸며 집별 이전 기록과 전체 추이를 먼저 살펴봅니다.',action:'점을 누르면 그 집의 기록을 확인할 수 있습니다.',next:'정비 이력에 따라 얼마나 다른지 비교합니다.'},
  {id:'renewal',label:'정비 이력 비교',short:'정비 이력',panel:'renewal',question:'정비사업과 관련된 집은 어떻게 다를까?',description:'같은 연도·유형에서 정비 안·밖과 지정 중·해제 후·이력 없음의 차이를 비교합니다.',action:'상단의 안·밖 범위와 아래 정비 이력을 바꿔보세요.',next:'주택 유형을 맞추고 입지와 이전의 관계를 살펴봅니다.'},
  {id:'location',label:'집별 입지 관계',short:'입지 관계',panel:'location',question:'같은 유형에서 어떤 입지 차이가 보일까?',description:'혼합도·지가·규모·역거리 구간으로 집을 선택합니다. 안·밖 그래프를 같은 축에서 비교합니다.',action:'유형을 먼저 고르고, 지표와 구간을 조정해보세요.',next:'100m 핫스팟에서 정비 조건 조정 전후의 집중을 비교합니다.'},
  {id:'hotspot',label:'100m 핫스팟',short:'핫스팟',panel:'hotspot',question:'정비 조건을 맞춘 뒤에도 집중이 남을까?',description:'이 화면은 100m 격자입니다. 조정 전후와 11년 반복 집중을 원본 분석 결과로 비교합니다.',action:'격자를 누르면 원본 수치와 주변 집을 확인할 수 있습니다.',next:'남는 장소를 사례와 개별 집의 기록으로 해석합니다.'},
  {id:'cases',label:'사례의 집 확인',short:'사례 확인',panel:'cases',question:'남는 장소에는 어떤 집이 있을까?',description:'사례의 관측 패턴과 해석을 읽고, 집 화면으로 확대해 개별 지표를 확인합니다.',action:'확인된 기록과 원인에 대한 가설을 구분해 읽습니다.',next:'집별 분포로 돌아가 다른 연도와 유형을 탐색합니다.'}
];

export function journeyView(step,requested='building'){
  if(step==='cases')return requested==='hotspot'?'hotspot':'building';
  return step==='hotspot'?'hotspot':'building';
}

export function mountJourney({onStep,onView,onMetric,onAdjustment}){
  const $=id=>document.getElementById(id);
  const make=(tag,className,html='')=>{const node=document.createElement(tag);node.className=className;node.innerHTML=html;return node;};
  const stage=$('point-stage'),controls=$('point-controls'),scroll=controls.querySelector('.filter-scroll'),summary=$('point-summary');
  stage.classList.add('journey-stage');
  const nav=make('nav','journey-nav');nav.id='journey-nav';nav.setAttribute('aria-label','발표 순서에 따른 지도 탐색');nav.setAttribute('role','tablist');
  nav.innerHTML=journeySteps.map((step,i)=>`<button type="button" role="tab" id="journey-step-${step.id}" data-journey-step="${step.id}" aria-controls="filter-${step.panel}" aria-selected="${i===0}" tabindex="${i===0?0:-1}"><span>0${i+1}</span><b class="step-long">${step.label}</b><b class="step-short">${step.short}</b></button>`).join('');
  stage.before(nav);
  controls.querySelector('.overlay-heading h2').textContent='탐색 조건';
  controls.querySelector('.point-filter-tabs').hidden=true;
  controls.querySelector('.map-view-controls').hidden=true;

  const scope=controls.querySelector('.renewal-scope-controls');scope.id='analysis-scopebar';scope.querySelector('.scope-label').textContent='정비 범위';stage.querySelector('.atlas-topbar').after(scope);
  const context=make('span','journey-context');context.id='journey-context';scope.append(context);
  const prompt=make('section','journey-prompt','<p class="journey-step-number"></p><h3></h3><p class="journey-description"></p><p class="journey-action"></p><p class="journey-active-filters" hidden></p>');prompt.id='journey-prompt';prompt.setAttribute('aria-live','polite');scroll.prepend(prompt);
  const kind=$('point-kind-options').closest('fieldset');kind.classList.add('journey-common');prompt.after(kind);

  const distribution=make('div','point-filter-panel journey-panel',`<h4>집별로 표시할 값</h4><div class="journey-segment" role="group" aria-label="집별 이전 결과"><button type="button" data-story-metric="rate">이전 비율</button><button type="button" data-story-metric="events">이전 횟수</button></div><p class="micro">한 점은 건물 한 동입니다. 같은 필지의 여러 건물도 따로 표시합니다. 다세대의 호별 기록은 해당 건물 안에서 합산합니다.</p><div class="journey-next-question"><span>다음 질문</span><p>이 차이는 정비사업과 얼마나 관련될까요?</p><button type="button" data-journey-step="renewal">정비 이력 비교로 →</button></div>`);distribution.id='filter-distribution';scroll.append(distribution);
  const hotspot=make('div','point-filter-panel journey-panel',`<h4>정비 조건 조정</h4><div class="journey-segment" role="group" aria-label="핫스팟 조정 전후"><button type="button" data-story-adjustment="base">조정 전</button><button type="button" data-story-adjustment="adjusted">정비 조건 조정 후</button></div><h4>집중을 보는 기간</h4><div class="journey-segment" role="group" aria-label="핫스팟 표시 기간"><button type="button" data-story-metric="hotspot">연도별</button><button type="button" data-story-metric="repeat">11년 반복</button></div><p class="micro">격자는 100m, Gi* 이웃은 250m입니다. 유형·입지 필터는 해당 집이 있는 위치를 강조하며 원본 Gi*를 다시 계산하지 않습니다.</p><div class="journey-next-question"><span>다음 질문</span><p>조정 뒤에도 남는 장소에는 어떤 집이 있을까요?</p><button type="button" data-journey-step="cases">사례의 집 확인으로 →</button></div>`);hotspot.id='filter-hotspot';scroll.append(hotspot);
  for(const step of journeySteps){const panel=$('filter-'+step.panel);panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','journey-step-'+step.id);panel.classList.add('journey-panel');}

  const display=controls.querySelector('.point-display');
  const advanced=make('details','journey-advanced','<summary>표시·보정 세부 설정</summary>');advanced.id='journey-advanced';
  for(const id of ['point-metric','point-adjustment']){const label=display.querySelector(`label[for="${id}"]`);if(label)advanced.append(label);advanced.append($(id));}
  const relationPreset=make('details','journey-advanced','<summary>기존 분석 조건 바로 적용</summary>');relationPreset.id='journey-preset-settings';relationPreset.append(display);$('filter-location').append(relationPreset);
  scroll.append(advanced);
  const caseViews=make('div','journey-case-views','<h4>사례 지도</h4><div class="journey-segment" role="group" aria-label="사례 지도 단위"><button type="button" data-case-view="building">집별 기록</button><button type="button" data-case-view="hotspot">100m 집중</button></div><p class="micro">집별 기록은 실제 이전, 100m 집중은 사례 분석의 정비 조건 조정 후 결과를 보여줍니다.</p>');$('filter-cases').prepend(caseViews);

  const resultScroll=make('div','journey-results');resultScroll.id='journey-results';summary.append(resultScroll);
  const houseKpis=summary.querySelector('.point-kpis');houseKpis.id='house-kpis';
  const trend=$('point-trend').closest('section');trend.id='trend-section';
  const legal=summary.querySelector('.legal-history-comparison');legal.id='legal-history-comparison';
  const binDetails=$('bin-table').closest('details');binDetails.id='bin-details';
  const group=(id,steps,nodes)=>{const node=make('div','journey-result-group');node.id=id;node.dataset.journeyFor=steps;for(const child of nodes)node.append(typeof child==='string'?$(child):child);resultScroll.append(node);return node;};
  resultScroll.append($('selected-point-info'),$('selected-cell-info'));
  const caseEmpty=make('div','journey-case-empty','<h3>개별 집에서 기록 확인</h3><p>지도의 집을 눌러 개별 기록을 확인하세요. 왼쪽에서 사례를 고르면 기존 분석의 근거와 해석도 함께 볼 수 있습니다.</p>');caseEmpty.id='journey-case-empty';
  group('journey-case-results','cases',[$('case-detail'),caseEmpty]);
  resultScroll.append(houseKpis);
  const hotspotResults=make('section','journey-hotspot-results');hotspotResults.id='journey-hotspot-results';resultScroll.append(hotspotResults);
  const renewalResults=group('journey-renewal-results','renewal',[$('scope-comparison'),legal]);
  renewalResults.insertAdjacentHTML('afterbegin','<p class="journey-rate-explanation">건물 환산 이전 비율은 호별 이전을 건물 한 동 분량으로 환산한 과거 지표입니다. 8호 다세대에서 2호가 이전되면 0.25동으로 세고, 관측한 건물 수와 기간으로 나눕니다.</p>');
  group('journey-location-results','location',[$('main-bin-section'),$('mix-dual-section'),binDetails]);
  const trendGroup=group('journey-trend-results','distribution location cases',[trend]);trendGroup.dataset.journeyView='building';
  const evidence=make('details','journey-evidence','<summary>기존 분석 근거와 해석</summary>');evidence.id='journey-evidence';evidence.dataset.journeyFor='renewal location';evidence.append($('relationship-detail'),$('mix-overview'));resultScroll.append(evidence);
  const method=make('details','journey-method','<summary>현재 지도의 집계 기준</summary>');method.append($('map-reading'));resultScroll.append(method);
  const stats=make('details','journey-method','<summary>현재 집단의 집계 수치</summary>');stats.id='journey-statistics';stats.dataset.journeyView='building';stats.append($('relationship-sentence'),$('point-stat-list'));resultScroll.append(stats);
  const nextQuestion=make('p','journey-result-question');nextQuestion.id='journey-result-question';resultScroll.append(nextQuestion);
  const footer=make('div','journey-result-nav','<button type="button" id="journey-previous">← 이전</button><button type="button" id="journey-next"></button>');summary.append(footer);

  const outline=document.querySelector('#presentation-flow ol');if(outline)outline.innerHTML=journeySteps.map((step,i)=>`<li><button type="button" data-journey-step="${step.id}"><b>0${i+1} ${step.label}</b><span>${step.question}</span></button></li>`).join('');
  document.addEventListener('click',event=>{
    const step=event.target.closest('[data-journey-step]'),view=event.target.closest('[data-case-view]'),metric=event.target.closest('[data-story-metric]'),adjustment=event.target.closest('[data-story-adjustment]');
    if(step){onStep(step.dataset.journeyStep);if(step.closest('#presentation-flow'))$('explore').scrollIntoView({behavior:'instant'});}
    else if(view)onView(view.dataset.caseView);
    else if(metric)onMetric(metric.dataset.storyMetric);
    else if(adjustment)onAdjustment(adjustment.dataset.storyAdjustment);
  });
  nav.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;const buttons=[...nav.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);if(i<0)return;event.preventDefault();const n=event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;buttons[n].focus();onStep(buttons[n].dataset.journeyStep);});
  let currentStep='distribution',lastStep=null;
  $('journey-previous').addEventListener('click',()=>{const i=journeySteps.findIndex(step=>step.id===currentStep);if(i>0)onStep(journeySteps[i-1].id);});
  $('journey-next').addEventListener('click',()=>{const i=journeySteps.findIndex(step=>step.id===currentStep);onStep(journeySteps[(i+1)%journeySteps.length].id);});
  return {update(model){
    const step=journeySteps.find(item=>item.id===model.step)||journeySteps[0],i=journeySteps.indexOf(step);currentStep=step.id;
    stage.dataset.storyStep=step.id;stage.dataset.mapView=model.view;
    nav.querySelectorAll('button').forEach(button=>{const active=button.dataset.journeyStep===step.id;button.setAttribute('aria-selected',active);button.tabIndex=active?0:-1;});
    prompt.querySelector('.journey-step-number').textContent=`0${i+1} / 05 · ${model.view==='hotspot'?'100m 핫스팟':'집 한 동'}`;
    prompt.querySelector('h3').textContent=step.question;prompt.querySelector('.journey-description').textContent=step.description;prompt.querySelector('.journey-action').textContent=step.action;
    const activeFilters=prompt.querySelector('.journey-active-filters');activeFilters.hidden=!model.filters;activeFilters.textContent='유지 중인 조건: '+model.filters;
    for(const item of journeySteps)$('filter-'+item.panel).hidden=item.id!==step.id;
    resultScroll.querySelectorAll('[data-journey-for]').forEach(node=>node.hidden=!node.dataset.journeyFor.split(' ').includes(step.id));
    resultScroll.querySelectorAll('[data-journey-view]').forEach(node=>node.hidden=node.dataset.journeyView!==model.view||!!node.dataset.journeyFor&&!node.dataset.journeyFor.split(' ').includes(step.id));
    houseKpis.hidden=model.view==='hotspot';hotspotResults.hidden=model.view!=='hotspot';
    $('journey-case-empty').hidden=!!model.caseId;
    context.textContent=`${model.year}년 · ${model.kinds} · ${model.scope} · ${model.houseCount}동`;
    scope.querySelector('.scope-label').textContent=model.view==='hotspot'?'집 강조 범위':'정비 범위';
    document.querySelectorAll('[data-case-view]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.caseView===model.view));
    document.querySelectorAll('[data-story-metric]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.storyMetric===model.metric));
    document.querySelectorAll('[data-story-adjustment]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.storyAdjustment===(model.adjusted?'adjusted':'base')));
    $('journey-previous').disabled=i===0;$('journey-next').textContent=i===4?'집별 분포로 돌아가기 ↗':`0${i+2} ${journeySteps[i+1].label} →`;
    nextQuestion.textContent='다음에는 '+step.next;
    summary.querySelector('.overlay-heading h2').textContent=step.id==='cases'?'사례와 개별 기록':step.id==='hotspot'?'원본 공간분석 결과':step.id==='location'?'안·밖의 입지 관계':step.id==='renewal'?'정비 이력별 비교':'현재 집단의 이전';
    if(lastStep!==step.id){legal.open=step.id==='renewal';evidence.open=step.id==='location';resultScroll.scrollTop=0;scroll.scrollTop=0;lastStep=step.id;}
  }};
}
