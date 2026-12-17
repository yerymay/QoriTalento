import { showToast } from '../compartido/services/toast';
import { initWizardOferta } from './wizard-oferta';
import { senalDeAccion } from '../compartido/preferencias-senal';
import { initJobStatusFilter, initJobActions, initEditorDropdown } from './dropdowns';
import { ofertas, type Job, type JobInput } from './ofertas.service';
import type { Session } from '../auth/auth.service';
import { ApiError } from '../compartido/services/api';
import { listLocation, withReturnTo, returnDestination, setBackLink } from '../compartido/navigation';

const labels: Record<string, string> = { DRAFT: 'Borrador', PUBLISHED: 'Publicada', CLOSED: 'Cerrada' };
const date = (value: string | null) => value ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(new Date(value)) : 'Sin publicar';

export function initOfertas() {
  const root = document.querySelector<HTMLElement>('[data-ofertas]');
  if (!root) return;
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const view = root.dataset.jobView, owned = root.dataset.jobOwned === 'true';
  const feedback = el('[data-job-feedback]'), recovery = el('[data-job-recovery]');
  const form = root.querySelector<HTMLFormElement>('[data-job-form]');
  const dialog = root.querySelector<HTMLDialogElement>('[data-job-confirm]');
  const search = root.querySelector<HTMLFormElement>('[data-job-search]');
  const listControls=[...root.querySelectorAll<HTMLElement>('[data-job-list-control]')];
  const statusFilter=owned && search ? initJobStatusFilter(search) : undefined;
  let searchTimer: ReturnType<typeof setTimeout> | undefined;
  const searchChips = [...root.querySelectorAll<HTMLButtonElement>('[data-status-chip]')];
  const resultPanel = root.querySelector<HTMLElement>('[data-job-results]');
  const createHeader = document.querySelector<HTMLElement>('[data-create-header]');
  const actionMenus: Array<() => void> = [];
  const clearActionMenus = () => { actionMenus.splice(0).forEach(dispose => dispose()); root.querySelector('[data-action-menus]')?.replaceChildren(); };
  const listError=root.querySelector<HTMLElement>('[data-job-list-error]');
  const serviceError=root.querySelector<HTMLElement>('[data-job-service-error]');
  const serviceRetry=serviceError?.querySelector<HTMLButtonElement>('[data-job-list-retry]');
  let session: Session | undefined, job: Job | undefined, page = 1, epoch = 0;
  let hasSaved=false;
  let listLoading=false, totalPages=1, focusList=false;
  let busy = false, dirty = false, baseline = '', query = new URLSearchParams();
  const listKeys = ['q','status','page'];
  const syncList = (push = false) => { const params = new URLSearchParams(query); params.set('page',String(page)); listLocation(params,listKeys,push); };
  const restoreList = () => {
    const params = new URLSearchParams(location.search); query = new URLSearchParams();
    if(params.get('q')) query.set('q',params.get('q')!.slice(0,160));
    if(owned && ['DRAFT','PUBLISHED','CLOSED'].includes(params.get('status') ?? '')) query.set('status',params.get('status')!);
    page = /^[1-9]\d{0,5}$/.test(params.get('page') ?? '') ? Number(params.get('page')) : 1;
    if(search){
      (search.elements.namedItem('q') as HTMLInputElement).value=query.get('q') ?? '';
      const status=search.elements.namedItem('status') as HTMLInputElement|null;if(status)status.value=query.get('status') ?? '';
    }
    searchChips.forEach(chip=>chip.setAttribute('aria-pressed',String(chip.dataset.statusChip===(query.get('status') ?? ''))));
  };
  if(view==='list'){restoreList();window.addEventListener('popstate',()=>{clearTimeout(searchTimer);focusList=false;restoreList();if(session)void load();});}
  const back = document.querySelector<HTMLAnchorElement>('[data-offer-back]');
  if(back) setBackLink(back,returnDestination('/reclutador/ofertas'));
  let id = new URLSearchParams(location.search).get('id') ?? '';
  const notice = (message: string, tone: 'error' | 'success' = 'error') => {
    feedback.classList.toggle('ui-alert',tone === 'error'); feedback.setAttribute('role',tone === 'error'?'alert':'status'); feedback.textContent = message; feedback.dataset.tone = tone; feedback.hidden = false; senalDeAccion(tone === 'success' ? 'exito' : 'error');
  };
  const failure = (error: unknown, retry = false) => {
    if (error instanceof ApiError && (error.status === 401 || ['ACCOUNT_INACTIVE', 'FORBIDDEN'].includes(error.code ?? ''))) {
      document.dispatchEvent(new CustomEvent('qori:auth-error', { detail: error })); return;
    }
    notice(error instanceof Error ? error.message : 'No se pudo completar la operación. Intenta de nuevo.');
    recovery.hidden = !retry;
    el('[data-job-retry]').hidden = error instanceof ApiError && error.status === 404;
  };
  const text = (target: ParentNode, selector: string, value: string) => { target.querySelector<HTMLElement>(selector)!.textContent = value; };
  const link = (target: ParentNode, selector: string, href: string) => { target.querySelector<HTMLAnchorElement>(selector)!.href = href; };
  const field = (name: string) => form!.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  const read = (): JobInput => ({
    title: field('title').value.trim(), description: field('description').value.trim(),
    area: field('area').value.trim() || null, location: field('location').value.trim() || null,
    modality: field('modality').value || null, work_schedule: field('work_schedule').value.trim() || null,
    responsibilities: field('responsibilities').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean),
    benefits: [...form!.querySelectorAll<HTMLInputElement>('[name="benefit"]:checked')].map(input => input.value).concat(field('other_benefits').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean)),
    experience_required: field('experience_required').value.trim() || null,
    education_required: field('education_required').value.trim() || null,
    requirements: field('requirements').value.split(/\r?\n/).map(value => value.trim()).filter(Boolean).map(description => ({ description })),
  });
  const wizard = view === 'new' && form ? initWizardOferta(form, read) : undefined;
  const updateDirty = () => {
    if (!form) return;
    dirty = JSON.stringify(read()) !== baseline;
    el('[data-dirty-message]').textContent = busy ? 'Guardando…' : dirty ? 'Cambios sin guardar.' : hasSaved ? 'Guardado' : 'Sin cambios pendientes.';
    el<HTMLButtonElement>('[data-discard-job]').disabled = busy || !dirty;
    el<HTMLButtonElement>('[data-publish-job]').disabled = busy || dirty || !job?.description || !job.requirements.length;
    el<HTMLButtonElement>('[data-close-job]').disabled = busy || dirty;
    el<HTMLButtonElement>('[data-finish-job]').disabled = busy || dirty;
  };
  const publication = () => {
    if (!form) return;
    el('[data-publication]').hidden = !job;
    el('[data-editor-status]').textContent = labels[job?.status ?? 'DRAFT'] ?? job?.status ?? 'Borrador';
    el('[data-editor-status]').dataset.status = job?.status ?? 'DRAFT';
    el('[data-save-job]').textContent = job ? 'Guardar cambios' : 'Guardar borrador';
    if (!job) return;
    el('[data-job-id]').textContent = 'QT-' + job.id;
    el('[data-publish-job]').hidden = job.status !== 'DRAFT';
    el('[data-close-job]').hidden = job.status !== 'PUBLISHED';
    el('[data-finish-job]').hidden = !['PUBLISHED','CLOSED'].includes(job.status) || !!job.process_finished_at;
    el('[data-publication-help]').textContent = job.process_finished_at ? 'El proceso ha finalizado. Se registró su fecha de finalización.' : job.status === 'DRAFT'
      ? !job.description || !job.requirements.length ? 'Completa y guarda la descripción y al menos un requisito para habilitar la publicación.' : 'Al publicar, los postulantes podrán consultar esta oferta. Guarda los cambios antes de publicarla.'
      : job.status === 'PUBLISHED' ? 'Visible para los postulantes. Cerrar la oferta la retira del listado disponible; no se podrá reabrir.'
        : 'Esta oferta está cerrada y ya no aparece entre las oportunidades disponibles. Puedes corregir su información, pero no reabrirla.';
  };
  let clearEditorDropdowns: Array<() => void> = [];
  const fillEditor = () => {
    if (!form) return;
    form.reset();
    if (job) {
            for (const name of ['title', 'description', 'experience_required', 'education_required'] as const) field(name).value = job[name] ?? '';
      const area = field('area') as HTMLSelectElement;
      if (job.area && !Array.from(area.options).some(option => option.value === job!.area)) area.add(new Option(job.area, job.area));
      area.value = job.area ?? '';
      field('work_schedule').value = job.work_schedule ?? '';
      field('responsibilities').value = (job.responsibilities ?? []).join('\n');
      const benefitInputs = [...form.querySelectorAll<HTMLInputElement>('[name="benefit"]')];
      benefitInputs.forEach(input => { input.checked = (job!.benefits ?? []).includes(input.value); });
      field('other_benefits').value = (job.benefits ?? []).filter(value => !benefitInputs.some(input => input.value === value)).join('\n');
      const parts = (job.location ?? '').split(' · ');
      const modality = parts[parts.length - 1];
      if (job.modality) { field('modality').value = job.modality; field('location').value = job.location ?? ''; }
      else if (['Remoto', 'Presencial', 'Híbrido'].includes(modality)) { field('modality').value = modality; field('location').value = parts.slice(0, -1).join(' · '); }
      else field('location').value = job.location ?? '';
      field('requirements').value = job.requirements.map(item => item.description).join('\n');
    }
    clearEditorDropdowns.forEach(dispose => dispose());
    clearEditorDropdowns = [...form.querySelectorAll<HTMLElement>('[data-editor-dropdown]')].map(initEditorDropdown);
    baseline = JSON.stringify(read()); publication(); updateDirty();wizard?.sync();
    el('[data-job-editor]').hidden = false;
  };
  const fillDetail = (value: Job) => {
    text(root, '[data-detail-title]', value.title);
    text(root, '[data-detail-area]', value.area || 'Área no especificada');
    const detailParts = (value.location ?? '').split(' · ');
    const detailLastPart = detailParts[detailParts.length - 1];
    const detailModality = value.modality || (['Remoto', 'Presencial', 'Híbrido'].includes(detailLastPart) ? detailLastPart : '');
    const detailLocation = ((!value.modality && detailModality) ? detailParts.slice(0, -1).join(' · ') : value.location) || 'Ubicación no especificada';
    text(root, '[data-detail-location]', detailLocation);
    text(root, '[data-detail-modality]', detailModality);
    el('[data-detail-modality-wrap]').hidden = !detailModality;
    text(root, '[data-detail-schedule]', value.work_schedule || '');
    el('[data-detail-schedule-wrap]').hidden = !value.work_schedule;
    for (const [section, selector, entries] of [['[data-responsibilities-section]', '[data-detail-responsibilities]', value.responsibilities ?? []], ['[data-benefits-section]', '[data-detail-benefits]', value.benefits ?? []]] as const) {
      el(section).hidden = !entries.length;
      const target = el(selector); target.replaceChildren();
      for (const entry of entries) { const li = document.createElement('li'); li.className = 'flex items-start gap-3 rounded-lg bg-slate-50 p-3 leading-relaxed dark:bg-slate-800'; const marker = document.createElement('span'); marker.className = 'shrink-0 text-sky-700 dark:text-sky-300'; marker.setAttribute('aria-hidden','true'); marker.innerHTML = '<svg class="mt-0.5 h-5 w-5" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m5 12 4 4L19 6"/></svg>'; const label = document.createElement('span'); label.className='min-w-0 break-words'; label.textContent=entry; li.append(marker,label); target.append(li); }
    }
    text(root, '[data-detail-code]', `QT-${value.id}`);
    text(root, '[data-detail-date]', date(value.published_at));
    text(root, '[data-summary-modality]', detailModality || 'No especificada');
    text(root, '[data-summary-code]', `QT-${value.id}`);
    text(root, '[data-summary-area]', value.area || 'No especificada');
    text(root, '[data-detail-description]', value.description || 'Descripción no especificada.');
    text(root, '[data-detail-experience]', value.experience_required || 'El reclutador no ha especificado la experiencia requerida.');
    text(root, '[data-detail-education]', value.education_required || 'El reclutador no ha especificado la formación requerida.');
    const list = el('[data-detail-requirements]'); list.replaceChildren();
    for (const requirement of value.requirements) {
      const item = document.createElement('li');
      item.className = 'flex items-start gap-3';
      const icon = document.createElement('span');
      icon.className = 'mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-sky-100 text-sky-800 dark:bg-slate-800 dark:text-sky-300';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m5 12 4 4L19 6"/></svg>';
      const description = document.createElement('span');
      description.className = 'min-w-0 whitespace-pre-wrap break-words';
      description.textContent = requirement.description;
      item.append(icon, description); list.append(item);
    }
    if (!value.requirements.length) { const item = document.createElement('li'); item.textContent = 'Requisitos no especificados.'; list.append(item); }
    link(root, '[data-apply]', '/postulante/postular?id=' + encodeURIComponent(value.id));
    el('[data-job-detail]').hidden = false;
  };
  async function runListAction(item: Job, action: 'close'|'delete', trigger: HTMLButtonElement) {
    if (busy || !session) return;
    if (action === 'delete' && typeof item.applicant_count === 'number' && item.applicant_count > 0) {
      notice('No puedes eliminar esta oferta porque tiene postulaciones. Puedes cerrar la recepción sin perder sus registros.');
      feedback.focus(); return;
    }
    busy = true;
    trigger.focus();
    try {
      const accepted = await confirm(action === 'close' ? '¿Cerrar esta oferta?' : '¿Eliminar esta oferta?',
        action === 'close' ? `«${item.title}» dejará de recibir postulaciones y no podrá reabrirse.` : `Se eliminará «${item.title}» y sus requisitos. No se pueden eliminar ofertas con registros asociados.`,
        action === 'close' ? 'Continuar' : 'Continuar');
      if (!accepted || !session) { if (session) senalDeAccion('cancelacion'); return; }
      const confirmed = await confirm(action === 'close' ? 'Confirma el cierre' : 'Confirma la eliminación',
        action === 'close' ? 'El cierre no puede deshacerse. Las postulaciones existentes se conservarán.' : 'La eliminación es permanente y no podrá deshacerse.',
        action === 'close' ? 'Sí, cerrar oferta' : 'Sí, eliminar oferta');
      if (!confirmed || !session) return;
      root?.setAttribute('aria-busy','true');
      trigger.disabled = true;
      senalDeAccion('progreso');
      const run = epoch;
      if (action === 'close') await ofertas.transition(item.id, 'close');
      else await ofertas.remove(item.id);
      if (!session || run !== epoch) return;
      await loadList();
      if (!session) return;
      showToast(action === 'close' ? 'Las postulaciones existentes se conservan.' : 'La oferta fue eliminada.', 'success', {title:action === 'close'?'Oferta cerrada':'Oferta eliminada'});
      feedback.focus();
    } catch (error) {
      if (session) { failure(error); feedback.focus(); }
    } finally {
      busy = false;
      root?.removeAttribute('aria-busy');
      if (trigger.isConnected) trigger.disabled = false;
    }
  }
  const loadList = async (retrying = false) => {
    syncList();
    if(owned)for(const create of document.querySelectorAll<HTMLAnchorElement>('[data-create-header],[data-empty-create]'))create.href=withReturnTo('/reclutador/nueva-oferta');
    const run = ++epoch, loading = el('[data-job-list-loading]'), list = el('[data-job-list]');
    listLoading=true;resultPanel?.setAttribute('aria-busy','true');
    el<HTMLButtonElement>('[data-page-prev]').disabled=true;el<HTMLButtonElement>('[data-page-next]').disabled=true;
    loading.hidden = retrying; if(owned && createHeader)createHeader.hidden=false; clearActionMenus(); list.replaceChildren(); el('[data-job-empty]').hidden = true; listError && (listError.hidden = true);
    if (serviceError && !retrying) serviceError.hidden = true;
    if (serviceRetry) { serviceRetry.disabled = retrying; serviceRetry.setAttribute('aria-busy', String(retrying)); text(serviceRetry, '[data-retry-label]', retrying ? 'Reintentando…' : 'Reintentar'); }
    if (resultPanel && !retrying) resultPanel.hidden = false;
    listControls.forEach(control => control.hidden = control===search ? false : true);
    el('[data-job-pagination]').hidden = true; el('[data-job-count]').textContent = '';
    feedback.hidden = true; recovery.hidden = true;
    const params = new URLSearchParams(query); params.set('page', String(page)); params.set('page_size', '20');
    el('[data-reset-search]').hidden = !query.toString();
    try {
      const result = await ofertas.list(owned, params);
      if (run !== epoch || !session) return;
      if (serviceError) serviceError.hidden = true;
      if (resultPanel) resultPanel.hidden = false;
      if (!result.items.length && page > 1) { page = Math.max(1, Math.ceil(result.total / result.page_size)); await loadList(); return; }
      for (const item of result.items) {
        const fragment = el<HTMLTemplateElement>(owned ? '[data-job-row-template]' : '[data-job-card-template]').content.cloneNode(true) as DocumentFragment;
        const href = owned ? withReturnTo(`/reclutador/postulantes?job=${encodeURIComponent(item.id)}`) : `/postulante/oferta?id=${encodeURIComponent(item.id)}`;
        text(fragment, '[data-job-link]', item.title); link(fragment, '[data-job-link]', href);
        text(fragment, '[data-job-date]', date(item.published_at));
        if (owned) {
          text(fragment, '[data-job-meta]', `QT-${item.id} · ${item.area || 'Área no especificada'}`);
          text(fragment, '[data-job-status]', labels[item.status] ?? item.status);
          text(fragment, '[data-job-applicant-count]', typeof item.applicant_count === 'number' ? String(item.applicant_count) : 'No disponible');
          fragment.querySelector<HTMLElement>('[data-job-status]')!.dataset.status = item.status;
          const row = fragment.querySelector<HTMLTableRowElement>('tr')!;
          const titleLink = fragment.querySelector<HTMLAnchorElement>('[data-job-link]')!;
          const quick = fragment.querySelector<HTMLAnchorElement>('[data-job-quick]');
          const editHref = withReturnTo(`/reclutador/editar-oferta?id=${encodeURIComponent(item.id)}`);
          if(quick){quick.href=editHref;quick.setAttribute('aria-label','Gestionar '+item.title);}
          const partial = fragment.querySelector<HTMLElement>('[data-job-completeness]');
          if(partial){partial.hidden=item.status!=='DRAFT'||(!!item.description&&item.requirements.length>0);partial.textContent='Completa la descripción y los requisitos antes de publicar.';}
          row.addEventListener('click', event => {
            if((event.target as Element).closest('a,button,input,select,textarea') || window.getSelection()?.toString())return;
            if(event.ctrlKey||event.metaKey||event.shiftKey)window.open(href,'_blank','noopener');
            else titleLink.click();
          });
          const trigger = fragment.querySelector<HTMLButtonElement>('[data-actions-trigger]')!;
          const menuFragment = el<HTMLTemplateElement>('[data-action-menu-template]').content.cloneNode(true) as DocumentFragment;
          const menu = menuFragment.querySelector<HTMLElement>('[data-action-menu]')!;
          menu.id = 'job-actions-' + item.id;
          trigger.setAttribute('aria-controls', menu.id);
          trigger.setAttribute('aria-label', `Acciones para ${item.title}`);
          link(menuFragment, '[data-job-edit]', editHref);
          link(menuFragment, '[data-job-exams]', '/reclutador/examenes?job=' + encodeURIComponent(item.id));
          link(menuFragment, '[data-job-applicants]', href);
          menuFragment.querySelector('[data-job-edit]')!.setAttribute('aria-label', `Gestionar ${item.title}`);
          menuFragment.querySelector('[data-job-applicants]')!.setAttribute('aria-label', `Ver currículums de ${item.title}`);
          el('[data-action-menus]').append(menuFragment);
          list.append(fragment);
          const actions = initJobActions(trigger, menu);
          actionMenus.push(actions.destroy);
          const closeButton = menu.querySelector<HTMLButtonElement>('[data-job-close-action]')!;
          closeButton.hidden = item.status !== 'PUBLISHED';
          closeButton.addEventListener('click', () => { actions.close(); void runListAction(item, 'close', trigger); });
          menu.querySelector<HTMLButtonElement>('[data-job-delete-action]')!.addEventListener('click', () => { actions.close(); void runListAction(item, 'delete', trigger); });
          continue;
        } else {
          text(fragment, '[data-job-area]', item.area || 'Área no especificada');

          const parts = (item.location ?? '').split(' · ');
          const modality = item.modality || parts[parts.length - 1];
          const isModality = !!item.modality || ['Remoto', 'Presencial', 'Híbrido'].includes(modality);
          const badge = fragment.querySelector<HTMLElement>('[data-job-modality]')!;
          badge.hidden = !isModality; badge.textContent = isModality ? modality : '';
          text(fragment, '[data-job-location]', (isModality && !item.modality ? parts.slice(0, -1).join(' · ') : item.location) || 'Ubicación no especificada');
          text(fragment, '[data-job-description]', item.description || 'Consulta el detalle para conocer los requisitos de esta oportunidad.');
          link(fragment, '[data-job-view]', href);
          fragment.querySelector('[data-job-view]')!.setAttribute('aria-label', `Ver oferta: ${item.title}`);
        }
        list.append(fragment);
      }
      el('[data-job-count]').textContent = `${result.total} ${result.total === 1 ? 'oferta encontrada' : 'ofertas encontradas'}`;
      const empty = result.items.length === 0;
      el('[data-job-empty]').hidden = !empty;
      listControls.forEach(control => control.hidden = control===search ? false : empty);
      if(owned){
        if(createHeader)createHeader.hidden=empty&&!query.toString();
        const emptyCreate=root.querySelector<HTMLElement>('[data-empty-create]'),emptyReset=root.querySelector<HTMLElement>('[data-empty-reset]');
        if(emptyCreate)emptyCreate.hidden=!!query.toString();if(emptyReset)emptyReset.hidden=!query.toString();
      }
      if (empty) {
        text(root, '[data-empty-title]', query.toString() ? 'No encontramos ofertas con esos filtros' : owned ? 'Tu próxima contratación empieza aquí' : 'Aún no hay ofertas publicadas');
        text(root, '[data-empty-text]', query.toString() ? 'Prueba con otro cargo o limpia los filtros para ver las ofertas disponibles.' : owned ? 'Crea tu primera oferta. Puedes guardarla como borrador y completarla cuando estés listo.' : 'Vuelve más adelante para conocer nuevas oportunidades.');
      }
      const pages = Math.max(1, Math.ceil(result.total / result.page_size));
      totalPages=pages;
      el('[data-job-pagination]').hidden = empty;
      el('[data-page-label]').textContent = `Página ${page} de ${pages}`;
      el<HTMLButtonElement>('[data-page-prev]').disabled = page <= 1;
      el<HTMLButtonElement>('[data-page-next]').disabled = page >= pages;
      if(!owned){
        el('[data-page-range]').textContent=empty?'':`Mostrando ${(page-1)*result.page_size+1}–${(page-1)*result.page_size+result.items.length} de ${result.total} ${result.total===1?'oferta':'ofertas'}`;
        el('[data-page-prev]').title=page<=1?'Ya estás en la primera página':'Ir a la página anterior';
        el('[data-page-next]').title=page>=pages?'Ya estás en la última página':'Ir a la página siguiente';
        if(focusList && !empty){
          focusList=false;
          const firstLink=list.querySelector<HTMLAnchorElement>('[data-job-link]');
          firstLink?.focus({preventScroll:true});
          search?.scrollIntoView({block:'start',behavior:'instant'});
        }
      }
    } catch (error) { if (run === epoch) {
      if (error instanceof ApiError && (error.status === 401 || ['ACCOUNT_INACTIVE', 'FORBIDDEN'].includes(error.code ?? ''))) { document.dispatchEvent(new CustomEvent('qori:auth-error', { detail: error })); }
      else if (error instanceof ApiError && error.status >= 500 && serviceError) { feedback.hidden = true; recovery.hidden = true; serviceError.hidden = false; if(resultPanel) resultPanel.hidden = true; }
      else if (listError) { feedback.hidden = true; recovery.hidden = true; if(serviceError) serviceError.hidden = true; if(resultPanel) resultPanel.hidden = false; listError.hidden = false; text(listError, '[data-job-list-error-text]', !navigator.onLine ? 'No hay conexión. Tu búsqueda sigue aquí; vuelve a intentarlo cuando se restablezca la red.' : 'No se pudieron cargar las ofertas. Comprueba la conexión y vuelve a intentarlo.'); }
      else failure(error, true);
    } }
    finally { if (run === epoch) {listLoading=false;loading.hidden = true;resultPanel?.removeAttribute('aria-busy');if(serviceRetry){serviceRetry.disabled=false;serviceRetry.setAttribute('aria-busy','false');text(serviceRetry,'[data-retry-label]','Reintentar');}} }
  };
  const load = async () => {
    if (!session) return;
    if (view === 'list') { await loadList(); return; }
    if (view === 'new' && !job) { fillEditor(); return; }
    const run = ++epoch;
    feedback.hidden = true; recovery.hidden = true;
    el('[data-job-loading]').hidden = false;
    try {
      if (!/^[1-9]\d{0,19}$/.test(id)) throw new ApiError('El enlace de la oferta no es válido. Vuelve al listado y selecciona una oferta.', 404);
      const value = await ofertas.detail(owned, id);
      if (run !== epoch || !session) return;
      job = value;
      if (form) fillEditor(); else fillDetail(value);
    } catch (error) { if (run === epoch) failure(error, true); }
    finally { if (run === epoch) el('[data-job-loading]').hidden = true; }
  };
  const confirm = async (title: string, message: string, action: string) => {
    if (!dialog) return false;
    text(root, '#job-confirm-title', title); text(root, '#job-confirm-text', message);
    text(root, '[data-job-confirm-action]', action); dialog.returnValue = 'cancel'; dialog.showModal();
    await new Promise<void>(resolve => dialog.addEventListener('close', () => resolve(), { once: true }));
    return dialog.returnValue === 'confirm' && !!session;
  };
  const setBusy = (value: boolean) => {
    busy = value; el<HTMLFieldSetElement>('[data-job-fields]').disabled = value;
    form?.setAttribute('aria-busy', String(value)); updateDirty();
  };
  if(form){
    const actions=form.querySelector<HTMLElement>('[data-job-actions]')!;
    const container=root.querySelector<HTMLElement>('[data-job-editor]')!;
    const size=new ResizeObserver(()=>container.style.paddingBottom=(actions.offsetHeight+24)+'px');
    size.observe(actions);
    form.addEventListener('focusin',event=>{
      const target=event.target;
      if(!(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement))return;
      requestAnimationFrame(()=>{
        if(target.getBoundingClientRect().bottom>actions.getBoundingClientRect().top)target.scrollIntoView({block:'center',behavior:'instant'});
      });
    });
window.addEventListener('pagehide',()=>size.disconnect());
  }
  form?.addEventListener('input', updateDirty);
  form?.addEventListener('change', updateDirty);
  form?.querySelectorAll<HTMLButtonElement>('[data-description-format]').forEach(button => button.addEventListener('click', () => {
    const description = field('description') as HTMLTextAreaElement;
    const start = description.selectionStart, end = description.selectionEnd;
    const selected = description.value.slice(start, end);
    const mark = button.dataset.descriptionFormat === 'bold' ? '**' : button.dataset.descriptionFormat === 'italic' ? '_' : '- ';
    const insertion = button.dataset.descriptionFormat === 'list' ? mark + selected : mark + selected + mark;
    if (description.value.length - (end - start) + insertion.length > description.maxLength) return;
    description.setRangeText(insertion, start, end, 'select'); description.focus(); updateDirty();
  }));
  form?.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !session || !form.reportValidity()) return;
    const body = read();
    if ([body.responsibilities, body.benefits].some(values => values.length > 50 || values.some(value => value.length > 1000))) { wizard?.show(body.responsibilities.length > 50 || body.responsibilities.some(value => value.length > 1000) ? 1 : 2, true); notice('Revisa las funciones y beneficios: máximo 50 elementos de 1000 caracteres por sección.'); return; }
    if (body.requirements.length > 50 || body.requirements.some(item => item.description.length > 1000)) {
      wizard?.show(1); notice('Revisa los requisitos: máximo 50 líneas, con hasta 1000 caracteres cada una.'); field('requirements').focus(); return;
    }
    const run = epoch, creating = !job;
    setBusy(true); senalDeAccion('progreso'); feedback.hidden = true; el('[data-save-job]').textContent = 'Guardando…';
    try {
      const saved = job ? await ofertas.update(job.id, body) : await ofertas.create(body);
      if (run !== epoch || !session) return;
      job = saved; id = saved.id;hasSaved=true;fillEditor();wizard?.markSaved();feedback.hidden=true;
      if (creating) {
        history.replaceState(history.state, '', withReturnTo(`/reclutador/editar-oferta?id=${encodeURIComponent(id)}`,returnDestination('/reclutador/ofertas')));
        document.querySelector('h1')!.textContent = 'Gestionar oferta';
      }
      el('[data-dirty-message]').focus({preventScroll:true});
    } catch (error) { if (run === epoch) { failure(error);feedback.focus();feedback.scrollIntoView({block:'center',behavior:'instant'}); } }
    finally { if (session) { setBusy(false); publication(); } }
  });
  root.querySelector('[data-discard-job]')?.addEventListener('click', async () => {
    if (busy || !dirty) return;
    if (await confirm('¿Descartar los cambios?', 'Se recuperará la última versión guardada de esta oferta.', 'Descartar cambios')) { fillEditor(); feedback.hidden = true; field('title').focus(); }
  });
  for (const action of ['publish', 'close'] as const) {
    root.querySelector(`[data-${action}-job]`)?.addEventListener('click', async event => {
      if (!job || busy || dirty || !session) return;
      const accepted = await confirm(action === 'publish' ? '¿Publicar esta oferta?' : '¿Cerrar esta oferta?',
        action === 'publish' ? `«${job.title}» será visible para los postulantes.` : `«${job.title}» dejará de estar disponible. No podrás reabrirla.`,
        action === 'publish' ? 'Publicar oferta' : 'Cerrar oferta');
      if (!accepted || busy || !job || dirty) return;
      if (action === 'close' && !await confirm('Confirma el cierre', 'El cierre no puede deshacerse. Las postulaciones existentes se conservarán.', 'Sí, cerrar oferta')) return;
      const actionButton=event.currentTarget as HTMLButtonElement;
      const shimmerTimeout=window.setTimeout(()=>{ actionButton.classList.add('ui-button-loading'); actionButton.setAttribute('aria-busy','true'); },220);
      const run = epoch; setBusy(true); senalDeAccion('progreso');
      try {
        const value = await ofertas.transition(job.id, action);
        if (run !== epoch || !session) return;
        job = value; fillEditor();
        showToast(action === 'publish' ? 'Los postulantes ya pueden consultarla.' : 'Ya no aparece entre las oportunidades disponibles.', 'success', {title:action === 'publish'?'Oferta publicada':'Oferta cerrada'});
        feedback.focus();
      } catch (error) { if (run === epoch) { failure(error); feedback.focus(); } }
      finally { window.clearTimeout(shimmerTimeout); actionButton.classList.remove('ui-button-loading'); actionButton.removeAttribute('aria-busy'); if (session) setBusy(false); }
    });
  }
  root.querySelector('[data-finish-job]')?.addEventListener('click', async () => {
    if (!job || busy || dirty || !session || job.process_finished_at) return;
    const accepted = await confirm('¿Finalizar el proceso?', 'Se cerrará la recepción de postulaciones y comenzará el plazo de conservación. Esta acción no puede deshacerse.', 'Finalizar proceso');
    if (!accepted || !job || busy || !session) return;
    const run = epoch; setBusy(true);
    try {
      const result = await ofertas.finish(job.id);
      if (run !== epoch || !session) return;
      job = { ...job, status: 'CLOSED', process_finished_at: result.finished_at };
      fillEditor(); notice('Proceso finalizado. Se registró la fecha de finalización.', 'success'); feedback.focus();
    } catch (error) { if (run === epoch) { failure(error); feedback.focus(); } }
    finally { if (session) setBusy(false); }
  });
  search?.addEventListener('submit', event => {
    event.preventDefault(); if (busy || !session) return; clearTimeout(searchTimer);focusList=false; query = new URLSearchParams();
    const data = new FormData(search);
    for (const name of ['q', 'status']) { const value = String(data.get(name) ?? '').trim(); if (value) query.set(name, value); }
    page = 1; void load();
  });
  if(search){
    const field=search.querySelector<HTMLInputElement>('[name=q]')!;
    field.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>search.requestSubmit(),300);});
    searchChips.forEach(chip=>chip.addEventListener('click',()=>{
      if(busy)return;
      const status=search.elements.namedItem('status') as HTMLInputElement;
      status.value=chip.dataset.statusChip??'';
      searchChips.forEach(item=>item.setAttribute('aria-pressed',String(item===chip)));
      search.requestSubmit();
    }));
  }
  const resetSearch = () => {
    if(busy || !session)return;clearTimeout(searchTimer);focusList=false;search?.reset();statusFilter?.reset();
    searchChips.forEach(chip=>chip.setAttribute('aria-pressed',String(chip.dataset.statusChip==='')));
    query=new URLSearchParams();page=1;void load();
  };
  root.querySelector('[data-empty-reset]')?.addEventListener('click',resetSearch);
  root.querySelector('[data-reset-search]')?.addEventListener('click',resetSearch);
  const changePage=(direction:number)=>{
    if(busy || listLoading || !session || page+direction<1 || page+direction>totalPages)return;
    clearTimeout(searchTimer);page+=direction;focusList=!owned;syncList(true);void load();
  };
  root.querySelector('[data-page-prev]')?.addEventListener('click', () => changePage(-1));
  root.querySelector('[data-page-next]')?.addEventListener('click', () => changePage(1));
  listError?.querySelector('[data-job-list-retry]')?.addEventListener('click', () => void loadList());
  serviceRetry?.addEventListener('click', () => void loadList(true));
  el('[data-job-retry]').addEventListener('click', () => void load());
  document.addEventListener('qori:session', event => { session = (event as CustomEvent<Session>).detail; void load(); });
  document.addEventListener('qori:session-cleared', () => {
    if(createHeader)createHeader.hidden=true;clearTimeout(searchTimer);epoch++; session = undefined; job = undefined;hasSaved=false; dirty = false; busy = false;listLoading=false;focusList=false; form?.reset();wizard?.reset(); dialog?.close();
    clearActionMenus(); root.querySelector('[data-job-list]')?.replaceChildren();
    root.querySelector('[data-job-detail]')?.setAttribute('hidden', '');
    root.querySelector('[data-job-editor]')?.setAttribute('hidden', '');
    feedback.hidden = true; recovery.hidden = true;
  });
  document.addEventListener('qori:before-logout', event => {
    const guard = (event as CustomEvent<{ allowed: Promise<boolean> }>).detail;
    if (busy) { notice('Espera a que termine el guardado antes de cerrar sesión.'); guard.allowed = Promise.resolve(false); }
    else if (dirty) guard.allowed = confirm('¿Cerrar sesión sin guardar?', 'Los cambios pendientes de esta oferta se perderán. Cancela para volver al formulario y guardarlos.', 'Cerrar sesión');
  });
  window.addEventListener('beforeunload', event => { if (dirty || busy) { event.preventDefault(); } });
}
