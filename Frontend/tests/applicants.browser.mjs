// Regresión de currículums con 1000 postulaciones sintéticas; no consulta la base real.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const base=process.argv[2]??'http://127.0.0.1:3010';
const out=new URL('../../.impeccable/review/postulantes/',import.meta.url);await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
const errors=[],queries=[],captures=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',dialog=>dialog.accept());
const names=['Valeria Paredes','Diego Huamán','Camila Torres','Lucía Flores','Mateo Vargas','Daniela Salas','Andrés Rojas','Gabriela Castro','Luis Ramos','Fernanda Medina','Renato Chávez','Rosa Pérez','José Gutiérrez','Elena López','Carlos Sánchez','Patricia Díaz','Miguel Cárdenas','Paola Aguilar','Víctor Espinoza','Mariana Valdez'];
const states=['IN_REVIEW','PENDING','SHORTLISTED','ADVANCES','NOT_ADVANCES'];
const data=Array.from({length:1000},(_,i)=>({id:String(i+1),name:i<20?names[i]:`${names[i%20]} ${['Quispe','Mendoza','García','Palomino','Navarro'][Math.floor(i/20)%5]}`,email:`perfil${i+1}@correo.example.test`,title:'Desarrollador/a Frontend',confirmed:i%10!==1,status:states[i%5],submitted_at:new Date(Date.UTC(2026,11,6,15)-i*3600000).toISOString()}));
const profileFor=item=>({name:item.name,email:item.email,phone:'',location:'Abancay, Apurímac',summary:'Desarrollo interfaces web accesibles y documento componentes para equipos de producto.',education:['Ingeniería de Sistemas · Universidad Nacional Micaela Bastidas de Apurímac'],experience:['Desarrolladora frontend · Andes Digital\n2022 – Actualidad\nImplementación de formularios, consumo de API y pruebas de componentes.'],skills:['JavaScript','React','HTML','CSS','Git','Accesibilidad'],languages:['Español','Inglés intermedio']});
const notes=new Map([['1',[{id:'1',body:'Contrastar en entrevista la participación personal en los proyectos descritos.',created_at:'2026-12-05T16:00:00Z'}]]]);
let failList=false,failDetail=false,failNotes=false,failSave=false,empty=false,holdList=false,holdDetail=false,releaseList,releaseDetail;
await page.route('**/api/v1/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname.replace('/api/v1/',''),method=route.request().method();
  const send=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  const error=(message)=>send(503,{error:{code:'SERVICE_UNAVAILABLE',message,request_id:'fixture'}});
  if(path==='me'||path==='auth/session/refresh')return send(200,{user:{id:'1',name:'María Paredes',email:'maria@example.test',role:'RECRUITER',kind:'COMPANY',account_state:'ACTIVE',phone:null,dni:null},expires_at:new Date(Date.now()+1800000).toISOString()});
  if(path==='auth/logout')return route.fulfill({status:204});
  if(path==='recruiter/jobs/34/applications'){
    const query=Object.fromEntries(url.searchParams);queries.push(query);
    if(holdList)await new Promise(resolve=>{releaseList=resolve;});
    if(failList)return error('No pudimos consultar los postulantes. Vuelve a intentar.');
    let filtered=empty?[]:data.filter(item=>(!query.search||`${item.name} ${item.email}`.toLowerCase().includes(query.search.toLowerCase()))&&(!query.confirmation||item.confirmed===(query.confirmation==='confirmed'))&&(!query.status||item.status===query.status));
    filtered=[...filtered].sort((a,b)=>(query.sort==='name'?a.name.localeCompare(b.name):a.submitted_at.localeCompare(b.submitted_at))*(query.direction==='asc'?1:-1));
    const n=Number(query.page??1);return send(200,{items:filtered.slice((n-1)*20,n*20),total:filtered.length,page:n,page_size:20,job:{id:'34',title:'Desarrollador/a Frontend'},counts:empty?{total:0,confirmed:0,pending:0}:{total:1000,confirmed:900,pending:100}});
  }
  const match=path.match(/^recruiter\/applications\/(\d+)\/(cv-extraction|notes|cv\/10)$/);
  const evaluation=path.match(/^recruiter\/applications\/(\d+)\/evaluation$/);
  if(evaluation)return send(200,{application_id:evaluation[1],job_id:'34',job_title:'Desarrollador/a Frontend',candidate_name:'Valeria Paredes',confirmed:true,requirement_count:1,profile_max:100,evaluation:null,stale:false,profile_points:0,exam_points:null,total:null,pending:[],exam_count:0,grades:[]});
  if(match){const item=data.find(item=>item.id===match[1]);assert(item);
    if(match[2]==='cv-extraction'){
      if(holdDetail)await new Promise(resolve=>{releaseDetail=resolve;});if(failDetail)return error('No pudimos abrir el documento.');
      return send(200,{application_id:item.id,title:item.title,status:item.status,document:item.id==='3'?null:{id:'10',filename:'CV_'+item.name.replaceAll(' ','_')+'.pdf'},extraction:null,confirmed:item.confirmed?{id:item.id,source_cv_id:'10',confirmed_at:'2026-12-01T12:00:00Z',profile:profileFor(item)}:null,current_profile_id:null,can_confirm:false});
    }
    if(match[2]==='notes'){if(method==='POST'){if(failSave)return error('No se pudo guardar la nota.');const current=notes.get(item.id)??[];current.unshift({id:String(Date.now()),body:route.request().postDataJSON().body,created_at:new Date().toISOString()});notes.set(item.id,current);}else if(failNotes)return error('No se pudieron cargar las notas.');return send(method==='POST'?201:200,{items:notes.get(item.id)??[]});}
    if(match[2]==='cv/10')return route.fulfill({status:200,contentType:'application/pdf',body:Buffer.from('%PDF-1.4\n% Documento sintético')});
  }
  return send(404,{error:{code:'NOT_FOUND',message:'Ruta no prevista en la prueba.',request_id:'fixture'}});
});
const go=async(query='')=>{await page.goto(base+'/reclutador/postulantes?job=34'+query,{waitUntil:'domcontentloaded'});await expect(page.locator('[data-private]')).toBeVisible();};
const ready=async()=>{await expect(page.locator('[data-applicants-list] > li')).toHaveCount(20);await expect(page.locator('[data-applicants-loading]')).toBeHidden();};
async function shot(name,width,theme){await page.setViewportSize({width,height:width===1440?1000:844});await page.evaluate(theme=>{localStorage.setItem('qori-theme',theme);document.documentElement.classList.toggle('dark',theme==='dark');},theme);await page.evaluate(()=>document.fonts.ready);await page.addStyleTag({content:'astro-dev-toolbar{display:none!important}'});await page.evaluate(()=>scrollTo(0,0));assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Desbordamiento: '+name);const file=`${name}-${width}-${theme}.png`;await page.screenshot({path:fileURLToPath(new URL(file,out)),fullPage:true});captures.push(file);}
try{
  await go();await ready();await expect(page.locator('[data-applicant-profile]')).toContainText('JavaScript');
  await expect(page.locator('[data-applicants-range]')).toHaveText('1–20 de 1,000');assert.equal(await page.locator('[data-applicants-list] > li').count(),20);
  for(const width of [1440,390])for(const theme of ['light','dark']){await page.setViewportSize({width,height:width===1440?1000:844});await go();await ready();if(width===1440)await expect(page.locator('[data-applicant-profile]')).toContainText('React');await shot('listado',width,theme);if(width===390){await page.getByRole('button',{name:'Ver perfil de Valeria Paredes',exact:true}).click();await expect(page.locator('[data-applicant-profile]')).toContainText('JavaScript');await shot('perfil',width,theme);await page.getByRole('button',{name:'Cerrar perfil y volver a la lista'}).click();await expect(page.locator('[data-applicants-list-panel]')).toBeVisible();}}
  await page.setViewportSize({width:1440,height:1000});await go();await ready();await page.getByRole('button',{name:'Página siguiente'}).click();await expect(page.locator('[data-applicants-range]')).toHaveText('21–40 de 1,000');assert.equal(new URL(page.url()).searchParams.get('page'),'2');await page.reload();await ready();await expect(page.locator('[data-applicants-page]')).toHaveText('Página 2 de 50');
  await page.goBack();await expect(page.locator('[data-applicants-page]')).toHaveText('Página 1 de 50');await page.goForward();await expect(page.locator('[data-applicants-page]')).toHaveText('Página 2 de 50');
  await expect(page.locator('[data-applicant-evaluate]')).toHaveAttribute('href',/return_to=/);
  const origin=new URL(page.url()).pathname+new URL(page.url()).search;
  await page.locator('[data-applicant-evaluate]').click();await expect(page.locator('[data-evaluation-back]')).toHaveAttribute('href',origin);
  await expect(page.locator('[data-navigation-parent]')).toHaveAttribute('href',origin);
  await page.locator('[data-evaluation-back]').click();await ready();await expect(page.locator('[data-applicants-page]')).toHaveText('Página 2 de 50');
  await page.locator('[data-applicant-full-review]').click();await expect(page.locator('[data-cv-back]')).toHaveAttribute('href',origin);await page.locator('[data-cv-back]').click();await ready();await expect(page.locator('[data-applicants-page]')).toHaveText('Página 2 de 50');
  await page.goto(base+'/reclutador/evaluacion?application=1&return_to='+encodeURIComponent('https://example.test/'));await expect(page.locator('[data-evaluation-back]')).toHaveAttribute('href','/reclutador/postulantes?job=34');
  await page.goto(base+origin);await ready();
  await page.getByLabel('Buscar postulante').fill('Valeria Paredes');await expect.poll(()=>queries.at(-1)?.search).toBe('Valeria Paredes');await expect(page.locator('[data-applicants-page]')).not.toHaveText('Página 2 de 50');
  await page.getByLabel('Buscar postulante').fill('Sin coincidencias');await expect(page.locator('[data-applicants-empty]')).toBeVisible();await shot('sin-coincidencias',1440,'light');await page.getByRole('button',{name:'Limpiar filtros'}).click();await ready();
  await page.getByLabel('Perfil curricular',{exact:true}).selectOption('pending');await expect(page.locator('[data-applicants-range]')).toHaveText('1–20 de 100');await expect(page.locator('[data-applicant-unconfirmed]')).toBeVisible();await shot('por-confirmar',1440,'light');
  await page.getByLabel('Estado del proceso').selectOption('PENDING');await expect.poll(()=>queries.at(-1)?.status).toBe('PENDING');await page.getByLabel('Ordenar postulantes').selectOption('name:asc');await expect.poll(()=>queries.at(-1)?.sort).toBe('name');assert.equal(queries.at(-1).direction,'asc');
  await go();await ready();await page.getByRole('tab',{name:'Resumen',exact:true}).focus();await page.keyboard.press('ArrowRight');await expect(page.getByRole('tab',{name:'PDF original',exact:true})).toBeFocused();await expect(page.locator('[data-applicant-pdf]')).toHaveAttribute('src','/api/v1/recruiter/applications/1/cv/10');await page.keyboard.press('End');await expect(page.getByRole('tab',{name:'Notas',exact:true})).toBeFocused();await expect(page.locator('[data-applicant-notes]')).toContainText('Contrastar en entrevista');
  await page.getByLabel('Nueva observación').fill('Revisar accesibilidad y decisiones de componentes.');
  await page.getByRole('button',{name:'Ver perfil de Diego Huamán',exact:true}).click();await page.getByRole('tab',{name:'Notas',exact:true}).click();await expect(page.getByLabel('Nueva observación')).toHaveValue('');
  await page.getByRole('button',{name:'Ver perfil de Valeria Paredes',exact:true}).click();await page.getByRole('tab',{name:'Notas',exact:true}).click();await expect(page.getByLabel('Nueva observación')).toHaveValue('Revisar accesibilidad y decisiones de componentes.');failSave=true;await page.getByRole('button',{name:'Guardar nota',exact:true}).click();await expect(page.locator('[data-applicant-notes-error]')).toContainText('se conserva');await expect(page.getByLabel('Nueva observación')).not.toHaveValue('');failSave=false;await page.getByRole('button',{name:'Guardar nota',exact:true}).click();await expect(page.getByLabel('Nueva observación')).toHaveValue('');await expect(page.locator('[data-applicant-notes]')).toContainText('Revisar accesibilidad');await shot('notas',1440,'dark');
  failNotes=true;await page.getByRole('button',{name:'Ver perfil de Diego Huamán',exact:true}).click();await page.getByRole('tab',{name:'Notas',exact:true}).click();await expect(page.locator('[data-applicant-notes-error]')).toBeVisible();failNotes=false;await page.getByRole('button',{name:'Volver a cargar notas'}).click();await expect(page.locator('[data-applicant-notes-empty]')).toBeVisible();
  await page.getByRole('button',{name:'Ver perfil de Camila Torres',exact:true}).click();await page.getByRole('tab',{name:'PDF original',exact:true}).click();await expect(page.locator('[data-applicant-no-pdf]')).toBeVisible();await expect(page.locator('[data-applicant-pdf]')).toBeHidden();
  failDetail=true;await page.getByRole('button',{name:'Ver perfil de Valeria Paredes',exact:true}).click();await expect(page.locator('[data-applicant-detail-error]')).toBeVisible();failDetail=false;await page.getByRole('button',{name:'Reintentar revisión'}).click();await expect(page.locator('[data-applicant-profile]')).toContainText('React');
  for(const width of [1440,390])for(const theme of ['light','dark']){holdList=true;releaseList=undefined;await page.setViewportSize({width,height:1000});await go();await expect.poll(()=>typeof releaseList).toBe('function');await expect(page.locator('[data-applicants-loading]')).toBeVisible();assert.equal(await page.locator('[data-applicants-loading]').locator('button,input,a,select').count(),0);await shot('carga',width,theme);holdList=false;releaseList();await ready();}
  failList=true;await go();await expect(page.locator('[data-applicants-error]')).toBeVisible();await shot('error',390,'light');failList=false;await page.getByRole('button',{name:'Reintentar',exact:true}).click();await ready();
  empty=true;await go();await expect(page.locator('[data-applicants-empty]')).toBeVisible();await expect(page.locator('[data-applicants-empty-title]')).toHaveText('No hay postulaciones todavía');await expect(page.locator('[data-applicants-job]')).toHaveText('Desarrollador/a Frontend');await shot('vacio',1440,'dark');empty=false;
  // Una respuesta tardía no puede reconstruir el listado después de limpiar la sesión.
  holdList=true;releaseList=undefined;await go();await expect.poll(()=>typeof releaseList).toBe('function');await page.evaluate(()=>document.dispatchEvent(new CustomEvent('qori:session-cleared')));holdList=false;releaseList();await expect(page.locator('[data-applicants-list]')).toBeEmpty();await expect(page.locator('[data-applicants-loading]')).toBeHidden();
  // Lo mismo para datos privados de una ficha, incluido el iframe.
  holdDetail=true;releaseDetail=undefined;await page.setViewportSize({width:1440,height:1000});await go();await expect.poll(()=>typeof releaseDetail).toBe('function');await page.evaluate(()=>document.dispatchEvent(new CustomEvent('qori:session-cleared')));holdDetail=false;releaseDetail();await expect(page.locator('[data-applicant-profile]')).toBeEmpty();await expect(page.locator('[data-applicant-pdf]')).not.toHaveAttribute('src');
  await page.emulateMedia({reducedMotion:'reduce'});await go();await ready();await expect(page.locator('[data-applicants-loading]')).toBeHidden();
  assert.deepEqual(errors,[]);assert(queries.every(q=>q.page_size===undefined));await writeFile(new URL('verificacion.json',out),JSON.stringify({ok:true,synthetic:true,captures,queries:queries.length,checks:['20 filas y 50 páginas','Filtros y búsqueda con debounce','Página persistente en URL','Panel de perfil y PDF diferido','Pestañas con flechas/Home/End','Notas con borrador y recuperación','Perfil sin confirmar y sin PDF','Carga/error/vacío/parcial','390/1440 claro/oscuro sin desbordamiento','Respuesta tardía descartada al cerrar sesión','Sin errores JavaScript']},null,2));console.log('Currículums: paginación, filtros, detalle, notas, recuperación, privacidad y capturas verificados.');
} finally {await browser.close();}
