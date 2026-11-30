/** Signs only runner-built binaries. The fixture private key stays in this process. */
import { createHash, generateKeyPairSync } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { buildSignedReleaseManifest, RELEASE_MANIFEST_FILENAME } from './build-release-manifest.js';

const dir = process.argv[2];
if (dir === undefined) throw new Error('Pass the candidate binary directory');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const signed = buildSignedReleaseManifest({
  repoRoot: process.cwd(),
  assetsDir: dir,
  keyId: 'exarchos.release.v1',
  privateKeyPem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
});
for (const asset of signed.manifest.assets) {
  const digest = createHash('sha512').update(readFileSync(path.join(dir, asset.name))).digest('hex');
  writeFileSync(path.join(dir, asset.name + '.sha512'), digest + '  ' + asset.name + '\n');
}
writeFileSync(path.join(dir, 'fixture-trust-root.pem'), publicKey.export({ format: 'pem', type: 'spki' }));
writeFileSync(path.join(dir, RELEASE_MANIFEST_FILENAME), JSON.stringify(signed) + '\n');
