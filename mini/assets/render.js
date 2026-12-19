/* Mini Site renderer. No credentials or private control interfaces. */
const Mini=(()=>{
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,d=0)=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(+v)?Number(v).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d}):'Não disponível';
const valid=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(+v);
const safe=u=>{u=String(u||'').trim();return /^(https?:\/\/|mailto:|\/[^/]|media\/|data\/|blob:)/i.test(u)&&!/[\u0000-\u001f]/.test(u)?u:''};
const time=v=>{let d=new Date(v);return Number.isFinite(+d)?d.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'}):'Não disponível'};
const hh=v=>{let d=new Date(v);return Number.isFinite(+d)?d.toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit'}):'Não disponível'};
const logo='<svg class="mark" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2"><circle cx="24" cy="24" r="21" opacity=".45"/><path d="M6 34h36M12 34V24a12 12 0 0124 0v10M24 12v22M24 23l10-10M10 10h5m-2.5-2.5v5M38 5v6m-3-3h6"/><circle cx="24" cy="24" r="2" fill="currentColor"/></svg>';
const placeholder=label=>`<div class="placeholder"><div><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="5" y="7" width="30" height="26" rx="3"/><circle cx="14" cy="15" r="3"/><path d="M6 30l10-10 5 5 5-8 9 13"/></svg><br>${esc(label||'Imagem a inserir')}</div></div>`;
let timer=null, seq=0, allskyTimers=[];
const allskyRaw='https://asotg-allsky.observatoriotresgarcas.workers.dev/image/mini/latest.jpg';
const allskyAnnotated='https://asotg-allsky.observatoriotresgarcas.workers.dev/image/mini/latest_annotated.jpg';
const clamp=(v,lo,hi,fallback)=>v!==''&&v!=null&&Number.isFinite(+v)?Math.min(hi,Math.max(lo,Math.round(+v))):fallback;
// A common 48-track denominator keeps old 12-column layouts exact and supports new 16-column widths.
function cardSpan(b){return b.span16!==undefined&&b.span16!==''?clamp(b.span16,1,16,16)*3:clamp(b.span,1,12,12)*4;}
function tabletSpan(b){const span=cardSpan(b);return (b.span16===undefined||b.span16==='')?[12,16].includes(span)?24:span:span<=15?24:span;}
function startAllsky(b,el,generation,preview){
 const im=el.querySelector('[data-allsky-image]'), status=el.querySelector('[data-allsky-status]');
 let annotated=b.allskyAnnotated===true, request=0;
 const buttons=el.querySelectorAll('[data-allsky-choice]');
 function refresh(){
   if(el.hidden)return;const token=++request, address=annotated?allskyAnnotated:allskyRaw;
   const next=new Image();
   next.onload=()=>{if(generation!==seq||token!==request||!im.isConnected)return;im.src=next.src;im.hidden=false;status.textContent='Imagem recebida às '+hh(new Date());};
   next.onerror=()=>{if(generation!==seq||token!==request||!im.isConnected)return;status.textContent=im.hidden?'Imagem AllSky indisponível. Nova tentativa automática.':'Atualização indisponível. Última imagem mantida.';};
   next.src=address+'?v='+Date.now();
 }
 function select(value){if(annotated!==value&&b.type==='jointsky'){im.hidden=true;status.textContent='Carregando imagem'}annotated=value;buttons.forEach(x=>{const active=(x.dataset.allskyChoice==='annotated')===annotated;x.classList.toggle('active',active);x.setAttribute('aria-pressed',String(active));});refresh();}
 buttons.forEach(x=>x.onclick=()=>select(x.dataset.allskyChoice==='annotated'));
 select(annotated);
 if(!preview)allskyTimers.push(setInterval(refresh,clamp(b.allskyRefreshSeconds,5,3600,60)*1000));
 return select;
}
// Studio: page backgrounds and forced AllSky simulation. Shared public engine, no private interfaces.
let studioSimTimers=[], studioSimLoader=null, studioBackgroundCleanup=null;
function studioClearExtras(){
 studioSimTimers.forEach(clearInterval);studioSimTimers=[];
 if(studioBackgroundCleanup){studioBackgroundCleanup();studioBackgroundCleanup=null;}
}
function studioSimulationEngine(preview){
 if(typeof window.ASOTGLocalSimulation?.create==='function')return Promise.resolve(window.ASOTGLocalSimulation);
 if(studioSimLoader)return studioSimLoader;
 studioSimLoader=new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.async=true;
  script.src=(preview?'https://monolipo.github.io':'')+'/assets/js/allsky-local-sim.js';
  let timeout;const fail=()=>{clearTimeout(timeout);script.remove();reject(Error('Motor público da AllSky não disponível.'));};
  script.onload=()=>{clearTimeout(timeout);if(typeof window.ASOTGLocalSimulation?.create==='function')resolve(window.ASOTGLocalSimulation);else fail();};
  script.onerror=fail;timeout=setTimeout(fail,20000);document.head.append(script);
 }).catch(e=>{studioSimLoader=null;throw e;});return studioSimLoader;
}
function studioInitSimulation(engine,preview){
 if(!preview)return engine.init();
 // The local editor preview is cross-origin. The real site uses the untouched engine.
 // The existing engine creates its image requests synchronously at init() entry.
 const NativeImage=window.Image;
 try{window.Image=function(...args){const im=new NativeImage(...args);im.crossOrigin='anonymous';return im;};return engine.init();}
 finally{window.Image=NativeImage;}
}
function studioStartSimulation(b,el,generation,preview){
 const canvas=el.querySelector('[data-sim-canvas]'),status=el.querySelector('[data-sim-status]'),buttons=el.querySelectorAll('[data-sim-choice]');
 let annotated=b.simAnnotated===true,engine=null,busy=false,hasFrame=false;
 const active=()=>generation===seq&&el.isConnected;
 function show(){
  if(!active()||!hasFrame)return;
  const source=annotated?engine.annotatedCanvas():last.canvas;if(!source)return;
  if(canvas.width!==source.width)canvas.width=source.width;if(canvas.height!==source.height)canvas.height=source.height;
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0);canvas.hidden=false;
 }
 let last=null;
 async function refresh(){
  if(el.hidden||busy||!active())return;busy=true;
  try{
   if(!engine){const api=await studioSimulationEngine(preview);if(!active())return;const next=api.create('mini');await studioInitSimulation(next,preview);if(!active())return;engine=next;}
   last=engine.render(new Date());if(!last?.canvas)throw Error('Quadro simulado não disponível.');hasFrame=true;show();
   status.textContent='SIMULAÇÃO · '+hh(last.utc||new Date())+' · não é imagem de câmera';
  }catch(e){if(active()){status.textContent=hasFrame?'SIMULAÇÃO · atualização indisponível, último quadro mantido.':preview?'SIMULAÇÃO · prévia do motor indisponível. Confira após publicar.':'SIMULAÇÃO · motor ou recursos públicos indisponíveis. Nova tentativa automática.';}}
  finally{busy=false;}
 }
 function select(value,resume=false){annotated=value;buttons.forEach(btn=>{const on=(btn.dataset.simChoice==='annotated')===annotated;btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',String(on));});try{if(resume&&!el.hidden)refresh();else show();}catch(e){status.textContent='SIMULAÇÃO · não foi possível exibir a anotação.';}}
 buttons.forEach(btn=>btn.onclick=()=>select(btn.dataset.simChoice==='annotated'));select(annotated);refresh();
 if(!preview)studioSimTimers.push(setInterval(refresh,clamp(b.simRefreshSeconds,5,3600,60)*1000));
 return select;
}
function studioPageBackground(root,p,resolve){
 const url=safe(resolve(p.backgroundImage));root.classList.remove('studio-page-bg');
 if(!url||!(/^(https?:\/\/|blob:|\/[^/])/i.test(url)))return;
 if(!document.getElementById('studio-page-bg-style')){const style=document.createElement('style');style.id='studio-page-bg-style';style.textContent='.studio-page-bg{position:relative;isolation:isolate;min-height:100vh}.studio-page-bg>.studio-bg-layer{pointer-events:none;z-index:-1;background-repeat:no-repeat}';document.head.append(style);}
 root.classList.add('studio-page-bg');const layer=document.createElement('div');layer.className='studio-bg-layer';layer.setAttribute('aria-hidden','true');
 const fixed=p.backgroundAttachment!=='scroll', fit=['cover','contain','width','original','scale'].includes(p.backgroundFit)?p.backgroundFit:'cover';
 const positions=['left top','center top','right top','left center','center center','right center','left bottom','center bottom','right bottom'];
 const position=positions.includes(p.backgroundPosition)?p.backgroundPosition:'center top';
 Object.assign(layer.style,{position:fixed?'fixed':'absolute',inset:'0',opacity:String(clamp(p.backgroundOpacity,0,100,35)/100),backgroundPosition:position,backgroundSize:fit==='width'?'100% auto':fit==='original'?'auto':fit==='scale'?'auto':fit});
 layer.style.backgroundImage='url('+JSON.stringify(url)+')';root.prepend(layer);
 // Scrolling cover/contain is based on the viewport, not the full document height.
 let iw=0,ih=0,dead=false;const probe=new Image();
 function size(){if(dead||!iw||!ih)return;const w=document.documentElement.clientWidth,h=window.innerHeight;let factor=1;
  if(fit==='cover')factor=Math.max(w/iw,h/ih);else if(fit==='contain')factor=Math.min(w/iw,h/ih);else if(fit==='width')factor=w/iw;else if(fit==='scale')factor=clamp(p.backgroundScale,10,300,100)/100;
  if(!fixed||fit==='scale')layer.style.backgroundSize=Math.round(iw*factor)+'px '+Math.round(ih*factor)+'px';
  if(!fixed&&p.backgroundExtend===true)root.style.minHeight=Math.max(h,Math.ceil(ih*factor))+'px';
 }
 const oldMin=root.style.minHeight;
 probe.onload=()=>{iw=probe.naturalWidth;ih=probe.naturalHeight;size();};probe.src=url;window.addEventListener('resize',size);
 studioBackgroundCleanup=()=>{dead=true;probe.onload=null;window.removeEventListener('resize',size);root.style.minHeight=oldMin;root.classList.remove('studio-page-bg');layer.remove();};
}
// Site Studio • albums, navigation and joint camera
function matrixChoices(n){
 const list=[];
 for(let c=1;c<=Math.min(n,4);c++){
  const r=Math.ceil(n/c);
  if(r>6||n<c+r-1)continue;
  list.push(c+'x'+r);
  if(r>=3 && r<6 && n===c*r && c>1 && n>=c+r)list.push(c+'x'+(r+1));
 }
 return list;
}
function bestGrid(n){
 const rank=value=>{const [x,y]=value.split('x').map(Number);return (x*y-n)*5+Math.abs(x-y)+(x<y ? 0.5 : 0)};
 return matrixChoices(n).sort((a,b)=>rank(a)-rank(b))[0];
}
function photosOf(b){return [b,...(b.extraPhotos||[])].filter(item=>item.image).slice(0,24)}
function albumHTML(b,resolve){
 const items=photosOf(b),n=items.length,expand=b.expandPhoto??(b.type==='photo');
 if(!n)return b.imageSlot?placeholder(b.placeholder):'';
 const mode=n===1?'single':['mosaic','carousel','cover','strip'].includes(b.albumMode)?b.albumMode:'manual';
 const height=clamp(b.imageHeight,0,1000,0),width=clamp(b.imageWidth,20,100,100);
 const align=b.imageAlign==='center'?'center':b.imageAlign==='right'?'flex-end':'flex-start';
 const fit=b.fit==='contain'?'contain':'cover';
 const opts=matrixChoices(n),grid=opts.includes(b.photoGrid)?b.photoGrid:bestGrid(n);
 const [cols,rows]=grid.split('x').map(Number);
 const figure=(item,i,extra='')=>{
  const path=safe(resolve(item.image)),alt=item.alt||item.caption||b.title||'Foto '+(i+1);
  let im=path?`<img class="media" src="${esc(path)}" alt="${esc(alt)}" loading="lazy" style="height:${height?height+'px':'auto'};object-fit:${fit}" ${expand?'data-lightbox="1" tabindex="0" role="button"':''}>`:placeholder('Imagem indisponível');
  return `<figure data-slide="${i}" ${extra}>${im}${n>1&&item.caption?`<figcaption class="caption">${esc(item.caption)}</figcaption>`:''}</figure>`;
 };
 let body='';
 if(mode==='mosaic'){
  let i=0;
  for(let row=0;row<rows;row++){
   const count=row===0?cols:Math.ceil((n-i)/(rows-row));
   for(let j=0;j<count;j++,i++)body+=figure(items[i],i,`style="grid-column:${cols-count+1+2*j} / span 2"`);
  }
 }else{
  body=items.map((item,i)=>figure(item,i,i&&mode!=='strip'?'hidden':'')).join('');
  if(n>1){
   body+=`<div class="album-bar"><button type="button" data-step="-1" aria-label="Foto anterior">‹</button><span data-number>1 / ${n}</span><button type="button" data-step="1" aria-label="Próxima foto">›</button>${mode==='carousel'?'<button type="button" data-play>Pausar</button>':''}</div>`;
   if(mode==='cover')body+='<div class="album-strip">'+items.map((item,i)=>`<button type="button" data-thumb="${i}" aria-label="Mostrar foto ${i+1}" aria-pressed="${i===0}"><img loading="lazy" src="${esc(safe(resolve(item.image)))}" alt=""></button>`).join('')+'</div>';
  }
 }
 if(mode==='strip'){const pos=body.indexOf('<div class="album-bar">');body='<div class="album-track">'+body.slice(0,pos)+'</div>'+body.slice(pos)}
 return `<div class="album ${mode}" data-album="${mode}" style="width:${width}%;align-self:${align};--tiles:${cols*2}">${body}</div>`;
}
function swipe(node,fn){
 let start;
 node.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null},{passive:true});
 node.addEventListener('touchend',e=>{if(!start)return;let x=e.changedTouches[0].clientX-start.clientX,y=e.changedTouches[0].clientY-start.clientY;start=null;if(Math.abs(x)>55&&Math.abs(x)>Math.abs(y)*1.6)fn(x<0?1:-1)},{passive:true});
}
function bindAlbums(root,pg,resolve){
 const d=root.querySelector('#lightbox'),large=d.querySelector('img'),info=d.querySelector('.caption');
 let move=()=>{},opener=null;
 d.querySelector('[data-close]').onclick=()=>d.close();
 d.querySelectorAll('[data-step]').forEach(btn=>btn.onclick=()=>move(+btn.dataset.step));
 d.onkeydown=e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}};
 d.onclose=()=>{large.removeAttribute('src');opener?.focus({preventScroll:true})};
 swipe(large,n=>move(n));
 root.querySelectorAll('[data-album]').forEach(album=>{
  const b=pg.blocks.find(x=>x.id===album.closest('article').dataset.id),items=photosOf(b),n=items.length;
  const slides=[...album.querySelectorAll('figure')],thumbs=album.querySelectorAll('[data-thumb]'),counter=album.querySelector('[data-number]');
  const play=album.querySelector('[data-play]'),mosaic=album.dataset.album==='mosaic';
  let i=0,paused=!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function jump(k){
   i=(k+n)%n;
   if(album.dataset.album==='strip'){
    const track=album.querySelector('.album-track');track.scrollTo({left:slides[i].offsetLeft-slides[0].offsetLeft,behavior:paused?'instant':'smooth'});
   }else if(!mosaic)slides.forEach((s,j)=>s.hidden=j!==i);
   thumbs.forEach((t,j)=>t.setAttribute('aria-pressed',String(i===j)));
   if(counter)counter.textContent=(i+1)+' / '+n;
  }
  function open(k,im){
   opener=im;
   move=step=>{
    k=(k+n+step)%n;jump(k);const item=items[k];
    large.hidden=false;large.alt=item.alt||item.caption||b.title||'Imagem ampliada';
    info.textContent=(n>1?(k+1)+' / '+n+'  ·  ':'')+(item.caption||item.alt||b.title||'');
    large.onerror=()=>{if(d.open){large.hidden=true;info.textContent='Imagem indisponível. '+info.textContent}};
    large.src=safe(resolve(item.image));
   };
   d.querySelectorAll('[data-step]').forEach(btn=>btn.hidden=n===1);move(0);d.showModal();
  }
  slides.forEach((slide,j)=>{
   const im=slide.querySelector('img');if(!im)return;
   im.onerror=()=>{im.hidden=true;if(!slide.querySelector('.unavailable')){const label=document.createElement('div');label.className='unavailable';label.textContent='Imagem indisponível';slide.prepend(label)}};
   if(im.dataset.lightbox){im.onclick=()=>open(j,im);im.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(j,im)}}}
  });
  if(mosaic||n===1)return;
  album.querySelectorAll('[data-step]').forEach(btn=>btn.onclick=()=>jump(i+Number(btn.dataset.step)));
  thumbs.forEach((btn,j)=>btn.onclick=()=>jump(j));
  if(album.dataset.album==='strip'){
   const track=album.querySelector('.album-track');
   track.onscroll=()=>{let best=Infinity;slides.forEach((s,j)=>{let delta=Math.abs(s.offsetLeft-slides[0].offsetLeft-track.scrollLeft);if(delta<best){best=delta;i=j}});counter.textContent=(i+1)+' / '+n};
  }else slides.forEach(s=>swipe(s,k=>jump(i+k)));
  if(play){
   const paint=()=>play.textContent=paused?'Reproduzir':'Pausar';paint();
   play.onclick=()=>{paused=!paused;paint()};
   studioSimTimers.push(setInterval(()=>{if(!paused&&!d.open&&!document.hidden&&album.isConnected&&album.getClientRects().length&&!album.matches(':hover'))jump(i+1)},clamp(b.slideSeconds,2,120,5)*1000));
  }
 });
}
function pageCategories(cfg,id){return id==='galeria'?cfg.categories:cfg.pages[id]?.categories||[]}
function isGallery(cfg,id){return cfg.pages[id]?.filters??(id==='galeria')}
function isWeatherPage(p,id){return p.showWeather==='yes'||id==='dashboard'||p.blocks.some(b=>!b.hidden&&['metric','satellite','metar','ephemeris'].includes(b.type))}
function menuHTML(cfg,page,href){
 const link=(id,text,suffix='')=>`<a data-nav="${esc(id)}" href="${esc(href(id)+suffix)}">${esc(text)}</a>`;
 return Object.entries(cfg.pages).filter(([,p])=>!p.hideNav).map(([id,p])=>{
  const entries=[];
  if(isGallery(cfg,id)&&p.categoryMenu!==false)for(const c of pageCategories(cfg,id))entries.push(link(id,c,'?categoria='+encodeURIComponent(c)));
  for(const item of p.submenus||[]){
   if(item.kind==='url'){
    if(safe(item.url))entries.push(`<a href="${esc(safe(item.url))}">${esc(item.label||item.url)}</a>`);
   }else if(item.kind==='section'){
    const b=p.blocks.find(b=>b.id===item.target&&!b.hidden);
    if(b)entries.push(link(id,item.label||b.title||'Seção','#bloco-'+encodeURIComponent(b.id)));
   }else if(Object.hasOwn(cfg.pages,item.target))entries.push(link(item.target,item.label||cfg.pages[item.target].nav));
  }
  const main=`<a data-nav="${esc(id)}" href="${esc(href(id))}" class="${id===page?'active':''}" ${id===page?'aria-current="page"':''}>${esc(p.nav)}</a>`;
  return entries.length?`<div class="nav-group">${main}<button type="button" aria-expanded="false" aria-label="Submenu de ${esc(p.nav)}">▾</button><div class="sub-list" hidden>${entries.join('')}</div></div>`:main;
 }).join('');
}
function bindMenus(root,options){
 const groups=[...root.querySelectorAll('.nav-group')];
 function set(open){
  for(const g of groups){const list=g.querySelector('.sub-list');list.hidden=g!==open;g.querySelector('button').setAttribute('aria-expanded',String(g===open));
   if(!list.hidden){list.style.left='0px';const rect=list.getBoundingClientRect();list.style.left=Math.min(0,window.innerWidth-rect.right-10)+'px'}
  }
 }
 groups.forEach(g=>{
  const btn=g.querySelector('button');
  g.onpointerenter=e=>{if(e.pointerType==='mouse')set(g)};
  g.onpointerleave=e=>{if(e.pointerType==='mouse'&&!g.contains(document.activeElement))set(null)};
  btn.onclick=()=>set(btn.getAttribute('aria-expanded')==='true'?null:g);
  g.onfocusout=e=>{if(!g.contains(e.relatedTarget))set(null)};
  g.onkeydown=e=>{if(e.key==='Escape'){set(null);btn.focus()}if(e.key==='ArrowDown'){e.preventDefault();set(g);g.querySelector('.sub-list a')?.focus()}};
 });
 root.onpointerdown=e=>{if(!e.target.closest('.nav-group'))set(null)};
 const filters=[...root.querySelectorAll('[data-filter]')];
 function filter(value){
  if(!filters.some(btn=>btn.dataset.filter===value))value='';
  filters.forEach(btn=>{btn.classList.toggle('active',btn.dataset.filter===value);btn.setAttribute('aria-pressed',String(btn.dataset.filter===value))});
  root.querySelectorAll('[data-category]').forEach(x=>x.hidden=!!value&&x.dataset.category!==value);
 }
 filters.forEach(btn=>btn.onclick=()=>{
  filter(btn.dataset.filter);
  if(!options.preview){let url=new URL(location.href);url.hash='';if(btn.dataset.filter)url.searchParams.set('categoria',btn.dataset.filter);else url.searchParams.delete('categoria');window.history.replaceState(null,'',url)}
 });
 const url=new URL(options.destination||location.href,document.baseURI);
 filter(url.searchParams.get('categoria')||'');
 if(url.hash.startsWith('#bloco-')){try{const id=decodeURIComponent(url.hash.slice(1));requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({behavior:'instant'}))}catch{}}
}
function historyLength(cfg,b){return clamp(b?.historyHours,1,72,clamp(cfg.dashboard.historyHours,1,72,12))}
function combinedSky(b,title){
 const modes=[['raw','Imagem original'],['annotated','Imagem anotada'],['sim','Imagem simulada'],['simAnnotated','Imagem simulada anotada']];
 const height=clamp(b.height,100,2500,820);
 return `${title}${b.text?`<p>${esc(b.text)}</p>`:''}<div class="allsky-controls">${modes.map(([key,label])=>`<button type="button" data-joint="${key}">${label}</button>`).join('')}</div><div data-real-box><img class="allsky-image" data-allsky-image hidden alt="AllSky real" style="max-height:${height}px"><div class="metric-meta" data-allsky-status aria-live="polite">Carregando imagem</div></div><div data-sim-box hidden><canvas data-sim-canvas hidden aria-label="Céu simulado" style="width:100%;max-height:${height}px;object-fit:contain"></canvas><div class="metric-meta" data-sim-status aria-live="polite">SIMULAÇÃO · carregando</div></div><div class="links"><a class="link" href="${esc(safe(b.url)||'/allsky_mini.html')}" target="_blank" rel="noopener">Abrir AllSky em tela inteira</a></div>`;
}
function startJoint(b,el,generation,preview){
 const real=el.querySelector('[data-real-box]'),sim=el.querySelector('[data-sim-box]'),buttons=[...el.querySelectorAll('[data-joint]')];
 let current='',camera,engine;
 function select(mode){
  if(current===mode)return;current=mode;
  const simulated=mode==='sim'||mode==='simAnnotated', annotated=mode==='annotated'||mode==='simAnnotated';
  buttons.forEach(btn=>{const on=btn.dataset.joint===mode;btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',String(on))});
  real.hidden=simulated;sim.hidden=!simulated;
  if(simulated){
   if(!engine)engine=studioStartSimulation({...b,simAnnotated:annotated},sim,generation,preview);
   else engine(annotated,true);
  }else{
   if(!camera)camera=startAllsky({...b,allskyAnnotated:annotated},real,generation,preview);
   else camera(annotated);
  }
 }
 buttons.forEach(btn=>btn.onclick=()=>select(btn.dataset.joint));
 select(buttons.some(btn=>btn.dataset.joint===b.initialSky)?b.initialSky:b.allskyAnnotated?'annotated':'raw');
}

function render(cfg,page,options={}){
 studioClearExtras();
 clearInterval(timer);allskyTimers.forEach(clearInterval);allskyTimers=[];const generation=++seq;const root=options.root||document.getElementById('app'); const p=cfg.pages[page]||cfg.pages.home; const base=options.base||'/mini/';const preview=!!options.preview;const resolve=u=>options.resolve?options.resolve(u):u?.startsWith('media/')||u?.startsWith('data/')?base+u:u;
 metricChartObservers.forEach(x=>x.disconnect());metricChartObservers=[];
 if(!preview&&!['home','equipamentos','galeria','eventos','dashboard','equipe','contato'].includes(page))document.title=p.nav+' | '+cfg.brand;
 const categories=pageCategories(cfg,page),gallery=isGallery(cfg,page),hasWeather=isWeatherPage(p,page);
 const theme={...cfg.theme,...Object.fromEntries(Object.entries(p.theme||{}).filter(([k,v])=>v!==''&&v!==null))}; const vars={bg:'bg',panel:'panel',text:'text',muted:'muted',accent:'accent',line:'line',font:'font',size:'size',radius:'radius',max:'max'};for(const [k,v] of Object.entries(vars)){if(theme[k]!==undefined)document.documentElement.style.setProperty('--'+v,theme[k]+(['size','radius','max'].includes(k)?'px':''));}
 for(const key of ['sectionTitle','pageTitle']){const v=theme[key];if(/^#[a-f0-9]{6}$/i.test(v))document.documentElement.style.setProperty('--'+key,v);else document.documentElement.style.removeProperty('--'+key)}
 const href=id=>base+(id==='home'?'':id+'/');const links=b=>(b.links||[]).map(l=>safe(l.url)?`<a class="link" href="${esc(safe(l.url))}" ${/^https?:/.test(l.url)?'target="_blank" rel="noopener noreferrer"':''}>${esc(l.label||'Saiba mais')}</a>`:'').join('');
 function image(b){return albumHTML(b,resolve)}
 function card(b){if(b.hidden)return '';let style=`--span: ${cardSpan(b)};--tablet-span: ${tabletSpan(b)};`+(['background','color','textAlign','fontFamily','fontSize','minHeight'].map(k=>b[k]?`${({background:'background',color:'--card-color',textAlign:'text-align',fontFamily:'font-family',fontSize:'font-size',minHeight:'min-height'})[k]}:${String(b[k]).replace(/[;{}]/g,'')}${['fontSize','minHeight'].includes(k)?'px':''};`:'').join(''));let content='';let title=b.title?`<${b.type==='section'?'h2':'h3'} style="${b.titleSize?'font-size:'+Number(b.titleSize)+'px':''}">${esc(b.title)}</${b.type==='section'?'h2':'h3'}>`:'';
 if(b.type==='jointsky')content=combinedSky(b,title);
 else if(b.type==='simallsky')content=`${title}${b.text?`<p>${esc(b.text)}</p>`:''}<div class="allsky-controls"><button type="button" data-sim-choice="raw">Imagem original</button><button type="button" data-sim-choice="annotated">Imagem anotada</button></div><canvas data-sim-canvas hidden aria-label="AllSky simulada" style="width:100%;height:auto;max-height:${clamp(b.simHeight,100,2500,820)}px;object-fit:contain;align-self:center;border-radius:10px;background:var(--bg)"></canvas><div class="metric-meta" data-sim-status aria-live="polite">SIMULAÇÃO · carregando motor público</div>`;
 else if(b.type==='metric')content=`${title}<div class="metric-value" data-value>Indisponível</div><div class="metric-meta" data-meta>Aguardando dados</div><div data-chart></div>`;
 else if(b.type==='allsky')content=`${title}<p>${esc(b.text)}</p>${b.allskyMode==='image'?`<div class="allsky-controls"><button type="button" data-allsky-choice="raw">Imagem original</button><button type="button" data-allsky-choice="annotated">Imagem anotada</button></div><img class="allsky-image" data-allsky-image hidden alt="AllSky do Miniobservatório" style="max-height:${Math.max(100,+b.height||820)}px"><div class="metric-meta" data-allsky-status aria-live="polite">Carregando imagem</div>`:preview?placeholder('AllSky incorporada na publicação'):`<iframe class="frame" title="AllSky Mini" src="${esc(safe(b.url)||'/allsky_mini.html')}" height="${Math.max(300,+b.height||780)}" loading="lazy" allow="fullscreen" allowfullscreen></iframe>`}<div class="links"><a class="link" href="${esc(safe(b.url)||'/allsky_mini.html')}" target="_blank" rel="noopener">Abrir AllSky em tela inteira</a></div>`;
 else if(b.type==='satellite')content=`${title}<div data-satellite>${placeholder('Aguardando animação GOES-19')}</div><div class="metric-meta" data-meta>NOAA ABI canal 13</div><p>${esc(!b.url&&cfg.dashboard.satelliteMarkerColor&&cfg.dashboard.satelliteMarkerColor.toLowerCase()!=='#ff2929'?String(b.text||'').replace('Ponto vermelho: Miniobservatório.','Marcador: Miniobservatório.'):b.text)}</p><div class="links">${links(b)}</div>`;
 else if(b.type==='ephemeris'||b.type==='metar')content=`${title}<div data-readings>${placeholder('Aguardando dados')}</div><div class="metric-meta" data-meta></div><div class="links">${links(b)}</div>`;
 else if(b.type==='embed')content=`${title}${preview?placeholder('Conteúdo incorporado'):safe(b.url)?`<iframe class="frame" title="${esc(b.title)}" src="${esc(safe(b.url))}" height="${Math.max(100,+b.height||400)}" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>`:''}<p>${esc(b.text)}</p>`;
 else{let im=image(b);content=`${b.tag?`<div class="tag">${esc(b.tag)}</div>`:''}${b.imagePosition==='top'?im:''}${title}${b.imagePosition!=='top'&&b.imagePosition!=='bottom'?im:''}${b.text?`<p>${esc(b.text)}</p>`:''}${b.imagePosition==='bottom'?im:''}${photosOf(b).length<=1&&b.caption?`<div class="caption">${esc(b.caption)}</div>`:''}${links(b)?`<div class="links">${links(b)}</div>`:''}`;}
 return `<article id="bloco-${esc(b.id)}" class="block ${b.type==='section'?'section':''}" data-id="${esc(b.id)}" data-category="${esc(b.category||'')}" style="${esc(style)}">${content}</article>`;}
 root.innerHTML=`<header class="top"><div class="shell"><a class="brand" href="${href('home')}">${safe(resolve(cfg.brandImage))?`<img class="mark custom-mark" src="${esc(safe(resolve(cfg.brandImage)))}" alt="" style="width:${clamp(cfg.brandSize,16,200,42)}px;height:${clamp(cfg.brandSize,16,200,42)}px">`:logo.replace('class="mark"','class="mark" style="width:'+clamp(cfg.brandSize,16,200,42)+'px;height:'+clamp(cfg.brandSize,16,200,42)+'px"')}<span>${esc(cfg.brand)}<small>${esc(cfg.brandSub)}</small></span></a><nav aria-label="Navegação">${menuHTML(cfg,page,href)}</nav></div></header><main class="shell"><div class="heading"><div class="eyebrow">${esc(p.kicker||cfg.brandSub)}</div><h1>${esc(p.title)}</h1><p>${esc(p.intro)}</p></div>${gallery?`<div class="gallery-filter"><button class="active" data-filter="">Todas</button>${categories.map(c=>`<button data-filter="${esc(c)}">${esc(c)}</button>`).join('')}</div>`:''}${hasWeather&&p.showWeather!=='no'?`<div class="dashbar"><span id="dashStatus">${preview?'Prévia de layout. Dados externos não consultados.':'Carregando fontes públicas. Horário de Brasília.'}</span><button class="refresh" id="refreshWeather" ${preview?'disabled':''}>Atualizar dados</button></div>`:''}<div class="grid">${p.blocks.map(card).join('')}</div></main><footer class="footer"><div class="shell"><span>${esc(cfg.footer)}</span><span><a href="https://monolipo.github.io/">AstroTed</a> · <a href="https://www.gov.br/inpe/">INPE</a></span></div></footer><dialog id="lightbox" aria-label="Fotos ampliadas"><div class="dialog-bar"><button type="button" data-step="-1" aria-label="Anterior">‹</button><button data-close autofocus>Fechar</button><button type="button" data-step="1" aria-label="Próxima">›</button></div><img alt="Imagem ampliada"><div class="caption"></div></dialog>`;
 studioPageBackground(root,p,resolve);
 for(const b of p.blocks)if(b.type==='simallsky'&&!b.hidden){const el=[...root.querySelectorAll('[data-id]')].find(x=>x.dataset.id===b.id);if(el)studioStartSimulation(b,el,generation,preview);}
 root.style.setProperty('--studio-header',root.querySelector('.top').offsetHeight+'px');
 bindMenus(root,options);bindAlbums(root,p,resolve);
 for(const b of p.blocks)if(b.type==='jointsky'&&!b.hidden){const el=[...root.querySelectorAll('[data-id]')].find(x=>x.dataset.id===b.id);if(el)startJoint(b,el,generation,preview)}
 for(const b of p.blocks)if(b.type==='allsky'&&b.allskyMode==='image'&&!b.hidden){const el=[...root.querySelectorAll('[data-id]')].find(x=>x.dataset.id===b.id);if(el)startAllsky(b,el,generation,preview);}
 if(preview){root.querySelectorAll('a').forEach(a=>a.onclick=e=>{e.preventDefault();if(a.dataset.nav)window.parent.postMessage({action:'studio-page',id:a.dataset.nav,href:a.href},'*')});
 root.querySelectorAll('.block[data-id]').forEach(card=>{card.style.cursor='pointer';card.addEventListener('click',e=>{if(!e.target.closest('button,a,img[data-lightbox]'))window.parent.postMessage({action:'studio-card',id:card.dataset.id},'*')})});
 if(hasWeather)previewMetricCharts(cfg,p,root);return;}
 if(hasWeather){let busy=false;const update=async()=>{if(busy)return;busy=true;try{await weather(cfg,p,root,generation)}finally{busy=false}};root.querySelector('#refreshWeather')?.addEventListener('click',update);update();timer=setInterval(update,Math.max(60,+cfg.dashboard.refreshSeconds||300)*1000);}
}
const fields=['temperature_2m','relative_humidity_2m','dew_point_2m','wind_speed_10m','wind_direction_10m','wind_gusts_10m','pressure_msl','precipitation','rain','shortwave_radiation','uv_index','weather_code'];
const metarKeys={temperature_2m:'temperature',relative_humidity_2m:'humidity',dew_point_2m:'dewpoint',wind_speed_10m:'wind',wind_direction_10m:'direction',wind_gusts_10m:'gust',pressure_msl:'pressure'};
function chart(series,color,unit,direction=false){let a=series.filter(x=>valid(x[1]));if(a.length<2)return '<div class="metric-meta">Histórico insuficiente</div>';const w=320,h=130,left=42,right=10,top=12,bottom=23;let lo=direction?0:Math.min(...a.map(x=>+x[1])),hi=direction?360:Math.max(...a.map(x=>+x[1]));if(lo===hi){lo-=1;hi+=1}const t0=+new Date(series[0][0]),t1=+new Date(series.at(-1)[0]);if(!Number.isFinite(t0)||t1<=t0)return '';let x=t=>left+(+new Date(t)-t0)/(t1-t0)*(w-left-right),y=v=>top+(hi-v)/(hi-lo)*(h-top-bottom);let path='',prev=null;for(const [t,v] of series){if(!valid(v)){prev=null;continue}path+=(prev!==null&&!(direction&&Math.abs(v-prev)>180)?' L':' M')+x(t).toFixed(1)+' '+y(+v).toFixed(1);prev=+v}let ticks=[hi,(lo+hi)/2,lo].map(v=>`<line x1="${left}" x2="${w-right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="2" y="${y(v)+3}">${esc(num(v,Math.abs(hi-lo)<5?1:0))}</text>`).join('');return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Histórico ${esc(unit)}">${ticks}<path d="${path}" fill="none" stroke="${esc(color||'var(--accent)')}" stroke-width="2"/>${a.map(([t,v])=>`<circle cx="${x(t)}" cy="${y(+v)}" r="3" fill="${esc(color||'var(--accent)')}"><title>${esc(time(t))}: ${esc(num(v,1))} ${esc(unit)}</title></circle>`).join('')}<text x="${left}" y="${h-3}">${hh(series[0][0])}</text><text x="${w-right}" text-anchor="end" y="${h-3}">${hh(series.at(-1)[0])}</text></svg>`;}
let metricChartObservers=[];
function metricChartCustom(b){return [b.chartWidth,b.chartHeight].some(v=>v!==undefined&&v!==null&&v!=='')||['interval','count'].includes(b.chartTickMode);}
function metricChartOptions(b){return {width:clamp(b.chartWidth,25,100,100),height:clamp(b.chartHeight,80,800,130),mode:b.chartTickMode||'ends',minutes:clamp(b.chartTickMinutes,15,720,60),count:clamp(b.chartTickCount,2,49,7)};}
function metricTicks(t0,t1,o){
 if(o.mode==='count')return Array.from({length:o.count},(_,i)=>t0+(t1-t0)*i/(o.count-1));
 if(o.mode!=='interval')return [t0,t1];
 const step=o.minutes*60000;
 // Align the interval with the local clock, not the first measurement.
 const zone=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',timeZoneName:'shortOffset'}).formatToParts(new Date(t0)).find(p=>p.type==='timeZoneName')?.value||'GMT';
 const z=zone.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);const offset=z?(z[1]==='-'?-1:1)*(+z[2]*60+(+z[3]||0))*60000:0;
 const ticks=[];for(let t=Math.ceil((t0+offset)/step)*step-offset;t<=t1;t+=step)ticks.push(t);return ticks.length?ticks:[t0,t1];
}
function sizedMetricChart(series,color,unit,direction,o,width){
 const a=series.filter(x=>valid(x[1]));if(a.length<2)return '<div class="metric-meta">Histórico insuficiente</div>';
 const t0=+new Date(series[0][0]),t1=+new Date(series.at(-1)[0]);if(!Number.isFinite(t0)||t1<=t0)return '';
 const w=Math.max(60,Math.round(width)),h=o.height,left=Math.min(42,Math.floor(w*.30)),right=Math.min(23,Math.floor(w*.16)),top=12;
 const xt=metricTicks(t0,t1,o),available=w-left-right,spacing=xt.length>1?available/(xt.length-1):available;
 const rotate=spacing<36&&h>=105,bottom=rotate?48:24;
 const x=t=>left+(+new Date(t)-t0)/(t1-t0)*available;
 let lo=direction?0:Math.min(...a.map(x=>+x[1])),hi=direction?360:Math.max(...a.map(x=>+x[1]));if(lo===hi){lo-=1;hi+=1}
 const y=v=>top+(hi-v)/(hi-lo)*(h-top-bottom),base=h-bottom;
 let path='',prev=null;for(const [t,v] of series){if(!valid(v)){prev=null;continue}path+=(prev!==null&&!(direction&&Math.abs(v-prev)>180)?' L':' M')+x(t).toFixed(1)+' '+y(+v).toFixed(1);prev=+v}
 const yt=[hi,(lo+hi)/2,lo].map(v=>`<line x1="${left}" x2="${w-right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="2" y="${y(v)+3}">${esc(num(v,Math.abs(hi-lo)<5?1:0))}</text>`).join('');
 // Keep every requested tick mark. Skip only overlapping text labels on small screens.
 let lastLabel=-Infinity;const minSpacing=rotate?13:36;
 const labels=xt.map(t=>{const px=x(t),label=hh(t),show=px-lastLabel>=minSpacing;if(show)lastLabel=px;return `<line x1="${px}" x2="${px}" y1="${base}" y2="${base+4}" stroke="var(--muted)"><title>${esc(label)}</title></line>${show?(rotate?`<text x="${px}" y="${base+7}" text-anchor="end" transform="rotate(-60 ${px} ${base+7})">${esc(label)}</text>`:`<text x="${px}" y="${base+16}" text-anchor="middle">${esc(label)}</text>`):''}`;}).join('');
 return `<svg class="chart" style="height:${h}px" viewBox="0 0 ${w} ${h}" role="img" aria-label="Histórico ${esc(unit)}">${yt}<path d="${path}" fill="none" stroke="${esc(color||'var(--accent)')}" stroke-width="2"/>${a.map(([t,v])=>`<circle cx="${x(t)}" cy="${y(+v)}" r="3" fill="${esc(color||'var(--accent)')}"><title>${esc(time(t))}: ${esc(num(v,1))} ${esc(unit)}</title></circle>`).join('')}${labels}</svg>`;
}
function renderMetricChart(box,series,b){
 if(box._metricObserver){box._metricObserver.disconnect();metricChartObservers=metricChartObservers.filter(x=>x!==box._metricObserver);box._metricObserver=null;}
 box.style.width='';box.style.alignSelf='';
 if(b.chart===false){box.innerHTML='';return;}
 const direction=b.metric==='wind_direction_10m';
 if(!metricChartCustom(b)){box.innerHTML=chart(series,b.chartColor,b.unit,direction);return;}
 const o=metricChartOptions(b);box.style.width=o.width+'%';box.style.alignSelf='center';
 let previous=-1;const draw=()=>{let width=box.clientWidth||320;if(width===previous)return;previous=width;box.innerHTML=sizedMetricChart(series,b.chartColor,b.unit,direction,o,width);};draw();
 if(typeof ResizeObserver!=='undefined'){const observer=new ResizeObserver(draw);observer.observe(box);box._metricObserver=observer;metricChartObservers.push(observer);}
}
function previewMetricCharts(cfg,p,root){
 const sample=n=>{const end=Date.UTC(2026,0,1,15);const series=Array.from({length:n+1},(_,i)=>[new Date(end-(n-i)*3600000).toISOString(),20+4*Math.sin(i*.6)+2*Math.cos(i*.9)]);return series};
 for(const b of p.blocks){if(b.type!=='metric'||b.chart===false)continue;const el=[...root.querySelectorAll('[data-id]')].find(x=>x.dataset.id===b.id);if(!el)continue;el.querySelector('[data-meta]').textContent='Prévia do gráfico · '+historyLength(cfg,b)+' h · dados ilustrativos';renderMetricChart(el.querySelector('[data-chart]'),sample(historyLength(cfg,b)),b);}
}
async function getJSON(url){const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}
function markerSettingsChanged(d,s){
 const color=(v,f)=>/^#[0-9a-f]{6}$/i.test(v||'')?v.toLowerCase():f;
 const text=v=>String(v??'MINI').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,80);
 const font=v=>['original','sans','sans-bold','serif','mono'].includes(v)?v:'original';
 const desired=[color(d.satelliteMarkerColor,'#ff2929'),d.satelliteLabelShow!==false,text(d.satelliteLabelText),color(d.satelliteLabelColor,'#ff5757'),font(d.satelliteLabelFont),clamp(d.satelliteLabelSize,8,80,10)];
 const previous=[color(s?.marker_color,'#ff2929'),s?.label_show!==false,text(s?.label_text),color(s?.label_color,'#ff5757'),font(s?.label_font),clamp(s?.label_size,8,80,10)];
 return desired.some((v,i)=>v!==previous[i]);
}
async function weather(cfg,p,root,generation){const d=cfg.dashboard, now=Date.now(), hours=Math.max(historyLength(cfg),...p.blocks.filter(b=>b.type==='metric'&&!b.hidden).map(b=>historyLength(cfg,b))), start=now-hours*3600000, live=String(d.liveBase||'').replace(/\/$/,'');const stamp='?v='+Math.floor(now/60000);const url=new URL('https://api.open-meteo.com/v1/forecast');url.search=new URLSearchParams({latitude:d.latitude,longitude:d.longitude,timezone:'GMT',timeformat:'unixtime',past_days:Math.ceil(hours/24),forecast_days:2,current:fields.filter(x=>!['shortwave_radiation','uv_index'].includes(x)).join(','),hourly:fields.join(','),daily:'sunrise,sunset',wind_speed_unit:'kmh'}).toString();let [model,station,astro,sat]=await Promise.allSettled([getJSON(url),getJSON(live+'/metar.json'+stamp),getJSON(live+'/astro.json'+stamp),getJSON(live+'/satellite.json'+stamp)]);if(generation!==seq)return;let m=model.value,s=station.value, ast=astro.value, st=sat.value, rows=(s?.observations||[]).filter(x=>+new Date(x.time)>=start&&+new Date(x.time)<=now).sort((a,b)=>+new Date(a.time)-+new Date(b.time));let latest=rows.at(-1), fresh=latest&&now-+new Date(latest.time)<3*3600000;const modelSeries=k=>(m?.hourly?.time||[]).map((t,i)=>[new Date(t*1000).toISOString(),m.hourly[k]?.[i]]).filter(x=>+new Date(x[0])>=start&&+new Date(x[0])<=now);const read=(label,value)=>`<div class="reading"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`;for(const b of p.blocks){const el=[...root.querySelectorAll('[data-id]')].find(x=>x.dataset.id===b.id);if(!el)continue;const meta=el.querySelector('[data-meta]');if(b.type==='metric'){const hours=historyLength(cfg,b),cutoff=now-hours*3600000;let k=b.metric, mk=metarKeys[k], use=!!((d.preferMetar||b.source==='station')&&b.source!=='model'&&mk&&fresh&&valid(latest[mk])), series=use?rows.map(r=>[r.time,r[mk]]):modelSeries(k);series=series.filter(x=>+new Date(x[0])>=cutoff);let v=use?latest[mk]:m?.current?.[k];let t=use?latest.time:m?.current?.time?new Date(m.current.time*1000).toISOString():null;if(!use&&(k==='precipitation'||k==='rain')){v=null;t=null;}if(!use&&!valid(v)){const last=series.filter(x=>valid(x[1])).at(-1);if(last){[t,v]=last;}}let source=use?'METAR SBSJ':'Open-Meteo · modelo';if(b.source==='station'&&!use){v=null;series=[];source='METAR SBSJ · sem dado recente';}el.querySelector('[data-value]').innerHTML=valid(v)?`${esc(num(v,+b.decimals||0))} <small>${esc(b.unit||'')}</small>`:'Indisponível';meta.textContent=source+(valid(v)&&t?' · '+time(t):'')+((k==='precipitation'||k==='rain')?' · acumulado horário estimado':'')+(b.chart!==false?' · últimas '+hours+' h':'');
 if(series.length&&b.chart!==false){
  const first=series.find(x=>valid(x[1]));
  if(!first||+new Date(first[0])-cutoff>5400000)meta.textContent+=' · histórico parcial';
  if(+new Date(series[0][0])>cutoff)series.unshift([new Date(cutoff).toISOString(),null]);
  if(+new Date(series.at(-1)[0])<now)series.push([new Date(now).toISOString(),null]);
 }
 renderMetricChart(el.querySelector('[data-chart]'),series,b);}
 else if(b.type==='metar'){let cloud=(latest?.clouds||[]).map(x=>`${x.cover||''}${valid(x.base)?' '+x.base+' ft':''}`).join(', ');el.querySelector('[data-readings]').innerHTML=latest?`<div class="readings">${read('Estação','SBSJ')}${read('Tempo presente',latest.weather||'Não reportado')}${read('Nuvens',cloud||'Não reportado')}${read('Visibilidade',latest.visibility||'Não reportada')}</div><p style="font-family:monospace;overflow-wrap:anywhere">${esc(latest.raw||'')}</p>`:placeholder('METAR indisponível. Ative a atualização automática.');meta.textContent=latest?'Observação '+time(latest.time)+(fresh?'':' · desatualizada'):'Fonte NOAA Aviation Weather';}
 else if(b.type==='ephemeris'){let date=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());let day=ast?.days?.find(x=>x.date===date);let sr=day?.sunrise,ss=day?.sunset;if(!day&&m?.daily){let ix=m.daily.sunrise.findIndex(t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t*1000))===date);if(ix>=0){sr=new Date(m.daily.sunrise[ix]*1000).toISOString();ss=new Date(m.daily.sunset[ix]*1000).toISOString();}}el.querySelector('[data-readings]').innerHTML=`<div class="readings">${read('Nascer do Sol',sr?hh(sr):'Indisponível')}${read('Pôr do Sol',ss?hh(ss):'Indisponível')}${read('Nascer da Lua',day?.moonrise?hh(day.moonrise):'Não disponível no dia')}${read('Pôr da Lua',day?.moonset?hh(day.moonset):'Não disponível no dia')}${read('Iluminação lunar',valid(day?.moonPhase)?num(day.moonPhase,0)+'%':'Indisponível')}</div>`;meta.textContent=(day?'PyEphem · efemérides calculadas':'Open-Meteo · Sol. Lua requer atualização automática')+' · '+date;}
 else if(b.type==='satellite'){let box=el.querySelector('[data-satellite]');let imageUrl=b.url|| (st?.latest?live+'/goes.gif':'');if(safe(imageUrl)){let im=new Image();im.className='media';im.alt='GOES-19 infravermelho, posição do Mini indicada pelo marcador';im.src=imageUrl+(imageUrl.includes('?')?'&':'?')+'v='+encodeURIComponent(st?.generated||st?.latest||Math.floor(now/60000));im.onerror=()=>box.innerHTML=placeholder('Animação indisponível');box.replaceChildren(im);}meta.textContent=st?.latest?'NOAA GOES-19 · última cena '+time(st.latest)+(now-+new Date(st.latest)>3*3600000?' · desatualizada':''):'Aguardando atualização automática NOAA';if(!b.url&&st?.settings){meta.textContent+=' · '+st.settings.minutes+' min'+(st.settings.diameter_km?' · '+st.settings.diameter_km+' km':'')+(st.settings.borders?(st.borders_rendered?' · limites IBGE':' · limites IBGE indisponíveis'):'');const d=cfg.dashboard;meta.textContent+=' · '+(st.settings.width||720)+' × '+(st.settings.height||450)+' px';if((st.settings.width||720)!==clamp(d.satelliteWidth,320,1920,720)||(st.settings.height||450)!==clamp(d.satelliteHeight,180,1080,450)||st.settings.minutes!==clamp(d.satelliteMinutes,10,180,60)||st.settings.diameter_km!==clamp(d.satelliteDiameterKm,0,5000,0)||st.settings.borders!==(d.satelliteBorders===true)||(d.satelliteBorders&&st.settings.border_color!==(d.satelliteBorderColor||'#ffff00'))||st.settings.frame_ms!==clamp(d.satelliteFrameMs,100,3000,450))meta.textContent+=' · aguardando nova configuração';}if(!b.url&&st?.latest&&markerSettingsChanged(cfg.dashboard,st.settings)&&!meta.textContent.includes('aguardando nova configuração'))meta.textContent+=' · aguardando nova configuração';}}
 if(root.querySelector('#dashStatus'))root.querySelector('#dashStatus').textContent=`${fresh?'METAR disponível':'METAR indisponível ou antigo'} · ${m?'Modelo disponível':'Modelo indisponível'} · consulta ${time(new Date())}`;
}
return {render,esc,chart,pageCategories,isGallery,photosOf,matrixChoices,bestGrid,safe};})();
