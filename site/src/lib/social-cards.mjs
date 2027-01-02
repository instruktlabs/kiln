import { archiveLabel } from './archive-names.mjs';
import h7Poster from '../data/h7-poster.json' with { type: 'json' };

/**
 * The share cards, in one list: `scripts/build-site-media.mjs` draws each card from these inputs and `BaseLayout` describes
 * the same card in its Open Graph and Twitter tags, so the declared type and the alt text cannot drift from the file.
 *
 * Share cards are JPEG. Every network's crawler documents JPEG and PNG; the previous site's fixture required a PNG after two
 * LinkedIn-specific preview fixes, and WebP is not something all of them read. The site's page images stay AVIF and WebP.
 */
export const SOCIAL_CARD = { extension: '.jpg', type: 'image/jpeg', width: 1200, height: 630 };
export const socialCardPath = (slug) => `/social/${slug}${SOCIAL_CARD.extension}`;

const PACK_NAMES = { farm: 'Shapes & Seasons Farm', vehicles: 'Generic Road Vehicles' };
const poster = (image) => (image ? { src: image.src, alt: image.alt } : undefined);

/**
 * Every card the build draws, from the parsed catalog files; the archive list is `public/assets/index.json`, or an empty
 * list when the archive has not been built.
 */
export function socialCards({ packsEnabled, release, farm, vehicles, bridge, hero, foundryFloor, archive = [], textTo3d, road }) {
  const version = release.version.replace(/\.0$/, '');
  const heroPoster = packsEnabled ? poster(hero.poster) : undefined;
  const cards = [
    { slug: 'kiln-2', title: 'North Road', note: 'Five editable models made with Kiln 2.0', poster: poster(road) },
    { slug: 'home', title: 'Build and revise 3D assets with your coding agent.', note: road ? 'Kiln 2.0 · North Road' : `Kiln · ${version} release package`, poster: poster(road) ?? heroPoster },
    { slug: 'packs', title: 'Assets made with Kiln.', note: 'Kiln Commons', poster: heroPoster },
    { slug: 'farm', title: PACK_NAMES.farm, note: `${farm.assetCount} assets · Kiln Commons`, poster: packsEnabled ? poster(farm.scene.poster) : undefined },
    { slug: 'vehicles', title: PACK_NAMES.vehicles, note: `${vehicles.assetCount} assets · Kiln Commons`, poster: packsEnabled ? poster(vehicles.assets.find((asset) => asset.slug === 'sedan').poster) : undefined },
    { slug: 'scenes', title: 'Explore worlds made with Kiln.', note: 'Scenes made with Kiln', poster: heroPoster },
    { slug: 'game-demos', title: 'Game demos', note: 'H-7 pre-alpha · Mech defense', poster: poster(h7Poster) },
    { slug: 'docs', title: 'Make the next revision.', note: 'Kiln documentation' },
    { slug: 'foundry-floor', title: foundryFloor.name, note: 'Kiln Commons' },
    { slug: 'gallery', title: 'Read the source. Inspect the asset.', note: 'The Kiln gallery', poster: heroPoster },
    { slug: 'archive', title: 'Earlier Kiln examples.', note: 'Unreviewed historical examples' },
  ];
  // Its picture is committed with the page, so the card is the same with or without Commons packs.
  if (textTo3d) cards.push({ slug: 'text-to-3d', title: 'Text to 3D with your coding agent.', note: 'A walking mech and a cathedral, prompt to GLB', poster: poster(textTo3d) });
  if (packsEnabled) {
    for (const asset of [...farm.assets, ...vehicles.assets, bridge]) {
      cards.push({ slug: asset.slug, title: asset.name, note: asset.pack ? `${PACK_NAMES[asset.pack]} · Kiln Commons` : 'Standalone · Kiln Commons', poster: poster(asset.poster) });
    }
  }
  for (const asset of archive) {
    const label = archiveLabel(asset.name);
    cards.push({ slug: `archive-${asset.name}`, title: label, note: 'Earlier Kiln example · Unreviewed', poster: { src: `/${asset.poster ?? asset.thumb}`, alt: `Historical gallery render of ${label}` } });
  }
  return cards;
}

/**
 * The card as a sighted reader sees it: the picture (its own alt text), then the title and the note. Never the page title
 * alone (content review, finding 7).
 */
export function socialCardAlt(card) {
  const words = `titled “${card.title}”, with the note “${card.note}”`;
  if (!card.poster) return `Kiln share card on squared paper, ${words}.`;
  return `Kiln share card ${words}, beside a picture: ${card.poster.alt.replace(/\.$/, '')}.`;
}
