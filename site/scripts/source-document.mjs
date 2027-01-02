import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const archived = '/asset-demos/cabin-woods-psx-horror/scene-source/game.html';
export function sourceDocument(url) {
  if (url?.split('?')[0] === archived) return archived;
}

// Mirror the source document's Pages headers without touching any archive member.
export function sourceMiddleware(root) {
  return async (request, response, next) => {
    const path = sourceDocument(request.url);
    if (!path || !['HEAD', 'GET'].includes(request.method)) return next();
    try {
      const bytes = await readFile(join(root, path));
      response.setHeader('Content-Type', 'text/plain; charset=utf-8');
      response.setHeader('X-Robots-Tag', 'noindex');
      response.setHeader('Content-Length', bytes.length);
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      next(error.code === 'ENOENT' ? undefined : error);
    }
  };
}
