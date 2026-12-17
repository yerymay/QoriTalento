// Regresión del registro estático: URL, selector, traducciones y endpoint coinciden.
// La API se simula para no crear cuentas en la base de la aplicación.
import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://127.0.0.1:3009';
const output = '../.impeccable/review/registro-rol';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
await mkdir(output, { recursive: true });

async function checkRole(page, role, label = role === 'RECRUITER' ? 'Reclutador' : 'Postulante') {
  await expect(page.locator('#role')).toHaveValue(role);
  await expect(page.locator('#role-selected')).toHaveText(label);
  await expect(page.locator('[data-role-summary]')).toHaveText(label);
  await expect(page.locator(`#role-menu [data-dropdown-value="${role}"]`)).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-signin-link]')).toHaveAttribute('href', `/login?role=${role}`);
  await expect(page.locator('[data-recruiter]'))[role === 'RECRUITER' ? 'toBeVisible' : 'toBeHidden']();
  await expect(page).toHaveURL(new RegExp(`[?&]role=${role}(?:&|$)`));
}

async function chooseRole(page, role) {
  await page.locator('#role-trigger').click();
  await page.locator(`#role-menu [data-dropdown-value="${role}"]`).click();
  await checkRole(page, role);
}

async function submit(page, role) {
  await page.locator('#name').fill('Ana Torres');
  await page.locator('#email').fill('ana.torres@example.test');
  await page.locator('#password').fill('RegistroSeguro!2026');
  await page.locator('#confirm_password').fill('RegistroSeguro!2026');
  const request = page.waitForRequest(req => req.method() === 'POST' && req.url().includes('/auth/'));
  await page.locator('[data-submit]').click();
  const sent = await request;
  assert.equal(new URL(sent.url()).pathname, `/api/v1/auth/${role === 'RECRUITER' ? 'recruiters' : 'candidates'}/register`);
  const payload = sent.postDataJSON();
  assert.equal(payload.kind, role === 'RECRUITER' ? 'COMPANY' : undefined);
  assert.equal(payload.role, undefined);
  assert.equal(payload.confirm_password, undefined);
  assert.equal(payload.phone, undefined);
  await expect(page.locator('[data-submit]')).toHaveAttribute('data-state', 'success');
}

try {
  for (const width of [1440, 390]) for (const theme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme });
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/api/v1/**', route => {
      const role = route.request().url().includes('/recruiters/') ? 'RECRUITER' : 'CANDIDATE';
      return route.fulfill({ status: 201, json: { user: { id: 'fixture', role }, message: 'Cuenta creada. Ya puedes iniciar sesión.' } });
    });
    await page.goto(`${base}/registro?role=RECRUITER&origen=acceso`);
    await checkRole(page, 'RECRUITER');
    assert.equal(await page.locator('html').evaluate(el => el.classList.contains('dark')), theme === 'dark');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' });
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('[data-submit-label]')).toBeVisible();
    await page.screenshot({ path: `${output}/registro-reclutador-${width}-${theme}.png`, fullPage: true, animations: 'disabled' });

    // Teclado: seleccionar postulante con Home/Enter y volver con End/Enter.
    await page.locator('#role-trigger').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await checkRole(page, 'CANDIDATE');
    await page.locator('#role-trigger').press('ArrowDown');
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await checkRole(page, 'RECRUITER');
    assert.equal(new URL(page.url()).searchParams.get('origen'), 'acceso');
    await page.reload();
    await checkRole(page, 'RECRUITER');

    // Atrás/Adelante también actualiza el formulario sin recargar la página.
    await page.evaluate(() => history.pushState(null, '', '/registro?role=CANDIDATE&origen=acceso'));
    await page.goBack();
    await checkRole(page, 'RECRUITER');
    await page.goForward();
    await checkRole(page, 'CANDIDATE');
    await chooseRole(page, 'RECRUITER');

    // Una nueva traducción no debe restaurar las etiquetas del HTML estático.
    await page.evaluate(() => {
      // Agregar contenido traducible activa el observer de la aplicación.
      localStorage.setItem('qori-idioma', 'en');
      const text = document.createElement('span');
      text.dataset.i18n = 'texto.UmVjbHV0YWRvcg';
      document.body.append(text);
    });
    await checkRole(page, 'RECRUITER', 'Recruiter');
    await page.evaluate(() => localStorage.setItem('qori-idioma', 'es'));
    await page.reload();
    await checkRole(page, 'RECRUITER');
    await submit(page, 'RECRUITER');

    // Accesos de postulante, sin rol y con rol inválido usan el valor seguro.
    for (const query of ['?role=CANDIDATE', '', '?role=ADMIN']) {
      await page.goto(`${base}/registro${query}`);
      await checkRole(page, 'CANDIDATE');
    }
    await chooseRole(page, 'RECRUITER');
    await chooseRole(page, 'CANDIDATE');
    await page.reload();
    await checkRole(page, 'CANDIDATE');
    await submit(page, 'CANDIDATE');
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('PASS: URL, selector, resumen, teclado, traducciones, recarga y endpoint de ambos roles; 4 capturas.');
} finally {
  await browser.close();
}
