export function renewalDate(value=2025){return /^\d{4}-\d{2}-\d{2}$/.test(String(value))?String(value):value+'-12-31';}
export function renewalStatus(zone,reference=2025){
  const date=renewalDate(reference);
  if(zone.start&&zone.start>date)return 'before';
  if(zone.end&&zone.end<=date)return 'released';
  if(!zone.start||zone.boundaryStart&&zone.boundaryStart>date)return 'uncertain';
  return 'current';
}
export function renewalReferenceLayers(data,reference){
  const legal=data.legal.filter(z=>['current','uncertain'].includes(renewalStatus(z,reference)));
  const released=data.legal.filter(z=>renewalStatus(z,reference)==='released').map(z=>({...z,stage:'해제',type:'해제구역',referenceKind:'released'}));
  return {legal,related:[...data.projects.map(z=>({...z,referenceKind:'project'})),...released,...data.canceled.map(z=>({...z,referenceKind:'canceled'}))]};
}
