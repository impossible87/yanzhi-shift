"use strict";
const $ = id => document.getElementById(id);
const labels = {tp:"命中", fn:"漏报", fp:"误报", tn:"正确排除"};
const feature = {gpuls:"检波器脉冲数", genergy:"检波器能量", gdpuls:"脉冲数相对变化",
  gdenergy:"能量相对变化", nbumps:"矿震次数", energy:"矿震总能量", nbumps2:"100–999 J 次数", nbumps4:"10⁴–10⁵ J 次数"};
let model = DATA.selected, page = 0, picked, rows, filtered, threshold;
const score = r => r["score"+model];
const kind = r => score(r)>=threshold ? (r.actual?"tp":"fp") : (r.actual?"fn":"tn");
const pct = (a,b) => b ? (100*a/b).toFixed(1)+"%" : "—";
const shift = r => r.shift==="W"?"采煤":"准备";
const actual = r => r.actual?"发生高能矿震":"未发生";
const line = (a,b) => '<div class="row"><span>'+a+'</span><b>'+b+'</b></div>';
function inspect(id) {
  picked = id;
  const r=rows.find(v=>v.id===id);
  $("matrix").querySelector(".picked")?.classList.remove("picked");
  $("cell"+id).classList.add("picked");
  $("case").innerHTML='<div class="row"><strong>记录 #'+id+'</strong><b>'+labels[kind(r)]+'</b></div>'+
    line("班次类型",shift(r))+line("脉冲数 / 矿震次数",r.gpuls+" / "+r.nbumps)+
    line("矿震总能量",r.energy.toLocaleString()+" J")+line("风险分数",score(r).toFixed(4))+
    line("特征异常分数",r.anomaly.toFixed(3)+(r.unusual?" · 异常":" · 常见"))+
    '<p>下一班实况：'+actual(r)+'</p>';
}
function list() {
  const mode=$("filter").value;
  filtered=rows.filter(r=>mode==="all" || (mode==="out"?r.unusual:kind(r)===mode));
  const start=page*10;
  $("list").innerHTML=filtered.slice(start,start+10).map(r=>'<tr><td><button data-case="'+r.id+'">#'+r.id+'</button></td>'+
    [shift(r),r.gpuls,r.nbumps,r.energy,r.anomaly.toFixed(3)+(r.unusual?" · 异常":""),score(r).toFixed(4),actual(r),labels[kind(r)]].map(t=>'<td>'+t+'</td>').join("")+'</tr>').join("");
  $("count").textContent=filtered.length?(start+1)+"–"+Math.min(start+10,filtered.length)+" / "+filtered.length+" 条":"没有符合条件的记录";
  $("prev").disabled=!page;
  $("next").disabled=start+10>=filtered.length;
  $("save").disabled=!filtered.length;
}
function update() {
  threshold=Number($("cut").value)/100;
  $("number").value=threshold.toFixed(2);
  const c={tp:0,fp:0,fn:0,tn:0};
  $("matrix").innerHTML=rows.map(r=>{
    const k=kind(r);c[k]++;
    const tag="#"+r.id+" · "+labels[k]+" · "+score(r).toFixed(4);
    return '<button id="cell'+r.id+'" data-case="'+r.id+'" class="'+k+'" title="'+tag+'" aria-label="'+tag+'"></button>';
  }).join("");
  $("legend").innerHTML=Object.keys(c).map(k=>'<span><i class="'+k+'"></i>'+labels[k]+' '+c[k]+'</span>').join("");
  $("stats").innerHTML=[["提示复核",c.tp+c.fp,"共 "+rows.length+" 条"],["召回率",pct(c.tp,c.tp+c.fn),"漏报 "+c.fn+" 条"],
    ["误报率",pct(c.fp,c.fp+c.tn),"误报 "+c.fp+" 条"],["精确率",pct(c.tp,c.tp+c.fp),"命中 "+c.tp+" 条"]].map(([a,b,d])=>'<div>'+a+'<b>'+b+'</b><span>'+d+'</span></div>').join("");
  inspect(picked ?? rows.find(r=>kind(r)==="fn")?.id ?? rows[0].id);
  page=0;list();
}
function choose(i) {
  model=i;
  const m=DATA.models[i];
  rows=[...DATA.rows].sort((a,b)=>score(b)-score(a)||a.id-b.id);
  $("cut").value=Math.round(m.threshold*100);
  [...$("models").children].forEach((e,j)=>e.setAttribute("aria-pressed",i===j));
  $("comparison").innerHTML=DATA.models.map((v,j)=>'<tr class="'+(j===i?"active":"")+'">'+
    [v.name,v.validation.ap.toFixed(3),v.test.ap.toFixed(3),v.threshold.toFixed(2),v.test.fn,v.test.fp].map(t=>'<td>'+t+'</td>').join("")+'</tr>').join("");
  $("bars").innerHTML=m.importance.slice(0,4).map(([k,v])=>'<div class="bar"><span>'+(feature[k]||k)+'</span><i style="width:'+100*v/m.importance[0][1]+'%"></i><span>'+v.toFixed(3)+'</span></div>').join("");
  update();
}
DATA.models.forEach((m,i)=>{
  const b=document.createElement("button"); b.textContent=m.name;
  b.onclick=()=>choose(i); $("models").append(b);
});
$("cut").oninput=update;
$("reset").onclick=()=>choose(model);
$("filter").onchange=()=>{page=0;list()};
$("prev").onclick=()=>{page--;list()};
$("next").onclick=()=>{page++;list()};
$("matrix").onclick=$("list").onclick=e=>{
  if(!e.target.dataset.case)return;
  inspect(+e.target.dataset.case);
  if(e.currentTarget===$("list"))$("case").scrollIntoView({block:"center"});
};
$("save").onclick=()=>{
  const fields=Object.keys(DATA.rows[0]);
  const lines=[fields.concat(["model","threshold","result"]).join(","),
    ...filtered.map(r=>fields.map(k=>r[k]).concat([DATA.models[model].name,threshold,labels[kind(r)]]).join(","))];
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}));
  a.download="review-"+model+"-"+threshold+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
};
choose(model);
$("ablation").innerHTML=DATA.models.map(m=>{
  const vals=["seismic","seismoacoustic","combined"].map(k=>MEANS[m.name][k].toFixed(3));
  return "<tr><td>"+m.name+"</td>"+vals.map(v=>"<td>"+(Number(v)===Math.max(...vals)?"<b>"+v+"</b>":v)+"</td>").join("")+"</tr>";
}).join("");
