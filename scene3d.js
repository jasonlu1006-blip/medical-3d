import * as T from './vendor/three-0.180.0/three.module.min.js';
import {OrbitControls} from './vendor/three-0.180.0/OrbitControls.js';
import {createPhoneMotion} from './phone-motion.js?v=20261207-phone4';
import {
 DISPLAY_SIZE,IMAGE_SIZE,SLICE_STEP,createObliqueSlice,drawCutOrientation,makeObliquePlane,moveObliquePoint,pointInOblique
} from './oblique-plane.js?v=20261212-oblique-scale';
const $=id=>document.getElementById(id);
let active,callbacks={},generation=0;
const entry=new URLSearchParams(location.search);
const initialView=entry.get('view');
const compactViewer=matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse)');
const landscapeViewer=matchMedia('(orientation: landscape) and (min-width: 700px)');
let preferredAudience=initialView==='phone'||initialView!=='web'&&compactViewer.matches?'phone':'review';
let openOblique=preferredAudience==='phone'&&entry.get('plane')==='oblique';
const phonePlanes={
 source:{key:'frame',normal:new T.Vector3(0,1,0),yaw:0,pitch:90,label:'原片方向'},
 y:{key:'y',normal:new T.Vector3(0,0,1),yaw:0,pitch:0,label:'橫向重切'},
 x:{key:'x',normal:new T.Vector3(1,0,0),yaw:90,pitch:0,label:'縱向重切'},
 oblique:{label:'自由斜切'}
};
export function configureScene(c){callbacks=c;}
const vertex=`out vec3 worldPos;void main(){worldPos=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);}`;
const fragment=`precision highp float;precision highp sampler3D;
uniform sampler3D volume;uniform vec3 eye;uniform vec3 extent;uniform float strength;uniform float depth;
uniform vec3 cutNormal;uniform float cutOffset;uniform bool cutting;uniform bool showPlane;uniform bool exposePlane;
in vec3 worldPos;out vec4 outColor;
float signalAt(vec3 p){vec3 uv=vec3(p.x/extent.x+.5,.5-p.z/extent.z,.5-p.y/extent.y);uv.z=(uv.z*(depth-1.)+.5)/depth;return texture(volume,uv).r;}
void main(){
 vec3 ray=normalize(worldPos-eye);
 vec3 inv=1./ray;
 vec3 nearV=(-extent*.5-eye)*inv,farV=(extent*.5-eye)*inv;
 vec3 lo=min(nearV,farV),hi=max(nearV,farV);
 float begin=max(max(max(lo.x,lo.y),lo.z),0.);
 float end=min(min(hi.x,hi.y),hi.z);
 if(end<=begin)discard;
 float dt=(end-begin)/192.;
 float normalRay=dot(ray,cutNormal);
 float eyeSide=dot(eye,cutNormal)-cutOffset;
 float planeT=abs(normalRay)>.00001?-eyeSide/normalRay:-1.;
 float clipSign=exposePlane&&eyeSide<0.?-1.:1.;
 bool hitPlane=showPlane&&planeT>=begin-.0001&&planeT<=end+.0001;
 int planeStep=int(clamp((planeT-begin)/dt,0.,191.));
 vec4 accum=vec4(0.);
 for(int i=0;i<192;i++){
  float t=begin+(float(i)+.5)*dt;
  vec3 p=eye+ray*t;
  if(hitPlane&&i==planeStep){
   float pv=signalAt(eye+ray*planeT);
   if(pv>.035){accum.rgb+=(1.-accum.a)*vec3(pv);accum.a=1.;break;}
  }
  if(cutting&&(dot(p,cutNormal)-cutOffset)*clipSign>0.)continue;
  float v=signalAt(p);
  if(v<.035)continue;
  float a=smoothstep(.06,.48,v)*strength*.095*dt;
  vec3 n=vec3(
   signalAt(p+vec3(1.5,0,0))-signalAt(p-vec3(1.5,0,0)),
   signalAt(p+vec3(0,2.5,0))-signalAt(p-vec3(0,2.5,0)),
   signalAt(p+vec3(0,0,1.5))-signalAt(p-vec3(0,0,1.5))
  );
  float light=.65+.5*abs(dot(normalize(n+vec3(.00001)),normalize(vec3(-.5,1.,.7))));
  vec3 color=mix(vec3(.32,.38,.41),vec3(1.,.88,.74),smoothstep(.03,.60,v))*light;
  accum.rgb+=(1.-accum.a)*color*a;
  accum.a+=(1.-accum.a)*a;
  if(accum.a>.98)break;
 }
 if(accum.a<.008)discard;
 outColor=vec4(accum.rgb/max(accum.a,.001),accum.a);
}`;
function readMask(info,n){
 if(info?.format!=='brain-candidate-v1'||info.geometryVerified!==false||info.mask?.voxels!==n)throw Error('缺少相符的候選腦部遮罩');
 const r=info.mask,raw=atob(r.runs),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));if(bytes.length%4)throw Error('遮罩資料不完整');
 const view=new DataView(bytes.buffer),mask=new Uint8Array(n);let offset=0,value=r.first;if(![0,1].includes(value))throw Error('遮罩格式錯誤');
 for(let i=0;i<bytes.length;i+=4){const size=view.getUint32(i,true);if(!size||offset+size>n)throw Error('遮罩長度錯誤');if(value)mask.fill(1,offset,offset+size);offset+=size;value=1-value;}if(offset!==n)throw Error('遮罩長度錯誤');return mask;
}

const POINT_COLOR='#75dacc';
const REFERENCE_COLOR='#ffca8e';
const marksByStudy=new WeakMap();

function reportIndices(guide){
 if(!Array.isArray(guide.sources))return [];
 const entries=[];
 for(const source of guide.sources){
  if(!source||typeof source!=='object')continue;
  const fields=[];
  for(const [key,label] of [['accession','報告號'],['record_id','紀錄編號']]){
   const value=source[key];
   if((typeof value==='string'||Number.isSafeInteger(value))&&/^[A-Za-z0-9._-]{1,56}$/.test(String(value))){
    fields.push(label+' '+value);
   }
  }
  if(fields.length)entries.push(fields.join(' · '));
 }
 return [...new Set(entries)];
}

