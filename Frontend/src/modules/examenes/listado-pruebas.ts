import type { Exam } from './examenes.service';
import { escape as e, icon } from './ui';
import { listLocation } from '../compartido/navigation';

/** Filtra la colección autorizada que devuelve la API; no modifica pruebas. */
export function mountOwnedExamList(root: HTMLElement, items: Omit<Exam,'questions'>[]) {
  const host=root.querySelector<HTMLElement>('[data-ex-content]')!;
  const template=root.querySelector<HTMLTemplateElement>('[data-owned-exams-template]')!;
  host.replaceChildren(template.content.cloneNode(true));
  const el=<T extends HTMLElement=HTMLElement>(name:string)=>host.querySelector<T>(`[data-exam-${name}]`)!;
  const search=el<HTMLInputElement>('search'),order=el<HTMLSelectElement>('order'),rows=el('rows');
  const previous=el<HTMLButtonElement>('prev'),next=el<HTMLButtonElement>('next');
  const create=document.querySelector<HTMLAnchorElement>('[data-ex-list-create]')!;
  const job=new URLSearchParams(location.search).get('job');
  const createHref='/reclutador/examen'+(job?'?job='+encodeURIComponent(job):'');
  create.href=createHref;el<HTMLAnchorElement>('empty-create').href=createHref;
  let state='',page=1,timer=0,disposed=false;
  const size=10,keys=['q','state','order','page'];
  const restore=()=>{const q=new URLSearchParams(location.search);search.value=(q.get('q')??'').slice(0,160);state=['DRAFT','PUBLISHED'].includes(q.get('state')??'')?q.get('state')!:'';order.value=['title','duration'].includes(q.get('order')??'')?q.get('order')!:'recent';page=/^[1-9]\d{0,5}$/.test(q.get('page')??'')?Number(q.get('page')):1;};
  const sync=(push=false)=>listLocation(new URLSearchParams({q:search.value.trim(),state,order:order.value==='recent'?'':order.value,page:String(page)}),keys,push);
  const normalize=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es');
  function render(){
    if(disposed)return;
    const query=normalize(search.value.trim());
    const filtered=items.filter(item=>(!state||item.status===state)&&normalize(item.title+' '+item.job_title).includes(query));
    if(order.value==='title')filtered.sort((a,b)=>a.title.localeCompare(b.title,'es',{numeric:true}));
    else if(order.value==='duration')filtered.sort((a,b)=>a.time_limit_seconds-b.time_limit_seconds);
    const pages=Math.max(1,Math.ceil(filtered.length/size));page=Math.min(page,pages);sync();
    create.hidden=!items.length;el('total').textContent=String(items.length);
    el('job-context').hidden=!job;if(job)el('job-title').textContent=items[0]?.job_title??'la oferta seleccionada';
    host.querySelectorAll<HTMLButtonElement>('[data-exam-state]').forEach(button=>{button.setAttribute('aria-pressed',String(button.dataset.examState===state));button.querySelector('[data-exam-state-count]')!.textContent=String(items.filter(item=>!button.dataset.examState||item.status===button.dataset.examState).length);});
    host.querySelector<HTMLElement>('[data-ex-empty]')!.hidden=!!items.length;
    el('no-matches').hidden=!items.length||!!filtered.length;
    el('table').hidden=!filtered.length;el('pagination').hidden=!filtered.length;
    rows.innerHTML=filtered.slice((page-1)*size,page*size).map(item=>{
      const href='/reclutador/examen?id='+encodeURIComponent(item.id),draft=item.status==='DRAFT';
      return `<tr><th scope="row"><a data-exam-link href="${href}">${e(item.title)}</a><p class="exam-list-muted">PT-${e(item.id)} · Versión ${e(item.version_number)}</p></th><td class="exam-list-job">${e(item.job_title)}</td><td><span class="ui-badge" data-state="${e(item.status)}">${draft?'Borrador':'Publicada'}</span></td><td class="exam-list-duration"><span>${icon('clock')}${e(new Intl.NumberFormat('es-PE').format(item.time_limit_seconds/60))} min</span></td><td class="exam-list-action"><a class="ui-button ui-button--ghost" href="${href}" aria-label="${draft?'Continuar edición de':'Ver prueba:'} ${e(item.title)}">${draft?'Continuar edición':'Ver prueba'}${icon('arrow')}</a></td></tr>`;
    }).join('');
    el('range').textContent=`${(page-1)*size+1}–${Math.min(page*size,filtered.length)} de ${filtered.length} ${filtered.length===1?'prueba':'pruebas'}`;
    el('page').textContent=`Página ${page} de ${pages}`;
    previous.disabled=page<=1;next.disabled=page>=pages;
    previous.title=page<=1?'Ya estás en la primera página':'Ir a la página anterior';next.title=page>=pages?'Ya estás en la última página':'Ir a la página siguiente';
  }
  const changed=()=>{clearTimeout(timer);page=1;render();};
  search.addEventListener('input',()=>{clearTimeout(timer);timer=window.setTimeout(changed,300);});
  host.querySelector('form')!.addEventListener('submit',event=>{event.preventDefault();changed();});
  order.addEventListener('change',changed);
  host.querySelectorAll<HTMLButtonElement>('[data-exam-state]').forEach(button=>button.addEventListener('click',()=>{state=button.dataset.examState!;changed();}));
  el('reset').addEventListener('click',()=>{search.value='';state='';order.value='recent';changed();});
  previous.addEventListener('click',()=>{if(previous.disabled)return;page--;sync(true);render();});
  next.addEventListener('click',()=>{if(next.disabled)return;page++;sync(true);render();});
  rows.addEventListener('click',event=>{const target=event.target as Element;if(target.closest('a,button')||window.getSelection()?.toString())return;const link=target.closest('tr')?.querySelector<HTMLAnchorElement>('[data-exam-link]');if(!link)return;const mouse=event as MouseEvent;if(mouse.ctrlKey||mouse.metaKey||mouse.shiftKey)window.open(link.href,'_blank','noopener');else link.click();});
  const pop=()=>{clearTimeout(timer);restore();render();};window.addEventListener('popstate',pop);
  restore();render();
  return ()=>{disposed=true;clearTimeout(timer);window.removeEventListener('popstate',pop);create.hidden=true;};
}
