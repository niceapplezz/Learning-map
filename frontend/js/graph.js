const prior=activeBook.prior
const after=i=>prior.flatMap((p,j)=>p.includes(i)?[j]:[])
const chapterAt=p=>chapters.findLast(c=>c.pdf_page<=p)
const pageEntries=entries.slice().sort((a,b)=>a.pdf_page-b.pdf_page)
const entryAt=p=>pageEntries.findLast(e=>e.pdf_page<=p&&owner(e)>=0)
const pageTopic=p=>Math.max(0,owner(entryAt(p)))
const topicName=i=>topics[i]?.title||'未分类'
const recordTopics=r=>unique([r.i,...(conceptLinks[r.k]||[])].filter(i=>topics[i]))
function referenceList(i,r){
 const keys=r?[r.k]:library.flatMap((l,j)=>l[0]===i?[j]:[])
 return unique([r?.ref,...topics[i]?.refs.slice(0,1)||[],...keys.flatMap(k=>sources[k]||[]),...topics[i]?.refs||[],...(topics[i]?.also||[]).map(id=>topics.find(t=>t.id===id)?.refs[0])].filter(n=>byNum[n]))
}
const readingOrder=activeBook.meta.relation==='阅读顺序'
const beforeLabel=readingOrder?'上一主题':'前置知识', afterLabel=readingOrder?'下一主题':'后续学习'
const MAP_STYLE_KEY='learning.studio.mapStyle.v1'
let mapStyle='focus'
try{if(localStorage.getItem(MAP_STYLE_KEY)==='force')mapStyle='force'}catch{}
let personal=false,zoomLevel=1,offset=[0,0],dragState=null

// —— 配色与工具函数（共享给主页微缩图与全景星图） ——
const hex2rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]
const C_LIGHT=hex2rgb('#b9c0cd'),C_LIGHT_S=hex2rgb('#98a0b0')
const C_KLEIN=hex2rgb('#002fa7'),C_KLEIN_S=hex2rgb('#3a6ad6')
const C_GRAY=hex2rgb('#d4d8df'),C_GRAY_S=hex2rgb('#c3c8d0')
const C_EDGE=hex2rgb('#cdd2da')
const C_WEAK=hex2rgb('#e3684a'),C_SHAKY=hex2rgb('#e3a23c'),C_SOLID=hex2rgb('#4f9ad4'),C_MASTERED=hex2rgb('#25976d')
const rgba=(c,a)=>'rgba('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+','+a+')'
const lerp=(a,b,t)=>a+(b-a)*t
const lerp3=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)]

function mini(i){
 if(mapStyle==='force')return '<div class="mini"><canvas class="minicv"></canvas></div>'
 const before=prior[i],next=after(i)
 const points=[[i,50,50]],lines=[]
 for(const [side,group] of [[0,before],[1,next]]){
  group.slice(0,3).forEach((j,k)=>{
   const n=Math.min(group.length,3),y=50+(k-(n-1)/2)*(n===2?55:35),x=side?83:17
   points.push([j,x,y]);lines.push('<line x1="50%" y1="50%" x2="'+x+'%" y2="'+y+'%"/>')
  })
 }
 return '<div class="mini"><svg>'+lines.join('')+'</svg>'+points.map(([j,x,y])=>'<button data-a="topic" data-id="'+j+'" class="pin '+(j===i?'core':'')+'" style="left:'+x+'%;top:'+y+'%"><b></b><span>'+esc(topicName(j))+'</span></button>').join('')+'</div>'
}
function drawMiniMap(i){
 if(mapStyle!=='force')return
 const cv=document.querySelector('.minicv');if(!cv)return
 const box=cv.parentElement.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1)
 const w=Math.round(box.width),h=Math.round(box.height)
 if(w<20||h<20)return
 cv.width=w*dpr;cv.height=h*dpr;cv.style.width=w+'px';cv.style.height=h+'px'
 const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h)
 const before=(prior[i]||[]).filter(j=>j!==i).slice(0,3)
 const next=after(i).filter(j=>j!==i&&!before.includes(j)).slice(0,3)
 const cx=w*.48,cy=h*.5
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
  for(const n of nodes){if(Math.hypot(n.x-mx,n.y-my)<(n.core?14:12)){act.topic&&act.topic(n.id);return}}
 }
}

function graphHTML(){
 return '<section id="graph"><div class="bar graphbar"><div class="switch">'+B('local',readingOrder?'阅读顺序':'知识关系','',personal?'':'on')+B('personal','我的地图','',personal?'on':'')+'</div><div class="graphTools"><div class="mapMode" role="group" aria-label="地图样式">'+B('mapFocus','聚焦','',mapStyle==='focus'?'on':'')+B('mapForce','全景','',mapStyle==='force'?'on':'')+'</div><button type="button" data-a="overview"'+(mapStyle==='force'?'':' hidden')+'>'+icon('target')+' 总览</button>'+B('info',icon('sidebar')+' 详情')+'</div></div><div id="plane"></div><div class="zoom">'+I('out','minus','缩小')+B('fit','100%','','percent')+I('in','plus','放大')+'</div></section>'
}

