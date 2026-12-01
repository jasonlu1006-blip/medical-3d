// Family explanations are supplied only inside the encrypted/local case package.
const el=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let study,step=0,marked=true,handlers={};
export function configureFamily(callbacks){handlers=callbacks;}
const labels=['病灶在哪裡','MRI 看哪裡','報告說了什麼','接下來怎麼做'];
const brainShape='M 248 89 C 189 54 114 105 107 162 C 67 191 75 259 95 282 C 67 336 99 396 137 408 C 155 454 213 461 248 438 Z';
function sideAnatomy(){return `<div class="anatomy-scene"><svg viewBox="0 0 520 550" role="img" aria-label="病人左側面的位置示意，珊瑚色提示左後方的病灶區域。示意不是病人腫瘤形狀。"><defs><linearGradient id="sideHead"><stop stop-color="#e1e5de"/><stop offset="1" stop-color="#c4d3cb"/></linearGradient><radialGradient id="sideBrain"><stop stop-color="#f8f3e7"/><stop offset="1" stop-color="#9bbcb6"/></radialGradient><radialGradient id="sideSpot"><stop stop-color="#f4a28c"/><stop offset="1" stop-color="#b9584f"/></radialGradient></defs><ellipse cx="280" cy="518" rx="142" ry="12" fill="#d7dfd9"/><path d="M205 517 L209 451 Q143 459 133 431 L120 378 L83 365 Q75 358 91 337 L123 288 Q107 219 147 137 Q198 42 300 55 Q449 67 453 226 Q465 354 376 422 L371 517 Z" fill="url(#sideHead)" stroke="#adbbb2" stroke-width="2"/><path d="M154 275 Q126 193 186 131 Q242 82 319 101 Q413 117 423 215 Q435 286 382 325 Q338 362 278 344 Q252 377 213 348 Q178 329 174 286 Z" fill="url(#sideBrain)" stroke="#7fa299" stroke-width="2"/><g stroke="#7b9e95" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"><path d="M177 190 Q215 149 242 175 T293 163 Q324 135 355 155 M159 237 Q183 210 207 238 T259 216 Q288 192 314 217 T398 200 M193 283 Q222 257 250 281 T303 270 Q343 254 385 279 M239 306 Q255 332 281 309 M223 147 L233 125 M283 148 L285 120 M344 226 L354 205 M201 320 L218 298"/><path d="M145 313 L166 309 M269 390 Q290 356 311 380 Q333 403 310 426 M136 397 L166 397"/></g><ellipse cx="361" cy="295" rx="42" ry="36" fill="url(#sideSpot)" stroke="#fff0e3" stroke-width="3"/><ellipse cx="361" cy="295" rx="51" ry="45" fill="none" stroke="#b15d50" stroke-dasharray="4 6"/><text x="100" y="480" text-anchor="middle" fill="#526c69" font-size="18">前（額頭）</text><text x="427" y="480" text-anchor="middle" fill="#526c69" font-size="18">後（後腦）</text></svg><span class="illustration-label">病人左側面位置示意 · 非病人 3D 重建</span><div class="anatomy-key"><i></i><span>${esc(study.familyGuide.location)}</span></div></div>`;}
function anatomy(){
 if(study.familyGuide.side==='left')return sideAnatomy();
 const right=study.familyGuide.side==='right';
 return `<div class="anatomy-scene"><svg viewBox="0 0 520 550" role="img" aria-label="正面頭部位置示意。珊瑚色標記報告描述的病灶區域，並非病人重建或精確邊界。"><defs><linearGradient id="head" x2="1" y2="1"><stop stop-color="#e5e6e0"/><stop offset="1" stop-color="#c3d2d0"/></linearGradient><radialGradient id="brain"><stop stop-color="#f9f5ed"/><stop offset="1" stop-color="#9ebcba"/></radialGradient><radialGradient id="lesion"><stop stop-color="#f5a292"/><stop offset="1" stop-color="#bb5149"/></radialGradient></defs><ellipse cx="260" cy="523" rx="155" ry="12" fill="#d7dfd9"/><path d="M176 529 L183 465 C129 430 96 362 96 269 C69 264 65 307 88 328 L92 214 C84 87 166 28 260 28 C354 28 436 87 428 214 L432 328 C455 307 451 264 424 269 C424 362 391 430 337 465 L344 529" fill="url(#head)" stroke="#b2c1bc" stroke-width="2"/><path d="M249 459 L244 482 Q260 494 276 482 L271 459 M216 503 Q260 516 304 503" fill="none" stroke="#90aaa6" stroke-width="3"/>
 <g transform="translate(25 12) scale(.9)"><path d="${brainShape}" fill="url(#brain)" stroke="#769c9c" stroke-width="2"/><path d="${brainShape}" transform="translate(520 0) scale(-1 1)" fill="url(#brain)" stroke="#769c9c" stroke-width="2"/><g fill="none" stroke="#7b9f9e" stroke-width="4" stroke-linecap="round" opacity=".65">${[0,1].map(i=>`<g transform="${i?'translate(520 0) scale(-1 1)':''}"><path d="M239 121 Q197 95 164 135 T141 205 Q178 240 208 218 T233 171 M111 183 Q126 178 137 185 M106 260 Q151 249 174 280 T224 295 M122 316 Q162 296 189 333 T232 352 M122 374 Q152 352 169 381 T228 413 M187 144 Q214 153 207 183 M150 224 L154 250 M210 252 Q242 256 235 278 M162 320 L155 342 M194 367 L205 391"/></g>`).join('')}</g><path d="M260 92 L260 437" stroke="#f7f7ef" stroke-width="9"/>
 <g transform="${right?'':'translate(520 0) scale(-1 1)'}">${right?'<ellipse cx="159" cy="211" rx="48" ry="58" fill="url(#lesion)" stroke="#fff2e9" stroke-width="3"/><ellipse cx="159" cy="211" rx="58" ry="68" fill="none" stroke="#b55349" stroke-dasharray="4 6"/>':`<path d="${brainShape}" fill="url(#lesion)" opacity=".62"/>`}</g></g>
 <text x="92" y="492" text-anchor="middle" fill="#526c69" font-size="18">病人右側</text><text x="426" y="492" text-anchor="middle" fill="#526c69" font-size="18">病人左側</text></svg><span class="illustration-label">正面位置示意 · 非病人 3D 重建</span><div class="anatomy-key"><i></i><span>${esc(study.familyGuide.location)}</span></div></div>`;
}
function mri(){const g=study.familyGuide;return `<div class="mri-board"><div class="image-label">這次 MRI 原片 <span>第 ${g.frame+1} 張</span></div><div class="mri-stage"><img src="data:image/jpeg;base64,${study.framesBase64[g.frame]}" alt="本次 MRI 代表切片；定位框標出本頁閱讀區域"><svg viewBox="0 0 768 768" aria-hidden="true" class="mri-overlay" ${marked?'':'hidden'}><rect x="${g.roi[0]}" y="${g.roi[1]}" width="${g.roi[2]}" height="${g.roi[3]}" rx="18" fill="none" stroke="#ffd0a4" stroke-width="4" stroke-dasharray="10 7"/><path d="M${g.roi[0]+g.roi[2]/2} ${g.roi[1]} L${g.roi[0]+g.roi[2]/2} ${g.roi[1]-35}" stroke="#ffd0a4" stroke-width="4"/><circle cx="${g.roi[0]+g.roi[2]/2}" cy="${g.roi[1]-39}" r="7" fill="#ffd0a4"/></svg></div><div class="mri-actions"><span><i></i>虛線框＝這一頁要看的區域</span><button id="annotationToggle" aria-pressed="${marked}">${marked?'隱藏定位框':'顯示定位框'}</button></div><p>定位框協助閱讀，並非腫瘤邊界或切除範圍。</p></div>`;}
function findings(){const g=study.familyGuide;return `<div class="finding-board"><span class="visual-kicker">把報告，換成白話</span>${g.findings.map((f,i)=>`<article class="finding"><span class="finding-number">0${i+1}</span><div><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p>${f.emphasis?`<strong>${esc(f.emphasis)}</strong>`:''}</div></article>`).join('')}<div class="source-stamp">依 MRI 與病歷紀錄整理</div></div>`;}
function nextSteps(){const g=study.familyGuide;return `<div class="plan-board"><div class="plan-focus"><span>這個階段的治療紀錄</span><h3>${esc(g.plan.title)}</h3><p>${esc(g.plan.text)}</p><small>${esc(g.plan.status)}</small></div><div class="plan-pair"><article><span class="plan-icon">①</span><h3>保留重要功能</h3><p>手術會在保護腦部功能的前提下，評估可移除的範圍。</p></article><article><span class="plan-icon">②</span><h3>釐清組織性質</h3><p>取出的組織交給病理醫師檢查，再討論後續治療。</p></article></div><div class="conversation-card"><span>和醫師一起確認</span><p>${esc(g.plan.question)}</p></div></div>`;}
function draw(){
 const g=study.familyGuide,s=g.steps[step];
 el('family').innerHTML=`<div class="family-top"><a class="family-brand" href="./">M<span>3</span><b>一起看懂<br><small>腦部影像解說</small></b></a><div class="family-top-actions"><label class="sr-only" for="familyStudy">選擇檢查日期</label><select id="familyStudy"></select><button id="familyLock" aria-label="鎖定影像">鎖定</button></div></div><div class="family-body"><nav class="chapter-tabs" aria-label="解說章節">${labels.map((t,i)=>`<button data-step="${i}" aria-current="${step===i?'step':'false'}"><span>${i+1}</span>${t}</button>`).join('')}</nav><div class="family-grid"><section class="family-copy"><div class="family-kicker">${esc(g.date)} MRI <span>家屬解說</span></div><p class="chapter-count">${String(step+1).padStart(2,'0')} / 04</p><h1 tabindex="-1" id="familyHeading">${esc(s.title)}</h1><p class="family-lead">${esc(s.text)}</p><div class="takeaway"><span>這一頁，記住一件事</span><p>${esc(s.takeaway)}</p></div><details class="talk-notes"><summary>需要多一點解釋？</summary><p>${esc(s.more)}</p></details></section><section class="family-visual" aria-label="本頁圖解">${[anatomy,mri,findings,nextSteps][step]()}</section></div><div class="family-provenance"><span>虛擬病例示範 · 資料截至 ${esc(g.cutoff)}</span><details><summary>資料依據</summary><p>${esc(g.sourceText)}</p><p>位置示意與 MRI 分開呈現；未做左右方向配準。定位框是閱讀提示，沒有分割腫瘤或模擬切除。</p><a href="https://www.cancer.gov/types/brain/patient/adult-brain-treatment-pdq" target="_blank" rel="noopener noreferrer">一般手術與病理說明：美國國家癌症研究所 NCI</a></details><button id="exploreImages">開啟進階影像工具 ↗</button></div></div><div class="family-bottom"><button id="familyPrev" ${step===0?'disabled':''}>← 上一步</button><div class="step-dots" aria-label="第 ${step+1} 頁，共 4 頁">${labels.map((_,i)=>`<i class="${i===step?'active':''}"></i>`).join('')}</div><button id="familyNext">${step===3?'重新看一次 ↺':`下一步：${labels[step+1]} →`}</button></div>`;
 const back=el('family').querySelector('.family-brand');if(handlers.onSpatial){back.querySelector('b').innerHTML='← 立體大腦<br><small>回到立體影像</small>';back.onclick=e=>{e.preventDefault();handlers.onSpatial();};}
 const options=[...el('dataset').options].filter(o=>o.value!=='phantom');for(const o of options){const c=o.cloneNode(true);c.textContent=o.textContent.replace(/ · 序列.*/,'');el('familyStudy').append(c);}el('familyStudy').value=el('dataset').value;
 el('familyStudy').onchange=e=>{el('dataset').value=e.target.value;if(handlers.onStudy)handlers.onStudy(e.target.value);else el('dataset').dispatchEvent(new Event('change'));};
 el('familyLock').hidden=el('lock').hidden;el('familyLock').onclick=()=>location.reload();
 el('familyPrev').onclick=()=>navigate(step-1);el('familyNext').onclick=()=>navigate((step+1)%4);
 el('family').querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>navigate(Number(b.dataset.step)));
 el('annotationToggle')?.addEventListener('click',()=>{marked=!marked;const y=window.scrollY;draw();window.scrollTo(0,y);});
 el('exploreImages').onclick=()=>handlers.onExplore?handlers.onExplore(study):setFamilyVisible(false);
}
function navigate(n){step=Math.max(0,Math.min(3,n));draw();window.scrollTo(0,0);el('familyHeading').focus({preventScroll:true});}
export function setFamilyVisible(yes){document.body.classList.toggle('family-mode',yes);el('family').hidden=!yes;el('familyReturn').hidden=yes||!study?.familyGuide;window.dispatchEvent(new Event('resize'));if(yes)window.scrollTo(0,0);}
export function showFamily(p){
 if(!el('family')){const section=document.createElement('section');section.id='family';section.hidden=true;section.setAttribute('aria-label','家屬影像解說');document.body.append(section);const b=document.createElement('button');b.id='familyReturn';b.textContent='← 回家屬解說';b.className='quiet';b.hidden=true;b.onclick=()=>setFamilyVisible(true);document.querySelector('.header-actions').prepend(b);}
 study=p;step=0;marked=true;
 if(!p?.familyGuide){setFamilyVisible(false);return;}
 const g=p.familyGuide;if(g.schema!=='family-guide-v1'||!['left','right'].includes(g.side)||!Number.isInteger(g.frame)||!p.framesBase64[g.frame]||!Array.isArray(g.roi)||g.roi.length!==4||g.roi.some(n=>!Number.isFinite(n)||n<0||n>768)||g.steps?.length!==4)throw Error('家屬解說資料不完整');
 draw();setFamilyVisible(true);document.title='一起看懂腦部影像 · Medical 3D';
}

