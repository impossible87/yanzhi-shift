'use strict';
const partNotes=[
  '采煤机沿工作面移动，两端滚筒切割煤体。模型中央的机身连接左右滚筒。',
  '成排的支架支撑工作面顶板，为采煤设备提供作业空间。',
  '采煤机下方的槽体沿工作面排列，承接并运走截落的煤。'
];
function selectPart(button){
  for(const b of $('parts').children)b.setAttribute('aria-pressed',String(b===button));
  $('partInfo').textContent=partNotes[button.dataset.part];
}
for(const b of $('parts').children)b.onclick=()=>selectPart(b);
selectPart($('parts').firstElementChild);
const lines=[];
for(let i=0;i<47;i++){
  const pts=[];
  for(let j=0;j<=160;j++){
    const a=j*Math.PI/80;
    const r=(64+i*17)*(1+.13*Math.sin(3*a+i*.016)+.07*Math.cos(5*a-.012*i)+.03*Math.sin(8*a));
    pts.push(Math.round(1050+1.2*r*Math.cos(a))+','+Math.round(312+.8*r*Math.sin(a)));
  }
  lines.push('<path d="M'+pts.join('L')+'Z"/>');
}
$('terrain').innerHTML=lines.join('');
function rigHint(){
  $('hint').textContent=$('rig').classList.contains('ready')?'拖动旋转模型，选择部件查看高亮区域。':'当前显示设备预览图。交互视图需本地服务和 WebGL 2。';
}
new MutationObserver(rigHint).observe($('rig'),{attributes:true,attributeFilter:['class']});
rigHint();
let loaded=false;
function route(){
  const key=location.hash.slice(1);
  const view=['analysis','agent','mine'].includes(key)?key:'home';
  document.body.dataset.view=view;
  for(const link of document.querySelectorAll('nav a')){
    if(link.hash==='#'+view)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  $('deskTitle').textContent=view==='agent'?'AI 智能体':'科研分析';
  if(!loaded && location.protocol!=='file:' && ['home','mine'].includes(view)){
    loaded=true;
    const script=document.createElement('script');script.src='mine.js';document.body.append(script);
  }
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',route);
route();