// =========================================================================
// 模式 A：聚焦脉络（SVG + DOM 流光连线、前置/后续分层或个人螺旋图）
// =========================================================================
const R=6
const gPrev=new Map()
let gLive=new Map()
let gAnim=0
function cut(A,B,r=R){
 const dx=B[0]-A[0],dy=B[1]-A[1],d=Math.hypot(dx,dy)||1,k=Math.min(r,d/2)
 return [A[0]+dx/d*k,A[1]+dy/d*k,B[0]-dx/d*k,B[1]-dy/d*k]
}
function activeTopics(){
 return unique([...trails.flatMap(t=>t.visited),...notebook.indices(),...practice.visited(),...historyList.filter(r=>!r.removed&&topics[r.i]).map(r=>r.i)]).filter(j=>topics[j])
}
function drawFocusGraph(reset=true,animate=true){
 const plane=$('#plane')
 if(!plane)return
 if(reset){zoomLevel=1;offset=[0,0]}
 const w=plane.clientWidth,h=plane.clientHeight,i=focusId
 const stamp=w+'x'+h+'|'+i+'|'+personal
 if(!reset&&plane.dataset.stamp===stamp)return
 plane.dataset.stamp=stamp
 const weak=practice.issues()
 const narrow=w<620&&h>395,coords=new Map(),edges=[],notes=[],active=activeTopics()
 const graphRoot=$('#graph')
 if(graphRoot){
  graphRoot.querySelector('.masteryBar')?.remove()
  if(personal&&typeof mastery!=='undefined')graphRoot.insertAdjacentHTML('beforeend',mastery.mapBanner())
 }
 if(personal){
  if(!active.length){plane.innerHTML='<div class="empty">'+icon('network')+'<h2>从一个问题开始</h2><p>探索过的知识与已归档的提问会出现在这里。</p>'+B('explore','开始探索','','primary')+'</div>';return}
  active.forEach((j,k)=>{
   const a=k*2.4,r=Math.sqrt(k)*Math.min(w*.238,h*.211,172)
   if(active.length<=4){
    const shift=(active.length-1)/2-k
    coords.set(j,narrow?[w/2,h*.47+shift*Math.min(140,h/active.length)]:[w/2+shift*Math.min(245,w/active.length),h*.46])
   }else coords.set(j,[w/2+Math.cos(a)*r,h/2+Math.sin(a)*r])
   prior[j].filter(b=>active.includes(b)).forEach(b=>edges.push([b,j]))
  })
  historyList.filter(r=>!r.removed).forEach(r=>recordTopics(r).filter(b=>b!==r.i&&active.includes(b)&&!edges.some(e=>e.includes(b)&&e.includes(r.i))).forEach(b=>edges.push([b,r.i])))
 }else{
  coords.set(i,[w/2,h*.49])
  ;[prior[i],after(i)].forEach((group,s)=>{
   const total=group.length
   const limit=narrow?Math.max(2,Math.floor(w/132)):Math.max(2,Math.floor((h-56)/68))
   group=group.slice(0,limit)
   const count=group.length
   const y=narrow?(s?.78:.18):.49,x=narrow?.5:(s?.823:.177)
   if(count)notes.push([narrow?w/2:w*x,narrow?h*y-40:13,(s?afterLabel:beforeLabel)+(total>count?' · 共 '+total+' 项':'')])
   group.forEach((j,k)=>{
    const gap=k-(count-1)/2
    const cx=narrow?w*.5+gap*Math.min(w/count,158):w*x
    const cy=narrow?h*y:h*.52+gap*Math.min((h-48)/count,135)
    coords.set(j,[cx,cy]);edges.push(s?[i,j]:[j,i])
   })
  })
 }
 if(personal){
  const scale=Math.min(1,1.75/Math.sqrt(active.length))
  for(const [j,[x,y]] of coords)coords.set(j,[w/2+(x-w/2)*scale,h/2+(y-h/2)*scale])
 }
 const T=3.6
 const prev=animate?(gLive.size?gLive:gPrev):new Map(),ok=prev.size>0
 const fallback=prev.get(i)||[w/2,h*.49]
 const ghostIds=ok?[...prev.keys()].filter(j=>!coords.has(j)):[]
 const cur=new Map()
 for(const [j,p] of coords)cur.set(j,ok?(prev.get(j)||fallback):p)
 if(ok)for(const j of ghostIds)cur.set(j,prev.get(j))
 const angle=(A,B)=>Math.atan2(B[1]-A[1],B[0]-A[0])*180/Math.PI
 const delay=k=>'-'+(((k*.83)%T).toFixed(2))+'s'
 let markup='<svg><defs><linearGradient id="fg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#87bde7" stop-opacity="0"/><stop offset=".28" stop-color="#87bde7" stop-opacity=".55"/><stop offset=".5" stop-color="#dcefff" stop-opacity="1"/><stop offset=".72" stop-color="#87bde7" stop-opacity=".55"/><stop offset="1" stop-color="#87bde7" stop-opacity="0"/></linearGradient></defs>'
 const haloDelay=new Map(),sparkPairs=[]
 edges.forEach(([a,b],k)=>{
  const A=cur.get(a),B=cur.get(b)
  if(!A||!B)return
  const [x1,y1,x2,y2]=cut(A,B)
  if(!haloDelay.has(b))haloDelay.set(b,delay(k))
  sparkPairs.push([a,b])
  markup+='<line class="edge" data-a="'+a+'" data-b="'+b+'" x1="'+x1.toFixed(1)+'" y1="'+y1.toFixed(1)+'" x2="'+x2.toFixed(1)+'" y2="'+y2.toFixed(1)+'"/>'
  markup+='<g class="spark" style="--x1:'+x1.toFixed(1)+'px;--y1:'+y1.toFixed(1)+'px;--x2:'+x2.toFixed(1)+'px;--y2:'+y2.toFixed(1)+'px;--rot:'+angle(A,B).toFixed(1)+'deg;animation-delay:'+delay(k)+'"><rect x="-52" y="-0.6" width="52" height="1.2" rx="0.6"/></g>'
 })
 markup+='</svg>'
 for(const [x,y,l] of notes)markup+='<small class="key" style="left:'+x+'px;top:'+y+'px">'+l+'</small>'
 if(personal)for(const [j,[x,y]] of coords){
  related(j).slice(-6).forEach((r,k)=>{
   const a=-.85+k*2.4,dx=Math.cos(a)*56,dy=Math.sin(a)*56
   markup+='<button class="leaf" title="'+esc(r.title)+'" aria-label="'+esc(r.title)+'" data-a="record" data-id="'+historyList.indexOf(r)+'" style="left:'+(x+dx)+'px;top:'+(y+dy)+'px;--rot:'+a+'rad"></button>'
  })
 }
 const mAll=typeof mastery!=='undefined'?mastery.allStats():[]
 for(const [j,[x,y]] of coords){
  const count=related(j).length,p=cur.get(j),[hx,hy]=[p[0],p[1]],hd=haloDelay.get(j),ms=mAll[j]
  const mCls=personal&&ms&&ms.status!=='unseen'?' m-'+ms.status:''
  const rCls=personal&&ms?.risk?.length&&ms.status!=='weak'?' m-risk':''
  const warm=personal&&ms&&(ms.status==='weak'||ms.status==='shaky')
  const showHalo=hd&&!warm&&!(personal&&weak.includes(j))
  const subLabel=personal
   ?(weak.includes(j)?'<small class="weakPoint">待练习</small>':
    (ms&&ms.score!=null?'<small>'+esc(ms.label)+' · '+ms.score+'%</small>'+(ms.risk?.length?'<small class="mRiskHint">前置待补</small>':''):(learningStatus(j)?'<small>'+esc(learningStatus(j))+'</small>':'')))
   :(count?' · '+count:'')
  markup+='<button class="pin '+(j===i?'core ':'')+(count||mastered[j]||learningStatus(j)==='验证通过'?'live':'')+mCls+rCls+'" data-a="node" data-id="'+j+'" style="left:'+hx.toFixed(1)+'px;top:'+hy.toFixed(1)+'px">'+(showHalo?'<i class="halo" style="animation-delay:'+hd+'"></i>':'')+'<b></b><span>'+esc(topicName(j))+subLabel+'</span></button>'
 }
 for(const j of ghostIds){
  const [gx,gy]=prev.get(j)
  markup+='<button class="pin ghost" data-id="'+j+'" style="left:'+gx.toFixed(1)+'px;top:'+gy.toFixed(1)+'px"><b></b><span>'+esc(topicName(j))+'</span></button>'
 }
 plane.innerHTML='<div class="world">'+markup+'</div>'
 const world=$('.world')
 const settle=()=>{
  for(const [j,q] of coords){
   const el=plane.querySelector('.pin[data-id="'+j+'"]:not(.ghost)')
   if(el){el.style.left=q[0].toFixed(1)+'px';el.style.top=q[1].toFixed(1)+'px';el.style.transform=''}
  }
  const els=[...plane.querySelectorAll('.world .spark')]
  sparkPairs.forEach(([a,b],n)=>{
   const el=els[n],A=coords.get(a),B=coords.get(b)
   if(!el||!A||!B)return
   const [x1,y1,x2,y2]=cut(A,B)
   el.style.setProperty('--x1',x1.toFixed(1)+'px');el.style.setProperty('--y1',y1.toFixed(1)+'px')
   el.style.setProperty('--x2',x2.toFixed(1)+'px');el.style.setProperty('--y2',y2.toFixed(1)+'px')
   el.style.setProperty('--rot',angle(A,B).toFixed(1)+'deg')
  })
  world.classList.add('flowing');gPrev.clear();for(const [j,p] of coords)gPrev.set(j,p)
  gLive=new Map(coords)
  setTimeout(()=>plane.querySelectorAll('.pin.ghost').forEach(n=>n.remove()),460)
 }
 if(!ok||!animate){settle();transformFocusGraph();return}
 const nodes=[...coords.keys()].map(j=>[j,plane.querySelector('.pin[data-id="'+j+'"]:not(.ghost)')]).filter(n=>n[1])
 const lines=[...plane.querySelectorAll('line.edge')].map(l=>({l,a:+l.dataset.a,b:+l.dataset.b}))
 const t0=performance.now(),span=620,ease=t=>t<.5?16*t*t*t*t*t:1-Math.pow(-2*t+2,5)/2
 cancelAnimationFrame(gAnim)
 gAnim=requestAnimationFrame(function step(now){
  const k=Math.min(1,(now-t0)/span),e=ease(k),pos=new Map()
  for(const [j,p] of cur){const q=coords.get(j)||p;pos.set(j,[p[0]+(q[0]-p[0])*e,p[1]+(q[1]-p[1])*e])}
  gLive=pos
  for(const [j,n] of nodes){const q=pos.get(j);if(!q)continue;n.style.left=q[0].toFixed(1)+'px';n.style.top=q[1].toFixed(1)+'px'}
  for(const {l,a,b} of lines){const A=pos.get(a),B=pos.get(b);if(!A||!B)continue;const [x1,y1,x2,y2]=cut(A,B);l.setAttribute('x1',x1.toFixed(1));l.setAttribute('y1',y1.toFixed(1));l.setAttribute('x2',x2.toFixed(1));l.setAttribute('y2',y2.toFixed(1))}
  if(k<1)gAnim=requestAnimationFrame(step);else settle()
 })
 transformFocusGraph()
}
function transformFocusGraph(){
 const world=$('.world');if(!world)return
 world.style.transform='translate('+offset[0]+'px,'+offset[1]+'px) scale('+zoomLevel+')'
 const pc=$('.percent');if(pc)pc.textContent=Math.round(zoomLevel*100)+'%'
}
function bindFocusGraph(){
 const plane=$('#plane');if(!plane)return
 if(window.graphObserver)window.graphObserver.disconnect()
 window.graphObserver=new ResizeObserver(()=>{
  clearTimeout(window.graphResizeTimer)
  window.graphResizeTimer=setTimeout(()=>drawFocusGraph(false,true),140)
 })
 window.graphObserver.observe(plane)
 plane.onwheel=e=>{e.preventDefault();const r=plane.getBoundingClientRect();graphZoom(Math.exp(-e.deltaY*.002),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)}
 plane.onpointerdown=e=>{if(!e.target.closest('button')){dragState=[e.clientX-offset[0],e.clientY-offset[1]];plane.setPointerCapture(e.pointerId);plane.classList.add('drag')}}
 plane.onpointermove=e=>{if(dragState){offset=[e.clientX-dragState[0],e.clientY-dragState[1]];transformFocusGraph()}}
 plane.onpointerup=plane.onpointercancel=()=>{dragState=null;plane.classList.remove('drag')}
 drawFocusGraph()
}

