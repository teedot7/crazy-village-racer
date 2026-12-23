// Local server: node village-racer/server.mjs, then open http://localhost:5174
// Add --lan to let a phone on the same network connect.
import http from 'http';import fs from 'fs';import path from 'path';import os from 'os';import zlib from 'zlib';import{fileURLToPath}from'url';
const root=path.dirname(fileURLToPath(import.meta.url)),PORT=5174,lan=process.argv.includes('--lan');
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const OK=/^\/(index\.html|config\.local\.js|(js|data|vendor)\/[\w.-]+)$/;
const LOCAL=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);
const zipped=new Map(); // file -> {mtime, data: promise of the gzipped bytes}
function gzip(file,mtime,d){let z=zipped.get(file);if(!z||z.mtime!==mtime){z={mtime,data:new Promise((ok,no)=>zlib.gzip(d,(e,out)=>e?no(e):ok(out)))};zipped.set(file,z);z.data.catch(()=>zipped.delete(file))}return z.data}
http.createServer((q,r)=>{let u;try{u=new URL(q.url,'http://x').pathname}catch{u=''}if(u==='/')u='/index.html';if(!OK.test(u)){r.writeHead(404);return r.end('Not found')}
 const head={'Content-Type':T[path.extname(u)]||'application/octet-stream','Cache-Control':'no-store'};
 const send=d=>{r.writeHead(200,head);r.end(d)};
 // the Maps key never leaves this computer
 if(u==='/config.local.js'&&!LOCAL.has(q.socket.remoteAddress))return send('');
 const file=path.join(root,u),none=()=>{if(u==='/config.local.js')return send('');r.writeHead(404);r.end('Not found')};
 fs.stat(file,(se,st)=>{if(se||!st.isFile())return none();fs.readFile(file,(e,d)=>{if(e)return none();
  head.Vary='Accept-Encoding';
  if(u.endsWith('.pack')||!/\bgzip\b/.test(q.headers['accept-encoding']||''))return send(d);
  gzip(file,st.mtimeMs,d).then(z=>{head['Content-Encoding']='gzip';send(z)},()=>send(d))})})}).listen(PORT,lan?'0.0.0.0':'127.0.0.1',()=>{
 console.log('http://localhost:'+PORT);
 if(lan)for(const a of Object.values(os.networkInterfaces()).flat())if(a.family==='IPv4'&&!a.internal)console.log('http://'+a.address+':'+PORT+'  (phone, same Wi-Fi)')});
