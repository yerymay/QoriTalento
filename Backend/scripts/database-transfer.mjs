import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify, parseArgs } from 'node:util';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { batchInserts } from './batch-inserts.mjs';

const execute = promisify(execFile);
const backend = fileURLToPath(new URL('../', import.meta.url));
const backupDirectory = fileURLToPath(new URL('../../storage/backups/', import.meta.url));
const sha256 = value => createHash('sha256').update(value).digest('hex');
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { 'env-file': { type: 'string' }, file: { type: 'string' } },
});
const mode = positionals[0];

async function executable(kind) {
  const configured = process.env[kind === 'dump' ? 'MYSQLDUMP_PATH' : 'MYSQL_PATH'];
  const name = kind === 'dump' ? 'mysqldump' : 'mysql';
  const candidates = configured ? [configured] : [
    name,
    `C:/Program Files/MySQL/MySQL Server 8.0/bin/${name}.exe`,
    `C:/xampp/mysql/bin/${name}.exe`,
  ];
  for (const candidate of candidates) {
    try {
      const { stdout } = await execute(candidate, ['--version']);
      return { path: candidate, maria: /mariadb/i.test(stdout) };
    } catch { /* Probar la siguiente instalación local. */ }
  }
  throw new Error(`No se encontró ${name}. Configura ${kind === 'dump' ? 'MYSQLDUMP_PATH' : 'MYSQL_PATH'}.`);
}