// =========================================================================
// 模式 B：全景星图（Canvas 力导向，节点可拖拽、点击放大聚焦、克莱因蓝联动）
// =========================================================================
let fNodes=[],fEdges=[],fBuiltKey=''
let fScale=1,fOx=0,fOy=0
let fSelectedId=null,fLastFocusId=undefined,fHoverId=null
let fAnim=null,fCv=null,fCtx=null,fW=0,fH=0,fDpr=1,fRafId=null,fResizeCanvas=null,fZoomTo=null
let fAlpha=.03,fPanning=false,fMoved=false,fDragNode=null
let fDown={x:0,y:0},fPointer={x:0,y:0},fNodeMap=new Map(),fClock=0
const REP=5600,REST=88,SPR=.045,CEN=.005,DAMP=.86,MAXV=30
function fTick(a){
 const ns=fNodes
 for(let i=0;i<ns.length;i++){
  const p=ns[i]
  for(let j=i+1;j<ns.length;j++){
   const q=ns[j],dx=q.x-p.x,dy=q.y-p.y
   let d2=dx*dx+dy*dy;if(d2<1)d2=1
   const d=Math.sqrt(d2),f=REP*a/d2,ux=dx/d,uy=dy/d
   p.vx-=ux*f;p.vy-=uy*f;q.vx+=ux*f;q.vy+=uy*f
  }
 }
 for(const e of fEdges){
  const A=fNodeMap.get(e.a),B=fNodeMap.get(e.b)
  if(!A||!B)continue
  const ex=B.x-A.x,ey=B.y-A.y,dd=Math.sqrt(ex*ex+ey*ey)||1,ff=(dd-REST)*SPR*a,ux=ex/dd,uy=ey/dd
  A.vx+=ux*ff;A.vy+=uy*ff;B.vx-=ux*ff;B.vy-=uy*ff
 }
 for(const n of ns){
  n.vx-=n.x*CEN*a;n.vy-=n.y*CEN*a;n.vx*=DAMP;n.vy*=DAMP
  const v=Math.hypot(n.vx,n.vy);if(v>MAXV){n.vx=n.vx/v*MAXV;n.vy=n.vy/v*MAXV}
  if(n===fDragNode)continue
  n.x+=n.vx;n.y+=n.vy
  n.x=Math.max(-1600,Math.min(1600,n.x));n.y=Math.max(-1600,Math.min(1600,n.y))
 }
}
function buildForceLayout(){
 const ids=personal?activeTopics():topics.map((t,i)=>i).filter(i=>topics[i])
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
 const n=Math.max(1,ids.length),rad=Math.max(160,n*3.2)
 fNodes=ids.map((id,k)=>{
  const a=2*Math.PI*k/n-Math.PI/2
  return {id,x:Math.cos(a)*rad+(Math.random()*6-3),y:Math.sin(a)*rad+(Math.random()*6-3),vx:0,vy:0,deg:degMap.get(id)||0,r:0,vr:1,vc:C_LIGHT.slice(),vs:C_LIGHT_S.slice(),glow:0,ms:null,weakIssue:false,status:null}
 })
 fEdges=edges
 fNodeMap=new Map(fNodes.map(nd=>[nd.id,nd]))
 for(let k=0;k<360;k++)fTick(1)
 const maxDeg=Math.max(1,...fNodes.map(x=>x.deg))
 for(const nd of fNodes)nd.r=4.5+Math.pow(nd.deg/maxDeg,1.5)*7
 fAlpha=.03
}
function fStatusRGB(ms,weakIssue){
 if(weakIssue)return C_WEAK
 if(!ms)return null
 if(ms.status==='weak')return C_WEAK
 if(ms.status==='shaky')return C_SHAKY
 if(ms.status==='solid')return C_SOLID
 if(ms.status==='mastered')return C_MASTERED
 return null
}
function refreshForceMastery(){
 const mAll=typeof mastery!=='undefined'?mastery.allStats():[]
 const weak=typeof practice!=='undefined'?practice.issues():[]
 const weakSet=new Set(weak)
 const graphRoot=$('#graph')
 if(graphRoot){
  graphRoot.querySelector('.masteryBar')?.remove()
  if(personal&&typeof mastery!=='undefined')graphRoot.insertAdjacentHTML('beforeend',mastery.mapBanner())
 }
 for(const n of fNodes){
  n.ms=mAll[n.id]||null
  n.weakIssue=weakSet.has(n.id)
  n.status=fStatusRGB(n.ms,n.weakIssue)
 }
}
function fBbox(){
 let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9
 for(const n of fNodes){x0=Math.min(x0,n.x-n.r);y0=Math.min(y0,n.y-n.r);x1=Math.max(x1,n.x+n.r);y1=Math.max(y1,n.y+n.r)}
 return {w:Math.max(40,x1-x0),h:Math.max(40,y1-y0),cx:(x0+x1)/2,cy:(y0+y1)/2}
}
function fFitScale(){
 if(!fNodes.length)return 1
 const b=fBbox()
 return Math.min(2.6,Math.max(.35,Math.min(fW/b.w,fH/b.h)*.9))
}
function fFitTransform(){const b=fBbox(),s=fFitScale();return {s,ox:fW/2-b.cx*s,oy:fH/2-b.cy*s}}
function fFocusTransform(id){
 const nd=fNodes.find(n=>n.id===id)
 if(!nd)return fFitTransform()
 const s=Math.min(2.8,Math.max(1.5,fFitScale()*2.8))
 return {s,ox:fW/2-nd.x*s,oy:fH/2-nd.y*s}
}
function fAnimateTo(to,dur){fZoomTo=null;fAnim={t0:performance.now(),dur,fo:fOx,ft:fOy,fs:fScale,to:to.ox,tt:to.oy,ts:to.s}}
function fStepAnim(now){
 if(!fAnim)return
 const k=Math.min(1,(now-fAnim.t0)/fAnim.dur),e=k<.5?16*k*k*k*k*k:1-Math.pow(-2*k+2,5)/2
 fOx=fAnim.fo+(fAnim.to-fAnim.fo)*e;fOy=fAnim.ft+(fAnim.tt-fAnim.ft)*e;fScale=fAnim.fs+(fAnim.ts-fAnim.fs)*e
 if(k>=1)fAnim=null
}
function fApplyView(animate,dur){
 if(!fW||!fH)return
 const to=fSelectedId==null?fFitTransform():fFocusTransform(fSelectedId)
 if(animate)fAnimateTo(to,dur||(fSelectedId==null?720:820))
 else{fScale=to.s;fOx=to.ox;fOy=to.oy;fAnim=null;fZoomTo=null}
}
function fHighlightSet(){
 const f=fSelectedId??fHoverId
 if(f==null)return null
 return new Set([f,...(prior[f]||[]),...after(f),...(personal?(fNodeMap.get(f)?.ms?.risk||[]):[])])
}
function updateForceVisuals(){
 const focus=fSelectedId??fHoverId
 const HSet=fHighlightSet()
 for(const n of fNodes){
  let tr,tc,ts,glow=0
  if(!HSet){
   tr=n.weakIssue?1.1:1
   tc=(personal&&n.status)||C_LIGHT
   ts=(personal&&n.status)||C_LIGHT_S
  }else if(n.id===focus){
   tr=n.id===fSelectedId?1.36:1.2;tc=C_KLEIN;ts=C_KLEIN_S
   if(n.id===fSelectedId)glow=.74+.26*Math.sin(fClock*3.4)
  }else if(HSet.has(n.id)){tr=1.16;tc=C_KLEIN;ts=C_KLEIN_S}
  else{tr=.66;tc=C_GRAY;ts=C_GRAY_S}
  n.vr+=(tr-n.vr)*.16;n.vc=lerp3(n.vc,tc,.16);n.vs=lerp3(n.vs,ts,.16);n.glow=glow
 }
 for(const e of fEdges){
  let ta,tc
  if(!HSet){ta=.34;tc=C_EDGE}
  else if(e.a===focus||e.b===focus){ta=.8;tc=C_KLEIN}
  else if(HSet.has(e.a)&&HSet.has(e.b)){ta=.46;tc=C_KLEIN}
  else if(HSet.has(e.a)||HSet.has(e.b)){ta=.2;tc=C_KLEIN}
  else{ta=.1;tc=C_GRAY}
  e.alpha+=(ta-e.alpha)*.16;e.c=lerp3(e.c,tc,.16)
 }
}
function drawForce(){
 if(!fCtx)return
 fCtx.setTransform(fDpr,0,0,fDpr,0,0)
 fCtx.clearRect(0,0,fW,fH)
 fCtx.lineCap='round'
 const pos=new Map(fNodes.map(n=>[n.id,n]))
 for(const e of fEdges){
  const A=pos.get(e.a),B=pos.get(e.b);if(!A||!B)continue
  fCtx.strokeStyle=rgba(e.c,e.alpha);fCtx.lineWidth=e.alpha>.5?1.7:e.alpha>.28?1.3:1.05
  fCtx.beginPath();fCtx.moveTo(A.x*fScale+fOx,A.y*fScale+fOy);fCtx.lineTo(B.x*fScale+fOx,B.y*fScale+fOy);fCtx.stroke()
 }
 const HSet=fHighlightSet()
 const focus=fSelectedId??fHoverId
 const fsK=Math.min(1.5,Math.max(.45,fScale/(fFitScale()||1)))
 for(const n of fNodes){
  const sx=n.x*fScale+fOx,sy=n.y*fScale+fOy,r=Math.max(1,n.vr*n.r*fScale)
  fCtx.save()
  if(n.glow>0){fCtx.shadowColor='rgba(0,47,167,'+n.glow.toFixed(2)+')';fCtx.shadowBlur=16*Math.min(fScale,2)}
  fCtx.fillStyle=rgba(n.vc,1);fCtx.beginPath();fCtx.arc(sx,sy,r,0,6.2832);fCtx.fill()
  fCtx.restore()
  fCtx.strokeStyle=rgba(n.vs,1);fCtx.lineWidth=1.4;fCtx.stroke()
  if(n.glow>0){fCtx.beginPath();fCtx.arc(sx,sy,r+4*Math.min(fScale,2),0,6.2832);fCtx.strokeStyle='rgba(0,47,167,.35)';fCtx.lineWidth=1.2;fCtx.stroke()}
  if(personal&&n.ms?.risk?.length&&n.ms.status!=='weak'){
   fCtx.beginPath();fCtx.arc(sx,sy,r+2.6,0,6.2832);fCtx.strokeStyle='#f6c98e';fCtx.lineWidth=2.1;fCtx.stroke()
  }
 }
 const labels=[]
 for(const n of fNodes){
  const sx=n.x*fScale+fOx,sy=n.y*fScale+fOy,r=Math.max(1,n.vr*n.r*fScale)
  const hot=n.id===fSelectedId||n.id===focus||(HSet&&HSet.has(n.id))
  const fs=Math.round((n.id===fSelectedId?13:hot?11.5:10.5)*fsK)
  const lbl=topicName(n.id)
  const sub=n.weakIssue?'待练习':(personal&&n.ms&&n.ms.score!=null?n.ms.label+' · '+n.ms.score+'%'+(n.ms.risk?.length?' · 前置待补':''):'')
  const showSub=sub&&(fs>=8||hot)
  fCtx.font='500 '+fs+'px system-ui,-apple-system,"Segoe UI",sans-serif'
  const w=fCtx.measureText(lbl).width
  const subFs=Math.max(8,Math.round(fs*.82))
  const h=fs+4+(showSub?subFs+3:0)
  const ax=sx,ay=sy+r+5+h/2
  labels.push({lbl,sub:showSub?sub:'',fs,subFs,w,h,hot,cx:ax,cy:ay,weak:n.weakIssue})
 }
 fCtx.textAlign='center';fCtx.textBaseline='top'
 for(const L of labels){
  fCtx.font='500 '+L.fs+'px system-ui,-apple-system,"Segoe UI",sans-serif'
  fCtx.fillStyle=L.hot?'#002fa7':'rgba(92,99,112,.82)'
  fCtx.fillText(L.lbl,L.cx,L.cy-L.h/2)
  if(L.sub){
   fCtx.font='500 '+L.subFs+'px system-ui,-apple-system,"Segoe UI",sans-serif'
   fCtx.fillStyle=L.hot?L.weak?'#b05e17':'#2b4d86':L.weak?'#975c21':'rgba(92,99,112,.75)'
   fCtx.fillText(L.sub,L.cx,L.cy-L.h/2+L.fs+3)
  }
 }
 const pc=$('.percent');if(pc)pc.textContent=Math.round(fScale*100)+'%'
}
function hitForceNode(mx,my){
 for(const n of fNodes){
  const sx=n.x*fScale+fOx,sy=n.y*fScale+fOy,r=Math.max(8,n.vr*n.r*fScale)
  if((mx-sx)*(mx-sx)+(my-sy)*(my-sy)<=r*r)return n
 }
 return null
}
function selectForceNode(id){
 if(id==null)return
 if(id===fSelectedId){if(panel!=='chat'&&typeof info==='function')info();return}
 if(Array.isArray(nodeStack))nodeStack.push(focusId)
 focusId=id;fSelectedId=id;fLastFocusId=id
 fAlpha=Math.max(fAlpha,.5)
 if(panel==='chat'&&typeof chatContext==='function')chatContext()
 else if(typeof info==='function')info()
 if(fResizeCanvas)fResizeCanvas()
 fApplyView(true);drawForce()
}
function overview(){
 if(mapStyle!=='force'){drawFocusGraph(true,true);return}
 fSelectedId=null;fLastFocusId=focusId
 fApplyView(true);drawForce()
}
function fSmoothZoom(){
 const z=fZoomTo.s
 if(Math.abs(z-fScale)<.002){fScale=z;fZoomTo=null;return}
 const px=fZoomTo.mx,py=fZoomTo.my
 const wx=(px-fOx)/fScale,wy=(py-fOy)/fScale
 fScale=fScale+(z-fScale)*.3
 fOx=px-wx*fScale;fOy=py-wy*fScale
}
function stopForceLoop(){
 if(fRafId!=null)cancelAnimationFrame(fRafId)
 fRafId=null;fCv=null;fCtx=null;fAnim=null;fZoomTo=null;fPanning=false;fDragNode=null;fHoverId=null
}
function forceLoop(){
 if(mapStyle!=='force'||!fCv||!fCv.isConnected){fRafId=null;return}
 if(fAnim)fStepAnim(performance.now())
 fClock=performance.now()/1000
 if(fZoomTo)fSmoothZoom()
 if(fAlpha>.004&&!fPanning){fTick(fAlpha);fAlpha+=(.03-fAlpha)*.01}
 updateForceVisuals();drawForce()
 fRafId=requestAnimationFrame(forceLoop)
}
function bindForceGraph(){
 fAnim=null;fZoomTo=null
 const plane=$('#plane');if(!plane)return
 if(!plane.querySelector('canvas'))plane.innerHTML='<canvas></canvas>'
 fCv=plane.querySelector('canvas');fCtx=fCv.getContext('2d');fDpr=Math.min(2,window.devicePixelRatio||1)
 const size=()=>{fW=plane.clientWidth;fH=plane.clientHeight;if(!fCv)return;fCv.width=Math.round(fW*fDpr);fCv.height=Math.round(fH*fDpr);fCv.style.width=fW+'px';fCv.style.height=fH+'px'}
 fResizeCanvas=size;size()
 if(window.graphObserver)window.graphObserver.disconnect()
 window.graphObserver=new ResizeObserver(()=>{
  clearTimeout(window.graphResizeTimer)
  window.graphResizeTimer=setTimeout(()=>{
   if(mapStyle!=='force')return
   const pw=fW,ph=fH;size();if(fW!==pw||fH!==ph)fApplyView(true,280);drawForce()
  },60)
 })
 window.graphObserver.observe(plane)
 plane.onwheel=e=>{e.preventDefault();const r=plane.getBoundingClientRect();graphZoom(Math.exp(-e.deltaY*.002),e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)}
 plane.onpointerdown=e=>{
  fZoomTo=null
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  fDown={x:mx,y:my};fPointer={x:mx,y:my};fMoved=false
  const hit=hitForceNode(mx,my)
  if(hit){fDragNode=hit;hit.vx=0;hit.vy=0;fAlpha=Math.max(fAlpha,.35);fAnim=null}
  else fPanning=true
  try{plane.setPointerCapture(e.pointerId)}catch(_){}
 }
 plane.onpointermove=e=>{
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  if(fDragNode){
   fDragNode.x=(mx-fOx)/fScale;fDragNode.y=(my-fOy)/fScale
   if(Math.hypot(mx-fDown.x,my-fDown.y)>4)fMoved=true
   fAlpha=Math.max(fAlpha,.25);drawForce();return
  }
  if(fPanning){
   fOx+=mx-fPointer.x;fOy+=my-fPointer.y;fPointer={x:mx,y:my};fAnim=null
   if(Math.hypot(mx-fDown.x,my-fDown.y)>4)fMoved=true
   drawForce();return
  }
  const h=hitForceNode(mx,my);fHoverId=h?h.id:null
  plane.style.cursor=fHoverId!=null?'pointer':'grab'
 }
 plane.onpointerup=e=>{
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  const was=fDragNode
  if(fPanning){fPanning=false;if(!fMoved)overview()}
  else if(was){fDragNode=null;fAlpha=Math.max(fAlpha,.2);if(!fMoved)selectForceNode(was.id)}
  else if(!fMoved){const h=hitForceNode(mx,my);if(h)selectForceNode(h.id)}
  try{plane.releasePointerCapture(e.pointerId)}catch(_){}
 }
 plane.ondblclick=e=>{
  if(fPanning)return
  const r=plane.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top
  const h=hitForceNode(mx,my)
  if(!h||h.id!==fSelectedId)return
  const nd=fNodes.find(n=>n.id===h.id)
  if(nd){const s=Math.min(3.4,fScale*1.14);fAnimateTo({s,ox:fW/2-nd.x*s,oy:fH/2-nd.y*s},900)}
 }
 plane.onpointercancel=()=>{fPanning=false;fDragNode=null;fMoved=false}
 plane.onpointerleave=()=>{fHoverId=null}
 drawForceGraph()
 if(fRafId==null)fRafId=requestAnimationFrame(forceLoop)
}
function drawForceGraph(reset=false,animate=true){
 const plane=$('#plane');if(!plane)return
 const ids=personal?activeTopics():topics.map((t,i)=>i).filter(i=>topics[i])
 const key=bookId+':'+(personal?'p:'+ids.join(','):'l:'+topics.length)
 if(personal&&!ids.length){
  stopForceLoop();fBuiltKey=''
  const graphRoot=$('#graph')
  if(graphRoot){
   graphRoot.querySelector('.masteryBar')?.remove()
   if(typeof mastery!=='undefined')graphRoot.insertAdjacentHTML('beforeend',mastery.mapBanner())
  }
  plane.innerHTML='<div class="empty">'+icon('network')+'<h2>从一个问题开始</h2><p>探索过的知识与已归档的提问会出现在这里。</p>'+B('explore','开始探索','','primary')+'</div>'
  return
 }
 if(!fCv||fCv.parentElement!==plane){bindForceGraph();return}
 const rebuilt=(key!==fBuiltKey)
 if(rebuilt){buildForceLayout();fBuiltKey=key}
 refreshForceMastery()
 const fresh=(fLastFocusId===undefined)
 const focusChanged=focusId!==fLastFocusId
 if(fresh)fSelectedId=null
 else if(focusChanged)fSelectedId=focusId
 else if(reset||rebuilt)fSelectedId=null
 if(fSelectedId!=null&&!fNodes.some(n=>n.id===fSelectedId))fSelectedId=null
 fLastFocusId=focusId
 fApplyView(animate&&!fresh&&!rebuilt)
 drawForce()
}

