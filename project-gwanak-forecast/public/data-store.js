const files=new Map();
export function loadJSON(url){
  if(!files.has(url))files.set(url,fetch(url).then(response=>{
    if(!response.ok)throw new Error(url+': '+response.status);
    return response.json();
  }).catch(error=>{files.delete(url);throw error;}));
  return files.get(url);
}
