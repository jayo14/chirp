import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import type { AddressInfo } from 'net';

// A tiny stand-in for the backend's /gateway/auth-state endpoints.
function startStub() {
  const store = new Map<string, string>();
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.headers['x-gateway-secret'] !== process.env.WHATSAPP_GATEWAY_SECRET) { res.statusCode = 403; return res.end('{}'); }
      if (req.method === 'GET') return res.end(JSON.stringify({ files: Object.fromEntries(store) }));
      if (req.method === 'PUT') { for (const [k, v] of Object.entries(JSON.parse(body).files)) store.set(k, v as string); return res.end('{}'); }
      if (req.method === 'POST') { for (const n of JSON.parse(body).names) store.delete(n); return res.end('{}'); }
      if (req.method === 'DELETE') { store.clear(); return res.end('{}'); }
      res.statusCode = 405; res.end('{}');
    });
  });
  return new Promise<{ store: Map<string, string>; url: string; close: () => void }>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ store, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/auth-state`, close: () => server.close() })));
}

test('login is backed up, restored on an empty server and forgotten on unlink', async () => {
  process.env.WHATSAPP_GATEWAY_SECRET = 'test-secret';
  const stub = await startStub();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chirp-auth-'));
  process.env.BACKEND_AUTH_STATE_URL = stub.url;
  process.env.WHATSAPP_AUTH_DIR = dir;
  const { AuthBackup } = await import('../src/auth-backup.js');

  fs.writeFileSync(path.join(dir, 'creds.json'), '{"me":"x"}');
  fs.writeFileSync(path.join(dir, 'pre-key-1.json'), '{"k":1}');
  const backup = new AuthBackup();
  await backup.syncNow();
  assert.deepEqual([...stub.store.keys()].sort(), ['creds.json', 'pre-key-1.json']);

  fs.rmSync(path.join(dir, 'pre-key-1.json'));
  await backup.syncNow();
  assert.deepEqual([...stub.store.keys()], ['creds.json']);

  // new server: empty directory gets the login back
  const fresh = fs.mkdtempSync(path.join(os.tmpdir(), 'chirp-auth-'));
  fs.rmSync(dir, { recursive: true });
  fs.renameSync(fresh, dir);
  assert.equal(await new AuthBackup().restoreIfMissing(), 1);
  assert.equal(fs.readFileSync(path.join(dir, 'creds.json'), 'utf8'), '{"me":"x"}');

  // an existing local login is never overwritten
  fs.writeFileSync(path.join(dir, 'creds.json'), '{"me":"local"}');
  assert.equal(await new AuthBackup().restoreIfMissing(), 0);
  assert.equal(fs.readFileSync(path.join(dir, 'creds.json'), 'utf8'), '{"me":"local"}');

  // unlink: backup is deleted and not restored
  const b2 = new AuthBackup();
  b2.forget();
  fs.rmSync(dir, { recursive: true });
  assert.equal(await b2.restoreIfMissing(), 0);
  assert.equal(stub.store.size, 0);
  stub.close();
});
