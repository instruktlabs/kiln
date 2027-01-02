import { openView } from './view.js';

try {
  const { url } = await openView(process.argv[2]);
  process.send?.({ url });
} catch (e) {
  process.send?.({ error: e instanceof Error ? e.message : String(e) });
}
