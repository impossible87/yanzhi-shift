'use strict';
const partNotes=[
  '采煤机沿工作面移动，两端滚筒切割煤体。模型中央的机身连接左右滚筒。',
  '成排的支架支撑工作面顶板，为采煤设备提供作业空间。',
  '采煤机下方的槽体沿工作面排列，承接并运走截落的煤。',
  '左右截割滚筒安装在采煤机两端。拆解后可以从侧面观察截齿的排列。'
];
function selectPart(button){
  for(const b of $('parts').children)b.setAttribute('aria-pressed',String(b===button));
  $('partInfo').textContent=partNotes[button.dataset.part];
}
for(const b of $('parts').children)b.onclick=()=>selectPart(b);
selectPart($('parts').firstElementChild);
function rigHint(){
  document.body.classList.toggle('interactive',$('rig').classList.contains('ready'));
  $('hint').textContent=$('rig').classList.contains('ready')?'拖动旋转 · 滚轮或双指缩放 · 点选部件':'当前显示设备预览图。交互视图需本地服务和 WebGL 2。';
}
new MutationObserver(rigHint).observe($('rig'),{attributes:true,attributeFilter:['class']});
rigHint();
let loaded=false;
function route(){
  const key=location.hash.slice(1);
  const research=['analysis','poland','transfer'].includes(key);
  const view=research?'analysis':['agent','mine'].includes(key)?key:'home';
  document.body.dataset.study=research?key:'';
  for(const a of $('studyNav').children){
    if(a.hash===location.hash)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  if(research && key!=='poland')studyView(key);
  document.body.dataset.view=view;
  for(const link of document.querySelectorAll('nav a')){
    if(link.hash==='#'+view)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  document.title='岩知 · '+({home:'矿震风险分析平台',mine:'综采工作面拆解',analysis:'科研分析',agent:'AI 智能体'})[view];
  document.querySelector('.intro .eyebrow').textContent=view==='agent'?'03　 /　RESEARCH ASSISTANT':'01　 /　MODEL REVIEW';
  $('deskTitle').textContent=view==='agent'?'AI 智能体':'科研分析';
  if(!loaded && location.protocol!=='file:' && view==='mine'){
    loaded=true;
    const script=document.createElement('script');script.src='mine.js';document.body.append(script);
  }
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',route);
route();
