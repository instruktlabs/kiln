import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Loader } from 'astro/loaders';
import { decorateDocsHtml } from './docs-html';

/** The npm entry guide is the canonical install, first example and migration text. */
export function kilnGuide(): Loader {
  return {
    name: 'kiln-two-guide',
    async load({ config, store, renderMarkdown, watcher }) {
      const file = resolve(fileURLToPath(config.root), '../kiln2/README.md');
      const sync = async () => {
        const markdown = await readFile(file, 'utf8');
        const rendered = await renderMarkdown(markdown);
        if (!rendered.html.includes('id="bring-an-asset-to-kiln-2"'))
          throw new Error('Kiln 2 migration section is missing');
        rendered.html = decorateDocsHtml(
          rendered.html.replace(/^[\s\S]*?(?=<h2\b)/, ''),
          'kiln-2',
          new Set(),
        );
        store.set({ id: 'kiln-2', data: {}, body: markdown, rendered });
      };
      await sync();
      watcher?.add(file);
      watcher?.on('change', async (path) => {
        if (resolve(path) === file) await sync();
      });
    },
  };
}
