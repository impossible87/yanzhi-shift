'use strict';
const $=id=>document.getElementById(id), rows=DATA.rows;
const local=['localhost','127.0.0.1'].includes(location.hostname)&&location.protocol==='http:';
const presets={
  offline:['',''],deepseek:['https://api.deepseek.com','deepseek-flash'],
  local:['http://127.0.0.1:11434/v1',''],custom:['','']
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
function render(){
  const s=sample['score'+model],delta=s-threshold;
  $('summary').textContent=$('caseText').textContent=summary();
  $('caseTitle').textContent='班次 #'+sample.id;
  $('selected').textContent='#'+sample.id;
  $('shift').textContent=(sample.shift==='W'?'采煤班':'准备班')+'  #'+sample.id;
  $('score').textContent=s.toFixed(4);
  $('verdict').textContent=classify(sample,model,threshold);
  $('truth').textContent='下一班实况 · '+actual(sample);
  $('difference').textContent=name()+' 分数　'+(delta>=0?'高于或等于':'低于')+'阈值'+(delta?' '+Math.abs(delta).toFixed(4):'');
  $('ctx').textContent='#'+sample.id+' · '+name()+' / '+threshold.toFixed(2);
  metrics('facts',[['上一班矿震次数',sample.nbumps],['矿震总能量 / J',fmt(sample.energy)],['检波器脉冲数',fmt(sample.gpuls)],[sample.unusual?'异常分数 · 罕见':'异常分数 · 常见',sample.anomaly.toFixed(3)]]);
  const c=counts(model,threshold);
  metrics('stats',[['召回率',c.recall],['精确率',c.precision],['漏报',c.fn],['误报',c.fp]]);
  $('th').textContent=threshold.toFixed(2);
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
function fill(){
  const mode=$('filter').value,q=$('lookup').value.replace('#','').trim();
  const found=rows.filter(r=>String(r.id).includes(q)&&(!mode||(mode==='特征异常'?r.unusual:classify(r,model,threshold)===mode)));
  $('records').replaceChildren();
  for(const r of found){
    const b=document.createElement('button');
    b.textContent='#'+r.id+'　'+r['score'+model].toFixed(4)+'　'+classify(r,model,threshold)+(r.unusual?' · 特征异常':'');
    b.onclick=()=>{sample=r;$('picker').close();render();why();newChat()};
    $('records').append(b);
  }
  if(!found.length)$('records').textContent='当前筛选中没有匹配的测试记录。';
}
$('find').onsubmit=e=>e.preventDefault();
$('lookup').oninput=$('filter').onchange=fill;
$('selectCase').onclick=()=>{$('lookup').value='';$('filter').value='';fill();$('picker').showModal()};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());

async function api(route,body,ms=90000){
  if(!local)throw Error('请在项目目录运行 python server.py --open，再从本机工作台使用此功能。');
  const r=await fetch('/api/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-Yanzhi':'1'},body:JSON.stringify(body),signal:AbortSignal.timeout(ms)});
  if(r.status===404)throw Error('请使用项目自带的 server.py 启动。');
  const result=await r.json();
  if(!r.ok)throw Error(result.error||'请求失败');
  return result;
}
function sourceCards(parent,docs){
  for(const d of docs){
    const box=document.createElement('article'); box.className='source';
    const title=document.createElement('b');
    title.textContent=d.source+(d.page?' · 第 '+d.page+' 页':' · 字符 '+d.offset);
    box.append(title,document.createElement('br'),d.text);parent.append(box);
  }
}
$('kb').onclick=()=>{$('library').showModal();if(!local)$('sources').textContent='用 python server.py --open 启动后即可检索本地文档。'};
$('search').onsubmit=async e=>{
  e.preventDefault();const box=$('sources');box.textContent='正在检索…';
  try{const {sources}=await api('search',{query:$('query').value});box.textContent=sources.length?'':'没有匹配段落。';sourceCards(box,sources)}
  catch(err){box.textContent=err.message}
};
function settings(){
  return {provider:$('provider').value,model:$('llm').value.trim(),base:$('base').value.trim(),key:$('key').value.trim(),tools:$('useTools').checked,share:$('share').checked};
}
function fields(c){
  const type=c.provider; $('provider').value=type;
  $('fields').hidden=type==='offline';
  $('base').value=c.base??presets[type][0];$('llm').value=c.model??presets[type][1];
  $('key').value=c.key||'';$('useTools').checked=c.tools??true;$('share').checked=!!c.share;
  $('base').readOnly=type==='deepseek';
  $('status').textContent='';$('available').replaceChildren();
  $('notice').textContent=local?'兼容 Chat Completions。模型列表测试不发送对话。':'当前是静态预览。运行 python server.py --open 后可连接 API。';
  $('connect').disabled=!local;$('apply').disabled=!local&&type!=='offline';$('key').disabled=!local;
}
$('provider').onchange=()=>fields({provider:$('provider').value});
$('base').oninput=()=>{$('key').value='';$('available').replaceChildren();$('status').textContent='已更换地址，请重新确认密钥。'};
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
  $('state').textContent=c.provider==='offline'?'仅本地计算':'将发送至 '+new URL(c.base).hostname;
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
  node.append(document.createTextNode(text));$('chat').append(node);$('chat').scrollTop=$('chat').scrollHeight;return node;
}
function newChat(){
  epoch++;history=[];$('chat').replaceChildren();
  const greeting=message('assistant',summary()+'\n\n'+(config.provider==='offline'?'可以先看这条记录的特征贡献，再试着把阈值调低 0.01，比较整批记录会多出多少误报。':'已载入当前班次。你可以提问，核对下方工具记录和原始数据。'),'班次摘要 · 本地计算');
  const comparison=document.createElement('div');
  comparison.className='compareBox';
  comparison.innerHTML='<strong>同一班次 · 各模型验证阈值</strong>'+DATA.models.map((m,i)=>{
    const positive=sample['score'+i]>=m.threshold;
    return '<div><span>'+m.name+'</span><b>'+sample['score'+i].toFixed(3)+' / '+m.threshold.toFixed(2)+'</b><em class="'+(positive?'hit':'')+'">'+(positive?'提示复核':'未提示')+'</em></div>';
  }).join('');
  greeting.append(comparison);
  $('chat').scrollTop=0;
}
$('clear').onclick=newChat;
async function send(q){
  if(!q||busy)return;
  const request=epoch;message('user',q);$('question').value='';
  if(config.provider==='offline'){message('assistant',offline(q),'本地分析 · 规则匹配');return}
  busy=true;$('send').disabled=true;
  const wait=message('assistant','正在核对数据…');
  try{
    const r=await api('chat',{config,history,question:q,context:current()},245000);
    if(request!==epoch)return;
    const node=message('assistant',r.answer,config.model+' · 模型回答');
    const trace=document.createElement('small');trace.textContent='\n工具记录 · '+r.steps.join(' → ');node.append(trace);
    sourceCards(node,r.sources);$('chat').scrollTop=$('chat').scrollHeight;
    history=[...history,{role:'user',content:q},{role:'assistant',content:r.answer}].slice(-4);
  }catch(err){if(request===epoch)message('assistant',err.message,'请求未完成')}
  finally{wait.remove();busy=false;$('send').disabled=false}
}
$('ask').onsubmit=e=>{e.preventDefault();send($('question').value.trim())};
$('question').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('ask').requestSubmit()}};
for(const prompt of ['解释 SHAP 贡献','阈值降低 0.01','比较三个模型','查看异常样本']){
  const b=document.createElement('button');b.textContent=prompt;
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
apply(config);chooseModel();why();
