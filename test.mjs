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
    assert.match((await fetch(base+'/suggestions.js')).headers.get('content-type'),/javascript/);
    assert.match((await fetch(base+'/access.js')).headers.get('content-type'),/javascript/);
    assert.match((await fetch(base+'/connection.js')).headers.get('content-type'),/javascript/);
    assert.equal((await fetch(base+'/p/'+'A'.repeat(22)+'?preview=1')).status,200);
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

import {packReply,unpackReply,validateSuggestion,noMatch,sameSuggestion} from './public/suggestions.js';
test('alternative suggestions round-trip alongside existing optional notes',()=>{
  const alternative=validateSuggestion('2030-03-01T17:00:00Z','2030-03-01T19:00:00Z',Date.parse('2030-02-28'));
  const saved=packReply('Dinner would be lovely.',alternative);
  assert.deepEqual(unpackReply(saved),{suggestion:alternative,note:'Dinner would be lovely.'});
  assert.deepEqual(unpackReply(packReply('',alternative)),{suggestion:alternative,note:''});
  assert.deepEqual(unpackReply('An old guest message'),{suggestion:null,note:'An old guest message'});
  assert.deepEqual(unpackReply(packReply('Keep this note',null)),{suggestion:null,note:'Keep this note'});
  assert.deepEqual(unpackReply('Suggested alternative (UTC): invalid'),{suggestion:null,note:'Suggested alternative (UTC): invalid'});
  assert.throws(()=>packReply('x'.repeat(500),alternative),/shorten/);
  assert.equal(packReply('x'.repeat(500),null).length,500);
  assert.ok(sameSuggestion(alternative,unpackReply(saved).suggestion));
});
test('alternative appears when all times have no firm yes, with date validation',()=>{
  const slots=[{id:'a'},{id:'b'}], now=Date.parse('2030-01-01T00:00:00Z');
  assert.equal(noMatch(slots,{a:'no',b:'no'}),true);
  assert.equal(noMatch(slots,{a:'maybe',b:'no'}),true);
  assert.equal(noMatch(slots,{a:'yes',b:'no'}),false);
  assert.equal(noMatch(slots,{a:'no'}),false);
  assert.throws(()=>validateSuggestion('','',now),/Choose/);
  assert.throws(()=>validateSuggestion('2029-01-01T16:00:00Z','2029-01-01T18:00:00Z',now),/future/);
  assert.throws(()=>validateSuggestion('2030-02-01T18:00:00Z','2030-02-01T16:00:00Z',now),/after/);
});

import {invitationPath,uniquePlans,storedHostKey,resolveAccess} from './public/access.js';
test('one public link selects the host only on a remembered device',()=>{
  const id='A'.repeat(22),key='B'.repeat(32),href=invitationPath(id);
  const hostStore=k=>k==='host:'+id?key:null, guestStore=()=>null;
  assert.equal(href,'/p/'+id);
  assert.ok(!href.includes(key));
  assert.deepEqual(resolveAccess({pathname:href},hostStore),{mode:'host',id,key,legacy:false});
  assert.deepEqual(resolveAccess({pathname:href},guestStore),{mode:'guest',id,preview:false});
  assert.deepEqual(resolveAccess({pathname:href,search:'?preview=1'},hostStore),{mode:'guest',id,preview:true});
  assert.deepEqual(resolveAccess({pathname:href,search:'?preview=1'},guestStore),{mode:'guest',id,preview:false});
  assert.deepEqual(resolveAccess({pathname:href,hash:'#'+key},guestStore),{mode:'guest',id,preview:false});
  assert.deepEqual(resolveAccess({pathname:'/host/'+id,hash:'#'+key},guestStore),{mode:'host',id,key,legacy:true});
  assert.deepEqual(resolveAccess({pathname:'/invite/'+id},hostStore),{mode:'host',id,key,legacy:false});
  assert.deepEqual(resolveAccess({pathname:'/host/'+id,hash:'#wrong'},guestStore),{mode:'guest',id,preview:false});
  assert.deepEqual(resolveAccess({pathname:'/'},hostStore),{mode:'create'});
});
test('legacy saved plans merge into one link while retaining the host credential',()=>{
  const id='C'.repeat(22),key='D'.repeat(32);
  const guest={id,title:'Dinner',kind:'guest',key:null},host={id,title:'Dinner',kind:'host',key};
  assert.deepEqual(uniquePlans([guest,host]),[host]);
  assert.deepEqual(uniquePlans([host,guest]),[host]);
  assert.equal(storedHostKey(id,k=>k==='saved-plans'?JSON.stringify([guest,host]):null),key);
  assert.equal(storedHostKey('E'.repeat(22),k=>k==='saved-plans'?JSON.stringify([guest,host]):null),null);
  assert.equal(storedHostKey(id,()=>'{bad json'),null);
});

import {requestJson,retryRead,isTemporary} from './public/connection.js';
test('opening an invitation recovers from a temporary non-JSON response',async()=>{
  let calls=0,notices=0;
  const fetcher=async()=>++calls===1?new Response('<html>Waking up</html>',{status:200,headers:{'content-type':'text/html'}}):
    new Response(JSON.stringify({id:'example'}),{headers:{'content-type':'application/json'}});
  const result=await retryRead(()=>requestJson('/api/polls/example','GET',null,null,{fetcher}),{delays:[0],pause:async()=>{},onRetry:()=>notices++});
  assert.deepEqual(result,{id:'example'});
  assert.equal(calls,2);assert.equal(notices,1);
});
test('temporary connection errors retry, but missing invitations and auth errors do not',async()=>{
  let calls=0;
  for(const status of [401,403,404]){
    calls=0;
    const fetcher=async()=>{calls++;return new Response(JSON.stringify({error:'Not available'}),{status,headers:{'content-type':'application/json'}})};
    await assert.rejects(()=>retryRead(()=>requestJson('/api/polls/example','GET',null,null,{fetcher}),{delays:[0,0],pause:async()=>{}}),e=>e.status===status);
    assert.equal(calls,1);
  }
  calls=0;
  const fetcher=async()=>{if(++calls<3)throw new TypeError('network');return new Response('{"ok":true}',{headers:{'content-type':'application/json'}})};
  assert.deepEqual(await retryRead(()=>requestJson('/api/polls/example','GET',null,null,{fetcher}),{delays:[0,0],pause:async()=>{}}),{ok:true});
  assert.equal(calls,3);
});
test('a failed write is reported without retrying it',async()=>{
  let calls=0;
  const fetcher=async()=>{calls++;return new Response('Not available',{status:502,headers:{'content-type':'text/html'}})};
  await assert.rejects(()=>requestJson('/api/polls','POST',{title:'Example'},null,{fetcher}),e=>isTemporary(e));
  assert.equal(calls,1);
});
