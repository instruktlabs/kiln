import { stages } from './whole.mjs';

for (const s of process.argv.slice(2)) {
  const t = performance.now();
  await stages[s]();
  console.log(`-- ${s} ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
process.exit(0);
