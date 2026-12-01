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

  <main class="spatial-workspace" id="spatialWorkspace">
   <header class="spatial-view-header">
    <div>
     <h1 id="spatialTitle">腦部 MRI</h1>
     <p class="spatial-context" id="spatialActiveLabel"></p>
    </div>
    <p id="spatialText">點任一切面或 3D 露出的剖面，可以同步定位。</p>
   </header>
   <div class="spatial-workbench-actions">
    <div class="spatial-layout-control" role="group" aria-label="影像配置">
     <button id="spatialLayout3d" type="button" aria-pressed="true">3D 與切片</button>
     <button id="spatialLayoutSlices" type="button" aria-pressed="false">三切面</button>
    </div>
    <button id="spatialReference" type="button">回到病灶參考</button>
    <button id="spatialGuides" type="button" aria-pressed="true">十字準線</button>
    <button id="spatialOpenLocations" aria-controls="spatialSidebar" type="button">定位清單</button>
    <button id="spatialReport" type="button" class="spatial-report">報告說明</button>
   </div>
   <section class="spatial-view" aria-label="MRI 立體示意">
    <div class="spatial-stage" id="spatialStage">
     <canvas id="spatialCanvas" aria-label="可拖曳旋轉的 MRI 立體示意"></canvas>
     <div class="spatial-tools">
      <button id="spatialRotate" aria-pressed="false" aria-label="自動旋轉" title="自動旋轉" disabled>↻</button>
      <button id="spatialHome" aria-label="重設視角" title="重設視角" disabled>⌂</button>
     </div>
     <div class="spatial-tag" id="spatialTag" hidden><i></i><span></span></div>
     <p class="spatial-render-status" id="spatialRenderStatus" role="status">正在載入立體影像…</p>
    </div>
    <div class="spatial-volume-actions">
     <nav class="spatial-modes" aria-label="立體觀看方式">
      <button type="button" data-spatial="cut">剖開</button>
      <button type="button" data-spatial="locate">透明</button>
      <button type="button" data-spatial="whole">完整</button>
     </nav>
     <div class="spatial-opacity">
      <label for="spatialOpacity">腦部不透明度</label>
      <input id="spatialOpacity" type="range" min="10" max="100" value="70" disabled>
     </div>
    </div>
   </section>
   <aside class="spatial-source" aria-label="MRI 切面">
    <div class="spatial-plane-grid">
     <figure class="spatial-plane is-original">
      <figcaption class="source-title"><strong>MRI 原片</strong><output id="spatialFrame"></output></figcaption>
      <div class="source-image">
       <img id="spatialSource" width="768" height="768" alt="目前的 MRI 原片">
       <canvas id="spatialOverlay" width="768" height="768" tabindex="0" aria-label="MRI 原片定位" aria-describedby="spatialText"></canvas>
      </div>
     </figure>
     <figure class="spatial-plane is-reformat">
      <figcaption class="source-title"><strong>橫向重切</strong><span class="plane-kind">示意</span></figcaption>
      <div class="source-image"><canvas id="spatialAcrossY" width="256" height="256" tabindex="0" aria-label="橫向重切定位" aria-describedby="spatialText"></canvas></div>
     </figure>
     <figure class="spatial-plane is-reformat">
      <figcaption class="source-title"><strong>縱向重切</strong><span class="plane-kind">示意</span></figcaption>
      <div class="source-image"><canvas id="spatialAcrossX" width="256" height="256" tabindex="0" aria-label="縱向重切定位" aria-describedby="spatialText"></canvas></div>
     </figure>
    </div>
    <p id="spatialReformatStatus" class="source-caption" role="status">正在準備重切影像…</p>
    <p class="source-caption" id="spatialReformatNote" hidden>重切沿原片順序取樣，比例與方向未校準。</p>
    <p class="source-caption" id="spatialCaption"></p>
    <div class="spatial-slice-controls">
     <label for="spatialSlice">原片切片</label>
     <input id="spatialSlice" type="range" min="0" max="${p.framesBase64.length-1}">
     <button id="spatialAdd" type="button" aria-controls="spatialEditor" aria-expanded="false">新增定位點</button>
    </div>
    <form class="spatial-editor" id="spatialEditor" hidden>
     <p id="spatialPlacement">可點影像或用方向鍵調整目前的位置。</p>
     <label for="spatialName">位置名稱</label>
     <input id="spatialName" name="mark" type="text" maxlength="40" placeholder="例如：側腦室" autocomplete="off" required>
     <div class="spatial-editor-actions">
      <button type="submit" id="spatialSave" disabled>加入清單</button>
      <button type="button" id="spatialCancel">取消</button>
     </div>
    </form>
   </aside>
   <aside class="spatial-sidebar" id="spatialSidebar" aria-labelledby="spatialLocationsTitle">
    <section class="spatial-locations">
     <h2 id="spatialLocationsTitle">定位清單</h2>
     <div id="spatialLocations" class="spatial-location-list"></div>
     <div class="spatial-location-actions">
      <button id="spatialRemove" hidden>移除選取的定位點</button>
     </div>
     <p class="sr-only" id="spatialLocationStatus" role="status"></p>
    </section>
   </aside>
  </main>
  <footer class="spatial-footer">
   <details>
    <summary>影像來源與定位範圍</summary>
    <p>本次立體示意由 ${p.framesBase64.length} 張 MRI 顯示圖與候選腦部遮罩建立。兩張重切示意由同一組顯示圖取樣，按原片順序排列。影像比例、病人方向與毫米尺度未校準。橙框是報告使用的原片閱讀區域。自加定位點會保留到網頁重新載入或鎖定。</p>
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


