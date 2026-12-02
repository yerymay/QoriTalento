export function iniciarEstadoConexion() {
  const container = document.querySelector<HTMLElement>('[data-connection-container]');
  const region = document.querySelector<HTMLElement>('[data-connection-region]');
  const announcement = document.querySelector<HTMLElement>('[data-connection-announcement]');
  const message = region?.querySelector<HTMLElement>('[data-connection-message]');
  const offlineIcon = region?.querySelector<SVGElement>('[data-connection-offline-icon]');
  const onlineIcon = region?.querySelector<SVGElement>('[data-connection-online-icon]');
  if (!container || !region || !announcement || !message || !offlineIcon || !onlineIcon) return;

  const header = document.querySelector('[data-workspace] > div > header, .error404-page > header');
  header?.insertAdjacentElement('afterend', container);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let offline = !navigator.onLine;
  const show = (isOffline: boolean) => {
    clearTimeout(timer);
    const text = isOffline ? 'Sin conexión a internet' : 'Conexión restablecida';
    region.dataset.state = isOffline ? 'offline' : 'online';
    region.classList.toggle('bg-amber-50', isOffline);
    region.classList.toggle('text-amber-950', isOffline);
    region.classList.toggle('border-amber-300', isOffline);
    region.classList.toggle('dark:bg-amber-950', isOffline);
    region.classList.toggle('dark:text-amber-100', isOffline);
    region.classList.toggle('dark:border-amber-700', isOffline);
    region.classList.toggle('bg-emerald-50', !isOffline);
    region.classList.toggle('text-emerald-950', !isOffline);
    region.classList.toggle('border-emerald-300', !isOffline);
    region.classList.toggle('dark:bg-emerald-950', !isOffline);
    region.classList.toggle('dark:text-emerald-100', !isOffline);
    region.classList.toggle('dark:border-emerald-700', !isOffline);
    offlineIcon.classList.toggle('hidden', !isOffline);
    onlineIcon.classList.toggle('hidden', isOffline);
    message.textContent = text;
    region.hidden = false;
    announcement.textContent = text;
    if (!isOffline) timer = setTimeout(() => { region.hidden = true; announcement.textContent = ''; }, 4000);
  };
  window.addEventListener('offline', () => { offline = true; show(true); });
  window.addEventListener('online', () => {
    if (!offline) return;
    offline = false;
    show(false);
    document.dispatchEvent(new Event('qori:network-restored'));
  });
  if (offline) show(true);
}
