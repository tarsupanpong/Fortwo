import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const publicDir = fileURLToPath(new URL('./public/', import.meta.url));
const security = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; worker-src 'self'"
};
const assets = {
  '/index.html':'text/html; charset=utf-8',
  '/offline.html':'text/html; charset=utf-8',
  '/app.js':'text/javascript; charset=utf-8',
  '/suggestions.js':'text/javascript; charset=utf-8',
  '/access.js':'text/javascript; charset=utf-8',
  '/connection.js':'text/javascript; charset=utf-8',
  '/pwa.js':'text/javascript; charset=utf-8',
  '/sw.js':'text/javascript; charset=utf-8',
  '/style.css':'text/css; charset=utf-8',
  '/rose-garden.webp':'image/webp',
  '/icons/icon-180.png':'image/png',
  '/icons/icon-192.png':'image/png',
  '/icons/icon-512.png':'image/png',
  '/manifest.webmanifest':'application/manifest+json'
};
function json(res, status, message) {
  res.writeHead(status, {...security, 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(message));
}
function validateOrigin(value, allowLocal = false) {
  const u = new URL(value);
  if ((u.protocol !== 'https:' && !(allowLocal && u.protocol === 'http:' && u.hostname === '127.0.0.1')) || u.username || u.password || u.pathname !== '/' || u.search || u.hash) {
    throw new Error('POLL_API_ORIGIN must be an HTTPS origin.');
  }
  return u.origin;
}
const apiPath = /^\/api\/polls\/[A-Za-z0-9_-]{22}(?:\/(host|reply|confirm|deadline))?$/;
const apiMethods = {'':'GET','host':'GET DELETE','reply':'POST','confirm':'POST','deadline':'POST'};
function allowedPoll(route, method) {
  if (route === '/api/polls') return method === 'POST';
  const m = apiPath.exec(route);
  return !!m && apiMethods[m[1] || ''].split(' ').includes(method);
}
async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 30000) throw Object.assign(new Error('Request too large.'), {status: 413});
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export function createApp({origin = process.env.POLL_API_ORIGIN, allowLocal = false} = {}) {
  const upstream = validateOrigin(origin, allowLocal);
  return http.createServer(async (req,res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const route = url.pathname;
      if (route === '/healthz' && req.method === 'GET') return json(res,200,{ok:true});
      if (route.startsWith('/api/')) {
        if (!allowedPoll(route, req.method) || url.search) return json(res,404,{error:'Unknown API route.'});
        const headers = {Accept:'application/json'};
        const auth = req.headers.authorization;
        if (typeof auth === 'string' && /^Bearer [A-Za-z0-9_-]{32}$/.test(auth)) headers.Authorization = auth;
        let payload;
        if (req.method === 'POST') {
          if (!(req.headers['content-type'] || '').includes('application/json')) return json(res,415,{error:'Invalid request format.'});
          if (Number(req.headers['content-length'] || 0) > 30000) return json(res,413,{error:'Request too large.'});
          payload = await body(req);
          headers['Content-Type'] = 'application/json';
        }
        // Log only a non-identifying error category, never an invitation ID,
        // guest name, message, access key, request URL, or backend content.
        const kind=route==='/api/polls'?'create':apiPath.exec(route)?.[1]||'guest';
        try {
          const reply = await fetch(upstream + route, {method:req.method, headers, body:payload, redirect:'error', signal:AbortSignal.timeout(15000)});
          if (!reply.headers.get('content-type')?.includes('application/json')) {
            console.warn('Poll backend returned non-JSON', {kind,method:req.method,status:reply.status});
            return json(res,502,{error:'The service is temporarily unavailable. Please try again.'});
          }
          const data = await reply.json();
          if(reply.status>=500)console.warn('Poll backend temporarily unavailable',{kind,method:req.method,status:reply.status});
          return json(res,reply.status,data);
        } catch(error) {
          console.warn('Poll backend request failed',{kind,method:req.method,reason:error.name==='TimeoutError'?'timeout':'connection'});
          return json(res,502,{error:'The service is temporarily unavailable. Please try again.'});
        }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res,405,{error:'Method not allowed.'});
      const filename = route === '/' || /^\/(?:p|host|invite)\/[A-Za-z0-9_-]{22}$/.test(route) ? '/index.html' : route;
      if (!Object.hasOwn(assets,filename)) return json(res,404,{error:'Page not found.'});
      const contents = await readFile(path.join(publicDir,filename));
      res.writeHead(200,{...security,'Content-Type':assets[filename],'Content-Length':contents.length,'Cache-Control':filename==='/index.html'?'no-store':'no-cache'});
      res.end(req.method==='HEAD'?undefined:contents);
    } catch (error) {
      if (res.headersSent) return res.end();
      json(res,error.status || 502,{error:error.status ? error.message : 'The service is temporarily unavailable. Please try again.'});
    }
  });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createApp();
  server.listen(Number(process.env.PORT || 10000),'0.0.0.0',()=>console.log('ForTwo ready'));
  process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
}
