export function authorConfig() {
  const dir = './node_modules/@instruktlabs/kiln/lib/words/';
  const names = {
    kiln: 'index',
    'kiln/people': 'people',
    'kiln/looks': 'looks',
    three: 'three',
    'simplex-noise': 'simplex-noise',
    'fastnoise-lite': 'fastnoise-lite',
  };
  return {
    compilerOptions: {
      allowJs: true,
      checkJs: true,
      noEmit: true,
      target: 'es2022',
      module: 'esnext',
      moduleResolution: 'bundler',
      lib: ['es2023'],
      types: [],
      paths: Object.fromEntries(Object.entries(names).map(([name, f]) => [name, [`${dir + f}.d.ts`]])),
    },
    include: ['**/*.js'],
    exclude: ['saved', 'node_modules', 'export', '.kiln'],
  };
}
