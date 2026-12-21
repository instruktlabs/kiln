import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { GREENWARE_PYPI, GREENWARE_REPO, GREENWARE_SITE } from '../src/lib/config';
import { buildIndexFiles } from './finalize-site.mjs';

const siteRoot = resolve(import.meta.dir, '..');
const repoRoot = resolve(siteRoot, '..');

test('Greenware destinations are the public site, repository and PyPI package', () => {
  expect(GREENWARE_SITE).toBe('https://greenware.dev/');
  expect(GREENWARE_REPO).toBe('https://github.com/instruktlabs/greenware');
  expect(GREENWARE_PYPI).toBe('https://pypi.org/project/greenware/');
});

test('the shared layout links Greenware from the nav, a top notice and the footer', async () => {
  const layout = await readFile(resolve(siteRoot, 'src/layouts/BaseLayout.astro'), 'utf8');
  expect(layout).toContain('GREENWARE_SITE');
  expect(layout).toContain('GREENWARE_REPO');
  expect(layout).toContain('GREENWARE_PYPI');
  expect(layout.match(/href=\{GREENWARE_SITE\}/g)?.length).toBeGreaterThanOrEqual(2);
  expect(layout).toContain('Greenware <span aria-hidden="true">↗</span>');
  expect(layout).toContain('Greenware is Kiln’s successor');
  expect(layout).toContain('Python package');
  expect(layout).toContain('I’ll still maintain Kiln');
  expect(layout).toContain('most of my development time now goes to Greenware');
  expect(layout).toContain('href={GREENWARE_REPO}');
  expect(layout).toContain('href={GREENWARE_PYPI}');
  expect(layout).toContain('aria-label="Greenware"');
  expect(layout).toContain('gap-x-8');
  expect(layout).not.toMatch(/\n\s*·\s*\n/);
  expect(layout).not.toContain('["Greenware"');
});

test('docs start pages point new projects at Greenware and keep the Kiln install path', async () => {
  const docsIndex = await readFile(resolve(siteRoot, 'src/pages/docs/index.astro'), 'utf8');
  const install = await readFile(resolve(repoRoot, 'docs/install.md'), 'utf8');
  expect(docsIndex).toContain('GREENWARE_SITE');
  expect(docsIndex).toContain('GREENWARE_REPO');
  expect(docsIndex).toContain('GREENWARE_PYPI');
  expect(docsIndex).toContain('aria-label="Greenware package links"');
  expect(docsIndex).toContain('gap-x-8');
  expect(docsIndex).not.toMatch(/\n\s*·\s*\n/);
  expect(docsIndex).toContain('Greenware');
  expect(docsIndex).toMatch(/new project/i);
  expect(docsIndex).toMatch(/Kiln still/);
  expect(install).toContain('Greenware');
  expect(install).toContain(GREENWARE_SITE);
  expect(install).toContain(GREENWARE_REPO);
  expect(install).toContain(GREENWARE_PYPI);
  expect(install).toMatch(/new project/i);
  expect(install).toMatch(/Kiln still/);
  expect(install).toContain('npm install @instruktlabs/kiln');
});

test('llms.txt names Greenware as Kiln’s successor with the public destinations', () => {
  const { llms } = buildIndexFiles([
    { route: '/', title: 'Kiln', description: 'Build assets with source.', noindex: false },
  ]);
  expect(llms).toContain('Greenware is Kiln’s successor');
  expect(llms).toContain('Python package');
  expect(llms).toContain(GREENWARE_SITE);
  expect(llms).toContain(GREENWARE_REPO);
  expect(llms).toContain(GREENWARE_PYPI);
});
