import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const SOURCE_LOGO = path.join(ROOT, 'resources', 'source', 'LocalBoxSentieriLogo.svg');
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

const LIGHT_BG = { r: 247, g: 245, b: 239, alpha: 1 }; // #F7F5EF
const DARK_BG = { r: 21, g: 37, b: 46, alpha: 1 }; // #15252E
const TRANSPARENT_BG = { r: 0, g: 0, b: 0, alpha: 0 };

async function renderLogoBuffer(size) {
  return sharp(SOURCE_LOGO, { density: 300 })
    .resize(size, size, { fit: 'contain', background: TRANSPARENT_BG })
    .png()
    .toBuffer();
}

async function createCanvasWithCenteredLogo({ width, height, background, logoSize, dest }) {
  const logoBuffer = await renderLogoBuffer(logoSize);
  const left = Math.round((width - logoSize) / 2);
  const top = Math.round((height - logoSize) / 2);

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background
    }
  })
    .composite([{ input: logoBuffer, left, top }])
    .png({ compressionLevel: 9 })
    .toFile(dest);

  console.log(`  [OK] ${path.relative(ROOT, dest)} (${width}x${height}, logo ${logoSize}px)`);
}

async function createSolidCanvas({ width, height, background, dest }) {
  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background
    }
  })
    .png({ compressionLevel: 9 })
    .toFile(dest);

  console.log(`  [OK] ${path.relative(ROOT, dest)} (${width}x${height})`);
}

async function run() {
  if (!fs.existsSync(SOURCE_LOGO)) {
    throw new Error(`Logo sorgente mancante: ${SOURCE_LOGO}`);
  }

  fs.mkdirSync(RESOURCES_DIR, { recursive: true });
  fs.mkdirSync(WEB_ASSETS_DIR, { recursive: true });

  // Android Adaptive Icon foreground (1024x1024 = 108dp canvas).
  // Safe zone circolare 66dp / 108dp (diametro 626px): logo 500x500 centrato
  // per evitare qualsiasi ritaglio su maschere circolari, squircle o arrotondate.
  await createCanvasWithCenteredLogo({
    width: 1024,
    height: 1024,
    background: TRANSPARENT_BG,
    logoSize: 500,
    dest: path.join(RESOURCES_DIR, 'icon-foreground.png')
  });

  // Android Adaptive Icon background (1024x1024 pieno)
  await createSolidCanvas({
    width: 1024,
    height: 1024,
    background: LIGHT_BG,
    dest: path.join(RESOURCES_DIR, 'icon-background.png')
  });

  // Icona completa maskable / legacy Android
  await createCanvasWithCenteredLogo({
    width: 1024,
    height: 1024,
    background: LIGHT_BG,
    logoSize: 600,
    dest: path.join(RESOURCES_DIR, 'icon-only.png')
  });

  // Splash screen giorno e notte (2732x2732, logo centrato per CENTER_CROP sicuro)
  await createCanvasWithCenteredLogo({
    width: 2732,
    height: 2732,
    background: LIGHT_BG,
    logoSize: 540,
    dest: path.join(RESOURCES_DIR, 'splash.png')
  });

  await createCanvasWithCenteredLogo({
    width: 2732,
    height: 2732,
    background: DARK_BG,
    logoSize: 540,
    dest: path.join(RESOURCES_DIR, 'splash-dark.png')
  });

  // Icone web manifest / fallback offline
  await createCanvasWithCenteredLogo({
    width: 192,
    height: 192,
    background: LIGHT_BG,
    logoSize: 132,
    dest: path.join(WEB_ASSETS_DIR, 'icon-192.png')
  });

  await createCanvasWithCenteredLogo({
    width: 512,
    height: 512,
    background: LIGHT_BG,
    logoSize: 352,
    dest: path.join(WEB_ASSETS_DIR, 'icon-512.png')
  });

  console.log('Asset PNG generati correttamente dal logo originale LocalBoxSentieriLogo.svg.');
}

run().catch((err) => {
  console.error('Errore durante la generazione degli asset:', err);
  process.exit(1);
});
