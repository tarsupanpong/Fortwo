import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from './server.mjs';
test('static pages and authenticated same-origin API relay', async () => {
  const received = [];
  const backend = http.createServer(async(req,res)=>{
    let body = ''; for await(const chunk of req) body += chunk;
    received.push({path:req.url,method:req.method,headers:req.headers,body});
    res.writeHead(200,{'content-type':'application/json','set-cookie':'private=hidden'});
    res.end(JSON.stringify({ok:true}));
  });
  await new Promise(r=>backend.listen(0,'127.0.0.1',r));
  const server = createApp({origin:'http://127.0.0.1:'+backend.address().port,allowLocal:true});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    const home = await fetch(base);
    assert.match(await home.text(), /ForTwo/);
    assert.equal((await fetch(base+'/p/'+'A'.repeat(22))).status,200);
    assert.equal((await fetch(base+'/rose-garden.webp')).headers.get('Content-Type'),'image/webp');
    assert.equal((await fetch(base+'/healthz')).status,200);
    const result=await fetch(base+'/api/polls/'+'A'.repeat(22)+'/reply',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+'A'.repeat(32),'Cookie':'secret=notforwarded'},body:JSON.stringify({name:'Example',note:'',votes:{}})});
    assert.equal(result.status,200);
    assert.equal(result.headers.get('set-cookie'),null);
    assert.equal(received[0].headers.authorization,'Bearer '+'A'.repeat(32));
    assert.equal(received[0].headers.cookie,undefined);
    assert.equal(JSON.parse(received[0].body).note,'');
    assert.equal((await fetch(base+'/api/invalid')).status,404);
    assert.equal((await fetch(base+'/api/polls/'+'A'.repeat(22)+'?bad=1')).status,404);
  } finally { server.close(); backend.close(); }
});
