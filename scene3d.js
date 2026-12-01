import * as T from './vendor/three-0.180.0/three.module.min.js';
import {OrbitControls} from './vendor/three-0.180.0/OrbitControls.js';
const $=id=>document.getElementById(id);
let active,callbacks={},generation=0;
export function configureScene(c){callbacks=c;}
const vertex=`out vec3 worldPos;void main(){worldPos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);}`;
const fragment=`precision highp float;precision highp sampler3D;
uniform sampler3D volume;uniform vec3 eye;uniform vec3 extent;uniform float strength;uniform float depth;uniform float cutY;uniform bool cutting;uniform bool showPlane;
in vec3 worldPos;out vec4 outColor;
float signalAt(vec3 p){vec3 uv=vec3(p.x/extent.x+.5,.5-p.z/extent.z,.5-p.y/extent.y);uv.z=(uv.z*(depth-1.)+.5)/depth;return texture(volume,uv).r;}
void main(){vec3 ray=normalize(worldPos-eye);vec3 inv=1./ray;vec3 nearV=(-extent*.5-eye)*inv,farV=(extent*.5-eye)*inv;vec3 lo=min(nearV,farV),hi=max(nearV,farV);float begin=max(max(lo.x,lo.y),lo.z);float end=min(min(hi.x,hi.y),hi.z);begin=max(begin,0.);if(end<=begin)discard;float dt=(end-begin)/192.;float planeT=(cutY-eye.y)/ray.y;vec4 accum=vec4(0.);for(int i=0;i<192;i++){float t=begin+(float(i)+.5)*dt;vec3 p=eye+ray*t;if(showPlane&&planeT>=t-dt*.5&&planeT<t+dt*.5){float pv=signalAt(eye+ray*planeT);if(pv>.035){accum.rgb+=(1.-accum.a)*vec3(pv);accum.a=1.;break;}}if(cutting&&p.y>cutY)continue;float v=signalAt(p);if(v<.035)continue;float a=smoothstep(.06,.48,v)*strength*.095*dt;vec3 n=vec3(signalAt(p+vec3(1.5,0,0))-signalAt(p-vec3(1.5,0,0)),signalAt(p+vec3(0,2.5,0))-signalAt(p-vec3(0,2.5,0)),signalAt(p+vec3(0,0,1.5))-signalAt(p-vec3(0,0,1.5)));float light=.65+.5*abs(dot(normalize(n+vec3(.00001)),normalize(vec3(-.5,1.,.7))));vec3 color=mix(vec3(.32,.38,.41),vec3(1.,.88,.74),smoothstep(.03,.60,v))*light;accum.rgb+=(1.-accum.a)*color*a;accum.a+=(1.-accum.a)*a;if(accum.a>.98)break;}if(accum.a<.008)discard;outColor=vec4(accum.rgb/max(accum.a,.001),accum.a);}`;
function readMask(info,n){
 if(info?.format!=='brain-candidate-v1'||info.geometryVerified!==false||info.mask?.voxels!==n)throw Error('缺少相符的候選腦部遮罩');
 const r=info.mask,raw=atob(r.runs),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));if(bytes.length%4)throw Error('遮罩資料不完整');
 const view=new DataView(bytes.buffer),mask=new Uint8Array(n);let offset=0,value=r.first;if(![0,1].includes(value))throw Error('遮罩格式錯誤');
 for(let i=0;i<bytes.length;i+=4){const size=view.getUint32(i,true);if(!size||offset+size>n)throw Error('遮罩長度錯誤');if(value)mask.fill(1,offset,offset+size);offset+=size;value=1-value;}if(offset!==n)throw Error('遮罩長度錯誤');return mask;
}

const IMAGE_SIZE=768;
const DISPLAY_SIZE=256;
const SLICE_STEP=4;
const POINT_COLOR='#75dacc';
const REFERENCE_COLOR='#ffca8e';
const marksByStudy=new WeakMap();

