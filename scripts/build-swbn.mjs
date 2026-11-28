import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mime from 'mime-types';
import { BundleBuilder } from 'wbn';
import { IntegrityBlockSigner, NodeCryptoSigningStrategy, WebBundleId } from 'wbn-sign';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const KEYS_DIR = path.join(ROOT, '.keys');
const RELEASE_DIR = path.join(ROOT, 'release');
const KEY_PATH = path.join(KEYS_DIR, 'iwa-key.pem');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version || '1.0.0';

fs.mkdirSync(KEYS_DIR, { recursive: true });
fs.mkdirSync(RELEASE_DIR, { recursive: true });

// 1. Load or generate persistent Ed25519 key for IWA signing
let privateKey;
if (fs.existsSync(KEY_PATH)) {
  privateKey = crypto.createPrivateKey(fs.readFileSync(KEY_PATH));
} else {
  const pair = crypto.generateKeyPairSync('ed25519');
  privateKey = pair.privateKey;
  fs.writeFileSync(
    KEY_PATH,
    privateKey.export({ type: 'pkcs8', format: 'pem' }),
    { mode: 0o600 }
  );
  console.log('Generated new Ed25519 IWA signing key at .keys/iwa-key.pem');
}

const publicKey = crypto.createPublicKey(privateKey);
const webBundleId = new WebBundleId(publicKey).serialize();
const baseURL = `isolated-app://${webBundleId}/`;

console.log(`Building Signed Web Bundle (.swbn) for ${baseURL} (v${VERSION})...`);

// 2. Collect all files in dist/
function walk(dir, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!rel && entry.name === 'downloads') continue;
    const full = path.join(dir, entry.name);
    const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      out.push(...walk(full, nextRel));
    } else {
      out.push({ full, rel: nextRel });
    }
  }
  return out;
}

const IWA_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy':
    "base-uri 'none'; default-src 'self'; object-src 'none'; script-src 'self'; connect-src 'self' https: wss: ws:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline';"
};

const builder = new BundleBuilder();
const files = walk(DIST_DIR);

for (const { full, rel } of files) {
  const content = fs.readFileSync(full);
  const contentType =
    rel.endsWith('.webmanifest')
      ? 'application/manifest+json'
      : mime.lookup(rel) || 'application/octet-stream';

  const headers = {
    'Content-Type': contentType,
    ...IWA_HEADERS
  };

  builder.addExchange(`${baseURL}${rel}`, 200, headers, content);

  // Also serve index.html at root "/"
  if (rel === 'index.html') {
    builder.addExchange(baseURL, 200, headers, content);
  }
}

const unsignedBundle = builder.createBundle();

// 3. Sign with Ed25519 Integrity Block
const signer = new IntegrityBlockSigner(unsignedBundle, webBundleId, [
  new NodeCryptoSigningStrategy(privateKey)
]);

const { signedWebBundle } = await signer.sign();
const swbnPath = path.join(RELEASE_DIR, 'pingvcb.swbn');
fs.writeFileSync(swbnPath, signedWebBundle);

// 4. Generate Chrome / ChromeOS Update Manifest (update_manifest.json)
const updateManifest = {
  versions: [
    {
      version: VERSION,
      src: `https://github.com/broooooooooooooooooooooooooo/PingVCb/releases/download/v${VERSION}/pingvcb.swbn`,
      channels: ['default']
    }
  ]
};

const manifestJson = JSON.stringify(updateManifest, null, 2) + '\n';
fs.writeFileSync(path.join(ROOT, 'update_manifest.json'), manifestJson);
fs.writeFileSync(path.join(RELEASE_DIR, 'update_manifest.json'), manifestJson);
fs.writeFileSync(path.join(DIST_DIR, 'update_manifest.json'), manifestJson);

// Save public metadata (Web Bundle ID) for reference
fs.writeFileSync(
  path.join(RELEASE_DIR, 'iwa-info.json'),
  JSON.stringify({ version: VERSION, webBundleId, origin: baseURL }, null, 2) + '\n'
);

console.log(`✓ Signed Web Bundle created: ${swbnPath} (${(signedWebBundle.length / 1024).toFixed(1)} KB)`);
console.log(`✓ Web Bundle ID: ${webBundleId}`);
console.log(`✓ Update Manifest written: update_manifest.json`);