function clamp(value,max){
 return Math.max(0,Math.min(max,Math.round(value)));
}

function drawCrosshair(ctx,x,y,guides){
 const {width,height}=ctx.canvas;
 const gap=width/40;
 ctx.beginPath();
 if(guides){
  ctx.moveTo(0,y);
  ctx.lineTo(Math.max(0,x-gap),y);
  ctx.moveTo(Math.min(width,x+gap),y);
  ctx.lineTo(width,y);
  ctx.moveTo(x,0);
  ctx.lineTo(x,Math.max(0,y-gap));
  ctx.moveTo(x,Math.min(height,y+gap));
  ctx.lineTo(x,height);
 }
 ctx.moveTo(x+gap*.43,y);
 ctx.arc(x,y,gap*.43,0,Math.PI*2);
 ctx.strokeStyle='#102024';
 ctx.lineWidth=width/180;
 ctx.stroke();
 ctx.strokeStyle=POINT_COLOR;
 ctx.lineWidth=width/350;
 ctx.stroke();
}

function reformattedView(canvas,n,fixedAxis){
 const otherAxis=fixedAxis==='x'?'y':'x';
 const context=canvas.getContext('2d');
 const strips=document.createElement('canvas');
 strips.width=DISPLAY_SIZE;
 strips.height=n;
 const stripContext=strips.getContext('2d');
 const pixels=stripContext.createImageData(DISPLAY_SIZE,n);
 const step=fixedAxis==='x'?DISPLAY_SIZE:1;
 let previousCut=-1;
 function draw(stack,point,marker,guides){
  const cut=Math.floor(point[fixedAxis]*DISPLAY_SIZE/IMAGE_SIZE);
  if(cut!==previousCut){
   const offset=cut*(fixedAxis==='x'?1:DISPLAY_SIZE);
   for(let frame=0;frame<n;frame++){
    let voxel=frame*DISPLAY_SIZE**2+offset;
    for(let along=0;along<DISPLAY_SIZE;along++,voxel+=step){
     const pixel=(frame*DISPLAY_SIZE+along)*4;
     pixels.data[pixel]=pixels.data[pixel+1]=pixels.data[pixel+2]=stack[voxel];
     pixels.data[pixel+3]=255;
    }
   }
   stripContext.putImageData(pixels,0,0);
   previousCut=cut;
  }
  context.drawImage(strips,0,0,canvas.width,canvas.height);
  canvas.dataset.fixed=cut;
  canvas.dataset.frame=point.frame;
  if(marker)drawCrosshair(context,(point[otherAxis]+.5)/IMAGE_SIZE*canvas.width,(point.frame+.5)/n*canvas.height,guides);
 }
 return {canvas,draw,otherAxis};
}

