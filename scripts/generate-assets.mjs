import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SOURCE_DIR = path.join(ROOT, 'resources', 'source');
const RESOURCES_DIR = path.join(ROOT, 'resources');
const WEB_ASSETS_DIR = path.join(ROOT, 'www', 'assets');

const require = createRequire(import.meta.url);

function loadSharp() {
  const candidates = [
    'sharp',
    path.join(ROOT, 'node_modules', '@capacitor', 'assets', 'node_modules', 'sharp')
  ];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (_err) {
      // Prova il candidato successivo.
    }
  }
  throw new Error(
    'Modulo sharp non trovato. Eseguire prima `npm install` per installare @capacitor/assets.'
  );
}

const sharp = loadSharp();

const targets = [
  { src: 'icon-only.svg', dest: path.join(RESOURCES_DIR, 'icon-only.png'), width: 1024, height: 1024 },
  { src: 'icon-foreground.svg', dest: path.join(RESOURCES_DIR, 'icon-foreground.png'), width: 1024, height: 1024 },
  { src: 'icon-background.svg', dest: path.join(RESOURCES_DIR, 'icon-background.png'), width: 1024, height: 1024 },
  { src: 'splash.svg', dest: path.join(RESOURCES_DIR, 'splash.png'), width: 2732, height: 2732 },
  { src: 'splash-dark.svg', dest: path.join(RESOURCES_DIR, 'splash-dark.png'), width: 2732, height: 2732 },
  { src: 'icon-only.svg', dest: path.join(WEB_ASSETS_DIR, 'icon-192.png'), width: 192, height: 192 },
  { src: 'icon-only.svg', dest: path.join(WEB_ASSETS_DIR, 'icon-512.png'), width: 512, height: 512 }
];

async function run() {
  fs.mkdirSync(RESOURCES_DIR, { recursive: true });
  fs.mkdirSync(WEB_ASSETS_DIR, { recursive: true });

  for (const target of targets) {
    const svgPath = path.join(SOURCE_DIR, target.src);
    if (!fs.existsSync(svgPath)) {
      throw new Error(`Sorgente SVG mancante: ${svgPath}`);
    }

    await sharp(svgPath, { density: 300 })
      .resize(target.width, target.height, { fit: 'contain' })
      .png({ compressionLevel: 9 })
      .toFile(target.dest);

    const relDest = path.relative(ROOT, target.dest);
    console.log(`  [OK] ${relDest} (${target.width}x${target.height})`);
  }

  console.log('Asset PNG sorgenti generati correttamente.');
}

run().catch((err) => {
  console.error('Errore durante la generazione degli asset:', err);
  process.exit(1);
});
