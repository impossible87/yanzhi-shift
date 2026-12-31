import {marked} from 'marked';
import DOMPurify from 'dompurify';

function node(tag,cls='',text=''){
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
}
function markdown(parent,text){
  const content=node('div','prose');
  // Repair chat providers that collapse all table row boundaries into spaces.
  const source=text.split(/(```[\s\S]*?```)/).map((piece,i)=>{
    if(i%2||!piece.includes('|'))return piece;
    return piece.split('\n').map(line=>{
      if(!/\|\s*:?-{3,}:?\s*\|/.test(line)||!line.includes('| |'))return line;
      const first=line.indexOf('|'),last=line.lastIndexOf('|');
      const table=line.slice(first,last+1).replace(/\| +\|/g,'|\n|');
      return [line.slice(0,first).trim(),table,line.slice(last+1).trim()].filter(Boolean).join('\n\n');
    }).join('\n');
  }).join('');
  const clean=DOMPurify.sanitize(marked.parse(source,{breaks:true,gfm:true}),{
    RETURN_DOM_FRAGMENT:true,ALLOWED_TAGS:['h1','h2','h3','h4','p','ul','ol','li','strong','em','del','code','pre','br','hr','blockquote','table','thead','tbody','th','tr','td'],
    ALLOWED_ATTR:[],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false
  });
  content.append(clean);
  for(const table of content.querySelectorAll('table')){
    const wrap=node('div','tableScroll');wrap.tabIndex=0;table.replaceWith(wrap);wrap.append(table);
  }
  parent.append(content);
}
function sources(parent,docs,linkNumbers=true){
  if(!docs.length)return;
  const group=node('div','evidence');
  group.append(node('div','evidenceTitle','检索资料 · '+docs.length+'　 /　'+(docs[0].method||'本地')));
  const entries=docs.map((d,i)=>{
    const item=node('details','citation'),label=node('summary');
    label.append(node('span','refNo',String(i+1)),node('span','refName',d.title||d.source));
    if(d.page)label.append(node('small','','第 '+d.page+' 页'));
    item.append(label,node('p','refText',d.text));
    const note=node('small','origin',d.reference?'资料导读 · '+d.reference:d.source+(d.page?' · 第 '+d.page+' 页':' · 字符 '+d.offset));
    if(d.url&&/^https:\/\//.test(d.url)){
      const a=node('a','','查看原文 ↗');a.target='_blank';a.rel='noopener noreferrer';a.href=d.url;note.append('　',a);
    }
    item.append(note);group.append(item);return item;
  });
  parent.append(group);
  const prose=linkNumbers&&parent.querySelector('.prose');
  if(!prose)return;
  const walker=document.createTreeWalker(prose,NodeFilter.SHOW_TEXT);
  const nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  for(const n of nodes){
    if(!/\[\d+\]/.test(n.data)||n.parentElement.closest('code,pre'))continue;
    const parts=n.data.split(/(\[\d+\])/g);
    n.replaceWith(...parts.map(s=>{
      const item=entries[Number(s.slice(1,-1))-1];
      if(!item||!/^\[\d+\]$/.test(s))return s;
      const b=node('button','refLink',s);b.onclick=()=>{item.open=true;item.scrollIntoView({block:'nearest'})};return b;
    }));
  }
}
function comparison(parent,models,means){
  const card=node('div','reportCard');
  const [lr,rf]=models.map(m=>m.test);
  const n=lr.tp+lr.fn;
  card.append(node('h4','','逻辑回归比随机森林少漏报 '+(lr.tp-rf.tp)+' 次，多误报 '+(lr.fp-rf.fp)+' 次'),
    node('p','','逻辑回归命中 '+lr.tp+' / '+n+'，随机森林命中 '+rf.tp+' / '+n+'。各模型沿用各自的验证阈值。'));
  const tabs=node('div','reportTabs'),chart=node('div','miniChart');
  const report=node('details','fullReport');report.append(node('summary','','完整指标与五折对照'));
  const rows=[
    ['验证阈值',m=>m.threshold.toFixed(2)],['命中 / 漏报',m=>m.test.tp+' / '+m.test.fn],
    ['误报 / 正确排除',m=>m.test.fp+' / '+m.test.tn],
    ...[['召回率','recall'],['精确率','precision'],['误报率','fpr'],['测试 AP','ap'],['测试 AUC','auc']].map(([label,k])=>[label,m=>m.test[k].toFixed(4)]),
    ...[['五折 AP · 联合','combined'],['五折 AP · 矿震','seismic'],['五折 AP · 地震声学','seismoacoustic']].map(([label,k])=>[label,m=>means[m.name][k].toFixed(4)])
  ];
  markdown(report,['| 指标 | '+models.map(m=>m.name).join(' | ')+' |','|---|---|---|---|',...rows.map(([title,fn])=>'| '+title+' | '+models.map(fn).join(' | ')+' |')].join('\n'));
  report.append(node('p','','留出测试和五折均值分开解读。测试 AP 的小幅差异不足以证明某个模型普遍更优。'));
  for(const [name,key] of [['召回率','recall'],['误报率','fpr'],['精确率','precision']]){
    const b=node('button','',name);
    b.onclick=()=>{
      for(const btn of tabs.children)btn.setAttribute('aria-pressed',String(btn===b));
      chart.replaceChildren();
      for(const m of models){
        const value=m.test[key],r=node('div','miniRow'),track=node('span','meter');
        const bar=node('i');bar.style.width=value*100+'%';track.append(bar);
        r.append(node('span','',m.name),track,node('b','',(100*value).toFixed(1)+'%'));chart.append(r);
      }
    };
    tabs.append(b);
  }
  tabs.firstElementChild.click();
  card.append(tabs,chart,report);parent.append(card);
}
window.YZ={markdown,sources,comparison};
