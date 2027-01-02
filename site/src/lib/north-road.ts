import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const models = [
  {
    slug: 'knight',
    entry: 'knight.js',
    name: 'Knight',
    category: 'Characters & Animals',
    label: 'Character',
    tags: ['sword', 'armour', 'cloak', 'motion'],
    description:
      'From a padded coat to steel plates, each layer fits over the one beneath it. Follow the sword from the scabbard into the knight’s hand.',
  },
  {
    slug: 'buggy',
    entry: 'buggy.js',
    name: 'Buggy',
    category: 'Vehicles',
    label: 'Vehicle',
    tags: ['off-road', 'suspension', 'steering'],
    description:
      'Look behind the front wheels. Each corner has its own spring and damper, with steering links that join the rack to the wheels.',
  },
  {
    slug: 'oak',
    entry: 'oak.js',
    name: 'Oak',
    category: 'Vegetation',
    label: 'Vegetation',
    tags: ['tree', 'branches', 'leaves'],
    description:
      'A few main limbs set the silhouette. Smaller branches fill the crown, with clusters of leaves at the tips.',
  },
  {
    slug: 'castle',
    entry: 'yard.js',
    name: 'Castle',
    category: 'Architecture & Buildings',
    label: 'Architecture',
    tags: ['gate', 'drawbridge', 'towers', 'moat'],
    description:
      'Cross the moat on a timber drawbridge, then follow the stairs from the yard to the wall walk. The towers, houses and bridge each have their own file.',
  },
  {
    slug: 'zombies',
    entry: 'zombie.js',
    name: 'Zombies',
    category: 'Characters & Animals',
    label: 'Crowd',
    tags: ['undead', 'crowd', 'motion'],
    description:
      'Start with a single figure and its walk cycle. The crowd uses variations on this body to fill the road.',
  },
];
export const northRoad = models.map((model) => ({
  ...model,
  href: `/gallery/kiln-2/${model.slug}/`,
}));
type Example = (typeof northRoad)[number];

export function stagedMedia(name: string, site = process.cwd()) {
  const file = resolve(site, 'public/north-road', name);
  if (!existsSync(file)) return;
  const info = statSync(file);
  if (!info.isFile() || !info.size) return;
  if (name.endsWith('.glb') && info.size > 15_000_000)
    throw new Error(`North Road GLB exceeds 15 MB: ${name}`);
  return `/north-road/${name === 'index.html' ? '' : name}`;
}

export function readExample(model: Example, site = process.cwd()) {
  const folder =
    model.slug === 'knight'
      ? resolve(site, '../kiln2/scenes/north-road/rider/patterns/knight/whole-d/knight')
      : resolve(site, '../kiln2/examples', model.slug);
  const names = existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((file) => file.isFile() && file.name.endsWith('.js'))
        .map((file) => file.name)
        .sort()
    : [];
  const files = names
    .sort((a, b) => Number(b === model.entry) - Number(a === model.entry))
    .map((name) => ({ name, code: readFileSync(resolve(folder, name), 'utf8') }));
  const issues: string[] = [];
  if (!files.some((f) => f.name === model.entry && f.code.trim())) issues.push(model.entry);
  for (const { code } of files) {
    for (const match of code.matchAll(/\bfrom\s+['"]\.\/([^'"]+\.js)['"]/g)) {
      if (match[1] && !names.includes(match[1])) issues.push(match[1]);
    }
  }
  const poster = stagedMedia(`${model.slug}.webp`, site);
  const glb = stagedMedia(`${model.slug}.glb`, site);
  if (!poster) issues.push(`${model.slug}.webp`);
  if (!glb) issues.push(`${model.slug}.glb`);
  return { ...model, files, issues, poster, glb };
}
