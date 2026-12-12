// 공개 건물 순번과 정비 코드만 사용한다. 0=밖, 1=안, 2=미확인.
export function createRenewalScope(data,byYear){
  const related=new Uint8Array(data.points.length).fill(2),states=data.dictionaries.states,categories=data.dictionaries.categories;
  const knownOutside=new Set(['자료상 이력 없음','지정 전','해제 이후']);
  for(let i=0;i<data.points.length;i++){
    let inside=data.points[i][15]>=0,known=false;
    for(const rows of byYear.values()){
      const r=rows[i],category=categories[r[13]]||'';
      if(r[6]>=0||/^[1-7] /.test(category))inside=true;
      if(category==='8 없음')known=true;
    }
    related[i]=inside?1:known?0:2;
  }
  return {related,classify(index,year,basis='related'){
    if(basis==='related')return related[index];
    const state=states[byYear.get(year)[index][5]];
    return state==='지정 중'?1:knownOutside.has(state)?0:2;
  }};
}

export const renewalBasis={
  related:{label:'후보·해제 포함',outside:'정비 관련 밖',inside:'정비 관련 안',definition:'확인된 법정구역 이력, 현재 후보지·모아타운·소규모·해제·기타 관련 경계를 함께 제외합니다. 현재 확보한 경계를 모든 연도에 고정해 적용합니다.'},
  active:{label:'그해 법정 지정',outside:'그해 지정 밖',inside:'그해 지정 안',definition:'선택연도 말 지정 중인 법정 정비구역을 기준으로 나눕니다. 지정 전·해제 후는 밖에 포함하고, 과거 경계 미확인은 안·밖 모두에서 제외합니다.'}
};
