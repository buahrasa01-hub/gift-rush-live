import http from 'node:http';import fs from 'node:fs';
import handler from './netlify/server/index.mjs';
const lc=globalThis[Symbol.for('@netlify/server/lifecycle')];for(const h of lc.start)h();
const sym=Symbol.for('$netlify.requestNodePrimitives');
const s=http.createServer(async(req,res)=>{if(req.url.startsWith('/api/')){const r=await handler(new Request('http://x'+req.url),{geo:{city:'Jakarta'}});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text());}else{res.writeHead(200,{'content-type':'text/html'});res.end(fs.readFileSync('public/index.html'));}});
s.on('upgrade',async(req,socket,head)=>{const q=new Request('http://x'+req.url,{headers:req.headers});q[sym]={request:req,socket,head};await handler(q,{geo:{city:'Jakarta'}});});
s.listen(8893,()=>console.log('up'));