function initLayout(p){
 if(!$('spatial')){
  const section=document.createElement('section');
  section.id='spatial';
  document.body.append(section);
 }
 const container=$('spatial');
 delete container.dataset.ready;
 container.innerHTML=`
  <header class="spatial-header">
   <div class="spatial-brand"><span>M³</span><div>MEDICAL 3D<small>腦部影像解說</small></div></div>
   <div class="spatial-study">
    <label class="sr-only" for="spatialStudy">檢查日期</label><select id="spatialStudy"></select>
    <button id="spatialLock" ${$('lock').hidden?'hidden':''}>鎖定</button>
   </div>
  </header>
  <main class="spatial-workspace">
   <section class="spatial-view" aria-labelledby="spatialTitle">
    <header class="spatial-view-header">
     <h1 id="spatialTitle">腦部 MRI 立體定位</h1>
     <p id="spatialText"></p>
    </header>
    <div class="spatial-stage" id="spatialStage">
     <canvas id="spatialCanvas" aria-label="可拖曳旋轉的 MRI 立體示意"></canvas>
     <div class="spatial-tools">
      <button id="spatialRotate" aria-pressed="false" aria-label="自動旋轉" title="自動旋轉" disabled>↻</button>
      <button id="spatialHome" aria-label="重設視角" title="重設視角" disabled>⌂</button>
     </div>
     <div class="spatial-tag" id="spatialTag" hidden><i></i><span></span></div>
     <p class="spatial-render-status" id="spatialRenderStatus" role="status">正在載入立體影像…</p>
    </div>
    <nav class="spatial-modes" aria-label="立體觀看方式">
     <button type="button" data-spatial="cut">剖開看裡面</button>
     <button type="button" data-spatial="locate">透明看位置</button>
     <button type="button" data-spatial="whole">完整看大腦</button>
    </nav>
   </section>
   <aside class="spatial-source" aria-label="MRI 原片">
    <div class="source-title"><h2>MRI 原片</h2><output id="spatialFrame"></output></div>
    <div class="source-image">
     <img id="spatialSource" width="768" height="768" alt="目前的 MRI 原片">
     <canvas id="spatialOverlay" width="768" height="768" tabindex="-1" aria-label="定位點選取區" aria-describedby="spatialPlacement"></canvas>
    </div>
    <p class="source-caption" id="spatialCaption"></p>
    <label for="spatialSlice">切片</label>
    <input id="spatialSlice" type="range" min="0" max="${p.framesBase64.length-1}">
    <button id="spatialAdd" aria-controls="spatialEditor" aria-expanded="false">新增定位點</button>
    <form class="spatial-editor" id="spatialEditor" hidden>
     <p id="spatialPlacement">點選原片上的位置，也可用方向鍵移動定位點。</p>
     <label for="spatialName">位置名稱</label>
     <input id="spatialName" name="mark" type="text" maxlength="40" placeholder="例如：側腦室" autocomplete="off" required>
     <div class="spatial-editor-actions">
      <button type="submit" id="spatialSave" disabled>加入清單</button>
      <button type="button" id="spatialCancel">取消</button>
     </div>
    </form>
   </aside>
   <aside class="spatial-sidebar" aria-label="影像定位">
    <section class="spatial-locations">
     <h2>定位清單</h2>
     <div id="spatialLocations" class="spatial-location-list"></div>
     <div class="spatial-location-actions">
      <button id="spatialRemove" hidden>移除選取的定位點</button>
     </div>
     <p class="sr-only" id="spatialLocationStatus" role="status"></p>
    </section>
    <button id="spatialReport" class="spatial-report">報告與治療說明</button>
   </aside>
  </main>
  <footer class="spatial-footer">
   <details>
    <summary>影像來源與定位範圍</summary>
    <p>本次立體示意由 ${p.framesBase64.length} 張 MRI 顯示圖與候選腦部遮罩建立。影像比例、病人方向與毫米尺度未校準。橙框標示報告說明所用的原片閱讀區域。自加定位點由你在原片上指定，會保留到網頁重新載入或鎖定。</p>
   </details>
  </footer>`;
 for(const option of $('dataset').options){
  if(option.value==='phantom')continue;
  const copy=option.cloneNode(true);
  copy.textContent=option.textContent.replace(/ · 序列.*/,'');
  $('spatialStudy').append(copy);
 }
 $('spatialStudy').value=$('dataset').value;
 $('spatialStudy').onchange=e=>callbacks.onStudy?.(e.target.value);
 $('spatialLock').onclick=()=>location.reload();
 $('spatialReport').onclick=()=>{
  setSpatialVisible(false);
  callbacks.onReport?.(p);
 };
}

