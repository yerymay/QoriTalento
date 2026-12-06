import { evaluationTemplate } from './evaluacion.template';
import { bindEvidencePopovers } from './evaluacion.evidence';
import { createCvReference } from './evaluacion.reference';
import { ApiError } from '../compartido/services/api';
import { returnDestination, setBackLink, withReturnTo } from '../compartido/navigation';
import { evaluationApi, type EvaluationView, type Rating, type ReviewInput } from './evaluacion.service';

const number=(value:number)=>new Intl.NumberFormat('es-PE',{maximumFractionDigits:2}).format(value);
export function initEvaluation(){
  const root=document.querySelector<HTMLElement>('[data-evaluation]');if(!root)return;
  const content=root.querySelector<HTMLElement>('[data-evaluation-content]')!;
  const loading=root.querySelector<HTMLElement>('[data-evaluation-loading]')!;
  const message=root.querySelector<HTMLElement>('[data-evaluation-message]')!;
  const retry=root.querySelector<HTMLButtonElement>('[data-evaluation-retry]')!;
  const id=new URLSearchParams(location.search).get('application')??'';
  let view:EvaluationView|undefined,active=false,epoch=0,busy=false,dirty=false;
  let disposeNavigation:(()=>void)|undefined;
  let disposeEvidence:(()=>void)|undefined;
  const reference=createCvReference(root,id,()=>view?.evaluation?.profile_version_id,()=>active);
  const notice=(text:string,error=false,reveal=false)=>{message.textContent=text;message.dataset.tone=error?'error':'success';message.hidden=false;if(reveal){message.focus({preventScroll:true});message.scrollIntoView({block:'center',behavior:'instant'});}};
  const fail=(error:unknown)=>{
    if(error instanceof ApiError&&[401,403].includes(error.status)){document.dispatchEvent(new CustomEvent('qori:auth-error',{detail:error}));return;}
    notice(error instanceof Error?error.message:'No se pudo completar la operación.',true,true);
    retry.hidden=false;
  };
  function render(){
    if(!view)return;
    disposeNavigation?.();disposeNavigation=undefined;
    disposeEvidence?.();disposeEvidence=undefined;reference.beforeRender();
    const v=view,e=v.evaluation;
    setBackLink(root!.querySelector<HTMLAnchorElement>('[data-evaluation-back]')!,returnDestination('/reclutador/postulantes?job='+encodeURIComponent(v.job_id)));
    root!.querySelector<HTMLAnchorElement>('[data-evaluation-cv]')!.href=withReturnTo('/reclutador/cv?application='+encodeURIComponent(id));
    content.innerHTML=evaluationTemplate(v);
    content.querySelectorAll<HTMLAnchorElement>('[data-evaluation-open-cv]').forEach(link=>link.href=withReturnTo('/reclutador/cv?application='+encodeURIComponent(id)));
    reference.afterRender();
    if(!e){
      content.querySelector<HTMLButtonElement>('[data-prepare]')?.addEventListener('click',event=>void mutate(()=>evaluationApi.prepare(id),'Evaluación preparada. Revisa cada requisito.',event.currentTarget as HTMLButtonElement,'prepare'));
      return;
    }
    const form=content.querySelector<HTMLFormElement>('[data-evaluation-form]')!;
    disposeEvidence=bindEvidencePopovers(form);
    const region=form.querySelector<HTMLElement>('.evaluation-criteria')!;
    const toolbar=form.querySelector<HTMLElement>('.evaluation-review-toolbar')!;
    const rows=[...form.querySelectorAll<HTMLElement>('[data-criterion]')];
    const jumps=[...form.querySelectorAll<HTMLAnchorElement>('[data-criterion-jump]')];
    let current=-1,frame:number|undefined;
    const activate=(index:number)=>{
      if(index===current)return;current=index;
      form.querySelector('[data-criterion-position]')!.textContent='Requisito '+(index+1)+' de '+rows.length;
      rows.forEach((row,i)=>row.dataset.current=String(i===index));
      jumps.forEach((link,i)=>{if(i===index)link.setAttribute('aria-current','step');else link.removeAttribute('aria-current');});
      const nav=jumps[index]!.parentElement!,target=jumps[index]!.getBoundingClientRect(),bounds=nav.getBoundingClientRect();
      if(target.left<bounds.left)nav.scrollLeft+=target.left-bounds.left;
      else if(target.right>bounds.right)nav.scrollLeft+=target.right-bounds.right;
    };
    const fromScroll=()=>{
      if(frame!==undefined)return;
      frame=requestAnimationFrame(()=>{
        frame=undefined;if(!form.isConnected)return;
        const desktop=matchMedia('(min-width:1280px)').matches;
        const boundary=desktop?region.getBoundingClientRect().top+24:Math.max(72,toolbar.getBoundingClientRect().bottom+16);
        let index=0;rows.forEach((row,i)=>{if(row.getBoundingClientRect().top<=boundary)index=i;});
        if(desktop&&region.scrollTop>1&&region.scrollTop+region.clientHeight>=region.scrollHeight-2)index=rows.length-1;
        activate(index);
      });
    };
    jumps.forEach(link=>link.addEventListener('click',event=>{
      event.preventDefault();const row=form.querySelector<HTMLElement>('[data-criterion="'+link.dataset.criterionJump+'"]')!;
      if(matchMedia('(min-width:1280px)').matches)region.scrollTop+=row.getBoundingClientRect().top-region.getBoundingClientRect().top;
      else window.scrollTo({top:window.scrollY+row.getBoundingClientRect().top-toolbar.offsetHeight-(parseFloat(getComputedStyle(toolbar).top)||60)-12});
      activate(Number(link.dataset.criterionJump));
      row.querySelector<HTMLElement>('h3')!.focus({preventScroll:true});
    }));
    region.addEventListener('scroll',fromScroll,{passive:true});window.addEventListener('scroll',fromScroll,{passive:true});window.addEventListener('resize',fromScroll);
    region.addEventListener('focusin',event=>{const row=(event.target as HTMLElement).closest<HTMLElement>('[data-criterion]');if(row)activate(Number(row.dataset.criterion));});
    activate(0);
    disposeNavigation=()=>{if(frame!==undefined)cancelAnimationFrame(frame);region.removeEventListener('scroll',fromScroll);window.removeEventListener('scroll',fromScroll);window.removeEventListener('resize',fromScroll);};
    const update=()=>{
      const sum=Array.from(form.querySelectorAll<HTMLInputElement>('[data-weight]')).reduce((n,input)=>n+Number(input.value),0);
      const total=form.querySelector<HTMLElement>('[data-weight-total]')!;
      total.textContent='Suma de pesos: '+number(sum)+' / '+e.profile_max+' puntos.';
      total.dataset.valid=String(Number.isFinite(sum)&&Math.round(sum*100)===e.profile_max*100);
      let complete=0;
      form.querySelectorAll<HTMLElement>('[data-criterion]').forEach(row=>{
        const rating=row.querySelector<HTMLSelectElement>('[data-rating]')!.value;
        const count=row.querySelectorAll('[data-source]:checked').length;
        row.querySelector('[data-evidence-count]')!.textContent=count+(count===1?' seleccionada':' seleccionadas');
        if(rating&&rating!=='INSUFFICIENT_EVIDENCE'&&count&&row.querySelector<HTMLTextAreaElement>('[data-explanation]')!.value.trim())complete++;
      });
      form.querySelector('[data-review-progress]')!.textContent=complete+'/'+e.criteria.length+' revisados';
    };
    update();
    form.addEventListener('input',event=>{
      dirty=true;update();form.querySelector('[data-unsaved]')!.textContent='Tienes cambios sin guardar. El total se actualizará al guardar la revisión.';
      if(!(event.target as HTMLElement).matches('[data-human-confirm]'))form.querySelector<HTMLInputElement>('[data-human-confirm]')!.checked=false;
      const row=(event.target as HTMLElement).closest('[data-criterion]');
      if(row){const badge=row.querySelector<HTMLElement>('[data-criterion-status]')!;badge.textContent='Sin guardar';badge.dataset.tone='warning';}
    });
    form.querySelector('[data-assist]')!.addEventListener('click',event=>{
      if(dirty){notice('Guarda tu revisión antes de solicitar nuevas sugerencias para conservar tus cambios.',true,true);return;}
      void mutate(()=>evaluationApi.assist(id,e.revision),'Sugerencias recibidas. Contrasta la evidencia antes de guardar tu valoración.',event.currentTarget as HTMLButtonElement,'assist');
    });
    form.querySelectorAll<HTMLButtonElement>('[data-use]').forEach(button=>button.addEventListener('click',()=>{
      const i=Number(button.dataset.use),suggestion=e.criteria[i]!.suggestion!;
      const row=form.querySelector<HTMLElement>('[data-criterion="'+i+'"]')!;
      row.querySelector<HTMLSelectElement>('[data-rating]')!.value=suggestion.rating;
      row.querySelector<HTMLTextAreaElement>('[data-explanation]')!.value=suggestion.explanation;
      row.querySelectorAll<HTMLInputElement>('[data-source]').forEach(input=>input.checked=suggestion.source_refs.includes(input.value));
      row.querySelector('details')!.open=false;
      form.querySelector<HTMLInputElement>('[data-human-confirm]')!.checked=false;
      row.dispatchEvent(new Event('input',{bubbles:true}));
      row.querySelector<HTMLSelectElement>('[data-rating]')!.focus();
    }));
    form.addEventListener('submit',event=>{
      event.preventDefault();if(busy)return;
      if(form.querySelector<HTMLElement>('[data-weight-total]')!.dataset.valid==='false'){
        notice('Los pesos de esta evaluación deben sumar '+e.profile_max+' puntos. Tus cambios se conservan.',true,true);return;
      }
      const criteria=e.criteria.map((c,i)=>{
        const row=form.querySelector<HTMLElement>('[data-criterion="'+i+'"]')!;
        const rating=row.querySelector<HTMLSelectElement>('[data-rating]')!.value as Rating|'';
        return {id:c.id,weight:Number(row.querySelector<HTMLInputElement>('[data-weight]')!.value),
          review:rating?{rating,source_refs:Array.from(row.querySelectorAll<HTMLInputElement>('[data-source]:checked')).map(input=>input.value),
            explanation:row.querySelector<HTMLTextAreaElement>('[data-explanation]')!.value}:null};
      });
      const input:ReviewInput={revision:e.revision,criteria};
      void mutate(()=>evaluationApi.review(id,input),'Revisión guardada. La decisión de selección permanece en tus manos.',(event as SubmitEvent).submitter as HTMLButtonElement,'save');
    });
  }
  async function mutate(work:()=>Promise<EvaluationView>,success:string,source:HTMLButtonElement|null,operation:'prepare'|'assist'|'save'){
    if(busy||!active)return;busy=true;const run=epoch;
    const buttons=Array.from(content.querySelectorAll<HTMLButtonElement>('button'));
    const fieldset=content.querySelector<HTMLFieldSetElement>('[data-evaluation-fields]');
    const previous=buttons.map(button=>button.disabled);
    buttons.forEach(button=>button.disabled=true);if(fieldset)fieldset.disabled=true;
    notice(operation==='assist'?'Solicitando sugerencias… La comparación local puede tardar hasta dos minutos.':operation==='save'?'Guardando revisión…':'Preparando evaluación…');message.dataset.tone='info';
    source?.setAttribute('aria-busy','true');
    const timer=setTimeout(()=>{source?.classList.add('ui-button-loading');},220);
    try{
      const result=await work();if(run!==epoch||!active)return;
      view=result;dirty=false;retry.hidden=true;render();notice(success,false,true);
    }catch(error){if(run===epoch&&active)fail(error);}
    finally{
      clearTimeout(timer);
      if(run===epoch){busy=false;buttons.forEach((button,i)=>{button.disabled=previous[i]!;button.classList.remove('ui-button-loading');button.removeAttribute('aria-busy');});if(fieldset)fieldset.disabled=!!view?.stale;}
    }
  }
  async function load(){
    if(!active||busy)return;if(dirty&&!confirm('Tienes cambios sin guardar. ¿Volver a cargar y descartarlos?'))return;
    const run=++epoch;disposeNavigation?.();disposeNavigation=undefined;disposeEvidence?.();disposeEvidence=undefined;reference.beforeRender();dirty=false;loading.hidden=false;content.replaceChildren();message.hidden=true;retry.hidden=true;
    try{
      if(!/^[1-9][0-9]*$/.test(id))throw new Error('Abre la evaluación desde la lista de postulantes de una oferta.');
      const result=await evaluationApi.read(id);if(run!==epoch||!active)return;
      view=result;render();
    }catch(error){if(run===epoch&&active)fail(error);}
    finally{if(run===epoch)loading.hidden=true;}
  }
  document.addEventListener('qori:session',()=>{if(!active){active=true;void load();}});
  document.addEventListener('qori:session-cleared',()=>{epoch++;disposeNavigation?.();disposeNavigation=undefined;disposeEvidence?.();disposeEvidence=undefined;reference.clear();active=false;busy=false;dirty=false;view=undefined;content.replaceChildren();message.hidden=true;loading.hidden=true;retry.hidden=true;});
  document.addEventListener('qori:before-logout',event=>{
    if(dirty||busy)(event as CustomEvent<{allowed:Promise<boolean>}>).detail.allowed=Promise.resolve(confirm('Hay cambios sin guardar o una operación en curso. ¿Cerrar sesión?'));
  });
  window.addEventListener('beforeunload',event=>{if(dirty||busy){event.preventDefault();}});
  retry.addEventListener('click',()=>void load());
}
