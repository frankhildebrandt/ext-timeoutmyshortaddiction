import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');

const target = process.argv[2] ?? 'all';
const targets = target === 'all' ? ['chrome', 'firefox'] : [target];

const manifestBase = {
  manifest_version: 3,
  name: 'Doomscroll Protection',
  version: '0.1.0',
  description: 'Limit YouTube Shorts and homepage doomscrolling with timed lockouts.',
  permissions: ['storage', 'alarms', 'tabs'],
  host_permissions: ['https://www.youtube.com/*'],
  background: {
    service_worker: 'background.js'
  },
  action: {
    default_title: 'Doomscroll Protection',
    default_popup: 'popup.html'
  },
  options_page: 'options.html',
  content_scripts: [
    {
      matches: ['https://www.youtube.com/*'],
      js: [
        'shared/constants.js',
        'shared/storage.js',
        'shared/youtube.js',
        'content-script.js'
      ],
      run_at: 'document_idle'
    }
  ]
};

function createManifest(browser) {
  if (browser === 'chrome') {
    return manifestBase;
  }

  return {
    ...manifestBase,
    background: {
      scripts: ['shared/constants.js', 'shared/storage.js', 'shared/youtube.js', 'background.js']
    },
    browser_specific_settings: {
      gecko: {
        id: 'youtube-shorts-guardian@example.local',
        strict_min_version: '140.0',
        data_collection_permissions: {
          required: ['none'],
          optional: []
        }
      }
    }
  };
}

async function build(browser) {
  if (!['chrome', 'firefox'].includes(browser)) {
    throw new Error(`Unsupported build target: ${browser}`);
  }

  const targetDir = path.join(distDir, browser);
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });
  await cp(srcDir, targetDir, { recursive: true });
  await writeFile(
    path.join(targetDir, 'manifest.json'),
    `${JSON.stringify(createManifest(browser), null, 2)}\n`,
    'utf8'
  );

  console.log(`Built ${browser} extension into ${path.relative(rootDir, targetDir)}`);
}

await mkdir(distDir, { recursive: true });
for (const browser of targets) {
  await build(browser);
}
