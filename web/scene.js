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
  renderer.toneMappingExposure=1.03;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-5,5,3,-3,.1,100);
  const {scene:source}=await new GLTFLoader().loadAsync('equipment.glb');
  const pmrem=new T.PMREMGenerator(renderer),studio=new RoomEnvironment();
  const env=pmrem.fromScene(studio,.035);
  scene.environment=env.texture;scene.environmentIntensity=.6;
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
  // Object-space finish stays attached when inspecting or rotating parts.
  const grain=new Uint8Array(256*256);
  let seed=266;
  for(let i=0;i<grain.length;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    grain[i]=seed>>>24;
  }
  const noise=new T.DataTexture(grain,256,256,T.RedFormat);
  noise.wrapS=noise.wrapT=T.RepeatWrapping;
  noise.magFilter=T.LinearFilter;noise.minFilter=T.LinearMipmapLinearFilter;
  noise.generateMipmaps=true;noise.needsUpdate=true;
  function finish(shader){
    shader.uniforms.grain={value:noise};
    shader.vertexShader='varying vec2 surfaceUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      surfaceUV=vec2(position.x+.57*position.z,position.y+.78*position.z);
    `);
    shader.fragmentShader='uniform sampler2D grain; varying vec2 surfaceUV;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float mottling=texture2D(grain,surfaceUV*.032).r*.50
        +texture2D(grain,surfaceUV*.13).r*.32+texture2D(grain,surfaceUV*.6).r*.18;
      float brushed=texture2D(grain,surfaceUV*vec2(.08,1.35)).r;
      float wear=smoothstep(.66,.79,mottling*.8+.2*brushed);
      diffuseColor.rgb*=clamp(.48+.67*mottling+.25*brushed,.43,1.18);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.108,.10),wear*.7);
      roughnessFactor=clamp(roughnessFactor+.28*(brushed-.5)+.14*wear,.24,.86);
    `);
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
      const id=key+':'+mesh.material.name;
      if(!materials.has(id)){
        const mat=mesh.material.clone();
        if(mat.name==='Rubber')mat.roughness=.86;
        mat.onBeforeCompile=finish;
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
  const guidelines=new T.Group();
  const dashed=new T.LineDashedMaterial({color:0xffb27d,dashSize:.09,gapSize:.055,transparent:true,opacity:.75});
  for(const item of items.filter(o=>o.key===3||Math.abs(o.index)===3)){
    const start=new T.Box3().setFromObject(item.obj).getCenter(new T.Vector3());
    const end=start.clone().add(item.offset);
    const line=new T.Line(new T.BufferGeometry().setFromPoints([start,end]),dashed);
    line.computeLineDistances();guidelines.add(line);
  }
  assembly.add(guidelines);
  const marks=[0,1,2,3].map(key=>{
    const pin=document.createElement('span');
    pin.textContent='0'+(key+1);el('pins').append(pin);
    const item=items.find(e=>e.key===key&&Math.abs(e.base.x)<(key===3?4:.01));
    const anchor=new T.Box3().setFromObject(item.obj).getCenter(new T.Vector3()).sub(item.base);
    return {pin,item,anchor};
  });
  const controls=new OrbitControls(cam,canvas);
  cam.position.set(6,5.25,-13);
  controls.enablePan=false;controls.enableZoom=true;
  controls.minZoom=.75;controls.maxZoom=2;controls.zoomSpeed=.65;
  controls.minPolarAngle=.01;controls.maxPolarAngle=1.68;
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
    guidelines.visible=!solo&&t>.5;
    dashed.opacity=Math.max(0,(t-.5)*1.6);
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
    el('spread').style.setProperty('--filled',el('amount').textContent);
    el('spread').disabled=el('explode').disabled=single;
    el('explode').textContent=!solo&&t>=.5?'合拢设备':'拆解演示';
    el('isolate').textContent=single?'显示全部':'单独查看';
    el('isolate').setAttribute('aria-pressed',String(single));
    draw();
  }
  function sync(){
    selected=Number(el('parts').querySelector('[aria-pressed=true]').dataset.part);
    el('spin').disabled=single&&selected!==3;
    if(el('spin').disabled)stopSpin();
    for(const [id,mat] of materials)mat.emissive.setHex(mine()&&!single&&id.startsWith(selected+':')?0x210b01:0);
    arrange();
  }
  function fit(){
    cam.zoom=1;cam.updateProjectionMatrix();
  }
  function move(t){
    fit();
    gsap.killTweensOf(state);
    gsap.to(state,{t,duration:reduced.matches?0:1.15,ease:'power2.inOut',onUpdate:arrange});
  }
  const viewpoints=[new T.Vector3(6,5.25,-13),new T.Vector3(0,0,-15),new T.Vector3(0,15,-.16)];
  const buttons=[...el('angles').querySelectorAll('[data-viewpoint]')];
  const cameraPose=new T.Spherical();
  let motion=null;
  function stopView(index=-1){
    motion?.kill();motion=null;
    el('orbit').setAttribute('aria-pressed','false');
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  }
  function updateCamera(){
    cam.position.setFromSpherical(cameraPose);controls.update();
  }
  function view(index){
    stopView(index);fit();
    cameraPose.setFromVector3(cam.position);
    const target=new T.Spherical().setFromVector3(viewpoints[index]);
    const gap=target.theta-cameraPose.theta;
    motion=gsap.timeline({onUpdate:updateCamera}).to(cameraPose,{
      phi:target.phi,theta:cameraPose.theta+Math.atan2(Math.sin(gap),Math.cos(gap)),
      duration:reduced.matches?0:.72,ease:'power2.inOut'
    });
    if(reduced.matches)updateCamera();
  }
  function orbit(){
    if(el('orbit').getAttribute('aria-pressed')==='true'){stopView();return}
    stopView();
    cameraPose.setFromVector3(cam.position);
    el('orbit').setAttribute('aria-pressed','true');
    motion=gsap.timeline({onUpdate:updateCamera,onComplete:()=>stopView()})
      .to(cameraPose,{phi:1.21,duration:.48,ease:'power2.inOut'})
      .to(cameraPose,{theta:'+=6.28318530718',duration:16,ease:'none'});
  }
  const drums=items.filter(o=>o.key===3);
  let spin=null;
  function stopSpin(){
    spin?.kill();spin=null;
    el('spin').setAttribute('aria-pressed','false');
    el('spin').textContent='滚筒转动';
  }
  function turnDrums(){
    if(spin){stopSpin();return}
    el('spin').setAttribute('aria-pressed','true');
    el('spin').textContent='停止转动';
    spin=gsap.to(drums.map(o=>o.obj.rotation),{
      z:i=>i?'-=6.28318530718':'+=6.28318530718',duration:5,ease:'none',onUpdate:draw,onComplete:stopSpin
    });
  }
  function reset(){
    stopSpin();drums.forEach(o=>o.obj.rotation.z=0);
    stopView(0);
    gsap.killTweensOf(state);single=false;state.t=0;controls.reset();sync();
  }
  const events=new AbortController(),on=(node,type,fn)=>node.addEventListener(type,fn,{signal:events.signal});
  buttons.forEach((b,i)=>on(b,'click',()=>view(i)));
  on(el('orbit'),'click',orbit);
  on(el('spin'),'click',turnDrums);
  on(document,'visibilitychange',()=>{if(document.hidden){stopView();stopSpin()}});
  on(canvas,'pointerdown',()=>stopView());
  on(el('spread'),'input',e=>{fit();gsap.killTweensOf(state);state.t=+e.target.value/100;arrange()});
  on(el('explode'),'click',()=>move(state.t>=.5?0:1));
  on(el('homeView'),'click',reset);
  on(el('isolate'),'click',()=>{fit();gsap.killTweensOf(state);single=!single;sync()});
  on(el('parts'),'click',sync);
  on(window,'hashchange',()=>{if(!mine())reset();else sync()});
  on(reduced,'change',()=>{if(reduced.matches){stopView();stopSpin();gsap.killTweensOf(state)}});
  const ray=new T.Raycaster(),start=new T.Vector2();
  on(canvas,'pointerdown',e=>start.set(e.clientX,e.clientY));
  on(canvas,'pointerup',e=>{
    if(!mine()||!e.isPrimary||Math.hypot(start.x-e.clientX,start.y-e.clientY)>5)return;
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
  if(mine()&&!reduced.matches){
    cameraPose.setFromVector3(cam.position);
    cameraPose.theta+=.32;cameraPose.phi-=.12;updateCamera();view(0);
  }
  on(canvas,'webglcontextlost',()=>{stopView();stopSpin();host.classList.remove('ready');gsap.killTweensOf(state)});
  on(canvas,'webglcontextrestored',()=>{size();host.classList.add('ready')});
  on(window,'pagehide',e=>{
    if(e.persisted)return;
    stopView();stopSpin();noise.dispose();events.abort();guidelines.children.forEach(l=>l.geometry.dispose());dashed.dispose();gsap.killTweensOf(state);controls.dispose();ro.disconnect();
    materials.forEach(m=>m.dispose());targets.forEach(mesh=>mesh.geometry.dispose());
    env.dispose();renderer.dispose();
  });
}
if(location.protocol!=='file:')mount().catch(e=>console.warn('3D preview fallback',e.message));
