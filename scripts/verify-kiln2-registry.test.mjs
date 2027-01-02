import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { verifyRegistry } from './verify-kiln2-registry.mjs';

test('a fresh latest install, the downloaded bytes and the archived major must agree', () => {
  const bytes = Buffer.from('test package');
  const name = '@instruktlabs/kiln';
  const digest = (kind, fmt) => createHash(kind).update(bytes).digest(fmt);
  const latest = { name, version: '2.0.0', sha256: digest('sha256', 'hex') };
  const archive = { name, version: '1.10.2' };
  const integrity = `sha512-${digest('sha512', 'base64')}`;
  const data = { bytes, latest, archive, current: latest, legacy: archive, integrity };
  expect(() => verifyRegistry(data)).not.toThrow();
  for (const change of [
    { current: archive },
    { legacy: latest },
    { bytes: Buffer.from('changed') },
    { integrity: 'sha512-other' },
    { current: { ...latest, name: 'different' } },
    { latest: archive, current: archive },
    { archive: latest, legacy: latest },
  ])
    expect(() => verifyRegistry({ ...data, ...change })).toThrow();
});
