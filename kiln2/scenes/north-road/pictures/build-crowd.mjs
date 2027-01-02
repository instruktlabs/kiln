// Offline build. A caller supplies the destination, never the location of source art.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderCards } from './cards.mjs';
import { decodeRGB, encodeRGBA } from './png.mjs';
import { portraitsAndTunics } from './sheets.mjs';

const sources = new URL('./inputs/', import.meta.url);

async function load(name, width, height) {
  const bytes = await readFile(new URL(name, sources));
  const { data, channels } = decodeRGB(bytes, width, height);
  if (channels !== 3) throw Error(`${name} needs an 8-bit RGB source`);
  return (u, v) => {
    const x = Math.min(width - 1, Math.max(0, Math.floor(u * width)));
    const y = Math.min(height - 1, Math.max(0, Math.floor(v * height)));
    const i = (y * width + x) * 3;
    return [data[i], data[i + 1], data[i + 2]];
  };
}

/** Build the four crowd picture files from the approved artwork and posed body. */
export async function buildCrowd(destination, { fitted = false } = {}) {
  const dir = destination instanceof URL ? fileURLToPath(destination) : resolve(destination);
  await mkdir(dir, { recursive: true });
  const files = [];
  async function save(name, bytes) {
    const path = join(dir, name);
    await writeFile(path, bytes);
    files.push(path);
  }
  const png = async (name, width, height, rgba) =>
    save(`${name}.png`, await encodeRGBA(width, height, rgba));
  const shades = await portraitsAndTunics(load, png, fitted);
  await save('shades.json', JSON.stringify(shades));
  await renderCards(png);
  return files;
}
