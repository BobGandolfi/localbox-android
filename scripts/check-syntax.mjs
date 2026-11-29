import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'android/build',
  'android/app/build',
  'android/.gradle',
  'android/.idea'
]);

const jsFiles = [];
const jsonFiles = [];

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(ROOT, fullPath).replaceAll(path.sep, '/');

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name) || IGNORED_DIRS.has(relPath)) {
        continue;
      }
      walk(fullPath);
      continue;
    }

    if (entry.name.endsWith('.js') || entry.name.endsWith('.mjs')) {
      jsFiles.push({ fullPath, relPath });
    } else if (entry.name.endsWith('.json')) {
      jsonFiles.push({ fullPath, relPath });
    }
  }
}

walk(ROOT);

let hasError = false;

console.log(`Verifica sintassi JS (${jsFiles.length} file)...`);
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file.fullPath], { stdio: 'pipe' });
    console.log(`  [OK] ${file.relPath}`);
  } catch (err) {
    hasError = true;
    console.error(`  [ERRORE] ${file.relPath}`);
    if (err.stderr) {
      console.error(err.stderr.toString());
    }
  }
}

console.log(`Verifica sintassi JSON (${jsonFiles.length} file)...`);
for (const file of jsonFiles) {
  try {
    const raw = fs.readFileSync(file.fullPath, 'utf8');
    JSON.parse(raw);
    console.log(`  [OK] ${file.relPath}`);
  } catch (err) {
    hasError = true;
    console.error(`  [ERRORE] ${file.relPath}: ${err.message}`);
  }
}

if (hasError) {
  process.exit(1);
}

console.log('Tutti i file JS e JSON sono sintatticamente validi.');
