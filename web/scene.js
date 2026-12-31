import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';

async function mount(){
  const host=document.querySelector('#rig'), canvas=host.querySelector('canvas');
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const scene=new T.Scene(), cam=new T.OrthographicCamera(-5,5,3,-3,.1,80);
  const gltf=await new GLTFLoader().loadAsync('equipment.glb');
  const part=n=>gltf.scene.getObjectByName(n).clone();
  const group=new T.Group();
  group.add(part('Shearer'),part('DrumL'),part('DrumR'));
  for(let j=-3;j<=3;j++){
    for(const name of ['Pan','Shield']){
      const obj=part(name);obj.position.x=1.15*j;group.add(obj);
    }
  }
  group.position.set(0,-1.25,-3);
  scene.add(group,new T.HemisphereLight(0xfff7ea,0xa1b5cb,1.7));
  for(const [x,y,z,intensity,color] of [[3,8,-5,2.55,0xfff0db],[-5,4,4,2.4,0xd4ecff],[1,1,-5,0.68,0xfff3e0]]){
    const l=new T.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l);
  }
  const draw=()=>renderer.render(scene,cam);
  const parts=group.children.map((obj,i)=>{
    const key=i<3?'0':i%2===0?'1':'2';
    const meshes=[];
    obj.traverse(o=>{
      if(!o.isMesh)return;
      const original=o.material;
      const highlight=original.clone();
      highlight.emissive.setHex(0x16666c);
      meshes.push({o,original,highlight});
    });
    return {key,meshes};
  });
  function focus(){
    const target=document.body.dataset.view==='mine'
      ? document.querySelector('#parts [aria-pressed="true"]').dataset.part : null;
    for(const {key,meshes} of parts){
      for(const {o,original,highlight} of meshes)o.material=key===target?highlight:original;
    }
    draw();
  }
  document.querySelector('#parts').addEventListener('click',focus);
  window.addEventListener('hashchange',focus);
  focus();
  cam.position.set(6,4.5,-11);
  const controls=new OrbitControls(cam,canvas);
  controls.enablePan=false;controls.enableZoom=false;controls.minPolarAngle=.22;controls.maxPolarAngle=1.64;
  controls.addEventListener('change',draw);controls.update();controls.saveState();
  function size(){
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h)return;
    const width=Math.max(9.45,6.05*w/h);
    Object.assign(cam,{left:-width/2,right:width/2,top:width*h/w/2,bottom:-width*h/w/2});
    cam.updateProjectionMatrix();renderer.setSize(w,h,false);draw();
  }
  const ro=new ResizeObserver(size);ro.observe(host);size();
  document.querySelector('#homeView').onclick=()=>controls.reset();
  host.classList.add('ready');
  canvas.addEventListener('webglcontextlost',()=>host.classList.remove('ready'));
  window.addEventListener('pagehide',e=>{
    if(e.persisted)return;
    window.removeEventListener('hashchange',focus);
    document.querySelector('#parts').removeEventListener('click',focus);
    parts.forEach(p=>p.meshes.forEach(({original,highlight})=>{original.dispose();highlight.dispose()}));
    controls.dispose();ro.disconnect();renderer.dispose();
    group.traverse(o=>{if(o.isMesh){o.geometry.dispose()}});
  },{once:true});
}
if(location.protocol!=='file:')mount().catch(()=>document.querySelector('#rig').classList.remove('ready'));