export function setSpatialVisible(yes){
 $('spatial')?.toggleAttribute('hidden',!yes);
 document.body.classList.toggle('spatial-mode',yes);
 if(yes){
  window.scrollTo(0,0);
  document.body.classList.remove('family-mode');
  $('family')?.setAttribute('hidden','');
  active?.resize();
 }else{
  active?.pause();
 }
}

export async function showSpatial(p){
 const token=++generation;
 active?.dispose();
 active=null;
 const n=p?.framesBase64?.length;
 if(!p?.familyGuide||!Array.isArray(p.framesBase64)||n<2||n>128||p.dimensions?.join(',')!==`256,256,${n}`){
  throw Error('這份資料沒有可用的立體解說');
 }
 const guide=p.familyGuide;
 if(!Number.isInteger(guide.frame)||guide.frame<0||guide.frame>=n||!Array.isArray(guide.roi)||guide.roi.length!==4||
    guide.roi.some(v=>!Number.isFinite(v)||v<0||v>IMAGE_SIZE)||
    guide.roi[0]+guide.roi[2]>IMAGE_SIZE||guide.roi[1]+guide.roi[3]>IMAGE_SIZE){
  throw Error('原片定位資料不完整');
 }
 initLayout(p);
 setSpatialVisible(true);

 const [rx,ry,rw,rh]=guide.roi;
 const reference={name:guide.location||'病灶參考位置',frame:guide.frame,x:rx+rw/2,y:ry+rh/2};
 const marks=marksByStudy.get(p)??[];
 marksByStudy.set(p,marks);
 const source=$('spatialSource'),overlay=$('spatialOverlay'),editor=$('spatialEditor');
 const context=overlay.getContext('2d'),list=$('spatialLocations'),name=$('spatialName');
 const sourceImage=overlay.parentElement;
 const modes=$('spatial').querySelectorAll('[data-spatial]');
 let selected=reference,frame,mode='cut',draft=null,renderer;

 function drawOverlay(){
  context.clearRect(0,0,IMAGE_SIZE,IMAGE_SIZE);
  if(frame===reference.frame){
   context.strokeStyle=REFERENCE_COLOR;
   context.lineWidth=4;
   context.setLineDash([11,7]);
   context.strokeRect(rx,ry,rw,rh);
   context.setLineDash([]);
  }
  const point=editor.hidden?(selected!==reference&&selected.frame===frame?selected:null):draft;
  if(point){
   context.beginPath();
   context.arc(point.x,point.y,13,0,Math.PI*2);
   context.moveTo(point.x-24,point.y);
   context.lineTo(point.x-13,point.y);
   context.moveTo(point.x+13,point.y);
   context.lineTo(point.x+24,point.y);
   context.moveTo(point.x,point.y-24);
   context.lineTo(point.x,point.y-13);
   context.moveTo(point.x,point.y+13);
   context.lineTo(point.x,point.y+24);
   context.strokeStyle='#0b1723';
   context.lineWidth=9;
   context.stroke();
   context.strokeStyle=POINT_COLOR;
   context.lineWidth=5;
   context.stroke();
  }
 }

 function refresh(){
  const presetVisible=frame===reference.frame;
  const pointVisible=selected!==reference&&selected.frame===frame;
  drawOverlay();
  const caption=[];
  if(presetVisible)caption.push('橙框是病灶的原片閱讀區域');
  if(pointVisible&&editor.hidden)caption.push(`綠色十字 · ${selected.name}`);
  $('spatialCaption').textContent=caption.join('；')||'可移動切片，或從定位清單跳到指定位置。';
  renderer?.update(mode,frame,editor.hidden?(pointVisible?selected:null):draft);
 }

 function setSlice(next){
  if(frame!==next){
   frame=next;
   draft=null;
   source.src=`data:image/jpeg;base64,${p.framesBase64[frame]}`;
   $('spatialSlice').value=frame;
   $('spatialFrame').textContent=`${frame+1} / ${n}`;
   $('spatialSlice').setAttribute('aria-valuetext',`第 ${frame+1} 張，共 ${n} 張`);
   updateEditor();
  }
  refresh();
 }

 function setMode(next){
  mode=next;
  renderer?.pause();
  for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.spatial===mode));
  $('spatialText').textContent={
   cut:'移動切片時，立體剖面會跟著原片切換。',
   locate:'透過半透明的腦部影像查看標記所在的切片。',
   whole:'拖曳旋轉大腦，觀察 MRI 影像的立體外觀。'
  }[mode];
  refresh();
 }

 function drawLocations(){
  list.replaceChildren();
  for(const point of [reference,...marks]){
   const button=document.createElement('button');
   button.type='button';
   button.className='spatial-location-btn';
   button.dataset.location=point===reference?'reference':'custom';
   button.setAttribute('aria-pressed',String(selected===point));
   const dot=document.createElement('i');
   dot.setAttribute('aria-hidden','true');
   const label=document.createElement('span');
   const title=document.createElement('strong');
   title.textContent=point.name;
   const detail=document.createElement('small');
   detail.textContent=`${point===reference?'報告參考':'自加定位'} · 第 ${point.frame+1} 張`;
   label.append(title,detail);
   button.append(dot,label);
   button.onclick=()=>{
    selectPoint(point);
    // The active slice is below the volume on narrow displays.
    if(source.getBoundingClientRect().bottom<0)source.scrollIntoView({block:'nearest'});
   };
   list.append(button);
  }
  $('spatialRemove').hidden=selected===reference;
 }

 function selectPoint(point){
  if(!editor.hidden)closeEditor();
  selected=point;
  renderer?.pause();
  if(mode==='whole')setMode('locate');
  setSlice(point.frame);
  const points=[reference,...marks];
  [...list.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(points[i]===selected)));
  $('spatialRemove').hidden=selected===reference;
 }

 function updateEditor(){
  $('spatialSave').disabled=!draft||!name.value.trim();
  $('spatialPlacement').textContent=draft
   ? '已選定位置。可再點原片調整，或輸入名稱後加入清單。'
   : '點選原片上的位置，也可用方向鍵移動定位點。';
 }

 function closeEditor(){
  editor.hidden=true;
  overlay.tabIndex=-1;
  sourceImage.classList.remove('is-placing');
  $('spatialAdd').setAttribute('aria-expanded','false');
  draft=null;
  name.value='';
  refresh();
 }

 function place(x,y){
  const clamp=v=>Math.max(0,Math.min(IMAGE_SIZE,Math.round(v)));
  draft={x:clamp(x),y:clamp(y),frame};
  updateEditor();
  refresh();
 }

 $('spatialAdd').onclick=()=>{
  if(!editor.hidden){
   closeEditor();
   return;
  }
  editor.hidden=false;
  overlay.tabIndex=0;
  sourceImage.classList.add('is-placing');
  $('spatialAdd').setAttribute('aria-expanded','true');
  if(mode==='whole')setMode('locate');
  renderer?.pause();
  updateEditor();
  refresh();
  overlay.focus({preventScroll:true});
  if(overlay.getBoundingClientRect().bottom<0)overlay.scrollIntoView({block:'nearest'});
 };
 overlay.onclick=e=>{
  if(editor.hidden)return;
  const box=overlay.getBoundingClientRect();
  place((e.clientX-box.left)/box.width*IMAGE_SIZE,(e.clientY-box.top)/box.height*IMAGE_SIZE);
 };
 overlay.onkeydown=e=>{
  const offset={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
  if(!offset||editor.hidden)return;
  e.preventDefault();
  const step=e.shiftKey?24:6;
  place((draft?.x??IMAGE_SIZE/2)+offset[0]*step,(draft?.y??IMAGE_SIZE/2)+offset[1]*step);
 };
 name.oninput=updateEditor;
 $('spatialCancel').onclick=()=>{
  closeEditor();
  $('spatialAdd').focus();
 };
 editor.onsubmit=e=>{
  e.preventDefault();
  if(!draft||!name.value.trim())return;
  const point={...draft,name:name.value.trim()};
  marks.push(point);
  drawLocations();
  selectPoint(point);
  $('spatialAdd').focus();
  $('spatialLocationStatus').textContent=`已加入 ${point.name}`;
 };
 $('spatialRemove').onclick=()=>{
  const index=marks.indexOf(selected);
  if(index<0)return;
  const removed=marks.splice(index,1)[0];
  selectPoint(reference);
  drawLocations();
  list.firstElementChild.focus();
  $('spatialLocationStatus').textContent=`已移除 ${removed.name}`;
 };
 $('spatialSlice').oninput=e=>{
  renderer?.pause();
  if(mode==='whole')setMode('cut');
  setSlice(Number(e.target.value));
 };
 for(const button of modes)button.onclick=()=>setMode(button.dataset.spatial);

 drawLocations();
 setSlice(reference.frame);
 setMode('cut');
 active={
  pause:()=>renderer?.pause(),
  resize:()=>renderer?.resize(),
  dispose:()=>renderer?.dispose()
 };
 const status=$('spatialRenderStatus');
 try{
  renderer=await buildRenderer(p,reference,()=>token===generation);
  if(!renderer)return;
  status.hidden=true;
  renderer.resize();
  refresh();
 }catch{
  if(token!==generation)return;
  status.textContent='立體影像目前無法顯示。仍可查看原片與定位清單。';
  $('spatialStage').classList.add('is-unavailable');
  for(const button of modes)button.disabled=true;
 }
 $('spatial').dataset.ready='true';
}

