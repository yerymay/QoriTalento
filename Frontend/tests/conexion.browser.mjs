import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const base = process.env.QORI_BASE_URL ?? 'http://127.0.0.1:3009';
const output = resolve('..', 'docs-mvp', 'evidencias', 'conexion');
await mkdir(output, { recursive: true });
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const session = { user: { id: '1', name: 'Persona de prueba', email: 'persona@ejemplo.com', role: 'RECRUITER', kind: 'COMPANY', account_state: 'ACTIVE' }, expires_at: new Date(Date.now() + 3600000).toISOString() };
  await page.route('**/api/v1/me', route => route.fulfill({ json: session }));
  await page.route('**/api/v1/auth/session/refresh', route => route.fulfill({ json: session }));
  await page.route('**/api/v1/recruiter/jobs?**', route => route.fulfill({ json: { items: [], total: 0, page: 1, page_size: 20 } }));
  await page.goto(`${base}/reclutador/ofertas`);
  await page.locator('[data-private]').waitFor({ state: 'visible' });
  const banner = page.locator('[data-connection-region]');
  const header = page.locator('[data-workspace] > div > header');
  await page.waitForFunction(() => {
    const container = document.querySelector('[data-connection-container]');
    const topbar = document.querySelector('[data-workspace] > div > header');
    return container?.parentElement === topbar?.parentElement && !!(topbar.compareDocumentPosition(container) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  await context.setOffline(true);
  await banner.waitFor({ state: 'visible' });
  if (await banner.innerText() !== 'Sin conexión a internet') throw new Error('Estado sin conexión incorrecto');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    for (const theme of ['light', 'dark']) {
      await page.evaluate(value => document.documentElement.classList.toggle('dark', value === 'dark'), theme);
      await page.locator('astro-dev-toolbar').evaluateAll(elements => elements.forEach(element => element.remove()));
      await page.screenshot({ path: resolve(output, `sin-red-${width}-${theme}.png`), fullPage: true });
    }
  }
  await context.setOffline(false);
  await page.getByText('Conexión restablecida', { exact: true }).first().waitFor({ state: 'visible' });
  await context.setOffline(true);
  await page.waitForTimeout(4200);
  if (!await banner.isVisible() || await banner.innerText() !== 'Sin conexión a internet') throw new Error('El aviso se ocultó durante una nueva desconexión');
  await context.setOffline(false);
  await banner.waitFor({ state: 'hidden', timeout: 6000 });
  console.log('Conexión: desconexión, reconexión y cambios rápidos verificados.');
} finally { await browser.close(); }
