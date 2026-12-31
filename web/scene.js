import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {gsap} from 'gsap';

async function mount(){
  const el=id=>document.getElementById(id);
  const host=el('rig'),canvas=host.querySelector('canvas');
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.92;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-5,5,3,-3,.1,100);
  const {scene:source}=await new GLTFLoader().loadAsync('equipment.glb');
  const pmrem=new T.PMREMGenerator(renderer),studio=new RoomEnvironment();
  const env=pmrem.fromScene(studio,.035);
  scene.environment=env.texture;scene.environmentIntensity=.53;
  studio.dispose();pmrem.dispose();
  scene.add(new T.HemisphereLight(0xddebff,0x3f5060,.8));
  for(const [x,y,z,p,c] of [[4,8,-6,2,0xfff1df],[-5,5,4,3,0xace0ff],[-5,1,-5,.65,0xffe5bd]]){
    const light=new T.DirectionalLight(c,p);light.position.set(x,y,z);
    if(x===4){
      light.castShadow=true;
      light.shadow.mapSize.set(2048,2048);
      Object.assign(light.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.25,far:25});
      light.shadow.camera.updateProjectionMatrix();
      light.shadow.normalBias=.018;
    }
    scene.add(light);
  }
  const assembly=new T.Group(),items=[],targets=[],materials=new Map();
  const center=new T.Vector3(0,1.2,3);
  scene.add(assembly);
  function add(name,key,index,delta){
    const obj=source.getObjectByName(name).clone();
    obj.position.x+=index*1.15;
    obj.position.sub(center);
    const entry={obj,key,index,base:obj.position.clone(),offset:new T.Vector3(...delta)};
    items.push(entry);assembly.add(obj);
    obj.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const id=key+':'+mesh.material.uuid;
      if(!materials.has(id)){
        const mat=mesh.material.clone();
        const paint={'Oxide red':0x805033,'Safety ochre':0xb66b32,'Warning':0xc86a20,'Gear steel':0x68737c,'Piston':0x9ea6aa,'Graphite':0x37404a};
        if(paint[mat.name])mat.color.setHex(paint[mat.name]);
        mat.metalness=Math.max(mat.metalness,.32);
        mat.roughness=T.MathUtils.clamp(mat.roughness,.27,.63);
        materials.set(id,mat);
      }
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.material=materials.get(id);
      mesh.userData.part=key;targets.push(mesh);
    });
  }
  add('Shearer',0,0,[0,.16,-.52]);
  add('DrumL',3,0,[-1.60,.18,-1.29]);
  add('DrumR',3,0,[1.60,.18,-1.29]);
  for(let j=-3;j<=3;j++){
    add('Pan',2,j,[j*.1,-1.04,-.91]);
    add('Shield',1,j,[j*.17,1.04,1.15]);
  }
  const marks=[0,1,2,3].map(key=>{
    const pin=document.createElement('span');
    pin.textContent='0'+(key+1);el('pins').append(pin);
    const item=items.find(e=>e.key===key&&Math.abs(e.base.x)<(key===3?4:.01));
    const anchor=new T.Box3().setFromObject(item.obj).getCenter(new T.Vector3()).sub(item.base);
    return {pin,item,anchor};
  });
  const controls=new OrbitControls(cam,canvas);
  cam.position.set(7.1,5.35,-12);
  controls.enablePan=false;controls.enableZoom=false;
  controls.minPolarAngle=.18;controls.maxPolarAngle=1.68;
  controls.update();controls.saveState();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const mine=()=>document.body.dataset.view==='mine';
  const state={t:0};
  let single=false,selected=0,w=0,h=0;
  const isolatedCenter=new T.Vector3(),bounds=new T.Box3(),tmp=new T.Vector3();
  function draw(){
    if(!w||!h)return;
    renderer.render(scene,cam);
    for(const {pin,item,anchor} of marks){
      pin.hidden=!mine()||single||state.t<.35;
      if(pin.hidden)continue;
      tmp.copy(anchor).applyMatrix4(item.obj.matrixWorld).project(cam);
      pin.style.transform='translate('+Math.round((1+tmp.x)*w/2)+'px,'+Math.round((1-tmp.y)*h/2)+'px)';
      pin.classList.toggle('active',item.key===selected);
    }
  }
  function arrange(){
    const t=mine()?state.t:0,solo=mine()&&single;
    assembly.position.set(0,0,0);assembly.updateMatrixWorld();
    bounds.makeEmpty();
    for(const {obj,key,index,base,offset} of items){
      obj.visible=!solo||(key===selected&&index===0&&obj.name!=='DrumR');
      obj.position.copy(base).addScaledVector(offset,solo?0:t);
      if(solo&&obj.visible)bounds.expandByObject(obj);
    }
    if(solo)assembly.position.sub(bounds.getCenter(isolatedCenter));
    const wide=solo?bounds.getSize(tmp).length()*1.05:9.8+3.25*t;
    const height=solo?wide*(selected===0?.72:1):6.12+3.8*t;
    if(w&&h){
      const width=Math.max(wide,height*w/h);
      Object.assign(cam,{left:-width/2,right:width/2,top:width*h/w/2,bottom:-width*h/w/2});
      cam.updateProjectionMatrix();
    }
    el('spread').value=Math.round((solo?0:t)*100);el('amount').textContent=el('spread').value+'%';
    el('spread').disabled=el('explode').disabled=single;
    el('explode').textContent=!solo&&t>=.5?'合拢设备':'拆解演示';
    el('isolate').textContent=single?'显示全部':'单独查看';
    el('isolate').setAttribute('aria-pressed',String(single));
    draw();
  }
  function sync(){
    selected=Number(el('parts').querySelector('[aria-pressed=true]').dataset.part);
    for(const [id,mat] of materials)mat.emissive.setHex(mine()&&!single&&id.startsWith(selected+':')?0x351704:0);
    arrange();
  }
  function move(t){
    gsap.killTweensOf(state);
    gsap.to(state,{t,duration:reduced.matches?0:1.15,ease:'power2.inOut',onUpdate:arrange});
  }
  function reset(){
    gsap.killTweensOf(state);single=false;state.t=0;controls.reset();sync();
  }
  const events=new AbortController(),on=(node,type,fn)=>node.addEventListener(type,fn,{signal:events.signal});
  on(el('spread'),'input',e=>{gsap.killTweensOf(state);state.t=+e.target.value/100;arrange()});
  on(el('explode'),'click',()=>move(state.t>=.5?0:1));
  on(el('homeView'),'click',reset);
  on(el('isolate'),'click',()=>{gsap.killTweensOf(state);single=!single;sync()});
  on(el('parts'),'click',sync);
  on(window,'hashchange',()=>{if(!mine())reset();else sync()});
  on(reduced,'change',()=>{if(reduced.matches)gsap.killTweensOf(state)});
  const ray=new T.Raycaster(),start=new T.Vector2();
  on(canvas,'pointerdown',e=>start.set(e.clientX,e.clientY));
  on(canvas,'pointerup',e=>{
    if(!mine()||Math.hypot(start.x-e.clientX,start.y-e.clientY)>5)return;
    const rect=canvas.getBoundingClientRect();
    ray.setFromCamera({x:(e.clientX-rect.left)*2/w-1,y:1-(e.clientY-rect.top)*2/h},cam);
    const hit=ray.intersectObjects(targets,false).find(x=>x.object.parent.visible);
    if(hit)el('parts').children[hit.object.userData.part].click();
  });
  controls.addEventListener('change',draw);
  function size(){
    w=host.clientWidth;h=host.clientHeight;
    if(!w||!h)return;
    renderer.setSize(w,h,false);arrange();
  }
  const ro=new ResizeObserver(size);ro.observe(host);size();sync();
  host.classList.add('ready');
  on(canvas,'webglcontextlost',()=>{host.classList.remove('ready');gsap.killTweensOf(state)});
  on(canvas,'webglcontextrestored',()=>{size();host.classList.add('ready')});
  on(window,'pagehide',e=>{
    if(e.persisted)return;
    events.abort();gsap.killTweensOf(state);controls.dispose();ro.disconnect();
    materials.forEach(m=>m.dispose());targets.forEach(mesh=>mesh.geometry.dispose());
    env.dispose();renderer.dispose();
  });
}
if(location.protocol!=='file:')mount().catch(e=>console.warn('3D preview fallback',e.message));
