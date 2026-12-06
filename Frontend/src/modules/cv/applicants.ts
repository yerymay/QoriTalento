import { cv, type Applicant, type Review, type Note, type CvProfile } from './cv.service';
import { ApiError } from '../compartido/services/api';
import { showToast } from '../compartido/services/toast';
import { listLocation, withReturnTo, returnDestination, setBackLink } from '../compartido/navigation';

const states: Record<string,string> = {PENDING:'Pendiente de evaluación',IN_REVIEW:'En revisión',SHORTLISTED:'Preseleccionado',ADVANCES:'Avanza',NOT_ADVANCES:'No avanza'};
const number = (value: number) => new Intl.NumberFormat('es-PE').format(value);
const date = (value: string, withTime = false) => !Number.isFinite(Date.parse(value)) ? 'Fecha no disponible' : new Intl.DateTimeFormat('es-PE',{dateStyle:'medium',...(withTime ? {timeStyle:'short' as const} : {}),timeZone:'America/Lima'}).format(new Date(value));
const initials = (name: string) => name.trim().split(/\s+/u).slice(0,2).map(part => Array.from(part)[0]).join('');
const node = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') => { const element = document.createElement(tag); element.textContent = text; element.className = className; return element; };
function externalIcon() { const svg = document.createElementNS('http://www.w3.org/2000/svg','svg'); svg.setAttribute('class','ui-icon'); svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('fill','none'); svg.setAttribute('stroke','currentColor'); svg.setAttribute('aria-hidden','true'); const path = document.createElementNS(svg.namespaceURI,'path'); path.setAttribute('d','M14 3h7v7m0-7L10 14M10 3H3v18h18v-7'); svg.append(path); return svg; }