async function decodeStack(p,isCurrent){
 const n=p.framesBase64.length;
 const res=n<=64?512:256;
 const stack=new Uint8Array(DISPLAY_SIZE**2*n);
 let mask;
 try{mask=readMask(p.brainExtraction,DISPLAY_SIZE**2*n);}catch{}
 const volume=mask?new Uint8Array(res**2*n):null;
 const decodeCanvas=document.createElement('canvas');
 decodeCanvas.width=decodeCanvas.height=res;
 const context=decodeCanvas.getContext('2d',{willReadFrequently:true});
 const scale=res/DISPLAY_SIZE;
 for(let z=0;z<n;z++){
  const jpeg=Uint8Array.from(atob(p.framesBase64[z]),character=>character.charCodeAt(0));
  const bitmap=await createImageBitmap(new Blob([jpeg],{type:'image/jpeg'}));
  try{
   if(!isCurrent())return;
   context.clearRect(0,0,res,res);
   context.drawImage(bitmap,0,0,res,res);
  }finally{
   bitmap.close();
  }
  const rgba=context.getImageData(0,0,res,res).data;
  for(let y=0;y<DISPLAY_SIZE;y++){
   const imageRow=Math.floor((y+.5)*scale)*res;
   const rawRow=(z*DISPLAY_SIZE+y)*DISPLAY_SIZE;
   for(let x=0;x<DISPLAY_SIZE;x++)stack[rawRow+x]=rgba[(imageRow+Math.floor((x+.5)*scale))*4];
  }
  if(volume){
   for(let y=0;y<res;y++){
    const imageRow=(z*res+res-1-y)*res;
    const maskRow=(z*DISPLAY_SIZE+DISPLAY_SIZE-1-Math.floor(y/scale))*DISPLAY_SIZE;
    for(let x=0;x<res;x++){
     if(mask[maskRow+Math.floor(x/scale)])volume[imageRow+x]=rgba[(y*res+x)*4];
    }
   }
  }
 }
 return {stack,volume,res};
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
 const reference={name:guide.location||'病灶參考位置',frame:guide.frame,
  x:clamp(rx+rw/2,IMAGE_SIZE-1),y:clamp(ry+rh/2,IMAGE_SIZE-1)};
 const marks=marksByStudy.get(p)??[];
 marksByStudy.set(p,marks);
 const source=$('spatialSource'),overlay=$('spatialOverlay'),editor=$('spatialEditor');
 const context=overlay.getContext('2d'),list=$('spatialLocations'),name=$('spatialName');
 const sourceImage=overlay.parentElement;
 const workspace=$('spatialWorkspace'),status=$('spatialRenderStatus'),reformatStatus=$('spatialReformatStatus');
 const opacity=$('spatialOpacity'),modes=workspace.querySelectorAll('[data-spatial]');
 const reformats=[reformattedView($('spatialAcrossY'),n,'y'),reformattedView($('spatialAcrossX'),n,'x')];
 let selected=reference,point=reference,mode='cut',guides=true,loadedFrame=-1;
 let renderer,stack,editingOrigin,paintRequest=0;

 function drawOverlay(marker){
  context.clearRect(0,0,IMAGE_SIZE,IMAGE_SIZE);
  if(point.frame===reference.frame){
   context.strokeStyle=REFERENCE_COLOR;
   context.lineWidth=4;
   context.setLineDash([11,7]);
   context.strokeRect(rx,ry,rw,rh);
   context.setLineDash([]);
  }
  if(marker){
   drawCrosshair(context,point.x+.5,point.y+.5,guides);
  }
 }

 function draw(){
  if(point.frame!==loadedFrame){
   loadedFrame=point.frame;
   source.src=`data:image/jpeg;base64,${p.framesBase64[point.frame]}`;
   $('spatialSlice').value=point.frame;
   $('spatialFrame').textContent=`${point.frame+1} / ${n}`;
   $('spatialSlice').setAttribute('aria-valuetext',`第 ${point.frame+1} 張，共 ${n} 張`);
  }
  const savedPoint=selected&&selected!==reference;
  const showMarker=guides||!editor.hidden||!!savedPoint;
  drawOverlay(showMarker);
  if(stack)for(const view of reformats)view.draw(stack,point,showMarker,guides);
  $('spatialActiveLabel').textContent=selected?selected.name:`目前位置 · 原片第 ${point.frame+1} 張`;
  const caption=$('spatialCaption');
  caption.hidden=point.frame!==reference.frame;
  caption.textContent='橙框標示報告採用的原片閱讀區域。';
  let marker=null;
  if(!editor.hidden)marker={...point,name:'新定位點'};
  else if(savedPoint||guides&&!selected)marker={...point,name:selected?.name||'目前位置'};
  renderer?.update(mode,point.frame,marker,Number(opacity.value)/70);
 }

 function refresh(){
  if(paintRequest)return;
  paintRequest=requestAnimationFrame(()=>{
   paintRequest=0;
   draw();
  });
 }

 function setMode(next){
  mode=next;
  renderer?.pause();
  for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.spatial===mode));
  refresh();
 }

 function setLayout(slices){
  workspace.classList.toggle('is-slices',slices);
  $('spatialLayout3d').setAttribute('aria-pressed',String(!slices));
  $('spatialLayoutSlices').setAttribute('aria-pressed',String(slices));
  renderer?.pause();
  if(!slices)renderer?.resize();
  refresh();
 }

 function updateSelection(){
  const points=[reference,...marks];
  [...list.children].forEach((button,i)=>button.setAttribute('aria-pressed',String(points[i]===selected)));
  $('spatialRemove').hidden=!selected||selected===reference;
 }

 function drawLocations(){
  list.replaceChildren();
  for(const item of [reference,...marks]){
   const button=document.createElement('button');
   button.type='button';
   button.className='spatial-location-btn';
   button.dataset.location=item===reference?'reference':'custom';
   const dot=document.createElement('i');
   dot.setAttribute('aria-hidden','true');
   const label=document.createElement('span');
   const title=document.createElement('strong');
   title.textContent=item.name;
   const detail=document.createElement('small');
   detail.textContent=`${item===reference?'報告參考':'自加定位'} · 第 ${item.frame+1} 張`;
   label.append(title,detail);
   button.append(dot,label);
   button.onclick=()=>{
    selectPoint(item);
    const bounds=source.getBoundingClientRect();
   if(bounds.top<0||bounds.top>innerHeight)source.scrollIntoView({block:'start'});
   };
   list.append(button);
  }
  updateSelection();
 }

 function selectPoint(item){
  closeEditor();
  selected=point=item;
  renderer?.pause();
  if(mode==='whole')setMode('cut');
  updateSelection();
  refresh();
 }

 function moveTo(next){
  point={
   x:clamp(next.x,IMAGE_SIZE-1),
   y:clamp(next.y,IMAGE_SIZE-1),
   frame:clamp(next.frame,n-1)
  };
  if(!selected||selected.x!==point.x||selected.y!==point.y||selected.frame!==point.frame){
   selected=null;
   updateSelection();
  }
  renderer?.pause();
  if(mode==='whole')setMode('cut');
  refresh();
 }

 function updateEditor(){
  $('spatialSave').disabled=!name.value.trim();
 }

 function closeEditor(){
  editor.hidden=true;
  sourceImage.classList.remove('is-placing');
  $('spatialAdd').setAttribute('aria-expanded','false');
  name.value='';
  editingOrigin=null;
  refresh();
 }

 function cancelEditing(){
  ({point,selected}=editingOrigin);
  closeEditor();
  updateSelection();
 }

 function fractions(canvas,event){
  const box=canvas.getBoundingClientRect();
  return [(event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height];
 }

 overlay.onclick=e=>{
  const [x,y]=fractions(overlay,e);
  moveTo({...point,x:Math.floor(x*IMAGE_SIZE),y:Math.floor(y*IMAGE_SIZE)});
 };
 function bindArrows(canvas,horizontal,vertical){
  canvas.onkeydown=e=>{
   const keys={ArrowLeft:[horizontal,-1],ArrowRight:[horizontal,1],ArrowUp:[vertical,-1],ArrowDown:[vertical,1]};
   if(!keys[e.key])return;
   e.preventDefault();
   const [axis,direction]=keys[e.key];
   const step=(axis==='frame'?1:6)*(e.shiftKey?4:1);
   moveTo({...point,[axis]:point[axis]+direction*step});
  };
 }
 bindArrows(overlay,'x','y');
 for(const view of reformats){
  view.canvas.onclick=e=>{
   if(!stack)return;
   const [across,through]=fractions(view.canvas,e);
   moveTo({...point,[view.otherAxis]:Math.floor(across*IMAGE_SIZE),frame:Math.floor(through*n)});
  };
  bindArrows(view.canvas,view.otherAxis,'frame');
 }

 $('spatialAdd').onclick=()=>{
  if(!editor.hidden){
   cancelEditing();
   return;
  }
  editingOrigin={point,selected};
  editor.hidden=false;
  sourceImage.classList.add('is-placing');
  $('spatialAdd').setAttribute('aria-expanded','true');
  if(mode==='whole')setMode('cut');
  renderer?.pause();
  updateEditor();
  refresh();
  name.focus({preventScroll:true});
  name.scrollIntoView({block:'nearest'});
 };
 name.oninput=updateEditor;
 $('spatialCancel').onclick=()=>{
  cancelEditing();
  $('spatialAdd').focus();
 };
 editor.onsubmit=e=>{
  e.preventDefault();
  if(!name.value.trim())return;
  const saved={...point,name:name.value.trim()};
  marks.push(saved);
  selectPoint(saved);
  drawLocations();
  $('spatialAdd').focus({preventScroll:true});
  $('spatialLocationStatus').textContent=`已加入 ${saved.name}`;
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
 $('spatialSlice').oninput=e=>moveTo({...point,frame:Number(e.target.value)});
 opacity.oninput=refresh;
 $('spatialLayout3d').onclick=()=>setLayout(false);
 $('spatialLayoutSlices').onclick=()=>setLayout(true);
 $('spatialReference').onclick=()=>selectPoint(reference);
 $('spatialOpenLocations').onclick=()=>{
  const button=list.querySelector('[aria-pressed="true"]')??list.firstElementChild;
  button?.focus({preventScroll:true});
  $('spatialSidebar').scrollIntoView({block:'nearest'});
 };
 $('spatialGuides').onclick=e=>{
  guides=!guides;
  e.currentTarget.setAttribute('aria-pressed',String(guides));
  refresh();
 };
 for(const button of modes)button.onclick=()=>setMode(button.dataset.spatial);

 drawLocations();
 setMode('cut');
 active={
  pause:()=>renderer?.pause(),
  resize:()=>renderer?.resize(),
  dispose(){
   cancelAnimationFrame(paintRequest);
   renderer?.dispose();
  }
 };
 try{
  const decoded=await decodeStack(p,()=>token===generation);
  if(!decoded)return;
  stack=decoded.stack;
  reformatStatus.hidden=true;
  $('spatialReformatNote').hidden=false;
  refresh();
  if(!decoded.volume)throw Error('腦部遮罩無法載入');
  renderer=buildRenderer(p,reference,decoded.volume,decoded.res,(x,y)=>moveTo({...point,x,y}));
  status.hidden=true;
  opacity.disabled=false;
  renderer.resize();
  refresh();
 }catch{
  if(token!==generation)return;
  if(!stack){
   reformatStatus.textContent='重切影像無法載入。可繼續查看與標註原片。';
   $('spatialLayoutSlices').disabled=true;
   setLayout(false);
  }
  status.textContent='立體影像目前無法顯示。仍可查看可用的切片和定位清單。';
  $('spatialStage').classList.add('is-unavailable');
  for(const button of modes)button.disabled=true;
 }
 $('spatial').dataset.ready='true';
}
function buildRenderer(p,reference,values,res,onPick){
 const canvas=$('spatialCanvas'),stage=$('spatialStage'),tag=$('spatialTag');
 const rotate=$('spatialRotate'),home=$('spatialHome');
 const n=p.framesBase64.length;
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
 let marked,request=0,dirty=true,last=0,renderable=false,currentFrame=reference.frame;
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
  if(!renderable||document.hidden||!document.body.classList.contains('spatial-mode')||time-last<33)return;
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
  renderable=width>=2&&height>=2;
  if(!renderable)return;
  renderer.setSize(width,height,false);
  camera.aspect=width/height;
  camera.updateProjectionMatrix();
  dirty=true;
 }
 const raycaster=new T.Raycaster();
 const screen=new T.Vector2(),intersection=new T.Vector3();
 const cutPlane=new T.Plane(new T.Vector3(0,1,0));
 let press=null;
 function startPick(e){
  press=e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
 }
 function checkMovement(e){
  if(press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>5)press=null;
 }
 function pick(e){
  const candidate=press?.id===e.pointerId;
  checkMovement(e);
  const tapped=candidate&&!!press;
  press=null;
  const cutY=uniforms.cutY.value;
  if(!tapped||!uniforms.showPlane.value||camera.position.y<=cutY)return;
  const box=canvas.getBoundingClientRect();
  if(!box.width||!box.height)return;
  screen.set(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(screen,camera);
  cutPlane.constant=-cutY;
  if(!raycaster.ray.intersectPlane(cutPlane,intersection))return;
  const x=intersection.x/DISPLAY_SIZE+.5,y=intersection.z/DISPLAY_SIZE+.5;
  if(x<0||y<0||x>=1||y>=1)return;
  const col=Math.floor(x*res),row=res-1-Math.floor(y*res);
  if(values[(currentFrame*res+row)*res+col]<10)return;
  onPick(Math.floor(x*IMAGE_SIZE),Math.floor(y*IMAGE_SIZE));
 }
 function cancelPick(){press=null;}
 canvas.addEventListener('pointerdown',startPick);
 canvas.addEventListener('pointermove',checkMovement);
 canvas.addEventListener('pointerup',pick);
 canvas.addEventListener('pointercancel',cancelPick);
 const observer=new ResizeObserver(resize);
 observer.observe(stage);
 controls.addEventListener('start',pause);
 controls.addEventListener('change',()=>dirty=true);
 const renderStatus=$('spatialRenderStatus');
 function contextLost(e){
  e.preventDefault();
  pause();
  renderStatus.textContent='立體顯示已中斷。可繼續查看切面，或重新整理以恢復立體影像。';
  renderStatus.hidden=false;
 }
 function contextRestored(){
  renderStatus.hidden=true;
  dirty=true;
 }
 canvas.addEventListener('webglcontextlost',contextLost);
 canvas.addEventListener('webglcontextrestored',contextRestored);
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
  update(mode,frame,point,opacity){
   currentFrame=frame;
   uniforms.strength.value=(mode==='locate'?.08:3)*opacity;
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
   canvas.removeEventListener('pointerdown',startPick);
   canvas.removeEventListener('pointermove',checkMovement);
   canvas.removeEventListener('pointerup',pick);
   canvas.removeEventListener('pointercancel',cancelPick);
   canvas.removeEventListener('webglcontextlost',contextLost);
   canvas.removeEventListener('webglcontextrestored',contextRestored);
   scene.traverse(object=>{
    object.geometry?.dispose();
    object.material?.dispose();
   });
   texture.dispose();
   renderer.dispose();
   renderer.forceContextLoss();
  }
 };
}