// =========================================================================
// 统一入口与双模式切换（聚焦 <-> 全景）
// =========================================================================
function setMapStyle(next){
 if(next!=='focus'&&next!=='force')return
 if(next===mapStyle)return
 mapStyle=next
 try{localStorage.setItem(MAP_STYLE_KEY,next)}catch{}
 cancelAnimationFrame(gAnim)
 stopForceLoop()
 const root=$('#graph')
 if(root){
  root.querySelector('[data-a="mapFocus"]')?.classList.toggle('on',next==='focus')
  root.querySelector('[data-a="mapForce"]')?.classList.toggle('on',next==='force')
  const ov=root.querySelector('[data-a="overview"]');if(ov)ov.hidden=(next!=='force')
 }
 const plane=$('#plane')
 if(plane){
  plane.innerHTML='';plane.dataset.stamp='';plane.style.cursor=''
  plane.ondblclick=null;plane.onpointerleave=null
  plane.onpointerdown=null;plane.onpointermove=null;plane.onpointerup=null;plane.onpointercancel=null
  plane.onwheel=null;plane.classList.remove('drag')
 }
 if(next==='force'){fLastFocusId=undefined;fSelectedId=null;fBuiltKey=''}
 bindGraph()
 if(typeof toast==='function')toast(next==='force'?'已切换：全景星图（可拖拽节点、点击聚焦）':'已切换：聚焦脉络（流光前置/后续）')
}
function drawGraph(reset=true,animate=true){
 if(mapStyle==='force')drawForceGraph(reset,animate)
 else drawFocusGraph(reset,animate)
}
function bindGraph(){
 if(mapStyle==='force')bindForceGraph()
 else bindFocusGraph()
}
function graphZoom(k,x=0,y=0){
 if(mapStyle==='force'){
  fAnim=null
  const z=Math.min(3,Math.max(.3,(fZoomTo?fZoomTo.s:fScale)*k))
  fZoomTo={s:z,mx:fW/2+x,my:fH/2+y}
  return
 }
 const z=Math.min(2.6,Math.max(.4,zoomLevel*k))
 offset=[x-(x-offset[0])*z/zoomLevel,y-(y-offset[1])*z/zoomLevel];zoomLevel=z;transformFocusGraph()
}
