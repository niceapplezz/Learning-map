let chatStart=0,quote='',fromPage=0
const askBox=$('#question')
function chatContext(){
 $('#quote').innerHTML=quote?'<div class="bar"><small>PDF '+fromPage+'　'+esc(quote.slice(0,64))+'</small>'+I('clearQuote','close','移除引用')+'</div>':'<small>'+esc(topicName(focusId))+'　·　PDF '+pageNum+'</small>'
 $('#model').textContent=auth?'已连接 · '+auth.name:'离线示例 · 连接后端'
 $('#talk .primary').disabled=busy
}
function chat(){
 const msgs=historyList.map((r,j)=>j<chatStart?'':'<div class="user">'+esc(r.q)+'</div>'+(r.quote?'<blockquote>'+esc(r.quote.slice(0,120))+'</blockquote>':'')+'<div class="replyBody" data-reply="'+j+'">'+renderMarkdown(r.answer)+'</div>'+
 (r.summary&&typeof rag!=='undefined'?rag.citationPills(r.citations,r.ragPassages,'返回对话'):'')+
 (j===historyList.length-1&&!busy&&r.followup&&!r.dismissed?'<div class="basis"><small>想确认一下</small><p>'+renderRich(r.followup)+'</p><small>直接在下方回答，或'+B('dismissProbe','跳过追问',j,'text')+'</small></div>':'')+
 (j===historyList.length-1&&!busy?B('diagnoseChat',/不懂|不会|不明白|为什么|看不|怎么|卡住|不理解/.test(r.q)?'还卡在哪一步？一起找原因':'深入诊断',j,'aiGuide'):'')+
 (r.summary?'<div class="receipt">'+B('collectReply','收集',j,'text')+B('clipAnswer',icon('plus')+' 加入笔记',j,'text')+B('record',icon('network')+(r.removed?'整理归档':'已归档 · '+esc(r.title)),j,'text')+(topics[r.i]?B('showMap','知识地图',j,'soft')+B('refs','原书出处',j,'soft'):'')+'</div>':'')+(library[offline.followups?.[r.k]]&&j===historyList.length-1?row('ask',library[offline.followups[r.k]][2],offline.followups[r.k]):'')).join('')
 const suggest=suggestionsFor(focusId)
 showSide('chat',icon('spark')+' AI 对话',B('new',icon('plus')+' 新对话','','text')+msgs+(busy?'<p>正在整理回答…</p>':(!msgs?'<h2>想了解哪一部分？</h2><p>'+(auth?'提问会自动结合当前知识地图、前置/后续关系与原书页码。':!library.length?'本书暂无预设问答，请连接项目后端。':'离线模式使用预设问答，可连接项目后端自由提问。')+'</p>'+suggest.map(k=>row('ask',library[k][2],k)).join(''):'')))
 chatContext()
 if(msgs)$('#content').scrollTop=$('#content').scrollHeight
 if(innerWidth>720)askBox.focus()
}
async function send(q){
 if(!q||busy)return
 const last=historyList.at(-1)
 if(auth&&!quote&&historyList.length>chatStart&&last.followup&&!last.dismissed){
  if(q.length>500){toast('诊断回复最多 500 字，可跳过追问后发送完整问题');return}
  last.dismissed=true;persist();askBox.value=''
  trailActions.diagnoseChat(historyList.length-1)
  currentStep().dialog.prompt=last.followup
  return replyToProbe(q)
 }
 const prev=historyList.slice(chatStart).findLast(r=>r.summary)
 const r={id:trailId(),trail:trailOnPage(quote?fromPage:pageNum),at:Date.now(),q,quote,page:quote?fromPage:pageNum,i:-1,answer:'',removed:true},original=focusId
 historyList.push(r);busy=true;askBox.value='';quote='';selectedText='';chat()
 try{
  const context=activeBook.meta.book+'，PDF 第 '+r.page+' 页，主题「'+topicName(original)+'」。'+(r.quote?'引用：'+r.quote.slice(0,300):'')+'\n'
  const idx=historyList.length-1
  const result=await askQuestion(q,prev,context,{onDelta:partial=>{
   r.answer=partial
   const box=document.querySelector('[data-reply="'+idx+'"]')
   if(box&&panel==='chat'){box.innerHTML=renderMarkdown(partial);$('#content').scrollTop=$('#content').scrollHeight}
  }})
  Object.assign(r,{removed:false},result)
  if(r.summary&&r.i>=0){focusId=r.i;drawGraph();toast('已归档 · '+topicName(r.i))}
 }catch(e){r.answer=e.message.includes('问答')?e.message:'服务暂不可用，请检查连接。'}
 busy=false;persist()
 if(screen==='home'||screen==='archive')render()
 if(panel==='chat')chat()
}
function record(j){
 const r=historyList[j]
 showSide('record','知识归档',B('chat',icon('left')+' 对话','','text')+'<h3>标题</h3><input id="rtitle" value="'+esc(r.title)+'"><h3>浓缩要点</h3><textarea id="summary" rows="5">'+esc(r.summary)+'</textarea><select>'+topics.map((t,i)=>'<option value="'+i+'" '+(r.i===i?'selected':'')+'>'+esc(t.title)+'</option>').join('')+'</select><div class="buttons">'+B('saveRec',r.removed?'加入地图':'保存',j,'primary')+(r.removed?'':B('remove','收回节点',j))+'</div>'+B('collectReply','收集',j,'text')+B('clipAnswer',icon('plus')+' 加入笔记',j,'text')+'<h3>原始问答</h3><b>'+esc(r.q)+'</b><p>'+esc(r.answer)+'</p>'+row('source','提问位置',r.page,'PDF '+r.page)+(r.i>=0?refRows(r.i,r):''))
}
Object.assign(act,{
 dismissProbe:j=>{historyList[j].dismissed=true;persist();chat()},
 chat,ask:k=>send(library[k][2]),askTopic:()=>{chat();askBox.value=topicName(focusId)+'：';askBox.focus()},
 explain:()=>{quote=selectedText;fromPage=pageNum;chat()},clearQuote:()=>{quote='';chatContext()},
 new:()=>{if(!busy){chatStart=historyList.length;quote='';askBox.value='';chat()}},
 showMap:j=>{personal=false;go('split');focusId=historyList[j].i;drawGraph();chatContext()},
 refs:j=>{const r=historyList[j];showSide('refs','原书出处',B('chat',icon('left')+' 回到对话','','text')+'<h2>'+esc(r.title)+'</h2><p>'+esc(r.summary)+'</p>'+row('source','提问位置',r.page,'PDF '+r.page)+refRows(r.i,r))},
 record,saveRec:j=>{const r=historyList[j],i=+$('aside select').value;if(i!==r.i){delete r.ref;delete r.k}Object.assign(r,{title:$('#rtitle').value.trim()||r.title,summary:$('#summary').value.trim()||r.summary,i,removed:false});persist();focusId=i;closeSide();render();toast('已保存')},
 remove:j=>{historyList[j].removed=true;persist();closeSide();render();toast('已收回，问答保留在档案中')},
 settings:()=>settings(),offline:()=>{saveAuthSession(null);chatStart=historyList.length;chat()}
})
$('#talk').onsubmit=e=>{e.preventDefault();send(askBox.value.trim())}
askBox.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('#talk').requestSubmit()}}
const LOCAL_API_CFG_KEY='learning.studio.localApi.v1'
let connTab=window.studioLibrary?.api?'backend':'local'
function settings(){
 const defaultProxyPort=(location.hostname==='127.0.0.1'||location.hostname==='localhost')&&location.port?location.port:'5205'
 let savedCfg={}
 try{savedCfg=JSON.parse(sessionStorage.getItem(LOCAL_API_CFG_KEY)||'{}')}catch{}
 const tabBar='<div class="connTabs" role="tablist"><button type="button" data-tab="local" class="'+(connTab==='local'?'on':'')+'">本地直连 API</button><button type="button" data-tab="backend" class="'+(connTab==='backend'?'on':'')+'">连接项目后端</button></div>'
 const localPane='<div id="paneLocal"'+(connTab==='local'?'':' hidden')+'><p class="connHint">经本机代理端口转发至你的 OpenAI 兼容大模型 API（华为云 MaaS / DeepSeek / 通义 / Ollama 等），自动注入 Learning Map 导航系统提示词、实时知识地图上下文与原书页码校验。</p><form id="localApiForm"><label>本机代理端口<input type="text" id="proxyPort" value="'+esc(savedCfg.port||defaultProxyPort)+'" placeholder="5205（预览端口）或 8001（独立代理）" required></label><label>API 地址（Base URL）<input type="url" id="apiUrl" value="'+esc(savedCfg.base_url||'https://api.modelarts-maas.com/openai/v1')+'" placeholder="https://api.modelarts-maas.com/openai/v1" required></label><label>模型名称（Model）<input type="text" id="apiModel" value="'+esc(savedCfg.model||'')+'" placeholder="如 deepseek-v3 / deepseek-r1" required></label><label>API Key<input type="password" id="apiKey" placeholder="sk-...（若 backend/.env 已配置可留空）"></label><button class="blue">测试并连接本地 API</button></form><p id="localResponse"></p></div>'
 const backendPane='<div id="paneBackend"'+(connTab==='backend'?'':' hidden')+'><p class="connHint">连接后，问题、引用片段、候选主题摘要、相关学习状态与本次诊断回答会经项目后端发送给华为云 MaaS。</p><form id="login"><label>后端端口或地址<input type="text" id="port" value="8000" placeholder="8000 或 http://服务器地址" required></label><input autocomplete="username" id="username" placeholder="用户名" required><input type="password" autocomplete="current-password" id="password" required placeholder="密码"><button class="blue">登录并选择学科</button></form><p id="response"></p></div>'
 showSide('settings','连接 AI 服务',tabBar+localPane+backendPane+B('offline','使用离线示例'))
 if(window.studioLibrary?.api)$('#port').closest('label').hidden=true
 for(const btn of document.querySelectorAll('.connTabs button')){
  btn.onclick=()=>{
   connTab=btn.dataset.tab
   document.querySelectorAll('.connTabs button').forEach(b=>b.classList.toggle('on',b===btn))
   $('#paneLocal').hidden=connTab!=='local'
   $('#paneBackend').hidden=connTab!=='backend'
  }
 }
 const buildProxyBase=()=>{
  const raw=$('#proxyPort').value.trim()
  if(/^\d{1,5}$/.test(raw))return 'http://127.0.0.1:'+raw+'/local-api/v1'
  let u=raw.replace(/\/+$/,'')
  if(!/^https?:\/\//i.test(u))u='http://'+u
  if(!u.endsWith('/local-api/v1'))u+='/local-api/v1'
  return u
 }
 const probeLocal=async()=>{
  try{
   const res=await fetch(buildProxyBase()+'/status',{signal:AbortSignal.timeout(2000)})
   if(!res.ok)return
   const st=await res.json()
   if(st.base_url&&!savedCfg.base_url)$('#apiUrl').value=st.base_url
   if(st.model&&!$('#apiModel').value)$('#apiModel').value=st.model
   if(st.configured){
    $('#apiKey').placeholder='已在本机代理就绪（留空沿用当前 Key，也可输入新 Key 覆盖）'
    $('#localResponse').textContent='本机代理已就绪（当前模型：'+st.model+'），点下方按钮即可连接。'
   }
  }catch{}
 }
 probeLocal()
 $('#localApiForm').onsubmit=async e=>{
  e.preventDefault()
  const out=$('#localResponse'),proxyBase=buildProxyBase()
  const base_url=$('#apiUrl').value.trim(),model=$('#apiModel').value.trim(),api_key=$('#apiKey').value.trim()
  out.textContent='正在校验接口并连接…'
  try{
   const body={base_url,model}
   if(api_key)body.api_key=api_key
   const res=await fetch(proxyBase+'/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(22000)})
   const data=await res.json().catch(()=>({}))
   if(!res.ok){out.textContent=data.detail||'测试失败（HTTP '+res.status+'），请检查地址、模型与 Key。';return}
   try{sessionStorage.setItem(LOCAL_API_CFG_KEY,JSON.stringify({port:$('#proxyPort').value.trim(),base_url:data.base_url||base_url,model:data.model||model}))}catch{}
   saveAuthSession({base:proxyBase,token:'local',subject:1,name:'本地 API · '+(data.model||model),localProxy:true})
   chatStart=historyList.length
   toast('已连接 · 本地 API')
   if(activeTrail&&!activeTrail.done&&screen==='reader'){
    const d=currentStep().dialog
    if(d&&!d.closed&&d.local)beginDiagnosis()
    else guide()
   }else chat()
  }catch(err){
   if(err?.name==='TimeoutError')out.textContent='连接超时，请检查本机网络与 API 响应速度。'
   else out.textContent='未检测到本机代理端口（'+proxyBase+'）：请先运行 python tools/preview/serve.py（默认 5205 端口）或 python tools/preview/local_api.py（8001 端口）。'
  }
 }
 $('#login').onsubmit=async e=>{
  e.preventDefault()
  const out=$('#response')
  let base=window.studioLibrary?.api||''
  if(!base){
   const raw=$('#port').value.trim()
   if(/^\d{1,5}$/.test(raw))base='http://127.0.0.1:'+raw+'/api/v1'
   else{
    let u=raw.replace(/\/+$/,'')
    if(!/^https?:\/\//i.test(u))u='http://'+u
    if(!u.endsWith('/api/v1'))u+='/api/v1'
    base=u
   }
  }
  const username=$('#username').value.trim()
  const password=$('#password').value.replace(/[\r\n]/g,'')
  out.textContent='连接中…'
  try{
   const res=await fetch(base+'/auth/login',{method:'POST',body:new URLSearchParams({username,password}),signal:AbortSignal.timeout(10000)})
   if(!res.ok){
    if(res.status===401)out.textContent='用户名或密码错误（401），请核对账号和密码。'
    else if(res.status===429)out.textContent='登录尝试过于频繁（429），请 1 分钟后再试。'
    else if(res.status===404)out.textContent='登录接口不存在（404），请确认填写的是项目后端地址。'
    else if(res.status>=500)out.textContent='后端服务异常（HTTP '+res.status+'），请检查服务器状态或数据库。'
    else out.textContent='登录失败（HTTP '+res.status+'），请检查填写的账号或地址。'
    return
   }
   const {access_token:token}=await res.json()
   const subRes=await fetch(base+'/subjects',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)})
   if(!subRes.ok){out.textContent='账号已登录，但获取学科列表失败（HTTP '+subRes.status+'）。';return}
   const subjects=await subRes.json()
   if(!Array.isArray(subjects)||!subjects.length){out.textContent='账号登录成功，但后端尚未初始化教材学科，请先运行初始化。';return}
   out.innerHTML='<select>'+subjects.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join('')+'</select><button class="blue">连接此学科</button>'
   const match=subjects.find(s=>s.name===volumes.find(v=>v.id===bookId)?.title)
   if(match)out.querySelector('select').value=match.id
   out.querySelector('button').onclick=()=>{const subject=+out.querySelector('select').value;saveAuthSession({base,token,subject,name:subjects.find(s=>s.id===subject).name,subjects});chatStart=historyList.length;if(activeTrail&&!activeTrail.done&&screen==='reader'){
    const d=currentStep().dialog
    if(d&&!d.closed&&d.local)beginDiagnosis()
    else guide()
   }else chat()}
  }catch(err){
   if(err?.name==='TimeoutError')out.textContent='连接超时（10 秒无响应），请检查后端服务是否启动及网络是否畅通。'
   else out.textContent='无法连接到 '+base+'：请确认本机后端已启动（默认 8000 端口）；如在本地连接自己的大模型 Key，请切到「本地直连 API」。'
  }
 }
}