async function buildRenderer(p,reference,isCurrent){
 const canvas=$('spatialCanvas'),stage=$('spatialStage'),tag=$('spatialTag');
 const rotate=$('spatialRotate'),home=$('spatialHome');
 const n=p.framesBase64.length,res=n<=64?512:256;
 const mask=readMask(p.brainExtraction,DISPLAY_SIZE*DISPLAY_SIZE*n);
 const values=new Uint8Array(res*res*n);
 const decodeCanvas=document.createElement('canvas');
 decodeCanvas.width=decodeCanvas.height=res;
 const context=decodeCanvas.getContext('2d',{willReadFrequently:true});
 for(let z=0;z<n;z++){
  const raw=Uint8Array.from(atob(p.framesBase64[z]),c=>c.charCodeAt(0));
  const bitmap=await createImageBitmap(new Blob([raw],{type:'image/jpeg'}));
  if(!isCurrent()){
   bitmap.close();
   return;
  }
  context.drawImage(bitmap,0,0,res,res);
  bitmap.close();
  const rgba=context.getImageData(0,0,res,res).data;
  for(let y=0;y<res;y++){
   const imageRow=(z*res+res-1-y)*res;
   const maskRow=(z*DISPLAY_SIZE+DISPLAY_SIZE-1-Math.floor(y*DISPLAY_SIZE/res))*DISPLAY_SIZE;
   for(let x=0;x<res;x++){
    if(mask[maskRow+Math.floor(x*DISPLAY_SIZE/res)])values[imageRow+x]=rgba[(y*res+x)*4];
   }
  }
 }
 const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:true,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<700?1:1.35));
 renderer.setClearColor(0x000000,0);
 renderer.outputColorSpace=T.SRGBColorSpace;
 const scene=new T.Scene();
 const camera=new T.PerspectiveCamera(36,1,.1,2000);
 camera.position.set(210,220,260);
 const controls=new OrbitControls(camera,canvas);
 controls.enablePan=false;
 controls.enableDamping=true;
 controls.dampingFactor=.09;
 controls.minDistance=275;
 controls.maxDistance=780;
 controls.autoRotateSpeed=.65;

 const height=(n-1)*SLICE_STEP;
 const sliceY=frame=>height/2-frame*SLICE_STEP;
 const toWorld=(x,y,frame)=>new T.Vector3(
  (x/IMAGE_SIZE-.5)*DISPLAY_SIZE,
  sliceY(frame)+.8,
  (y/IMAGE_SIZE-.5)*DISPLAY_SIZE
 );
 const texture=new T.Data3DTexture(values,res,res,n);
 texture.format=T.RedFormat;
 texture.type=T.UnsignedByteType;
 texture.minFilter=texture.magFilter=T.LinearFilter;
 texture.unpackAlignment=1;
 texture.needsUpdate=true;
 const uniforms={
  volume:{value:texture},
  eye:{value:camera.position.clone()},
  extent:{value:new T.Vector3(DISPLAY_SIZE,height,DISPLAY_SIZE)},
  strength:{value:3},
  depth:{value:n},
  cutY:{value:sliceY(reference.frame)},
  cutting:{value:true},
  showPlane:{value:true}
 };
 const shader=new T.ShaderMaterial({
  glslVersion:T.GLSL3,vertexShader:vertex,fragmentShader:fragment,
  uniforms,side:T.BackSide,transparent:true,depthWrite:false
 });
 const volume=new T.Mesh(new T.BoxGeometry(DISPLAY_SIZE,height,DISPLAY_SIZE),shader);
 volume.renderOrder=2;
 scene.add(volume);

 const [x,y,w,h]=p.familyGuide.roi;
 const corners=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([px,py])=>toWorld(px,py,reference.frame));
 const locator=new T.LineLoop(new T.BufferGeometry().setFromPoints(corners),
  new T.LineBasicMaterial({color:REFERENCE_COLOR,depthTest:false,transparent:true}));
 locator.renderOrder=6;
 scene.add(locator);
 const pin=new T.Mesh(new T.SphereGeometry(3.4,16,12),
  new T.MeshBasicMaterial({color:POINT_COLOR,depthTest:false,transparent:true}));
 pin.renderOrder=7;
 pin.visible=false;
 scene.add(pin);
 const ring=new T.Mesh(new T.RingGeometry(171,171.5,100),
  new T.MeshBasicMaterial({color:0x48606d,transparent:true,opacity:.23,side:T.DoubleSide}));
 ring.rotation.x=-Math.PI/2;
 ring.position.y=-height/2-13;
 scene.add(ring);

 const referenceWorld=toWorld(reference.x,reference.y,reference.frame);
 const projected=new T.Vector3();
 let marked,request=0,dirty=true,last=0;
 function render(){
  uniforms.eye.value.copy(camera.position);
  renderer.render(scene,camera);
  const target=pin.visible?pin.position:locator.visible?referenceWorld:null;
  if(!target){
   tag.hidden=true;
   return;
  }
  projected.copy(target).project(camera);
  if(projected.z<-1||projected.z>1||Math.abs(projected.x)>1||Math.abs(projected.y)>1){
   tag.hidden=true;
   return;
  }
  tag.hidden=false;
  tag.dataset.location=pin.visible?'custom':'reference';
  tag.lastElementChild.textContent=pin.visible?(marked.name||'新定位點'):'原片閱讀位置';
  const {width, height}=stage.getBoundingClientRect();
  tag.style.left=Math.max(8,Math.min(width-tag.offsetWidth-8,(projected.x+1)*width/2+12))+'px';
  tag.style.top=Math.max(8,Math.min(height-tag.offsetHeight-8,(1-projected.y)*height/2+12))+'px';
 }
 function tick(time){
  request=requestAnimationFrame(tick);
  if(document.hidden||!document.body.classList.contains('spatial-mode')||time-last<33)return;
  last=time;
  if(controls.update()||dirty){
   render();
   dirty=false;
  }
 }
 function pause(){
  controls.autoRotate=false;
  rotate.setAttribute('aria-pressed','false');
 }
 function resize(){
  const {width,height}=stage.getBoundingClientRect();
  if(width<2||height<2)return;
  renderer.setSize(width,height,false);
  camera.aspect=width/height;
  camera.updateProjectionMatrix();
  dirty=true;
 }
 const observer=new ResizeObserver(resize);
 observer.observe(stage);
 controls.addEventListener('start',pause);
 controls.addEventListener('change',()=>dirty=true);
 canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();
  pause();
  const status=$('spatialRenderStatus');
  status.textContent='立體顯示已中斷。可繼續查看原片，或重新整理以恢復立體畫面。';
  status.hidden=false;
 });
 rotate.disabled=home.disabled=false;
 rotate.onclick=()=>{
  controls.autoRotate=!controls.autoRotate;
  rotate.setAttribute('aria-pressed',String(controls.autoRotate));
  dirty=true;
 };
 home.onclick=()=>{
  pause();
  camera.position.set(210,220,260);
  controls.target.set(0,0,0);
  controls.update();
  dirty=true;
 };
 request=requestAnimationFrame(tick);

 return {
  pause,
  resize,
  update(mode,frame,point){
   uniforms.strength.value=mode==='locate'?.08:3;
   uniforms.cutting.value=mode==='cut';
   uniforms.showPlane.value=mode!=='whole';
   uniforms.cutY.value=sliceY(frame);
   locator.visible=mode!=='whole'&&frame===reference.frame;
   marked=point;
   pin.visible=mode!=='whole'&&!!marked;
   if(marked)pin.position.copy(toWorld(marked.x,marked.y,marked.frame));
   dirty=true;
  },
  dispose(){
   cancelAnimationFrame(request);
   observer.disconnect();
   controls.dispose();
   scene.traverse(object=>{
    object.geometry?.dispose();
    object.material?.dispose();
   });
   texture.dispose();
   renderer.dispose();
  }
 };
}
