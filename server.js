const http = require('http');

const PORT = Number(process.env.PORT) || 10000;
const SIGN_KEY = (process.env.SIGN_API_KEY || '').trim();

process.on('uncaughtException', (e) => console.error('Err:', e.message));
process.on('unhandledRejection', (e) => console.error('Rej:', e));

let connectorMod = null;
try {
  connectorMod = require('tiktok-live-connector');
  if (connectorMod.SignConfig) {
    connectorMod.SignConfig.basePath = 'https://eulerstream.com';
    if (SIGN_KEY) connectorMod.SignConfig.apiKey = SIGN_KEY;
  }
} catch (e) {}

const TikTokConn = connectorMod ? (connectorMod.WebcastPushConnection || connectorMod.TikTokLiveConnection) : null;
let activeTikTok = null;
let currentUsername = '';
let sseClients = [];

function broadcast(ev, data) {
  const m = `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`;
  sseClients.forEach((r) => { try { r.write(m); } catch (e) {} });
      }


const HTML_A = `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<title>Pipa Neon Live</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;user-select:none}
html,body{width:100%;height:100dvh;background:#070312;overflow:hidden;font-family:sans-serif;color:#fff}
canvas{display:block;width:100%;height:100%}
.hud{position:fixed;top:10px;left:10px;right:10px;display:flex;justify-content:space-between;z-index:10;pointer-events:none}
.btns{display:flex;flex-direction:column;gap:6px;pointer-events:auto}
.btn{background:#0f0823;color:#fff;border:1.5px solid #00f5d4;border-radius:20px;padding:8px 12px;font-size:12px;font-weight:700}
.off{border-color:#ff2a85}.on{border-color:#00ff88;color:#00ff88}
.box{background:#0f0823;border:1.5px solid #ffbe0b;border-radius:12px;padding:4px 10px;text-align:center}
.rank{background:#0f0823;border:1.5px solid #b5179e;border-radius:12px;padding:6px 10px;min-width:120px;font-size:11px}
.ban{position:fixed;top:80px;left:50%;transform:translateX(-50%);background:linear-gradient(90deg,#ff006e,#8338ec,#00f5d4);padding:6px 14px;border-radius:20px;font-size:12px;font-weight:900;opacity:0;transition:.2s;z-index:12;white-space:nowrap}
.ban.show{opacity:1}
.bot{position:fixed;bottom:8px;left:8px;right:8px;background:#0c061e;border:1px solid #00f5d4;border-radius:10px;padding:5px;text-align:center;font-size:11px}
.mod{position:fixed;inset:0;background:rgba(5,2,16,.92);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px}
.hide{display:none!important}
.card{width:100%;max-width:350px;background:#140a30;border:2px solid #00f5d4;border-radius:16px;padding:18px;text-align:center}
input{width:100%;padding:11px;border-radius:10px;border:1.5px solid #ff2a85;background:#090418;color:#fff;font-size:15px;font-weight:700;text-align:center;margin:10px 0}
.p1{width:100%;padding:13px;border:none;border-radius:10px;background:#00f5d4;color:#050210;font-weight:900;font-size:14px;margin-bottom:8px}
.p2{width:100%;padding:12px;border:none;border-radius:10px;background:#2a1b4e;color:#fff;font-weight:700}
#msg{font-size:12px;font-weight:700;margin-top:8px;color:#ffbe0b}
</style></head><body>
<canvas id="c"></canvas>
<div class="hud">
  <div class="btns">
    <button class="btn" onclick="full()">⛶ Tela Cheia</button>
    <button class="btn off" id="bc" onclick="showM(1)">🔴 Conectar @</button>
  </div>
  <div class="box"><div style="font-size:9px;color:#ffbe0b">RODADA</div><b id="tm">03:00</b></div>
  <div class="rank"><div style="color:#ff70a6;font-weight:900;text-align:center">🏆 TOP CORTES</div><div id="rk"></div></div>
</div>
<div class="ban" id="bn"></div>
<div class="bot">Comente: <b>!pipa</b> • <b>!raia</b> • <b>!peixinho</b> • <b>!pipao</b> | Curta = Turbo ❤️</div>
<div class="mod" id="md"><div class="card">
  <h2 style="color:#00f5d4">🪁 Pipa Neon Live</h2>
  <p style="font-size:12px;color:#cbd5e1;margin-top:4px">Abra sua live no TikTok e toque em Conectar:</p>
  <input id="iu" value="everton.celestino3"/>
  <button class="p1" onclick="conn()">CONECTAR LIVE AGORA</button>
  <button class="p2" onclick="showM(0)">Fechar / Modo Preview</button>
  <div id="msg">Pronto para conectar.</div>
</div></div>`;
const HTML_B = `<script>
function showM(v){document.getElementById('md').classList.toggle('hide',!v)}
function full(){var d=document.documentElement;if(!document.fullscreenElement&&d.requestFullscreen)d.requestFullscreen().catch(()=>{});else if(document.exitFullscreen)document.exitFullscreen().catch(()=>{})}
function ui(ok,u,err){var b=document.getElementById('bc'),m=document.getElementById('msg');if(ok){b.textContent='🟢 @'+u;b.className='btn on';m.style.color='#00ff88';m.textContent='Conectado em @'+u;setTimeout(()=>showM(0),800)}else{b.textContent='🔴 Conectar @';b.className='btn off';if(err){m.style.color='#ffbe0b';m.textContent=err}}}
function conn(){var u=document.getElementById('iu').value.trim().replace(/^@/,''),m=document.getElementById('msg');if(!u){m.textContent='Digite o @';return}m.style.color='#00f5d4';m.textContent='Conectando @'+u+'...';fetch('/api/connect?user='+encodeURIComponent(u)).then(r=>r.json()).then(d=>ui(d.connected,d.username,d.error)).catch(e=>{m.style.color='#ff2a85';m.textContent='Erro: '+e.message})}
var c=document.getElementById('c'),x=c.getContext('2d'),W=360,H=640,bs=[],ks=[],ps=[],fs=[],sc={},av={},cols=['#00f5d4','#ff007f','#ffbe0b','#00bbf9','#9b5de5','#00ff88'],tps=['pipa','raia','peixinho','pipao'],bots=['lucas_pipa','arte_voadora','rei_relo','cyber_pipa','laje_neon'];
function rsz(){W=c.width=innerWidth||360;H=c.height=innerHeight||640;bs=[];for(var i=0;i<W;){var w=36+Math.random()*34,h=H*(.14+Math.random()*.16),cl=cols[Math.floor(Math.random()*cols.length)];bs.push({x:i,w:w,h:h,cl:cl});i+=w+3}}
addEventListener('resize',rsz);rsz();
function ban(t){var e=document.getElementById('bn');e.textContent=t;e.classList.add('show');clearTimeout(window.bt);window.bt=setTimeout(()=>e.classList.remove('show'),2500)}
function rk(){var t=Object.entries(sc).sort((a,b)=>b[1]-a[1]).slice(0,5);document.getElementById('rk').innerHTML=t.length?t.map((v,i)=>'<div style="display:flex;justify-content:space-between"><span>'+(i+1)+'.@'+v[0].slice(0,9)+'</span><b>'+v[1]+'</b></div>').join(''):'Aguardando...'}
rk();
function pic(u){if(!u)return null;if(av[u])return av[u];var i=new Image();i.crossOrigin='anonymous';i.src=u;return av[u]=i}
function sp(u,p,tp,bot){u=String(u||'Viewer').replace(/^@/,'');var e=ks.find(k=>k.u.toLowerCase()===u.toLowerCase());if(e){e.tb=180;if(tp)e.tp=tp;if(p)e.p=p;return e}if(ks.length>=15){var bi=ks.findIndex(k=>k.bot);if(bi!=-1)ks.splice(bi,1);else ks.shift()}tp=tp||tps[Math.floor(Math.random()*4)];var cl=cols[Math.floor(Math.random()*cols.length)],sz=tp=='pipao'?27:tp=='peixinho'?17:21,sp=tp=='peixinho'?3.2:tp=='raia'?2.9:tp=='pipao'?2.1:2.5;var k={u:u,p:p||'',tp:tp,cl:cl,sz:sz,sp:sp,bot:!!bot,x:40+Math.random()*(W-80),y:110+Math.random()*(H*.45),vx:(Math.random()>.5?1:-1)*sp,vy:(Math.random()-.5)*2,ax:W*(.15+Math.random()*.7),sh:bot?0:180,tb:120,pw:tp=='pipao'?1.35:1,ph:Math.random()*6};ks.push(k);if(!bot)ban('🪁 @'+u+' entrou de '+tp.toUpperCase()+'!');return k}
bots.forEach(b=>sp(b,'',null,1));
var sec=180;setInterval(()=>{sec--;if(sec<=0)sec=180;document.getElementById('tm').textContent=String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')},1000);
function seg(ax,ay,bx,by,cx,cy,dx,dy){var cc=(p1,p2,p3)=>(p3[1]-p1[1])*(p2[0]-p1[0])>(p2[1]-p1[1])*(p3[0]-p1[0]);return cc([ax,ay],[cx,cy],[dx,dy])!=cc([bx,by],[cx,cy],[dx,dy])&&cc([ax,ay],[bx,by],[cx,cy])!=cc([ax,ay],[bx,by],[dx,dy])}
function loop(){
  var g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#09021c');g.addColorStop(1,'#320b5e');x.fillStyle=g;x.fillRect(0,0,W,H);
  x.save();x.globalAlpha=.14;x.textAlign='center';x.font='900 36px sans-serif';x.fillStyle='#00f5d4';x.fillText('DESENHOS',W/2-2,H*.34);x.fillStyle='#ff007f';x.fillText('DESENHOS',W/2+2,H*.34+2);x.font='900 24px sans-serif';x.fillStyle='#fff';x.fillText('♪ TikTok LIVE',W/2,H*.39);x.restore();
  bs.forEach(b=>{x.fillStyle='#0a041d';x.strokeStyle=b.cl;x.fillRect(b.x,H-b.h,b.w,b.h);x.strokeRect(b.x,H-b.h,b.w,b.h)});
  if(ks.length<5)sp(bots[Math.floor(Math.random()*bots.length)],'',null,1);
  for(var i=0;i<ks.length;i++){var k=ks[i];k.ph+=.18;if(k.sh>0)k.sh--;if(k.tb>0)k.tb--;if(Math.random()<.04&&ks.length>1){var tg=ks[(i+1)%ks.length],dx=tg.x-k.x,dy=tg.y-k.y,ds=Math.hypot(dx,dy)||1,s=k.sp*(k.tb>0?1.5:1);k.vx=dx/ds*s;k.vy=dy/ds*s}k.x+=k.vx;k.y+=k.vy;if(k.x<28){k.x=28;k.vx=Math.abs(k.vx)}if(k.x>W-28){k.x=W-28;k.vx=-Math.abs(k.vx)}if(k.y<95){k.y=95;k.vy=Math.abs(k.vy)}if(k.y>H*.68){k.y=H*.68;k.vy=-Math.abs(k.vy)}}
  for(var i=0;i<ks.length;i++)for(var j=i+1;j<ks.length;j++){var a=ks[i],b=ks[j];if(!a||!b)continue;if(seg(a.ax,H,a.x,a.y,b.ax,H,b.x,b.y)||Math.hypot(a.x-b.x,a.y-b.y)<(a.sz+b.sz)*.8){if(a.sh>0&&b.sh>0)continue;var w=a,l=b;if(b.sh>0||(a.sh==0&&b.pw*(b.tb>0?1.4:1)*Math.random()>a.pw*(a.tb>0?1.4:1)*Math.random())){w=b;l=a}for(var q=0;q<14;q++)ps.push({x:l.x,y:l.y,vx:(Math.random()-.5)*6,vy:(Math.random()-.5)*6,l:24,cl:w.cl});fs.push({x:l.x,y:l.y,sz:l.sz,cl:l.cl,r:0});ks=ks.filter(z=>z!=l);sc[w.u]=(sc[w.u]||0)+1;rk();ban('✂️ @'+w.u+' CORTOU @'+l.u+'!');break}}
    ks.forEach(k=>{x.beginPath();x.moveTo(k.ax,H);x.lineTo(k.x,k.y);x.strokeStyle=k.tb>0?'#ffbe0b':'rgba(255,255,255,.45)';x.stroke();x.save();x.translate(k.x,k.y);var s=k.sz;x.fillStyle=k.cl;x.strokeStyle='#fff';x.lineWidth=2;x.beginPath();x.moveTo(0,-s*1.2);x.lineTo(s*.9,0);x.lineTo(0,s*1.1);x.lineTo(-s*.9,0);x.closePath();x.fill();x.stroke();var im=pic(k.p);if(im&&im.complete&&im.naturalWidth>0){x.save();x.beginPath();x.arc(0,0,s*.45,0,6.28);x.clip();x.drawImage(im,-s*.45,-s*.45,s*.9,s*.9);x.restore()}if(k.sh>0){x.beginPath();x.arc(0,0,s*1.4,0,6.28);x.strokeStyle='#00f5d4';x.stroke()}if(k.tp!='raia'){x.beginPath();x.moveTo(0,s);for(var t=1;t<=5;t++)x.lineTo(Math.sin(k.ph+t)*7,s+t*10);x.strokeStyle=k.cl;x.stroke()}x.restore();x.font='bold 11px sans-serif';x.textAlign='center';x.fillStyle='#fff';x.fillText('@'+k.u,k.x,k.y-s-7)});
  fs.forEach(f=>{f.y+=2.4;f.r+=.12;x.save();x.translate(f.x,f.y);x.rotate(f.r);x.fillStyle=f.cl;x.fillRect(-f.sz/2,-f.sz/2,f.sz,f.sz);x.restore()});fs=fs.filter(f=>f.y<H+40);
  ps.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.l--;x.fillStyle=p.cl;x.fillRect(p.x,p.y,4,4)});ps=ps.filter(p=>p.l>0);
  requestAnimationFrame(loop);
}
loop();
try{var es=new EventSource('/events');es.addEventListener('status',e=>{var d=JSON.parse(e.data);ui(d.connected,d.username,d.error)});es.addEventListener('tiktok_event',e=>{var ev=JSON.parse(e.data);if(!ev||!ev.user)return;if(ev.type=='chat'){var t=String(ev.comment||'').toLowerCase(),m=t.includes('raia')?'raia':t.includes('peixinho')?'peixinho':t.includes('pipao')||t.includes('pipão')?'pipao':'pipa';sp(ev.user,ev.pic,m,0)}else if(ev.type=='like'){sp(ev.user,ev.pic,null,0).tb=240;ban('❤️ @'+ev.user+' TURBO!')}else if(ev.type=='follow'){sp(ev.user,ev.pic,null,0).sh=360;ban('➕ @'+ev.user+' ESCUDO!')}else if(ev.type=='share'){var k=sp(ev.user,ev.pic,null,0);k.tb=300;k.pw=1.45;ban('🔁 @'+ev.user+' CEROL!')}else if(ev.type=='gift'){var k=sp(ev.user,ev.pic,'pipao',0);k.sh=480;k.tb=480;k.pw=2;ban('🎁 @'+ev.user+' PIPÃO SUPREMO!')}})}catch(e){}
<\/script></body></html>`;

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/health') { res.writeHead(200); res.end('OK'); return; }
  if (req.url === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.write(`event: status\ndata: ${JSON.stringify({ connected: !!currentUsername, username: currentUsername })}\n\n`);
    sseClients.push(res);
    req.on('close', () => { sseClients = sseClients.filter((c) => c !== res); });
    return;
  }
  if (req.url.startsWith('/api/connect')) {
    const u = new URL(req.url, `http://${req.headers.host}`);
    const user = String(u.searchParams.get('user') || 'everton.celestino3').replace(/^@/, '').trim();
    if (!TikTokConn) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ connected: false, error: 'Conector indisponível' })); return; }
    if (activeTikTok) { try { await activeTikTok.disconnect(); } catch (e) {} activeTikTok = null; currentUsername = ''; }
    ;
    if (SIGN_KEY) opts.signApiKey = SIGN_KEY;
    const tk = new TikTokConn(user, opts);
    activeTikTok = tk;
    tk.on('error', (e) => console.error('TK:', e));
    tk.on('chat', (d) => { const p = d.user || d; broadcast('tiktok_event', { type: 'chat', user: p.uniqueId || p.nickname, pic: p.profilePictureUrl || '', comment: d.comment || '' }); });
    tk.on('like', (d) => { const p = d.user || d; broadcast('tiktok_event', { type: 'like', user: p.uniqueId || p.nickname, pic: p.profilePictureUrl || '', count: d.likeCount || 1 }); });
    tk.on('social', (d) => { const p = d.user || d; broadcast('tiktok_event', { type: String(d.displayType || '').includes('share') ? 'share' : 'follow', user: p.uniqueId || p.nickname, pic: p.profilePictureUrl || '' }); });
    tk.on('gift', (d) => { if (d.giftType === 1 && !d.repeatEnd) return; const p = d.user || d; broadcast('tiktok_event', { type: 'gift', user: p.uniqueId || p.nickname, pic: p.profilePictureUrl || '', giftName: d.giftName || 'Presente' }); });
    tk.on('streamEnd', () => { currentUsername = ''; broadcast('status', { connected: false, error: 'Live encerrada.' }); });
    try {
      await tk.connect();
      currentUsername = user;
      broadcast('status', { connected: true, username: user });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ connected: true, username: user }));
    } catch (err) {
      activeTikTok = null; currentUsername = '';
      const opts = { processInitialData: false, enableExtendedGiftInfo: true, enableRequestPolling: true };
    
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ connected: false, error: (err && err.message) ? err.message : 'Abra a live de @' + user + ' primeiro' }));
    }
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(HTML_A + HTML_B);
});

server.listen(PORT, '0.0.0.0', () => console.log('Online na porta ' + PORT));
