# Kiln 2 preview

Keep this package independent. Three 0.188.0 belongs here. The parent package keeps 0.187.0.
Keep authored assets in separate workspaces. Never import the parent engine or its examples.
Use strict TypeScript. Before changing behaviour, run a failing test in tests/ and verify its failure.
Use bun run test and bun run typecheck. Tests belong directly under tests or its subject folders.
Do not add src or scripts to a test path. The parent test runner matches those names anywhere.
Check the saved file against its record. Absence of evidence fails a mark.
Keep private evidence, downloaded references and generated models out of the repository.
