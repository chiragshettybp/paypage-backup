import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const token = fs.readFileSync(path.join(os.tmpdir(), 'supabase-cred.bin'), 'utf8').trim();
const sql = fs.readFileSync(process.argv[2], 'utf8');
const PROJECT_REF = process.env.SUPABASE_PROJECT_REF ?? '';
if (!PROJECT_REF) {
  console.error('Set SUPABASE_PROJECT_REF to the project you intend to run regression SQL against. Refusing to default to production.');
  process.exit(2);
}
const URL = `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`;
const res = await fetch(URL, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: sql }),
  signal: AbortSignal.timeout(240000),
});
const text = await res.text();
if (res.status < 200 || res.status >= 300) {
  console.error('HTTP', res.status);
  process.stderr.write(text.slice(0, 2000) + '\n');
  process.exit(2);
}
const d = JSON.parse(text);
const rows = Array.isArray(d) ? d : (d.result ?? []);
console.log(`TOTAL ${rows.length}  FAILS ${rows.filter((x) => x.ok !== true).length}`);
for (const r of rows) {
  const ok = r.ok === true;
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${r.n}${ok ? '' : ' | ' + JSON.stringify(r)}`);
}