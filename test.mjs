import http from 'node:http';
import handler from './netlify/server/index.mjs';
// fire onStart hooks like Netlify runtime
const lc = globalThis[Symbol.for('@netlify/server/lifecycle')];
for (const h of lc.start) h();
const sym = Symbol.for('$netlify.requestNodePrimitives');
const server = http.createServer(async (req,res)=>{
  const r = await handler(new Request('http://x'+req.url), {geo:{city:'Jakarta'}});
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text());
});
server.on('upgrade', async (req,socket,head)=>{
  const request = new Request('http://x'+req.url,{headers:req.headers});
  request[sym]={request:req,socket,head};
  await handler(request,{geo:{city:'Jakarta'}});
});
await new Promise(r=>server.listen(8892,r));
const health = await (await fetch('http://127.0.0.1:8892/api/health')).json();
console.log('HEALTH',JSON.stringify(health));
function client(name){return new Promise((resolve)=>{
  const ws=new WebSocket('ws://127.0.0.1:8892/api/ws'); const msgs=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);msgs.push(m);
    if(m.t==='spawn' && name==='A'){ setTimeout(()=>ws.send(JSON.stringify({t:'claim',giftId:m.gift.id})),50); }
    if(m.t==='claimed'){ console.log(name,'CLAIMED',m.name,m.points,'sleigh',m.sleigh); }
  };
  ws.onopen=()=>setTimeout(()=>resolve({ws,msgs}),100);
});}
const A=await client('A'), B=await client('B');
await new Promise(r=>setTimeout(r,6000));
for(const [n,c] of [['A',A],['B',B]]){
  const types=[...new Set(c.msgs.map(m=>m.t))];
  console.log(n,'msgs',c.msgs.length,'types',types.join(','));
  const hello=c.msgs.find(m=>m.t==='hello'); console.log(n,'hello',hello?.name,'gifts',hello?.state?.gifts?.length);
}
const claimed=A.msgs.filter(m=>m.t==='claimed').length;
console.log(claimed>0?'TEST_PASS':'TEST_FAIL_NO_CLAIMS');
process.exit(claimed>0?0:1);
