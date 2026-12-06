import { resumenApi, type Resumen } from './resumen.service';
import { ApiError } from '../compartido/services/api';
import { initMenus } from '../compartido/components/ui/menu';

const labels: Record<string, string> = { PUBLISHED: 'Publicada', DRAFT: 'Borrador', CLOSED: 'Cerrada' };
const number = new Intl.NumberFormat('es-PE');
const date = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeZone: 'America/Lima' });

export function initResumen() {
  const root = document.querySelector<HTMLElement>('[data-summary]');
  if (!root) return;
  const el = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-summary-${name}]`)!;
  const create = document.querySelector<HTMLElement>('[data-summary-create]')!;
  let active = false, run = 0, disposeMenus = () => {};
  const render = ({ totals, recent_jobs }: Resumen) => {
    for (const key of ['published', 'applications', 'pending', 'advances'] as const) root.querySelector(`[data-summary-metric="${key}"]`)!.textContent = number.format(totals[key]);
    const next = totals.pending > 0
      ? { label: 'Revisión pendiente', title: 'Conoce a tu próximo gran talento', copy: 'Revisa los currículums, contrasta resultados y decide quién avanza.', action: 'Revisar postulantes', href: '/reclutador/resultados' }
      : totals.jobs === 0
        ? { label: 'Primeros pasos', title: 'Dale un lugar al talento en tu equipo', copy: 'Define el perfil que buscas y publica tu primera oportunidad.', action: 'Preparar una oferta', href: '/reclutador/nueva-oferta' }
        : totals.drafts > 0 && totals.published === 0 && totals.applications === 0
          ? { label: 'Por completar', title: 'Tu próxima oportunidad está en borrador', copy: 'Completa los requisitos y publica una oferta para empezar a recibir postulaciones.', action: 'Completar mis ofertas', href: '/reclutador/ofertas' }
          : totals.applications === 0
            ? { label: 'Sin postulaciones todavía', title: 'Tus ofertas ya tienen un lugar aquí', copy: 'Cuando recibas postulaciones, podrás revisar los perfiles y seguir su avance desde este resumen.', action: 'Consultar mis ofertas', href: '/reclutador/ofertas' }
            : { label: 'Revisión al día', title: 'Sigue acompañando tu proceso de selección', copy: 'Consulta los resultados y las decisiones registradas para cada postulante.', action: 'Ver resultados', href: '/reclutador/resultados' };
    el('next-label').textContent = next.label; el('next-title').textContent = next.title; el('next-copy').textContent = next.copy; el('next-action').textContent = next.action;
    el<HTMLAnchorElement>('next-link').href = next.href;
    disposeMenus(); el('rows').replaceChildren();
    const template = el<HTMLTemplateElement>('row');
    for (const job of recent_jobs) {
      const fragment = template.content.cloneNode(true) as DocumentFragment;
      const target = <T extends HTMLElement = HTMLElement>(name: string) => fragment.querySelector<T>(`[data-recent-${name}]`)!;
      const edit = '/reclutador/editar-oferta?id=' + encodeURIComponent(job.id), review = '/reclutador/postulantes?job=' + encodeURIComponent(job.id);
      target<HTMLAnchorElement>('title').href = edit; target('title').textContent = job.title;
      target('meta').textContent = `QT-${job.id} · ${job.area || 'Área por completar'}`;
      target('status').textContent = labels[job.status] ?? 'Estado no disponible'; target('status').dataset.status = job.status;
      target<HTMLAnchorElement>('applicants').href = review; target('applicants').textContent = number.format(job.applicant_count);
      target('applicants').setAttribute('aria-label', `Ver ${job.applicant_count} postulantes de ${job.title}`);
      target('date').textContent = job.published_at ? date.format(new Date(job.published_at)) : 'Sin publicar';
      if (job.published_at) target('date').setAttribute('datetime', job.published_at);
      target<HTMLAnchorElement>('edit').href = edit; target<HTMLAnchorElement>('review').href = review;
      const trigger = fragment.querySelector<HTMLButtonElement>('[data-ui-menu-trigger]')!, popup = fragment.querySelector<HTMLElement>('[role="menu"]')!;
      popup.id = 'summary-actions-' + job.id; popup.setAttribute('aria-label', 'Acciones de ' + job.title);
      trigger.setAttribute('aria-label', 'Acciones de ' + job.title); trigger.setAttribute('aria-controls', popup.id);
      el('rows').append(fragment);
    }
    disposeMenus = initMenus(el('rows'));
    el('table').hidden = !recent_jobs.length; el('empty').hidden = recent_jobs.length > 0;
    el('updated').textContent = 'Datos de todas tus ofertas · Actualizado a las ' + new Intl.DateTimeFormat('es-PE', { timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date());
  };
  const load = async () => {
    const current = ++run;
    root.setAttribute('aria-busy', 'true'); el('loading').hidden = false; el('content').hidden = true; el('error').hidden = true;
    try {
      const data = await resumenApi.read();
      if (!active || current !== run) return;
      render(data); el('content').hidden = false;
    } catch (error) {
      if (!active || current !== run) return;
      if (error instanceof ApiError && [401, 403].includes(error.status)) document.dispatchEvent(new CustomEvent('qori:auth-error', { detail: error }));
      else el('error').hidden = false;
    } finally {
      if (current === run) { el('loading').hidden = true; root.setAttribute('aria-busy', 'false'); }
    }
  };
  el('retry').addEventListener('click', () => { void load(); });
  document.addEventListener('qori:session', () => { if (active) return; active = true; create.hidden = false; void load(); });
  document.addEventListener('qori:session-cleared', () => {
    active = false; run++; disposeMenus(); create.hidden = true; el('content').hidden = true; el('rows').replaceChildren();
    root.querySelectorAll('[data-summary-metric]').forEach(metric => { metric.textContent = ''; });
    for (const name of ['next-label', 'next-title', 'next-copy', 'updated']) el(name).textContent = '';
  });
}
