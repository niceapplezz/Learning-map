// Directed learning suggestions, independent of the book's chapter order.
const prior=activeBook.prior||[
 [],[0],[1],[2],[2],[4],[5],[4],[4],[8],[4],[10],[4],[11],
 [11],[11],[14,15],[14],[15],[15],[18],[9],[18,21],
 [2,11],[23,18],[23,1],[23],[4,14],[27],[26,27],[23,29,12],[26,27],[26],[28,29,30],[28,30],[27],
 [6,29],[36,21],[36,30],[30,38],[23,25],[40],[26,12],[40,32],
 [21],[44],[45],[4,27],[47,26],[47],[26,47],[23,26],[4],[52],[53,47],[7],[55,25],[23],[23,56],[18,56],[42,30],[23],
 [47,23],[62,42,48],[63],[63,24]]
const after=i=>prior.flatMap((p,j)=>p.includes(i)?[j]:[])
const chapterAt=p=>chapters.findLast(c=>c.pdf_page<=p)
const pageEntries=entries.slice().sort((a,b)=>a.pdf_page-b.pdf_page)
const entryAt=p=>pageEntries.findLast(e=>e.pdf_page<=p&&owner(e)>=0)
const pageTopic=p=>isPrimer&&p===312?30:Math.max(0,owner(entryAt(p)))
const sampleFor=i=>isPrimer&&[6,8,11,5,7,10,0,1,2,3,4,9,12,13,14].find(k=>library[k][0]===i||conceptLinks[k].includes(i))
const topicName=i=>topics[i]?.title||'未分类'
const recordTopics=r=>unique([r.i,...(conceptLinks[r.k]||[])].filter(i=>topics[i]))
function referenceList(i,r){
 const keys=r?[r.k]:library.flatMap((l,j)=>l[0]===i?[j]:[])
 return unique([r?.ref,...topics[i]?.refs.slice(0,1)||[],...keys.flatMap(k=>sources[k]||[]),...topics[i]?.refs||[],...(topics[i]?.also||[]).map(id=>topics.find(t=>t.id===id)?.refs[0])].filter(n=>byNum[n]))
}
const readingOrder=activeBook.meta.relation==='阅读顺序'
const beforeLabel=readingOrder?'上一主题':'前置知识', afterLabel=readingOrder?'下一主题':'后续学习'
let personal=false
function mini(i){
 return '<div class="mini"><canvas class="minicv"></canvas></div>'
}
// 主页「知识脉络」：把知识地图里当前知识点的那一小块（自己 + 前置 + 后置）用同一套画法渲染
function drawMiniMap(i){
 const cv=document.querySelector('.minicv');if(!cv)return
 const box=cv.parentElement.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1)
 const w=Math.round(box.width),h=Math.round(box.height)
 if(w<20||h<20)return
 cv.width=w*dpr;cv.height=h*dpr;cv.style.width=w+'px';cv.style.height=h+'px'
 const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h)
 const before=(prior[i]||[]).filter(j=>j!==i).slice(0,3)
 const next=after(i).filter(j=>j!==i&&!before.includes(j)).slice(0,3)
 const cx=w*.44,cy=h*.5
 const nodes=[{id:i,x:cx,y:cy,core:true}]
 let sr=((i*2654435761)>>>0)||7
 const rnd=()=>{sr=(sr*1664525+1013904223)>>>0;return sr/4294967296}
 const place=(ids,side)=>{
  const n=ids.length
  ids.forEach((j,k)=>{
   const spread=n>1?((k-(n-1)/2)/(n-1)):0
   const ang=(side<0?Math.PI:0)+spread*1.4+(rnd()-.5)*.95
   const rad=(Math.min(w,h)*.36)*(0.5+rnd()*.55)
   nodes.push({id:j,x:cx+Math.cos(ang)*rad,y:cy+Math.sin(ang)*rad})
  })
 }
 place(before,-1);place(next,1)
 for(let it=0;it<40;it++){
  for(let a=0;a<nodes.length;a++)for(let b=a+1;b<nodes.length;b++){
   const p=nodes[a],q=nodes[b],dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy)||1,mind=(p.core||q.core)?64:48
   if(d<mind){const f=(mind-d)/d*.5;p.x-=dx*f;p.y-=dy*f;q.x+=dx*f;q.y+=dy*f}
  }
  nodes.forEach(n=>{n.x=Math.max(44,Math.min(w-44,n.x));n.y=Math.max(24,Math.min(h-50,n.y))})
  nodes[0].x=cx;nodes[0].y=cy
 }
 g.lineWidth=1.6;g.strokeStyle=rgba(C_EDGE,.55)
 nodes.slice(1).forEach(n=>{g.beginPath();g.moveTo(nodes[0].x,nodes[0].y);g.lineTo(n.x,n.y);g.stroke()})
 nodes.forEach(n=>{
  const r=n.core?9.5:6.5
  g.beginPath();g.arc(n.x,n.y,r,0,Math.PI*2)
  g.fillStyle=n.core?rgba(C_KLEIN,1):rgba(C_LIGHT,1);g.fill()
  g.lineWidth=n.core?2.2:1.7;g.strokeStyle='#fff';g.stroke()
  if(n.core){g.beginPath();g.arc(n.x,n.y,r+4.5,0,Math.PI*2);g.strokeStyle=rgba(C_KLEIN,.16);g.lineWidth=3.5;g.stroke()}
 })
 g.textAlign='center';g.textBaseline='top'
 nodes.forEach(n=>{
  const r=n.core?9.5:6.5
  g.font=(n.core?'600 14.5px':'13px')+' system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif'
  g.fillStyle=n.core?rgba(C_KLEIN,.95):rgba([92,99,112],.9)
  const lx=Math.max(50,Math.min(w-50,n.x))
  g.fillText(topicName(n.id),lx,n.y+r+8)
 })
 cv.style.cursor='pointer'
 cv.onclick=e=>{
  const r=cv.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  for(const n of nodes){if(Math.hypot(n.x-mx,n.y-my)<(n.core?12:10)){act.topic&&act.topic(n.id);return}}
 }
}
function graphHTML(){
 return '<section id="graph"><div class="bar graphbar"><div class="switch">'+B('local',readingOrder?'阅读顺序':'知识关系','',personal?'':'on')+B('personal','我的地图','',personal?'on':'')+'</div>'+B('overview',icon('target')+' 总览')+B('info',icon('sidebar')+' 详情')+'</div><div id="plane"></div><div class="zoom">'+I('out','minus','缩小')+B('fit','100%','','percent')+I('in','plus','放大')+'</div></section>'
}
// —— 地图：canvas 力导向。所有节点铺开（浅蓝），聚焦某知识点时局部放大，其前置+后置变克莱因蓝放大，其余灰缩小；「总览」复位 ——
const KLEIN='#002fa7'
const hex2rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]
const C_LIGHT=hex2rgb('#b9c0cd'),C_LIGHT_S=hex2rgb('#98a0b0')
const C_KLEIN=hex2rgb('#002fa7'),C_KLEIN_S=hex2rgb('#3a6ad6')
const C_GRAY=hex2rgb('#d4d8df'),C_GRAY_S=hex2rgb('#c3c8d0')
const C_EDGE=hex2rgb('#cdd2da')
const C_WEAK=hex2rgb('#e3684a'),C_SHAKY=hex2rgb('#e3a23c'),C_SOLID=hex2rgb('#4f9ad4'),C_MASTERED=hex2rgb('#25976d')
const rgba=(c,a)=>'rgba('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+','+a+')'
const lerp=(a,b,t)=>a+(b-a)*t
const lerp3=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)]
let gNodes=[],gEdges=[],builtKey=''
let scale=1,ox=0,oy=0
let selectedId=null,lastFocusId=undefined,hoverId=null
let anim=null,cv=null,ctx=null,W=0,H=0,dpr=1,rafId=null,resizeCanvas=null,zoomTo=null
let alpha=.03,panning=false,moved=false,dragNode=null
let down={x:0,y:0},pointer={x:0,y:0},nodeMap=new Map(),clock=0
function activeTopics(){
 const base=historyList.filter(r=>!r.removed&&topics[r.i]).map(r=>r.i)
 const extra=[]
 if(typeof trails!=='undefined')extra.push(...trails.flatMap(t=>t.visited||[]))
 if(typeof notebook!=='undefined')extra.push(...notebook.indices())
 if(typeof practice!=='undefined')extra.push(...practice.visited())
 return unique([...extra,...base]).filter(j=>topics[j])
}
const REP=5600,REST=88,SPR=.045,CEN=.005,DAMP=.86,MAXV=30
function tick(a){
 const ns=gNodes
 for(let i=0;i<ns.length;i++){
  const p=ns[i]
  for(let j=i+1;j<ns.length;j++){
   const q=ns[j],dx=q.x-p.x,dy=q.y-p.y
   let d2=dx*dx+dy*dy;if(d2<1)d2=1
   const d=Math.sqrt(d2),f=REP*a/d2,ux=dx/d,uy=dy/d
   p.vx-=ux*f;p.vy-=uy*f;q.vx+=ux*f;q.vy+=uy*f
  }
 }
 for(const e of gEdges){
  const A=nodeMap.get(e.a),B=nodeMap.get(e.b)
  if(!A||!B)continue
  const ex=B.x-A.x,ey=B.y-A.y,dd=Math.sqrt(ex*ex+ey*ey)||1,ff=(dd-REST)*SPR*a,ux=ex/dd,uy=ey/dd
  A.vx+=ux*ff;A.vy+=uy*ff;B.vx-=ux*ff;B.vy-=uy*ff
 }
 for(const n of ns){
  n.vx-=n.x*CEN*a;n.vy-=n.y*CEN*a;n.vx*=DAMP;n.vy*=DAMP
  const v=Math.hypot(n.vx,n.vy);if(v>MAXV){n.vx=n.vx/v*MAXV;n.vy=n.vy/v*MAXV}
  if(n===dragNode)continue
  n.x+=n.vx;n.y+=n.vy
  n.x=Math.max(-1600,Math.min(1600,n.x));n.y=Math.max(-1600,Math.min(1600,n.y))
 }
}
function buildLayout(){
 let ids
 if(personal)ids=activeTopics()
 else ids=topics.map((t,i)=>i).filter(i=>topics[i])
 const set=new Set(ids)
 const edgeSet=new Set(),edges=[]
 const addEdge=(a,b)=>{
  if(!set.has(a)||!set.has(b)||a===b)return
  const k=a<b?a+','+b:b+','+a
  if(edgeSet.has(k))return
  edgeSet.add(k);edges.push({a,b,alpha:.1,c:C_EDGE.slice()})
 }
 for(const i of ids)for(const j of(prior[i]||[]))addEdge(j,i)
 if(personal)historyList.filter(r=>!r.removed).forEach(r=>recordTopics(r).forEach(b=>addEdge(b,r.i)))
 const degMap=new Map()
 edges.forEach(e=>{degMap.set(e.a,(degMap.get(e.a)||0)+1);degMap.set(e.b,(degMap.get(e.b)||0)+1)})
 const n=ids.length,R=Math.max(160,n*3.2)
 gNodes=ids.map((id,k)=>{
  const a=2*Math.PI*k/n-Math.PI/2
  return {id,x:Math.cos(a)*R+(Math.random()*6-3),y:Math.sin(a)*R+(Math.random()*6-3),vx:0,vy:0,deg:degMap.get(id)||0,r:0,vr:1,vc:C_LIGHT.slice(),vs:C_LIGHT_S.slice(),glow:0,ms:null,weakIssue:false,status:null}
 })
 gEdges=edges
 nodeMap=new Map(gNodes.map(nd=>[nd.id,nd]))
 for(let k=0;k<360;k++)tick(1)
 const maxDeg=Math.max(1,...gNodes.map(x=>x.deg))
 for(const nd of gNodes)nd.r=4.5+Math.pow(nd.deg/maxDeg,1.5)*7
 alpha=.03
}
function statusRGB(ms,weakIssue){
 if(weakIssue)return C_WEAK
 if(!ms)return null
 if(ms.status==='weak')return C_WEAK
 if(ms.status==='shaky')return C_SHAKY
 if(ms.status==='solid')return C_SOLID
 if(ms.status==='mastered')return C_MASTERED
 return null
}
function refreshMastery(){
 const mAll=typeof mastery!=='undefined'?mastery.allStats():[]
 const weak=typeof practice!=='undefined'?practice.issues():[]
 const weakSet=new Set(weak)
 const graphRoot=$('#graph')
 if(graphRoot){
  graphRoot.querySelector('.masteryBar')?.remove()
  if(personal&&typeof mastery!=='undefined')graphRoot.insertAdjacentHTML('beforeend',mastery.mapBanner())
 }
 for(const n of gNodes){
  n.ms=mAll[n.id]||null
  n.weakIssue=weakSet.has(n.id)
  n.status=statusRGB(n.ms,n.weakIssue)
 }
}
function bbox(){
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9
 for(const n of gNodes){x0=Math.min(x0,n.x-n.r);y0=Math.min(y0,n.y-n.r);x1=Math.max(x1,n.x+n.r);y1=Math.max(y1,n.y+n.r)}
 return {w:x1-x0,h:y1-y0,cx:(x0+x1)/2,cy:(y0+y1)/2}
}
function fitScale(){
 if(!gNodes.length)return 1
 const b=bbox()
 return Math.min(2.6,Math.max(.35,Math.min(W/b.w,H/b.h)*.9))
}
function fitTransform(){const b=bbox(),s=fitScale();return {s,ox:W/2-b.cx*s,oy:H/2-b.cy*s}}
function focusTransform(id){
 const nd=gNodes.find(n=>n.id===id)
 if(!nd)return fitTransform()
 const s=Math.min(2.8,Math.max(1.5,fitScale()*2.8))
 return {s,ox:W/2-nd.x*s,oy:H/2-nd.y*s}
}
function animateTo(to,dur){zoomTo=null;anim={t0:performance.now(),dur,fo:ox,ft:oy,fs:scale,to:to.ox,tt:to.oy,ts:to.s}}
function stepAnim(now){
 if(!anim)return
 const k=Math.min(1,(now-anim.t0)/anim.dur),e=k<.5?16*k*k*k*k*k:1-Math.pow(-2*k+2,5)/2
 ox=anim.fo+(anim.to-anim.fo)*e;oy=anim.ft+(anim.tt-anim.ft)*e;scale=anim.fs+(anim.ts-anim.fs)*e
 if(k>=1)anim=null
}
function applyView(animate,dur){
 if(!W||!H)return
 const to=selectedId==null?fitTransform():focusTransform(selectedId)
 if(animate)animateTo(to,dur||(selectedId==null?720:820))
 else{scale=to.s;ox=to.ox;oy=to.oy;anim=null;zoomTo=null}
}
function highlightSet(){
 const f=selectedId??hoverId
 if(f==null)return null
 return new Set([f,...(prior[f]||[]),...after(f),...(personal?(nodeMap.get(f)?.ms?.risk||[]):[])])
}
function updateVisuals(){
 const focus=selectedId??hoverId
 const HSet=highlightSet()
 for(const n of gNodes){
  let tr,tc,ts,glow=0
  if(!HSet){
   tr=n.weakIssue?1.1:1
   tc=(personal&&n.status)||C_LIGHT
   ts=(personal&&n.status)||C_LIGHT_S
  }
  else if(n.id===focus){
   tr=n.id===selectedId?1.36:1.2;tc=C_KLEIN;ts=C_KLEIN_S
   if(n.id===selectedId)glow=.74+.26*Math.sin(clock*3.4)
  }
  else if(HSet.has(n.id)){tr=1.16;tc=C_KLEIN;ts=C_KLEIN_S}
  else{tr=.66;tc=C_GRAY;ts=C_GRAY_S}
  n.vr+=(tr-n.vr)*.16;n.vc=lerp3(n.vc,tc,.16);n.vs=lerp3(n.vs,ts,.16);n.glow=glow
 }
 for(const e of gEdges){
  let ta,tc
  if(!HSet){ta=.34;tc=C_EDGE}
  else if(e.a===focus||e.b===focus){ta=.8;tc=C_KLEIN}
  else if(HSet.has(e.a)&&HSet.has(e.b)){ta=.46;tc=C_KLEIN}
  else if(HSet.has(e.a)||HSet.has(e.b)){ta=.2;tc=C_KLEIN}
  else{ta=.1;tc=C_GRAY}
  e.alpha+=(ta-e.alpha)*.16;e.c=lerp3(e.c,tc,.16)
 }
}
function draw(){
 if(!ctx)return
 ctx.setTransform(dpr,0,0,dpr,0,0)
 ctx.clearRect(0,0,W,H)
 ctx.lineCap='round'
 const pos=new Map(gNodes.map(n=>[n.id,n]))
 for(const e of gEdges){
  const A=pos.get(e.a),B=pos.get(e.b);if(!A||!B)continue
  ctx.strokeStyle=rgba(e.c,e.alpha);ctx.lineWidth=e.alpha>.5?1.7:e.alpha>.28?1.3:1.05
  ctx.beginPath();ctx.moveTo(A.x*scale+ox,A.y*scale+oy);ctx.lineTo(B.x*scale+ox,B.y*scale+oy);ctx.stroke()
 }
 const HSet=highlightSet()
 const focus=selectedId??hoverId
 const fsK=Math.min(1.5,Math.max(.45,scale/(fitScale()||1)))
 for(const n of gNodes){
  const sx=n.x*scale+ox,sy=n.y*scale+oy,r=Math.max(1,n.vr*n.r*scale)
  ctx.save()
  if(n.glow>0){ctx.shadowColor='rgba(0,47,167,'+n.glow.toFixed(2)+')';ctx.shadowBlur=16*Math.min(scale,2)}
  ctx.fillStyle=rgba(n.vc,1);ctx.beginPath();ctx.arc(sx,sy,r,0,6.2832);ctx.fill()
  ctx.restore()
  ctx.strokeStyle=rgba(n.vs,1);ctx.lineWidth=1.4;ctx.stroke()
  if(n.glow>0){ctx.beginPath();ctx.arc(sx,sy,r+4*Math.min(scale,2),0,6.2832);ctx.strokeStyle='rgba(0,47,167,.35)';ctx.lineWidth=1.2;ctx.stroke()}
  if(personal&&n.ms?.risk?.length&&n.ms.status!=='weak'){
   ctx.beginPath();ctx.arc(sx,sy,r+2.6,0,6.2832);ctx.strokeStyle='#f6c98e';ctx.lineWidth=2.1;ctx.stroke()
  }
 }
 const labels=[]
 for(const n of gNodes){
  const sx=n.x*scale+ox,sy=n.y*scale+oy,r=Math.max(1,n.vr*n.r*scale)
  const hot=n.id===selectedId||n.id===focus||(HSet&&HSet.has(n.id))
  const fs=Math.round((n.id===selectedId?13:hot?11.5:10.5)*fsK)
  const lbl=topicName(n.id)
  const sub=n.weakIssue?'待练习':(personal&&n.ms&&n.ms.score!=null?n.ms.label+' · '+n.ms.score+'%'+(n.ms.risk?.length?' · 前置待补':''):'')
  const showSub=sub&&(fs>=8||hot)
  ctx.font='500 '+fs+'px system-ui,-apple-system,"Segoe UI",sans-serif'
  const w=ctx.measureText(lbl).width
  const subFs=Math.max(8,Math.round(fs*.82))
  const h=fs+4+(showSub?subFs+3:0)
  const ax=sx,ay=sy+r+5+h/2
  labels.push({lbl,sub:showSub?sub:'',fs,subFs,w,h,hot,cx:ax,cy:ay,weak:n.weakIssue})
 }
 ctx.textAlign='center';ctx.textBaseline='top'
 for(const L of labels){
  ctx.font='500 '+L.fs+'px system-ui,-apple-system,"Segoe UI",sans-serif'
  ctx.fillStyle=L.hot?'#002fa7':'rgba(92,99,112,.82)'
  ctx.fillText(L.lbl,L.cx,L.cy-L.h/2)
  if(L.sub){
   ctx.font='500 '+L.subFs+'px system-ui,-apple-system,"Segoe UI",sans-serif'
   ctx.fillStyle=L.hot?L.weak?'#b05e17':'#2b4d86':L.weak?'#975c21':'rgba(92,99,112,.75)'
   ctx.fillText(L.sub,L.cx,L.cy-L.h/2+L.fs+3)
  }
 }
 const pc=$('.percent');if(pc)pc.textContent=Math.round(scale*100)+'%'
}
function hitNode(mx,my){
 for(const n of gNodes){
  const sx=n.x*scale+ox,sy=n.y*scale+oy,r=Math.max(8,n.vr*n.r*scale)
  if((mx-sx)*(mx-sx)+(my-sy)*(my-sy)<=r*r)return n
 }
 return null
}
function select(id){
 if(id==null)return
 if(id===selectedId){info();return}
 nodeStack.push(focusId)
 focusId=id;selectedId=id;lastFocusId=id
 alpha=Math.max(alpha,.5)
 info();if(resizeCanvas)resizeCanvas();applyView(true);draw()
}
function overview(){
 selectedId=null;lastFocusId=focusId
 applyView(true);draw()
}
function graphZoom(k,x=0,y=0){
 anim=null
 const z=Math.min(3,Math.max(.3,(zoomTo?zoomTo.s:scale)*k))
 zoomTo={s:z,mx:W/2+x,my:H/2+y}
}
function smoothZoom(){
 const z=zoomTo.s
 if(Math.abs(z-scale)<.002){scale=z;zoomTo=null;return}
 const px=zoomTo.mx,py=zoomTo.my
 const wx=(px-ox)/scale,wy=(py-oy)/scale
 scale=scale+(z-scale)*.3
 ox=px-wx*scale;oy=py-wy*scale
}
function bindGraph(){
 anim=null;zoomTo=null
 const plane=$('#plane');if(!plane)return
 if(!plane.querySelector('canvas'))plane.innerHTML='<canvas></canvas>'
 cv=plane.querySelector('canvas');ctx=cv.getContext('2d');dpr=Math.min(2,window.devicePixelRatio||1)
 const size=()=>{W=plane.clientWidth;H=plane.clientHeight;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);cv.style.width=W+'px';cv.style.height=H+'px'};resizeCanvas=size
 size()
 if(window.graphObserver)window.graphObserver.disconnect()
 window.graphObserver=new ResizeObserver(()=>{clearTimeout(window.graphResizeTimer);window.graphResizeTimer=setTimeout(()=>{const pw=W,ph=H;size();if(W!==pw||H!==ph)applyView(true,280);draw()},60)})
 window.graphObserver.observe(plane)
 plane.onwheel=e=>{e.preventDefault();const r=plane.getBoundingClientRect();graphZoom(Math.exp(-e.deltaY*.002),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)}
 plane.onpointerdown=e=>{
  zoomTo=null
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  down={x:mx,y:my};pointer={x:mx,y:my};moved=false
  const hit=hitNode(mx,my)
  if(hit){dragNode=hit;hit.vx=0;hit.vy=0;alpha=Math.max(alpha,.35);anim=null}
  else panning=true
  try{plane.setPointerCapture(e.pointerId)}catch(_){}
 }
 plane.onpointermove=e=>{
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  if(dragNode){
   dragNode.x=(mx-ox)/scale;dragNode.y=(my-oy)/scale
   if(Math.hypot(mx-down.x,my-down.y)>4)moved=true
   alpha=Math.max(alpha,.25);draw();return
  }
  if(panning){
   ox+=mx-pointer.x;oy+=my-pointer.y;pointer={x:mx,y:my};anim=null
   if(Math.hypot(mx-down.x,my-down.y)>4)moved=true;draw();return
  }
  const h=hitNode(mx,my);hoverId=h?h.id:null
  plane.style.cursor=hoverId!=null?'pointer':'grab'
 }
 plane.onpointerup=e=>{
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  const was=dragNode
  if(panning){panning=false;if(!moved)overview()}
  else if(was){dragNode=null;alpha=Math.max(alpha,.2);if(!moved)select(was.id)}
  else if(!moved){const h=hitNode(mx,my);if(h)select(h.id)}
  try{plane.releasePointerCapture(e.pointerId)}catch(_){}
 }
 plane.ondblclick=e=>{
  if(panning)return
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  const h=hitNode(mx,my)
  if(!h||h.id!==selectedId)return
  const nd=gNodes.find(n=>n.id===h.id)
  if(nd){const s=Math.min(3.4,scale*1.14);animateTo({s,ox:W/2-nd.x*s,oy:H/2-nd.y*s},900)}
 }
 plane.onpointercancel=()=>{panning=false;dragNode=null;moved=false}
 plane.onpointerleave=()=>{hoverId=null}
 drawGraph()
 if(rafId==null)rafId=requestAnimationFrame(loop)
}
function loop(){
 if(anim)stepAnim(performance.now())
 if(cv&&cv.isConnected){
  clock=performance.now()/1000
  if(zoomTo)smoothZoom()
  if(alpha>.004&&!panning){tick(alpha);alpha+=(.03-alpha)*.01}
  updateVisuals();draw()
 }
 else if(cv&&!cv.isConnected){rafId=null;return}
 rafId=requestAnimationFrame(loop)
}
function drawGraph(reset=false,animate=true){
 const plane=$('#plane');if(!plane)return
 if(!cv||cv.parentElement!==plane){bindGraph();return}
 const key=personal?'p':'l'
 const rebuilt=(key!==builtKey)
 if(rebuilt){buildLayout();builtKey=key}
 refreshMastery()
 const fresh=(lastFocusId===undefined)
 const focusChanged=focusId!==lastFocusId
 if(fresh){selectedId=null}
 else if(focusChanged){selectedId=focusId}
 else if(reset||rebuilt){selectedId=null}
 if(selectedId!=null&&!gNodes.some(n=>n.id===selectedId))selectedId=null
 lastFocusId=focusId
 if(personal&&!gNodes.length){
  plane.innerHTML='<div class="empty">'+icon('network')+'<h2>从一个问题开始</h2><p>探索过的知识与已归档的提问会出现在这里。</p>'+B('explore','开始探索','','primary')+'</div>'
  cv=null;ctx=null;return
 }
 applyView(animate&&!fresh&&!rebuilt)
 draw()
}
