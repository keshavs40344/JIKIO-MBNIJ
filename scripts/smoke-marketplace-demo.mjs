import { createHmac } from 'node:crypto';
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
  const base = 'http://127.0.0.1:' + port;
  const api = async (path, options) => {
    const res = await fetch(base + path, {...options, signal: AbortSignal.timeout(10000)});
    assert.ok(res.ok, path + ' returned HTTP ' + res.status);
    return res.json();
  };
  const login = async (email, route, totpCode) => {
    const line = output.split('\n').find(line => line.includes(email + ' / '));
    assert.ok(line, 'Missing demo login');
    const password = line.split(' / ')[1].trim();
    const result = await api('/api/v1/auth/' + route + '/login', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({email,password,totpCode})});
    assert.ok(result.data?.accessToken, 'Missing access token');
    return {headers:{Authorization:'Bearer ' + result.data.accessToken}};
  };
  const catalogue = await api('/api/v1/products?limit=1');
  assert.ok(catalogue.total >= 1000, 'Expanded catalogue missing');
  const customer = await login('customer1@demo.local','customer');
  await api('/api/v1/customer/profile', customer);
  const seller = await login('icm@demo.local','customer');
  await api('/api/v1/seller/profile', seller);
  await api('/api/v1/seller/products', seller);
  const secret = output.match(/secret \(hex, local demo only\): ([a-f0-9]{40})/i)?.[1];
  assert.ok(secret, 'Missing owner MFA secret');
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const hash = createHmac('sha1', Buffer.from(secret,'hex')).update(counter).digest();
  const offset = hash[hash.length-1] & 15;
  const totp = String((hash.readUInt32BE(offset) & 0x7fffffff)%1000000).padStart(6,'0');
  const owner = await login('owner@vespera.local','admin',totp);
  await api('/api/v1/admin/stats', owner);
  const denied = await fetch(base+'/api/v1/admin/stats', customer);
  assert.ok([401,403].includes(denied.status), 'Customer must not access owner stats');
  console.log('Native demo portal smoke test passed');
} finally {
  child.kill('SIGTERM');
}
