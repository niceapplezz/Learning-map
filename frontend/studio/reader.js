let findTerm='',selectionIds=[],pdf,PDF,renderId=0,bookScale=1,resizer,cover='',pdfReady,backPages=[],selectedText='',scrollYratio=0,zoomTimer=0,browse=false
async function openPDF(file){
 PDF=await import('./node_modules/pdfjs-dist/build/pdf.min.mjs')
 PDF.GlobalWorkerOptions.workerSrc='./node_modules/pdfjs-dist/build/pdf.worker.min.mjs'
 const options={cMapUrl:'./node_modules/pdfjs-dist/cmaps/',cMapPacked:true,standardFontDataUrl:'./node_modules/pdfjs-dist/standard_fonts/',isEvalSupported:false}
 const task=PDF.getDocument({...options,...(file?{data:await file.arrayBuffer()}:{url:'textbook.pdf'})})
 const doc=await task.promise
 if(doc.numPages!==746)throw Error('请选择这本书的 746 页中文版')
 pdf=doc
 const first=await pdf.getPage(1),v=first.getViewport({scale:1.5})
 const page=document.createElement('canvas');page.width=v.width;page.height=v.height
 await first.render({viewport:v,canvasContext:page.getContext('2d')}).promise
 const img=document.createElement('canvas');img.width=360;img.height=503
 const wide=v.width>v.height
 img.getContext('2d').drawImage(page,wide?v.width*.516:0,wide?v.height*.066:0,wide?v.width*.305:v.width,wide?v.height*.854:v.height,0,0,img.width,img.height)
 cover=img.toDataURL('image/jpeg',.92)
 document.querySelectorAll('.cover img').forEach(el=>el.src=cover)
}
function pdfView(){
 return '<section id="reader"><div class="readbar">'+I('toc','sidebar','教材目录')+I('fullsearch','search','搜索全书')+I('return','back','返回上一处')+'<div class="pagebar">'+I('prev','left','上一页')+'<input id="page" type="number" aria-label="PDF 页码" min="1" max="746" value="'+pageNum+'"><small>/ 746</small>'+I('next','right','下一页')+'</div>'+I('smaller','minus','缩小页面')+I('larger','plus','放大页面')+I('mark','star','添加或移除书签',state.bookmarks.includes(pageNum)?'marked':'')+I('browse','eye',browse?'退出浏览模式（恢复文字选中）':'浏览模式（只翻页，不选中文字）',browse?'marked':'')+'</div><button class="wake" data-a="wake" aria-label="显示阅读工具">'+icon('down')+'</button><div id="viewport"><div id="paper"></div></div></section>'
}
async function paintPDF(){
 const paper=$('#paper'),vp=$('#viewport')
 if(!paper)return
 const id=++renderId
 if(!pdf)paper.innerHTML='<p class="loading">正在打开原书…</p>'
 try{
  await pdfReady
  if(!pdf)throw Error()
  const page=await pdf.getPage(pageNum)
  if(id!==renderId||!paper.isConnected)return
  const natural=page.getViewport({scale:1}),scale=Math.min(870,Math.max(310,vp.clientWidth-44))*bookScale/natural.width
  const viewport=page.getViewport({scale}),dpr=Math.max(1.5,Math.min(2,devicePixelRatio))
  const canvas=document.createElement('canvas'),layer=document.createElement('div')
  layer.className='textLayer'
  canvas.width=Math.round(viewport.width*dpr);canvas.height=Math.round(viewport.height*dpr)
  await page.render({canvasContext:canvas.getContext('2d'),viewport,transform:[dpr,0,0,dpr,0,0]}).promise
  if(id!==renderId||!paper.isConnected)return
  const cssW=Math.round(viewport.width),cssH=Math.round(viewport.height)
  paper.style.cssText='width:'+cssW+'px;height:'+cssH+'px;--scale-factor:'+scale
  paper.replaceChildren(canvas,layer)
  const top=Math.round(scrollYratio*paper.offsetHeight)
  if(Math.abs(vp.scrollTop-top)>1)vp.scrollTop=top
  await new PDF.TextLayer({textContentSource:page.streamTextContent(),container:layer,viewport}).render()
  const bookmarks=state.highlights.filter(a=>a.page===pageNum)
  let spanNo=0
  for(const span of layer.querySelectorAll('span')){
   const txt=span.textContent.trim()
   if(txt&&bookmarks.some(a=>a.ids?.includes(spanNo)))span.classList.add('highlight')
   if(findTerm&&txt.toLowerCase().includes(findTerm.toLowerCase()))span.classList.add('match')
   spanNo++
  }
 }catch(err){
  if(paper.querySelector('canvas'))return
  paper.innerHTML='<div class="loading"><p>请载入《C Primer Plus》第 6 版中文 PDF（746 页）</p>'+B('file','选择本机 PDF','','primary')+'</div>'
 }
}
// 缩放按 B 方案：不拉伸预览，只防抖，松手后才重绘一张清晰的
function zoomPDF(){clearTimeout(zoomTimer);zoomTimer=setTimeout(()=>{$('#paper')&&paintPDF()},160)}
function bindPDF(){
 const vp=$('#viewport');if(!vp)return
 if(resizer)resizer.disconnect()
 let timer
 resizer=new ResizeObserver(()=>{const fit=vp.clientWidth+'x'+vp.clientHeight;if(fit===vp.dataset.fit)return;vp.dataset.fit=fit;clearTimeout(timer);timer=setTimeout(paintPDF,65)})
 resizer.observe(vp)
 bindFlip()
 const reader=vp.closest('#reader'),bar=reader.querySelector('.readbar')
 let lastY=vp.scrollTop
 const wake=()=>reader.classList.remove('quiet')
 vp.onpointermove=e=>{if(e.pointerType==='mouse'&&e.clientY-vp.getBoundingClientRect().top<28)wake()}
 reader.onfocusin=e=>{if(bar.contains(e.target))wake()}
 vp.onclick=e=>{
  if(getSelection().isCollapsed&&e.detail===1)wake()
 }
 vp.onscroll=()=>{
  const y=vp.scrollTop
  if(y<44||y<lastY-9||y+vp.clientHeight>=vp.scrollHeight-2){wake();lastY=y}
  else if(y>lastY+32){
   if(!bar.matches(':hover')&&!bar.querySelector('input:focus,button:focus-visible')&&y>68)reader.classList.add('quiet')
   lastY=y
  }
 if(!$('#paper')?.offsetHeight)return;scrollYratio=vp.scrollTop/Math.max(1,$('#paper').offsetHeight);state.ratio=scrollYratio;$('#float').hidden=true}
 $('#page').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
 $('#page').onchange=e=>movePage(+e.target.value)
 vp.onpointerup=()=>setTimeout(()=>{
  if(browse)return
  const s=getSelection(),txt=s.toString().trim()
  if(!txt||!s.rangeCount||!vp.contains(s.anchorNode))return
  selectedText=txt.slice(0,1200)
  selectionIds=Array.from(vp.querySelectorAll('.textLayer span')).flatMap((el,i)=>s.getRangeAt(0).intersectsNode(el)?[i]:[])
  const box=s.getRangeAt(0).getBoundingClientRect(),f=$('#float')
  f.innerHTML=B('explain',icon('spark')+' 提问')+B('findmap','知识关联')+B('highlight','高亮')+B('note','笔记')
  f.hidden=false;f.style.left=Math.max(6,Math.min(innerWidth-f.offsetWidth-8,box.left))+'px';f.style.top=Math.max(65,box.top-51)+'px'
 },0)
}
function movePage(n,remember=true,ratio=0){
 if(!Number.isInteger(n)||n<1||n>746){if($('#page'))$('#page').value=pageNum;return}
 rememberReading(pageNum)
 if(remember&&pageNum!==n)backPages.push({pageNum,scrollYratio,focusId})
 $('#reader')?.classList.remove('quiet')
 scrollYratio=ratio;pageNum=n;state.page=n;rememberReading(n);state.ratio=ratio;focusId=pageTopic(n);state.started=true;save()
 selectedText='';$('#float').hidden=true
 if(!$('#reader')){screen='reader';render()}
 else{
  $('#page').value=n
  $('[data-a="mark"]').classList.toggle('marked',state.bookmarks.includes(n))
  $('#location').textContent=locationName()
  paintPDF();drawGraph()
 }
 if(panel==='info')info()
 if(panel==='chat')chatContext()
}
function restorePage(){
 const p=backPages.pop()
 if(!p)return toast('还没有其他阅读位置')
 movePage(p.pageNum,false,p.scrollYratio);focusId=p.focusId;drawGraph();if(panel==='chat')chatContext()
}
function locationName(){const c=chapterAt(pageNum);return c?(isNaN(+c.number)?'附录 ':'第 ')+c.number+(isNaN(+c.number)?'　':' 章　')+c.title:'封面与前言'}
function toggleMark(){
 state.bookmarks=state.bookmarks.includes(pageNum)?state.bookmarks.filter(p=>p!==pageNum):[pageNum,...state.bookmarks]
 save();$('[data-a="mark"]').classList.toggle('marked',state.bookmarks.includes(pageNum));toast(state.bookmarks.includes(pageNum)?'已保存书签':'已移除书签')
}
// 浏览模式：只翻页、禁用文字选中，避免拖拽翻页和选中打架
function setBrowse(on){
 browse=on
 $('#viewport')?.classList.toggle('browse',on)
 if(on){getSelection()?.removeAllRanges();$('#float').hidden=true}
 const b=$('[data-a="browse"]')
 if(b){const t=on?'退出浏览模式（恢复文字选中）':'浏览模式（只翻页，不选中文字）';b.classList.toggle('marked',on);b.title=t;b.setAttribute('aria-label',t)}
 toast(on?'浏览模式：拖拽只翻页':'已退出浏览模式，可正常选中文字')
}
$('#file').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 pdfReady=openPDF(file).catch(e=>toast(e.message))
 await pdfReady;paintPDF()
}

