import { z } from 'zod';

const selector = z.string().trim().min(1).max(120);
export function discoverySelectorMigration(keys: readonly string[]): string | undefined {
  if (!keys.some((key) => ['category', 'name', 'names'].includes(key))) return undefined;
  return 'Legacy Discovery selectors category/name/names were removed. Use query for search, ids (CLI --id) for exact contracts, and family (CLI --family), kind or tags for filtering. See docs/migration.md.';
}
export const discoveryInputSchema = z
  .object(
    {
      query: z.string().trim().min(1).max(500).optional(),
      ids: z
        .array(selector)
        .min(1)
        .max(6)
        .refine((ids) => new Set(ids).size === ids.length, {
          message: 'Exact IDs must be unique.',
        })
        .optional(),
      overview: z.literal(true).optional(),
      capabilities: z.literal(true).optional(),
      family: selector.optional(),
      kind: z.enum(['operation', 'assembly', 'recipe', 'shape']).optional(),
      tags: z.array(selector).min(1).max(8).optional(),
      offset: z.number().int().min(0).max(10000).optional(),
      limit: z.number().int().min(1).max(12).optional(),
    },
    {
      error: (issue) =>
        issue.code === 'unrecognized_keys' ? discoverySelectorMigration(issue.keys) : undefined,
    },
  )
  .strict()
  .superRefine((input, context) => {
    // capabilities:true may accompany any one mode: agents ask for the host facts in the
    // same first call as a search, and refusing it cost them a round trip.
    const modes = [input.query !== undefined, input.ids !== undefined, input.overview === true];
    if (modes.filter(Boolean).length > 1) {
      context.addIssue({
        code: 'custom',
        message:
          'Choose one of query, ids or overview; capabilities:true may accompany any of them.',
      });
    }
    if (
      input.ids &&
      Object.keys(input).some((entry) => entry !== 'ids' && entry !== 'capabilities')
    ) {
      context.addIssue({
        code: 'custom',
        message:
          'Use ids alone (capabilities:true may accompany it); filters and pagination apply to overview/search.',
      });
    }
  });

export function parseDiscoveryRequest(value: unknown) {
  const input = discoveryInputSchema.parse(value);
  const { capabilities, ...request } = input;
  if (capabilities && Object.keys(request).length === 0) return { mode: 'capabilities' as const };
  // Present only when requested, so a plain search or detail request is unchanged.
  const withHost = capabilities ? { capabilities } : {};
  if (request.ids) return { mode: 'detail' as const, ids: request.ids, ...withHost };
  const { overview: _, ids: __, ...filters } = request;
  return {
    ...filters,
    mode: request.query ? ('search' as const) : ('overview' as const),
    offset: request.offset ?? 0,
    limit: request.limit ?? 6,
    ...withHost,
  };
}

export type DiscoveryRequest = ReturnType<typeof parseDiscoveryRequest>;
