/** Destinos internos del recorrido de reclutamiento; nunca redirige a otra web. */
const destinations: Record<string,string> = {
  '/reclutador/resumen':'Resumen',
  '/reclutador/ofertas':'Mis ofertas',
  '/reclutador/postulantes':'currículums de la oferta',
  '/reclutador/resultados':'Resultados y comparación',
  '/reclutador/evaluacion':'la evaluación',
};
export const currentLocation = () => location.pathname + location.search;
export function internalReturn(value: string | null): string | null {
  if (!value || value.length > 6000 || !value.startsWith('/') || value.startsWith('//')) return null;
  try {
    const url = new URL(value, location.origin);
    return url.origin === location.origin && destinations[url.pathname] ? url.pathname + url.search : null;
  } catch { return null; }
}
export function withReturnTo(href: string, from = currentLocation()): string {
  const url = new URL(href, location.origin), destination = internalReturn(from);
  if (destination) url.searchParams.set('return_to', destination);
  return url.pathname + url.search;
}
export function returnDestination(fallback: string): string {
  return internalReturn(new URLSearchParams(location.search).get('return_to')) ?? fallback;
}
export function setBackLink(link: HTMLAnchorElement, destination: string) {
  const label = destinations[new URL(destination, location.origin).pathname] ?? 'Mis ofertas';
  link.href = destination;
  const copy = link.querySelector('[data-back-label]');
  if (copy) copy.textContent = 'Volver a ' + label;
  else link.textContent = 'Volver a ' + label;
  const breadcrumb = document.querySelector<HTMLAnchorElement>('[data-navigation-parent]');
  if (breadcrumb) {
    breadcrumb.href = destination; breadcrumb.removeAttribute('data-i18n');
    breadcrumb.textContent = label.charAt(0).toLocaleUpperCase('es') + label.slice(1);
  }
}
/** Los filtros reemplazan la entrada actual; cada página agrega una entrada recorrible. */
export function listLocation(query: URLSearchParams, keys: string[], push = false) {
  const url = new URL(location.href);
  for (const key of keys) {
    const value = query.get(key);
    if (!value || (key === 'page' && value === '1')) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href !== location.href) history[push ? 'pushState' : 'replaceState'](history.state, '', url);
}
