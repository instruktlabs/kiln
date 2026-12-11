import { readFileSync } from 'node:fs';
import type { RenderGlbOptions, RenderResult } from '../render';
import { AssetQaBlockedError } from '../qa/run';
import { assertNoLegacyRuntimePolicy, resolveRequirementsContext } from '../requirements-context';
import { validateMaterialLibraryPayloadAny } from '../material-library-node';
import {
  assertEvaluatorResultMaterialResources,
  assertEvaluatorResultRequirements,
  decodeEvaluatorResultV2,
  evaluatorOutcomeMessage,
  evaluatorSourceBudgetFailure,
  EVALUATOR_REQUEST_VERSION,
  type EvaluatorRequestV2,
  MAX_EVALUATOR_DEADLINE_MS,
  MAX_EVALUATOR_GLB_BYTES,
  MAX_EVALUATOR_REQUEST_BYTES,
  MAX_EVALUATOR_RESPONSE_BYTES,
} from './protocol';
import { EvaluatorSubprocessError, type EvaluatorSubprocessControls } from './subprocess';

const DEFAULT_DEADLINE_MS = 60_000;
const DEFAULT_MAX_GLB_BYTES = 16 * 1024 * 1024;
const DEFAULT_MAX_RESPONSE_BYTES = 32 * 1024 * 1024;
const DEFAULT_API_URL = 'https://api.getfloo.com';
const REQUEST_PATH = '/tmp/kiln-evaluator-request.json';
const RESULT_PATH = '/tmp/kiln-evaluator-result.json';
const WORKER_PATH = '/opt/kiln/node_modules/@instruktlabs/kiln/dist/evaluator-worker.mjs';

export interface FlooEvaluatorControls extends Omit<EvaluatorSubprocessControls, 'maxHeapMb'> {
  /** Host environment the Floo settings are read from; never sent to the sandbox. */
  env?: Record<string, string | undefined>;
  /** Transport seam for tests; defaults to the global fetch. */
  fetch?: typeof fetch;
}

function boundedInteger(value: number | undefined, fallback: number, max: number): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved < 1 || resolved > max) {
    throw new EvaluatorSubprocessError('INPUT_INVALID', 'Evaluator controls are invalid.');
  }
  return resolved;
}

/**
 * The Kiln release this host is, so the sandbox worker speaks the same protocol
 * version. The source tree and the SDK `lib/` tree sit two levels below the
 * package root; a dist bundle sits one level below it.
 */
function hostPackageSpec(env: Record<string, string | undefined>): string {
  const override = env['KILN_FLOO_PACKAGE'];
  if (override !== undefined) {
    if (!/^[@A-Za-z0-9][@A-Za-z0-9._\-/+]*$/u.test(override)) {
      throw new EvaluatorSubprocessError(
        'INPUT_INVALID',
        'KILN_FLOO_PACKAGE must be an npm package spec such as @instruktlabs/kiln@1.10.1.',
      );
    }
    return override;
  }
  for (const relative of ['../../package.json', '../package.json']) {
    try {
      const pkg = JSON.parse(readFileSync(new URL(relative, import.meta.url), 'utf8')) as {
        name?: unknown;
        version?: unknown;
      };
      if (
        pkg.name === '@instruktlabs/kiln' &&
        typeof pkg.version === 'string' &&
        /^[0-9]+\.[0-9]+\.[0-9]+(?:[-+][0-9A-Za-z.-]+)?$/u.test(pkg.version)
      ) {
        return `@instruktlabs/kiln@${pkg.version}`;
      }
    } catch {
      // Not this layout; try the next candidate, then fall back to unpinned.
    }
  }
  return '@instruktlabs/kiln';
}

function sandboxImage(env: Record<string, string | undefined>): string {
  const override = env['KILN_FLOO_IMAGE'];
  if (override) return override;
  return [
    'FROM node:22-slim',
    `RUN npm install --prefix /opt/kiln --omit=dev --no-audit --no-fund ${hostPackageSpec(env)}`,
    'WORKDIR /tmp',
    '',
  ].join('\n');
}

interface FlooConfig {
  apiKey: string;
  apiUrl: string;
  orgId?: string;
  app: string;
  image: string;
}

