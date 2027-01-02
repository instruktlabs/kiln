import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r', '').trim();
export function modules(metafile) {
  const result = new Set();
  for (const output of Object.values(metafile.outputs)) {
    for (const [name, info] of Object.entries(output.inputs)) {
      if (!info.bytesInOutput) continue;
      const match = name.replaceAll('\\', '/').match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)/);
      if (match) result.add(match[1]);
    }
  }
  return [...result];
}
export function notices(names) {
  const entries = [...new Set(names)].sort().map((name) => {
    const root = join('node_modules', name);
    const { version } = JSON.parse(read(join(root, 'package.json')));
    const files = readdirSync(root).filter((f) => /^(license|notices?)(\.(txt|md))?$/i.test(f));
    if (name === 'fastnoise-lite') files.push('FastNoiseLite.js');
    if (name === 'three')
      files.push('examples/jsm/libs/mikktspace.module.js', 'examples/jsm/libs/potpack.module.js');
    if (!files.length) throw Error('Missing license for ' + name);
    return { name, version, files };
  });
  const text = [
    '# Third-party notices',
    'Kiln bundles the following code. Each license applies to the named dependency.',
  ];
  for (const { name, version, files } of entries) {
    text.push('## ' + name + ' ' + version);
    for (const file of files) {
      let source = read(join('node_modules', name, file));
      if (file === 'FastNoiseLite.js') source = source.split('\n').slice(0, 22).join('\n');
      if (file.endsWith('.module.js')) source = source.slice(0, source.indexOf('*/') + 2);
      if (source.length < 30) throw Error('Missing license in ' + file);
      text.push('### ' + file, '```text\n' + source + '\n```');
    }
  }
  text.push(
    '## Face proportions',
    'The head uses measurements from the MediaPipe canonical face model by Google, licensed under the Apache License, Version 2.0. The original mesh is not distributed. Kiln builds its own surface from the measurements. See the Apache License reproduced above.',
  );
  writeFileSync('dist/dependencies.json', JSON.stringify(entries, null, 2) + '\n');
  const doc = text.join('\n\n').replace(/[ \t]+$/gm, '') + '\n';
  if (process.env.KILN_WRITE_NOTICES === '1') writeFileSync('THIRD_PARTY_NOTICES.md', doc);
  else if (read('THIRD_PARTY_NOTICES.md') !== doc.trim())
    throw Error(
      'Bundled dependencies changed. Review and refresh THIRD_PARTY_NOTICES.md with KILN_WRITE_NOTICES=1.',
    );
}
