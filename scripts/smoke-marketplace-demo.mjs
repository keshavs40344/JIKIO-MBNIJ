import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
const probe = createServer();
await new Promise((resolve, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', resolve); });
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const child = spawn(process.execPath, ['scripts/start-marketplace-demo.mjs', String(port)], {stdio: ['ignore','pipe','pipe']});
let output = '';
child.stdout.on('data', data => { output += data.toString(); });
child.stderr.on('data', data => { output += data.toString(); });
try {
  const deadline = Date.now() + 60000;
  let response;
  while (Date.now() < deadline) {
    assert.equal(child.exitCode, null, 'Demo exited before startup');
    try { response = await fetch('http://127.0.0.1:' + port, {signal: AbortSignal.timeout(2000)}); if (response.ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(response?.ok, 'Storefront did not become available');
  assert.ok((await response.text()).length > 0, 'Storefront is empty');
  assert.match(output, /customer1@demo\.local/);
  assert.match(output, /icm@demo\.local/);
  assert.match(output, /owner@vespera\.local/);
  assert.match(output, /memory; checkout simulation/);
  console.log('Native demo startup smoke test passed');
} finally {
  child.kill('SIGTERM');
}
