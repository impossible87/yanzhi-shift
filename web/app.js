'use strict';
const $=id=>document.getElementById(id), rows=DATA.rows;
const local=['localhost','127.0.0.1'].includes(location.hostname)&&location.protocol==='http:';
const presets={
  offline:['',''],deepseek:['https://api.deepseek.com','deepseek-flash'],
  local:['http://127.0.0.1:11434/v1','qwen3.5:9b'],custom:['','']
};
const titles={gpuls:'检波器脉冲数',genergy:'检波器能量',gdenergy:'能量偏离',gdpuls:'脉冲数偏离',energy:'矿震总能量',maxenergy:'单次最大能量',nbumps:'矿震次数',shift:'班次类型',seismic:'矿震评估',seismoacoustic:'地震声学评估',ghazard:'检波器评估'};
const features=k=>titles[k]||(k.startsWith('nbumps')?'能级计数 '+k.slice(6):k);
const fmt=n=>n.toLocaleString('zh-CN');
const sign=n=>(n>0?'+':'')+n.toFixed(4);
const rate=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';
const actual=r=>r.actual?'发生高能矿震':'未发生高能矿震';
const kinds=['正确排除','误报','漏报','命中'];
const classify=(r,m,t)=>kinds[r.actual*2+Number(r['score'+m]>=t)];
let sample=rows.find(r=>r.id===1738)||rows[0], model=2, threshold=DATA.models[2].threshold;
let config={provider:'offline'}, history=[], epoch=0, busy=false;
const current=()=>({sample_id:sample.id,model,threshold});
const name=()=>DATA.models[model].name;
const contributions=()=>Object.entries(SHAP[sample.id]).filter(([k])=>k!=='base').sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
function counts(m,t){
  const [tn,fp,fn,tp]=kinds.map(k=>rows.filter(r=>classify(r,m,t)===k).length);
  return {tn,fp,fn,tp,recall:rate(tp,tp+fn),precision:rate(tp,tp+fp),fpr:rate(fp,tn+fp)};
}
function metrics(group,values){
  $(group).replaceChildren();
  for(const [label,value] of values){
    const cell=document.createElement('div'),b=document.createElement('b');
    cell.append(label);b.textContent=value;cell.append(b);$(group).append(cell);
  }
}
// Keep the backdrop stable while inspecting neighboring test rows.
let windowRows=[], stripModel=-1;
function showSample(r){
  sample=r;render();why();newChat();
}
function plotScores(){
  const score=r=>r['score'+model];
  const probe=r=>$('probe').textContent='#'+r.id+'   '+score(r).toFixed(4)+' · '+classify(r,model,threshold);
  const outside=!windowRows.includes(sample);
  if(outside||stripModel!==model){
    stripModel=model;
    if(outside){
      const start=Math.max(0,Math.min(rows.length-33,rows.indexOf(sample)-16));
      windowRows=rows.slice(start,start+33);
    }
    const x=i=>400*i/(windowRows.length-1);
    const path=windowRows.map((r,i)=>(i?'L':'M')+x(i)+' '+(100-score(r)*100)).join('');
    $('trace').setAttribute('d',path);
    $('area').setAttribute('d',path+'V100H0Z');
    $('interval').textContent='#'+windowRows[0].id+' – #'+windowRows.at(-1).id+' · 按编号';
    $('points').replaceChildren(...windowRows.map((r,i)=>{
      const b=document.createElement('button');
      b.style.left=x(i)/4+'%';b.style.setProperty('--level',100-score(r)*100+'%');
      b.setAttribute('aria-label','选择班次 '+r.id+'，分数 '+score(r).toFixed(4));
      b.onfocus=b.onpointerenter=()=>probe(r);
      b.onblur=b.onpointerleave=()=>probe(sample);
      b.onclick=()=>showSample(r);
      b.onkeydown=e=>{
        if(!['ArrowRight','ArrowLeft'].includes(e.key))return;
        e.preventDefault();
        $('points').children[i+(e.key==='ArrowRight'?1:-1)]?.focus();
      };
      return b;
    }));
  }
  probe(sample);
  $('reference').style.top=100-threshold*100+'%';
  $('baseline').textContent='阈值 '+threshold.toFixed(2);
  [...$('points').children].forEach((b,i)=>{
    const current=windowRows[i]===sample;
    b.setAttribute('aria-pressed',current);b.tabIndex=current?0:-1;
  });
}
function render(){
  const s=sample['score'+model],delta=s-threshold;
  plotScores();
  DATA.models.forEach((m,i)=>{
    const value=sample['score'+i];
    let b=$('scores').children[i];
    if(!b){
      b=document.createElement('button');b.className='scoreLine';
      b.innerHTML='<span>'+m.name+'</span><i><b></b></i><em></em>';
      b.onclick=()=>{if(model!==i){$('model').value=i;chooseModel()}};
      $('scores').append(b);
    }
    b.classList.toggle('chosen',i===model);
    b.setAttribute('aria-pressed',i===model);
    b.querySelector('b').style.transform='scaleX('+value+')';
    b.querySelector('em').textContent=value.toFixed(4);
  });
  $('caseText').innerHTML=[['当前模型',name()],['风险分数',s.toFixed(4)],['筛查阈值',threshold.toFixed(2)],['复核结果',classify(sample,model,threshold)]]
    .map(([term,value])=>'<div><dt>'+term+'</dt><dd>'+value+'</dd></div>').join('');
  $('caseResult').textContent=classify(sample,model,threshold)+'  /  '+(sample.shift==='W'?'采煤班':'准备班');
  $('caseTitle').textContent='班次 #'+sample.id;
  $('selected').textContent='#'+sample.id;
  $('shift').textContent=(sample.shift==='W'?'采煤班':'准备班')+'  #'+sample.id;
  $('score').textContent=s.toFixed(4);
  $('verdict').textContent=classify(sample,model,threshold);
  $('verdict').classList.toggle('hit',sample.actual===Number(s>=threshold));
  $('truth').textContent='下一班实况 · '+actual(sample);
  $('difference').textContent=name()+' 分数　'+(delta>=0?'高于或等于':'低于')+'阈值'+(delta?' '+Math.abs(delta).toFixed(4):'');
  $('ctx').textContent='#'+sample.id+' · '+name()+' / '+threshold.toFixed(2);
  metrics('facts',[['上一班矿震次数',sample.nbumps],['矿震总能量 / J',fmt(sample.energy)],['检波器脉冲数',fmt(sample.gpuls)],[sample.unusual?'异常分数 · 罕见':'异常分数 · 常见',sample.anomaly.toFixed(3)]]);
  const c=counts(model,threshold);
  metrics('stats',[['召回率',c.recall],['精确率',c.precision],['漏报',c.fn],['误报',c.fp]]);
  $('th').textContent=threshold.toFixed(2);
  const base=DATA.models[model].threshold, original=counts(model,base);
  $('down').disabled=threshold<=0;$('up').disabled=threshold>=1;
  const diff=v=>v===0?'不变':(v>0?'增加 ':'减少 ')+Math.abs(v)+' 次';
  $('tradeoff').textContent=threshold===base?'当前为验证阈值，可按 0.01 微调':
    '较 '+base.toFixed(2)+'，漏报'+diff(c.fn-original.fn)+'，误报'+diff(c.fp-original.fp);
  $('hist').querySelectorAll('div').forEach((b,i)=>b.classList.toggle('screened',i/40>=threshold));
  $('threshold').style.setProperty('--filled',threshold*100+'%');
  $('cutMark').style.left=threshold*100+'%';$('sampleMark').style.left=s*100+'%';
}
function histogram(){
  const bins=Array.from({length:40},()=>[0,0]);
  for(const r of rows)bins[Math.min(39,Math.floor(r['score'+model]*40))][r.actual]++;
  const max=Math.max(...bins.map(([a,b])=>a+b));
  $('hist').innerHTML=bins.map(([a,b],i)=>'<div title="'+(i/40).toFixed(3)+' 至 '+((i+1)/40).toFixed(3)+' · '+(a+b)+' 条，正例 '+b+'" style="height:'+100*(a+b)/max+'%"><i style="height:'+100*b/(a+b||1)+'%"></i></div>').join('');
}
function why(){
  const terms=contributions(),max=Math.abs(terms[0][1]);
  $('why').textContent='#'+sample.id+' · 仅解释 XGBoost 分数 '+sample.score2.toFixed(4)+'。蓝色降低、橙色提高对数几率，不能据此推断成因。';
  $('shap').innerHTML=terms.slice(0,5).map(([k,v])=>'<div class="contrib"><span>'+features(k)+'</span><div class="track"><i class="'+(v>0?'pos':'neg')+'" style="'+(v>0?'left':'right')+':50%;width:'+50*Math.abs(v)/max+'%"></i></div><em>'+sign(v)+'</em></div>').join('');
  $('all').innerHTML=terms.map(([k,v])=>'<div class="row"><span>'+k+' = '+sample[k]+'</span><span>'+sign(v)+'</span></div>').join('')+'基线 '+sign(SHAP[sample.id].base);
}
function chooseModel(){
  model=+$('model').value;threshold=DATA.models[model].threshold;
  $('threshold').value=Math.round(threshold*100);histogram();render();newChat();
}
$('model').onchange=$('reset').onclick=chooseModel;
$('threshold').oninput=()=>{threshold=$('threshold').value/100;render()};
$('threshold').onchange=newChat;
function trialValue(t){
  threshold=Math.min(100,Math.max(0,Math.round(t*100)))/100;
  $('threshold').value=Math.round(threshold*100);
  render();newChat();
}
$('down').onclick=()=>trialValue(threshold-.01);
$('up').onclick=()=>trialValue(threshold+.01);
const demo=rows.find(r=>r.id===1738);
const options=document.querySelectorAll('[data-trial]');
for(const b of options){
  b.onclick=()=>{
    for(const item of options)item.setAttribute('aria-pressed',String(item===b));
    const t=Number(b.dataset.trial),c=counts(2,t);
    $('outcome').replaceChildren();
    for(const [title,value] of [['本班预测',classify(demo,2,t)],['测试集漏报',c.fn],['测试集误报',c.fp]]){
      const col=document.createElement('div'),n=document.createElement('strong');
      n.textContent=value;col.append(title,n);$('outcome').append(col);
    }
    $('trialGo').onclick=()=>{
      sample=demo;model=2;$('model').value='2';histogram();trialValue(t);why();location.hash='poland';
    };
  };
}
options[0].click();
function fill(){
  const mode=$('filter').value,q=$('lookup').value.replace('#','').trim();
  const found=rows.filter(r=>String(r.id).includes(q)&&(!mode||(mode==='特征异常'?r.unusual:classify(r,model,threshold)===mode)));
  $('records').replaceChildren();
  for(const r of found){
    const b=document.createElement('button');
    b.textContent='#'+r.id+'　'+r['score'+model].toFixed(4)+'　'+classify(r,model,threshold)+(r.unusual?' · 特征异常':'');
    b.onclick=()=>{$('picker').close();windowRows=[];showSample(r)};
    $('records').append(b);
  }
  if(!found.length)$('records').textContent='当前筛选中没有匹配的测试记录。';
}
$('find').onsubmit=e=>e.preventDefault();
$('lookup').oninput=$('filter').onchange=fill;
$('selectCase').onclick=()=>{$('lookup').value='';$('filter').value='';fill();$('picker').showModal()};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());

