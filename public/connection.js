const TEMPORARY = new Set([0, 408, 425, 429, 500, 502, 503, 504]);
export const isTemporary = error => !!error && TEMPORARY.has(error.status);
const fail = (message,status) => Object.assign(new Error(message),{status});

export async function requestJson(url,method='GET',data,key,{fetcher=fetch,timeoutMs=22000}={}) {
  const controller=method==='GET'?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),timeoutMs):null;
  try {
    let r;
    try {
      r=await fetcher(url,{cache:'no-store',method,
        headers:{...(data?{'Content-Type':'application/json'}:{}),...(key?{Authorization:'Bearer '+key}:{})},
        ...(data?{body:JSON.stringify(data)}:{}),...(controller?{signal:controller.signal}:{})});
    } catch {
      throw fail('A connection problem occurred. Please try again.',0);
    }
    let result;
    try {
      if(!r.headers.get('content-type')?.includes('application/json'))throw new Error('Not JSON');
      result=await r.json();
    }catch{
      throw fail('ForTwo is temporarily unavailable. Please try again.',r.ok?503:r.status);
    }
    if(!r.ok)throw fail(typeof result?.error==='string'?result.error:'Request failed.',r.status);
    return result;
  }finally{if(timer!==null)clearTimeout(timer)}
}

// Only initial GETs are retried. Never automatically repeat a write (creating,
// voting or confirming), because a lost response does not prove it failed.
export async function retryRead(read,{delays=[2000,5000,10000],pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onRetry=()=>{}}={}) {
  for(let i=0;;i++){
    try{return await read()}catch(e){
      if(!isTemporary(e)||i>=delays.length)throw e;
      onRetry(i+1);
      await pause(delays[i]);
    }
  }
}