async function main() {
  if (!['export', 'import'].includes(mode)) throw new Error('Usa npm run db:export o npm run db:import.');
  if (mode === 'import' && (!values['env-file'] || !values.file)) {
    throw new Error('La importación exige --env-file=.env.railway y --file=ruta.sql. El destino debe estar vacío.');
  }
  const settings = dotenv.parse(await readFile(resolve(backend, values['env-file'] ?? '.env')));
  for (const key of ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME']) {
    if (!Object.hasOwn(settings, key)) throw new Error(`Falta ${key} en el archivo de conexión.`);
  }
  const db = await mysql.createConnection({
    host: settings.DB_HOST, port: Number(settings.DB_PORT),
    user: settings.DB_USER, password: settings.DB_PASSWORD, database: settings.DB_NAME,
    connectTimeout: 15000, supportBigNumbers: true, bigNumberStrings: true,
  });
  let temporary;
  try {
    const [tables] = await db.query('SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME');
    if (mode === 'import' && tables.length) throw new Error('Importación cancelada: la base de destino ya contiene tablas. No se modificó.');
    if (mode === 'export' && (!tables.length || tables.some(table => table.engine !== 'InnoDB'))) {
      throw new Error('La exportación consistente exige una base con tablas InnoDB.');
    }
    const tool = await executable(mode === 'export' ? 'dump' : 'mysql');
    temporary = await mkdtemp(join(tmpdir(), 'qori-transfer-'));
    const credentials = join(temporary, 'client.cnf');
    const quote = value => '"' + value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\r', '\\r').replaceAll('\n', '\\n') + '"';
    await writeFile(credentials, '[client]\nprotocol=tcp\n' + [
      ['host', settings.DB_HOST], ['port', settings.DB_PORT],
      ['user', settings.DB_USER], ['password', settings.DB_PASSWORD],
    ].map(([key, value]) => `${key}=${quote(value)}\n`).join(''), { mode: 0o600 });
    const connection = [`--defaults-extra-file=${credentials}`, '--default-character-set=utf8mb4'];

    if (mode === 'export') {
      await mkdir(backupDirectory, { recursive: true });
      const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
      const file = join(backupDirectory, `qoritalento-${stamp}-${randomUUID().slice(0, 8)}.sql`);
      const args = [...connection, '--single-transaction', '--quick', '--hex-blob',
        '--skip-add-drop-table', '--skip-add-locks', '--skip-lock-tables',
        '--skip-extended-insert', '--skip-comments', '--no-tablespaces',
        '--max-allowed-packet=64M', `--result-file=${file}`];
      if (!tool.maria) args.push('--column-statistics=0', '--set-gtid-purged=OFF');
      args.push(settings.DB_NAME);
      try { await execute(tool.path, args); }
      catch { await rm(file, { force: true }); throw new Error('Falló la exportación. Comprueba permisos de lectura y compatibilidad del cliente.'); }
      const contents = await readFile(file);
      const sql = contents.toString('utf8');
      const tableCounts = Object.fromEntries(tables.map(table => [table.name, 0]));
      for (const row of sql.matchAll(/^INSERT INTO `([^`]+)` VALUES /gm)) tableCounts[row[1]]++;
      const pdfHashes = {};
      for (const row of sql.matchAll(/^INSERT INTO `cv_private_data` VALUES \((\d+),\s*0x([a-f\d]+)\);$/gmi)) {
        pdfHashes[row[1]] = sha256(Buffer.from(row[2], 'hex'));
      }
      if (Object.keys(pdfHashes).length !== (tableCounts.cv_private_data ?? 0)) {
        await rm(file, { force: true });
        throw new Error('No se pudieron verificar todos los PDF exportados. No se conservará una copia incompleta.');
      }
      const manifest = { created_at: new Date().toISOString(), sha256: sha256(contents), bytes: contents.length, tableCounts, pdfHashes };
      await writeFile(file + '.json', JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
      console.log(JSON.stringify({ file, manifest: file + '.json', tables: tables.length,
        rows: Object.values(tableCounts).reduce((sum, count) => sum + count, 0),
        pdfs: Object.keys(pdfHashes).length, bytes: contents.length }, null, 2));
    } else {
      const file = resolve(backend, values.file);
      await access(file);
      const manifest = JSON.parse(await readFile(file + '.json', 'utf8'));
      const contents = await readFile(file);
      if (sha256(contents) !== manifest.sha256) throw new Error('El SQL no coincide con su manifiesto SHA-256. No se importó.');
      const batched = batchInserts(contents.toString('utf8'));
      await new Promise((resolveImport, rejectImport) => {
        const child = spawn(tool.path, [...connection, '--binary-mode', '--max-allowed-packet=64M', settings.DB_NAME], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
        child.stderr.resume(); // Puede incluir fragmentos privados de SQL: nunca mostrarlos.
        const fail = () => { child.kill(); rejectImport(new Error('Falló la importación. El destino puede haber quedado parcialmente cargado; no se reintentará automáticamente.')); };
        child.on('error', fail);
        child.stdin.on('error', fail);
        child.on('close', code => code === 0 ? resolveImport() : fail());
        child.stdin.end(batched);
      });
      for (const [table, expected] of Object.entries(manifest.tableCounts)) {
        const [[result]] = await db.query('SELECT COUNT(*) AS n FROM ??', [table]);
        if (Number(result.n) !== expected) throw new Error(`La verificación de filas falló en ${table}.`);
      }
      const [pdfs] = await db.query('SELECT CAST(cv_document_id AS CHAR) AS id, LOWER(SHA2(contents, 256)) AS sha256 FROM cv_private_data');
      if (pdfs.length !== Object.keys(manifest.pdfHashes).length || pdfs.some(pdf => manifest.pdfHashes[pdf.id] !== pdf.sha256)) {
        throw new Error('La verificación SHA-256 de los PDF falló.');
      }
      console.log(`Importación verificada: ${Object.keys(manifest.tableCounts).length} tablas y ${pdfs.length} PDF íntegros.`);
    }
  } finally {
    await db.end();
    if (temporary) {
      await rm(join(temporary, 'client.cnf'), { force: true });
      await rmdir(temporary);
    }
  }
}

main().catch(error => {
  // Los errores del driver pueden incluir SQL, hosts o usuarios privados.
  console.error(error.code ? 'No se pudo conectar o consultar la base. Revisa el archivo de conexión y los permisos.' : error.message);
  process.exitCode = 1;
});
