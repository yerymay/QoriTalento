// Agrupa únicamente INSERT de una fila emitidos por nuestro mysqldump.
// Los valores se conservan literalmente, incluidos comas, escapes y blobs.
export function batchInserts(sql, { resume = false } = {}) {
  const primaryKeys = new Map();
  if (resume) {
    for (const table of sql.matchAll(/^CREATE TABLE `([^`]+)` \(([\s\S]*?)^\) ENGINE=/gm)) {
      const primary = /PRIMARY KEY \(`([^`]+)`/.exec(table[2]);
      if (!primary) throw new Error('La reanudación requiere clave primaria en cada tabla.');
      primaryKeys.set(table[1], primary[1]);
    }
  }
  const output = [];
  let name, rows = [], bytes = 0;
  const flush = () => {
    if (!rows.length) return;
    const key = primaryKeys.get(name);
    if (resume && !key) throw new Error('No se encontró la clave primaria para reanudar.');
    const duplicate = resume ? ` ON DUPLICATE KEY UPDATE \`${key}\`=\`${key}\`` : '';
    output.push(`INSERT INTO \`${name}\` VALUES ${rows.join(',')}${duplicate};`);
    rows = []; bytes = 0;
  };
  for (const line of sql.split(/\r?\n/)) {
    const insert = /^INSERT INTO `([^`]+)` VALUES (\(.*\));$/.exec(line);
    if (!insert) {
      flush();
      output.push(resume ? line.replace(/^CREATE TABLE `/, 'CREATE TABLE IF NOT EXISTS `') : line);
      continue;
    }
    const size = Buffer.byteLength(insert[2]);
    if (name !== insert[1] || rows.length >= 200 || bytes + size > 256000) flush();
    name = insert[1]; rows.push(insert[2]); bytes += size;
  }
  flush();
  return output.join('\n');
}
