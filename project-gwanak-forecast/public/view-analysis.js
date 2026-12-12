export function aggregateRows(rows,indices,adjusted=false){
  let exposure=0,share=0,events=0,expected=0,count=0;
  for(const i of indices){
    const r=rows[i];if(!(r[0]>0))continue;
    exposure+=r[0];share+=r[1];events+=r[2];expected+=r[adjusted?4:3];count++;
  }
  return {exposure,share,events,expected,count,rate:exposure>0?100*(share-(adjusted?expected:0))/exposure:null,actual:exposure>0?100*share/exposure:null};
}

export function buildingFeatures(points,rows,indices,adjusted=false){
  const result=[];
  for(const index of indices){
    const p=points[index],r=rows[index],observed=r[0]>0;
    result.push({index,x:p[0],y:p[1],observed,rate:observed?100*(r[1]-(adjusted?r[4]:0))/r[0]:null,events:observed?r[2]:null});
  }
  return result;
}

export function rateColor(rate,adjusted=false){
  if(rate===null||!Number.isFinite(rate))return '#e1ddd4';
  if(adjusted)return rate<0?'#aaa49a':rate<5?'#edc3a7':rate<50?'#de742f':'#a73a09';
  return rate===0?'#d3cec3':rate<10?'#eeb897':rate<50?'#df7b3c':'#b3410b';
}

export function hotspotColor(z){
  return !Number.isFinite(z)?'#eeeae2':z>=2.58?'#8d2c05':z>=1.96?'#e86721':z<=-1.96?'#6f6a62':'#d9d3c7';
}
