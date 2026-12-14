import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

if (!fs.existsSync(path.join(root, 'public', '_headers'))) {
  errors.push('Missing public/_headers (Auto-Update cache headers)');
}

const files = [path.join(root, 'index.html')];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx|json|html)$/.test(entry.name)) files.push(full);
  }
}
walk(path.join(root, 'src'));

const mojibakeRe = /\uFFFD|\u0E40\u0E18[\u0E01-\u0E2E]\u0E40\u0E18|\u0E40\u0E19[\u0E01-\u0E2E]\u0E40\u0E18|\u0E40\u0E18[\u0E01-\u0E2E]\u0E40\u0E19/;
const secretRe = /(?:INGEST_API_KEY|LINE_CHANNEL_ACCESS_TOKEN|CHANNEL_SECRET)\s*[:=]\s*['"`][A-Za-z0-9_\-./+=]{16,}['"`]|\bAIzaSy[A-Za-z0-9_-]{20,}\b|\bghp_[A-Za-z0-9]{20,}\b/;

for (const file of files) {
  if (!fs.existsSync(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  const rel = path.relative(root, file);
  const isTestFile = /\.test\.tsx?$/.test(file);
  if (mojibakeRe.test(text)) errors.push('Mojibake/encoding corruption in ' + rel);
  if (!isTestFile && secretRe.test(text)) errors.push('Hardcoded secret key in ' + rel);
}

if (errors.length > 0) {
  console.error('\n[GUARD FAILED] Blocked build due to:');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('[GUARD PASSED] UTF-8 clean, no hardcoded secrets, _headers present.');
