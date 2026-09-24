import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const token = fs.readFileSync(path.join(os.tmpdir(), 'supabase-cred.bin'), 'utf8').trim();
const URL = `https://api.supabase.com/v1/projects/ssexwmtmwkoilivtacpk/database/query`;
const sql = process.argv[2];
const res = await fetch(URL, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: sql }), signal: AbortSignal.timeout(180000) });
if (!res.ok) { console.error('HTTP', res.status, (await res.text()).slice(0, 800)); process.exit(1); }
const data = await res.json();
const out = data.result ?? data;
for (const r of Array.isArray(out) ? out : [out]) console.log(JSON.stringify(r));