export function initApplicants() {
  const root = document.querySelector<HTMLElement>('[data-cv-applicants]'); if (!root) return;
  const el = <T extends HTMLElement = HTMLElement>(key: string) => root.querySelector<T>(`[data-${key}]`)!;
  const list = el('applicants-list'), status = el('applicants-state'), layout = el('applicants-layout');
  const search = el<HTMLInputElement>('applicants-search'), confirmation = el<HTMLSelectElement>('applicants-confirmation'), state = el<HTMLSelectElement>('applicants-status'), sort = el<HTMLSelectElement>('applicants-sort');
  const previous = el<HTMLButtonElement>('applicants-prev'), next = el<HTMLButtonElement>('applicants-next');
  const form = el<HTMLFormElement>('applicant-note-form'), note = form.elements.namedItem('body') as HTMLTextAreaElement, save = el<HTMLButtonElement>('applicant-note-save');
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('[data-applicant-tab]')];
  const url = new URL(location.href), id = url.searchParams.get('job') ?? '';
  const back = document.querySelector<HTMLAnchorElement>('[data-applicants-back]')!;
  const parent = returnDestination('/reclutador/ofertas');
  setBackLink(back,parent);setBackLink(el<HTMLAnchorElement>('applicants-empty-back'),parent);
  const drafts = new Map<string,string>();
  let page = /^[1-9]\d{0,5}$/.test(url.searchParams.get('page') ?? '') ? Number(url.searchParams.get('page')) : 1;
  let active = false, listEpoch = 0, detailEpoch = 0, notesEpoch = 0, sessionEpoch = 0, timer = 0, total = 0, selected = '', items: Applicant[] = [], review: Review | null = null, notesLoaded = false, savingId = '';
  search.value = (url.searchParams.get('search') ?? '').slice(0,160);
  confirmation.value = ['confirmed','pending'].includes(url.searchParams.get('confirmation') ?? '') ? url.searchParams.get('confirmation')! : '';
  state.value = states[url.searchParams.get('status') ?? ''] ? url.searchParams.get('status')! : '';
  const initialSort = `${url.searchParams.get('sort') ?? 'date'}:${url.searchParams.get('direction') ?? 'desc'}`;
  sort.value = ['date:desc','date:asc','name:asc'].includes(initialSort) ? initialSort : 'date:desc';
  const filterCount = Number(!!confirmation.value)+Number(!!state.value);
  el('applicants-filter-label').textContent = filterCount ? `Filtros (${filterCount})` : 'Filtros';
  const failure = (error: unknown) => error instanceof Error ? error.message : 'No se pudo completar la consulta. Intenta nuevamente.';
  const unauthorized = (error: unknown) => { if (error instanceof ApiError && [401,403].includes(error.status)) { document.dispatchEvent(new CustomEvent('qori:auth-error',{detail:error})); return true; } return false; };
  const query = () => { const [order,direction] = sort.value.split(':'); return new URLSearchParams({search:search.value.trim(),confirmation:confirmation.value,status:state.value,sort:order!,direction:direction!,page:String(page)}); };
  const syncUrl = (push = false) => listLocation(query(),['search','confirmation','status','sort','direction','page'],push);
  const setSelected = () => { for (const li of list.children) { const chosen = (li as HTMLElement).dataset.id === selected; (li as HTMLElement).dataset.selected = String(chosen); li.querySelector('button')?.setAttribute('aria-pressed',String(chosen)); } };
  function clearDetail() {
    detailEpoch++; notesEpoch++; selected = ''; review = null; notesLoaded = false; layout.classList.remove('has-selection');
    el('applicants-detail-shell').hidden = true; el('applicants-placeholder').hidden = false;
    el<HTMLIFrameElement>('applicant-pdf').removeAttribute('src'); el('applicant-profile').replaceChildren(); el('applicant-notes').replaceChildren();
    for (const key of ['name','date','avatar','filename','confirmation']) el('applicant-'+key).textContent = '';
    for (const key of ['pdf-link','evaluate','full-review']) el('applicant-'+key).removeAttribute('href');
    note.value = ''; setSelected();
  }
  function selectTab(key: string, focus = false) {
    for (const tab of tabs) { const chosen = tab.dataset.applicantTab === key; tab.setAttribute('aria-selected',String(chosen)); tab.tabIndex = chosen ? 0 : -1; }
    root!.querySelectorAll<HTMLElement>('[data-applicant-panel]').forEach(panel => { panel.hidden = panel.dataset.applicantPanel !== key; });
    if (focus) tabs.find(tab => tab.dataset.applicantTab === key)?.focus();
    if (key === 'pdf' && review?.document && selected) { const iframe = el<HTMLIFrameElement>('applicant-pdf'); if (!iframe.hasAttribute('src')) iframe.src = cv.documentUrl(true,selected,review.document.id); }
    if (key === 'notes' && review && !notesLoaded) void loadNotes();
  }
  function fillProfile(profile: CvProfile | null) {
    const container = el('applicant-profile'); container.replaceChildren(); el('applicant-unconfirmed').hidden = !!profile; if (!profile) return;
    const contact = node('dl','','applicants-contact');
    for (const [label,value] of [['Correo',profile.email],['Teléfono',profile.phone],['Ubicación',profile.location]]) { const group = node('div'); group.append(node('dt',label),node('dd',value || 'No registrado')); contact.append(group); }
    container.append(contact);
    for (const [label,key] of [['Resumen profesional','summary'],['Experiencia','experience'],['Formación académica','education'],['Habilidades','skills'],['Idiomas','languages']] as const) {
      const section = node('section'), value = profile[key]; section.append(node('h3',label));
      if (Array.isArray(value)) { if (value.length) { const ul = node('ul','',key === 'skills' || key === 'languages' ? 'applicants-skills' : ''); value.forEach(text => ul.append(node('li',text))); section.append(ul); } else section.append(node('p','No registrado en el perfil confirmado.','applicants-muted')); }
      else section.append(node('p',value || 'No registrado en el perfil confirmado.',value ? '' : 'applicants-muted'));
      container.append(section);
    }
  }
  function renderNotes(notes: Note[]) { const container = el('applicant-notes'); container.replaceChildren(); el('applicant-notes-empty').hidden = !!notes.length; for (const entry of notes) { const li = node('li'), time = node('time',date(entry.created_at,true)); time.dateTime = entry.created_at; li.append(node('p',entry.body),time); container.append(li); } }
  async function loadNotes() {
    if (!active || !selected) return; const run = detailEpoch, notesRun = ++notesEpoch, appId = selected; notesLoaded = true;
    el('applicant-notes-error').hidden = true; el('applicant-notes-loading').hidden = false;
    try { const result = await cv.notes(appId); if (!active || run !== detailEpoch || notesRun !== notesEpoch) return; renderNotes(result.items); }
    catch (error) { if (!active || run !== detailEpoch || notesRun !== notesEpoch || unauthorized(error)) return; notesLoaded = false; el('applicant-notes-error-copy').textContent = failure(error); el('applicant-notes-error').hidden = false; }
    finally { if (run === detailEpoch && notesRun === notesEpoch) el('applicant-notes-loading').hidden = true; }
  }
  async function openDetail(item: Applicant, focus = true) {
    const run = ++detailEpoch; notesEpoch++; selected = item.id; review = null; notesLoaded = false; setSelected(); layout.classList.add('has-selection');
    el('applicants-placeholder').hidden = true; el('applicants-detail-shell').hidden = false;
    el('applicant-name').textContent = item.name; el('applicant-avatar').textContent = initials(item.name); el('applicant-date').textContent = `Postuló el ${date(item.submitted_at)}`;
    el('applicant-confirmation').textContent = item.confirmed ? 'Perfil confirmado' : 'Por confirmar'; el('applicant-confirmation').dataset.tone = item.confirmed ? 'success' : 'warning';
    el<HTMLAnchorElement>('applicant-evaluate').href = withReturnTo(`/reclutador/evaluacion?application=${encodeURIComponent(item.id)}`);
    el<HTMLAnchorElement>('applicant-full-review').href = withReturnTo(`/reclutador/cv?application=${encodeURIComponent(item.id)}`);
    el<HTMLIFrameElement>('applicant-pdf').removeAttribute('src'); el('applicant-profile').replaceChildren(); el('applicant-notes').replaceChildren();
    el('applicant-notes-error').hidden = true; el('applicant-notes-loading').hidden = true; el('applicant-notes-empty').hidden = true;
    note.value = drafts.get(item.id) ?? ''; note.disabled = savingId === item.id; save.disabled = !!savingId;
    el('applicant-detail-loading').hidden = false; el('applicant-detail-error').hidden = true; el('applicant-detail-content').hidden = true;
    selectTab('summary'); tabs.forEach(tab => { tab.disabled = true; });
    if (focus) { el('applicant-name').focus({preventScroll:true}); if (!matchMedia('(min-width:1280px)').matches) el('applicants-detail').scrollIntoView({block:'start'}); }
    try {
      const result = await cv.review(true,item.id); if (!active || run !== detailEpoch) return; review = result;
      fillProfile(result.confirmed?.profile ?? null); el('applicant-confirmation').textContent = result.confirmed ? 'Perfil confirmado' : 'Por confirmar'; el('applicant-confirmation').dataset.tone = result.confirmed ? 'success' : 'warning';
      el('applicant-filename').textContent = result.document?.filename ?? ''; el('applicant-no-pdf').hidden = !!result.document;
      el('applicant-pdf').hidden = !result.document; el('applicant-pdf-link').hidden = !result.document;
      if (result.document) el<HTMLAnchorElement>('applicant-pdf-link').href = cv.documentUrl(true,item.id,result.document.id); else el('applicant-pdf-link').removeAttribute('href');
      el('applicant-detail-content').hidden = false; tabs.forEach(tab => { tab.disabled = false; });
    } catch (error) { if (!active || run !== detailEpoch || unauthorized(error)) return; el('applicant-detail-error-copy').textContent = failure(error); el('applicant-detail-error').hidden = false; }
    finally { if (run === detailEpoch) el('applicant-detail-loading').hidden = true; }
  }
  function row(item: Applicant) {
    const li = node('li','','applicants-item'); li.dataset.id = item.id;
    const button = node('button','','applicants-person'); button.type = 'button'; button.setAttribute('aria-label',`Ver perfil de ${item.name}`); button.setAttribute('aria-pressed','false'); button.setAttribute('aria-controls','applicant-detail');
    const avatar = node('span',initials(item.name),'applicants-avatar'); avatar.setAttribute('aria-hidden','true');
    const copy = node('span','','applicants-person-copy'), tags = node('span','','applicants-person-tags'), badge = node('span',item.confirmed ? 'Confirmado' : 'Por confirmar','ui-badge'); badge.dataset.tone = item.confirmed ? 'success' : 'warning';
    tags.append(badge,node('span',states[item.status ?? ''] ?? 'Estado no disponible')); copy.append(node('strong',item.name),node('span',item.email,'applicants-muted'),tags); button.append(avatar,copy); button.addEventListener('click',() => void openDetail(item));
    const link = node('a','','ui-button--icon'); link.href = withReturnTo(`/reclutador/cv?application=${encodeURIComponent(item.id)}`); link.setAttribute('aria-label',`Revisar CV de ${item.name}`); link.title = 'Abrir revisión completa'; link.append(externalIcon());
    li.append(button,link); return li;
  }
  async function load() {
    if (!active) return; const run = ++listEpoch; clearDetail(); list.replaceChildren(); items = [];
    el('applicants-error').hidden = true; el('applicants-empty').hidden = true; el('applicants-scroll').hidden = true; el('applicants-pagination').hidden = true; el('applicants-count').hidden = true;
    el('applicants-loading').hidden = false; previous.disabled = true; next.disabled = true; status.textContent = 'Cargando postulantes…';
    try {
      if (!/^[1-9]\d{0,19}$/.test(id)) throw new Error('Selecciona una oferta desde Mis ofertas para revisar sus currículums.');
      const result = await cv.applications(id,query()); if (!active || run !== listEpoch) return;
      total = result.total;
      if (!result.items.length && total > 0 && page > 1) { page = Math.max(1,Math.ceil(total/result.page_size)); syncUrl(); void load(); return; }
      items = result.items; el('applicants-context').hidden = false; el('applicants-job').textContent = result.job.title;
      el('applicants-summary').textContent = `${number(result.counts.total)} ${result.counts.total === 1 ? 'postulación' : 'postulaciones'} · ${number(result.counts.confirmed)} perfiles confirmados · ${number(result.counts.pending)} por confirmar`;
      el<HTMLAnchorElement>('applicants-results').href = withReturnTo(`/reclutador/resultados?job=${encodeURIComponent(id)}`);
      el('applicants-count').textContent = number(total); el('applicants-count').hidden = false;
      list.replaceChildren(...items.map(row)); el('applicants-scroll').hidden = !items.length; el('applicants-pagination').hidden = !items.length;
      el('applicants-empty').hidden = !!items.length;
      const filtered = !!(search.value.trim() || confirmation.value || state.value);
      el('applicants-empty-title').textContent = filtered ? 'No encontramos coincidencias' : 'No hay postulaciones todavía';
      el('applicants-empty-copy').textContent = filtered ? 'Prueba otro nombre o correo, o amplía los filtros para encontrar un perfil.' : 'Los currículums aparecerán aquí cuando recibas postulaciones.';
      el('applicants-clear').hidden = !filtered; el('applicants-empty-back').hidden = filtered;
      const pages = Math.max(1,Math.ceil(total/result.page_size));
      el('applicants-range').textContent = `${number((page-1)*result.page_size+1)}–${number(Math.min(page*result.page_size,total))} de ${number(total)}`;
      el('applicants-page').textContent = `Página ${page} de ${pages}`;
      previous.disabled = page <= 1; next.disabled = page >= pages;
      previous.title = page <= 1 ? 'Ya estás en la primera página' : 'Ir a la página anterior'; next.title = page >= pages ? 'Ya estás en la última página' : 'Ir a la página siguiente';
      status.textContent = items.length ? `${number(total)} postulantes. Página ${page} de ${pages}.` : el('applicants-empty-title').textContent;
      el('applicants-scroll').scrollTop = 0;
      if (items[0] && matchMedia('(min-width:1280px)').matches) void openDetail(items[0],false);
    } catch (error) { if (!active || run !== listEpoch || unauthorized(error)) return; status.textContent = 'No se pudo cargar la lista de postulantes.'; el('applicants-error-copy').textContent = failure(error); el('applicants-error').hidden = false; el('applicants-retry').hidden = !/^[1-9]\d{0,19}$/.test(id); }
    finally { if (run === listEpoch) el('applicants-loading').hidden = true; }
  }
  const filtersChanged = () => { window.clearTimeout(timer); const count = Number(!!confirmation.value)+Number(!!state.value); el('applicants-filter-label').textContent = count ? `Filtros (${count})` : 'Filtros'; page = 1; syncUrl(); void load(); };
  el('applicants-filter-toggle').addEventListener('click',() => { const expanded = el('applicants-filters').classList.toggle('is-expanded'); el('applicants-filter-toggle').setAttribute('aria-expanded',String(expanded)); });
  search.addEventListener('input',() => { window.clearTimeout(timer); listEpoch++; timer = window.setTimeout(filtersChanged,300); });
  confirmation.addEventListener('change',filtersChanged); state.addEventListener('change',filtersChanged); sort.addEventListener('change',filtersChanged);
  el('applicants-filters').addEventListener('submit',event => { event.preventDefault(); filtersChanged(); });
  el('applicants-clear').addEventListener('click',() => { search.value = ''; confirmation.value = ''; state.value = ''; filtersChanged(); });
  previous.addEventListener('click',() => { if (page > 1) { page--; syncUrl(true); void load(); } });
  next.addEventListener('click',() => { if (!next.disabled) { page++; syncUrl(true); void load(); } });
  window.addEventListener('popstate',()=>{
    window.clearTimeout(timer);const params=new URLSearchParams(location.search);
    page=/^[1-9]\d{0,5}$/.test(params.get('page')??'')?Number(params.get('page')):1;
    search.value=(params.get('search')??'').slice(0,160);
    confirmation.value=['confirmed','pending'].includes(params.get('confirmation')??'')?params.get('confirmation')!:'';
    state.value=states[params.get('status')??'']?params.get('status')!:'';
    const order=`${params.get('sort')??'date'}:${params.get('direction')??'desc'}`;
    sort.value=['date:desc','date:asc','name:asc'].includes(order)?order:'date:desc';
    const count=Number(!!confirmation.value)+Number(!!state.value);el('applicants-filter-label').textContent=count?`Filtros (${count})`:'Filtros';
    if(active)void load();
  });
  el('applicants-retry').addEventListener('click',() => void load());
  el('applicant-detail-retry').addEventListener('click',() => { const item = items.find(item => item.id === selected); if (item) void openDetail(item,false); });
  el('applicant-close').addEventListener('click',() => { const old = selected; clearDetail(); for (const li of list.children) if ((li as HTMLElement).dataset.id === old) li.querySelector('button')?.focus({preventScroll:true}); });
  tabs.forEach((tab,index) => { tab.addEventListener('click',() => selectTab(tab.dataset.applicantTab!)); tab.addEventListener('keydown',event => { const keys = ['ArrowLeft','ArrowRight','Home','End']; if (!keys.includes(event.key)) return; event.preventDefault(); const target = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length-1 : (index+(event.key === 'ArrowRight' ? 1 : tabs.length-1))%tabs.length; selectTab(tabs[target]!.dataset.applicantTab!,true); }); });
  el('applicant-notes-retry').addEventListener('click',() => void loadNotes());
  note.addEventListener('input',() => { if (selected) { if (note.value.trim()) drafts.set(selected,note.value); else drafts.delete(selected); } });
  form.addEventListener('submit',event => {
    event.preventDefault(); if (!active || !selected || savingId || !form.reportValidity()) return;
    const appId = selected, session = sessionEpoch; notesEpoch++; el('applicant-notes-loading').hidden = true; savingId = appId; note.disabled = true; save.disabled = true; save.classList.add('ui-button-loading'); save.textContent = 'Guardando…';
    void (async() => {
      try { const result = await cv.addNote(appId,note.value); if (!active || session !== sessionEpoch) return; drafts.delete(appId); if (selected === appId) { note.value = ''; renderNotes(result.items); el('applicant-notes-error').hidden = true; } showToast('La observación quedó guardada.','success',{title:'Nota guardada'}); }
      catch (error) { if (!active || session !== sessionEpoch || selected !== appId || unauthorized(error)) return; el('applicant-notes-error-copy').textContent = failure(error)+' Tu observación se conserva.'; el('applicant-notes-error').hidden = false; }
      finally { if (session === sessionEpoch) { savingId = ''; note.disabled = false; save.disabled = false; save.classList.remove('ui-button-loading'); save.textContent = 'Guardar nota'; } }
    })();
  });
  window.addEventListener('beforeunload',event => { if (drafts.size) event.preventDefault(); });
  document.addEventListener('qori:session',() => { if (!active) { active = true; void load(); } });
  document.addEventListener('qori:session-cleared',() => {
    active = false; sessionEpoch++; listEpoch++; window.clearTimeout(timer); clearDetail(); drafts.clear(); items = []; list.replaceChildren(); status.textContent = ''; savingId = '';
    note.disabled = false; save.disabled = false; save.classList.remove('ui-button-loading'); save.textContent = 'Guardar nota';
    for (const key of ['loading','context','error','empty','pagination','count','scroll']) el('applicants-'+key).hidden = true;
    for (const key of ['job','summary','count','range','page']) el('applicants-'+key).textContent = '';
    el('applicants-results').removeAttribute('href'); search.value = ''; confirmation.value = ''; state.value = ''; page = 1;
    el('applicants-filter-label').textContent = 'Filtros';
  });
}
