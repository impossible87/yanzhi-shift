'use strict';
const pct=(a,b)=>b?(100*a/b).toFixed(2)+'%':'—';
const studyNames={xgb:'XGBoost',logistic:'逻辑回归',last:'沿用上一时段',always:'全部提示',
  uci:'原模型 · 18 项',common:'波兰 · 9 项',pooled:'两矿合训 · 9 项',extra_score:'原模型 + 美国分数'};
function crossSummary(){
  return '先看两个测试集里有多少正例。美国有 **515 / 683**，波兰只有 **34 / 516**。即使把美国每个时段都标出来，精确率也有 75.40%。\n\n美国用连续 24 小时预测后 8 小时，波兰用一班的 18 项记录预测下一班。监测条件、特征和划分方法都不同，无法把 79.25% 和 9.52% 的差距归给某一个因素。\n\n**同一批波兰记录上**，加入美国模型分数后，仍命中 24 条，误报从 228 条减到 225 条。25 次分组评估里，精确率仅 12 次更高，暂时保留原模型。';
}
$('crossQuestion').onclick=()=>send('为什么两个矿区的效果差距这么大？');
function studyTable(items){
  return '<div class="studyScroll" tabindex="0" aria-label="实验结果，窄屏可横向滚动"><table><thead><tr>'+
    ['方案','阈值','命中','误报','漏报','精确率','召回率','AP'].map(h=>'<th>'+h+'</th>').join('')+
    '</tr></thead><tbody>'+items.map(r=>'<tr class="'+(r.active?'chosen':'')+'">'+
    [studyNames[r.method],r.threshold?.toFixed(2)??'—',r.tp,r.fp,r.fn,pct(r.tp,r.tp+r.fp),pct(r.tp,r.tp+r.fn),r.ap.toFixed(4)]
    .map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function studyView(key){
  const box=$('study');
  if(key==='transfer'){
    box.innerHTML=`<div class="fieldHead"><div><small>TRANSFER　 /　 固定波兰测试集</small>
      <h2>换一座矿，模型还管用吗？</h2><p>两个测试集的正例占比差了 68.81 个百分点。检验迁移效果时，四个方案都回到同一批波兰记录。</p></div>
      <div class="prevalence">${[['美国 · Elk Creek',515,683],['波兰 · UCI 266',34,516]].map(([s,p,n])=>
      `<div>${s}　 ${p} / ${n}<b>${pct(p,n)}</b><i style="--width:${pct(p,n)}"></i></div>`).join('')}</div></div>
      <div class="studyPanel"><h3>同一批 516 条记录，四种训练方式</h3>
      <p>美国使用前 2,049 个窗口参与迁移。两矿共有 7 个能量分档计数、总能量和最大能量。各方案在波兰验证集上单独选阈值。</p>
      ${studyTable(STUDY.transfer.map(r=>({...r,active:r.method==='extra_score'})))}
      <p class="fieldNote"><b>误报少了 3 条，命中没有增加。</b> 新增分数纠正了 8 条旧误报，也带来了 5 条新误报。换分组做 25 次评估，精确率 12 次升、13 次降。保留波兰原模型。</p>
      <div class="row"><a href="#analysis">美国时间回测 →</a><a href="#poland">查看波兰原始班次 →</a></div></div>`;
    return;
  }
  box.innerHTML=`<div class="fieldHead"><div><small>ELK CREEK　 /　 美国 · 科罗拉多州</small>
    <h2>未来 8 小时的矿震筛查</h2>
    <p>196,944 条筛选后事件 → 3,415 个有效样本。用连续 24 小时的记录预测下一个时段，按时间顺序留出最后 683 条测试。</p>
    <div class="fieldInputs"><select id="eLevel" aria-label="单次能量界限"><option value="10000">单次能量 ＞ 1 万 J</option><option value="1000000">敏感性试验 ＞ 100 万 J</option></select>
    <select id="eModel" aria-label="时间回测模型"><option value="xgb">XGBoost</option><option value="logistic">逻辑回归</option></select></div></div>
    <div><div class="row"><span>模型筛查阈值</span><b id="cut"></b><button id="eReset">恢复验证阈值</button></div>
    <input id="eRange" aria-label="美国模型阈值" type="range" min="0" max="1" step="0.01">
    <div id="eLine" aria-live="polite"></div></div></div>
    <div class="studyPanel"><div class="row"><h3>逐月回测</h3><button id="eExport">导出逐条结果 ↓</button></div>
    <p>2012 年 7 月至 2013 年 2 月，每列显示当月测试窗口数。选择月份查看明细，首尾月份只覆盖部分日期。时间为 UTC。</p>
    <div id="eBars"></div><div class="fieldKey"><span>命中</span><span>漏报</span><span>误报</span><span>正确排除</span></div>
    <div id="monthStats" aria-live="polite"></div></div>
    <div class="studyPanel"><h3>同一测试段的四种判断</h3><p id="baseRate"></p><div id="eTable"></div>
    <div class="row"><a href="#transfer">为什么两个矿区差距大？ →</a><a href="https://github.com/impossible87/yanzhi-shift/blob/main/docs/external-data.md">数据与方法 ↗</a></div></div>`;
  const labels=['xgb','logistic','last','always'], cols={last:2,logistic:3,xgb:4};
  let selected='2012-10';
  function render(reset){
    const key=$('eModel').value,data=STUDY[$('eLevel').value],base=data.thresholds[key];
    if(reset)$('eRange').value=base;
    const cut=+$('eRange').value, months={};
    const compare=labels.map(k=>{
      const t=k===key?cut:data.thresholds[k], m={method:k,active:k===key,threshold:k in cols&&k!=='last'?t:null,ap:data.ap[k],tp:0,fn:0,fp:0,tn:0};
      for(const r of data.windows){
        const label=(k==='always'||r[cols[k]]>=t)?(r[1]?'tp':'fp'):(r[1]?'fn':'tn');
        m[label]++;
        if(k===key)(months[r[0].slice(0,7)]??={tp:0,fn:0,fp:0,tn:0})[label]++;
      }
      return m;
    });
    const a=compare.find(m=>m.active), count=a.tp+a.fn;
    $('cut').textContent=cut.toFixed(2);
    $('eLine').innerHTML=`<span>精确率<b>${pct(a.tp,a.tp+a.fp)}</b></span><span>召回率<b>${pct(a.tp,count)}</b></span><span>漏报<b>${a.fn}</b></span><span>误报<b>${a.fp}</b></span>`;
    $('baseRate').textContent=`实际发生 ${count} / 683，正例占比 ${pct(count,683)}。当前模型${cut===base?'使用验证阈值':'为事后试算，验证阈值 '+base.toFixed(2)}。AP 衡量排序，不随滑杆改变。`;
    $('eTable').innerHTML=studyTable(compare);
    const bars=$('eBars');
    if(!bars.childElementCount)for(const month of Object.keys(months)){
      const b=document.createElement('button');b.dataset.month=month;
      b.onclick=()=>{selected=month;render(false)};bars.append(b);
    }
    for(const b of bars.children){
      const month=b.dataset.month, m=months[month], total=Object.values(m).reduce((a,b)=>a+b);
      b.setAttribute('aria-pressed',month===selected);
      b.setAttribute('aria-label',month+'，共 '+total+' 条，漏报 '+m.fn+' 条，误报 '+m.fp+' 条');
      b.innerHTML=`<strong>${total}</strong><i>${Object.values(m).map(n=>'<em style="height:'+n+'%"></em>').join('')}</i>${month.slice(5)+'月'}`;
    }
    const m=months[selected];
    $('monthStats').textContent=`${selected}　命中 ${m.tp}　漏报 ${m.fn}　误报 ${m.fp}　正确排除 ${m.tn}　·　精确率 ${pct(m.tp,m.tp+m.fp)}`;
    $('eExport').onclick=()=>{
      const csv=['utc_start,energy_limit_j,actual,model,score,threshold,flag',...data.windows.map(r=>[r[0]+':00Z',$('eLevel').value,r[1],key,r[cols[key]],cut,Number(r[cols[key]]>=cut)].join(','))];
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([csv.join('\n')],{type:'text/csv'}));
      link.download='elk-'+key+'-'+$('eLevel').value+'-'+cut+'.csv';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    };
  }
  $('eLevel').onchange=$('eModel').onchange=$('eReset').onclick=()=>render(true);
  $('eRange').oninput=()=>render(false);
  render(true);
}