const caseGuideSteps = [
 { key: 'overview', label: '病灶在哪', title: '病灶在什麼位置' },
 { key: 'image', label: '對照 MRI', title: '在 MRI 上找同一處' },
 { key: 'findings', label: '報告重點', title: '報告說了什麼' },
];

export function mountCaseGuide(root, study, options = {}) {
 const guide = study?.familyGuide ?? {};
 const doc = root.ownerDocument;
 const nav = doc.createElement('nav');
 nav.className = 'case-guide-steps';
 nav.setAttribute('aria-label', '家屬解說步驟');
 const panel = doc.createElement('article');
 panel.id = 'spatialGuideStepPanel';
 panel.className = 'case-guide-copy';
 panel.setAttribute('aria-labelledby', 'spatialGuideHeading');
 let markerVisible = true;
 let volumeAvailable = true;
 let overviewFallback;

 function add(parent, tag, className, value) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (typeof value === 'string') node.textContent = value;
  parent.append(node);
  return node;
 }

 function action(parent, id, text, callback, className) {
  const button = add(parent, 'button', className, text);
  button.type = 'button';
  button.id = id;
  button.addEventListener('click', callback);
  return button;
 }

 function requestStep(key) {
  if (options.onStep) options.onStep(key);
  else show(key);
 }

 const stepButtons = caseGuideSteps.map(item => {
  const id = 'spatialGuideStep' + item.key[0].toUpperCase() + item.key.slice(1);
  const button = action(nav, id, item.label, () => requestStep(item.key));
  button.setAttribute('aria-controls', panel.id);
  return button;
 });
 root.replaceChildren(nav, panel);

 function setMarkerVisible(visible) {
  markerVisible = Boolean(visible);
  const button = panel.querySelector('#spatialToggleReadingMarker');
  if (!button) return;
  button.textContent = markerVisible ? '隱藏定位框' : '顯示定位框';
  button.setAttribute('aria-pressed', String(markerVisible));
 }

 function setVolumeAvailable(available) {
  volumeAvailable = Boolean(available);
  if (overviewFallback) overviewFallback.hidden = volumeAvailable;
 }

 function appendFindings() {
  const findings = Array.isArray(guide.findings) ? guide.findings.filter(item => item?.title || item?.text) : [];
  if (findings.length) {
   const list = add(panel, 'div', 'case-guide-findings');
   for (const item of findings) {
    const entry = add(list, 'section', 'case-guide-finding');
    if (item.title) add(entry, 'h3', null, item.title);
    if (item.text) add(entry, 'p', null, item.text);
    if (item.emphasis) add(entry, 'strong', null, item.emphasis);
   }
  }
  const plan = guide.plan;
  if (plan?.title) {
   const box = add(panel, 'section', 'case-guide-plan');
   add(box, 'h3', null, plan.title);
   if (plan.status || plan.text) add(box, 'p', null, plan.status || plan.text);
  }
 }

 function show(key) {
  const index = caseGuideSteps.findIndex(item => item.key === key);
  if (index < 0) return;
  const focusHeading = panel.contains(doc.activeElement);
  const content = guide.steps?.[index] ?? {};
  panel.replaceChildren();
  root.dataset.guideStep = key;
  stepButtons.forEach((button, i) => button.setAttribute('aria-current', i === index ? 'step' : 'false'));

  const heading = add(panel, 'header', 'case-guide-heading');
  const meta = [];
  if (guide.date) meta.push(guide.date);
  if (key !== 'overview' && Number.isInteger(guide.frame) && guide.frame >= 0) {
   meta.push('MRI 原片第 ' + (guide.frame + 1) + ' 張');
  }
  if (meta.length) add(heading, 'p', 'case-guide-meta', meta.join(' · '));
  const title = add(heading, 'h1', null, content.title || caseGuideSteps[index].title);
  title.id = 'spatialGuideHeading';
  title.tabIndex = -1;
  if (key === 'overview' && guide.location && guide.location !== content.title && guide.location !== content.text) {
   add(panel, 'p', 'case-guide-location', guide.location);
  }
  if (content.text) add(panel, 'p', 'case-guide-lead', content.text);
  overviewFallback = null;
  if (key === 'overview') {
   overviewFallback = add(panel, 'p', 'case-guide-note', '此裝置先顯示同一位置的 MRI 原片。');
   overviewFallback.hidden = volumeAvailable;
  }
  if (key === 'image') {
   add(panel, 'p', 'case-guide-note', '虛線框提示這一張的閱讀位置。腫瘤邊界仍需逐張影像核對。');
  }
  if (key === 'findings') appendFindings();

  if (key !== 'overview' && (options.onMarkerToggle || options.onReview)) {
   const tools = add(panel, 'div', 'case-guide-tools');
   if (options.onMarkerToggle) {
    action(tools, 'spatialToggleReadingMarker', '', () => {
     setMarkerVisible(!markerVisible);
     options.onMarkerToggle(markerVisible);
    });
    setMarkerVisible(markerVisible);
   }
   if (options.onReview) {
    action(tools, 'spatialOpenEvidence', '開啟專業核對', () => options.onReview());
   }
  }

  const actions = add(panel, 'div', 'case-guide-actions');
  const previous = caseGuideSteps[index - 1];
  const next = caseGuideSteps[index + 1];
  if (previous) {
   action(actions, 'spatialPreviousGuide', '上一步', () => requestStep(previous.key), 'case-guide-secondary');
  }
  if (next) {
   const nextLabel = next.key === 'image' ? '看這張 MRI' : '看報告重點';
   action(actions, 'spatialNextGuide', nextLabel, () => requestStep(next.key), 'case-guide-primary');
  } else if (options.onFullReport) {
   action(actions, 'spatialFullReport', '看完整解說', () => options.onFullReport(), 'case-guide-primary');
  }
  if (focusHeading) title.focus({ preventScroll: true });
 }

 show('overview');
 return { show, setMarkerVisible, setVolumeAvailable };
}
