/** Keep copyable legacy examples on the compatible major without changing SDK imports. */
export function legacyCommands(markdown: string): string {
  return markdown
    .replace(/\bnpm install (?:-g )?@instruktlabs\/kiln(?![@\w/-])/g, '$&@1')
    .replace(/\bnpx (?:-y )?@instruktlabs\/kiln mcp\b/g, 'npx -y @instruktlabs/kiln@1 mcp')
    .replace('This guide covers the stable ', 'This guide covers the 1.x ')
    .replace('Install the current stable package', 'Install the 1.x package')
    .replace(
      "This selects npm's stable `latest` tag.",
      'This selects the most recent 1.x release.',
    );
}
