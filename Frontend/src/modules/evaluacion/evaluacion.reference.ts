import { cv, fields, type Review } from '../cv/cv.service';
import { ApiError } from '../compartido/services/api';

/** Consulta privada del documento en la misma evaluación, sin volver a crear el formulario. */
export function createCvReference(root: HTMLElement, applicationId: string, version: ()=>string|undefined, active: ()=>boolean) {
  let opened=false,host:HTMLElement|null=null,cache:Review|null=null,epoch=0,tab='pdf',returnY=0,opener:HTMLElement|null=null;
  let cacheVersion:string|undefined;
  const template=root.querySelector<HTMLTemplateElement>('[data-evaluation-reference-template]')!;
  const el=<T extends HTMLElement=HTMLElement>(key:string)=>host!.querySelector<T>(`[data-reference-${key}]`)!;
  const text=(tag:string,value:string)=>{const element=document.createElement(tag);element.textContent=value;return element;};
  function beforeRender(){
    if(cache&&cacheVersion!==version())cache=null;
    epoch++;host?.querySelector('iframe')?.removeAttribute('src');
    host?.parentElement?.classList.remove('is-comparing');host?.remove();host=null;
  }
  function close(){
    opened=false;const mobile=!matchMedia('(min-width:1280px)').matches;
    const workspace=host?.parentElement;beforeRender();workspace?.querySelector<HTMLElement>('.evaluation-summary')?.removeAttribute('hidden');
    if(mobile)window.scrollTo({top:returnY});if(opener?.isConnected)opener.focus({preventScroll:true});
  }
  function showTab(value:string,focus=false){
    if(!host)return;tab=value;
    const tabs=[...host.querySelectorAll<HTMLAnchorElement>('[data-reference-tab]')];
    tabs.forEach(link=>{const chosen=link.dataset.referenceTab===tab;link.setAttribute('aria-selected',String(chosen));link.tabIndex=chosen?0:-1;});
    host.querySelectorAll<HTMLElement>('[data-reference-panel]').forEach(panel=>panel.hidden=panel.dataset.referencePanel!==tab);
    if(focus)tabs.find(link=>link.dataset.referenceTab===tab)?.focus();
    if(tab==='pdf'&&cache){
      const source=cache.confirmed?.source_cv_id;
      const doc=source&&/^[1-9]\d*$/.test(source)?source:cache.document?.id;
      if(doc&&!el<HTMLIFrameElement>('pdf').hasAttribute('src'))el<HTMLIFrameElement>('pdf').src=cv.documentUrl(true,applicationId,doc);
    }
  }
  function fill(value:Review){
    if(!host)return;cache=value;
    const source=value.confirmed?.source_cv_id;
    const doc=source&&/^[1-9]\d*$/.test(source)?source:value.document?.id;
    const notes:string[]=[];
    if(version()&&value.confirmed?.id!==version())notes.push('El perfil confirmado actual pertenece a otra versión. La evaluación conserva las fuentes guardadas en cada requisito.');
    if(doc&&value.document&&doc!==value.document.id)notes.push('El CV más reciente es diferente. Se muestra el documento vinculado al perfil confirmado.');
    el('notice').hidden=!notes.length;el('notice-copy').textContent=notes.join(' ');
    el('filename').textContent=doc?(doc===value.document?.id?value.document.filename:'CV vinculado al perfil confirmado'):'';
    el('empty-pdf').hidden=!!doc;el('pdf').hidden=!doc;el('download').hidden=!doc;
    if(doc)el<HTMLAnchorElement>('download').href=cv.documentUrl(true,applicationId,doc);else el('download').removeAttribute('href');
    const profile=el('profile');profile.replaceChildren();
    if(!value.confirmed)profile.append(text('p','El postulante todavía no confirmó sus datos. Puedes consultar el documento original.'));
    else for(const field of fields.filter(f=>['summary','education','experience','skills','languages'].includes(f.key))){
      const section=document.createElement('section');section.append(text('h3',field.label));const data=value.confirmed.profile[field.key];
      if(Array.isArray(data)&&data.length){const list=document.createElement('ul');data.forEach(item=>list.append(text('li',item)));section.append(list);}
      else section.append(text('p',typeof data==='string'&&data?data:'No registrado en el perfil confirmado.'));profile.append(section);
    }
    el('content').hidden=false;showTab(tab);
  }
  async function load(){
    const run=++epoch;if(!host||!active())return;el('loading').hidden=false;el('error').hidden=true;el('content').hidden=true;
    try{const result=await cv.review(true,applicationId);if(!host||run!==epoch||!active())return;cacheVersion=version();fill(result);}
    catch(error){
      if(!host||run!==epoch||!active())return;
      if(error instanceof ApiError&&[401,403].includes(error.status)){document.dispatchEvent(new CustomEvent('qori:auth-error',{detail:error}));return;}
      el('error-copy').textContent=error instanceof Error?error.message:'Vuelve a intentar la consulta del documento.';el('error').hidden=false;
    }finally{if(host&&run===epoch)el('loading').hidden=true;}
  }
  function mount(focus=false){
    const workspace=root.querySelector<HTMLElement>('.evaluation-workspace');if(!workspace||!active())return;
    if(!host){
      host=template.content.firstElementChild!.cloneNode(true) as HTMLElement;workspace.append(host);workspace.classList.add('is-comparing');
      workspace.querySelector<HTMLElement>('.evaluation-summary')!.hidden=true;
      el('close').addEventListener('click',event=>{event.preventDefault();close();});
      el('retry').addEventListener('click',event=>{event.preventDefault();cache=null;void load();});
      const tabs=[...host.querySelectorAll<HTMLAnchorElement>('[data-reference-tab]')];
      tabs.forEach((link,index)=>{
        link.addEventListener('click',event=>{event.preventDefault();showTab(link.dataset.referenceTab!);});
        link.addEventListener('keydown',event=>{
          if(!['ArrowLeft','ArrowRight','Home','End',' '].includes(event.key))return;event.preventDefault();
          const target=event.key==='Home'?0:event.key==='End'?tabs.length-1:event.key===' '?index:(index+1)%tabs.length;
          showTab(tabs[target]!.dataset.referenceTab!,true);
        });
      });
      if(cache){el('loading').hidden=true;fill(cache);}else void load();
    }
    if(focus){host.querySelector<HTMLElement>('h2')!.focus({preventScroll:true});if(!matchMedia('(min-width:1280px)').matches)host.scrollIntoView({block:'start'});}
  }
  root.addEventListener('click',event=>{
    const mouse=event as MouseEvent,link=(event.target as HTMLElement).closest<HTMLAnchorElement>('[data-evaluation-cv],[data-evaluation-open-cv]');
    if(!link||mouse.button!==0||mouse.ctrlKey||mouse.metaKey||mouse.shiftKey||mouse.altKey||!active()||!root.querySelector('.evaluation-workspace'))return;
    event.preventDefault();root.querySelectorAll<HTMLElement>('.evaluation-evidence-popup:popover-open').forEach(popup=>popup.hidePopover());
    if(!opened){returnY=window.scrollY;opener=link;}opened=true;mount(true);
  });
  return {beforeRender,afterRender:()=>{if(opened)mount();},clear:()=>{opened=false;cache=null;cacheVersion=undefined;beforeRender();}};
}
