const activeBook=window.studioLibrary.active
const bookId=activeBook.meta.id,pageCount=activeBook.meta.pages
const assetURL=(id,name)=>window.studioLibrary.assets?.[id]?.[name]||'/books/'+id+'/'+name
const storagePrefix=id=>'learning.studio.v1.'+id+'.'
const $=s=>document.querySelector(s),{topics,entries,areas}=activeBook
const byNum=Object.fromEntries(entries.map(e=>[e.number,e]))
const owner=e=>topics.findIndex(t=>t.id===e?.topic_id)
const unique=a=>[...new Set(a)]
const chapters=entries.filter(e=>!e.number.includes('.'))
const offline=activeBook.offline||{}
const library=offline.answers||[],conceptLinks=offline.links||{},sources=offline.sources||{}
const suggestionsFor=i=>{
 const order=offline.suggestions||library.map((_,k)=>k)
 const first=order.find(k=>library[k]?.[0]===i||conceptLinks[k]?.includes(i))
 return unique([first,...order]).filter(k=>library[k]).slice(0,3)
}
// Migrate older local data once. Never let a package choose another book's storage.
const legacyId='7af8b61e5371599e40293a63825080158d3203e77264ec39ffe4e89dc75e49ba'
if(window.studioLibrary.items.some(m=>m.id===legacyId)){
 const prefix=storagePrefix(legacyId)
 try{
  if(!localStorage.getItem(prefix+'migrated')){
   for(const k of ['work','personal','sample','trails','trails.recovery','inbox.v1','notebook.v1','practice.v1']){
    const old=localStorage.getItem('learning.studio.v1.'+k)
    if(old!==null&&localStorage.getItem(prefix+k)===null)localStorage.setItem(prefix+k,old)
   }
   localStorage.setItem(prefix+'migrated','1')
  }
 }catch{ /* The original data remains untouched if browser storage is full. */ }
}
function lesson(k){
 const [i,title,q,summary,detail,,ref]=library[k]
 return {i,title,q,summary,answer:summary+'\n\n'+detail,ref:ref||topics[i].refs[0],k}
}
let scope='personal',historyList,notes,mastered,auth=null,busy=false
const AUTH_SESSION_KEY='learning.studio.auth.v1'
function saveAuthSession(a){
 auth=a
 try{if(a)sessionStorage.setItem(AUTH_SESSION_KEY,JSON.stringify(a));else sessionStorage.removeItem(AUTH_SESSION_KEY)}catch{}
}
function loadAuthSession(){
 try{
  const saved=JSON.parse(sessionStorage.getItem(AUTH_SESSION_KEY)||'null')
  if(!saved?.base||!saved?.token)return null
  auth=saved
  if(saved.subjects?.length&&!saved.localProxy){
   const title=activeBook.meta.book
   const match=saved.subjects.find(s=>s.name===title)
   if(match){auth.subject=match.id;auth.name=match.name}
  }
  return auth
 }catch{return null}
}
loadAuthSession()
function localStorageSafe(key,value){
 try{if(value===undefined)return localStorage.getItem(storagePrefix(bookId)+key);localStorage.setItem(storagePrefix(bookId)+key,value);return true}catch{if(value!==undefined)alert('无法保存到本机，请检查浏览器存储权限。')}
}
function loadData(){
 const data=JSON.parse(localStorageSafe(scope)||'null')
 historyList=data?.list??(scope==='sample'?library.slice(0,6).map((_,k)=>({...lesson(k),seed:true})):[])
 notes=data?.notes||{};mastered=data?.mastered||{}
}
loadData()
const persist=()=>localStorageSafe(scope,JSON.stringify({list:historyList,notes,mastered}))
const related=i=>historyList.filter(r=>r.i===i&&!r.removed)
function match(q,prev){
 const exact=library.findIndex(r=>r[2]===q)
 if(exact>=0)return exact
 const text=q.toLowerCase()
 for(const [i,words,k] of offline.continuations||[]){
  if(prev?.i===i&&words.some(w=>text.includes(w))&&library[k])return k
 }
 // Search ordered literal terms; never run regular expressions supplied in a book.
 return (offline.matchOrder||[]).find(k=>library[k]?.[5].some(parts=>{
  let cursor=0
  return parts.every(term=>{
   const start=text.indexOf(term.toLowerCase(),cursor)
   if(start<0)return false
   cursor=start+term.length
   return true
  })
 }))
}
function suggestTopic(s){
 return topics.map((t,i)=>[i,Math.max(0,...[t.title,...t.keywords.split(' ')].filter(w=>w.length>1&&s.toLowerCase().includes(w.toLowerCase())).map(w=>w.length))]).sort((a,b)=>b[1]-a[1]).find(a=>a[1])?.[0]??-1
}
function buildWebpageContext(excerpt='',rec=null){
 const p=rec?.page||(typeof pageNum==='number'?pageNum:1)
 const idx=(typeof focusId==='number'&&topics[focusId])?focusId:(typeof pageTopic==='function'?pageTopic(p):0)
 const viewMap={
  map:typeof personal!=='undefined'&&personal?'我的地图（个人知识地图）':'知识地图（教材知识关系）',
  split:'分屏学习（原书+知识地图）',
  reader:'原书阅读器',
  practice:'题型练习',
  home:'学习概览',
  archive:'笔记与归档',
  paths:'全书路径'
 }
 const viewName=(typeof screen==='string'&&viewMap[screen])||'探索工作台'
 const ch=typeof chapterAt==='function'?chapterAt(p):null
 const en=typeof entryAt==='function'?entryAt(p):null
 const loc=ch?(ch.number+' '+ch.title+(en?' · §'+en.number+' '+en.title:'')):''
 const topicPage=j=>{
  if(typeof sourcePage==='function'){const sp=sourcePage(j);if(sp)return sp}
  return (typeof byNum!=='undefined'&&byNum[topics[j]?.refs?.[0]]?.pdf_page)||''
 }
 const focusTitle=topics[idx]?.title||'未分类'
 const focusSummary=(topics[idx]?.summary||'').trim().slice(0,140)
 const priorList=(typeof prior!=='undefined'&&Array.isArray(prior[idx]))?prior[idx].slice(0,5):[]
 const afterList=(typeof after==='function'?after(idx):[]).slice(0,5)
 const bLabel=typeof beforeLabel==='string'?beforeLabel:'前置知识'
 const aLabel=typeof afterLabel==='string'?afterLabel:'后续学习'
 const priorText=priorList.length?priorList.map(j=>{const tp=topicPage(j);return (topics[j]?.title||'未分类')+(tp?'(PDF '+tp+')':'')}).join('、'):'暂无（基础起点概念）'
 const afterText=afterList.length?afterList.map(j=>topics[j]?.title||'未分类').join('、'):'暂无'
 let pracText='暂无'
 if(typeof getPracticeBank==='function'){
  const typeCounts=new Map()
  for(const item of getPracticeBank()){
   if((item.topics||[]).includes(idx)||(item.steps||[]).some(s=>s.i===idx)){
    const tp=item.type||'综合练习'
    typeCounts.set(tp,(typeCounts.get(tp)||0)+1)
   }
  }
  if(typeCounts.size)pracText=[...typeCounts.entries()].slice(0,4).map(([k,n])=>k+'('+n+'题)').join('、')
 }
 let stateParts=[],riskText=''
 if(typeof mastery!=='undefined'&&typeof mastery.allStats==='function'){
  const mAll=mastery.allStats()
  for(const j of [...new Set([idx,...priorList])]){
   const s=mAll[j]
   if(s&&s.status!=='unseen')stateParts.push((topics[j]?.title||'未分类')+'['+s.label+(s.score!=null?'·'+s.score+'%':'')+']')
  }
  const risks=(mAll[idx]?.risk||[]).slice(0,4).map(j=>topics[j]?.title).filter(Boolean)
  if(risks.length)riskText='；前置薄弱预警：'+risks.join('、')
 }else if(typeof learningStatus==='function'){
  for(const j of [...new Set([idx,...priorList])]){
   const st=learningStatus(j)
   if(st)stateParts.push((topics[j]?.title||'未分类')+'['+st+']')
  }
 }
 const masteryText=(stateParts.length?stateParts.join('，'):'当前及前置节点均未深入练习')+riskText
 const quoteMatch=String(excerpt||'').match(/引用[：:]\s*([\s\S]+)/)
 const rawQuote=(rec?.quote||(quoteMatch?quoteMatch[1]:'')).trim().slice(0,240)
 const lines=[
  '【当前网页实时上下文】',
  '- 所在教材：《'+activeBook.meta.book+'》｜当前视图：'+viewName,
  '- 当前停留位置：PDF 第 '+p+' 页'+(loc?'（'+loc+'）':'')+'｜当前焦点节点：「'+focusTitle+'」',
  focusSummary?'- 焦点节点概要：'+focusSummary:'',
  '- 画面左侧【'+bLabel+'】：'+priorText,
  '- 画面右侧【'+aLabel+'】：'+afterText,
  '- 关联练习题型：'+pracText,
  '- 用户个人地图状态：'+masteryText,
  rawQuote?'- 用户划选原文引用：'+rawQuote:''
 ].filter(Boolean)
 return lines.join('\n').slice(0,860)
}
async function askQuestion(q,prev,excerpt="",opts={}){
 let retrieved={passages:[],elapsedMs:0}
 try{
  if(typeof rag!=='undefined')retrieved=await rag.retrieve(q+' '+excerpt,{topK:3,boostPages:[typeof pageNum==='number'?pageNum:1,typeof focusId==='number'&&typeof sourcePage==='function'?sourcePage(focusId):1]})
 }catch{}
 const k=match(q,prev)
 if(!auth){
  if(k==null)return {q,i:-1,answer:'离线示例暂时无法解答这个问题。请连接项目后端。',removed:true,citations:retrieved.passages.slice(0,2).map(p=>({page:p.page,snippet:p.snippet||p.text,verified:false})),ragPassages:retrieved.passages,ragMs:retrieved.elapsedMs}
  const base=lesson(k)
  return {...base,q,offline:true,citations:retrieved.passages.slice(0,2).map(p=>({page:p.page,snippet:p.snippet||p.text,verified:false})),ragPassages:retrieved.passages,ragMs:retrieved.elapsedMs}
 }
 const curRecord=typeof historyList!=='undefined'?historyList?.at(-1):null
 const pageCtx=buildWebpageContext(excerpt,curRecord?.q===q?curRecord:null)
 const prevCtx=prev?'【上轮对话参考】\n上轮问题：'+prev.q.slice(0,120)+'\n上轮要点：'+(prev.summary||'').slice(0,160)+'\n':''
 const qBlock='【学生本轮提问】\n'+q
 const budget=Math.max(0,1950-qBlock.length-2)
 const ctxJoined=(pageCtx+(prevCtx?'\n'+prevCtx:'')).trim().slice(0,budget)
 const fullQuestion=ctxJoined?ctxJoined+'\n\n'+qBlock:qBlock
 const reqPayload={subject_id:auth.subject,question:fullQuestion,passages:retrieved.passages.map(p=>({page:p.page,text:p.text.slice(0,750),score:p.score}))}
 if(auth.localProxy){
  reqPayload.candidates=topics.map((t,idx)=>({id:idx+1,name:t.title,path:(t.area||'第'+t.chapter+'章')+' - '+t.title}))
 }
 let rawAnswer='',nodeName='',qaId=0,isMock=false,citations=[]
 try{
  const res=await fetch(auth.base+'/qa/ask/stream',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.token},body:JSON.stringify(reqPayload),signal:AbortSignal.timeout(65000)})
  if(!res.ok||!res.body)throw Error('stream_'+res.status)
  const reader=res.body.getReader(),dec=new TextDecoder()
  let buf='',curEvent='message'
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   buf+=dec.decode(value,{stream:true})
   const lines=buf.split('\n');buf=lines.pop()||''
   for(const line of lines){
    const s=line.replace(/\r$/,'')
    if(!s){curEvent='message';continue}
    if(s.startsWith('event:')){curEvent=s.slice(6).trim();continue}
    if(s.startsWith('data:')){
     const payload=JSON.parse(s.slice(5).trim()||'{}')
     if(curEvent==='message'&&payload.delta){rawAnswer+=payload.delta;opts.onDelta?.(rawAnswer)}
     else if(curEvent==='done'){qaId=payload.qa_id;nodeName=payload.node_name||'';citations=payload.citations||[];isMock=!!payload.mock}
     else if(curEvent==='error')throw Error(payload.message||'流式处理失败')
    }
   }
  }
 }catch(streamErr){
  if(String(streamErr.message||'').startsWith('stream_4'))throw Error('问答请求失败 ('+streamErr.message.slice(7)+')，请检查登录和学科配置。')
  const res=await fetch(auth.base+'/qa/ask',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.token},body:JSON.stringify(reqPayload),signal:AbortSignal.timeout(60000)})
  if(!res.ok)throw Error('问答请求失败 ('+res.status+')，请检查登录和学科配置。')
  const data=await res.json()
  isMock=!!data.mock
  rawAnswer=data.answer
  nodeName=data.classification?.node_name||''
  qaId=data.qa_id
  citations=data.citations||[]
 }
 if(isMock)return {q,answer:'后端当前处于 Mock 模式，未生成真实解答。',i:-1,removed:true,citations,ragPassages:retrieved.passages,ragMs:retrieved.elapsedMs}
 let i=topics.findIndex(t=>t.title===nodeName)
 if(i<0)i=suggestTopic(q+' '+nodeName)
 const titleRx=/(?:^|\n)[ \t\-\*•]*(?:\*\*|__)?[「【]?知识标题[」】]?(?:\*\*|__)?[ \t]*[：:][ \t]*([^\n]+)/
 const summaryRx=/(?:^|\n)[ \t\-\*•]*(?:\*\*|__)?[「【]?学习要点[」】]?(?:\*\*|__)?[ \t]*[：:][ \t]*([^\n]+)/
 const followupRx=/(?:^|\n)[ \t\-\*•]*(?:\*\*|__)?[「【]?诊断追问[」】]?(?:\*\*|__)?[ \t]*[：:][ \t]*([^\n]+)/
 const cleanLine=s=>(s||'').trim().replace(/^(?:\*\*|__)|(?:\*\*|__)$/g,'')
 const titleMatch=rawAnswer.match(titleRx)
 const summaryMatch=rawAnswer.match(summaryRx)
 const followupMatch=rawAnswer.match(followupRx)
 const followup=cleanLine(followupMatch?.[1]).slice(0,160)
 const stripped=rawAnswer
  .replace(new RegExp(titleRx.source,'g'),'')
  .replace(new RegExp(summaryRx.source,'g'),'')
  .replace(new RegExp(followupRx.source,'g'),'')
  .replace(/\n{3,}/g,'\n\n')
  .trim()
 const answer=stripped||cleanLine(summaryMatch?.[1])||rawAnswer.trim()
 const summary=cleanLine(summaryMatch?.[1])||answer.split(/(?<=[。！？])/).find(s=>s.trim().length>9)?.trim().slice(0,160)||rawAnswer.slice(0,150)
 return {q,answer,followup,summary,title:cleanLine(titleMatch?.[1]).slice(0,45)||q.slice(0,28),i,removed:i<0,qa:qaId,citations,ragPassages:retrieved.passages,ragMs:retrieved.elapsedMs}
}
