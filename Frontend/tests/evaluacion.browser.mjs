// M06 con API sintética: no modifica usuarios, perfiles o resultados reales.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const base=process.argv[2]??'http://127.0.0.1:4321',output=new URL('../../.impeccable/review/',import.meta.url);
await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true}),page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
let prepared=false,assisted=false,saved=false,fail=false,failSave=false,expired=false,expireOnSave=false,stale=false,confirmed=true,delay=false;
let failCv=false,holdCv=false,releaseCv,sourceDocument='10';
const cvProfile={name:'Valeria Quispe',email:'valeria@example.test',phone:'',location:'Abancay',summary:'Desarrollo de productos digitales.',education:['Ingeniería de Sistemas'],experience:['Desarrollo frontend con TypeScript y pruebas automatizadas.'],skills:['TypeScript','Git'],languages:['Inglés básico']};
function pdf(){const stream='BT /F1 16 Tf 50 740 Td (Valeria Quispe - TypeScript) Tj ET';const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`];let s='%PDF-1.4\n';const offsets=[];objects.forEach((o,i)=>{offsets.push(s.length);s+=`${i+1} 0 obj\n${o}\nendobj\n`;});const start=s.length;s+='xref\n0 6\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;return Buffer.from(s);}
const sources=[{ref:'skills:0',text:'Desarrollo de aplicaciones con TypeScript y pruebas automatizadas.'},{ref:'languages:0',text:'Inglés básico.'}];
const criteria=[{id:'1',text:'Desarrollo con TypeScript',weight:30,suggestion:null,review:null},{id:'2',text:'Inglés avanzado para documentación técnica',weight:30,suggestion:null,review:null}];
let revision=1;
const view=()=>({application_id:'1',job_id:'10',job_title:'Desarrollador/a de aplicaciones web',candidate_name:'Valeria Quispe',confirmed,requirement_count:2,profile_max:60,
  evaluation:prepared?{revision,profile_version_id:'5',sources,criteria,profile_max:60,model:assisted?'openai/gpt-oss-20b':null,reviewed_by:saved?'1':null,reviewed_at:saved?new Date().toISOString():null}:null,
  stale,exam_count:1,grades:[{attempt_id:'20',title:'Fundamentos web',correct:3,total:4,unanswered:1,percent:75}],
  profile_points:saved?45:0,exam_points:30,total:saved&&!stale?75:null,
  pending:stale?['Las fuentes cambiaron. Se conserva la revisión anterior; la reevaluación está pendiente de B-07.']:saved?[]:['Hay requisitos sin revisión o sin evidencia suficiente.']});
await page.route('**/api/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace('/api/v1/',''),method=route.request().method();
  const respond=(status,body)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  const error=(status,message)=>respond(status,{error:{code:'FIXTURE',message,request_id:'fixture'}});
  if(path==='me'||path==='auth/session/refresh')return expired?error(401,'Tu sesión terminó.'):respond(200,{user:{id:'1',name:'Ana Torres',email:'ana@example.test',role:'RECRUITER',kind:'COMPANY',account_state:'ACTIVE'},expires_at:new Date(Date.now()+1800000).toISOString()});
  if(path==='auth/logout')return route.fulfill({status:204});
  if(path==='recruiter/applications/1/cv-extraction'){
    if(holdCv)await new Promise(resolve=>{releaseCv=resolve;});
    if(failCv)return error(503,'No se pudo consultar el CV.');
    return respond(200,{application_id:'1',title:'Desarrollador/a de aplicaciones web',status:'IN_REVIEW',document:{id:'10',filename:'CV_Valeria_Quispe.pdf'},extraction:null,confirmed:{id:'5',source_cv_id:sourceDocument,confirmed_at:'2026-12-01T12:00:00Z',profile:cvProfile},current_profile_id:'5',can_confirm:false});
  }
  if(/^recruiter\/applications\/1\/cv\/(9|10)$/.test(path))return route.fulfill({status:200,contentType:'application/pdf',body:pdf()});
  if(path==='recruiter/jobs/10/applications')return respond(200,{items:[{id:'1',name:'Candidato de prueba',title:'Desarrollador/a de aplicaciones web',confirmed:true}]});
  if(path.startsWith('recruiter/applications/1/evaluation')){
    if(expired)return error(401,'Tu sesión terminó.');
    if(fail)return error(503,'No se pudo cargar. Intenta de nuevo.');
    if(path.endsWith('/assist')){assisted=true;revision++;criteria.forEach((c,i)=>c.suggestion={rating:i?'PARTIAL':'MEETS',source_refs:[i?'languages:0':'skills:0'],explanation:i?'El nivel básico aporta evidencia parcial para el requisito.':'La habilidad TypeScript está declarada en el perfil confirmado.'});return respond(200,view());}
    if(path.endsWith('/review')){
      if(expireOnSave){expired=true;return error(401,'Tu sesión terminó.');}
      if(failSave)return error(503,'No se pudo guardar. Conservamos tus cambios.');
      const input=route.request().postDataJSON();assert.equal(input.revision,revision);
      input.criteria.forEach((c,i)=>Object.assign(criteria[i],{review:c.review,weight:c.weight}));revision++;saved=true;return respond(200,view());
    }
    if(method==='POST')prepared=true;
    if(delay)await new Promise(resolve=>setTimeout(resolve,400));
    return respond(200,view());
  }
  return error(404,'No disponible: '+path);
});
const go=async()=>{await page.goto(base+'/reclutador/evaluacion?application=1',{waitUntil:'domcontentloaded'});await expect(page.locator('[data-private]')).toBeVisible();await expect(page.locator('[data-evaluation-loading]')).toBeHidden();};
const shot=async name=>{
  await page.evaluate(()=>document.fonts.ready);
  await page.addStyleTag({content:'astro-dev-toolbar{display:none!important} *,*::before,*::after{animation:none!important;transition:none!important}'});
  await page.evaluate(()=>{scrollTo(0,0);const list=document.querySelector('.evaluation-criteria');if(list)list.scrollTop=0;});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Desbordamiento '+name);
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',output)),fullPage:true});
};
try{
  await go();await expect(page.getByRole('button',{name:'Preparar evaluación'})).toBeEnabled();await shot('m06-empty');
  await page.getByRole('button',{name:'Preparar evaluación'}).click();
  await expect(page.locator('[data-evaluation-form]')).toBeVisible();
  // La evidencia debe abrir fuera del recorte y el documento consultarse sin perder el borrador.
  await expect(page.locator('.evaluation-select > svg').first()).toBeVisible();
  await page.locator('[data-rating]').first().selectOption('MEETS');
  await page.locator('[data-explanation]').first().fill('Contrastar los proyectos y las pruebas automatizadas.');
  await page.locator('.evaluation-evidence summary').first().click();
  const popup=page.locator('.evaluation-evidence-popup:popover-open');await expect(popup).toBeVisible();
  const box=await popup.boundingBox();assert(box.x>=0&&box.y>=0&&box.y+box.height<=1000,'Desplegable dentro de la pantalla');
  await popup.locator('[data-source]').first().check();
  await popup.getByRole('link',{name:'Contrastar con el perfil y el PDF'}).click();
  await expect(page.locator('[data-evaluation-reference]')).toBeVisible();await expect(page.locator('[data-reference-pdf]')).toHaveAttribute('src','/api/v1/recruiter/applications/1/cv/10');
  await expect(page.locator('[data-rating]').first()).toHaveValue('MEETS');await expect(page.locator('[data-explanation]').first()).toHaveValue('Contrastar los proyectos y las pruebas automatizadas.');
  assert(page.url().includes('/reclutador/evaluacion?application=1'));
  await page.getByRole('tab',{name:'Perfil confirmado',exact:true}).click();await expect(page.locator('[data-reference-profile]')).toContainText('TypeScript');
  await page.getByRole('tab',{name:'Perfil confirmado',exact:true}).press('ArrowLeft');await expect(page.getByRole('tab',{name:'PDF original',exact:true})).toBeFocused();
  await shot('m06-contraste-cv-desktop');
  await page.getByRole('link',{name:'Cerrar consulta del CV'}).click();await expect(page.locator('[data-evaluation-reference]')).toHaveCount(0);await expect(page.locator('[data-explanation]').first()).toHaveValue('Contrastar los proyectos y las pruebas automatizadas.');
  await go();failCv=true;await page.locator('[data-evaluation-cv]').click();await expect(page.locator('[data-reference-error]')).toBeVisible();failCv=false;await page.getByRole('link',{name:'Reintentar consulta'}).click();await expect(page.locator('[data-reference-content]')).toBeVisible();await page.getByRole('link',{name:'Cerrar consulta del CV'}).click();
  sourceDocument='9';await go();await page.locator('[data-evaluation-cv]').click();await expect(page.locator('[data-reference-notice]')).toContainText('El CV más reciente es diferente');await expect(page.locator('[data-reference-pdf]')).toHaveAttribute('src','/api/v1/recruiter/applications/1/cv/9');await page.getByRole('link',{name:'Cerrar consulta del CV'}).click();sourceDocument='10';await go();
  await expect(page.locator('[data-criterion-jump="0"]')).toHaveAttribute('aria-current','step');
  await page.locator('[data-criterion-jump="1"]').click();await expect(page.locator('#criterion-title-1')).toBeFocused();
  await expect(page.locator('[data-criterion-position]')).toHaveText('Requisito 2 de 2');
  await expect(page.locator('[data-criterion-jump="1"]')).toHaveAttribute('aria-current','step');
  await expect(page.locator('[data-criterion-jump="0"]')).not.toHaveAttribute('aria-current');
  await page.locator('.evaluation-criteria').evaluate(el=>{el.scrollTop=0;});
  await expect(page.locator('[data-criterion-position]')).toHaveText('Requisito 1 de 2');
  await page.locator('.evaluation-criteria').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await expect(page.locator('[data-criterion-position]')).toHaveText('Requisito 2 de 2');
  await page.locator('[data-criterion-jump="0"]').click();await expect(page.locator('#criterion-title-0')).toBeFocused();
  assert((await page.locator('.evaluation-review-toolbar').boundingBox()).height<=64,'Barra compacta de escritorio');
  await page.locator('[data-weight]').first().fill('31');
  await expect(page.locator('[data-weight-total]')).toHaveAttribute('data-valid','false');
  await page.locator('[data-human-confirm]').check();
  await page.getByRole('button',{name:'Guardar revisión',exact:true}).click();
  await expect(page.locator('[data-evaluation-message]')).toContainText('deben sumar 60 puntos');assert.equal(saved,false);
  await page.locator('[data-weight]').first().fill('30');
  await expect(page.locator('[data-human-confirm]')).not.toBeChecked();
  await expect(page.locator('[data-evaluation-total]')).toContainText('Pendiente');
  await go();
  await page.getByRole('button',{name:'Solicitar sugerencias de IA'}).click();
  await expect(page.getByRole('heading',{name:'Sugerencia de IA',exact:true})).toHaveCount(2);
  await expect(page.locator('[data-evaluation-form]')).not.toContainText('Ollama');
  await expect(page.locator('[data-use]')).toHaveCount(2);await shot('m06-suggestions-desktop');
  for(const button of await page.locator('[data-use]').all())await button.click();
  await page.locator('[data-human-confirm]').check();
  failSave=true;await page.getByRole('button',{name:'Guardar revisión',exact:true}).click();
  await expect(page.locator('[data-evaluation-message]')).toContainText('lo que escribiste sigue');
  await expect(page.locator('[data-rating]').first()).toHaveValue('MEETS');
  await expect(page.locator('[data-explanation]').first()).toHaveValue('La habilidad TypeScript está declarada en el perfil confirmado.');
  failSave=false;await page.getByRole('button',{name:'Guardar revisión',exact:true}).click();
  await expect(page.locator('[data-evaluation-total]')).toHaveText('75 / 100');await shot('m06-reviewed-desktop');
  const matrix=[];
  for(const width of [1440,390])for(const theme of ['light','dark']){
    await page.setViewportSize({width,height:width===1440?1000:844});
    await page.evaluate(theme=>document.documentElement.classList.toggle('dark',theme==='dark'),theme);
    await shot(`m06-evaluacion-${width}-${theme}`);matrix.push(`m06-evaluacion-${width}-${theme}.png`);
    if((width===1440&&theme==='light')||(width===390&&theme==='dark')){
      await page.locator('[data-criterion-jump="0"]').click();await page.locator('.evaluation-evidence summary').first().click();await expect(page.locator('.evaluation-evidence-popup:popover-open')).toBeVisible();
      const bounds=await page.locator('.evaluation-evidence-popup:popover-open').boundingBox();assert(bounds.y>=0&&bounds.y+bounds.height<=page.viewportSize().height,'Evidencia visible en '+width);
      assert(await page.locator('.evaluation-evidence-popup:popover-open .evaluation-source-list').evaluate(list=>[...list.children].every(label=>{const copy=label.querySelector('span');return !copy||copy.getBoundingClientRect().bottom<=label.getBoundingClientRect().bottom;})),'Los fragmentos de evidencia ocupan su altura completa');
      await shot(`m06-evidencia-${width}-${theme}`);await page.keyboard.press('Escape');await expect(page.locator('.evaluation-evidence-popup:popover-open')).toHaveCount(0);
      await page.locator('[data-evaluation-cv]').click();await expect(page.locator('[data-reference-content]')).toBeVisible();await shot(`m06-consulta-cv-${width}-${theme}`);await page.getByRole('link',{name:'Cerrar consulta del CV'}).click();
    }
    if(width===1440){const geometry=await page.evaluate(()=>({criteria:document.querySelector('.evaluation-criteria').getBoundingClientRect().bottom,actions:document.querySelector('.evaluation-savebar').getBoundingClientRect().top}));assert(geometry.criteria<=geometry.actions,'La barra de guardado no cubre la revisión');}
  }
  await writeFile(new URL('m06-evaluacion-verificacion.json',output),JSON.stringify({ok:true,synthetic:true,captures:matrix,checks:['Preparación','Validación de suma sin mutación','Confirmación humana reiniciada al editar','Sugerencias como borrador','Guardado sin pérdida','Barra de acciones sin cubrir campos','1440/390 claro/oscuro','Puntajes del servidor conservados']},null,2));
  await page.setViewportSize({width:390,height:844});await page.evaluate(()=>document.documentElement.classList.add('dark'));await shot('m06-reviewed-mobile-dark');
  failSave=true;await page.locator('[data-rating]').first().selectOption('PARTIAL');await page.locator('[data-human-confirm]').check();
  await page.getByRole('button',{name:'Guardar revisión',exact:true}).focus();await page.keyboard.press('Enter');
  await expect(page.locator('[data-evaluation-message]')).toContainText('lo que escribiste sigue');await expect(page.locator('[data-evaluation-message]')).toBeFocused();await expect(page.locator('[data-evaluation-message]')).toBeInViewport();
  await expect(page.locator('[data-rating]').first()).toHaveValue('PARTIAL');await page.screenshot({path:fileURLToPath(new URL('m06-save-error-mobile.png',output))});
  failSave=false;await page.getByRole('button',{name:'Guardar revisión',exact:true}).focus();await page.keyboard.press('Enter');
  await expect(page.locator('[data-evaluation-message]')).toContainText('Revisión guardada');await expect(page.locator('[data-evaluation-message]')).toBeFocused();await expect(page.locator('[data-evaluation-message]')).toBeInViewport();
  await page.screenshot({path:fileURLToPath(new URL('m06-save-success-mobile.png',output))});
  stale=true;await go();await expect(page.locator('[data-rating]').first()).toBeDisabled();await expect(page.locator('[data-evaluation-total]')).toContainText('Pendiente');await shot('m06-stale-mobile');
  stale=false;fail=true;await go();await expect(page.locator('[data-evaluation-message]')).toContainText('El servicio no está disponible');
  fail=false;await page.getByRole('button',{name:'Volver a cargar',exact:true}).click();await expect(page.locator('[data-evaluation-form]')).toBeVisible();
  prepared=false;confirmed=false;await go();await expect(page.getByRole('button',{name:'Preparar evaluación'})).toBeDisabled();
  confirmed=true;prepared=true;await go();
  holdCv=true;releaseCv=undefined;await page.locator('[data-evaluation-cv]').click();await expect.poll(()=>typeof releaseCv).toBe('function');await page.evaluate(()=>document.dispatchEvent(new CustomEvent('qori:session-cleared')));holdCv=false;releaseCv();await expect(page.locator('[data-evaluation-reference]')).toHaveCount(0);await expect(page.locator('[data-evaluation-content]')).toBeEmpty();await go();
  await page.locator('[data-evaluation-cv]').click();await expect(page.locator('[data-reference-content]')).toBeVisible();
  await page.locator('[data-rating]').first().selectOption('PARTIAL');expireOnSave=true;
  await page.locator('[data-human-confirm]').check();await page.getByRole('button',{name:'Guardar revisión',exact:true}).click();
  await expect(page.locator('[data-private]')).toBeHidden();await expect(page.locator('[data-evaluation-content]')).toBeEmpty();
  assert.deepEqual(errors,[]);console.log(JSON.stringify({result:'ok',screenshots:7,checks:'preparación, sugerencia, revisión, error sin pérdida, móvil, oscuro, fuentes nuevas, perfil sin confirmar, expiración, limpieza de datos al expirar'}));
}finally{await browser.close();}