function resolveConfig(env: Record<string, string | undefined>): FlooConfig {
  const apiKey = env['FLOO_KEY'] ?? env['FLOO_API_KEY'];
  if (!apiKey) {
    throw new EvaluatorSubprocessError(
      'ISOLATION_UNAVAILABLE',
      'Floo evaluator is unavailable: set FLOO_KEY (or FLOO_API_KEY) to a Floo API key, ' +
        'and FLOO_ORG_ID when the key belongs to a person rather than one organization.',
    );
  }
  return {
    apiKey,
    apiUrl: (env['FLOO_API_URL'] ?? DEFAULT_API_URL).replace(/\/+$/u, ''),
    ...(env['FLOO_ORG_ID'] ? { orgId: env['FLOO_ORG_ID'] } : {}),
    app: env['KILN_FLOO_APP'] ?? 'kiln-evaluator',
    image: sandboxImage(env),
  };
}

/**
 * Run the evaluator worker in a one-shot Floo sandbox: a micro-VM with no
 * network, no host filesystem and no host environment, created for this
 * request and terminated when it ends. The request and result travel as
 * sandbox files, so the same v2 protocol the subprocess worker speaks on
 * stdin/fd3 is decoded here unchanged; exec stdout (capped by Floo at 1 MiB
 * per stream) carries nothing. The deadline bounds the worker execution,
 * as in subprocess mode; sandbox provisioning and the first image build are
 * transport setup before it. A failure is terminal: this boundary never
 * falls back to a local mode.
 */
