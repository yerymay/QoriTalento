import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const base = process.env.QORI_BASE_URL ?? 'http://127.0.0.1:3009';
const output = resolve('..', 'docs-mvp', 'evidencias', 'recuperacion');
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });

async function capture(page, state) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => {
        localStorage.setItem('qori-theme', value);
        document.documentElement.classList.toggle('dark', value === 'dark');
      }, theme);
      await page.waitForTimeout(220);
      await page.locator('astro-dev-toolbar').evaluateAll(elements => elements.forEach(element => element.remove()));
      if (state === '404' || state.startsWith('500-')) {
        const audit = await page.evaluate(state => {
          const rgb = value => {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 1;
            const context = canvas.getContext('2d');
            context.fillStyle = value;
            context.fillRect(0, 0, 1, 1);
            return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(channel => {
            const normalized = channel / 255;
            return normalized <= .04045 ? normalized / 12.92 : ((normalized + .055) / 1.055) ** 2.4;
          });
          };
          const luminance = value => rgb(value).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
          const contrast = (front, back) => {
            const values = [luminance(front), luminance(back)].sort((a, b) => b - a);
            return (values[0] + .05) / (values[1] + .05);
          };
          const color = selector => getComputedStyle(document.querySelector(selector)).color;
          const background = selector => getComputedStyle(document.querySelector(selector)).backgroundColor;
          if (document.querySelector('.error500-card') && state !== '404') {
            return {
              overflow: document.documentElement.scrollWidth > innerWidth,
              cardWidth: document.querySelector('.error500-card').getBoundingClientRect().width,
              title: contrast(color('.error500-card h1, .error500-card h2'), background('.error500-card')),
              description: contrast(color('.error500-card .error404-description'), background('.error500-card')),
              badge: contrast(color('.error500-status'), background('.error500-card')),
              footer: contrast(color('.error500-footer'), background('.error500-card')),
              primary: contrast(color('.error500-retry'), background('.error500-retry')),
            };
          }
          return {
            overflow: document.documentElement.scrollWidth > innerWidth,
            cardWidth: document.querySelector('.error404-card').getBoundingClientRect().width,
            title: contrast(color('.error404-card h1'), background('.error404-card')),
            description: contrast(color('.error404-description'), background('.error404-card')),
            navigation: contrast(color('.error404-nav a'), background('.error404-header')),
            badge: contrast(color('.error404-label'), background('.error404-card')),
            primary: contrast(color('.error404-action-primary'), background('.error404-action-primary')),
          };
        }, state);
        if (audit.overflow || audit.cardWidth > 560 || Object.entries(audit).some(([key, value]) => !['overflow', 'cardWidth'].includes(key) && value < 4.5)) throw new Error(`${state}: contraste o disposición incorrectos: ${JSON.stringify(audit)}`);
      }
      await page.screenshot({ path: resolve(output, `${state}-${width}-${theme}.png`), fullPage: true });
    }
  }
}

try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const missing = await page.goto(`${base}/ruta-inexistente-de-prueba`);
  if (missing?.status() !== 404 || !await page.getByRole('heading', { name: 'No encontramos esta página' }).isVisible()) throw new Error('404 no visible');
  await capture(page, '404');
  await page.locator('[data-error404-theme]').click();
  if (await page.locator('html.dark').count()) throw new Error('El cambio de tema no funcionó');
  await page.getByRole('link', { name: 'Volver al inicio' }).click();
  if (new URL(page.url()).pathname !== '/') throw new Error('404 sin retorno al inicio');

  const page500 = await context.newPage();
  await page500.goto(`${base}/500`);
  if (!await page500.getByRole('heading', { name: 'No pudimos cargar las ofertas ahora mismo' }).isVisible()) throw new Error('Vista 500 no visible');
  await capture(page500, '500-pagina');
  await page500.close();

  await page.goto(`${base}/login`);
  const input = page.locator('input[type="email"]');
  await input.fill('persona@ejemplo.com');
  await context.setOffline(true);
  if (!await page.getByText('Sin conexión a internet').isVisible()) throw new Error('Aviso sin red no visible');
  if (await input.inputValue() !== 'persona@ejemplo.com') throw new Error('Se perdió el formulario');
  await capture(page, 'sin-red');
  await context.setOffline(false);
  if (!await page.getByText('Conexión restablecida', { exact: true }).first().isVisible()) throw new Error('No se informó la recuperación');
  await context.setOffline(true);
  await page.waitForTimeout(4200);
  if (!await page.locator('[data-connection-region]').isVisible()) throw new Error('Un temporizador anterior ocultó el aviso sin conexión');
  await context.setOffline(false);
  await page.locator('[data-connection-region]').waitFor({ state: 'hidden' });
  if (await input.inputValue() !== 'persona@ejemplo.com') throw new Error('Se perdió el formulario al recuperar la conexión');

  let available = false;
  let retryRequests = 0;
  let lastJobsRequest = '';
  const session = { user: { id: '1', name: 'Persona de prueba', email: 'persona@ejemplo.com', role: 'CANDIDATE', kind: null, account_state: 'ACTIVE' }, expires_at: new Date(Date.now() + 3600000).toISOString() };
  await page.route('**/api/v1/me', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }));
  await page.route('**/api/v1/auth/session/refresh', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }));
  await page.route('**/api/v1/jobs?**', async route => { lastJobsRequest = route.request().url(); if (available) { retryRequests++; await new Promise(resolve => setTimeout(resolve, 800)); } await route.fulfill(available ? { status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0, page: 1, page_size: 20 }) } : { status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'detalle interno privado' } }) }); });
  await page.goto(`${base}/postulante/ofertas`);
  await page.locator('[data-job-service-error]').waitFor({ state: 'visible' });
  const search = page.locator('[data-job-search] [name="q"]');
  const searchResponse = page.waitForResponse(response => response.url().includes('/api/v1/jobs?') && new URL(response.url()).searchParams.get('q') === 'Analista');
  await search.fill('Analista');
  await searchResponse;
  await page.waitForTimeout(500);
  await page.locator('[data-job-service-error]').waitFor({ state: 'visible' });
  if (!await page.getByText('Ocurrió un problema temporal al consultar el servicio. Tus filtros y tu sesión siguen disponibles.').isVisible()) throw new Error('Mensaje 500 incorrecto');
  if (await page.getByText('detalle interno privado').count()) throw new Error('Se filtró un detalle técnico');
  await capture(page, '500-ofertas');
  available = true;
  await page.locator('[data-job-service-error] [data-job-list-retry]').click();
  if (!await page.getByRole('button', { name: 'Reintentando…' }).isDisabled()) throw new Error('Falta estado de carga del reintento');
  await page.waitForFunction(() => !document.querySelector('[data-job-empty]')?.hasAttribute('hidden'));
  if (await page.locator('[data-job-service-error]').isVisible()) throw new Error('La tarjeta 500 siguió visible después del reintento');
  if (retryRequests !== 1 || new URL(lastJobsRequest).searchParams.get('q') !== 'Analista' || await search.inputValue() !== 'Analista') throw new Error(`El reintento duplicó la petición o perdió la búsqueda: ${JSON.stringify({ retryRequests, lastJobsRequest, input: await search.inputValue() })}`);
  console.log(`Validación completa. Capturas: ${output}`);
} finally {
  await browser.close();
}
