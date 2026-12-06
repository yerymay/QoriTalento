// Lista del reclutador con API sintética: no escribe en la base de datos.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const base=process.argv[2]??'http://127.0.0.1:3009',out=new URL('../../.impeccable/review/pruebas-tecnicas/',import.meta.url);
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:1440,height:1000}});
let empty=false,fail=false,large=false,hold=false,release,expired=false;
const errors=[],writes=[],captures=[];page.on('pageerror',error=>errors.push(error.message));
const titles=['Fundamentos de JavaScript','Competencias para proyectos digitales','Resolución de problemas con TypeScript','Diseño de interfaces accesibles','Calidad y pruebas de software','Desarrollo de componentes con React','Comunicación y análisis de requisitos','Integración de servicios web','Evaluación técnica de desarrollo frontend'];
const jobs=['Desarrollador/a Frontend','Asistente de Producto Digital','Desarrollador/a Web','Diseñador/a de Interfaces','Analista de Calidad Web'];
const data=()=>Array.from({length:large?23:9},(_,i)=>({id:String(i+1),job_id:String(i%5+7),job_title:jobs[i%5],title:titles[i%9],time_limit_seconds:(i%3+2)*900,version_number:i%2+1,status:i%4===1?'DRAFT':'PUBLISHED'}));
await page.route('**/api/v1/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname.replace('/api/v1/','');
  const send=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(route.request().method()!=='GET'&&path.startsWith('recruiter/'))writes.push(path);
  if(path==='me'||path==='auth/session/refresh')return send(expired?401:200,expired?{error:{code:'UNAUTHENTICATED',message:'Tu sesión terminó.',request_id:'fixture'}}:{user:{id:'1',name:'María Paredes',email:'maria@example.test',role:'RECRUITER',kind:'COMPANY',account_state:'ACTIVE'},expires_at:new Date(Date.now()+1800000).toISOString()});
  if(path==='recruiter/exams'){
    if(hold)await new Promise(resolve=>release=resolve);
    if(fail)return send(503,{error:{code:'SERVICE_UNAVAILABLE',message:'Servicio no disponible.',request_id:'fixture'}});
    return send(200,{items:empty?[]:data().filter(item=>!url.searchParams.get('job_id')||item.job_id===url.searchParams.get('job_id'))});
  }
  return send(404,{error:{code:'NOT_FOUND',message:'Ruta no simulada.',request_id:'fixture'}});
});
const go=async(query='')=>{await page.goto(base+'/reclutador/examenes'+query);await expect(page.locator('[data-ex-content] .exam-list-view')).toBeVisible();};
const rows=page.locator('[data-exam-rows] tr');
async function shot(name){await page.evaluate(()=>document.fonts.ready);await page.addStyleTag({content:'astro-dev-toolbar{display:none!important}'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:fileURLToPath(new URL(name+'.png',out)),fullPage:true,animations:'disabled'});captures.push(name+'.png');}
async function contrast(){
  return page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');
    const lum=c=>{const v=c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];};
    const samples=[...document.querySelectorAll('.exam-list-muted,.exam-list-job,.exam-list-table .ui-badge,.exam-list-status button,.exam-list-table [data-exam-link]')].filter(el=>el.getBoundingClientRect().width&&el.getBoundingClientRect().height).map(el=>{
      ctx.clearRect(0,0,1,1);ctx.fillStyle='white';ctx.fillRect(0,0,1,1);const parents=[];for(let p=el;p;p=p.parentElement)parents.unshift(p);for(const p of parents){ctx.fillStyle=getComputedStyle(p).backgroundColor;ctx.fillRect(0,0,1,1);}const bg=lum([...ctx.getImageData(0,0,1,1).data]);ctx.clearRect(0,0,1,1);ctx.fillStyle=getComputedStyle(el).color;ctx.fillRect(0,0,1,1);const fg=lum([...ctx.getImageData(0,0,1,1).data]);return {text:el.textContent.trim().slice(0,50),ratio:(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)};
    });return {min:Math.min(...samples.map(s=>s.ratio)),failures:samples.filter(s=>s.ratio<4.5)};
  });
}
try{
  await go();await expect(rows).toHaveCount(9);await expect(page.locator('[data-ex-list-create]')).toBeVisible();await expect(page.locator('[data-exam-prev]')).toBeDisabled();await expect(page.locator('[data-exam-next]')).toBeDisabled();
  let minContrast=Infinity;
  for(const width of [1440,390])for(const theme of ['light','dark']){await page.setViewportSize({width,height:width===1440?1000:844});await page.evaluate(t=>document.documentElement.classList.toggle('dark',t==='dark'),theme);const check=await contrast();assert.deepEqual(check.failures,[]);minContrast=Math.min(minContrast,check.min);if(width===390)assert(await rows.first().evaluate(row=>row.querySelector('th').getBoundingClientRect().width>row.getBoundingClientRect().width*.8),'El título usa todo el ancho móvil');await shot(`pruebas-${width}-${theme}`);}
  await page.setViewportSize({width:1440,height:1000});await page.locator('[data-exam-state="DRAFT"]').click();await expect(rows).toHaveCount(2);await expect(page.locator('[data-exam-state="DRAFT"]')).toHaveAttribute('aria-pressed','true');await expect(rows.first().getByRole('link',{name:/Continuar edición de/})).toHaveAttribute('href','/reclutador/examen?id=2');
  await page.locator('[data-exam-search]').fill('sin coincidencias');await expect(page.locator('[data-exam-no-matches]')).toBeVisible();await shot('sin-coincidencias');await page.locator('[data-exam-reset]').click();await expect(rows).toHaveCount(9);
  await page.locator('[data-exam-search]').fill('evaluacion tecnica');await expect(rows).toHaveCount(1);await expect(page.locator('[data-exam-search]')).toBeFocused();await page.reload();await expect(rows).toHaveCount(1);await expect(page.locator('[data-exam-search]')).toHaveValue('evaluacion tecnica');
  large=true;await go();await expect(rows).toHaveCount(10);await page.locator('[data-exam-next]').click();await expect(page.locator('[data-exam-page]')).toHaveText('Página 2 de 3');await page.goBack();await expect(page.locator('[data-exam-page]')).toHaveText('Página 1 de 3');await page.goForward();await expect(page.locator('[data-exam-page]')).toHaveText('Página 2 de 3');await page.reload();await expect(page.locator('[data-exam-page]')).toHaveText('Página 2 de 3');
  await page.locator('[data-exam-next]').click();await expect(rows).toHaveCount(3);await expect(page.locator('[data-exam-next]')).toBeDisabled();
  await page.locator('[data-exam-order]').selectOption('duration');await expect(page.locator('[data-exam-page]')).toHaveText('Página 1 de 3');await expect(rows.first()).toContainText('30 min');
  await go('?job=7');await expect(page.locator('[data-exam-job-context]')).toBeVisible();await expect(page.locator('[data-ex-list-create]')).toHaveAttribute('href','/reclutador/examen?job=7');
  empty=true;await go();await expect(page.locator('[data-ex-empty]')).toBeVisible();await expect(page.locator('[data-ex-list-create]')).toBeHidden();await expect(page.getByRole('link',{name:'Crear prueba',exact:true})).toHaveCount(1);await shot('vacio');empty=false;
  fail=true;await page.reload();await expect(page.locator('[data-ex-notice]')).toBeVisible();await shot('error');fail=false;await page.locator('[data-ex-retry]').click();await expect(rows).toHaveCount(10);
  hold=true;release=undefined;await page.reload();await expect(page.locator('[data-ex-loading]')).toBeVisible();await expect.poll(()=>typeof release).toBe('function');await shot('carga');await page.evaluate(()=>document.dispatchEvent(new CustomEvent('qori:session-cleared')));hold=false;release();await expect(page.locator('[data-ex-content]')).toBeEmpty();await expect(page.locator('[data-ex-list-create]')).toBeHidden();
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);await writeFile(new URL('verificacion.json',out),JSON.stringify({ok:true,captures,minContrast,checks:['Búsqueda y estado','Orden y paginación local','Historial y recarga','Oferta asociada','Enlaces de edición/publicación','Vacío y error/reintento','Skeleton y respuesta tardía','1440/390 claro/oscuro','Sin mutaciones']},null,2));console.log(JSON.stringify({ok:true,minContrast,captures:captures.length}));
}finally{await browser.close();}
