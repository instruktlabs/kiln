import { describe, expect, test } from 'bun:test';
import { resolveEvaluatorMode } from '../render';
import { renderGLBViaFloo } from './floo';
import { evaluateEvaluatorRequestV2 } from './handler';

const BOX_CODE = `
const meta = { name: 'EvaluatorBox' };
function build() {
  const root = createRoot('EvaluatorBox');
  createPart('Body', boxGeo(1, 1, 1), gameMaterial('#ff0000'), { parent: root });
  return root;
}`;

interface RecordedCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: Record<string, unknown>;
}

/** A Floo API stand-in: the exec step runs the real handler on the uploaded request. */
function fakeFloo(calls: RecordedCall[]): typeof fetch {
  let requestJson = '';
  let resultJson = '';
  return (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    const body =
      typeof init.body === 'string'
        ? (JSON.parse(init.body) as Record<string, unknown>)
        : undefined;
    calls.push({ url, method, headers: init.headers as Record<string, string>, body });
    if (url.endsWith('/v1/orgs/sandboxes') && method === 'POST') {
      return Response.json(
        { id: 'sbx-1', app_id: 'app-1', app_name: 'kiln-evaluator' },
        { status: 201 },
      );
    }
    if (url.includes('/files/content') && method === 'PUT') {
      requestJson = String(body?.['content']);
      return new Response(null, { status: 204 });
    }
    if (url.endsWith('/exec')) {
      resultJson = await evaluateEvaluatorRequestV2(requestJson);
      return Response.json({
        exit_code: 0,
        stdout: '',
        stderr: '',
        timed_out: false,
        truncated: false,
      });
    }
    if (url.includes('/files/content') && method === 'GET') {
      return Response.json({ content: resultJson, encoding: 'utf-8' });
    }
    if (url.endsWith('/terminate')) return new Response(null, { status: 204 });
    return new Response(null, { status: 404 });
  }) as typeof fetch;
}

describe('floo evaluator', () => {
  test('is a selectable mode and fails closed without a key', async () => {
    expect(resolveEvaluatorMode({ KILN_EVALUATOR_MODE: 'floo' })).toBe('floo');
    await expect(renderGLBViaFloo(BOX_CODE, {}, { env: {} })).rejects.toMatchObject({
      code: 'ISOLATION_UNAVAILABLE',
    });
  });

  test('runs the worker protocol in a network-blocked one-shot sandbox', async () => {
    const calls: RecordedCall[] = [];
    const result = await renderGLBViaFloo(
      BOX_CODE,
      {},
      {
        env: { FLOO_KEY: 'floo_test', FLOO_ORG_ID: 'org-1' },
        fetch: fakeFloo(calls),
        deadlineMs: 30_000,
      },
    );
    expect(result.glb.byteLength).toBeGreaterThan(0);

    const create = calls[0]!;
    expect(create.headers['Authorization']).toBe('Bearer floo_test');
    expect(create.headers['X-Floo-Org-Id']).toBe('org-1');
    expect(create.body?.['block_network']).toBe(true);
    expect(String(create.body?.['image'])).toContain('@instruktlabs/kiln@');

    const exec = calls.find((call) => call.url.endsWith('/exec'))!;
    expect(JSON.stringify(exec.body?.['command'])).toContain('evaluator-worker.mjs');
    expect(exec.body?.['timeout']).toBe(30);

    // The sandbox is terminated even though the evaluation succeeded.
    expect(calls.at(-1)?.url.endsWith('/terminate')).toBe(true);
    // The API key never reaches the sandbox: no env is set on create or exec.
    expect(create.body?.['env']).toBeUndefined();
    expect(exec.body?.['env']).toBeUndefined();
  }, 60_000);

  test('refuses an unserializable trusted TextureResolver capability', async () => {
    await expect(
      renderGLBViaFloo(
        BOX_CODE,
        { textureResolver: {} as never },
        { env: { FLOO_KEY: 'floo_test' } },
      ),
    ).rejects.toMatchObject({ code: 'INPUT_INVALID' });
  });
});