async function api(route,body,ms=90000){
  if(!local)throw Error('请在项目目录运行 python src/server.py --open，再从本机工作台使用此功能。');
  const r=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Yanzhi':'1'},body:JSON.stringify(body),signal:AbortSignal.timeout(ms)});
  if(r.status===404)throw Error('请使用项目自带的 server.py 启动。');
  const result=await r.json();
  if(!r.ok)throw Error(result.error||'请求失败');
  return result;
}
$('kb').onclick=async()=>{
  $('library').showModal();
  $('enableRag').disabled=!local;
  $('enableRag').textContent=config.model==='qwen3.5:9b'&&config.share?'已启用':'启用问答';
  const status=$('indexState');
  if(!local){status.textContent='请用 start.cmd 启动本机服务。';return}
  try{
    const r=await api('library',{},180000);
    status.textContent=(r.dimensions?'Qwen3 Embedding · '+r.dimensions+' 维 + 关键词':'关键词模式 · 本机 Qwen 暂不可用')+
      '　/　'+r.documents+' 份资料 · '+r.chunks+' 个片段 · '+r.notes+' 篇导读';
  }catch(e){status.textContent=e.message}
};
$('enableRag').onclick=async()=>{
  const b=$('enableRag');
  if(b.textContent==='已启用'){$('library').close();return}
  const [base,model]=presets.local;
  const next={provider:'local',base,model,key:'',tools:true,share:true};
  b.disabled=true;
  try{
    const r=await api('models',{config:next});
    if(!$('library').open)return;
    if(!r.models.includes(model))throw Error('请先在 Ollama 安装 '+model+' 或在模型配置中选择其他模型。');
    $('library').close();apply(next);$('question').focus();
  }catch(err){$('indexState').textContent=err.message}
  finally{b.disabled=false}
};
for(const b of document.querySelectorAll('.examples button')){
  b.onclick=()=>{$('query').value=b.textContent;$('search').requestSubmit()};
}
let searchId=0;
$('search').onsubmit=async e=>{
  e.preventDefault();const box=$('sources'),id=++searchId;box.textContent='正在匹配文献…';
  try{
    const {sources}=await api('search',{query:$('query').value},150000);
    if(id!==searchId)return;
    box.textContent=sources.length?'':'没有足够相关的资料。';YZ.sources(box,sources,false);
    const first=box.querySelector('details');if(first)first.open=true;
  }catch(err){if(id===searchId)box.textContent=err.message}
};
function settings(){
  return {provider:$('provider').value,model:$('llm').value.trim(),base:$('base').value.trim(),key:$('key').value.trim(),tools:$('useTools').checked,share:$('useTools').checked&&$('share').checked};
}
function fields(c){
  const type=c.provider; $('provider').value=type;
  $('share').disabled=c.tools===false;
  $('fields').hidden=type==='offline';
  $('base').value=c.base??presets[type][0];$('llm').value=c.model??presets[type][1];
  $('key').value=c.key||'';$('useTools').checked=c.tools??true;$('share').checked=!!c.share;
  $('base').readOnly=type==='deepseek';
  $('status').textContent='';$('available').replaceChildren();
  for(const b of document.querySelectorAll('.providers button')){
    b.setAttribute('aria-pressed',String(b.dataset.provider===type));
  }
  $('notice').textContent=type==='offline'?'无需密钥。使用本地数据复核班次、比较阈值和查看特征贡献。':
    local?'测试连接只获取模型列表，不发送对话。':'当前为静态预览，请使用 start.cmd 启动本机服务。';
  $('connect').disabled=!local;$('apply').disabled=!local&&type!=='offline';$('key').disabled=!local;
}
for(const [key,title,detail] of [['offline','本地分析','离线规则'],['deepseek','DeepSeek','云端 API'],['local','Ollama','本机模型'],['custom','自定义','兼容接口']]){
  const b=document.createElement('button');
  b.dataset.provider=key;b.innerHTML='<b>'+title+'</b><small>'+detail+'</small>';
  b.onclick=()=>{if($('provider').value!==key)fields({provider:key})};
  document.querySelector('.providers').append(b);
}