// —— v0.7 拖拽翻页：指针跟手（acos 映射）+ 自适应条数 + 圆柱卷曲 + 弹簧回弹 ——
let flip=null
const FLIP_MIN=14
function stripCount(w){return Math.max(14,Math.min(34,Math.round(w/16)))}
function angleFromDx(dx,pw){const r=Math.min(1,Math.abs(dx)/Math.max(1,pw));return Math.acos(1-r)*180/Math.PI}
function flipAngle(a){
 const f=flip
 if(!f)return
 f.angle=a
 const sign=f.dir===1?-1:1
 const n=f.strips.length
 const curl=Math.min(a*.68,74),base=a-curl,step=curl/n
 const lift=Math.min(1,a/110)
 for(let k=0;k<n;k++){
  const el=f.strips[k]
  el.style.transform='rotateY('+(sign*(k?step:base)).toFixed(2)+"deg)"
  const mid=Math.sin(Math.PI*(k+1)/(n+1))
  el.style.setProperty('--shade',(Math.min(.75,(a/180))*(.22+.78*mid)).toFixed(3))
 }
 f.el.style.boxShadow=(8+34*lift).toFixed(1)+'px '+(16+54*lift).toFixed(1)+'px '+(20+60*lift).toFixed(1)+'px rgba(20,50,82,'+(.16+.34*lift).toFixed(2)+')'
}
function buildSheet(src,w,h,dir){
 const wrap=document.createElement('div')
 wrap.className='flip';wrap.dataset.dir=String(dir)
 wrap.style.cssText='width:'+w+'px;height:'+h+'px'
 const n=stripCount(w),sw=w/n,kf=src.width/Math.max(1,w),cw=Math.max(1,Math.round(sw*kf))
 const strips=[]
 let parent=wrap
 for(let k=0;k<n;k++){
  const i=dir===1?k:n-1-k
  const el=document.createElement('div')
  el.className='strip'
  el.style.width=sw+'px'
  el.style.transformOrigin=(dir===1?'0% 50%':'100% 50%')
  if(k===0) el.style[dir===1?'left':'right']='0px'
  else el.style[dir===1?'left':'right']='100%'
  const c=document.createElement('canvas')
  c.width=cw;c.height=src.height
  c.getContext('2d').drawImage(src,Math.round(i*sw*kf),0,cw,src.height,0,0,cw,src.height)
  el.appendChild(c)
  parent.appendChild(el);parent=el
  strips.push(el)
 }
 return {wrap,strips}
}
async function flipRender(n){
 await pdfReady
 const page=await pdf.getPage(n),nat=page.getViewport({scale:1})
 const scale=Math.min(870,Math.max(310,$('#viewport').clientWidth-44))*bookScale/nat.width
 const vp=page.getViewport({scale}),dpr=Math.max(1.5,Math.min(2,devicePixelRatio))
 const c=document.createElement('canvas')
 c.width=Math.round(vp.width*dpr);c.height=Math.round(vp.height*dpr)
 c.className='flip-under'
 await page.render({canvasContext:c.getContext('2d'),viewport:vp,transform:[dpr,0,0,dpr,0,0]}).promise
 return c
}
function flipBegin(dir,dx){
 const p=$('#paper'),vp=$('#viewport')
 if(!p||!vp||flip)return null
 const cv=p.querySelector('canvas'),target=pageNum+dir
 if(!cv||target<1||target>746)return null
 const w=cv.style.width||cv.offsetWidth+'px',h=cv.style.height||cv.offsetHeight+'px'
 const under=document.createElement('canvas')
 under.className='flip-under';under.width=cv.width;under.height=cv.height
 const sheet=buildSheet(cv,cv.offsetWidth||parseFloat(w),cv.offsetHeight||parseFloat(h),dir)
 const el=sheet.wrap
 p.classList.add('flipping')
 p.insertBefore(under,p.firstChild)
 p.appendChild(el)
 flip={el,under,front:cv,dir,angle:0,target,strips:sheet.strips,w:cv.width,h:cv.height}
 vp.style.userSelect='none'
 flipAngle(angleFromDx(dx,p.clientWidth))
 const token=flip
 flipRender(target).then(c=>{
  if(flip!==token)return
  c.style.width=w;c.style.height=h
  token.under.replaceWith(c);token.under=c
 }).catch(()=>{})
 return flip
}
function flipDetach(commit){
 const p=$('#paper'),vp=$('#viewport'),f=flip
 flip=null
 if(!f||!p)return
 f.under?.remove()
 f.el.remove()
 p.classList.remove('flipping')
 if(vp)vp.style.removeProperty('user-select')
 if(commit)return
 if(f.front&&!p.querySelector('canvas'))p.insertBefore(f.front,p.firstChild)
}
function flipEnd(vx){
 const f=flip
 if(!f)return
 const done=Math.abs(f.angle)>=52||Math.abs(vx)>.5
 const to=done?180:0,from=f.angle,t0=performance.now(),dur=done?420:380
 const c1=1.70158,c3=c1+1
 const step=now=>{
  if(flip!==f)return
  const t=Math.min(1,(now-t0)/dur)
  let e
  if(done)e=t*t*t
  else{const q=t-1;e=1+c3*q*q*q+c1*q*q}
  flipAngle(from+(to-from)*e)
  if(t<1)requestAnimationFrame(step)
  else{const tg=f.target;flipDetach(done);if(done)movePage(tg)}
 }
 requestAnimationFrame(step)
}
function bindFlip(){
 const vp=$('#viewport')
 if(!vp||vp.dataset.flipBound)return
 vp.dataset.flipBound='1'
 let down=null
 vp.addEventListener('pointerdown',e=>{
  if(e.button!==0||flip)return
  if(!browse&&!getSelection().isCollapsed)return
  down={x:e.clientX,lastX:e.clientX,vx:0,lastT:performance.now(),id:e.pointerId}
 },true)
 vp.addEventListener('pointermove',e=>{
  if(!down)return
  if(!flip){
   const dx=e.clientX-down.x,dy=e.clientY-down.y
   if(Math.abs(dx)<FLIP_MIN||Math.abs(dx)<Math.abs(dy)*1.4)return
   const dir=dx<0?1:-1
   if(!flipBegin(dir,Math.abs(dx)))return
   try{vp.setPointerCapture(down.id)}catch(err){}
  }
  e.preventDefault()
  const now=performance.now(),dt=Math.max(16,now-down.lastT)
  down.vx=(e.clientX-down.lastX)/dt
  down.lastX=e.clientX;down.lastT=now
  flipAngle(angleFromDx(e.clientX-down.x,flip.el.offsetWidth))
 },true)
 const up=()=>{
  if(!down)return
  const vx=down.vx
  down=null
  if(flip)flipEnd(vx)
 }
 vp.addEventListener('pointerup',up,true)
 vp.addEventListener('pointercancel',up,true)
}
