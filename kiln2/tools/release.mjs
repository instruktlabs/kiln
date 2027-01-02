// Validate the manifest read back from the candidate archive before staging.
export function release(pkg) {
  if (
    pkg.name !== '@instruktlabs/kiln' ||
    pkg.version !== '2.0.1' ||
    pkg.private ||
    pkg.publishConfig?.tag !== 'latest' ||
    pkg.publishConfig?.access !== 'public' ||
    pkg.publishConfig.provenance !== true
  )
    throw Error('Expected the public Kiln 2.0.1 release for latest with provenance.');
  return {
    spec: pkg.name + '@' + pkg.version,
    tag: pkg.publishConfig.tag,
    gitTag: 'v' + pkg.version,
    legacy: pkg.name + '@1',
  };
}
