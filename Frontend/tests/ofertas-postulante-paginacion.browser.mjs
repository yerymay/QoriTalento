// API simulada: comprueba la navegación sin consultar ni modificar datos reales.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://127.0.0.1:3009';
const output = '../.impeccable/review/ofertas-postulante-paginacion';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [], requests = [];
const jobs = Array.from({ length: 45 }, (_, index) => ({
  id: String(index + 1), title: index < 24 ? `Desarrollador/a frontend ${index + 1}` : `Analista de datos ${index - 23}`,
  area: 'Tecnología', location: 'Abancay', description: 'Construye soluciones accesibles y colabora con el equipo de producto.',
  modality: 'Híbrido', requirements: [{ description: 'Trabajo en equipo' }],
  status: 'PUBLISHED', published_at: '2026-12-15T12:00:00Z',
}));
let fail = false, hold = false, release;

async function setup(page) {
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const send = (status, json) => route.fulfill({ status, json });
    if (url.pathname.endsWith('/me') || url.pathname.endsWith('/auth/session/refresh')) return send(200, {
      user: { id: '1', name: 'Valeria Paredes', role: 'CANDIDATE', account_state: 'ACTIVE', kind: null },
      expires_at: new Date(Date.now() + 1800000).toISOString(),
    });
    assert.equal(route.request().method(), 'GET');
    assert.equal(url.pathname, '/api/v1/jobs');
    requests.push(url.search);
    if (hold) await new Promise(resolve => { release = resolve; });
    if (fail) return send(503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'Servicio temporalmente no disponible.' } });
    const q = url.searchParams.get('q') ?? '', pageNumber = Number(url.searchParams.get('page') ?? 1);
    const selected = q === 'unica' ? jobs.slice(0, 1) : jobs.filter(job => job.title.toLowerCase().includes(q));
    assert.equal(url.searchParams.get('page_size'), '20');
    assert.equal(url.searchParams.has('status'), false);
    return send(200, { items: selected.slice((pageNumber - 1) * 20, pageNumber * 20), total: selected.length, page: pageNumber, page_size: 20 });
  });
}

