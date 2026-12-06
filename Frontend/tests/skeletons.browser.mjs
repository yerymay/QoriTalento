// Estados de carga con API sintética. No consulta ni modifica expedientes reales.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';

const base=process.argv[2]??'http://127.0.0.1:3009';
const out=new URL('../../.impeccable/review/skeletons/',import.meta.url);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[],captures=[],screens=[];
page.on('pageerror',e=>errors.push(e.message));
let role='RECRUITER',holdAuth=true,authRelease,dataReleases=[],mode='error';
const releaseAuth=()=>{authRelease?.();authRelease=undefined;};
const releaseData=()=>{dataReleases.splice(0).forEach(fn=>fn());};
const profile={name:'Valeria Quispe',email:'valeria@example.test',phone:'',location:'Abancay',summary:'Desarrollo de productos digitales.',education:['Ingeniería Informática'],experience:['Desarrollo de aplicaciones web'],skills:['TypeScript'],languages:['Español']};
const record={id:'1',job_id:'10',job_title:'Diseñador/a de Producto',name:'Valeria Quispe',email:'valeria@example.test',status:'PENDING',submitted_at:'2026-12-01T14:00:00Z',process_finished:false,decision:null,allowed_actions:['IN_REVIEW'],results:null};
const application={id:'1',job_id:'10',title:'Diseñador/a de Producto',status:'PENDING',job_status:'PUBLISHED',registered_at:'2026-12-01T14:00:00Z',filename:'CV_Valeria_Quispe.pdf',status_at:'2026-12-01T14:00:00Z',process_finished_at:null,final:false,can_replace_cv:true};
await page.route('**/api/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace('/api/v1/','');
  const send=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(path==='me'||path==='auth/session/refresh'){
    if(path==='me'&&holdAuth)await new Promise(resolve=>{authRelease=resolve;});
    return send(200,{user:{id:'1',name:role==='RECRUITER'?'María Paredes':'Valeria Quispe',email:'cuenta@example.test',phone:null,dni:null,role,kind:role==='RECRUITER'?'COMPANY':null,account_state:'ACTIVE'},expires_at:new Date(Date.now()+1800000).toISOString()});
  }
  if(path==='recruiter/selection/jobs')return send(200,{items:[{id:'10',title:'Diseñador/a de Producto'}]});
  if(mode==='detail'&&path==='recruiter/jobs/10/results')return send(200,{items:[record],total:1,page:1,page_size:20});
  if(mode==='detail'&&path==='candidate/applications/tracking')return send(200,{items:[application],total:1,page:1,page_size:20,checked_at:new Date().toISOString()});
  await new Promise(resolve=>dataReleases.push(resolve));
  if(mode==='success'&&path==='recruiter/jobs/10/applications')return send(200,{items:[{id:'1',name:profile.name,email:profile.email,title:record.job_title,confirmed:true,status:'PENDING',submitted_at:'2026-12-01T14:00:00Z'}],total:1,page:1,page_size:20,job:{id:'10',title:record.job_title},counts:{total:1,confirmed:1,pending:0}});
  if(mode==='success'&&path==='candidate/profile')return send(200,{profile:{id:'1',source_cv_id:'1',confirmed_at:'2026-12-01T14:00:00Z',profile}});
  return send(503,{error:{code:'FIXTURE',message:'No se pudo consultar. Intenta nuevamente.',request_id:'fixture'}});
});
const theme=async t=>{
  await page.emulateMedia({colorScheme:t});
  await page.evaluate(t=>{localStorage.setItem('qori-theme',t);document.documentElement.classList.toggle('dark',t==='dark');},t);
};
const capture=async(name,width,t)=>{
  await page.setViewportSize({width,height:width===1440?1000:844});await theme(t);
  await page.evaluate(()=>document.fonts.ready);
  await page.addStyleTag({content:'astro-dev-toolbar{display:none!important} *,*::before,*::after{animation:none!important;transition:none!important}'});
  await page.evaluate(()=>{scrollTo(0,0);document.querySelectorAll('.ui-button').forEach(e=>{e.style.transform='translateZ(0)';});});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Desbordamiento: '+name+' '+width);
  const filename=`${name}-${width}-${t}.png`;
  await page.screenshot({fullPage:true});
  await page.screenshot({path:fileURLToPath(new URL(filename,out)),fullPage:true});captures.push(filename);
};
const matrix=async name=>{for(const width of [1440,390])for(const t of ['light','dark'])await capture(name,width,t);};
const cases=[
  ['ofertas-reclutador','/reclutador/ofertas','ofertas-propias','[data-job-list-loading]'],
  ['nueva-oferta','/reclutador/nueva-oferta','oferta-nueva',null],
  ['editar-oferta','/reclutador/editar-oferta?id=10','oferta-editar','[data-job-loading]'],
  ['postulantes','/reclutador/postulantes?job=10','postulantes','[data-applicants-loading]'],
  ['cv-reclutador','/reclutador/cv?application=1','cv-reclutador','[data-cv-loading]'],
  ['evaluacion','/reclutador/evaluacion?application=1','evaluacion','[data-evaluation-loading]'],
  ['resultados','/reclutador/resultados?job=10','resultados','[data-results-loading]'],
  ['pruebas-reclutador','/reclutador/examenes','pruebas-propias','[data-ex-loading]'],
  ['editor-prueba','/reclutador/examen?id=1','prueba-editor','[data-ex-loading]'],
  ['ofertas-postulante','/postulante/ofertas','ofertas','[data-job-list-loading]'],
  ['detalle-oferta','/postulante/oferta?id=10','oferta','[data-job-loading]'],
  ['postular','/postulante/postular?id=10','postulacion','[data-app-loading]'],
  ['postulaciones','/postulante/postulaciones','postulaciones','[data-app-loading]'],
  ['cv-postulante','/postulante/cv?application=1','cv-postulante','[data-cv-loading]'],
  ['pruebas-postulante','/postulante/examenes','pruebas','[data-ex-loading]'],
  ['instrucciones-prueba','/postulante/examen?exam=1&application=1','prueba','[data-ex-loading]'],
  ['intento-prueba','/postulante/examen?attempt=1','prueba','[data-ex-loading]'],
  ['perfil-reclutador','/perfil','perfil',null],
  ['perfil-postulante','/perfil','perfil','[data-cv-profile-loading]'],
  ['configuracion','/configuracion','configuracion',null],
  ['configuracion-idioma','/configuracion#idioma','configuracion',null],
  ['configuracion-sonido','/configuracion#sonido','configuracion',null],
  ['configuracion-cuenta','/configuracion#cuenta','configuracion',null],
  ['configuracion-ayuda','/configuracion#ayuda','configuracion',null],
];
try{
  for(const [name,path,variant,loader] of cases){
    role=path.startsWith('/postulante')||name==='perfil-postulante'?'CANDIDATE':'RECRUITER';
    holdAuth=true;mode='error';
    await page.goto(base+path,{waitUntil:'domcontentloaded'});
    // Cambiar solo el hash no recarga el documento; cada caso comprueba también el inicio de sesión.
    if(path.includes('#'))await page.reload({waitUntil:'domcontentloaded'});
    await expect(page.locator(`[data-loading] [data-skeleton-view="${variant}"]`)).toBeVisible();
    const skeleton=page.locator('[data-loading]');
    assert(await skeleton.locator('.ui-skeleton').count()>10,'Forma específica: '+name);
    assert.equal(await skeleton.locator('a,button,input,select,textarea,[tabindex]').count(),0,'Skeleton sin controles interactivos');
    if(variant==='prueba')await expect(skeleton.locator(`[data-skeleton-exam="${name==='intento-prueba'?'attempt':'instructions'}"]`)).toBeVisible();
    await matrix(name);
    holdAuth=false;releaseAuth();await expect(page.locator('[data-private]')).toBeVisible();
    if(loader){
      await expect(page.locator(loader)).toBeVisible();
      await expect(page.locator(loader+' [data-skeleton-view]')).toBeVisible();
      if(name==='perfil-postulante')await matrix('perfil-curricular');
      releaseData();await expect(page.locator(loader)).toBeHidden();
    }
    releaseData();screens.push({name,path,variant,dataLoading:!!loader});
    console.log('Verificado: '+name);
  }
  // Las dos consultas a las que se añadió ciclo de carga también deben cerrar en éxito y reintento.
  for(const [path,loading,retry,values] of [
    ['/reclutador/postulantes?job=10','[data-applicants-loading]','[data-applicants-retry]','[data-applicants-list]'],
    ['/perfil','[data-cv-profile-loading]','[data-cv-profile-retry]','[data-cv-profile-values]'],
  ]){
    role=path==='/perfil'?'CANDIDATE':'RECRUITER';holdAuth=false;mode='error';
    await page.goto(base+path,{waitUntil:'domcontentloaded'});await expect(page.locator(loading)).toBeVisible();releaseData();await expect(page.locator(retry)).toBeVisible();
    mode='success';await page.locator(retry).click();await expect(page.locator(loading)).toBeVisible();releaseData();await expect(page.locator(loading)).toBeHidden();await expect(page.locator(values)).toContainText(profile.name);
    // No restituir datos ni dejar el esqueleto activo tras limpiar sesión durante una consulta.
    mode='error';await page.goto(base+path,{waitUntil:'domcontentloaded'});await expect(page.locator(loading)).toBeVisible();
    await page.evaluate(()=>document.dispatchEvent(new CustomEvent('qori:session-cleared')));releaseData();await expect(page.locator(loading)).toBeHidden();await expect(page.locator(values)).toBeEmpty();
  }
  // Fichas laterales: el encabezado y el botón de cerrar permanecen disponibles durante la consulta.
  for(const [name,path,button,loader,variant] of [
    ['ficha','/reclutador/resultados?job=10','[data-results-rows] button','[data-detail-loading]','ficha'],
    ['historial','/postulante/postulaciones','[data-open="1"]','[data-tracking-detail-loading]','historial'],
  ]){
    role=name==='ficha'?'RECRUITER':'CANDIDATE';mode='detail';holdAuth=false;
    await page.goto(base+path,{waitUntil:'domcontentloaded'});await page.locator(button).first().click();await expect(page.locator(loader+` [data-skeleton-view="${variant}"]`)).toBeVisible();await matrix(name);releaseData();await expect(page.locator(loader)).toBeHidden();screens.push({name,path,variant,dataLoading:true});
  }
  // Sin animación cuando el sistema solicita movimiento reducido; el contenido no depende del pulso.
  mode='error';holdAuth=true;await page.emulateMedia({reducedMotion:'reduce'});await page.goto(base+'/reclutador/ofertas',{waitUntil:'domcontentloaded'});await expect(page.locator('[data-loading]')).toBeVisible();
  assert.equal(await page.locator('[data-loading] .ui-skeleton').first().evaluate(e=>getComputedStyle(e).animationName),'none');
  assert.deepEqual(errors,[]);
  // Hojas de contacto para revisar las cuatro capturas de cada pantalla; los PNG conservan su tamaño original.
  const names=[...new Set(captures.map(s=>s.replace(/-(1440|390)-(light|dark)\.png$/,'')))];
  for(const name of names){
    const tiles=[];let maxHeight=0;
    for(const [i,[width,t]] of [[1440,'light'],[1440,'dark'],[390,'light'],[390,'dark']].entries()){
      const source=fileURLToPath(new URL(`${name}-${width}-${t}.png`,out));
      const {data:buffer,info:meta}=await sharp(source).resize({width:width===1440?600:390}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
      const left=(i%2)*600+(width===390?105:0),top=i<2?36:700;
      tiles.push({input:buffer,raw:{width:meta.width,height:meta.height,channels:meta.channels},left,top});maxHeight=Math.max(maxHeight,top+meta.height);
    }
    const label=Buffer.from(`<svg width="1200" height="36"><rect width="1200" height="36" fill="white"/><text x="16" y="24" font-family="Arial" font-size="18">${name} · 1440 claro / oscuro · 390 claro / oscuro</text></svg>`);
    await sharp({create:{width:1200,height:maxHeight+24,channels:3,background:'#e2e8f0'}}).composite([{input:label,top:0,left:0},...tiles]).png().toFile(fileURLToPath(new URL(`${name}-contacto.png`,out)));
  }
  const html=`<!doctype html><html lang="es"><meta charset="utf-8"><title>Skeletons por vista — Qori Talento</title><style>body{font:16px system-ui;margin:24px;background:#f8fafc;color:#0f172a}section{margin:32px 0}nav{display:flex;flex-wrap:wrap;gap:12px}article{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px}figure{margin:0;min-width:0}img{width:100%;height:500px;object-fit:contain;object-position:top;background:#e2e8f0}a{color:#0369a1}</style><h1>Skeletons adaptados por vista</h1><p>Capturas con API sintética. Cada PNG tiene 1440 o 390 px de ancho; enlaces al archivo completo. Incluye carga de sesión, de contenido, perfil curricular y fichas laterales.</p><nav>${names.map(n=>`<a href="#${n}">${n}</a>`).join('')}</nav>${names.map(n=>`<section id="${n}"><h2>${n}</h2><article>${[1440,390].flatMap(w=>['light','dark'].map(t=>`<figure><figcaption>${w} px · ${t==='light'?'Claro':'Oscuro'}</figcaption><a href="${n}-${w}-${t}.png"><img loading="lazy" src="${n}-${w}-${t}.png" alt="${n}, ${w} px, ${t}"></a></figure>`)).join('')}</article></section>`).join('')}</html>`;
  await writeFile(new URL('index.html',out),html);
  await writeFile(new URL('verificacion.json',out),JSON.stringify({ok:true,screens,captures,errors,source:'API sintética; sin datos personales reales'},null,2));
  console.log(JSON.stringify({ok:true,screens:screens.length,captures:captures.length,errors}));
}finally{releaseAuth();releaseData();await browser.close();}
