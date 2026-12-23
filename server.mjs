// Local server: node village-racer/server.mjs, then open http://localhost:5174
import http from 'http';import fs from 'fs';import path from 'path';import{fileURLToPath}from'url';
const root=path.dirname(fileURLToPath(import.meta.url));
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};
const OK=/^\/(index\.html|config\.local\.js|(js|data|vendor)\/[\w.-]+)$/;
http.createServer((q,r)=>{let u=new URL(q.url,'http://x').pathname;if(u==='/')u='/index.html';if(!OK.test(u)){r.writeHead(404);return r.end('Not found')}
 fs.readFile(path.join(root,u),(e,d)=>{if(e){if(u==='/config.local.js'){r.writeHead(200,{'Content-Type':T['.js']});return r.end('')}r.writeHead(404);return r.end('Not found')}
 r.writeHead(200,{'Content-Type':T[path.extname(u)]||'application/octet-stream','Cache-Control':'no-store'});r.end(d)})}).listen(5174,'127.0.0.1',()=>console.log('http://localhost:5174'));
