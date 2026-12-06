import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

describe('Despliegue: web estática y API en el mismo origen', () => {
  const previous = env.frontendDist;
  let directory: string;
  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'qori-frontend-'));
    await mkdir(join(directory, 'login'));
    await writeFile(join(directory, 'login/index.html'), '<h1>Iniciar sesión</h1>');
    await writeFile(join(directory, '404.html'), '<h1>Página no encontrada</h1>');
    await writeFile(join(directory, '.env'), 'SECRETO_NO_PUBLICAR');
    env.frontendDist = directory;
  });
  afterEach(async () => {
    env.frontendDist = previous;
    await rm(directory, { recursive: true, force: true });
  });
  const app = () => createApp({ checkConnection: async () => { throw new Error('Sin MySQL'); } });

  it('sirve una ruta de Astro y conserva el health independiente de MySQL', async () => {
    const server = app();
    expect((await request(server).get('/login/')).text).toContain('Iniciar sesión');
    expect((await request(server).get('/health')).body.status).toBe('ok');
  });
  it('mantiene el 404 JSON para rutas API y el HTML 404 para páginas', async () => {
    const server = app();
    const api = await request(server).get('/api/v1/no-existe');
    expect(api.status).toBe(404);
    expect(api.body.error.code).toBe('NOT_FOUND');
    const page = await request(server).get('/pagina-inexistente');
    expect(page.status).toBe(404);
    expect(page.text).toContain('Página no encontrada');
  });
  it('no publica archivos ocultos ni permite salir del directorio público', async () => {
    const server = app();
    for (const path of ['/.env', '/%2e%2e/.env', '/api/.env']) {
      const response = await request(server).get(path);
      expect(response.status).toBe(404);
      expect(response.text).not.toContain('SECRETO_NO_PUBLICAR');
    }
  });
  it('no sustituye peticiones POST por páginas HTML', async () => {
    const response = await request(app()).post('/login/');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