export async function renderGLBViaFloo(
  code: string,
  options: RenderGlbOptions = {},
  controls: FlooEvaluatorControls = {},
): Promise<RenderResult> {
  if (controls.signal?.aborted) {
    throw new EvaluatorSubprocessError('CANCELLED', 'Evaluator request was cancelled.');
  }
  assertNoLegacyRuntimePolicy(options);
  const requirements = resolveRequirementsContext(options.requirements);
  if (options.textureResolver) {
    throw new EvaluatorSubprocessError(
      'INPUT_INVALID',
      'Floo evaluation does not accept host resolver capabilities.',
    );
  }
  const oversizeSource = evaluatorSourceBudgetFailure(code);
  if (oversizeSource) throw new EvaluatorSubprocessError('INPUT_INVALID', oversizeSource);
  const deadlineMs = boundedInteger(
    controls.deadlineMs,
    DEFAULT_DEADLINE_MS,
    MAX_EVALUATOR_DEADLINE_MS,
  );
  const maxGlbBytes = boundedInteger(
    controls.maxGlbBytes,
    DEFAULT_MAX_GLB_BYTES,
    MAX_EVALUATOR_GLB_BYTES,
  );
  const maxResponseBytes = boundedInteger(
    controls.maxResponseBytes,
    DEFAULT_MAX_RESPONSE_BYTES,
    MAX_EVALUATOR_RESPONSE_BYTES,
  );
  if (options.materialResources !== undefined)
    validateMaterialLibraryPayloadAny(options.materialResources);
  const request: EvaluatorRequestV2 = {
    version: EVALUATOR_REQUEST_VERSION,
    requestId: 'render-1',
    operation: 'execute-export-glb',
    code,
    options,
    limits: { maxGlbBytes },
  };
  const requestJson = JSON.stringify(request);
  if (Buffer.byteLength(requestJson, 'utf8') > MAX_EVALUATOR_REQUEST_BYTES) {
    throw new EvaluatorSubprocessError(
      'INPUT_INVALID',
      'Evaluator request exceeds its size limit.',
    );
  }

  const env = controls.env ?? process.env;
  const config = resolveConfig(env);
  const doFetch = controls.fetch ?? fetch;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    'Content-Type': 'application/json',
    ...(config.orgId ? { 'X-Floo-Org-Id': config.orgId } : {}),
  };

  async function call<T>(path: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await doFetch(`${config.apiUrl}${path}`, {
        ...init,
        headers,
        ...(controls.signal ? { signal: controls.signal } : {}),
      });
    } catch (error) {
      if (controls.signal?.aborted) {
        throw new EvaluatorSubprocessError('CANCELLED', 'Evaluator request was cancelled.');
      }
      throw new EvaluatorSubprocessError(
        'WORKER_FAILED',
        `Floo evaluator request failed: ${error instanceof Error ? error.message : 'network error'}`,
      );
    }
    if (!response.ok) {
      // Status only: an error body is not echoed into the evaluator outcome.
      throw new EvaluatorSubprocessError(
        'WORKER_FAILED',
        `Floo evaluator request failed with HTTP ${response.status}.`,
      );
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  const created = await call<{ id?: unknown }>('/v1/orgs/sandboxes', {
    method: 'POST',
    body: JSON.stringify({
      app: config.app,
      image: config.image,
      // Medium is 2 vCPU / 2 GiB; the small size's 512 MiB is the worker heap
      // cap alone, before three.js native allocations.
      size: 'medium',
      timeout: Math.ceil(deadlineMs / 1000) + 300,
      keep_warm: 0,
      block_network: true,
      tags: { kiln: 'evaluator' },
    }),
  });
  if (typeof created.id !== 'string' || !created.id) {
    throw new EvaluatorSubprocessError('PROTOCOL_ERROR', 'Evaluator returned invalid data.');
  }
  const sandboxId = encodeURIComponent(created.id);

  try {
    await call(
      `/v1/orgs/sandboxes/${sandboxId}/files/content?path=${encodeURIComponent(REQUEST_PATH)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ content: requestJson, encoding: 'utf-8' }),
      },
    );
    const exec = await call<{ exit_code?: unknown; timed_out?: unknown }>(
      `/v1/orgs/sandboxes/${sandboxId}/exec`,
      {
        method: 'POST',
        body: JSON.stringify({
          command: [
            'sh',
            '-c',
            `node --max-old-space-size=512 ${WORKER_PATH} < ${REQUEST_PATH} 3> ${RESULT_PATH}`,
          ],
          timeout: Math.max(1, Math.ceil(deadlineMs / 1000)),
        }),
      },
    );
    if (controls.signal?.aborted) {
      throw new EvaluatorSubprocessError('CANCELLED', 'Evaluator request was cancelled.');
    }
    if (exec.timed_out === true) {
      throw new EvaluatorSubprocessError('DEADLINE_EXCEEDED', 'Evaluator deadline exceeded.');
    }
    if (exec.exit_code !== 0) {
      throw new EvaluatorSubprocessError('WORKER_FAILED', 'Evaluator worker failed.');
    }
    const file = await call<{ content?: unknown; encoding?: unknown }>(
      `/v1/orgs/sandboxes/${sandboxId}/files/content?path=${encodeURIComponent(RESULT_PATH)}`,
      { method: 'GET' },
    );
    if (typeof file.content !== 'string') {
      throw new EvaluatorSubprocessError('PROTOCOL_ERROR', 'Evaluator returned invalid data.');
    }
    const resultJson =
      file.encoding === 'base64'
        ? Buffer.from(file.content, 'base64').toString('utf8')
        : file.content;
    if (Buffer.byteLength(resultJson, 'utf8') > maxResponseBytes) {
      throw new EvaluatorSubprocessError(
        'OUTPUT_LIMIT_EXCEEDED',
        'Evaluator output limit exceeded.',
        undefined,
        undefined,
        {
          stage: 'response',
          limitBytes: maxResponseBytes,
          observedBytes: Buffer.byteLength(resultJson, 'utf8'),
          atLeast: true,
        },
      );
    }
    let result: ReturnType<typeof decodeEvaluatorResultV2>;
    try {
      result = decodeEvaluatorResultV2(resultJson, maxGlbBytes, request.requestId);
      assertEvaluatorResultRequirements(result, requirements);
      assertEvaluatorResultMaterialResources(result, request.options.materialResources);
    } catch {
      throw new EvaluatorSubprocessError('PROTOCOL_ERROR', 'Evaluator returned invalid data.');
    }
    if (!result.ok) {
      if (result.error.code === 'QA_BLOCKED' && result.error.qa) {
        throw new AssetQaBlockedError(
          result.error.qa.report,
          result.error.qa.stage,
          result.error.qa.gltfValidation,
        );
      }
      throw new EvaluatorSubprocessError(
        result.error.code,
        evaluatorOutcomeMessage(result.error.code),
        result.error.diagnostic,
        result.error.solid,
        result.error.limit,
      );
    }
    return result.render;
  } finally {
    // Best effort: the sandbox also ends at its own timeout. Termination
    // must not mask the evaluation outcome, and must run even when the
    // host cancelled, so it does not carry the caller's signal.
    try {
      await doFetch(`${config.apiUrl}/v1/orgs/sandboxes/${sandboxId}/terminate`, {
        method: 'POST',
        headers,
      });
    } catch {
      // The sandbox timeout is the backstop.
    }
  }
}
