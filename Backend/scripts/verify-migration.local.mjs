// Verificación local optativa: instancia MySQL aislada, sin tocar la base original.
// Requiere el servidor MySQL 8 instalado; no se ejecuta al desplegar.
import { spawn, execFile } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { access, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import mysql from 'mysql2/promise';

const execute = promisify(execFile);
const backend = fileURLToPath(new URL('../', import.meta.url));
const verificationRoot = fileURLToPath(new URL('../../storage/verification/', import.meta.url));
const dump = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('Indica la ruta absoluta de la copia SQL.');
await access(dump);
await mkdir(verificationRoot, { recursive: true });
const directory = await mkdtemp(join(verificationRoot, 'mysql-'));
const data = join(directory, 'data');
await mkdir(data);
const mysqld = process.env.MYSQLD_PATH ?? 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysqld.exe';
const password = randomBytes(24).toString('hex');
const appPassword = randomBytes(24).toString('hex');
const reserve = createServer();
reserve.listen(0, '127.0.0.1');
await once(reserve, 'listening');
const dbPort = reserve.address().port;
reserve.close();
await once(reserve, 'close');
let server, application, db;
try {
  await execute(mysqld, ['--no-defaults', '--initialize-insecure', `--datadir=${data}`]);
  server = spawn(mysqld, ['--no-defaults', `--datadir=${data}`, `--port=${dbPort}`,
    '--bind-address=127.0.0.1', '--mysqlx=0', '--skip-log-bin'], { stdio: 'ignore', windowsHide: true });
  for (let attempt = 0; attempt < 100; attempt++) {
    try { db = await mysql.createConnection({ host: '127.0.0.1', port: dbPort, user: 'root' }); break; }
    catch { await new Promise(resolveWait => setTimeout(resolveWait, 200)); }
  }
  if (!db) throw new Error('No arrancó la instancia temporal de MySQL.');
  await db.query("ALTER USER 'root'@'localhost' IDENTIFIED BY ?", [password]);
  await db.query('CREATE DATABASE qori_migration_verify CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
  const settings = join(directory, '.env.verify');
  await writeFile(settings, `DB_HOST=127.0.0.1\nDB_PORT=${dbPort}\nDB_USER=root\nDB_PASSWORD=${password}\nDB_NAME=qori_migration_verify\n`, { mode: 0o600 });
  const imported = await execute(process.execPath, [join(backend, 'scripts/database-transfer.mjs'), 'import', `--env-file=${settings}`, `--file=${dump}`], { cwd: backend });
  console.log(imported.stdout.trim());
  // Segunda importación sobre el mismo destino debe negarse antes de escribir.
  try {
    await execute(process.execPath, [join(backend, 'scripts/database-transfer.mjs'), 'import', `--env-file=${settings}`, `--file=${dump}`], { cwd: backend });
    throw new Error('No se bloqueó la importación sobre una base con datos.');
  } catch (error) {
    if (!error.stderr?.includes('ya contiene tablas')) throw error;
    console.log('Destino no vacío: importación rechazada correctamente.');
  }
  await db.query("CREATE USER 'qori_app'@'127.0.0.1' IDENTIFIED BY ?", [appPassword]);
  await db.query("GRANT SELECT, INSERT, UPDATE, DELETE ON qori_migration_verify.* TO 'qori_app'@'127.0.0.1'");
  const httpPort = dbPort + 1;
  application = spawn(process.execPath, ['dist/server.js'], {
    cwd: backend, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
    env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(httpPort),
      SESSION_IDLE_MINUTES: '30', FRONTEND_DIST: resolve(backend, '../Frontend/dist'),
      DB_HOST: '127.0.0.1', DB_PORT: String(dbPort), DB_USER: 'qori_app', DB_PASSWORD: appPassword, DB_NAME: 'qori_migration_verify' },
  });
  application.stdout.resume(); application.stderr.resume();
  const url = `http://127.0.0.1:${httpPort}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    try { ready = (await fetch(url + '/health')).ok; if (ready) break; }
    catch { /* Aún está arrancando. */ }
    await new Promise(resolveWait => setTimeout(resolveWait, 100));
  }
  if (!ready) throw new Error('No arrancó la aplicación en producción.');
  for (const route of ['/', '/login/', '/api-docs/']) {
    if (!(await fetch(url + route)).ok) throw new Error(`No se pudo servir ${route}`);
  }
  if ((await fetch(url + '/api/v1/system/db-check')).status !== 404) throw new Error('db-check debe estar oculto en producción.');
  const credentials = { email: 'verificacion-railway@example.test', password: randomBytes(24).toString('hex') };
  const headers = { 'Content-Type': 'application/json', 'X-Qori-Client': 'web' };
  const registration = await fetch(url + '/api/v1/auth/candidates/register', {
    method: 'POST', headers, body: JSON.stringify({ name: 'Verificación Railway', ...credentials }),
  });
  if (registration.status !== 201) throw new Error('Falló el registro contra MySQL con el usuario limitado.');
  const login = await fetch(url + '/api/v1/auth/login', { method: 'POST', headers, body: JSON.stringify(credentials) });
  const cookie = login.headers.get('set-cookie');
  if (!login.ok || !cookie?.includes('Secure') || !cookie.includes('HttpOnly')) throw new Error('Falló el inicio de sesión o su cookie segura.');
  const privateHeaders = { Cookie: cookie.split(';')[0] };
  if (!(await fetch(url + '/api/v1/me', { headers: privateHeaders })).ok) throw new Error('No se conservó la sesión.');
  if (!(await fetch(url + '/api/v1/jobs', { headers: privateHeaders })).ok) throw new Error('No se pudieron consultar las ofertas importadas.');
  if ((await fetch(url + '/api/v1/recruiter/jobs', { headers: privateHeaders })).status !== 403) throw new Error('Falló el aislamiento por rol.');
  console.log('Producción verificada: web, Swagger, registro, cookie segura, sesión, ofertas importadas y aislamiento de roles en MySQL 8 con usuario limitado.');
  const report = { verified_at: new Date().toISOString(), mysql: '8.0',
    dump, import_verified: true, nonempty_target_blocked: true, production_smoke: true,
    docker_built: false, cloud_deployed: false };
  await writeFile(dump + '.verification.json', JSON.stringify(report, null, 2) + '\n');
} finally {
  if (application && application.exitCode === null) { const stopped = once(application, 'exit'); application.kill(); await stopped; }
  if (db) {
    const stopped = server && server.exitCode === null ? once(server, 'exit') : Promise.resolve();
    try { await db.query('SHUTDOWN'); } catch { server?.kill(); }
    await db.end().catch(() => {});
    await stopped;
  } else if (server && server.exitCode === null) { const stopped = once(server, 'exit'); server.kill(); await stopped; }
  // Antes del borrado recursivo, comprobar las rutas absolutas reales.
  const root = await realpath(verificationRoot);
  const target = await realpath(directory);
  const child = relative(root, target);
  if (!child || child.startsWith('..') || isAbsolute(child)) throw new Error('La limpieza queda fuera del directorio de verificación.');
  await rm(target, { recursive: true, force: true });
}
