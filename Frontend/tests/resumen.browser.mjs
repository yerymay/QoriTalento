// Evidencia visual con API sintética; no representa datos de personas reales.
import {chromium, expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const base=process.argv[2]??'http://127.0.0.1:3009';
const out=new URL('../../.impeccable/review/',import.meta.url);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
const fixture={totals:{jobs:3,published:2,drafts:1,applications:5,pending:2,advances:1},recent_jobs:[
  {id:'1',title:'Diseñador/a de Producto',area:'Producto y Diseño',status:'PUBLISHED',applicant_count:5,published_at:'2026-10-20T14:00:00Z'},
  {id:'2',title:'Desarrollador/a Frontend',area:'Tecnología',status:'PUBLISHED',applicant_count:0,published_at:'2026-10-22T14:00:00Z'},
  {id:'3',title:'Analista de Selección',area:'Personas',status:'DRAFT',applicant_count:0,published_at:null},
]};
let data=structuredClone(fixture), mode='ideal', reads=0, held, meHeld;
const release=()=>{held?.();held=undefined;meHeld?.();meHeld=undefined;};
await page.route('**/api/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace('/api/v1/','');
  const send=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(path==='me'||path==='auth/session/refresh'){
    if(mode==='auth-loading'&&path==='me')await new Promise(resolve=>{meHeld=resolve;});
    return send(200,{user:{id:'1',name:'María Paredes',email:'maria@example.test',role:'RECRUITER',kind:'COMPANY',account_state:'ACTIVE'},expires_at:new Date(Date.now()+1800000).toISOString()});
  }
  if(path==='recruiter/summary'){
    reads++;
    if(mode==='loading')await new Promise(resolve=>{held=resolve;});
    if(mode==='error'||mode==='expired')return send(mode==='error'?503:401,{error:{code:'FIXTURE',message:'Sesión no disponible',request_id:'fixture'}});
    return send(200,data);
  }
  return send(404,{error:{code:'FIXTURE',message:'Ruta no simulada',request_id:'fixture'}});
});
const goto=()=>page.goto(base+'/reclutador/resumen',{waitUntil:'domcontentloaded'});
const loaded=()=>expect(page.locator('[data-summary-content]')).toBeVisible();
const shot=async name=>{
  await page.evaluate(()=>document.fonts.ready);
  await page.addStyleTag({content:'astro-dev-toolbar{display:none!important} *,*::before,*::after{animation:none!important;transition:none!important}'});
  await page.mouse.move(0,0); await page.evaluate(()=>scrollTo(0,0));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Desbordamiento '+name);
  // Chrome en Windows puede omitir la tinta blanca tras alternar temas en una captura fullPage.
  // Una capa sin desplazamiento fuerza el repintado sin alterar el tamaño ni la posición.
  await page.locator('[data-summary-create]').evaluate(e=>{e.style.transform='translateZ(0)';});
  await page.screenshot({fullPage:true});
  await page.waitForTimeout(200);
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',out)),fullPage:true});
};
const theme=async value=>page.evaluate(t=>{localStorage.setItem('qori-theme',t);document.documentElement.classList.toggle('dark',t==='dark');},value);
const contrast=()=>page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const lum=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
  return [...document.querySelectorAll('[data-summary-content] .resumen-muted,[data-summary-content] .resumen-metric-label,[data-summary-content] .ui-badge,[data-summary-content] .resumen-count,[data-summary-create]')].filter(e=>e.getBoundingClientRect().width).map(e=>{
    const chain=[];for(let p=e;p;p=p.parentElement)chain.unshift(p);
    ctx.fillStyle='white';ctx.fillRect(0,0,1,1);
    for(const p of chain){ctx.fillStyle=getComputedStyle(p).backgroundColor;ctx.fillRect(0,0,1,1);}
    const bg=lum([...ctx.getImageData(0,0,1,1).data]);
    ctx.clearRect(0,0,1,1);ctx.fillStyle=getComputedStyle(e).color;ctx.fillRect(0,0,1,1);
    const fg=lum([...ctx.getImageData(0,0,1,1).data]);return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
  });
});
let minContrast=Infinity;
try{
  // El skeleton de la sesión ya adopta la misma forma de la pantalla final.
  mode='auth-loading';await goto();
  await expect(page.locator('[data-loading] .resumen-metric')).toHaveCount(4);
  await expect(page.locator('[data-loading] .resumen-skeleton-row')).toHaveCount(3);
  await expect(page.locator('[data-loading]')).toBeVisible();
  release();mode='ideal';await loaded();
  await expect(page.locator('[data-summary-nav]')).toHaveAttribute('aria-current','page');
  await expect(page.locator('[data-home]')).toHaveAttribute('href','/reclutador/ofertas');
  await expect(page.locator('[data-summary-rows] tr')).toHaveCount(3);
  assert.deepEqual(await page.locator('[data-summary-metric]').allTextContents(),['2','5','2','1']);
  await expect(page.locator('[data-summary-next-link]')).toHaveAttribute('href','/reclutador/resultados');
  await expect(page.locator('[data-recent-title]').first()).toHaveAttribute('href','/reclutador/editar-oferta?id=1');
  await expect(page.locator('[data-recent-applicants]').first()).toHaveAttribute('href','/reclutador/postulantes?job=1');
  await expect(page.locator('[data-recent-date]').last()).toHaveText('Sin publicar');
  assert.equal(reads,1,'Una sola consulta para todos los totales');
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:width===1440?1000:844});
    for(const t of ['light','dark']){
      await theme(t); await goto(); await loaded(); const ratios=await contrast();minContrast=Math.min(minContrast,...ratios);assert(ratios.every(r=>r>=4.5),'Contraste insuficiente');
      await shot('resumen-'+width+'-'+t);
    }
  }
  // Menú completo por teclado y cierre con retorno del foco.
  const trigger=page.locator('[data-summary-rows] [data-ui-menu-trigger]').first();
  await trigger.focus();await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-recent-edit]').first()).toBeFocused();
  await page.keyboard.press('End');await expect(page.locator('[data-recent-review]').first()).toBeFocused();
  await page.keyboard.press('Home');await expect(page.locator('[data-recent-edit]').first()).toBeFocused();
  await page.keyboard.press('Escape');await expect(trigger).toBeFocused();
  await trigger.click();
  const menu=await page.locator('#summary-actions-1').boundingBox();assert(menu.x>=0&&menu.x+menu.width<=390,'Menú dentro del móvil');
  await page.keyboard.press('Escape');
  // Carga del resumen después de la sesión, en ambos temas y tamaños.
  mode='loading';await goto();await expect(page.locator('[data-summary-loading]')).toBeVisible();
  for(const width of [1440,390]){await page.setViewportSize({width,height:width===1440?1000:844});for(const t of ['light','dark']){mode='ideal';release();await loaded();await theme(t);mode='loading';await goto();await expect(page.locator('[data-summary-loading]')).toBeVisible();await shot('resumen-carga-'+width+'-'+t);}}
  mode='ideal';release();await loaded();
  mode='error';await goto();await expect(page.locator('[data-summary-error]')).toBeVisible();await expect(page.locator('[data-summary-content]')).toBeHidden();
  await shot('resumen-error-mobile');mode='ideal';await page.getByRole('button',{name:'Reintentar',exact:true}).click();await loaded();
  data={totals:{jobs:0,published:0,drafts:0,applications:0,pending:0,advances:0},recent_jobs:[]};
  await goto();await loaded();await expect(page.locator('[data-summary-empty]')).toBeVisible();await expect(page.locator('[data-summary-table]')).toBeHidden();await shot('resumen-vacio-mobile');
  data={totals:{jobs:1,published:0,drafts:1,applications:0,pending:0,advances:0},recent_jobs:[{...fixture.recent_jobs[2],area:null}]};
  await goto();await loaded();await expect(page.locator('[data-summary-next-label]')).toHaveText('Por completar');await expect(page.locator('[data-recent-meta]')).toContainText('Área por completar');await shot('resumen-parcial-mobile');
  data={...structuredClone(fixture),totals:{...fixture.totals,pending:0}};await goto();await loaded();await expect(page.locator('[data-summary-next-label]')).toHaveText('Revisión al día');
  data={...structuredClone(fixture),totals:{...fixture.totals,applications:0,pending:0,advances:0}};await goto();await loaded();await expect(page.locator('[data-summary-next-label]')).toHaveText('Sin postulaciones todavía');
  data=structuredClone(fixture);data.recent_jobs[0].title='Especialista en investigación y diseño de experiencias digitales para productos y servicios de reclutamiento';
  data.recent_jobs[0].applicant_count=123456;await goto();await loaded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  // Una respuesta tardía no debe restaurar información tras perder la sesión.
  mode='loading';await goto();await expect(page.locator('[data-summary-loading]')).toBeVisible();
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('qori:session-cleared')));mode='ideal';release();
  await expect(page.locator('[data-summary-content]')).toBeHidden();await expect(page.locator('[data-summary-rows] tr')).toHaveCount(0);await expect(page.locator('[data-summary-create]')).toBeHidden();
  mode='expired';await goto();await expect(page.locator('[data-signin]')).toBeVisible();await expect(page.locator('[data-private]')).toBeHidden();
  await page.emulateMedia({reducedMotion:'reduce'});mode='loading';await goto();await expect(page.locator('[data-summary-loading]')).toBeVisible();
  assert.equal(await page.locator('[data-summary-loading] .ui-skeleton').first().evaluate(e=>getComputedStyle(e).animationName),'none');mode='ideal';release();await loaded();
  assert.deepEqual(errors,[]);
  const result={ok:true,api:'Sintética; no valida conexión MySQL',minContrast,viewports:[1440,390],themes:['light','dark'],states:['ideal','carga de sesión','carga de resumen','vacío','parcial','error y reintento','sesión vencida'],errors};
  await writeFile(new URL('resumen-verificacion.json',out),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{release();await browser.close();}
