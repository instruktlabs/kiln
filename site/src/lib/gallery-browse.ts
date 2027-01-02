import galleryOrder from '../data/gallery-order.json';

export const galleryCategories = [
  'Vegetation',
  'Architecture & Buildings',
  'Furniture & Interiors',
  'Rocks & Landscape',
  'Vehicles',
  'Characters & Animals',
  'Machinery & Equipment',
  'Props & Decoration',
] as const;

export interface BrowseAsset {
  generation?: string;
  href: string;
  name: string;
  category: string;
  tags: readonly string[];
  packs: readonly string[];
  addedOn: string;
  /** Set only on cards an owner review marks; they lead the default order. */
  verified?: unknown;
}
export interface GalleryFilters {
  made?: string;
  query?: string;
  category?: string;
  pack?: string;
  sort?: 'featured' | 'newest' | 'az';
}

const normalize = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
// The gallery's own order. The homepage's eight featured assets are a separate list in site-curation.json.
const featured = new Map(galleryOrder.order.map((href, index) => [href, index]));
const alphabetical = (a: BrowseAsset, b: BrowseAsset) =>
  a.name.localeCompare(b.name, 'en') || a.href.localeCompare(b.href, 'en');

/** Shared by static output and the interactive gallery. Never mutates source records. */
export function browseGallery<T extends BrowseAsset>(
  assets: readonly T[],
  filters: GalleryFilters = {},
): T[] {
  const words = normalize(filters.query ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return assets
    .filter((asset) => {
      const text = normalize([asset.name, asset.category, ...asset.tags, ...asset.packs].join(' '));
      return (
        (!filters.made || filters.made === 'all' || (asset.generation ?? '1') === filters.made) &&
        (!filters.category || filters.category === 'all' || asset.category === filters.category) &&
        (!filters.pack || filters.pack === 'all' || asset.packs.includes(filters.pack)) &&
        words.every((word) => text.includes(word))
      );
    })
    .sort((a, b) => {
      const shelf = Number(b.generation === '2') - Number(a.generation === '2');
      if (shelf) return shelf;
      if (filters.sort === 'az') return alphabetical(a, b);
      if (!filters.sort || filters.sort === 'featured') {
        // North Road supplies its own authored order. JavaScript sort is stable.
        if (a.generation === '2') return 0;
        const marked = Number(Boolean(b.verified)) - Number(Boolean(a.verified));
        if (marked) return marked;
        const rank = (featured.get(a.href) ?? Infinity) - (featured.get(b.href) ?? Infinity);
        if (rank && !Number.isNaN(rank)) return rank;
      }
      return b.addedOn.localeCompare(a.addedOn) || alphabetical(a, b);
    });
}