$('useTools').onchange=()=>{
  $('share').disabled=!$('useTools').checked;
  if($('share').disabled)$('share').checked=false;
};
$('base').oninput=()=>{$('share').checked=false;$('key').value='';$('available').replaceChildren();$('status').textContent='已更换地址，请重新确认密钥。'};
$('settings').onclick=$('configure').onclick=()=>{fields(config);$('config').showModal()};
$('config').onclose=()=>{$('key').value=''};
$('connect').onclick=async()=>{
  const c=settings();$('connect').disabled=true;$('status').textContent='正在读取可用模型…';
  try {
    const {models}=await api('models',{config:c},20000);
    if(settings().base!==c.base||!$('config').open)return;
    $('available').replaceChildren(...models.map(m=>new Option(m,m)));
    if(models.length&&!models.includes($('llm').value))$('llm').value=models[0];
    $('status').textContent='连接成功 · '+models.length+' 个可用模型。可在模型 ID 栏选择或手填。';
  }catch(err){$('status').textContent=err.message+' 可手填模型 ID 后应用。'}
  finally{$('connect').disabled=!local}
};
function apply(c){
  config=c;$('config').close();$('configure').textContent=c.provider==='offline'?'本地分析 ⌄':c.model+' ⌄';
  $('state').textContent=c.provider==='offline'?'仅本地计算':(c.share?'RAG 已启用 · ':'')+'将发送至 '+new URL(c.base).hostname;
  newChat();
}
$('apply').onclick=()=>{
  const c=settings();
  if(c.provider!=='offline'){
    try{
      const u=new URL(c.base);
      const loop=['localhost','127.0.0.1','[::1]'].includes(u.hostname);
      if((u.protocol!=='https:'&&!(u.protocol==='http:'&&loop))||u.username||u.password||u.search||u.hash)throw Error();
      if(!c.model||(!loop&&!c.key)){$('status').textContent='请填写模型 ID 和密钥。';return}
    }catch{$('status').textContent='请输入 HTTPS 地址或本机 HTTP 地址。';return}
  }
  apply(c);
};
$('forget').onclick=()=>{fields({provider:'offline'});apply({provider:'offline'})};
function explanation(){
  const terms=contributions().slice(0,3).map(([k,v])=>features(k)+' '+sign(v)).join('，');
  return 'XGBoost 给 #'+sample.id+' 的分数是 '+sample.score2.toFixed(4)+'。影响最大的三项为'+terms+'。正负值表示推高或拉低对数几率，不代表事故原因。';
}
function compare(){
  return DATA.models.map(m=>m.name+'　阈值 '+m.threshold+'，漏报 '+m.test.fn+'，误报 '+m.test.fp+'，测试 AP '+m.test.ap.toFixed(3)).join('\n');
}
function sensitivity(t){
  const a=counts(model,threshold),b=counts(model,t);
  return name()+' 阈值从 '+threshold.toFixed(2)+' 调至 '+t.toFixed(2)+'，命中 '+a.tp+' → '+b.tp+'，漏报 '+a.fn+' → '+b.fn+'，误报 '+a.fp+' → '+b.fp+'。\n仅用于历史样本比较。';
}
function summary(){
  const k=classify(sample,model,threshold);
  return '#'+sample.id+' 属于'+k+'。'+name()+' 分数为 '+sample['score'+model].toFixed(4)+'，'+(sample['score'+model]>=threshold?'达到':'低于')+'当前阈值 '+threshold.toFixed(2)+'，下一班'+actual(sample)+'。';
}
function offline(q){
  if(/阈值|调到/.test(q)){
    const n=q.match(/\b0?\.\d+\b/);
    return sensitivity(n?+n[0]:Math.max(0,threshold-.01));
  }
  if(/SHAP|贡献|解释|原因|为什么/i.test(q))return explanation();
  if(/对比|比较|模型/.test(q))return compare();
  if(/异常/.test(q)){
    const out=rows.filter(r=>r.unusual);
    return '测试集有 '+out.length+' 条特征异常记录，其中 '+out.filter(r=>r.actual).length+' 条下一班发生高能矿震。#'+sample.id+' 的异常分数为 '+sample.anomaly.toFixed(4)+'，'+(sample.unusual?'达到':'未达到')+'训练集第 95 百分位阈值 '+DATA.cutoff.toFixed(4)+'。';
  }
  if(/当前|班次|复核/.test(q))return summary();
  return '本地模式支持当前班次、异常、SHAP、阈值和模型对比。可点击下方任务，或在模型配置中启用自由问答。';
}
function message(role,text,label){
  const node=document.createElement('div');node.className='msg '+role;
  if(label){const by=document.createElement('span');by.className='by';by.textContent=label;node.append(by)}
  if(role==='assistant'&&text)YZ.markdown(node,text);
  else node.append(document.createTextNode(text));
  if(role==='assistant'&&label){
    const btn=document.createElement('button');btn.className='expand';btn.textContent='展开阅读 ↗';
    btn.onclick=()=>openReader(node,label);
    node.querySelector('.by').append(btn);
  }
  $('chat').append(node);
  reveal(node);
  return node;
}
let reading=null;
function openReader(node,label){
  // Move the original message so interactive charts and reference links stay live.
  const marker=document.createComment('answer');
  const scroll=$('chat').scrollTop;
  reading={node,marker,scroll};
  node.replaceWith(marker);
  $('readingTitle').textContent=label;
  $('reading').replaceChildren(node);
  $('reader').showModal();
  $('reader').scrollTop=0;
}
$('reader').addEventListener('close',()=>{
  if(!reading)return;
  const {node,marker,scroll}=reading;
  marker.replaceWith(node);$('chat').scrollTop=scroll;
  reading=null;
});
function newChat(){
  epoch++;history=[];$('chat').replaceChildren();
  $('welcome').hidden=false;
  const gap=sample['score'+model]-threshold;
  const questions={'漏报':'为什么会漏报？','命中':'哪些特征支持了这次判断？','误报':'为什么会误报？','正确排除':'为什么没有触发提示？'};
  $('questionTitle').textContent='班次 #'+sample.id+' '+questions[classify(sample,model,threshold)];
  $('opening').textContent=name()+' 分数'+(gap<0?'低于':gap>0?'高于':'等于')+'阈值'+(gap?' '+Math.abs(gap).toFixed(4):'')+'，下一班'+actual(sample)+'。';
  $('suggestions').children[0].querySelector('span').textContent=model===2?'解释 SHAP 贡献':'解释 XGBoost 分数';
  $('suggestions').children[1].disabled=threshold===0;
  $('chat').scrollTop=0;
}
$('clear').onclick=newChat;
function reveal(node){
  requestAnimationFrame(()=>{
    if(node.isConnected)$('chat').scrollTop+=node.getBoundingClientRect().top-$('chat').getBoundingClientRect().top-18;
  });
}
async function send(q){
  if(!q||busy)return;
  $('welcome').hidden=true;
  const request=epoch;message('user',q);$('question').value='';
  if(/跨矿|跨区域|(?:美国|美矿|Elk Creek|两个矿区|两座矿|两矿|两个煤矿|两国|美波|波美).*(?:差|对比|比较|效果|迁移|精确率|表现)|(?:差距|比较|对比).*(?:美国|两矿|两个矿区)/i.test(q)){
    message('assistant',crossSummary(),'跨矿对照 · 固定实验结果');
    return;
  }
  if(/Elk[ -]?Creek|美国|美矿/i.test(q) && config.provider==='offline'){
    message('assistant','美国 Elk Creek 独立回测使用最后 683 个窗口。单次能量超过 1 万 J 的有 515 个，XGBoost 在 0.40 阈值下命中 462 个、漏报 53 个、误报 121 个。精确率 79.25%，召回率 89.71%。\n\n本地班次工具只查询波兰样本。美国逐月结果和敏感性试验请看「科研分析 → 美国时间回测」。','美国时间回测 · 固定实验摘要');
    return;
  }
  const compareIntent=/比较.*模型|模型.*(比较|对比)|对比.*模型|三种模型|哪个模型/.test(q);
  const offlineMode=config.provider==='offline';
  if(offlineMode&&compareIntent){
    const box=message('assistant','','模型对照 · 留出测试集');
    YZ.comparison(box,DATA.models,MEANS);return;
  }
  const findDocs=local&&(/资料|知识库|文献|论文|地压|微震|施工|规程|瓦斯|小波|原理|是什么|区别|声发射|精确率|平均精度/.test(q)||offline(q).startsWith('本地模式支持'));
  if(offlineMode&&!findDocs){
    const node=message('assistant',offline(q),'班次复核 · 本地计算');
    if(/SHAP|贡献|解释/i.test(q)&&!/阈值|调到/.test(q)){
      const plot=$('shap').cloneNode(true);
      plot.removeAttribute('id');plot.className='answerChart';node.append(plot);
    }
    return;
  }
  busy=true;$('send').disabled=true;
  const wait=message('assistant',offlineMode?'正在检索本地资料…':'正在核对数据与证据…');
  wait.classList.add('thinking');
  try{
    const r=offlineMode?await api('search',{query:q},150000):
      await api('chat',{config,history,question:q,context:current()},245000);
    if(request!==epoch)return;
    wait.remove();
    if(offlineMode){
      const hit=r.sources[0];
      const box=message('assistant','','本地检索 · 资料摘录');
      const p=document.createElement('p');
      p.textContent=hit?hit.text.split('项目解读与限制')[0].trim():'没有找到足够相关的资料。请换一个关键词或补充材料。';
      box.append(p);YZ.sources(box,r.sources,false);return;
    }
    const node=message('assistant',r.answer,r.kind==='comparison'?'实测对照 · 本地计算':config.model+' · 模型回答');
    if(compareIntent||r.steps.includes('compare_models'))YZ.comparison(node,DATA.models,MEANS);
    YZ.sources(node,r.sources);
    const trace=document.createElement('details');trace.className='trace';
    const title=document.createElement('summary');title.textContent='工具记录 · '+r.steps.length+' 次';
    trace.append(title,r.steps.join(' → '));node.append(trace);
    history=[...history,{role:'user',content:q},{role:'assistant',content:r.answer}].slice(-4);
  }catch(err){if(request===epoch)message('assistant',err.message,'请求未完成')}
  finally{wait.remove();busy=false;$('send').disabled=false}
}
$('ask').onsubmit=e=>{e.preventDefault();send($('question').value.trim())};
$('question').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('ask').requestSubmit()}};
for(const prompt of ['解释 SHAP 贡献','阈值降低 0.01','比较三个模型','查看异常样本','矿震与冲击地压的区别']){
  const b=document.createElement('button');
  const paths=['M4 6h10m4 0h2M4 12h3m4 0h9M4 18h7m4 0h5M14 3v6M7 9v6m4 0v6','M3 12h18M6 8l4-5 4 5m-4-5v5m4 8v5m-4-4 4 4 4-4','M4 19V9h3v10zM11 19V4h3v15zM18 19v-6h3v6z','M2 12h5l3-8 4 16 3-8h5','M4 4h6l2 2 2-2h6v15h-6l-2 2-2-2H4zM12 6v15'];
  const i=$('suggestions').childElementCount;
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[i]+'"/></svg><span>'+prompt+'</span>';
  b.onclick=()=>send(prompt.startsWith('阈值')?'阈值调到 '+Math.max(0,threshold-.01).toFixed(2)+' 会怎样？':prompt);
  $('suggestions').append(b);
}
$('report').onclick=()=>{
  const c=counts(model,threshold);
  const text=['# 岩知 · 历史班次复核 #'+sample.id,summary(),
    '测试集 516 条。命中 '+c.tp+'，误报 '+c.fp+'，漏报 '+c.fn+'，正确排除 '+c.tn+'。召回率 '+c.recall+'，精确率 '+c.precision+'。',
    '## 固定验证阈值对照',compare(),'## XGBoost 单样本解释',explanation(),offline('异常'),
    '## 输入与贡献','|字段|观测值|对数几率贡献|\n|---|---:|---:|\n'+contributions().map(([k,v])=>'|'+k+'|'+sample[k]+'|'+sign(v)+'|').join('\n'),
    '数据来源：Sikora & Wrobel (2010), UCI seismic-bumps, https://doi.org/10.24432/C5W902 · CC BY 4.0。历史分组回测，无现场处置用途。'].join('\n\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));
  a.download='yanzhi-'+sample.id+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
};
// Decorative strata, independent of the measured records.
for(let i=0;i<22;i++){
  const path=document.createElementNS('http://www.w3.org/2000/svg','path');
  let d='';
  for(let x=0;x<=400;x+=2){
    const ridge=(a,w)=>Math.exp(-(((x-a)/w)**2));
    const y=68+i*1.24-(56-i*1.6)*ridge(183+i*2,37+i*.6)-(26-i*.68)*ridge(248-i*2,29)
      -12*ridge(113+i*2,24)+5*Math.sin(x*.04+i*.33)+2*Math.sin(x*.11-i*.13);
    d+=(x?'L':'M')+x+' '+y.toFixed(1);
  }
  path.setAttribute('d',d);path.setAttribute('pathLength','1');$('strata').append(path);
}
apply(config);chooseModel();why();