const rows = page => page.locator('[data-job-list] > li');
async function checkPage(page, number, total, count) {
  await expect(rows(page)).toHaveCount(count);
  await expect(page.locator('[data-page-label]')).toHaveText(`Página ${number} de ${total}`);
  await expect(page.locator('[data-job-results]')).not.toHaveAttribute('aria-busy');
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await setup(page);
  await page.goto(`${base}/postulante/ofertas?origen=inicio&status=DRAFT`);
  await checkPage(page, 1, 3, 20);
  await expect(page.locator('[data-page-prev]')).toBeDisabled();
  await expect(page.locator('[data-page-prev]')).toHaveAttribute('title', 'Ya estás en la primera página');
  await expect(page.locator('[data-page-range]')).toHaveText('Mostrando 1–20 de 45 ofertas');
  assert.equal(new URL(page.url()).searchParams.has('status'), false);

  // Una pulsación inicia una única carga; las pulsaciones repetidas no saltan páginas.
  hold = true;
  const before = requests.length;
  await page.locator('[data-page-next]').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => requests.length).toBe(before + 1);
  await expect(page.locator('[data-job-results]')).toHaveAttribute('aria-busy', 'true');
  await page.locator('[data-page-next]').dispatchEvent('click');
  await page.locator('[data-page-next]').dispatchEvent('click');
  assert.equal(requests.length, before + 1);
  hold = false; release();
  await checkPage(page, 2, 3, 20);
  await expect(rows(page).first().locator('[data-job-link]')).toBeFocused();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.locator('[data-page-range]')).toHaveText('Mostrando 21–40 de 45 ofertas');
  assert.equal(new URL(page.url()).searchParams.get('origen'), 'inicio');
  await page.locator('[data-page-next]').click();
  await checkPage(page, 3, 3, 5);
  await expect(page.locator('[data-page-next]')).toBeDisabled();
  await expect(page.locator('[data-page-next]')).toHaveAttribute('title', 'Ya estás en la última página');
  await expect(page.locator('[data-page-range]')).toHaveText('Mostrando 41–45 de 45 ofertas');
  await page.goBack(); await checkPage(page, 2, 3, 20);
  await page.goForward(); await checkPage(page, 3, 3, 5);
  await page.reload(); await checkPage(page, 3, 3, 5);

  const search = page.locator('#job-search');
  await search.fill('frontend');
  await checkPage(page, 1, 2, 20);
  await expect(page).toHaveURL(/q=frontend/);
  assert.equal(new URL(page.url()).searchParams.has('page'), false);
  await page.locator('[data-page-next]').click();
  await checkPage(page, 2, 2, 4);
  await page.reload(); await checkPage(page, 2, 2, 4);
  await expect(search).toHaveValue('frontend');
  await page.locator('[data-reset-search]').click(); await checkPage(page, 1, 3, 20);
  await search.fill('unica'); await checkPage(page, 1, 1, 1);
  await expect(page.locator('[data-job-pagination]')).toBeVisible();
  await expect(page.locator('[data-page-prev]')).toBeDisabled();
  await expect(page.locator('[data-page-next]')).toBeDisabled();
  await expect(page.locator('[data-page-range]')).toHaveText('Mostrando 1–1 de 1 oferta');
  await search.fill('sin coincidencias'); await expect(page.locator('[data-job-empty]')).toBeVisible();
  await expect(page.locator('[data-job-pagination]')).toBeHidden();

  // Recupera una página que ya no existe, conservando la búsqueda.
  await page.goto(`${base}/postulante/ofertas?q=frontend&page=99`);
  await checkPage(page, 2, 2, 4); await expect(page).toHaveURL(/page=2/);
  fail = true;
  await page.reload(); await expect(page.locator('[data-job-service-error]')).toBeVisible();
  await expect(page.locator('[data-job-pagination]')).toBeHidden();
  fail = false;
  await page.locator('[data-job-service-error] [data-job-list-retry]').click();
  await checkPage(page, 2, 2, 4); await expect(search).toHaveValue('frontend');

  for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(theme => { localStorage.setItem('qori-theme', theme); }, theme);
    await page.reload(); await checkPage(page, 2, 2, 4);
    await page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' });
    await page.evaluate(() => document.fonts.ready);
    await page.locator('[data-job-pagination]').scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const prev = await page.locator('[data-page-prev]').boundingBox(), next = await page.locator('[data-page-next]').boundingBox();
    assert.ok(prev.height >= 44 && next.height >= 44);
    assert.ok(Math.abs(prev.y - next.y) < 1, 'Anterior y Siguiente comparten fila');
    assert.ok(prev.x < next.x);
    const contrast = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      const rgba = color => { context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data]; };
      const luminance = color => rgba(color).slice(0, 3).map(value => {
        const channel = value / 255; return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
      return ['[data-page-range]', '[data-page-label]', '[data-page-prev]'].map(selector => {
        const element = document.querySelector(selector);
        let parent = element;
        while (parent && rgba(getComputedStyle(parent).backgroundColor)[3] === 0) parent = parent.parentElement;
        const values = [luminance(getComputedStyle(element).color), luminance(getComputedStyle(parent).backgroundColor)].sort((a, b) => b - a);
        return (values[0] + .05) / (values[1] + .05);
      });
    });
    assert.ok(contrast.every(ratio => ratio >= 4.5), `Contraste ${width}/${theme}: ${contrast}`);
    await page.screenshot({ path: `${output}/ofertas-${width}-${theme}.png`, animations: 'disabled' });
  }
  await page.evaluate(() => document.dispatchEvent(new CustomEvent('qori:session-cleared')));
  await expect(rows(page)).toHaveCount(0);
  const count = requests.length;
  await page.locator('[data-page-prev]').dispatchEvent('click');
  assert.equal(requests.length, count);
  await page.close();
  assert.deepEqual(errors, []);
  console.log('PASS: rangos/límites, carga sin duplicados, foco/teclado, filtros, URL, historial, recarga, página fuera de rango, vacío/error/reintento y 4 capturas.');
} finally {
  await browser.close();
}
