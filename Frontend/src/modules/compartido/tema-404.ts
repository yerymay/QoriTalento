import { configurarTema } from './apariencia';

export function iniciarTema404() {
  const button = document.querySelector<HTMLButtonElement>('[data-error404-theme]');
  if (!button) return;
  const update = () => {
    const dark = document.documentElement.classList.contains('dark');
    button.setAttribute('aria-label', dark ? 'Activar modo claro' : 'Activar modo oscuro');
    button.setAttribute('title', dark ? 'Activar modo claro' : 'Activar modo oscuro');
  };
  button.addEventListener('click', () => {
    configurarTema(document.documentElement.classList.contains('dark') ? 'light' : 'dark');
    update();
  });
  document.addEventListener('qori:apariencia', update);
  update();
}
