import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';

// Use the original Express application, never the static Pages replica.
// Do not inherit production credentials or provider configuration.
const env = {};
for (const key of ['PATH','Path','SystemRoot','SYSTEMROOT','WINDIR','HOME','USERPROFILE','TEMP','TMP','TMPDIR','LANG']) {
  if (process.env[key]) env[key] = process.env[key];
}
const port = process.argv[2] || '3000';
if (!/^\d+$/.test(port) || Number(port) < 1024 || Number(port) > 65535) {
  throw new Error('Choose a port between 1024 and 65535.');
}
const password = () => 'Demo!Aa9-' + randomBytes(18).toString('hex');
Object.assign(env, {
  NODE_ENV: 'development', IKIO_MODE: 'demo', JIKIO_DEMO_MODE: 'true',
  PERSISTENCE_BACKEND: 'memory', IKIO_EXPANDED_DEMO: 'true', PORT: port,
  JIKIO_DEMO_CUSTOMER_PASSWORD: password(),
  JIKIO_DEMO_SELLER_PASSWORD: password(),
  JIKIO_DEMO_ADMIN_PASSWORD: password(),
  JIKIO_DEMO_ADMIN_TOTP_SECRET: randomBytes(20).toString('hex')
});
console.log('Local native marketplace demo: http://127.0.0.1:' + port);
console.log('Synthetic data only. State resets when stopped.');
console.log('Sample customer: customer1@demo.local / ' + env.JIKIO_DEMO_CUSTOMER_PASSWORD);
console.log('Additional seller: icm@demo.local / ' + env.JIKIO_DEMO_SELLER_PASSWORD);
console.log('Seller: weaver@banaras.local / ' + env.JIKIO_DEMO_SELLER_PASSWORD);
console.log('Owner: owner@vespera.local / ' + env.JIKIO_DEMO_ADMIN_PASSWORD);
console.log('Owner authenticator secret (hex, local demo only): ' + env.JIKIO_DEMO_ADMIN_TOTP_SECRET);
const child = spawn(process.execPath, ['--import','tsx','src/index.ts'], { env, stdio: 'inherit' });
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => child.kill(signal));
child.on('error', () => { console.error('Unable to start native demo. Run npm ci first.'); process.exitCode = 1; });
child.on('exit', (code) => { process.exitCode = code ?? 1; });
