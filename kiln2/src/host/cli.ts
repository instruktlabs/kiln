#!/usr/bin/env node
if (process.argv[2] === 'mcp') {
  const { serve } = await import('./mcp.js');
  serve();
} else {
  console.log('Kiln 2.0.0  ' + process.cwd());
  const { main, fail } = await import('./commands.js');
  await main().catch(fail);
}

export {};