function initLayout(p){
 if(!$('spatial')){
  const section=document.createElement('section');
  section.id='spatial';
  document.body.append(section);
 }
 const container=$('spatial');
 delete container.dataset.ready;
 container.dataset.audience=preferredAudience;
 container.innerHTML=`
  <header class="spatial-header">
   <div class="spatial-brand"><span>M³</span><div>MEDICAL 3D<small>腦部 MRI</small></div></div>
   <div class="spatial-audience" role="group" aria-label="檢視版本">
    <button id="spatialReview" type="button" aria-controls="spatialWorkspace">網頁版</button>
    <button id="spatialPhone" type="button" aria-controls="spatialWorkspace">手機版</button>
   </div>
   <div class="spatial-study">
    <label class="sr-only" for="spatialStudy">檢查日期</label><select id="spatialStudy"></select>
    <button id="spatialLock" ${$('lock').hidden?'hidden':''}>鎖定</button>
   </div>
  </header>

  <main class="spatial-workspace" id="spatialWorkspace" data-phone-view="cut" data-phone-axis="source">
   <section class="spatial-phone-header" aria-labelledby="spatialPhoneTitle">
    <h1 id="spatialPhoneTitle">MRI 切片</h1>
    <p id="spatialPhoneStatus" role="status">拖曳旋轉，雙指捏合縮放。</p>
   </section>
   <header class="spatial-view-header">
    <div>
     <h1 id="spatialTitle" tabindex="-1">腦部 MRI 閱片</h1>
     <p class="spatial-context" id="spatialActiveLabel"></p>
    </div>
    <p id="spatialText">點任一切面或 3D 露出的剖面，可以同步定位。</p>
   </header>
   <div class="spatial-workbench-actions">
    <div class="spatial-layout-control" role="group" aria-label="影像配置">
     <button id="spatialLayout3d" type="button" aria-pressed="true">3D 與切片</button>
     <button id="spatialLayoutSlices" type="button" aria-pressed="false">三切面</button>
     <button id="spatialLayoutOriginal" type="button" aria-pressed="false">原片放大</button>
    </div>
    <button id="spatialReference" type="button">回到病灶參考</button>
    <button id="spatialGuides" type="button" aria-pressed="true">十字準線</button>
    <button id="spatialReviewMarker" type="button" aria-pressed="true">參考框</button>
    <button id="spatialOpenEvidenceReview" type="button" aria-controls="spatialEvidence">核對來源</button>
    <button id="spatialOpenLocations" aria-controls="spatialSidebar" type="button">定位清單</button>
   </div>
   <section class="spatial-view" aria-label="MRI 立體示意">
    <div class="spatial-stage" id="spatialStage">
     <canvas id="spatialCanvas" tabindex="-1" aria-label="MRI 立體示意"></canvas>
     <div class="spatial-tools">
      <button id="spatialRotate" aria-pressed="false" aria-label="自動旋轉" title="自動旋轉" disabled>↻</button>
      <button id="spatialHome" aria-label="重設視角" title="重設視角" disabled>⌂</button>
      <button class="spatial-phone-zoom" id="spatialPhoneZoomIn" type="button" aria-label="放大模型" title="放大模型" disabled>+</button>
      <button class="spatial-phone-zoom" id="spatialPhoneZoomOut" type="button" aria-label="縮小模型" title="縮小模型" disabled>−</button>
     </div>
     <div class="spatial-tag" id="spatialTag" hidden><i></i><span></span></div>
     <aside class="spatial-cut-angle" id="spatialCutAngle" aria-labelledby="spatialCutAngleTitle" hidden>
      <strong id="spatialCutAngleTitle">切面角度</strong>
      <canvas id="spatialCutAngleDiagram" width="176" height="128" aria-hidden="true"></canvas>
      <div class="spatial-cut-angle-values">
       <span>水平 <output id="spatialCutAngleYaw" aria-live="off"></output></span>
       <span>垂直 <output id="spatialCutAnglePitch" aria-live="off"></output></span>
      </div>
     </aside>
     <p class="spatial-render-status" id="spatialRenderStatus" role="status">正在載入立體影像…</p>
    </div>
    <div class="spatial-phone-controls">
     <div class="spatial-phone-actions">
      <button id="spatialPhoneMotion" type="button" aria-pressed="false" disabled>開啟手機感測</button>
      <button id="spatialPhoneCenter" type="button" disabled>校正角度</button>
      <button id="spatialPhonePan" type="button" aria-pressed="false" disabled>拖移模型</button>
     </div>
     <div class="spatial-phone-modes" role="group" aria-label="手機影像模式">
      <button id="spatialPhoneWhole" type="button" aria-pressed="false">整顆腦</button>
      <button id="spatialPhoneCut" type="button" aria-pressed="true">切片</button>
     </div>
     <div class="spatial-phone-axes" id="spatialPhoneAxes" role="group" aria-label="切片方向">
      <button id="spatialPhoneAxisSource" type="button" aria-pressed="true" data-phone-axis="source">原片方向</button>
      <button id="spatialPhoneAxisY" type="button" aria-pressed="false" data-phone-axis="y" disabled>橫向重切</button>
      <button id="spatialPhoneAxisX" type="button" aria-pressed="false" data-phone-axis="x" disabled>縱向重切</button>
      <button id="spatialPhoneAxisOblique" type="button" aria-pressed="false" data-phone-axis="oblique" disabled>自由斜切</button>
     </div>
     <div id="spatialPhoneObliqueControls" class="spatial-phone-angle-row" role="group" aria-label="自由斜切角度" hidden>
      <button id="spatialPhoneFollowView" type="button" aria-pressed="false">跟隨視角</button>
      <div class="spatial-phone-angle">
       <label for="spatialPhoneYaw">水平角度</label><output id="spatialPhoneYawValue" for="spatialPhoneYaw">35°</output>
       <input id="spatialPhoneYaw" type="range" min="-180" max="180" step="0.5" value="35">
      </div>
      <div class="spatial-phone-angle">
       <label for="spatialPhonePitch">垂直角度</label><output id="spatialPhonePitchValue" for="spatialPhonePitch">25°</output>
       <input id="spatialPhonePitch" type="range" min="-90" max="90" step="0.5" value="25">
      </div>
     </div>
     <div class="spatial-phone-slice" id="spatialPhoneSliceRow">
      <label id="spatialPhoneSliceLabel" for="spatialPhoneSlice">切片</label>
      <output id="spatialPhoneFrame" for="spatialPhoneSlice"></output>
      <button id="spatialPhonePrev" type="button" aria-label="上一張切片">−</button>
      <input id="spatialPhoneSlice" type="range" min="0" max="${p.framesBase64.length-1}">
      <button id="spatialPhoneNext" type="button" aria-label="下一張切片">+</button>
     </div>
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
     <figure class="spatial-plane is-original" data-phone-plane="source">
      <figcaption class="source-title"><strong>MRI 原片</strong><output id="spatialFrame"></output></figcaption>
      <div class="source-image">
       <img id="spatialSource" width="768" height="768" alt="目前的 MRI 原片">
       <canvas id="spatialOverlay" width="768" height="768" tabindex="0" aria-label="MRI 原片定位" aria-describedby="spatialText"></canvas>
      </div>
     </figure>
     <figure class="spatial-plane is-reformat" data-phone-plane="y">
      <figcaption class="source-title"><strong>橫向重切</strong><span class="plane-kind">示意</span></figcaption>
      <div class="source-image"><canvas id="spatialAcrossY" width="256" height="256" tabindex="0" aria-label="橫向重切定位" aria-describedby="spatialText"></canvas></div>
     </figure>
     <figure class="spatial-plane is-reformat" data-phone-plane="x">
      <figcaption class="source-title"><strong>縱向重切</strong><span class="plane-kind">示意</span></figcaption>
      <div class="source-image"><canvas id="spatialAcrossX" width="256" height="256" tabindex="0" aria-label="縱向重切定位" aria-describedby="spatialText"></canvas></div>
     </figure>
     <figure class="spatial-plane is-reformat" data-phone-plane="oblique" hidden>
      <figcaption class="source-title"><strong>MRI 斜切重組</strong><span class="plane-kind">示意</span>
       <button id="spatialObliqueExpand" type="button" aria-controls="spatialOblique" aria-expanded="false">放大影像</button>
      </figcaption>
      <div class="source-image"><canvas id="spatialOblique" width="256" height="256" tabindex="0" aria-label="斜切影像定位" aria-describedby="spatialReformatNote"></canvas></div>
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
   <aside class="spatial-evidence" id="spatialEvidence" aria-labelledby="spatialEvidenceTitle">
    <h2 id="spatialEvidenceTitle" tabindex="-1">位置與影像來源</h2>
    <dl class="spatial-evidence-grid">
     <div><dt>位置類型</dt><dd id="spatialEvidenceKind"></dd></div>
     <div><dt>檢查</dt><dd id="spatialEvidenceDate"></dd></div>
     <div><dt>系列</dt><dd id="spatialEvidenceSeries"></dd></div>
     <div><dt>原片</dt><dd id="spatialEvidenceFrame"></dd></div>
     <div><dt>原片像素</dt><dd id="spatialEvidencePoint"></dd></div>
     <div><dt>影像幾何</dt><dd>PACS 顯示圖，病人方向與毫米尺度未校準</dd></div>
    </dl>
    <details id="spatialEvidenceReport">
     <summary>報告摘要與引用資料</summary>
     <ul id="spatialEvidenceFindings" hidden></ul>
     <p id="spatialEvidenceSummary"></p>
     <ul id="spatialEvidenceReferences" hidden></ul>
     <p id="spatialEvidenceReportScope">報告全文可依索引回原系統查閱。</p>
    </details>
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
    <p>立體示意由 ${p.framesBase64.length} 張 MRI 顯示圖與候選腦部遮罩建立。重切由同一組顯示圖取樣。影像比例、病人方向與毫米尺度未校準。橙框標示原片的報告參考區域。自加定位點會保留到網頁重新載入或鎖定。</p>
    <button id="spatialExplorer" type="button" ${preferredAudience==='phone'?'hidden':''}>進階閱片工具</button>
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
 $('spatialExplorer').onclick=()=>callbacks.onExplorer?.(p);
}

export function setSpatialVisible(yes){
 $('spatial')?.toggleAttribute('hidden',!yes);
 document.body.classList.toggle('spatial-mode',yes);
 if(yes){
  window.scrollTo(0,0);
  active?.resize();
 }else{
  active?.pause();
 }
}


function clamp(value,max){
 return Math.max(0,Math.min(max,Math.round(value)));
}

function reformatIndex(position){
 return Math.floor(position*DISPLAY_SIZE/IMAGE_SIZE);
}

function sliceHeight(frame,n){
 return (n-1)*SLICE_STEP/2-frame*SLICE_STEP;
}

function cutGeometry(plane,point,oblique,n){
 if(plane==='oblique')return oblique;
 const {normal,key}=phonePlanes[plane];
 const offset=plane==='source'?sliceHeight(point.frame,n):reformatIndex(point[key])+.5-DISPLAY_SIZE/2;
 return {normal,offset};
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

function reformattedView(canvas,n,fixedAxis,stackSide){
 const otherAxis=fixedAxis==='x'?'y':'x';
 canvas.width=canvas.height=Math.min(512,stackSide);
 const context=canvas.getContext('2d');
 const strips=document.createElement('canvas');
 strips.width=stackSide;
 strips.height=n;
 const stripContext=strips.getContext('2d');
 const pixels=stripContext.createImageData(stackSide,n);
 const step=fixedAxis==='x'?stackSide:1;
 let previousCut=-1;
 function draw(stack,point,marker,guides){
  const cut=reformatIndex(point[fixedAxis]);
  if(cut!==previousCut){
   const sample=Math.floor((cut+.5)*stackSide/DISPLAY_SIZE);
   const offset=sample*(fixedAxis==='x'?1:stackSide);
   for(let frame=0;frame<n;frame++){
    let voxel=frame*stackSide**2+offset;
    for(let along=0;along<stackSide;along++,voxel+=step){
     const pixel=(frame*stackSide+along)*4;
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
 return {canvas,draw,fixedAxis,otherAxis};
}

async function decodeStack(p,stackSide,isCurrent){
 const n=p.framesBase64.length;
 const res=n<=64?512:256;
 const framePixels=stackSide**2;
 const stack=new Uint8Array(framePixels*n);
 let mask;
 try{mask=readMask(p.brainExtraction,DISPLAY_SIZE**2*n);}catch{}
 const volume=mask?new Uint8Array(res**2*n):null;
 const decodeCanvas=document.createElement('canvas');
 decodeCanvas.width=decodeCanvas.height=stackSide;
 const context=decodeCanvas.getContext('2d',{willReadFrequently:true});
 const volumeCanvas=mask?document.createElement('canvas'):null;
 let volumeContext;
 if(volumeCanvas){
  volumeCanvas.width=volumeCanvas.height=res;
  volumeContext=volumeCanvas.getContext('2d',{willReadFrequently:true});
 }
 const scale=res/DISPLAY_SIZE;
 for(let z=0;z<n;z++){
  const jpeg=Uint8Array.from(atob(p.framesBase64[z]),character=>character.charCodeAt(0));
  const bitmap=await createImageBitmap(new Blob([jpeg],{type:'image/jpeg'}));
  try{
   if(!isCurrent())return;
   context.clearRect(0,0,stackSide,stackSide);
   context.drawImage(bitmap,0,0,stackSide,stackSide);
   if(volumeContext){
    volumeContext.clearRect(0,0,res,res);
    volumeContext.drawImage(bitmap,0,0,res,res);
   }
  }finally{
   bitmap.close();
  }
  const rgba=context.getImageData(0,0,stackSide,stackSide).data;
  const frameStart=z*framePixels;
  for(let pixel=0;pixel<framePixels;pixel++)stack[frameStart+pixel]=rgba[pixel*4];
  if(volume){
   const volumeRgba=volumeContext.getImageData(0,0,res,res).data;
   for(let y=0;y<res;y++){
    const imageRow=(z*res+res-1-y)*res;
    const maskRow=(z*DISPLAY_SIZE+DISPLAY_SIZE-1-Math.floor(y/scale))*DISPLAY_SIZE;
    for(let x=0;x<res;x++){
     if(mask[maskRow+Math.floor(x/scale)])volume[imageRow+x]=volumeRgba[(y*res+x)*4];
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
 // Preserve the display JPEG grid for current studies and cap larger stacks at 32 MiB.
 const stackSide=n<=64?IMAGE_SIZE:512;
 const reformats=[reformattedView($('spatialAcrossY'),n,'y',stackSide),reformattedView($('spatialAcrossX'),n,'x',stackSide)];
 const section=$('spatial'),reviewButton=$('spatialReview'),phoneButton=$('spatialPhone');
 const stage=$('spatialStage'),anglePane=$('spatialCutAngle'),angleDiagram=$('spatialCutAngleDiagram');
 const imagePane=source.closest('.spatial-source');
 const phoneControls=section.querySelector('.spatial-phone-controls');
 const angleYaw=$('spatialCutAngleYaw'),anglePitch=$('spatialCutAnglePitch');
 const phoneSlice=$('spatialPhoneSlice'),phoneFrame=$('spatialPhoneFrame');
 const phoneAxes=$('spatialPhoneAxes'),phoneAxisButtons=phoneAxes.querySelectorAll('button');
 const yawInput=$('spatialPhoneYaw'),pitchInput=$('spatialPhonePitch'),followButton=$('spatialPhoneFollowView');
 const obliqueCanvas=$('spatialOblique'),obliqueView=createObliqueSlice(obliqueCanvas,n);
 const obliquePanel=$('spatialPhoneObliqueControls'),obliqueFigure=obliqueCanvas.closest('figure');
 const obliqueExpand=$('spatialObliqueExpand');
 const motionButton=$('spatialPhoneMotion'),centerButton=$('spatialPhoneCenter'),panButton=$('spatialPhonePan');
 const evidenceFrame=$('spatialEvidenceFrame'),evidenceKind=$('spatialEvidenceKind'),evidencePoint=$('spatialEvidencePoint');
 const firstFrame=Number.isSafeInteger(p.firstFrameNumber)&&p.firstFrameNumber>=0?p.firstFrameNumber:null;
 let selected=reference,point=reference,mode='cut',guides=true,loadedFrame=-1;
 let reviewMarker=true,reviewLayout='volume',lastAngle;
 let renderer,stack,editingOrigin,paintRequest=0,detailTimer=0;
 let phoneView='cut',phoneAxis='source',phonePan=false,motionState='off';
 let yaw=35,pitch=25,followView=false,visitedOblique=false;
 let oblique=makeObliquePlane(yaw,pitch,point,n);
 const phoneInstructions={
  waiting:'等候手機動作感測。手指仍可操作。',
  unavailable:'目前沒有動作感測資料。可用手指操作。',
  denied:'動作感測權限未開放。可用手指操作。',
  fallback:'目前以 2D 切片查看。'
 };
 $('spatialEvidenceDate').textContent=guide.date||'未提供日期';
 const series=p.seriesNumber;
 $('spatialEvidenceSeries').textContent=series!==undefined&&series!==null&&String(series).trim()
  ? '系列 '+series
  : '未提供系列號';
 const reportSummary=$('spatialEvidenceSummary'),references=$('spatialEvidenceReferences');
 const reportFindings=$('spatialEvidenceFindings');
 reportSummary.textContent=guide.sourceText||'這份影像包未附報告來源說明。';
 for(const finding of Array.isArray(guide.findings)?guide.findings:[]){
  if(typeof finding?.title!=='string'||typeof finding?.text!=='string')continue;
  const item=document.createElement('li');
  const heading=document.createElement('strong');
  heading.textContent=finding.title;
  item.append(heading,'　'+finding.text);
  reportFindings.append(item);
 }
 reportFindings.hidden=!reportFindings.childElementCount;
 for(const index of reportIndices(guide)){
  const item=document.createElement('li');
  item.textContent=index;
  references.append(item);
 }
 references.hidden=!references.childElementCount;
 $('spatialEvidenceReportScope').textContent=references.hidden
  ?'此影像包提供報告整理，完整原文需回原系統查看。'
  :'此影像包提供報告整理。可依上方索引回原系統查看全文。';

 function setAudience(audience,{initial=false}={}){
  const oldAudience=preferredAudience;
  if(audience===oldAudience&&!initial)return;
  if(editingOrigin)cancelEditing();
  if(oldAudience==='phone'&&audience!=='phone')renderer?.motion.stop();
  preferredAudience=audience;
  section.dataset.audience=audience;
  reviewButton.setAttribute('aria-pressed',String(audience==='review'));
  phoneButton.setAttribute('aria-pressed',String(audience==='phone'));
  $('spatialExplorer').hidden=audience!=='review';
  renderer?.setPhoneMode(audience==='phone',phonePan);
  setLayout(reviewLayout);
  if(audience==='phone'){
   if(!initial&&phoneAxis==='oblique')oblique=makeObliquePlane(yaw,pitch,point,n);
   setPhoneView(phoneView);
  }
  showObliqueControls();
  if(!initial)window.scrollTo(0,0);
  renderer?.resize();
  refresh();
 }

 function showMotionState(state){
  motionState=state;
  const listening=state==='active'||state==='waiting';
  motionButton.setAttribute('aria-pressed',String(listening));
  motionButton.textContent=listening?'關閉手機感測':'開啟手機感測';
  centerButton.disabled=state!=='active';
  const touch=phonePan?'拖曳平移':'拖曳旋轉';
  let hint=state==='active'?'轉動手機換角度，'+touch+'，雙指捏合縮放。':touch+'，雙指捏合縮放。';
  if(showingOblique()){
   if(followView&&state==='active')hint='轉動手機，斜切角度會跟著變。';
   else if(workspace.classList.contains('is-oblique-enlarged'))hint='拖動角度或深度滑桿查看。';
   else if(followView&&!phonePan)hint='拖曳 3D，斜切角度會跟著變。';
  }
  $('spatialPhoneStatus').textContent=phoneInstructions[state]||hint;
 }

 function setPhoneView(next){
  phoneView=next;
  workspace.dataset.phoneView=next;
  $('spatialPhoneWhole').setAttribute('aria-pressed',String(next==='whole'));
  $('spatialPhoneCut').setAttribute('aria-pressed',String(next==='cut'));
  $('spatialPhoneTitle').textContent=next==='cut'?'MRI 切片':'全腦 3D';
  phoneAxes.hidden=next!=='cut';
  $('spatialPhoneSliceRow').hidden=next!=='cut';
  showObliqueControls();
  syncViewAngles();
  renderer?.resize();
  refresh();
 }

 function setPhoneAxis(next){
  if(next!=='source'&&!stack)return;
  if(next==='oblique'&&phoneAxis!=='oblique'){
   oblique=makeObliquePlane(yaw,pitch,point,n);
   if(!visitedOblique)followView=!!renderer&&!followButton.disabled;
   visitedOblique=true;
  }
  phoneAxis=next;
  workspace.dataset.phoneAxis=next;
  for(const button of phoneAxisButtons){
   button.setAttribute('aria-pressed',String(button.dataset.phoneAxis===next));
  }
  showObliqueControls();
  syncViewAngles();
  refresh();
 }

 function showingOblique(){
  return preferredAudience==='phone'&&phoneView==='cut'&&phoneAxis==='oblique';
 }

 function showObliqueControls(){
  obliquePanel.hidden=obliqueFigure.hidden=!showingOblique();
  if(obliqueFigure.hidden&&obliqueExpand.getAttribute('aria-expanded')==='true')setObliqueEnlarged(false);
  followButton.setAttribute('aria-pressed',String(followView));
  if(preferredAudience==='phone')showMotionState(motionState);
 }

 function setObliqueEnlarged(expanded){
  workspace.classList.toggle('is-oblique-enlarged',expanded);
  obliqueExpand.setAttribute('aria-expanded',String(expanded));
  obliqueExpand.textContent=expanded?'縮回':'放大影像';
  showMotionState(motionState);
  renderer?.resize();
  refresh();
 }

 function scheduleObliqueDetail(){
  renderer?.holdPreview();
  window.clearTimeout(detailTimer);
  detailTimer=window.setTimeout(()=>{
   detailTimer=0;
   if(showingOblique()&&!section.hidden)refresh();
  },140);
 }

 function setObliqueAngles(nextYaw,nextPitch){
  if(nextYaw===yaw&&nextPitch===pitch)return;
  yaw=nextYaw;
  pitch=nextPitch;
  yawInput.value=yaw;
  pitchInput.value=pitch;
  $('spatialPhoneYawValue').textContent=`${yaw}°`;
  $('spatialPhonePitchValue').textContent=`${pitch}°`;
  yawInput.setAttribute('aria-valuetext',`${yaw} 度`);
  pitchInput.setAttribute('aria-valuetext',`${pitch} 度`);
  oblique=makeObliquePlane(yaw,pitch,point,n);
  scheduleObliqueDetail();
  refresh();
 }

 function syncViewAngles(){
  if(!followView||!showingOblique()||!renderer)return;
  const angles=renderer.viewAngles();
  setObliqueAngles(Math.round(angles.yaw*2)/2,Math.round(angles.pitch*2)/2);
 }

 function phoneSliceLimit(){
  if(phoneAxis==='source')return n-1;
  if(phoneAxis==='oblique')return Math.ceil(oblique.limit*2);
  return DISPLAY_SIZE-1;
 }

 function phoneSliceIndex(){
  if(phoneAxis==='source')return point.frame;
  if(phoneAxis==='oblique')return clamp((oblique.offset/oblique.limit+1)*phoneSliceLimit()/2,phoneSliceLimit());
  return reformatIndex(point[phonePlanes[phoneAxis].key]);
 }

 function drawPhoneSlice(){
  const index=phoneSliceIndex();
  const count=phoneSliceLimit()+1;
  const obliqueDepth=phoneAxis==='oblique';
  phoneSlice.max=count-1;
  phoneSlice.value=index;
  $('spatialPhoneSliceLabel').textContent=obliqueDepth?'深度':'切片';
  phoneSlice.setAttribute('aria-valuetext',obliqueDepth?`深度 ${index+1}，共 ${count} 格`:`${phonePlanes[phoneAxis].label}，第 ${index+1} 張，共 ${count} 張`);
  phoneFrame.textContent=`${index+1} / ${count}`;
  $('spatialPhonePrev').disabled=index===0;
  $('spatialPhoneNext').disabled=index===count-1;
 }

 function movePhoneSlice(index){
  if(phoneAxis==='oblique'){
   const max=phoneSliceLimit();
   const offset=(2*clamp(index,max)/max-1)*oblique.limit;
   const next=moveObliquePoint(oblique,point,offset,n);
   oblique={...oblique,offset};
   scheduleObliqueDetail();
   moveTo(next,{keepObliqueOffset:true});
   return;
  }
  const key=phonePlanes[phoneAxis].key;
  if(key==='frame')moveTo({...point,frame:index});
  else{
   const center=(clamp(index,DISPLAY_SIZE-1)+.5)*IMAGE_SIZE/DISPLAY_SIZE;
   moveTo({...point,[key]:Math.floor(center)});
  }
 }

 function revealEvidence(){
  $('spatialEvidenceTitle').focus({preventScroll:true});
  $('spatialEvidence').scrollIntoView({block:'nearest'});
 }

 function drawEvidence(){
  evidenceKind.textContent=selected===reference?'解說用閱讀參考框':selected?'使用者自加定位點':'目前瀏覽位置';
  const displayFrame='第 '+(point.frame+1)+' 張，共 '+n+' 張';
  evidenceFrame.textContent=firstFrame===null?displayFrame:displayFrame+' · 擷取影像號 '+(firstFrame+point.frame);
  evidencePoint.textContent=selected===reference
   ? '參考框 x '+rx+'、y '+ry+'，寬 '+rw+'、高 '+rh
   : 'x '+point.x+'、y '+point.y;
 }

 function drawOverlay(marker){
  context.clearRect(0,0,IMAGE_SIZE,IMAGE_SIZE);
  const readingMarker=preferredAudience==='phone'||reviewMarker;
  if(point.frame===reference.frame&&readingMarker){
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

 function drawAngle(plane,geometry,visible){
  anglePane.hidden=!visible;
  if(!visible)return;
  const enlarged=workspace.classList.contains('is-oblique-enlarged');
  const docked=enlarged||workspace.classList.contains('guide-fallback');
  let host=stage;
  if(enlarged&&landscapeViewer.matches)host=phoneControls;
  else if(docked)host=imagePane;
  if(anglePane.parentElement!==host)host.append(anglePane);
  anglePane.classList.toggle('is-docked',docked);
  if(anglePane.dataset.plane!==plane)anglePane.dataset.plane=plane;
  const angle=plane==='oblique'?{yaw,pitch}:phonePlanes[plane];
  const key=`${plane}:${angle.yaw}:${angle.pitch}:${geometry.offset}`;
  if(key===lastAngle)return;
  lastAngle=key;
  angleYaw.value=`${angle.yaw}°`;
  anglePitch.value=`${angle.pitch}°`;
  drawCutOrientation(angleDiagram,geometry.normal,geometry.offset,n);
 }

 function draw(){
  if(point.frame!==loadedFrame){
   loadedFrame=point.frame;
   source.src=`data:image/jpeg;base64,${p.framesBase64[point.frame]}`;
   $('spatialSlice').value=point.frame;
   $('spatialFrame').textContent=`${point.frame+1} / ${n}`;
   const frameLabel='第 '+(point.frame+1)+' 張，共 '+n+' 張';
   $('spatialSlice').setAttribute('aria-valuetext',frameLabel);
  }
  const savedPoint=selected&&selected!==reference;
  const review=preferredAudience==='review';
  const phone=preferredAudience==='phone';
  const phoneCut=phone&&phoneView==='cut';
  const showMarker=phoneCut||review&&(guides||!editor.hidden||!!savedPoint);
  drawOverlay(showMarker);
  if(stack){
   for(const view of reformats){
    if(review||phoneCut&&view.fixedAxis===phoneAxis)view.draw(stack,point,showMarker,phoneCut||guides);
   }
   if(showingOblique()){
    const visibleWidth=obliqueCanvas.getBoundingClientRect().width;
    const rasterSide=detailTimer?288:Math.min(IMAGE_SIZE,Math.max(384,Math.ceil(visibleWidth*window.devicePixelRatio)));
    if(obliqueCanvas.width!==rasterSide)obliqueCanvas.width=obliqueCanvas.height=rasterSide;
    const {u,v}=obliqueView.draw(stack,oblique,point,stackSide);
    drawCrosshair(obliqueCanvas.getContext('2d'),u*rasterSide,v*rasterSide,true);
   }
  }
  if(phone)drawPhoneSlice();
  $('spatialActiveLabel').textContent=selected?selected.name:`目前位置 · 原片第 ${point.frame+1} 張`;
  const caption=$('spatialCaption');
  const readingMarker=phone||reviewMarker;
  caption.hidden=point.frame!==reference.frame||!readingMarker||phone&&phoneAxis!=='source';
  caption.textContent='橙框標示這次解說使用的原片參考區。';
  if(review)drawEvidence();
  let marker=null;
  if(review&&!editor.hidden)marker={...point,name:'新定位點'};
  else if(review&&(savedPoint||guides&&!selected))marker={...point,name:selected?.name||'目前位置'};
  else if(phoneCut&&(phoneAxis!=='source'||point!==reference))marker={...point,name:'目前切片位置'};
  const volumeMode=review?mode:phoneCut?'cut':'overview';
  const plane=phoneCut?phoneAxis:'source';
  const geometry=cutGeometry(plane,point,oblique,n);
  drawAngle(plane,geometry,phoneCut||review&&reviewLayout==='volume'&&mode!=='whole');
  renderer?.update(volumeMode,point,plane,geometry,marker,review?Number(opacity.value)/70:1,readingMarker);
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

 function setLayout(layout){
  reviewLayout=layout;
  const review=preferredAudience==='review';
  workspace.classList.toggle('is-slices',review&&layout==='slices');
  workspace.classList.toggle('is-original-focus',review&&layout==='original');
  $('spatialLayout3d').setAttribute('aria-pressed',String(layout==='volume'));
  $('spatialLayoutSlices').setAttribute('aria-pressed',String(layout==='slices'));
  $('spatialLayoutOriginal').setAttribute('aria-pressed',String(layout==='original'));
  renderer?.pause();
  renderer?.resize();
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
   detail.textContent=`${item===reference?'解說參考':'自加定位'} · 第 ${item.frame+1} 張`;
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

 function moveTo(next,{keepObliqueOffset=false}={}){
  point={
   x:clamp(next.x,IMAGE_SIZE-1),
   y:clamp(next.y,IMAGE_SIZE-1),
   frame:clamp(next.frame,n-1)
  };
  if(!keepObliqueOffset&&showingOblique())oblique=makeObliquePlane(yaw,pitch,point,n);
  if(!selected||selected.x!==point.x||selected.y!==point.y||selected.frame!==point.frame){
   selected=null;
   updateSelection();
  }
  renderer?.pause();
  if(preferredAudience==='review'&&mode==='whole')setMode('cut');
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
 obliqueCanvas.onclick=e=>{
  if(!showingOblique())return;
  const [u,v]=fractions(obliqueCanvas,e);
  const next=pointInOblique(oblique,u,v,n);
  if(next)moveTo(next,{keepObliqueOffset:true});
 };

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
 reviewButton.onclick=()=>setAudience('review');
 phoneButton.onclick=()=>setAudience('phone');
 motionButton.onclick=()=>{
  if(!renderer)return;
  if(motionState==='waiting'||motionState==='active')renderer.motion.stop();
  else renderer.motion.start();
 };
 centerButton.onclick=()=>{
  renderer?.motion.calibrate();
  $('spatialPhoneStatus').textContent='已校正目前角度。轉動手機查看。';
 };
 panButton.onclick=()=>{
  phonePan=!phonePan;
  panButton.setAttribute('aria-pressed',String(phonePan));
  renderer?.setPhoneMode(true,phonePan);
  showMotionState(motionState);
 };
 $('spatialPhoneWhole').onclick=()=>setPhoneView('whole');
 $('spatialPhoneCut').onclick=()=>setPhoneView('cut');
 for(const button of phoneAxisButtons)button.onclick=()=>setPhoneAxis(button.dataset.phoneAxis);
 obliqueExpand.onclick=()=>setObliqueEnlarged(obliqueExpand.getAttribute('aria-expanded')!=='true');
 followButton.onclick=()=>{
  followView=!followView;
  showObliqueControls();
  syncViewAngles();
 };
 yawInput.oninput=pitchInput.oninput=()=>{
  followView=false;
  showObliqueControls();
  setObliqueAngles(Number(yawInput.value),Number(pitchInput.value));
 };
 $('spatialPhonePrev').onclick=()=>movePhoneSlice(phoneSliceIndex()-1);
 $('spatialPhoneNext').onclick=()=>movePhoneSlice(phoneSliceIndex()+1);
 phoneSlice.oninput=()=>movePhoneSlice(Number(phoneSlice.value));
 $('spatialReviewMarker').onclick=e=>{
  reviewMarker=!reviewMarker;
  e.currentTarget.setAttribute('aria-pressed',String(reviewMarker));
  refresh();
 };
 $('spatialOpenEvidenceReview').onclick=revealEvidence;
 $('spatialSlice').oninput=e=>moveTo({...point,frame:Number(e.target.value)});
 opacity.oninput=refresh;
 $('spatialLayout3d').onclick=()=>setLayout('volume');
 $('spatialLayoutSlices').onclick=()=>setLayout('slices');
 $('spatialLayoutOriginal').onclick=()=>setLayout('original');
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
 setAudience(preferredAudience,{initial:true});
 const obliqueResize=new ResizeObserver(()=>{
  if(stack&&showingOblique()&&!section.hidden)refresh();
 });
 obliqueResize.observe(obliqueCanvas);
 landscapeViewer.addEventListener('change',refresh);
 active={
  pause(){
   renderer?.pause();
   renderer?.motion.stop();
  },
  resize:()=>renderer?.resize(),
  dispose(){
   cancelAnimationFrame(paintRequest);
   window.clearTimeout(detailTimer);
   obliqueResize.disconnect();
   landscapeViewer.removeEventListener('change',refresh);
   renderer?.dispose();
  }
 };
 try{
  const decoded=await decodeStack(p,stackSide,()=>token===generation);
  if(!decoded)return;
  stack=decoded.stack;
  for(const button of phoneAxisButtons)button.disabled=false;
  reformatStatus.hidden=true;
  $('spatialReformatNote').hidden=false;
  refresh();
  if(!decoded.volume)throw Error('腦部遮罩無法載入');
  renderer=buildRenderer(p,reference,decoded.volume,decoded.res,{
   onPick(next){moveTo(next,{keepObliqueOffset:showingOblique()});},
   onMotionState:showMotionState,
   onViewChange:syncViewAngles,
   onVolumeAvailable(available){
    motionButton.disabled=!available;
    panButton.disabled=!available;
    followButton.disabled=!available;
    $('spatialPhoneWhole').disabled=!available;
    workspace.classList.toggle('guide-fallback',!available);
    if(!available){
     followView=false;
     setPhoneView('cut');
     showMotionState('fallback');
    }else if(motionState==='fallback'){
     showMotionState('off');
    }
   }
  });
  motionButton.disabled=panButton.disabled=false;
  renderer.setPhoneMode(preferredAudience==='phone',phonePan);
  status.hidden=true;
  opacity.disabled=false;
  renderer.resize();
  refresh();
 }catch{
  if(token!==generation)return;
  if(!stack){
   reformatStatus.textContent='重切影像無法載入。可繼續查看與標註原片。';
   $('spatialLayoutSlices').disabled=true;
   setPhoneAxis('source');
   setLayout('volume');
  }
  status.textContent='立體影像目前無法顯示。仍可查看可用的切片和定位清單。';
  followButton.disabled=true;
  $('spatialStage').classList.add('is-unavailable');
  workspace.classList.add('guide-fallback');
  $('spatialPhoneWhole').disabled=true;
  setPhoneView('cut');
  showMotionState('fallback');
  for(const button of modes)button.disabled=true;
 }
 if(openOblique&&stack&&preferredAudience==='phone'){
  openOblique=false;
  setPhoneAxis('oblique');
 }
 $('spatial').dataset.ready='true';
}
function buildRenderer(p,reference,values,res,{onPick,onMotionState,onViewChange,onVolumeAvailable}){
 const canvas=$('spatialCanvas'),stage=$('spatialStage'),tag=$('spatialTag');
 const rotate=$('spatialRotate'),home=$('spatialHome');
 const zoomIn=$('spatialPhoneZoomIn'),zoomOut=$('spatialPhoneZoomOut');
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
 const sliceY=frame=>sliceHeight(frame,n);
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
  cutNormal:{value:new T.Vector3(0,1,0)},
  cutOffset:{value:sliceY(reference.frame)},
  cutting:{value:true},
  showPlane:{value:true},
  exposePlane:{value:false}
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
 const locator=new T.Group();
 const outlineStyles=[
  {width:2.1,color:0x392412,order:5},
  {width:1.05,color:0xffb46b,order:6}
 ];
 for(const {width,color,order} of outlineStyles){
  for(let edge=0;edge<corners.length;edge++){
   const start=corners[edge],end=corners[(edge+1)%corners.length];
   const alongX=edge%2===0,length=start.distanceTo(end)+width;
   const geometry=new T.BoxGeometry(alongX?length:width,width,alongX?width:length);
   const material=new T.MeshBasicMaterial({color,transparent:true,depthTest:false,depthWrite:false});
   const side=new T.Mesh(geometry,material);
   side.position.copy(start).lerp(end,.5);
   side.renderOrder=order;
   locator.add(side);
  }
 }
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

 const motion=createPhoneMotion({camera,controls,onState:onMotionState});
 let phoneMode=false;
 let phonePan=false;
 const referenceWorld=toWorld(reference.x,reference.y,reference.frame);
 const projected=new T.Vector3(),viewDirection=new T.Vector3();
 let marked,request=0,dirty=true,last=0,renderable=false,previewUntil=0;
 function holdPreview(){
  previewUntil=performance.now()+150;
 }
 function viewAngles(){
  viewDirection.subVectors(camera.position,controls.target).normalize();
  return {
   yaw:T.MathUtils.radToDeg(Math.atan2(viewDirection.x,viewDirection.z)),
   pitch:T.MathUtils.radToDeg(Math.asin(T.MathUtils.clamp(viewDirection.y,-1,1)))
  };
 }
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
  if((!renderable&&!phoneMode)||document.hidden||!document.body.classList.contains('spatial-mode')||time-last<33)return;
  last=time;
  const tilted=phoneMode&&motion.update(time);
  const moved=controls.update();
  if(phoneMode&&(moved||tilted)){
   holdPreview();
   onViewChange();
  }
  if(!renderable)return;
  const maxPixelRatio=phoneMode?(time<previewUntil?1:1.5):innerWidth<700?1:1.35;
  const pixelRatio=Math.min(window.devicePixelRatio,maxPixelRatio);
  if(renderer.getPixelRatio()!==pixelRatio){
   renderer.setPixelRatio(pixelRatio);
   dirty=true;
  }
  if(tilted||moved||dirty){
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
  const tapped=candidate&&!!press&&!phonePan;
  press=null;
  if(!tapped||!uniforms.showPlane.value||!uniforms.exposePlane.value&&cutPlane.distanceToPoint(camera.position)<=0)return;
  const box=canvas.getBoundingClientRect();
  if(!box.width||!box.height)return;
  screen.set(2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height);
  camera.updateMatrixWorld();
  raycaster.setFromCamera(screen,camera);
  if(!raycaster.ray.intersectPlane(cutPlane,intersection))return;
  const x=intersection.x/DISPLAY_SIZE+.5,y=intersection.z/DISPLAY_SIZE+.5;
  if(x<0||y<0||x>=1||y>=1||Math.abs(intersection.y)>height/2+.0001)return;
  const frame=clamp((height/2-intersection.y)/SLICE_STEP,n-1);
  const col=Math.floor(x*res),row=res-1-Math.floor(y*res);
  if(values[(frame*res+row)*res+col]<10)return;
  onPick({x:Math.floor(x*IMAGE_SIZE),y:Math.floor(y*IMAGE_SIZE),frame});
 }
 function cancelPick(){press=null;}
 canvas.addEventListener('pointerdown',startPick);
 canvas.addEventListener('pointermove',checkMovement);
 canvas.addEventListener('pointerup',pick);
 canvas.addEventListener('pointercancel',cancelPick);
 const observer=new ResizeObserver(resize);
 observer.observe(stage);
 controls.addEventListener('start',()=>{
  pause();
  if(phoneMode)motion.suspendGesture();
 });
 controls.addEventListener('end',()=>{
  if(phoneMode)motion.resumeGesture();
 });
 controls.addEventListener('change',()=>dirty=true);
 const renderStatus=$('spatialRenderStatus');
 function contextLost(e){
  e.preventDefault();
  pause();
  motion.stop();
  zoomIn.disabled=zoomOut.disabled=true;
  onVolumeAvailable(false);
  renderStatus.textContent='立體顯示已中斷。可繼續查看切面，或重新整理以恢復立體影像。';
  renderStatus.hidden=false;
 }
 function contextRestored(){
  renderStatus.hidden=true;
  zoomIn.disabled=zoomOut.disabled=false;
  onVolumeAvailable(true);
  dirty=true;
 }
 canvas.addEventListener('webglcontextlost',contextLost);
 canvas.addEventListener('webglcontextrestored',contextRestored);
 rotate.disabled=home.disabled=zoomIn.disabled=zoomOut.disabled=false;
 rotate.onclick=()=>{
  controls.autoRotate=!controls.autoRotate;
  rotate.setAttribute('aria-pressed',String(controls.autoRotate));
  dirty=true;
 };
 const offset=new T.Vector3();
 function zoomView(multiplier){
  const distance=camera.position.distanceTo(controls.target);
  const next=T.MathUtils.clamp(distance*multiplier,controls.minDistance,controls.maxDistance);
  offset.copy(camera.position).sub(controls.target).setLength(next);
  camera.position.copy(controls.target).add(offset);
  controls.update();
  dirty=true;
 }
 function resetView(){
  pause();
  camera.position.set(210,220,260);
  controls.target.set(0,0,0);
  controls.update();
  motion.calibrate();
  if(phoneMode)onViewChange();
  dirty=true;
 }
 function phoneKeys(event){
  if(!phoneMode)return;
  const arrows={ArrowLeft:-1,ArrowRight:1,ArrowUp:-1,ArrowDown:1};
  if(event.key in arrows){
   const spherical=new T.Spherical().setFromVector3(offset.copy(camera.position).sub(controls.target));
   const direction=arrows[event.key];
   if(event.key==='ArrowLeft'||event.key==='ArrowRight')spherical.theta+=direction*.1;
   else spherical.phi+=direction*.1;
   spherical.makeSafe();
   camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
   controls.update();
   motion.calibrate();
   onViewChange();
   dirty=true;
  }else if(event.key==='+'||event.key==='='){
   zoomView(.88);
  }else if(event.key==='-'){
   zoomView(1/.88);
  }else if(event.key==='Home'){
   resetView();
  }else{
   return;
  }
  event.preventDefault();
 }
 function setPhoneMode(enabled,pan){
  phoneMode=enabled;
  phonePan=enabled&&pan;
  canvas.tabIndex=enabled?0:-1;
  controls.enablePan=enabled;
  controls.maxTargetRadius=enabled?155:Infinity;
  controls.touches.ONE=phonePan?T.TOUCH.PAN:T.TOUCH.ROTATE;
  controls.mouseButtons.LEFT=phonePan?T.MOUSE.PAN:T.MOUSE.ROTATE;
 }
 home.onclick=resetView;
 zoomIn.onclick=()=>zoomView(.88);
 zoomOut.onclick=()=>zoomView(1/.88);
 canvas.addEventListener('keydown',phoneKeys);
 request=requestAnimationFrame(tick);

 return {
  pause,
  resize,
  home:resetView,
  motion,
  holdPreview,
  setPhoneMode,
  viewAngles,
  update(mode,point,plane,geometry,marker,opacity,readingMarker){
   cutPlane.normal.copy(geometry.normal);
   const strength={locate:.08,overview:1.15,cut:3,whole:3};
   uniforms.strength.value=strength[mode]*opacity;
   uniforms.cutting.value=mode==='cut';
   uniforms.showPlane.value=mode!=='whole'&&mode!=='overview';
   uniforms.exposePlane.value=plane==='oblique';
   uniforms.cutNormal.value.copy(cutPlane.normal);
   uniforms.cutOffset.value=geometry.offset;
   cutPlane.constant=-geometry.offset;
   locator.visible=mode!=='whole'&&plane==='source'&&point.frame===reference.frame&&readingMarker;
   marked=marker;
   pin.visible=mode!=='whole'&&!!marked;
   if(marked){
    pin.position.copy(toWorld(marked.x,marked.y,marked.frame));
    if(plane!=='source')pin.position.addScaledVector(cutPlane.normal,.8-cutPlane.distanceToPoint(pin.position));
   }
   dirty=true;
  },
  dispose(){
   cancelAnimationFrame(request);
   observer.disconnect();
   motion.dispose();
   controls.dispose();
   canvas.removeEventListener('keydown',phoneKeys);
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
