import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ANYDPI_DIR = path.join(ROOT, 'android', 'app', 'src', 'main', 'res', 'mipmap-anydpi-v26');

const ADAPTIVE_ICON_XML = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;

if (!fs.existsSync(ANYDPI_DIR)) {
  console.log('Cartella mipmap-anydpi-v26 non trovata, nessuna normalizzazione necessaria.');
  process.exit(0);
}

for (const fileName of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
  const fullPath = path.join(ANYDPI_DIR, fileName);
  fs.writeFileSync(fullPath, ADAPTIVE_ICON_XML, 'utf8');
  console.log(`  [OK] Normalizzato ${path.relative(ROOT, fullPath)} (safe-zone gia integrata nel foreground 108dp)`);
}
