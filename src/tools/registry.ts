import {
  MemoryCaptureCache,
  createCachedRenderPort,
  type CaptureCache,
} from '../views/capture-cache';
/** Shared definitions for the program-reference MCP and native authoring workflows. */

import { z } from 'zod';
import type { WorkspaceLocation } from '../workspace-location';
import { assetManifestSchema } from '../assets';
import {
  MemoryProgramStore,
  retainProgram,
  programReference,
  programRefPattern,
  type ProgramStore,
} from '../program-store';
import { assertSavedRequirementsAuthorized } from '../requirements-assets';
import {
  changedParamValues,
  checkParamValues,
  isParamsVariant,
  type ParamIssue,
  type ParamsInputV1,
  type ParamValue,
  sweepPoints,
} from '../params';
import { createKilnSourceDef, withProgramReferences } from './programs';
import { ProgramArtifactStore, type NativeCompletion } from './program-artifacts';
import { createKilnDiscoveryDef } from './discovery';
import { cutWarning, matchesAssetQuery } from './asset-text';
import { createKilnProjectDef } from './projects';
import { listAssetCatalog } from '../asset-catalog';
import { createKilnMaterialDef } from './materials';
import { createKilnReviewDef, type ReviewStore } from './review';
import { withWorkspaceContext } from './workspace';
import { describeInputError } from './actions';
import { paramsInput, paramsRecordInput, paramValuesInput } from './params-input';
import { projectOperationDefs } from './operations';
import type { KilnActionContract } from './operation-contract';
import {
  advancedCaptureInput,
  cameraShotInput,
  cameraShotRecordInput,
  cameraVec3Input,
  captureInput,
  captureRecordInput,
} from './capture-input';
import {
  COMPACT_DECIMALS,
  compactEditResult,
  compactReviewResult,
  type DetailOptions,
  partsHint,
  requestedDetail,
  reviewDetailInput,
  type ReviewDetail,
} from './review-detail';
import { createCachedEvaluatorPort, MemoryBuildCache, type BuildCache } from '../build-cache';
import * as THREE from 'three';

import { validate, type ValidationIssue } from '../validation';
import { appendSourceCheck } from '../evaluator/source-check';
import { inspectSceneStructure, renderReviewDerivativeGlb, type RenderResult } from '../render';
import type {
  AssetCategory,
  AssetIntentV1,
  HiddenNodeV1,
  ReviewedLevelOfDetailChainV1,
} from '../contracts';
import type { AssetQaReport } from '../qa';
import type { RequirementsBinding } from '../requirements-store';
import {
  assertNoLegacyRuntimePolicy,
  createRequirementsCheckpoint,
  resolveRequirementsContext,
  type RequirementsContext,
} from '../requirements-context';
import type {
  DerivativeReviewFidelityV1,
  DerivativeViewReceiptV1,
  PbrRenderPort,
  ViewFidelityReasonCode,
  ViewFidelityV1,
  ViewEvidenceHistoryV1,
} from '../composer/render-port';
import type { ViewGridResult } from '../views';
import type { EvaluatorExecutionProfileV2, EvaluatorPortV2 } from '../evaluator';
import { evaluatorSourceBudgetFailure, resolveEvaluatorPortV2 } from '../evaluator';
import { sceneNeedsPbrShading } from '../material-resources';
import { nextRenderRoute } from '../render-route';
import { KilnDraftBuffer } from '../edit-buffer';
// `agent/diff` has no imports of its own -- it is pure string work -- so this
// does not put an agent-SDK edge into the `kiln/tools` graph.
import { unifiedDiff } from '../agent/diff';
import type { GenerationCallBudget } from '../agent/call-budget';
import {
  resolveViewRenderTimeoutMs,
  type ViewRenderTimeoutContextProvider,
  type ViewRenderTimeoutResolver,
} from '../agent/view-render-timeout';
import { ViewEvidenceHistoryStore } from '../views/evidence-history';
import { BACKDROP_IDS, DEFAULT_BACKDROP_ID, type BackdropId } from '../views/background';
import { persistedPreviewFidelity } from './preview-fidelity';
import type { TextureUsage } from '../textures';

// =============================================================================
// Tool definition contract
// =============================================================================

export { KILN_ASSET_WIDGET_URI } from '../asset-widget-uri';
import { KILN_ASSET_WIDGET_URI } from '../asset-widget-uri';
export interface KilnToolDef {
  /** Shared action ownership and requirements; never hand-maintained by transports. */
  actionContract?: Readonly<Record<string, import('./operation-contract').KilnActionContract>>;
  outputSchema?: z.ZodType;
  /** Optional MCP App presentation; metadata is hidden from the language model. */
  ui?: {
    resourceUri: string;
    data(output: unknown): Promise<Record<string, unknown>>;
  };
  annotations?: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
  /** Stable tool name exposed to the model (in-process and over MCP). */
  name: string;
  /** Model-facing description shared by transports and current authoring guidance. */
  description: string;
  /** Zod schema for the tool input. */
  inputSchema: z.ZodType;
  /** Execute the tool. Returns JSON-serializable output. */
  run(input: unknown): Promise<unknown>;
  /**
   * Extract media from a `run()` output, for transports that can show the
   * model images (Strands ImageBlock tool results, MCP image content). Returns
   * the PNG bytes plus the JSON payload to send alongside them (the output
   * with any embedded base64 stripped, so the image is never double-encoded).
   * Transports without image support just use the raw `run()` output.
   */
  media?(output: unknown): { png: Uint8Array; json: unknown } | undefined;
  /**
   * Like {@link media} but for tools that return MULTIPLE images in one result
   * (kiln_screenshot_animation in perFrame mode → N frame PNGs). Transports that
   * support image arrays attach all PNGs as separate blocks; those that don't fall
   * back to {@link media} (a composite) or the raw output. Checked before `media`.
   */
  mediaMulti?(output: unknown): { pngs: Uint8Array[]; json: unknown } | undefined;
  /**
   * Reshape a `run()` output for a text transport.
   *
   * The default MCP serialization is `JSON.stringify(output, null, 2)`, which is
   * right for a result whose fields the model needs to read individually. It is
   * wrong for a result that already contains a rendered human-readable form of
   * itself, because then the wire carries the same information twice.
   *
   * `kiln_discover` is the case that forced this: it returns 92 entries
   * as a structured array (48 KB) AND as formatted text (36 KB), and pretty
   * printing the pair sent 90 KB for one call. Harnesses differ in how they cope
   * and one of them copes badly -- OpenCode truncates a result that large, spills
   * the full copy to a file, and hands the model a cut-off catalog plus the job
   * of reassembling it. A dispatched model spent twenty-two minutes grepping that
   * file and never wrote a program.
   *
   * In-process callers still get the structured array from `run()`; only the
   * wire representation changes.
   */
  text?(output: unknown): string | undefined;
}

/**
 * Host-owned context captured by tool closures. This object is never part of a
 * model-facing input schema. One bound registry belongs to one task/asset lineage;
 * hosts running independent assets construct separate contexts. Generated source
 * cannot replace the host binding or turn descriptive labels into QA policy.
 */
export interface KilnToolContext {
  projectBundleReader?: import('./projects').ProjectBundleReader;
  materialLibrary?: import('../material-library').MaterialLibrary;
  reviewStore?: ReviewStore;
  /** Shared workspace projects, supplied only by hosts that support persistent project operations. */
  projectStore?: import('../projects').ProjectStore;
  /** Host-owned immutable project/material binding for each concurrent invocation. */
  workspace?: import('../workspace').WorkspacePort;
  /** Passive host observation. Never required for evaluation or structural QA. */
  liveReview?: import('../live-review').LiveReviewPort;
  /** Snapshot a host-owned render connection at the start of a view operation.
   * The callback survives context copies; one operation keeps one connection. */
  viewRenderState?: () => Pick<KilnToolContext, 'viewRenderPort' | 'captureCacheIdentity'>;
  /** Explicitly reconsider the existing host selection, without installing or rendering. */
  reprobeRenderer?: () => Promise<import('../render-capabilities').RenderCapabilities>;
  /** Host-owned read-only status; Discovery must never invoke the image port to probe readiness. */
  renderCapabilities?: () => Promise<import('../render-capabilities').RenderCapabilities>;
  /** Resolver configuration for this evaluator only. Read descriptors without resolving bytes. */
  approvedTextureResources?: () => import('../material-resources').ApprovedTextureCatalogEntryV1[];
  /** Native harness snapshot reader; absent from CLI/MCP and ordinary inline runs. */
  skillResourceReader?: import('./skill-resource').SkillResourceReader;
  /** Durable user collections, supplied by the host; never a disposable build cache. */
  assetLibrary?: import('../assets').AssetLibrary;
  /** Host-configured export root; advertises kiln_export_to with an assetLibrary. No model-chosen root. */
  exportRoot?: import('../export-root').ExportRootWriter;
  /** Host-owned delivery URLs, for example expiring HTTPS links or a running local viewer. */
  assetDownloadUrls?: (
    collection: string,
    assetId: string,
    revisionId: string,
  ) => Promise<Record<string, string>>;
  /** Effective host defaults, captured for saved build provenance. */
  assetBuildOptions?: Record<string, unknown>;
  geometryPolicy?: import('../geometry-export').GeometryExportPolicy;
  indexPolicy?: import('../index-policy').IndexPolicy;
  localExecution?: import('../local-runtime').LocalExecution;
  /**
   * Whether the host carries source through an evaluator request, where the transport's own
   * source budget applies. Resolved from the supplied host before a build-cache wrapper
   * forges an `evaluatorPort`, so a save-time finding reads the host and not the wrapper
   * (#299). Left unset, the host is read directly.
   */
  evaluatorTransportsSource?: boolean;
  /** Host-only, lazy provenance scan for saved builds; independent of evaluator reuse. */
  prepareBuildProvenance?: () => Promise<void>;
  evaluationControls?: () => import('../evaluator/protocol').EvaluatorPortCallControlsV2;
  captureLimits?: import('../views/capture-limits').CaptureLimits;
  captureCache?: CaptureCache;
  captureCacheIdentity?: string | (() => string | undefined | Promise<string | undefined>);
  cacheCaptures?: boolean;
  /** Disposable evaluated artifacts; source persistence is independently owned by programStore. */
  buildCache?: BuildCache;
  /** Host-declared engine/dependency identity for an injected evaluator. Omit to disable its reuse. */
  evaluatorCacheIdentity?: string | (() => string | undefined);
  /** The local host already wrapped its evaluator; avoid applying the cache twice. */
  evaluatorCacheManaged?: boolean;
  /** Public registries reuse compatible local builds by default. */
  cacheEvaluations?: boolean;
  /** Fail image requests rather than substitute CPU when GPU rendering is required. */
  viewRenderRequired?: boolean;
  /** Optional shared source store for the reference-based tool surface. */
  programStore?: ProgramStore;
  /** Reads a program file inside the workspace root; advertised as `file` when present. */
  readSourceFile?: (file: string) => Promise<string>;
  /**
   * The root `readSourceFile` reads below and the setting that chose it. Discovery
   * reports it and the MCP host keeps it in file errors, so an agent working in another
   * folder can correct itself (#423). Only a local host whose user owns the folder sets it.
   */
  sourceWorkspace?: WorkspaceLocation;
  /** Private evaluated revisions for native completion; never accepted as tool input. */
  programArtifacts?: ProgramArtifactStore;
  /** The review detail a result takes when the call names none; the packaged host reads KILN_RESULT_DETAIL. */
  resultDetail?: ReviewDetail;
  /** Host binding, snapshotted before each evaluation. Omit for neutral authoring. */
  requirements?: RequirementsBinding;
  /** Retained only to issue an explicit migration error; never executed. */
  intent?: AssetIntentV1;
  /** Retained only to issue an explicit migration error; never executed. */
  category?: AssetCategory;
  /** Host-owned material acceptance contract. The model cannot weaken it through
   * generated source or tool input. Each required usage must be backed by an
   * exact baked procedural texture binding in the rendered GLB. */
  requiredProceduralTextureUsages?: readonly RequiredProceduralTextureUsage[];
  /**
   * Host-injected GPU renderer for the in-loop view grid. Absent by default, and
   * absent means every render stays on the CPU rasterizer — byte-identical to the
   * behavior before this existed.
   *
   * The engine never opens a socket itself (AGENTS.md): the host owns the HTTP
   * adapter, auth, and configuration, and {@link captureViewsViaPort} stays the
   * single owner of the deadline, PNG validation, grid composition, and the
   * never-throw CPU fallback. This field is the injection point, nothing more.
   */
  viewRenderPort?: PbrRenderPort;
  /**
   * Deadline for ONE in-loop port call. Deliberately separate from the deadline
   * the host uses for the post-loop artifact sheet, and expected to be far
   * shorter: nothing waits on the artifact sheet, whereas an in-loop render
   * blocks the agent mid-thought. A slow GPU must fall back to the CPU raster
   * quickly rather than stall the loop. Defaults to
   * {@link DEFAULT_INLOOP_VIEW_RENDER_TIMEOUT_MS}.
   */
  viewRenderTimeoutMs?: number;
  /** Dynamic host state sampled immediately before every port call. */
  viewRenderTimeoutContext?: ViewRenderTimeoutContextProvider;
  /** Host policy for deriving one deadline from warm-up/budget state. */
  viewRenderTimeoutResolver?: ViewRenderTimeoutResolver;
  /**
   * Host tally hook, called once per in-loop grid with whoever actually drew it.
   *
   * Reporting rides this callback rather than the tool's OUTPUT so the decision
   * stays invisible to the model's own reasoning, and rides neither the input
   * schema nor the description so the cached tool definition is untouched (the
   * program's schema/prompt-invalidation window is reserved — see the P6 rule).
   * Never throws into the render path: a host callback that throws is swallowed.
   */
  onViewsRendered?(event: InLoopViewRender): void;
  /**
   * Optional host-owned visual observer for authors that cannot consume image
   * input. When present, media-bearing tool results are sent here out of band
   * and the author receives only the returned structured observation plus the
   * ordinary JSON metrics. Raw pixels never enter the author transcript.
   *
   * The engine does not construct a model or network client. Studio owns the
   * observer model, prompt, schema validation, deadline, accounting, and retry
   * policy. A port failure degrades to an explicit unavailable marker rather
   * than leaking the image or failing the render tool.
   */
  renderObservationPort?: RenderObservationPort;
  /** Shared generation-global allowance, forwarded to the host observer port. */
  generationCallBudget?: GenerationCallBudget;
  /** Shared bounded hash-only evidence ledger for one agent/tool session. */
  viewEvidenceHistory?: ViewEvidenceHistoryStore;
  /** Host-owned generated-source execution boundary. Production selects
   * `evaluator-required`; trusted local/test callers may retain the explicit
   * compatibility profile. */
  evaluatorPort?: EvaluatorPortV2;
  evaluatorProfile?: EvaluatorExecutionProfileV2;
}

export type RequiredProceduralTextureUsage = Extract<
  TextureUsage,
  'albedo' | 'normal' | 'metallicRoughness' | 'emissive'
>;

export interface ProceduralTextureMaterialContract {
  required: RequiredProceduralTextureUsage[];
  present: RequiredProceduralTextureUsage[];
  missing: RequiredProceduralTextureUsage[];
}

function proceduralTextureMaterialContract(
  rendered: RenderResult,
  context: KilnToolContext,
): ProceduralTextureMaterialContract | undefined {
  const required = [...new Set(context.requiredProceduralTextureUsages ?? [])];
  if (required.length === 0) return undefined;
  const available = new Set(
    (rendered.bakedTextures ?? []).map((entry) => entry.usage as RequiredProceduralTextureUsage),
  );
  const present = required.filter((usage) => available.has(usage));
  const missing = required.filter((usage) => !available.has(usage));
  return { required, present, missing };
}

function missingProceduralTextureResult(
  rendered: RenderResult,
  context: KilnToolContext,
):
  | {
      ok: false;
      error: string;
      materialContract: ProceduralTextureMaterialContract;
      warnings: string[];
      requirements?: RequirementsContext;
      qaReport?: AssetQaReport;
    }
  | undefined {
  const materialContract = proceduralTextureMaterialContract(rendered, context);
  if (!materialContract || materialContract.missing.length === 0) return undefined;
  const missing = materialContract.missing.join(', ');
  return {
    ok: false,
    error:
      `Material contract missing procedural texture usages: ${missing}. ` +
      'Create and bind each missing usage through pbrMaterial; derive a normal with ' +
      'normalMapFromHeight when appropriate, then render the corrected buffer again.',
    materialContract,
    requirements: rendered.requirements,
    warnings: [...rendered.warnings],
    ...(rendered.meta.qaReport ? { qaReport: rendered.meta.qaReport as AssetQaReport } : {}),
  };
}

/** JSON-safe value accepted from a host visual observer. */
export type RenderObservationValue =
  | null
  | boolean
  | number
  | string
  | RenderObservationValue[]
  | { [key: string]: RenderObservationValue };

/** Evidence passed to a host visual observer, never to the author model. */
export interface RenderObservationInput {
  /** Model-facing tool that produced the evidence. */
  toolName: string;
  /** One grid PNG for ordinary render/inspect, or multiple animation frames. */
  pngs: readonly Uint8Array[];
  /** The same base64-free metrics JSON a direct-vision author would receive. */
  json: unknown;
  /** Trusted request intent, when the host supplied one. */
  intent?: AssetIntentV1;
  /** Current host binding and neutral policy receipt, independent of generated labels. */
  requirements?: RequirementsContext;
  /**
   * Shared generation-global allowance. The host must debit role `observer`
   * immediately before each actual provider dispatch; image preparation,
   * sub-cap rejection, and other pre-dispatch failures must not consume it.
   */
  generationCallBudget?: GenerationCallBudget;
}

/** Host-injected, model-free engine seam for a bounded VLM observer. */
export type RenderObservationPort = (
  input: RenderObservationInput,
) => Promise<RenderObservationValue>;

/** One in-loop grid, and who drew it. Counted by the host, never shown to the model. */
export interface InLoopViewRender {
  /** The port's own renderer id when the GPU drew it; `cpu-raster` when it did not. */
  renderer: string;
  /** True when a port was injected and did not produce the grid. */
  degraded: boolean;
  /** Why the port was bypassed. Only set when `degraded`. */
  degradedReason?: string;
  /** Whether the scene held anything a flat raster cannot show (the routing predicate). */
  neededPbr: boolean;
}

/**
 * In-loop port deadline. Well under the engine's post-loop default because the
 * cost of waiting is completely different here: this one blocks the agent.
 */
export const DEFAULT_INLOOP_VIEW_RENDER_TIMEOUT_MS = 6000;

function resolveInLoopViewRenderTimeoutMs(
  context: KilnToolContext,
  requestKind: 'in-loop-grid' | 'derivative-cell',
): number {
  return resolveViewRenderTimeoutMs({
    requestKind,
    defaultTimeoutMs: DEFAULT_INLOOP_VIEW_RENDER_TIMEOUT_MS,
    ...(context.viewRenderTimeoutMs !== undefined
      ? { timeoutMs: context.viewRenderTimeoutMs }
      : {}),
    ...(context.viewRenderTimeoutContext
      ? { contextProvider: context.viewRenderTimeoutContext }
      : {}),
    ...(context.viewRenderTimeoutResolver ? { resolver: context.viewRenderTimeoutResolver } : {}),
  });
}

function toolRequirements(context: KilnToolContext): RequirementsContext {
  assertNoLegacyRuntimePolicy(context);
  return resolveRequirementsContext(context.requirements);
}

async function evaluateGeneratedSource(
  code: string,
  context: KilnToolContext,
  optimize: 'off' | 'auto' = 'off',
  params?: ParamsInputV1,
): Promise<RenderResult> {
  const requirements = toolRequirements(context);
  return resolveEvaluatorPortV2(
    context.evaluatorPort,
    context.evaluatorProfile ?? 'trusted-local',
  ).render(
    code,
    {
      optimize,
      ...(context.workspace?.current()?.materialResources.records.length
        ? { materialResources: context.workspace.current()!.materialResources }
        : {}),
      ...(context.geometryPolicy ? { geometryPolicy: context.geometryPolicy } : {}),
      ...(context.indexPolicy ? { indexPolicy: context.indexPolicy } : {}),
      ...(requirements.binding ? { requirements: requirements.binding } : {}),
      ...(params ? { params } : {}),
    },
    context.evaluationControls?.(),
  );
}

interface EvaluationEvidence {
  requirements?: RequirementsContext;
  qaReport?: AssetQaReport;
}
function evaluationEvidence(rendered: RenderResult): EvaluationEvidence {
  return {
    requirements: rendered.requirements,
    ...(rendered.meta.qaReport ? { qaReport: rendered.meta.qaReport as AssetQaReport } : {}),
  };
}

/**
 * Build (or take from the build cache) and load the review scene. The scene is lent by the
 * host's review scene cache: the caller owns it until it runs the release pushed onto
 * `releases`, which it must do in a `finally`. A later call on the same artifact then skips the
 * load, and a concurrent one loads its own copy.
 */
async function loadEvaluatedReviewScene(
  code: string,
  context: KilnToolContext,
  releases: Array<() => void>,
  params?: ParamsInputV1,
) {
  const rendered = await evaluateGeneratedSource(code, context, 'off', params);
  try {
    // A variant is not the program's artifact: only the default build is observed as one.
    if (!isParamsVariant(rendered.params)) context.liveReview?.artifact(code, rendered);
  } catch {
    /* Optional observation. */
  }
  const { loadGlbReviewScene } = await import('../views');
  const { reviewSceneCache } = await import('../views/review-scene-cache');
  // The cache registers the scene, so shots of one state also share a derivative export.
  const lease = await reviewSceneCache.lease(
    rendered.artifactGlbSha256,
    () => loadGlbReviewScene(rendered.glb, context.evaluationControls?.()),
    rendered.tris,
  );
  releases.push(lease.release);
  // The build, the load and the scene check are long steps; let other calls run between them.
  await (await import('../views/event-loop')).pauseForEventLoop(
    context.evaluationControls?.().signal,
  );
  return { rendered, ...lease.scene };
}

const viewEvidenceHistoryByContext = new WeakMap<KilnToolContext, ViewEvidenceHistoryStore>();
const VIEW_EVIDENCE_GUIDANCE =
  ' viewEvidence.current describes ONLY this request. lastFaithful is older hash-only evidence for reference, not reused pixels and not current verification.';

function withViewEvidenceHistory(context: KilnToolContext): KilnToolContext {
  if (context.viewEvidenceHistory) return context;
  let history = viewEvidenceHistoryByContext.get(context);
  if (!history) {
    history = new ViewEvidenceHistoryStore();
    viewEvidenceHistoryByContext.set(context, history);
  }
  return { ...context, viewEvidenceHistory: history };
}

async function sha256Glb(bytes: Uint8Array): Promise<`sha256:${string}`> {
  const digest = new Uint8Array(
    await globalThis.crypto.subtle.digest('SHA-256', Uint8Array.from(bytes)),
  );
  return `sha256:${[...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

/** Render one purpose-built review GLB. Generated source has already executed;
 * both GPU and geometry-flat fallback consume only the serialized derivative. */
async function renderDerivativeCell(
  input: import('../views').DerivativeCellRenderInput,
  context: KilnToolContext,
): Promise<import('../views').DerivativeCellRenderResult> {
  const exportDerivative = async () => {
    let derivativeRoot = input.root as THREE.Object3D;
    if (input.backfaceCull === false) {
      const { cloneReviewScene } = await import('../views/scene-copy');
      derivativeRoot = cloneReviewScene(derivativeRoot, { omitHidden: true, doubleSided: true });
    }
    // `withCameraVisibility` and `isolateSubtree` express isolation by clearing
    // `mesh.visible`. The CPU rasterizer culls on that flag (see views/raster.ts),
    // but glTF carries no per-mesh visibility, so serializing unfiltered ships the
    // hidden geometry to the GPU service and makes isolate a silent no-op on exactly
    // the material-faithful path it is most useful on. Prune on a copy: the caller
    // restores `.visible` afterwards and must not observe a mutated scene. Required
    // joint ancestors survive as transform-only nodes in the derivative.
    const { withoutHiddenMeshes } = await import('../views/camera');
    derivativeRoot = withoutHiddenMeshes(derivativeRoot);
    // The scene here was loaded back from a GLB this engine already produced and
    // adjudicated, so a cell needs its bytes and none of the build's evidence.
    // Review reconstruction preserves UV2 and UV3; the legacy authored exporter
    // does not carry them into the GPU derivative.
    return renderReviewDerivativeGlb(derivativeRoot, { gltfExporter: 'three' });
  };
  // Shots of one scene state share an export. The key is read off the scene as it stands
  // for this shot, not off the request; see views/derivative-memo.ts.
  const { derivativeGlbMemo, derivativeStateKey } = await import('../views/derivative-memo');
  const derivativeGlb = await derivativeGlbMemo.bytes(
    derivativeStateKey(input.root, { backfaceCull: input.backfaceCull !== false }),
    exportDerivative,
  );
  const { cameraFromBounds, measureBounds } = await import('../views');
  const camera =
    input.camera ??
    cameraFromBounds(
      input.frameBounds ?? measureBounds(input.root),
      input.view.dir,
      1,
      undefined,
      measureBounds(input.root),
    );
  const inputGlbSha256 = await sha256Glb(derivativeGlb);
  let degradeReason: string | undefined;
  const derivativeReasonCodes: ViewFidelityReasonCode[] = [];

  if (context.viewRenderPort) {
    const { captureViewPngsViaPort } = await import('../views/port');
    const ported = await captureViewPngsViaPort(
      context.viewRenderPort,
      derivativeGlb,
      resolveInLoopViewRenderTimeoutMs(context, 'derivative-cell'),
      [input.view.dir],
      input.size,
      [camera],
      context.captureLimits,
      input.backdrop,
      context.evaluationControls?.(),
    );
    context.evaluationControls?.().signal?.throwIfAborted();
    if (ported.ok && ported.derivativeFidelityAttested) {
      if (ported.inputGlbSha256 !== inputGlbSha256) {
        throw new Error(
          `validated derivative receipt hash mismatch (${ported.inputGlbSha256} != ${inputGlbSha256})`,
        );
      }
      const receipt: DerivativeViewReceiptV1 = {
        version: 'kiln.view-fidelity.v1',
        derivativeLabel: input.label,
        camera,
        cameraFidelity: 'echo-validated',
        ...(ported.captureCache ? { captureCache: ported.captureCache } : {}),
        requested: 'full-preferred',
        delivered: 'full-material',
        materialFaithful: true,
        exactArtifact: false,
        rendererId: ported.rendererId,
        inputGlbSha256,
        degraded: false,
      };
      try {
        context.onViewsRendered?.({
          renderer: ported.rendererId,
          degraded: false,
          neededPbr: true,
        });
      } catch {
        /* best effort */
      }
      return { png: Buffer.from(ported.pngs[0]!), receipt };
    }
    if (ported.ok) {
      degradeReason = 'view render port returned no derivative material/hash receipt';
      derivativeReasonCodes.push('DERIVATIVE_RECEIPT_UNAVAILABLE');
    } else {
      degradeReason = ported.reason;
      if (ported.reason.includes('derivative receipt hash mismatch')) {
        derivativeReasonCodes.push('DERIVATIVE_RECEIPT_INVALID');
      }
    }
  } else if (input.gpuUnsupportedReasonCode) {
    degradeReason = 'GPU auto-framing cannot preserve the requested derivative focus bounds';
  } else {
    degradeReason = 'material-faithful view render port unavailable';
  }

  if (context.viewRenderRequired) throw new Error(`Required GPU render failed: ${degradeReason}`);
  const { renderGlbViewCell, CPU_RASTER_RENDERER_ID } = await import('../views');
  const produceFlat = async () =>
    renderGlbViewCell(derivativeGlb, input.view, {
      size: input.size,
      camera,
      ...(context.evaluationControls ? { execution: context.evaluationControls() } : {}),
      ...(input.backdrop ? { backdrop: input.backdrop } : {}),
      ...(input.backfaceCull !== undefined ? { backfaceCull: input.backfaceCull } : {}),
      ...(input.frameBounds ? { frameBounds: input.frameBounds } : {}),
    });
  const flat: import('../views').GlbViewCellResult & {
    captureCache?: { hit: boolean };
  } = context.captureCache
    ? await (await import('../views/capture-cache')).captureCpuCell(
        context.captureCache,
        {
          artifactGlbSha256: inputGlbSha256,
          rendererId: CPU_RASTER_RENDERER_ID,
          camera,
          size: input.size,
          backfaceCull: input.backfaceCull ?? true,
          ...(input.backdrop ? { backdrop: input.backdrop } : {}),
        },
        produceFlat,
      )
    : await produceFlat();
  if (flat.inputGlbSha256 !== inputGlbSha256) {
    throw new Error(
      `derivative GLB fallback hash mismatch (${flat.inputGlbSha256} != ${inputGlbSha256})`,
    );
  }
  const reasonCodes = [
    'FULL_MATERIAL_RENDER_UNAVAILABLE',
    ...(input.gpuUnsupportedReasonCode ? [input.gpuUnsupportedReasonCode] : []),
    ...derivativeReasonCodes,
    ...flat.reasonCodes,
  ] as ViewFidelityReasonCode[];
  const receipt: DerivativeViewReceiptV1 = {
    version: 'kiln.view-fidelity.v1',
    derivativeLabel: input.label,
    camera,
    cameraFidelity: 'engine-resolved',
    ...(flat.captureCache
      ? {
          captureCache: {
            hit: flat.captureCache.hit,
            reused: flat.captureCache.hit ? 1 : 0,
            total: 1,
          },
        }
      : {}),
    requested: 'full-preferred',
    delivered: 'geometry-flat',
    materialFaithful: false,
    exactArtifact: false,
    rendererId: CPU_RASTER_RENDERER_ID,
    inputGlbSha256,
    degraded: true,
    degradeReason,
    reasonCodes,
  };
  try {
    context.onViewsRendered?.({
      renderer: CPU_RASTER_RENDERER_ID,
      degraded: true,
      degradedReason: degradeReason,
      neededPbr: true,
    });
  } catch {
    /* best effort */
  }
  return { png: flat.png, receipt };
}

/** The artifact a call loaded: its bytes, their hash, and the review scene loaded from them. */
interface LoadedArtifactScene {
  rendered: Pick<RenderResult, 'glb' | 'artifactGlbSha256'>;
  root: unknown;
  reasonCodes: readonly string[];
  /**
   * Whether these bytes are a retained reviewed artifact a caller can select: see
   * {@link ViewFidelityV1}. The caller decides, because only it knows what it retains.
   */
  exactArtifact: boolean;
}

/**
 * Whether the host already retains these exact bytes as the reviewed artifact of `code`, so a
 * view of them is a view of what `kiln_finish` would select. A tool that retains nothing itself
 * (`kiln_inspect`) asks this; one that retains what it reviews (`kiln_render`) does not need to.
 */
async function retainsArtifact(
  code: string,
  rendered: Pick<RenderResult, 'artifactGlbSha256' | 'requirements'>,
  context: KilnToolContext,
): Promise<boolean> {
  if (!context.programArtifacts) return false;
  try {
    const { programReference } = await import('../program-store');
    const retained = context.programArtifacts.get(
      await programReference(code),
      rendered.requirements,
    );
    return retained.rendered.artifactGlbSha256 === rendered.artifactGlbSha256;
  } catch {
    return false;
  }
}

/**
 * Shots that change only the camera, drawn from the build's own bytes. Host telemetry counts each
 * one, as it does a derivative cell; a shot left undrawn renders as a derivative cell and reports there.
 * Without a view port the CPU rasterizer draws them from the review scene loaded from those bytes.
 */
async function renderExactArtifactShots(
  input: {
    shots: import('../views').ResolvedCameraShotV1[];
    size: number;
    backdrop: import('../views/background').BackdropId;
  },
  artifact: LoadedArtifactScene,
  context: KilnToolContext,
): Promise<readonly (import('../views').DerivativeCellRenderResult | undefined)[] | undefined> {
  if (!context.viewRenderPort) {
    // A required GPU render fails on the derivative route, which says why.
    return context.viewRenderRequired
      ? undefined
      : renderExactArtifactShotsOnCpu(input, artifact, context);
  }
  const { captureExactArtifactShotsViaPort } = await import('../views/port');
  const cells = await captureExactArtifactShotsViaPort(
    context.viewRenderPort,
    artifact.rendered.glb,
    resolveInLoopViewRenderTimeoutMs(context, 'derivative-cell'),
    input.shots,
    input.size,
    {
      exactArtifact: artifact.exactArtifact,
      ...(context.captureLimits ? { limits: context.captureLimits } : {}),
      backdrop: input.backdrop,
      ...(context.evaluationControls ? { execution: context.evaluationControls() } : {}),
    },
  );
  context.evaluationControls?.().signal?.throwIfAborted();
  for (const cell of cells) {
    if (!cell) continue;
    try {
      context.onViewsRendered?.({
        renderer: cell.receipt.rendererId,
        degraded: false,
        neededPbr: true,
      });
    } catch {
      /* best effort */
    }
  }
  return cells;
}

/**
 * Geometry-flat cells of camera-only shots, rasterized from the review scene the artifact loaded
 * into, so no derivative is exported or parsed. Cached under the artifact's hash.
 */
async function renderExactArtifactShotsOnCpu(
  input: {
    shots: import('../views').ResolvedCameraShotV1[];
    size: number;
    backdrop: import('../views/background').BackdropId;
  },
  artifact: LoadedArtifactScene,
  context: KilnToolContext,
): Promise<import('../views').DerivativeCellRenderResult[]> {
  const { rasterizeCameraPaced } = await import('../views/camera');
  const { encodePng, CPU_RASTER_RENDERER_ID } = await import('../views');
  const { captureCpuCell } = await import('../views/capture-cache');
  const { size, backdrop } = input;
  const inputGlbSha256 = artifact.rendered.artifactGlbSha256;
  const { exactArtifact } = artifact;
  const degradeReason = 'material-faithful view render port unavailable';
  const reasonCodes = [
    'FULL_MATERIAL_RENDER_UNAVAILABLE',
    ...artifact.reasonCodes,
    ...(exactArtifact ? [] : ['IN_LOOP_BUILD_NOT_PERSISTED']),
  ] as ViewFidelityReasonCode[];
  const cells: import('../views').DerivativeCellRenderResult[] = [];
  for (const shot of input.shots) {
    const produce = async (): Promise<import('../views').GlbViewCellResult> => ({
      png: encodePng(
        await rasterizeCameraPaced(
          artifact.root,
          shot.camera,
          size,
          true,
          backdrop,
          context.evaluationControls?.().signal,
        ),
        size,
        size,
      ),
      width: size,
      height: size,
      inputGlbSha256,
      reasonCodes: [],
      meshCount: 0,
      instanceCount: 0,
    });
    const flat: import('../views').GlbViewCellResult & { captureCache?: { hit: boolean } } =
      context.captureCache
        ? await captureCpuCell(
            context.captureCache,
            {
              artifactGlbSha256: inputGlbSha256,
              // Drawn from the loaded review scene, not a parse of the bytes: its own key space.
              rendererId: `${CPU_RASTER_RENDERER_ID}/review-scene`,
              camera: shot.camera,
              size,
              backfaceCull: true,
              backdrop,
            },
            produce,
          )
        : await produce();
    context.evaluationControls?.().signal?.throwIfAborted();
    cells.push({
      png: flat.png,
      receipt: {
        version: 'kiln.view-fidelity.v1',
        derivativeLabel: shot.name,
        camera: shot.camera,
        cameraFidelity: 'engine-resolved',
        ...(flat.captureCache
          ? {
              captureCache: {
                hit: flat.captureCache.hit,
                reused: flat.captureCache.hit ? 1 : 0,
                total: 1,
              },
            }
          : {}),
        requested: 'full-preferred',
        delivered: 'geometry-flat',
        materialFaithful: false,
        exactArtifact,
        rendererId: CPU_RASTER_RENDERER_ID,
        inputGlbSha256,
        degraded: true,
        degradeReason,
        reasonCodes: [...reasonCodes],
      },
    });
    try {
      context.onViewsRendered?.({
        renderer: CPU_RASTER_RENDERER_ID,
        degraded: true,
        degradedReason: degradeReason,
        neededPbr: true,
      });
    } catch {
      /* best effort */
    }
  }
  return cells;
}

function derivativeReviewFidelity(
  receipts: DerivativeViewReceiptV1[] | undefined,
): DerivativeReviewFidelityV1 | undefined {
  if (!receipts?.length) return undefined;
  const materialFaithful = receipts.every((receipt) => receipt.materialFaithful);
  const exactArtifact = receipts.every((receipt) => receipt.exactArtifact);
  const reasonCodes = [
    ...new Set(receipts.flatMap((receipt) => receipt.reasonCodes ?? [])),
  ] as ViewFidelityReasonCode[];
  return {
    version: 'kiln.derivative-review-fidelity.v1',
    requested: 'full-preferred',
    delivered: materialFaithful ? 'full-material' : 'geometry-flat',
    materialFaithful,
    exactArtifact,
    degraded: receipts.some((receipt) => receipt.degraded),
    receipts,
    ...(reasonCodes.length ? { reasonCodes } : {}),
  };
}

// =============================================================================
// Schemas
// =============================================================================

const validateInput = z.object({
  code: z.string().describe('Kiln source code (defines `meta` + `build()`, optional `animate()`).'),
});

const renderInput = z.object({
  code: z.string().describe('Kiln source code to execute and render to an in-memory GLB.'),
});

const renderViewsInput = renderInput.extend({
  capture: captureInput,
  detail: reviewDetailInput,
  params: paramsInput.optional(),
});
/** Advertised with `params` opaque (served as shape:params); the tool enforces `renderViewsInput`. */
const renderViewsAdvertisedInput = renderViewsInput.extend({ params: paramsRecordInput });

/** Where the complete report of this call goes when the host observes it: rule 7's retained report. */
const reviewDetailOptions = (context: KilnToolContext): DetailOptions => ({
  retainedReport: () => {
    const operation = context.liveReview?.currentOperation?.();
    return operation
      ? {
          operationId: operation.operationId,
          path: `.kiln/review/${operation.operationId}/evaluation.json`,
        }
      : undefined;
  },
});

/** Unified-agent schema: the working buffer supplies `code`, while the model
 * still owns the deliberately bounded camera selection. Keeping this derived
 * from the registry schema prevents the Strands skin from silently lagging the
 * canonical capture contract. */
export const renderViewsBufferInput = renderViewsInput.omit({ code: true });

const screenshotAnimationInput = z.object({
  shot: cameraShotInput.optional(),
  measureParts: z
    .array(cameraShotInput.shape.subject.unwrap())
    .min(1)
    .max(16)
    .optional()
    .describe(
      'Exact names or paths of subtrees measured together at each phase, independent of camera selection.',
    ),
  frames: z.number().int().min(2).max(6).optional(),
  frameTimes: z
    .array(z.number().min(0).max(1))
    .min(1)
    .max(9)
    .optional()
    .describe('Ordered phase fractions 0..1; mutually exclusive with frames.'),
  framing: z.enum(['locked', 'follow']).optional(),
  size: z.number().int().min(128).max(1024).optional().describe('Frame size in px; default 256.'),
  detail: reviewDetailInput,
  code: z
    .string()
    .describe('Kiln source code to execute; must define animate() returning the named clip.'),
  clip: z
    .string()
    .describe(
      'The animation clip to view, by name (e.g. "walk", "attack"). Must be one your animate() returns.',
    ),
  camera: z
    .string()
    .optional()
    .describe(
      'Camera angle: right (default — side profile, best for leg swing + knee bend direction), front ' +
        '(reveals sideways/lateral motion), back, left, top, or three-quarter.',
    ),
  perFrame: z
    .boolean()
    .optional()
    .describe(
      'Return the frames as separate high-res images instead of one composite grid. Default false.',
    ),
});

/** Advertised with the shot opaque (stated once in kiln_render); the tool enforces `screenshotAnimationInput`. */
const screenshotAnimationAdvertisedInput = screenshotAnimationInput.extend({
  shot: cameraShotRecordInput,
});

const viewInteriorInput = z.object({
  capture: advancedCaptureInput.optional(),
  code: z.string().describe('Kiln source code to execute and render with the roof hidden.'),
  nodeName: z
    .string()
    .optional()
    .describe(
      'Override: lift the roof by exact node name instead of by role. Matches that node and its ' +
        'children. Normally OMIT it — Kiln finds the roof from its semantic role (anything built ' +
        'with createRoofPlanes/createGableRoof), falling back to historical "Roof" naming.',
    ),
});

/** Advertised with capture opaque; the tool enforces `viewInteriorInput`. */
const viewInteriorAdvertisedInput = viewInteriorInput.extend({ capture: captureRecordInput });

// =============================================================================
// kiln_validate
// =============================================================================

/**
 * Whether this host sends source through an evaluator request, where the transport's own
 * source budget applies. Trusted in-process evaluation builds no request, so a program
 * between the store limit and the transport limit renders there and is not a finding (#299).
 */
function transportsEvaluatorSource(context: KilnToolContext): boolean {
  if (context.evaluatorTransportsSource !== undefined) return context.evaluatorTransportsSource;
  if (context.localExecution) return context.localExecution.mode !== 'in-process';
  return Boolean(context.evaluatorPort) || context.evaluatorProfile === 'evaluator-required';
}

/** The transport source budget as a save-time advisory, before a render spends the cause. */
function sourceBudgetAdvisory(code: string, context: KilnToolContext): string[] {
  if (!transportsEvaluatorSource(context)) return [];
  const failure = evaluatorSourceBudgetFailure(code);
  return failure ? [failure] : [];
}

function runValidate(
  input: z.infer<typeof validateInput>,
  context: KilnToolContext,
): {
  valid: boolean;
  errors: string[];
  warnings: string[];
  issues: ValidationIssue[];
  validationScope: 'syntax-and-sandbox';
  requirements: RequirementsContext;
} {
  const requirements = toolRequirements(context);
  const result = validate(input.code);
  return {
    validationScope: 'syntax-and-sandbox',
    requirements,
    valid: result.valid,
    errors: result.errors,
    issues: result.issues,
    warnings: [
      ...sourceBudgetAdvisory(input.code, context),
      ...result.warnings.map((w) => (w.fixHint ? `${w.message} (${w.fixHint})` : w.message)),
    ],
  };
}

// =============================================================================
// kiln_render
// =============================================================================

const partListInput = z
  .object({
    query: z
      .string()
      .max(4096)
      .optional()
      .describe('Case-insensitive substring of name or exact encoded path; not a regex.'),
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    placement: z
      .boolean()
      .optional()
      .describe('Add world position, rotation, scale, mirroring and bounds per part; pages of 50.'),
  })
  .strict();
/** Placement pages carry about 250 characters per part. */
const PLACEMENT_PAGE_LIMIT = 50;

export interface PartListing {
  total: number;
  matched: number;
  offset: number;
  nextOffset?: number;
  /** Paths and names; `placement: true` adds world placement and bounds, and `hidden` marks
   *  a part that does not draw because it or an ancestor is hidden. */
  parts: ({
    path: string;
    name: string;
    hidden?: true;
  } & Partial<import('../views/part-placement').PartPlacementV1>)[];
}

interface PartPreview {
  /** The render preview stays names and paths; `listParts` adds placement. */
  parts?: { path: string; name: string }[];
  partsTotal?: number;
  partsTruncated?: boolean;
  partsNextOffset?: number;
  partsHint?: string;
}

/** Same exported-scene paths used by exact camera and measurement selectors. */
async function listPartNames(root: THREE.Object3D, options: z.infer<typeof partListInput> = {}) {
  const { listCameraSubjects } = await import('../views/camera');
  const all = listCameraSubjects(root);
  const query = options.query?.trim().toLowerCase();
  const matches = query
    ? all.filter(
        (part) =>
          part.name.toLowerCase().includes(query) || part.path.toLowerCase().includes(query),
      )
    : all;
  const offset = options.offset ?? 0;
  // Rule 7: a placement record is about 250 characters, so a placement page is
  // capped well under the paths-only page.
  const limit = options.placement
    ? Math.min(options.limit ?? PLACEMENT_PAGE_LIMIT, PLACEMENT_PAGE_LIMIT)
    : (options.limit ?? 80);
  const page = matches.slice(offset, offset + limit);
  const nextOffset = offset + page.length;
  return {
    total: all.length,
    matched: matches.length,
    offset,
    page,
    ...(nextOffset < matches.length ? { nextOffset } : {}),
  };
}

/** A `listParts` page: paths and names, plus world transform, mirroring and bounds on request. */
async function listPartPage(
  root: THREE.Object3D,
  options: z.infer<typeof partListInput> = {},
): Promise<PartListing> {
  const { page, ...listing } = await listPartNames(root, options);
  const placement = options.placement
    ? (await import('../views/part-placement')).createPartPlacementReader(root)
    : undefined;
  return {
    ...listing,
    parts: page.map(({ path, name, node }) => {
      let hidden = false;
      for (let at: THREE.Object3D | null = node; at && !hidden; at = at.parent)
        hidden = at.visible === false;
      return {
        path,
        name,
        ...(hidden ? { hidden: true as const } : {}),
        ...(placement ? placement(node) : {}),
      };
    }),
  };
}

async function partPreview(root: THREE.Object3D): Promise<PartPreview> {
  const { page: parts, ...listing } = await listPartNames(root);
  const page = { ...listing, parts: parts.map(({ path, name }) => ({ path, name })) };
  return {
    parts: page.parts,
    partsTotal: page.total,
    partsTruncated: page.nextOffset !== undefined,
    ...(page.nextOffset === undefined
      ? {}
      : {
          partsNextOffset: page.nextOffset,
          partsHint: partsHint(page.nextOffset),
        }),
  };
}

export interface KilnRenderMetrics extends PartPreview {
  buildCache?: { key: `sha256:${string}`; hit: boolean };
  ok: boolean;
  tris?: number;
  meshes?: number;
  /**
   * Material slots on the re-imported review scene, which is one per mesh. The
   * scene measured here has been round-tripped through GLB, so authored sharing
   * no longer survives as object identity and this can never disagree with
   * `meshes`. Kept for output-shape stability; judge material sprawl from
   * `distinctMaterials`.
   */
  materials?: number;
  /**
   * Distinct materials in the exported GLB, measured post-dedup. This is the
   * number that actually falls when parts share a material, and the one the
   * instanceability grade is driven by.
   */
  distinctMaterials?: number;
  bbox?: { min: number[]; max: number[]; size: number[] };
  /** Mesh touching the lowest world point — ground-contact attribution. When
   *  bbox.min[1] dips below 0, this names the buried part so the agent can
   *  judge intent (earthworks/keels are fine; wheels/tails/missiles are not). */
  lowestPart?: { name: string; y: number };
  /** Post-dedup instanceability grade (informational): how cheap to render at scale. */
  instanceability?: { grade: string; summary: string };
  /** Structured deterministic report; five dimensions remain separate. */
  requirements?: RequirementsContext;
  qaReport?: AssetQaReport;
  warnings: string[];
  error?: string;
}

/** Traversal-derived geometry metrics for unified rendering. */
interface SceneMetrics {
  meshes: number;
  materials: number;
  bbox?: KilnRenderMetrics['bbox'];
  lowestPart?: KilnRenderMetrics['lowestPart'];
}

/**
 * Measure the review scene loaded from exported GLB bytes. Instances are already
 * expanded by loadGlbReviewScene. Referenced base vertices establish rest geometry
 * extents, not an alpha silhouette, shader displacement or animation envelope.
 * Transforming local boxes would include empty corners around rotated geometry.
 */
function collectSceneMetrics(root: THREE.Object3D): SceneMetrics {
  let meshes = 0;
  const materialSet = new Set<unknown>();
  let lowestPart: SceneMetrics['lowestPart'];
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  // What draws: a hidden node (visible = false) takes its subtree out, as in three.
  root.traverseVisible((node: THREE.Object3D) => {
    const n = node as { isMesh?: boolean; material?: unknown };
    if (n.isMesh) {
      meshes += 1;
      const mat = n.material;
      if (Array.isArray(mat)) {
        for (const m of mat) materialSet.add(m);
      } else if (mat) {
        materialSet.add(mat);
      }
      const mesh = node as THREE.Mesh;
      const position = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.index;
      const mb = new THREE.Box3();
      if (position) {
        for (let i = 0; i < (index?.count ?? position.count); i++) {
          point.fromBufferAttribute(position, index ? index.getX(i) : i);
          mb.expandByPoint(point.applyMatrix4(mesh.matrixWorld));
        }
      }
      box.union(mb);
      // Attribute the minimum to this mesh's vertices, not its descendants.
      if (!mb.isEmpty() && (!lowestPart || mb.min.y < lowestPart.y)) {
        lowestPart = { name: node.name || '(unnamed mesh)', y: mb.min.y };
      }
    }
  });

  let bbox: SceneMetrics['bbox'];
  if (!box.isEmpty()) {
    const size = new THREE.Vector3();
    box.getSize(size);
    bbox = {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
      size: [size.x, size.y, size.z],
    };
  }

  return { meshes, materials: materialSet.size, bbox, lowestPart };
}

/**
 * Execute Kiln code, render it to an in-memory GLB, and report metrics.
 * Never writes files; never throws — failures come back as { ok:false, error }.
 */
// Shared render views
// =============================================================================

/** Unified render result: geometry measurements, views and fidelity. */
export type KilnScreenshotResult = KilnRenderViewsResult;

/** Extract PNG bytes for host image transport without duplicating base64 in text. */
export function screenshotMedia(output: unknown): { png: Uint8Array; json: unknown } | undefined {
  const o = output as KilnScreenshotResult | undefined;
  if (!o || typeof o.pngBase64 !== 'string' || o.pngBase64.length === 0) return undefined;
  const { pngBase64: _png, ...json } = o;
  return { png: new Uint8Array(Buffer.from(o.pngBase64, 'base64')), json };
}

// =============================================================================
// kiln_render (unified) — collapsed render + screenshot
// =============================================================================

/** One build of a parameter sweep. `values` are the ones that differ from the defaults. */
export interface ParamsSweepPointV1 {
  label: string;
  values: Record<string, ParamValue>;
  ok: boolean;
  tris?: number;
  draws?: number;
  /** Bounding-box size in metres. */
  size?: number[];
  acceptance?: string;
  blockers?: unknown[];
  budget?: string;
  error?: string;
}

export interface KilnRenderViewsResult extends PartPreview {
  /** The parameter values this build used; absent when the program declares none. */
  params?: { preset?: string; values: Record<string, ParamValue> };
  /** Why `params` was refused, one entry per value, with what the parameter allows. */
  paramIssues?: ParamIssue[];
  /** `params.sweep`: one entry per build, and what was not built. */
  sweep?: {
    points: ParamsSweepPointV1[];
    built: number;
    failed: number;
    notSwept: string[];
    /** Each colour parameter: carried by the GLB as material values, or rebuild-only and why. */
    colors?: import('../param-bindings').ParamBindingsV1['colors'];
    /** Each toggle and choice: carried by the GLB as node visibility, or rebuild-only and why. */
    switches?: import('../param-bindings').ParamBindingsV1['switches'];
    /**
     * Each `range` and `int` parameter: a size `kiln export --carry-shapes` would write as morph
     * targets, or rebuild-only and why. Costs up to two builds per parameter beyond the sweep's.
     */
    shapes?: Record<string, import('../param-shapes').ShapeClassV1>;
  };
  /** Exact vertex/index accessor payload before and after the export indexing pass. */
  indexBuffers?: import('../index-policy').IndexBufferReceipt;
  captureCache?: { hit: boolean; reused: number; total: number };
  buildCache?: { key: `sha256:${string}`; hit: boolean };
  cameraShots?: import('../views').ResolvedCameraShotV1[];
  derivativeReceipts?: DerivativeViewReceiptV1[];
  framesBase64?: string[];
  ok: boolean;
  tris?: number;
  meshes?: number;
  /**
   * Material slots on the re-imported review scene, which is one per mesh. The
   * scene measured here has been round-tripped through GLB, so authored sharing
   * no longer survives as object identity and this can never disagree with
   * `meshes`. Kept for output-shape stability; judge material sprawl from
   * `distinctMaterials`.
   */
  materials?: number;
  /**
   * Distinct materials in the exported GLB, measured post-dedup. This is the
   * number that actually falls when parts share a material, and the one the
   * instanceability grade is driven by.
   */
  distinctMaterials?: number;
  bbox?: { min: number[]; max: number[]; size: number[] };
  lowestPart?: { name: string; y: number };
  /** MSFT_lod chains: each level's name, shot path and triangles, and the level each view
   *  drew. `tris`, `bbox` and default views cover LOD0 and the parts outside every chain. */
  levelsOfDetail?: ReviewedLevelOfDetailChainV1[];
  /** Outermost hidden nodes (visible = false) with their triangles; `tris`, `bbox` and the
   *  default views leave them out. */
  hiddenNodes?: HiddenNodeV1[];
  /** The defineBudget declaration measured against the written GLB; `none` when undeclared.
   *  Advisory: never QA acceptance. */
  budget?: import('../contracts').BudgetReportV1;
  /** Optional material notes against a reference tier when no material limit was declared:
   *  advice, never a requirement. */
  materialAdvice?: import('../contracts').MaterialAdviceV1[];
  /** Post-dedup instanceability grade (informational): how cheap to render at scale. */
  instanceability?: { grade: string; summary: string };
  /** Structured deterministic report; five dimensions remain separate. */
  requirements?: RequirementsContext;
  qaReport?: AssetQaReport;
  materialContract?: ProceduralTextureMaterialContract;
  /** View names in grid order (row-major). Defaults to Front, Right, Back, Left, Top, 3/4. */
  views?: string[];
  /** Grid shape and backdrop actually rendered — echoes the capture config back, or `3x2` on neutral by default. */
  capture?: {
    preset: string;
    cols: number;
    cells: number;
    backdrop?: BackdropId;
    output?: 'grid' | 'separate';
  };
  gridWidth?: number;
  gridHeight?: number;
  /** The 3x2 grid PNG, base64-encoded (transports with image support strip this and attach the bytes). */
  pngBase64?: string;
  /** Truthful material fidelity delivered by this render, visible to the model. */
  viewFidelity?: ViewFidelityV1;
  viewEvidence?: ViewEvidenceHistoryV1;
  warnings: string[];
  error?: string;
}

/**
 * The written GLB's MSFT_lod chains, when it has any, with the level each chain drew in each
 * view. `viewLevels` holds one entry per view listing each chain's level in chain order; a
 * default sheet draws the bytes' scene, so every chain drew LOD0 in every view.
 */
function levelsOfDetailField(
  rendered: RenderResult,
  viewLevels: readonly (readonly number[])[],
): { levelsOfDetail?: ReviewedLevelOfDetailChainV1[] } {
  const chains = rendered.integrationManifest?.levelsOfDetail;
  return chains?.length
    ? {
        levelsOfDetail: chains.map((chain, index) => ({
          ...chain,
          drawn: viewLevels.map((levels) => levels[index] ?? 0),
        })),
      }
    : {};
}

/** The hidden subtrees the headline leaves out, when the GLB has any. */
/** The declared budget against the bytes, or status none: always present on a render. Optional
 *  reference-tier material notes sit beside it, apart from anything declared. */
function budgetField(rendered: RenderResult): {
  budget?: import('../contracts').BudgetReportV1;
  materialAdvice?: import('../contracts').MaterialAdviceV1[];
} {
  if (!rendered.integrationManifest) return {};
  const advice = rendered.integrationManifest.materialAdvice;
  return {
    budget: rendered.integrationManifest.budget ?? { status: 'none', tiers: [] },
    ...(advice?.length ? { materialAdvice: advice } : {}),
  };
}

function hiddenNodesField(rendered: RenderResult): { hiddenNodes?: HiddenNodeV1[] } {
  const hidden = rendered.integrationManifest?.hiddenNodes;
  return hidden?.length ? { hiddenNodes: hidden } : {};
}

/** Every chain at LOD0 in each of `views` views. */
const lod0Views = (views: number): number[][] => Array.from({ length: views }, () => []);

/** Evaluate once, then return metrics, structural advisories and views. Failed builds are image-free. */
async function retainReviewedArtifact(
  input: z.infer<typeof renderViewsInput>,
  rendered: RenderResult,
  reviewed: KilnRenderViewsResult,
  context: KilnToolContext,
): Promise<KilnRenderViewsResult> {
  context.evaluationControls?.().signal?.throwIfAborted();
  if (!context.programArtifacts) return reviewed;
  // Full-asset grids depict the exact retained bytes. A capture with shots has
  // already said so per receipt: a derivative among them stays derivative
  // evidence even though its source artifact is retained as well.
  if (reviewed.viewFidelity && !reviewed.derivativeReceipts) {
    reviewed.viewFidelity = {
      ...reviewed.viewFidelity,
      exactArtifact: true,
      reasonCodes: reviewed.viewFidelity.reasonCodes?.filter(
        (code) => code !== 'IN_LOOP_BUILD_NOT_PERSISTED',
      ),
    };
  }
  await context.programArtifacts.record({
    code: input.code,
    rendered,
    review: reviewed,
    captureSelection: input.capture ? { capture: input.capture } : {},
  });
  return reviewed;
}

const NO_PARAMS_DECLARED =
  'This program declares no parameters, so it takes no params. Declare them with defineParams at the top level of the program, or call again without params.';

/** The evaluator's input, without the tool-only sweep flag; undefined when nothing was passed. */
function hostParams(input: z.infer<typeof paramsInput> | undefined): ParamsInputV1 | undefined {
  if (!input || (input.preset === undefined && input.values === undefined)) return undefined;
  return {
    ...(input.preset !== undefined ? { preset: input.preset } : {}),
    ...(input.values !== undefined ? { values: input.values } : {}),
  };
}

function paramsField(rendered: RenderResult): Pick<KilnRenderViewsResult, 'params'> {
  const report = rendered.params;
  if (!report) return {};
  return {
    params: {
      ...(report.preset !== undefined ? { preset: report.preset } : {}),
      values: report.values,
    },
  };
}

/**
 * A refusal crosses the evaluator boundary as a closed code only. The declaration is data the
 * default build reports, so a host reads it there and names each refused value itself.
 * Returns undefined when `error` is not a parameter refusal or the default build fails too.
 */
export async function describeRefusedParams(
  error: unknown,
  params: ParamsInputV1 | undefined,
  buildDefault: () => Promise<RenderResult>,
): Promise<{ error: string; paramIssues?: ParamIssue[] } | undefined> {
  if (!params || (error as { diagnostic?: unknown } | null)?.diagnostic !== 'PARAMS_VALUE')
    return undefined;
  let declared: RenderResult['params'];
  try {
    declared = (await buildDefault()).params;
  } catch {
    return undefined;
  }
  if (!declared) return { error: NO_PARAMS_DECLARED };
  const paramIssues = checkParamValues(declared.declaration, params);
  if (!paramIssues.length) return undefined;
  return {
    error: `Parameter values were refused and nothing was built. ${paramIssues
      .map((issue) => issue.detail)
      .join(' ')}`,
    paramIssues,
  };
}

async function refusedParams(
  error: unknown,
  input: z.infer<typeof renderViewsInput>,
  context: KilnToolContext,
): Promise<KilnRenderViewsResult | undefined> {
  const refused = await describeRefusedParams(error, hostParams(input.params), () =>
    evaluateGeneratedSource(input.code, context),
  );
  return refused ? { ok: false, ...refused, warnings: [] } : undefined;
}

const SWEEP_ERROR_CHARS = 240;

/** One sweep build of a size, by its only changed value. */
const sizeBuildKey = (values: Record<string, ParamValue>) => JSON.stringify(Object.entries(values));

/** Build every sweep point and report each: structure and QA, never images. */
async function runParamsSweep(
  code: string,
  context: KilnToolContext,
): Promise<KilnRenderViewsResult> {
  const base = await evaluateGeneratedSource(code, context);
  if (!base.params) return { ok: false, error: NO_PARAMS_DECLARED, warnings: [] };
  const { declaration } = base.params;
  const { points, notSwept } = sweepPoints(declaration);
  const { pauseForEventLoop } = await import('../views/event-loop');
  const reported: ParamsSweepPointV1[] = [];
  // The builds at each size's ends, kept so classifying the sizes does not build them again.
  const sizeBuilds = new Map<string, Uint8Array>();
  for (const point of points) {
    const signal = context.evaluationControls?.().signal;
    signal?.throwIfAborted();
    try {
      const rendered =
        point.label === 'defaults'
          ? base
          : await evaluateGeneratedSource(code, context, 'off', point.input);
      const swept = Object.entries(point.input.values ?? {});
      if (!point.input.preset && swept.length === 1 && typeof swept[0]![1] === 'number')
        sizeBuilds.set(sizeBuildKey(point.input.values!), rendered.glb);
      const report = rendered.meta.qaReport as
        | { acceptance?: unknown; dimensions?: unknown }
        | undefined;
      const led = compactReviewResult({ ok: true, qaReport: report }, 'lean') as {
        blockers?: unknown[];
      };
      const manifest = rendered.integrationManifest;
      reported.push({
        label: point.label,
        values: changedParamValues(declaration, rendered.params?.values ?? {}),
        ok: true,
        tris: rendered.tris,
        draws: manifest.renderMetrics.drawCalls,
        size: [...manifest.bounds.size],
        ...(typeof report?.acceptance === 'string' ? { acceptance: report.acceptance } : {}),
        ...(led.blockers?.length ? { blockers: led.blockers } : {}),
        ...(manifest.budget ? { budget: manifest.budget.status } : {}),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      const message = error instanceof Error ? error.message : String(error);
      reported.push({
        label: point.label,
        values: changedParamValues(declaration, {
          ...(point.input.preset ? declaration.presets?.[point.input.preset] : {}),
          ...point.input.values,
        }),
        ok: false,
        error:
          message.length > SWEEP_ERROR_CHARS ? `${message.slice(0, SWEEP_ERROR_CHARS)}…` : message,
      });
    }
    await pauseForEventLoop(signal);
  }
  const failed = reported.filter((point) => !point.ok).length;
  const bindings = await classifyBuiltParams(code, context, base);
  const { classifyShapes } = await import('../param-shapes');
  const shapes = await classifyShapes(base.glb, declaration, async (values) => {
    const kept = sizeBuilds.get(sizeBuildKey(values));
    if (kept) return kept;
    context.evaluationControls?.().signal?.throwIfAborted();
    return (await evaluateGeneratedSource(code, context, 'off', { values })).glb;
  });
  // A cancelled build reads as a failed probe inside the classifier: stop here instead.
  context.evaluationControls?.().signal?.throwIfAborted();
  return {
    ok: true,
    requirements: base.requirements,
    ...paramsField(base),
    sweep: {
      points: reported,
      built: reported.length - failed,
      failed,
      notSwept,
      ...(bindings && Object.keys(bindings.colors).length ? { colors: bindings.colors } : {}),
      ...(bindings?.switches ? { switches: bindings.switches } : {}),
      ...(Object.keys(shapes).length ? { shapes } : {}),
    },
    warnings: [],
  };
}

/**
 * Extra builds a save spends on classifying parameters. A sweep classifies them all, and a
 * runtime export classifies the ones a save left `NOT_CLASSIFIED` (`savedRuntimeExport`).
 */
const SAVE_CLASSIFY_BUILDS = 16;

/**
 * Which parameters of a built program its GLB carries: one probe build per colour and one per
 * other value of a toggle or choice, each with the other parameters at their defaults.
 * Undefined when it declares none of those.
 */
async function classifyBuiltParams(
  code: string,
  context: KilnToolContext,
  base: RenderResult,
  maxBuilds?: number,
): Promise<import('../param-bindings').ParamBindingsV1 | undefined> {
  if (!base.params) return undefined;
  const { classifyParamBindings } = await import('../param-bindings');
  return classifyParamBindings(
    base.params.declaration,
    base.glb,
    async (values) => {
      context.evaluationControls?.().signal?.throwIfAborted();
      return (await evaluateGeneratedSource(code, context, 'off', { values })).glb;
    },
    maxBuilds === undefined ? {} : { maxBuilds },
  );
}

async function runRenderViews(
  input: z.infer<typeof renderViewsInput>,
  context: KilnToolContext,
  onEvaluated?: (artifact: RenderResult) => void,
): Promise<KilnRenderViewsResult> {
  context = snapshotRenderContext(context);
  const releases: Array<() => void> = [];
  try {
    context.evaluationControls?.().signal?.throwIfAborted();
    // `CPU_RASTER_RENDERER_ID` and `resolveGridCapture` come from this SAME lazy
    // import rather than static ones on purpose. `../views/renderer-id` reads
    // package.json with `readFileSync` at MODULE LOAD, so a static import would
    // put a `node:fs` edge — evaluated on import, not on call — into this
    // module's graph, which is exactly what the lazy `../views` import at the top
    // of this file exists to prevent.
    const { renderGlbViewGrid, CPU_RASTER_RENDERER_ID, resolveGridCapture } = await import(
      '../views'
    );
    if (input.params?.sweep) return await runParamsSweep(input.code, context);
    const params = hostParams(input.params);
    const { root, rendered, reasonCodes } = await loadEvaluatedReviewScene(
      input.code,
      context,
      releases,
      params,
    );
    onEvaluated?.(rendered);
    context = {
      ...context,
      requirements: rendered.requirements.binding,
      // A variant is derived from a revision, never the revision: it is reviewed but not
      // retained, so completion and save keep selecting the default build.
      ...(isParamsVariant(rendered.params) ? { programArtifacts: undefined } : {}),
    };
    const materialContractFailure = missingProceduralTextureResult(rendered, context);
    if (materialContractFailure) return materialContractFailure;

    // `rendered.warnings` already holds the structural check of the authored
    // scene; repeating it over the re-imported review scene named every
    // floating part a second time under its primitive name.
    const metrics = collectSceneMetrics(root);
    await (await import('../views/event-loop')).pauseForEventLoop(
      context.evaluationControls?.().signal,
    );
    if ('shots' in (input.capture ?? {})) {
      const { renderCaptureGrid } = await import('../views');
      const grid = await renderCaptureGrid(
        root,
        input.capture!,
        (cell) => renderDerivativeCell(cell, context),
        context.captureLimits,
        {
          framesOnly: true,
          ...(context.evaluationControls ? { execution: context.evaluationControls() } : {}),
          // This call retains what it reviews (`retainReviewedArtifact`) on a host with a store.
          renderExactShots: (shots) =>
            renderExactArtifactShots(
              shots,
              {
                rendered,
                root,
                reasonCodes,
                exactArtifact: context.programArtifacts !== undefined,
              },
              context,
            ),
        },
      );
      const receipts = grid.derivativeReceipts;
      const materialFaithful = receipts.every((r) => r.materialFaithful);
      const exactArtifact = receipts.every((r) => r.exactArtifact);
      context.evaluationControls?.().signal?.throwIfAborted();
      const reviewed: KilnRenderViewsResult = {
        ok: true,
        ...paramsField(rendered),
        ...evaluationEvidence(rendered),
        ...(rendered.meta.indexBuffers ? { indexBuffers: rendered.meta.indexBuffers } : {}),
        ...(rendered.buildCache ? { buildCache: rendered.buildCache } : {}),
        tris: rendered.tris,
        meshes: metrics.meshes,
        materials: metrics.materials,
        ...(rendered.meta.instanceability
          ? {
              distinctMaterials: rendered.meta.instanceability.metrics.uniqueMaterials,
            }
          : {}),
        bbox: metrics.bbox,
        lowestPart: metrics.lowestPart,
        ...levelsOfDetailField(rendered, grid.viewLevels ?? lod0Views(grid.views.length)),
        ...hiddenNodesField(rendered),
        ...budgetField(rendered),
        views: grid.views,
        capture: grid.capture,
        ...(grid.captureCache ? { captureCache: grid.captureCache } : {}),
        gridWidth: grid.width,
        gridHeight: grid.height,
        cameraShots: grid.cameraShots,
        ...(await partPreview(root)),
        derivativeReceipts: receipts,
        ...('output' in input.capture! && input.capture.output === 'separate'
          ? { framesBase64: grid.perFramePngs.map((p) => p.toString('base64')) }
          : { pngBase64: grid.png.toString('base64') }),
        viewFidelity: {
          version: 'kiln.view-fidelity.v1',
          requested: 'full-preferred',
          delivered: materialFaithful ? 'full-material' : 'geometry-flat',
          materialFaithful,
          exactArtifact,
          rendererId: [...new Set(receipts.map((r) => r.rendererId))].join(', '),
          inputGlbSha256: await sha256Glb(Uint8Array.from(rendered.glb)),
          degraded: !materialFaithful,
          reasonCodes: exactArtifact ? [] : ['IN_LOOP_BUILD_NOT_PERSISTED'],
        },
        warnings: [...rendered.warnings],
      };
      return await retainReviewedArtifact(input, rendered, reviewed, context);
    }

    // Route to the GPU only when a flat-shaded raster would misrepresent the
    // scene. A prop made of untextured `gameMaterial` looks the same either way,
    // so sending it costs a round trip and a warm GPU to draw a picture the CPU
    // already draws correctly. `renderSceneToGLB` above ALREADY produced the
    // bytes the port needs — this reuses them rather than paying a second bake.
    const neededPbr =
      sceneNeedsPbrShading(root) ||
      (rendered.materialMetrics?.texturedMaterials ?? 0) > 0 ||
      (rendered.materialMetrics?.materialExtensionCount ?? 0) > 0 ||
      reasonCodes.length > 0;
    let grid: ViewGridResult | undefined;
    let drawnBy: InLoopViewRender | undefined;
    let materialFaithful = false;

    if (context.viewRenderPort && (neededPbr || context.viewRenderRequired)) {
      // Lazy import: `../agent/generate` sits upstream of this module in the
      // agent tool-surface graph (tools/registry <- agent/tools <- agent/surface
      // <- agent/run <- agent/generate), so a static import of
      // `captureViewsViaPort` here would be a real runtime import cycle. Loaded
      // lazily exactly like the `../views` import above.
      const { captureViewsViaPort } = await import('../views/port');
      const ported = await captureViewsViaPort(
        context.viewRenderPort,
        rendered.glb,
        resolveInLoopViewRenderTimeoutMs(context, 'in-loop-grid'),
        input.capture,
        context.captureLimits,
        context.evaluationControls?.(),
      );
      context.evaluationControls?.().signal?.throwIfAborted();
      if (ported.ok) {
        // The port reports pixels only, not view names. Derive the same names
        // the CPU path would report for this capture config through the SAME
        // resolver both producers share, so the two paths agree on cell order.
        const resolvedViews = resolveGridCapture(input.capture, process.env['KILN_GRID_VARIANT']);
        grid = {
          png: ported.png,
          views: resolvedViews.views.map((v) => v.name),
          width: ported.width,
          height: ported.height,
          capture: ported.capture,
          ...(ported.captureCache ? { captureCache: ported.captureCache } : {}),
        };
        materialFaithful = true;
        drawnBy = { renderer: ported.rendererId, degraded: false, neededPbr };
      } else {
        drawnBy = {
          renderer: CPU_RASTER_RENDERER_ID,
          degraded: true,
          degradedReason: ported.reason,
          neededPbr,
        };
      }
    }

    // The CPU path is unchanged and is still what runs for every scene that does
    // not need PBR, every host with no port, and every port call that did not
    // come back. It is never skipped as an optimisation — it is the fallback.
    if (!grid && context.viewRenderRequired)
      throw new Error(
        `Required GPU render failed: ${drawnBy?.degradedReason ?? 'renderer unavailable'}`,
      );
    if (!grid) {
      grid = await renderGlbViewGrid(rendered.glb, {
        ...(input.capture ? { capture: input.capture } : {}),
        ...(context.captureCache ? { captureCache: context.captureCache } : {}),
      });
    }
    drawnBy ??= context.viewRenderPort
      ? { renderer: CPU_RASTER_RENDERER_ID, degraded: false, neededPbr }
      : {
          renderer: CPU_RASTER_RENDERER_ID,
          degraded: neededPbr,
          ...(neededPbr
            ? {
                degradedReason: 'material-faithful view render port unavailable',
              }
            : {}),
          neededPbr,
        };

    // Copy into an ArrayBuffer-backed view: render bytes are typed as
    // `Uint8Array<ArrayBufferLike>`, while Web Crypto deliberately rejects a
    // possible SharedArrayBuffer at its boundary.
    const hashInput = new Uint8Array(rendered.glb.byteLength);
    hashInput.set(rendered.glb);
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', hashInput));
    const inputGlbSha256 = `sha256:${[...digest]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')}` as const;
    const viewFidelity: ViewFidelityV1 = {
      version: 'kiln.view-fidelity.v1',
      requested: 'full-preferred',
      delivered: materialFaithful ? 'full-material' : 'geometry-flat',
      materialFaithful,
      // Native completion can select these retained bytes without another bake.
      // Other hosts receive an in-loop build until they persist an artifact.
      exactArtifact: context.programArtifacts !== undefined,
      rendererId: drawnBy.renderer,
      inputGlbSha256,
      degraded: drawnBy.degraded,
      ...(drawnBy.degradedReason ? { degradeReason: drawnBy.degradedReason } : {}),
      reasonCodes: context.programArtifacts ? [] : ['IN_LOOP_BUILD_NOT_PERSISTED'],
    };
    const viewEvidence = context.viewEvidenceHistory?.record('kiln_render', viewFidelity);

    // A host bookkeeping hook must never be able to fail a render the model is
    // waiting on.
    try {
      context.onViewsRendered?.(drawnBy);
    } catch {
      /* ignore */
    }

    const warnings = [...rendered.warnings];
    const materialContract = proceduralTextureMaterialContract(rendered, context);

    const reviewed: KilnRenderViewsResult = {
      ok: true,
      ...paramsField(rendered),
      requirements: rendered.requirements,
      ...(rendered.meta.indexBuffers ? { indexBuffers: rendered.meta.indexBuffers } : {}),
      ...(rendered.buildCache ? { buildCache: rendered.buildCache } : {}),
      ...(await partPreview(root)),
      tris: rendered.tris,
      meshes: metrics.meshes,
      materials: metrics.materials,
      ...(rendered.meta.instanceability
        ? {
            distinctMaterials: rendered.meta.instanceability.metrics.uniqueMaterials,
          }
        : {}),
      bbox: metrics.bbox,
      lowestPart: metrics.lowestPart,
      ...levelsOfDetailField(rendered, lod0Views(grid.views.length)),
      ...hiddenNodesField(rendered),
      ...budgetField(rendered),
      ...(rendered.meta.instanceability
        ? {
            instanceability: {
              grade: rendered.meta.instanceability.grade,
              summary: rendered.meta.instanceability.summary,
            },
          }
        : {}),
      views: grid.views,
      ...(grid.capture ? { capture: grid.capture } : {}),
      ...(grid.captureCache ? { captureCache: grid.captureCache } : {}),
      gridWidth: grid.width,
      gridHeight: grid.height,
      pngBase64: grid.png.toString('base64'),
      viewFidelity,
      ...(viewEvidence ? { viewEvidence } : {}),
      warnings,
      qaReport: rendered.meta.qaReport as AssetQaReport | undefined,
      ...(materialContract ? { materialContract } : {}),
    };
    return await retainReviewedArtifact(input, rendered, reviewed, context);
  } catch (err) {
    const refused = await refusedParams(err, input, context);
    if (refused) return refused;
    return {
      ok: false,
      error: appendSourceCheck(err instanceof Error ? err.message : String(err), input.code),
      warnings: [],
    };
  } finally {
    // Give the review scene back for a later call on this artifact; see views/review-scene-cache.ts.
    for (const release of releases) release();
  }
}

/** Shared render definition and PNG media contract for the current authoring workflows. */
const KILN_RENDER_VIEWS_DESCRIPTION =
  'Build the current asset and return geometry metrics, exact part paths and images. Omit capture for six orthographic views. Choose preset/cells for a smaller orbit sheet, or version kiln.capture.v1 with shots for per-part framing, local axes, perspective and separate images. +X is forward, +Y up, +Z right. Review silhouette, attachments, proportion and ground contact. GPU PBR shading supports textured or metallic materials; a flat-shaded CPU render supports geometry review. Read viewFidelity; do not judge material fidelity from CPU views. Failed builds return errors without images.' +
  VIEW_EVIDENCE_GUIDANCE;

/** Create the unified render/view definition with host-owned QA context. */
export function createKilnRenderViewsDef(context: KilnToolContext = {}): KilnToolDef {
  const statefulContext = withViewEvidenceHistory(context);
  return {
    name: 'kiln_render',
    description: KILN_RENDER_VIEWS_DESCRIPTION,
    mediaMulti: screenshotAnimationMediaMulti,
    inputSchema: renderViewsAdvertisedInput,
    run: async (input) =>
      compactReviewResult(
        await guardCaptureBudget('kiln_render', input, statefulContext, () =>
          runRenderViews(renderViewsInput.parse(input), statefulContext),
        ),
        requestedDetail(input, statefulContext.resultDetail),
        reviewDetailOptions(statefulContext),
      ),
    media: screenshotMedia,
  };
}

/** Neutral compatibility export. It never reads category from generated source. */
export const kilnRenderViewsDef: KilnToolDef = createKilnRenderViewsDef();

// =============================================================================
// kiln_screenshot_animation — SEE one clip's motion (6 phase-labeled frames)
// =============================================================================

export interface KilnScreenshotAnimationResult extends EvaluationEvidence {
  loopClosure?: import('../views/pose').LoopClosureEvidence;
  cameraShots?: import('../views').ResolvedCameraShotV1[];
  /** Sampled world-space geometry, independent of framing and image fidelity. */
  poseBounds?: import('../views').AnimationPoseBounds[];
  ok: boolean;
  clip?: string;
  camera?: string;
  /** Frames rendered (6). */
  frames: number;
  /** Phase fraction (0..1) of each frame, in order. */
  frameTimes?: number[];
  duration?: number;
  /** Track targets that bind to no joint → the clip looks FROZEN. Fix the joint name. */
  unresolvedTracks?: string[];
  width?: number;
  height?: number;
  /** Composite 3x2 grid PNG, base64 (default; transports with image support strip + attach it). */
  pngBase64?: string;
  /** Per-frame PNGs, base64 (perFrame mode; image transports attach each separately). */
  framesBase64?: string[];
  /** Material fidelity and SHA-256 receipt for every posed derivative GLB. */
  viewFidelity?: DerivativeReviewFidelityV1;
  viewEvidence?: ViewEvidenceHistoryV1;
  /** Clip names available in the scene (set when the requested clip wasn't found). */
  availableClips?: string[];
  warnings: string[];
  error?: string;
}

/** Review the exported clip at requested phases, with posed geometry bounds and
 * GPU or CPU images. Build/clip failures come back as { ok:false, error }. */
async function runScreenshotAnimation(
  input: z.infer<typeof screenshotAnimationInput>,
  context: KilnToolContext,
): Promise<KilnScreenshotAnimationResult> {
  context = snapshotRenderContext(context);
  const releases: Array<() => void> = [];
  try {
    const { renderClipAnimation } = await import('../views');
    const { root, clips, rendered } = await loadEvaluatedReviewScene(input.code, context, releases);
    context = { ...context, requirements: rendered.requirements.binding };
    const warnings = inspectSceneStructure(root);
    const r = await renderClipAnimation(root, clips, {
      clip: input.clip,
      ...(input.shot ? { shot: input.shot } : {}),
      ...(input.measureParts ? { measureParts: input.measureParts } : {}),
      ...(input.frames !== undefined ? { frames: input.frames } : {}),
      ...(input.frameTimes ? { frameTimes: input.frameTimes } : {}),
      ...(input.framing ? { framing: input.framing } : {}),
      ...(input.camera ? { camera: input.camera } : {}),
      ...(input.perFrame ? { perFrame: true } : {}),
      ...(input.size ? { size: input.size } : {}),
      renderDerivativeCell: (cell) => renderDerivativeCell(cell, context),
    });
    if (!r.ok) {
      return {
        ok: false,
        ...evaluationEvidence(rendered),
        frames: 0,
        warnings,
        ...(r.error ? { error: r.error } : {}),
        ...(r.clip ? { clip: r.clip } : {}),
        ...(r.availableClips ? { availableClips: r.availableClips } : {}),
      };
    }
    const { loopIntentWarning } = await import('../views/pose');
    const loopWarning = r.loopClosure && loopIntentWarning(r.clip ?? input.clip, r.loopClosure);
    if (loopWarning) warnings.push(loopWarning);
    const viewFidelity = derivativeReviewFidelity(r.derivativeReceipts);
    const viewEvidence = viewFidelity
      ? context.viewEvidenceHistory?.record('kiln_screenshot_animation', viewFidelity)
      : undefined;
    const base: KilnScreenshotAnimationResult = {
      ok: true,
      ...evaluationEvidence(rendered),
      frames: r.frames,
      ...(r.cameraShots ? { cameraShots: r.cameraShots } : {}),
      warnings,
      ...(r.clip ? { clip: r.clip } : {}),
      ...(r.camera ? { camera: r.camera } : {}),
      ...(r.frameTimes ? { frameTimes: r.frameTimes } : {}),
      ...(r.poseBounds ? { poseBounds: r.poseBounds } : {}),
      ...(r.loopClosure ? { loopClosure: r.loopClosure } : {}),
      ...(r.duration != null ? { duration: r.duration } : {}),
      ...(r.unresolvedTracks ? { unresolvedTracks: r.unresolvedTracks } : {}),
      ...(r.width ? { width: r.width } : {}),
      ...(r.height ? { height: r.height } : {}),
      ...(viewFidelity ? { viewFidelity } : {}),
      ...(viewEvidence ? { viewEvidence } : {}),
    };
    if (r.pngs) return { ...base, framesBase64: r.pngs.map((p) => p.toString('base64')) };
    return { ...base, pngBase64: r.png!.toString('base64') };
  } catch (err) {
    return {
      ok: false,
      frames: 0,
      error: appendSourceCheck(err instanceof Error ? err.message : String(err), input.code),
      warnings: [],
    };
  } finally {
    // Give the review scene back for a later call on this artifact; see views/review-scene-cache.ts.
    for (const release of releases) release();
  }
}

/** Media extractor for the composite-grid result (pngBase64 → bytes + stripped JSON). */
export function screenshotAnimationMedia(
  output: unknown,
): { png: Uint8Array; json: unknown } | undefined {
  const o = output as KilnScreenshotAnimationResult | undefined;
  if (!o || typeof o.pngBase64 !== 'string' || o.pngBase64.length === 0) return undefined;
  const { pngBase64: _png, framesBase64: _frames, ...json } = o;
  return { png: new Uint8Array(Buffer.from(o.pngBase64, 'base64')), json };
}

/** Media extractor for the perFrame result (framesBase64 → N bytes + stripped JSON). */
export function screenshotAnimationMediaMulti(
  output: unknown,
): { pngs: Uint8Array[]; json: unknown } | undefined {
  const o = output as KilnScreenshotAnimationResult | undefined;
  if (!o || !Array.isArray(o.framesBase64) || o.framesBase64.length === 0) return undefined;
  const { pngBase64: _png, framesBase64: _frames, ...json } = o;
  return {
    pngs: o.framesBase64.map((b) => new Uint8Array(Buffer.from(b, 'base64'))),
    json,
  };
}

/** Shared animation feedback with grid and per-frame image transport support. */
const KILN_SCREENSHOT_ANIMATION_DESCRIPTION =
  'Review a named animation clip at sampled phases, with phase-labeled images and poseBounds in world metres. ' +
  'Use this to check motion against the brief: pivots, attachment, ground clearance, travel and which parts remain fixed. ' +
  'Choose a camera that reveals the movement and inspect intermediate phases; symmetric parts can look stationary at regularly spaced phases. ' +
  'poseBounds reports scene geometry and the selected shot subject before camera isolation. Optional measureParts selects 1..16 exact names/paths for simultaneous per-part bounds and world origin; empty subtrees return null bounds, so locators are read from origin. Sampled bounds do not certify continuous collision or physical contact. ' +
  'args: clip (required), frameTimes (ordered fractions 0..1) or frames (2..6, default 6), ' +
  'camera (default right; also front/back/left/top/three-quarter) or shot, and perFrame (separate images). ' +
  'Nonempty unresolvedTracks names targets that do not exist; correct the track names. ' +
  'Images use deterministic posed GLB bytes: GPU PBR when available, otherwise geometry-flat CPU fallback. ' +
  'Read viewFidelity before judging materials; writes no files.' +
  VIEW_EVIDENCE_GUIDANCE;

/** Create an animation-view definition with host-owned QA context. */
export function createKilnScreenshotAnimationDef(context: KilnToolContext = {}): KilnToolDef {
  const statefulContext = withViewEvidenceHistory(context);
  return {
    name: 'kiln_screenshot_animation',
    description: KILN_SCREENSHOT_ANIMATION_DESCRIPTION,
    inputSchema: screenshotAnimationAdvertisedInput,
    run: async (input) =>
      compactReviewResult(
        await guardCaptureBudget('kiln_screenshot_animation', input, statefulContext, () =>
          runScreenshotAnimation(screenshotAnimationInput.parse(input), statefulContext),
        ),
        requestedDetail(input, statefulContext.resultDetail),
        reviewDetailOptions(statefulContext),
      ),
    media: screenshotAnimationMedia,
    mediaMulti: screenshotAnimationMediaMulti,
  };
}

/** Neutral compatibility export. It never reads category from generated source. */
export const kilnScreenshotAnimationDef: KilnToolDef = createKilnScreenshotAnimationDef();

// =============================================================================
// kiln_view_interior (unified) — see INSIDE an enterable building, roof off
// =============================================================================

export interface KilnViewInteriorResult extends EvaluationEvidence {
  /** Grid shape and backdrop actually rendered, echoed like every other image result. */
  capture?: {
    preset: string;
    cols: number;
    cells: number;
    backdrop?: BackdropId;
    output?: 'grid' | 'separate';
  };
  cameraShots?: import('../views').ResolvedCameraShotV1[];
  framesBase64?: string[];
  ok: boolean;
  /** View names in grid order: Floor plan, Dollhouse, Eye-level. */
  views?: string[];
  gridWidth?: number;
  gridHeight?: number;
  /** Roof subtree roots hidden (0 → no roof was resolvable by role or by name). */
  roofsHidden?: number;
  /** Near-wall subtree roots removed for the eye-level cutaway (0 → not a room()). */
  wallsHidden?: number;
  /** The single-row grid PNG, base64 (image transports strip this and attach the bytes). */
  pngBase64?: string;
  /** Material fidelity and SHA-256 receipt for every cutaway derivative GLB. */
  viewFidelity?: DerivativeReviewFidelityV1;
  viewEvidence?: ViewEvidenceHistoryV1;
  warnings: string[];
  error?: string;
}

/**
 * Render the asset with its roof hidden so the agent can SEE the interior the six
 * exterior views cannot (open/walkable floor, a doorway that is a real gap, fixtures
 * on the floor, nothing buried/sealed). Three roof-off cells: Floor plan, Dollhouse,
 * Eye-level. A build error comes back image-free ({ ok:false, error }). When the roof
 * could not be lifted (roofsHidden === 0) the interior stays occluded — the warning is
 * mode-specific: a bad explicit nodeName vs no resolvable roof at all. Pure visual QA:
 * does NOT run the structural inspector uses the same host-owned category as every other
 * view path. The views module is imported lazily to keep node:zlib out of the browser
 * bundle graph.
 */
async function runViewInterior(
  input: z.infer<typeof viewInteriorInput>,
  context: KilnToolContext,
): Promise<KilnViewInteriorResult> {
  context = snapshotRenderContext(context);
  const releases: Array<() => void> = [];
  try {
    const { renderInteriorGrid } = await import('../views');
    const { root, rendered: evaluated } = await loadEvaluatedReviewScene(
      input.code,
      context,
      releases,
    );
    context = { ...context, requirements: evaluated.requirements.binding };
    // No default name. An explicit nodeName stays an exact-name override; with
    // none, the grid resolves the roof from its semantic role (and only then
    // falls back to historical "Roof" naming) — so a correctly-roled roof named
    // anything at all still lifts.
    const nodeName = input.nodeName?.trim() ? input.nodeName : undefined;
    const grid = await renderInteriorGrid(root, {
      ...(input.capture ? { capture: input.capture } : {}),
      ...(nodeName ? { nodeName } : {}),
      renderDerivativeCell: (cell) => renderDerivativeCell(cell, context),
    });
    const warnings = inspectSceneStructure(root);
    if (grid.roofsHidden === 0) {
      warnings.push(
        nodeName
          ? `No node named "${nodeName}" was found, so the roof could not be lifted and the interior is still occluded. Check that name, or omit nodeName so the roof is found by its semantic role instead.`
          : 'No roof was found, so nothing could be lifted and the interior is still occluded. Build the roof with createRoofPlanes/createGableRoof (which tag it as a roof), or name the roof group "Roof".',
      );
    }
    const viewFidelity = derivativeReviewFidelity(grid.derivativeReceipts);
    const viewEvidence = viewFidelity
      ? context.viewEvidenceHistory?.record('kiln_view_interior', viewFidelity)
      : undefined;
    return {
      ok: true,
      ...evaluationEvidence(evaluated),
      views: grid.views,
      gridWidth: grid.width,
      gridHeight: grid.height,
      ...(grid.cameraShots ? { cameraShots: grid.cameraShots } : {}),
      ...(grid.capture ? { capture: grid.capture } : {}),
      roofsHidden: grid.roofsHidden,
      wallsHidden: grid.wallsHidden,
      ...(input.capture?.output === 'separate' && grid.perFramePngs
        ? { framesBase64: grid.perFramePngs.map((p) => p.toString('base64')) }
        : { pngBase64: grid.png.toString('base64') }),
      ...(viewFidelity ? { viewFidelity } : {}),
      ...(viewEvidence ? { viewEvidence } : {}),
      warnings,
    };
  } catch (err) {
    return {
      ok: false,
      error: appendSourceCheck(err instanceof Error ? err.message : String(err), input.code),
      warnings: [],
    };
  } finally {
    // Give the review scene back for a later call on this artifact; see views/review-scene-cache.ts.
    for (const release of releases) release();
  }
}

/** Interior views share the unified image transport contract. */
const KILN_VIEW_INTERIOR_DESCRIPTION =
  'SEE INSIDE an enterable building: renders it with the roof lifted off, as a ' +
  'three-view grid. (1) Floor plan: top-down — check the interior is open and walkable and the footprint ' +
  'is right. (2) Dollhouse: a 3/4 cutaway — check built-in fixtures (hearth, counter, shelves) rest ON the ' +
  'floor, not floating or sunk, and the walls enclose a real volume with headroom. (3) Eye-level: a low ' +
  'angle looking in through the doorway with the near walls also removed — confirm the doorway is a REAL ' +
  'gap you could walk through (not a panel) and no wall or glass is buried inside a solid mass. ' +
  'Call this before finalizing any building. Take no argument: the roof is found from its semantic ' +
  'role, so any roof built with createRoofPlanes/createGableRoof lifts whatever it is named. If ' +
  'roofsHidden comes back 0 no roof was resolvable and the interior stays hidden — build the roof ' +
  'with a roof primitive (or name the group "Roof"). Each cell is rendered from deterministic cutaway ' +
  'GLB bytes: GPU PBR when available, otherwise a GLB-native geometry-flat fallback. Read viewFidelity ' +
  'before judging materials; writes no files.' +
  VIEW_EVIDENCE_GUIDANCE;

/** Create the interior-view definition with host-owned QA context. */
export function createKilnViewInteriorDef(context: KilnToolContext = {}): KilnToolDef {
  const statefulContext = withViewEvidenceHistory(context);
  return {
    name: 'kiln_view_interior',
    mediaMulti: screenshotAnimationMediaMulti,
    description: KILN_VIEW_INTERIOR_DESCRIPTION,
    inputSchema: viewInteriorAdvertisedInput,
    run: async (input) =>
      compactReviewResult(
        await guardCaptureBudget('kiln_view_interior', input, statefulContext, () =>
          runViewInterior(viewInteriorInput.parse(input), statefulContext),
        ),
        requestedDetail(input, statefulContext.resultDetail),
        reviewDetailOptions(statefulContext),
      ),
    media: screenshotMedia,
  };
}

/** Neutral compatibility export. It never reads category from generated source. */
export const kilnViewInteriorDef: KilnToolDef = createKilnViewInteriorDef();

// =============================================================================
// kiln_inspect (unified) — part-framed close-up of one suspect region
// =============================================================================

const attachmentEndpointInput = z
  .object({
    subject: z.object({ path: z.string().optional(), name: z.string().optional() }).strict(),
    point: cameraVec3Input.optional(),
  })
  .strict();
// Uniform items with an exact length also work in draft-07 tool consumers.
const surfacePairInput = z.array(z.string().max(4096)).length(2) as unknown as z.ZodType<
  [string, string]
>;
const inspectInput = z.object({
  image: z
    .boolean()
    .optional()
    .describe(
      'False: requires listParts/measure/surfacePairs/compare; no image or camera controls. Default true.',
    ),
  detail: reviewDetailInput,
  listParts: partListInput
    .optional()
    .describe(
      'List exported-scene paths, including nested parts. Default 80, max 100 per page. Follow partListing.nextOffset with the same programRef/query. image:false avoids rendering.',
    ),
  surfacePairs: z
    .array(surfacePairInput)
    .min(1)
    .max(12)
    .optional()
    .describe(
      '[from,to] pairs of exact listParts paths or unambiguous node names; check surfaceMeasurements.status and each result.',
    ),
  compare: z
    .object({
      programRef: z.string().regex(programRefPattern),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      paths: z
        .array(z.string().max(4096))
        .min(1)
        .max(12)
        .optional()
        .describe(
          'Exact baseline node paths, scene-prefixed without primitive children. Complete subtree summaries.',
        ),
    })
    .strict()
    .optional()
    .describe(
      'Static geometry/material/transform/bounds under current host settings. Follow nextOffset; paths adds complete subtrees.',
    ),
  measure: z
    .object({
      mode: z.enum(['anchors', 'surface']).optional(),
      from: attachmentEndpointInput,
      to: attachmentEndpointInput,
    })
    .strict()
    .optional()
    .describe(
      'Default anchors: origin/local-point distance. Surface: disjoint mesh triangles, omit points. Rest pose, asset units. Check status/bounds; no solid clearance/attachment proof.',
    ),
  shot: cameraShotInput.optional().describe('Exact shot; omit part/view/orbit controls.'),
  code: z.string().describe('Kiln source code to execute and inspect.'),
  part: z
    .string()
    .optional()
    .describe(
      'Frame named part and descendants (case-insensitive, substring fallback). Omit for whole asset.',
    ),
  view: z
    .string()
    .optional()
    .describe('front/right/back/left/top/three-quarter (default). Orbit angles override.'),
  azimuthDeg: z
    .number()
    .optional()
    .describe('Orbit degrees: 0 front, 90 right, 180 back, 270 left. Wraps.'),
  elevationDeg: z
    .number()
    .optional()
    .describe('Elevation degrees: 0 eye level, positive above. Clamped -89..89.'),
  zoom: z.number().optional().describe('Bounds padding 1..4; default 1.2. Larger = more context.'),
  isolate: z
    .boolean()
    .optional()
    .describe('Hide surrounding geometry. Requires part; default false.'),
});

/** Unified-agent schema: identical inspection controls, with source supplied
 * by the working buffer instead of the model. */
export const inspectBufferInput = inspectInput.omit({ code: true });

/** Advertised with the shot opaque; the tool enforces `inspectInput`. */
const inspectAdvertisedInput = inspectInput.extend({ shot: cameraShotRecordInput });

export interface KilnInspectResult extends EvaluationEvidence {
  drawDiagnostics?: import('../draw-diagnostics').DrawDiagnostics;
  partListing?: PartListing;
  surfaceMeasurements?: ReturnType<typeof import('../views/surface-distance').measureSurfacePairs>;
  comparison?: Awaited<ReturnType<typeof import('../revision-comparison').compareRevisionGlbs>> & {
    programRef: string;
  };
  measurement?:
    | ReturnType<typeof import('../views/measurement').measureAttachment>
    | ReturnType<typeof import('../views/surface-distance').measureSurfaceDistance>;
  subjectFrame?: ReturnType<typeof import('../views/measurement').describeSubjectFrame>;
  cameraShot?: import('../views').ResolvedCameraShotV1;
  ok: boolean;
  /** Resolved part name that was framed (absent when the whole asset was framed). */
  part?: string;
  view?: string;
  /** Orbit angles actually rendered — reported for named cameras too. */
  azimuthDeg?: number;
  elevationDeg?: number;
  zoom?: number;
  /** True when everything outside the framed part was hidden (isolate honored). */
  isolated?: boolean;
  /** MSFT_lod chains and the level each drew in this view; `drawn` is empty without an image. */
  levelsOfDetail?: ReviewedLevelOfDetailChainV1[];
  hiddenNodes?: HiddenNodeV1[];
  /** One line stating what was framed and from which view. */
  framed?: string;
  width?: number;
  height?: number;
  /** The close-up PNG, base64 (image transports strip this and attach the bytes). */
  pngBase64?: string;
  /** Fidelity and exact derivative-byte receipt for this close-up. */
  viewFidelity?: DerivativeReviewFidelityV1;
  viewEvidence?: ViewEvidenceHistoryV1;
  /** Part names available for framing (set when the requested part was not found). */
  availableParts?: string[];
  error?: string;
}

/**
 * Execute Kiln code and render ONE view framed to a named part's world bounds
 * (the part and its descendants), so the agent can see a suspect region at
 * full-image detail instead of one grid cell. An unresolved part name is not an
 * error thrown at the loop — it comes back as { ok:false, availableParts } so
 * the model can retry by name. The views module is imported lazily (node:zlib)
 * to keep it out of the browser bundle graph.
 */
async function runInspect(
  input: z.infer<typeof inspectInput>,
  context: KilnToolContext,
): Promise<KilnInspectResult> {
  context = snapshotRenderContext(context);
  const releases: Array<() => void> = [];
  try {
    const legacyCamera = [
      input.part,
      input.view,
      input.azimuthDeg,
      input.elevationDeg,
      input.zoom,
      input.isolate,
    ].some((value) => value !== undefined);
    if (input.image === false && (input.shot !== undefined || legacyCamera))
      throw new Error('image:false cannot be combined with camera controls.');
    if (
      input.image === false &&
      !input.listParts &&
      !input.measure &&
      !input.surfacePairs &&
      !input.compare
    )
      throw new Error('image:false requires listParts, measure, surfacePairs or compare.');
    if (input.shot && legacyCamera)
      throw new Error('shot cannot be combined with legacy inspection controls');
    const { prepareInspectView } = await import('../views/inspect');
    const {
      root,
      rendered: evaluated,
      reasonCodes,
    } = await loadEvaluatedReviewScene(input.code, context, releases);
    context = { ...context, requirements: evaluated.requirements.binding };
    const { measureAttachment, describeSubjectFrame } = await import('../views/measurement');
    let comparison: KilnInspectResult['comparison'];
    if (input.compare) {
      if (!context.programStore) throw new Error('Revision comparison requires a program store.');
      const previousCode = await context.programStore.get(input.compare.programRef);
      const previous = await evaluateGeneratedSource(previousCode, context);
      const { compareRevisionGlbs } = await import('../revision-comparison');
      comparison = {
        ...(await compareRevisionGlbs(previous.glb, evaluated.glb, input.compare)),
        programRef: input.compare.programRef,
      };
    }
    let measurement: KilnInspectResult['measurement'];
    let surfaceMeasurements: KilnInspectResult['surfaceMeasurements'];
    if (input.measure?.mode === 'surface' || input.surfacePairs) {
      const unsupported = reasonCodes.filter((code) => /SKIN|MORPH|NON_TRIANGLE/.test(code));
      if (unsupported.length)
        throw new Error(`Surface measurement unavailable: ${unsupported.join(', ')}.`);
      const { measureSurfaceDistance, measureSurfacePairs } = await import(
        '../views/surface-distance'
      );
      if (input.measure?.mode === 'surface')
        measurement = measureSurfaceDistance(root, input.measure);
      if (input.surfacePairs) surfaceMeasurements = measureSurfacePairs(root, input.surfacePairs);
    }
    if (input.measure && input.measure.mode !== 'surface')
      measurement = measureAttachment(root, input.measure);
    const measurements = {
      drawDiagnostics: await (await import('../draw-diagnostics')).inspectDrawDiagnostics(
        evaluated.glb,
      ),
      ...(input.listParts ? { partListing: await listPartPage(root, input.listParts) } : {}),
      ...(measurement ? { measurement } : {}),
      ...(surfaceMeasurements ? { surfaceMeasurements } : {}),
      ...(comparison ? { comparison } : {}),
    };
    if (input.image === false)
      return {
        ok: true,
        ...evaluationEvidence(evaluated),
        ...levelsOfDetailField(evaluated, []),
        ...hiddenNodesField(evaluated),
        ...measurements,
      };
    // A subject or part that names a lower level of detail draws it in its LOD0's place.
    const { withSubjectLevel } = await import('../views/lod');
    // Inspection retains nothing: its views are exact only of an artifact kiln_render retained.
    const artifact = {
      rendered: evaluated,
      root,
      reasonCodes,
      exactArtifact: await retainsArtifact(input.code, evaluated, context),
    };
    if (input.shot) {
      const shot = input.shot;
      const { renderCaptureGrid } = await import('../views');
      return await withSubjectLevel(root, shot.subject, async (levels) => {
        const grid = await renderCaptureGrid(
          root,
          { version: shot.hide ? 'kiln.capture.v2' : 'kiln.capture.v1', shots: [shot], size: 512 },
          (cell) => renderDerivativeCell(cell, context),
          context.captureLimits,
          {
            ...(context.evaluationControls ? { execution: context.evaluationControls() } : {}),
            renderExactShots: (shots) => renderExactArtifactShots(shots, artifact, context),
          },
        );
        return {
          ok: true,
          ...evaluationEvidence(evaluated),
          cameraShot: grid.cameraShots[0],
          subjectFrame: describeSubjectFrame(root, shot.subject),
          ...levelsOfDetailField(evaluated, [levels]),
          ...hiddenNodesField(evaluated),
          ...measurements,
          pngBase64: grid.perFramePngs[0]!.toString('base64'),
          width: 512,
          height: 512,
          viewFidelity: derivativeReviewFidelity(grid.derivativeReceipts),
        };
      });
    }
    const part = input.part?.trim();
    return await withSubjectLevel(root, part ? { name: part } : undefined, async (levels) => {
      const r = prepareInspectView(root, {
        ...(input.part !== undefined ? { part: input.part } : {}),
        ...(input.view !== undefined ? { view: input.view } : {}),
        ...(input.azimuthDeg !== undefined ? { azimuthDeg: input.azimuthDeg } : {}),
        ...(input.elevationDeg !== undefined ? { elevationDeg: input.elevationDeg } : {}),
        ...(input.zoom !== undefined ? { zoom: input.zoom } : {}),
        ...(input.isolate !== undefined ? { isolate: input.isolate } : {}),
      });
      if (!r.ok) {
        return {
          ok: false,
          view: r.view,
          zoom: r.zoom,
          error: r.error,
          availableParts: r.availableParts,
        };
      }
      const label = r.part ? `inspect:${r.part}` : 'inspect:whole-asset';
      const { cameraFromBounds, measureBounds } = await import('../views');
      const camera = cameraFromBounds(
        r.frameBounds,
        r.viewSpec.dir,
        1,
        undefined,
        measureBounds(r.root),
      );
      // Nothing hidden and every level at LOD0: the view changes only the camera, so it is
      // drawn from the artifact itself, as a camera-only shot is.
      const exact =
        !r.isolated && levels.every((level) => level === 0)
          ? (
              await renderExactArtifactShots(
                {
                  shots: [
                    {
                      name: label,
                      camera,
                      subject: { path: '', name: r.part ?? '', bounds: r.frameBounds },
                      visibility: 'context',
                    },
                  ],
                  size: r.size,
                  backdrop: 'neutral',
                },
                artifact,
                context,
              )
            )?.[0]
          : undefined;
      const rendered =
        exact ??
        (await renderDerivativeCell(
          {
            root: r.root,
            label,
            view: r.viewSpec,
            size: r.size,
            frameBounds: r.frameBounds,
            camera,
          },
          context,
        ));
      const viewFidelity = derivativeReviewFidelity([rendered.receipt]);
      const viewEvidence = viewFidelity
        ? context.viewEvidenceHistory?.record('kiln_inspect', viewFidelity)
        : undefined;
      // Always state the angles, named camera or not, so the model can step from
      // where it actually is instead of guessing the next view by name.
      const from = `the ${r.view} view (azimuth ${r.azimuthDeg}deg, elevation ${r.elevationDeg}deg)`;
      const framed = r.part
        ? `Framed part "${r.part}" (with its descendants) from ${from} at zoom ${r.zoom}.` +
          (r.isolated
            ? ' Everything else is hidden, so nothing in this image occludes it.'
            : ' Surrounding geometry is still drawn and may occlude it.')
        : `Framed the whole asset from ${from}.`;
      return {
        ok: true,
        ...evaluationEvidence(evaluated),
        ...(r.part ? { part: r.part } : {}),
        ...levelsOfDetailField(evaluated, [levels]),
        ...hiddenNodesField(evaluated),
        ...measurements,
        view: r.view,
        azimuthDeg: r.azimuthDeg,
        elevationDeg: r.elevationDeg,
        zoom: r.zoom,
        isolated: r.isolated,
        framed,
        width: r.size,
        height: r.size,
        pngBase64: rendered.png.toString('base64'),
        ...(viewFidelity ? { viewFidelity } : {}),
        ...(viewEvidence ? { viewEvidence } : {}),
      };
    });
  } catch (err) {
    return {
      ok: false,
      error: appendSourceCheck(err instanceof Error ? err.message : String(err), input.code),
    };
  } finally {
    // Give the review scene back for a later call on this artifact; see views/review-scene-cache.ts.
    for (const release of releases) release();
  }
}

/** Inspection provides targeted views, measurements and revision comparisons. */
const KILN_INSPECT_DESCRIPTION =
  'List complete part paths with listParts and image:false; query filters names/paths, offset/limit paginate. Follow partListing.nextOffset. ' +
  'ZOOM IN on one part: renders a single 512x512 close-up framed to the named part (the node name ' +
  'you gave createPart, matched case-insensitively with a substring fallback) and its descendants, ' +
  'from one camera. Use it after kiln_render reveals a suspect region — a floating part, a bad ' +
  'joint, a wrong proportion — to see fine detail one grid cell cannot show. args: part (omit to ' +
  'frame the whole asset in one large view), view (front/right/back/left/top/three-quarter, ' +
  'default three-quarter), azimuthDeg + elevationDeg (orbit to ANY angle instead of a named view: ' +
  'azimuth 0 = front, 90 = right, 180 = back, 270 = left; elevation 0 = eye level, positive looks ' +
  'down, clamped to -89..89), zoom (padding multiplier around the part bounds, 1 = tight crop up ' +
  'to 4 = wide context, default 1.2), isolate (hide everything except that part, default false). ' +
  'Reach for the orbit angles when a named view puts the thing you need to judge edge-on or ' +
  'behind something — the reply always tells you the azimuth/elevation it used, so you can step ' +
  'from there. ' +
  'If the part name does not resolve you get the list of available part names back — pick one and ' +
  'retry. By default surrounding geometry stays visible for context and can occlude the part: ' +
  'either pick a different view, or set isolate:true to hide everything else and see the part ' +
  'unobstructed (use it for anything buried inside or behind other geometry). A view that changes ' +
  'only the camera is rendered from the artifact GLB bytes; isolate, hide or a lower level of detail ' +
  'renders from a deterministic derivative GLB. viewFidelity names the bytes, whether they are a ' +
  'retained reviewed artifact, and why a geometry-flat fallback was used. Writes no files.' +
  VIEW_EVIDENCE_GUIDANCE;

/** Create the close-up inspection definition. */
export function createKilnInspectDef(context: KilnToolContext = {}): KilnToolDef {
  const statefulContext = withViewEvidenceHistory(context);
  return {
    name: 'kiln_inspect',
    description: KILN_INSPECT_DESCRIPTION,
    inputSchema: inspectAdvertisedInput,
    run: async (input) =>
      compactReviewResult(
        await guardCaptureBudget('kiln_inspect', input, statefulContext, () =>
          runInspect(inspectInput.parse(input), statefulContext),
        ),
        requestedDetail(input, statefulContext.resultDetail),
        reviewDetailOptions(statefulContext),
      ),
    media: screenshotMedia,
  };
}

/** Neutral compatibility export. It never reads category from generated source. */
export const kilnInspectDef: KilnToolDef = createKilnInspectDef();

// =============================================================================
// Registry
// =============================================================================

// =============================================================================
// kiln_edit — patch an existing program and see the result in one call
// =============================================================================
//
// Edits apply atomically to the selected immutable program. A failed match
// produces no partial revision. Both native and MCP callers share this operation;
// optional rendering provides feedback from the edited source.

const editOperationInput = z.object({
  oldString: z
    .string()
    .describe(
      'The exact text to replace, copied verbatim from the program (including whitespace and ' +
        'indentation, and with no line-number prefixes). Must be unique unless replaceAll is true.',
    ),
  newString: z.string().describe('The replacement text. Use an empty string to delete.'),
  replaceAll: z
    .boolean()
    .optional()
    .describe('Replace every occurrence instead of failing when oldString matches more than once.'),
});

const editInput = z.object({
  code: z.string().describe('The Kiln program to patch. The full current source.'),
  edits: z
    .array(editOperationInput)
    .min(1)
    .max(20)
    .describe(
      'Edits applied in order against the program. If any one fails to match, none are applied ' +
        'and the reply says which. Batch related changes into a single call.',
    ),
  render: z
    .boolean()
    .optional()
    .describe(
      'Render the patched program and return the views (default true). false = patch only.',
    ),
  capture: captureInput,
  detail: reviewDetailInput,
});

/** Advertised with capture opaque; the tool enforces `editInput`. */
const editAdvertisedInput = editInput.extend({ capture: captureRecordInput });

/** Result of one `kiln_edit` call. */
export interface KilnEditResult {
  /** Exact static comparison is evidence, never a semantic preservation verdict. */
  preservation?: {
    status: 'compared' | 'not_assessed';
    comparison?: Awaited<ReturnType<typeof import('../revision-comparison').compareRevisionGlbs>>;
    reason?: string;
  };
  framesBase64?: string[];
  ok: boolean;
  /** Why the call failed. Present only when ok is false. */
  error?: string;
  /** 1-based index of the edit that failed to apply. */
  failedEdit?: number;
  /** How to fix the failure. */
  hint?: string;
  /** The patched program. Present only when every edit applied. */
  code?: string;
  /** Occurrences replaced, per edit, in the order given. */
  applied?: { occurrences: number }[];
  /** Unified diff from the submitted code to the patched code. */
  diff?: string;
  /** The render of the patched program, when render was not disabled. */
  render?: KilnRenderViewsResult;
  /** Advisories about the patched source itself; a render reports its own. */
  warnings?: string[];
  /** Six-view PNG, lifted from the render so transports can attach it as an image. */
  pngBase64?: string;
}

async function runEdit(
  input: z.infer<typeof editInput>,
  context: KilnToolContext,
): Promise<KilnEditResult> {
  context = snapshotRenderContext(context);
  const buffer = new KilnDraftBuffer(input.code);
  const applied: { occurrences: number }[] = [];

  for (const [index, edit] of input.edits.entries()) {
    const result = buffer.apply(edit);
    if (!result.ok) {
      return {
        ok: false,
        failedEdit: index + 1,
        error: result.error,
        ...(result.hint ? { hint: result.hint } : {}),
        // No `code`: nothing was applied, so there is no new program to report.
      };
    }
    applied.push({ occurrences: result.occurrences });
  }

  const code = buffer.code;
  const diff = unifiedDiff(input.code, code, {
    fromLabel: 'before',
    toLabel: 'after',
  });

  if (input.render === false) {
    // Nothing evaluates this patch, so the source budget has to be reported here or not
    // at all; a rendering edit hears the same cause from the evaluator.
    const warnings = sourceBudgetAdvisory(code, context);
    return {
      ok: true,
      code,
      applied,
      diff,
      ...(warnings.length ? { warnings } : {}),
      preservation: {
        status: 'not_assessed',
        reason:
          'Source-only edit. Unchanged source text does not prove unchanged geometry; compare the rendered revisions with kiln_inspect compare.',
      },
    };
  }

  let editedArtifact: RenderResult | undefined;
  const rendered = await runRenderViews(
    { code, ...(input.capture ? { capture: input.capture } : {}) } as z.infer<
      typeof renderViewsInput
    >,
    context,
    (artifact) => {
      editedArtifact = artifact;
    },
  );

  let preservation: KilnEditResult['preservation'] = {
    status: 'not_assessed',
    reason: 'The edited revision did not produce a reviewed build.',
  };
  if (rendered.ok && editedArtifact) {
    try {
      context.evaluationControls?.().signal?.throwIfAborted();
      const previous = await evaluateGeneratedSource(input.code, context);
      const { compareRevisionGlbs } = await import('../revision-comparison');
      preservation = {
        status: 'compared',
        comparison: await compareRevisionGlbs(previous.glb, editedArtifact.glb, { limit: 12 }),
      };
    } catch (error) {
      context.evaluationControls?.().signal?.throwIfAborted();
      preservation = {
        status: 'not_assessed',
        reason: `Static comparison unavailable: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }

  // Lift the image to the top level and strip it from the nested result, so the
  // PNG crosses the wire once rather than being carried in both places.
  const { pngBase64, framesBase64, ...renderJson } = rendered as KilnRenderViewsResult & {
    pngBase64?: string;
  };
  return {
    ok: true,
    code,
    applied,
    diff,
    preservation,
    render: renderJson as KilnRenderViewsResult,
    ...(pngBase64 ? { pngBase64 } : {}),
    ...(framesBase64 ? { framesBase64 } : {}),
  };
}

const KILN_EDIT_DESCRIPTION =
  'Patch an EXISTING Kiln program with exact-string replacements and render the result in one ' +
  'call. This is the refine verb: use it to change an asset you already have rather than ' +
  're-emitting the whole file, so every line you did not touch stays byte-for-byte identical and ' +
  'the reply carries a unified diff of what actually changed. Pass the full current source as ' +
  '`code` and one or more { oldString, newString } edits, copied verbatim from that source. ' +
  'Edits apply in order and the call is all-or-nothing: if any oldString does not match, or ' +
  'matches more than once without replaceAll, NOTHING is applied and the reply names the edit ' +
  'that failed -- fix it and call again. The patched program comes back as `code`; write it to ' +
  'your file to keep it. Renders by default, so you see the change immediately; pass ' +
  'render:false to patch without rendering. Writes no files.';

/** Create the refine/edit definition with host-owned QA context. */
export function createKilnEditDef(context: KilnToolContext = {}): KilnToolDef {
  const statefulContext = withViewEvidenceHistory(context);
  return {
    name: 'kiln_edit',
    mediaMulti: screenshotAnimationMediaMulti,
    description: KILN_EDIT_DESCRIPTION,
    inputSchema: editAdvertisedInput,
    run: async (input) =>
      compactEditResult(
        await guardCaptureBudget('kiln_edit', input, statefulContext, () =>
          runEdit(editInput.parse(input), statefulContext),
        ),
        requestedDetail(input, statefulContext.resultDetail),
        reviewDetailOptions(statefulContext),
      ),
    media: (output) => {
      const o = output as KilnEditResult | undefined;
      if (!o || typeof o.pngBase64 !== 'string' || o.pngBase64.length === 0) return undefined;
      const { pngBase64: _png, ...json } = o;
      return { png: new Uint8Array(Buffer.from(o.pngBase64, 'base64')), json };
    },
  };
}

/** Neutral compatibility export. */
export const kilnEditDef: KilnToolDef = createKilnEditDef();

/** Shared syntax-only definition; the authoring registries own the workflow. */
function createKilnValidateDef(context: KilnToolContext): KilnToolDef {
  return {
    name: 'kiln_validate',
    description:
      'Statically validate Kiln source code before rendering. Checks for the required `meta` const and `build()` function, `value:` keyframe typos, infinite loops, recursive build() calls, retired globals and syntax errors. Returns { valid, errors, issues, warnings }; issues include stable codes, lines and repair hints where available. Warnings are advisory only (they never make code invalid). There is NO triangle budget: density is never warned about, so build as much detail as the asset deserves. Run this to catch mistakes cheaply before kiln_render.',
    inputSchema: validateInput,
    run: async (input) => runValidate(validateInput.parse(input), context),
  };
}

/** Portable authoring surface. Hosts share a store explicitly; no hidden current program. */
let localCacheScope = 0;
function withBuildCache(context: KilnToolContext): KilnToolContext {
  if (
    context.evaluatorCacheManaged ||
    context.cacheEvaluations === false ||
    (context.evaluatorPort && !context.evaluatorCacheIdentity)
  )
    return context;
  // The implicit identity never leaves this process/registry. Persistent or shared
  // host caches should supply an exact engine/dependency identity explicitly.
  const scope = `kiln-local-registry-${++localCacheScope}`;
  const evaluator = {
    render: (...args: Parameters<import('../evaluator').EvaluatorPortV2['render']>) =>
      resolveEvaluatorPortV2(
        context.evaluatorPort,
        context.evaluatorProfile ?? 'trusted-local',
      ).render(...args),
  };
  return {
    ...context,
    evaluatorPort: createCachedEvaluatorPort(evaluator, {
      cache: context.buildCache ?? new MemoryBuildCache(),
      identity: () => {
        const declared =
          typeof context.evaluatorCacheIdentity === 'function'
            ? context.evaluatorCacheIdentity()
            : context.evaluatorCacheIdentity;
        if (context.evaluatorPort) return declared;
        const env = typeof process === 'undefined' ? {} : process.env;
        return JSON.stringify([
          declared ?? scope,
          env['KILN_QA_MODE'],
          env['KILN_BAKE_OPTIMIZE'],
          env['KILN_BAKE_INSTANCE'],
          ...(env['KILN_GLTF_EXPORTER'] === 'three' ? ['three'] : []),
        ]);
      },
    }),
  };
}

async function guardCaptureBudget(
  name: string,
  input: unknown,
  context: KilnToolContext,
  run: () => Promise<unknown>,
): Promise<unknown> {
  try {
    const { enforceCapturePixels, enforceCaptureBytes } = await import('../views/capture-limits');
    const args = input as {
      capture?: import('../views').CaptureConfig;
      frames?: number;
      frameTimes?: number[];
      render?: boolean;
      image?: boolean;
      shot?: unknown;
      size?: number;
    };
    if (name === 'kiln_edit' && args.render === false) return await run();
    if (name === 'kiln_inspect' && args.image === false) return await run();
    let cells = 6,
      size = 384,
      cols = 3,
      compose = true,
      nameFit = false;
    if (name === 'kiln_inspect') {
      cells = 1;
      size = 512;
      cols = 1;
      compose = Boolean(args.shot);
    } else if (name === 'kiln_screenshot_animation') {
      cells = args.frameTimes?.length ?? args.frames ?? 6;
      size = args.size ?? 256;
    } else if (name === 'kiln_view_interior') {
      cells = 3;
      size = 256;
    }
    if (args.capture) {
      if (args.capture.shots) {
        cells = args.capture.shots.length;
        size = args.capture.size ?? 384;
        cols = args.capture.cols ?? Math.min(3, cells);
        // Only these tools deliver separate frames without a sheet.
        if (['kiln_render', 'kiln_edit'].includes(name) && args.capture.output === 'separate')
          compose = false;
        nameFit = true;
      } else {
        const { resolveGridCapture } = await import('../views/capture');
        const resolved = resolveGridCapture(args.capture);
        cells = resolved.views.length;
        cols = resolved.cols;
      }
    }
    enforceCapturePixels(cells, size, cols, context.captureLimits, compose, nameFit);
    const out = await run();
    if (out && typeof out === 'object') {
      const media = out as { pngBase64?: string; framesBase64?: string[] };
      const encoded = media.framesBase64 ?? (media.pngBase64 ? [media.pngBase64] : []);
      enforceCaptureBytes(
        encoded.map((value) => Buffer.from(value, 'base64')),
        context.captureLimits,
      );
    }
    return out;
  } catch (error) {
    // An input the tool cannot parse is the caller's error, not a build failure (w35: a
    // shot with the camera fields at its root came back as zod's issue dump under "Fix
    // the error in the source"). Rule 9: the sentence and the record's shape, as a tool error.
    const described = describeInputError(name, error, { shapes: NESTED_RECORD_SHAPES });
    if (described) throw new Error(described);
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** The nested records the image tools enforce when they run, by field, as Discovery serves them. */
const NESTED_RECORD_SHAPES: Readonly<Record<string, string>> = {
  shot: 'shape:camera-shot',
  capture: 'shape:capture',
};

function snapshotRenderContext(context: KilnToolContext): KilnToolContext {
  return context.viewRenderState
    ? { ...context, ...context.viewRenderState(), viewRenderState: undefined }
    : context;
}

function withCaptureCache(context: KilnToolContext): KilnToolContext {
  if (context.cacheCaptures === false) return { ...context, captureCache: undefined };
  const cache = context.captureCache ?? new MemoryCaptureCache();
  if (context.viewRenderState) {
    const read = context.viewRenderState;
    const wrapped = new WeakMap<PbrRenderPort, PbrRenderPort>();
    return {
      ...context,
      captureCache: cache,
      viewRenderState: () => {
        const state = read();
        if (!state.viewRenderPort || !state.captureCacheIdentity) return state;
        let port = wrapped.get(state.viewRenderPort);
        if (!port) {
          const identity = state.captureCacheIdentity;
          port = createCachedRenderPort(state.viewRenderPort, {
            cache,
            identity: () => (typeof identity === 'function' ? identity() : identity),
          });
          wrapped.set(state.viewRenderPort, port);
        }
        return { ...state, viewRenderPort: port };
      },
    };
  }
  const identity = () =>
    typeof context.captureCacheIdentity === 'function'
      ? context.captureCacheIdentity()
      : context.captureCacheIdentity;
  return {
    ...context,
    captureCache: cache,
    ...(context.viewRenderPort && context.captureCacheIdentity
      ? {
          viewRenderPort: createCachedRenderPort(context.viewRenderPort, {
            cache,
            identity,
          }),
        }
      : {}),
  };
}

const rendererInput = z.strictObject({
  action: z.enum(['status', 'reprobe']).default('status'),
});
const rendererStatusInput = z.strictObject({});

/**
 * Renderer status or reprobe for one host. Status is a read; reprobe refreshes session state,
 * so they are advertised as separate tools (#206). Every result states the next render's route.
 */
async function runRenderer(
  context: KilnToolContext,
  action: 'status' | 'reprobe',
): Promise<Record<string, unknown>> {
  if (action === 'reprobe' && !context.reprobeRenderer)
    return {
      ok: false,
      error:
        'Renderer reprobe is not provided by this host. Configure its render connection through the host, or read the declared configuration with kiln_discover({ capabilities: true }).',
    };
  if (!context.renderCapabilities)
    return {
      ok: false,
      error:
        'Renderer status is not provided by this host. Read the declared render configuration with kiln_discover({ capabilities: true }).',
    };
  try {
    const renderer = await (action === 'reprobe'
      ? context.reprobeRenderer!()
      : context.renderCapabilities());
    return { ok: true, renderer: { ...renderer, ...nextRenderRoute(renderer) } };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/** A saved-revision read whose failure names the listing call instead of a filesystem path (rule 9). */
async function readSavedRevision(
  target: import('../assets').AssetLibrary,
  collection: string,
  assetId: string,
  revisionId: string,
  listCall = `kiln_assets { action: 'list', collection: '${collection}' }`,
) {
  try {
    return await target.read(collection, assetId, revisionId);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT')
      throw new Error(
        `Unknown asset ${assetId} revision ${revisionId} in collection ${collection}. ${listCall} lists the saved revisions.`,
      );
    throw error;
  }
}

export function createKilnProgramToolRegistry(
  suppliedContext: KilnToolContext = {},
): KilnToolDef[] {
  return createProgramDefs(suppliedContext, 'grouped');
}

function createProgramDefs(
  suppliedContext: KilnToolContext,
  presentation: 'grouped' | 'operations',
): KilnToolDef[] {
  toolRequirements(suppliedContext);
  const store = suppliedContext.programStore ?? new MemoryProgramStore();
  // Read the host before wrapping: the build cache forges an `evaluatorPort` where the
  // caller had none, and Discovery sidesteps the same wrapper just below.
  const context = withCaptureCache(
    withBuildCache({
      ...suppliedContext,
      programStore: store,
      evaluatorTransportsSource: transportsEvaluatorSource(suppliedContext),
    }),
  );
  return [
    createKilnDiscoveryDef({ ...suppliedContext, programStore: store }, presentation),
    {
      name: 'kiln_renderer_status',
      description:
        'Read renderer status: ready, activeRoute (gpu or cpu) and fallback say what the next render uses; an active fallback means CPU geometry views, not material evidence. Read-only: never reprobes, installs, starts or renders. Read viewFidelity after rendering.',
      inputSchema: rendererStatusInput,
      run: async (raw: unknown) => {
        rendererStatusInput.parse(raw);
        return runRenderer(suppliedContext, 'status');
      },
    },
    {
      name: 'kiln_renderer',
      description:
        'Reprobe after renderer setup/repair to refresh this session and reset failed starts; check status with kiln_renderer_status. Never installs, starts, stops or renders. Preserves CPU/local/remote selection; environment/credential changes require a host restart.',
      inputSchema: rendererInput,
      run: async (raw: unknown) => runRenderer(suppliedContext, rendererInput.parse(raw).action),
    },
    ...[
      createKilnValidateDef(context),
      createKilnRenderViewsDef(context),
      createKilnScreenshotAnimationDef(context),
      createKilnViewInteriorDef(context),
      createKilnInspectDef(context),
      createKilnEditDef(context),
    ].map((def) => withProgramReferences(def, store, context.readSourceFile)),
    createKilnSourceDef(store),
    ...(context.projectStore
      ? [
          createKilnProjectDef(
            context.projectStore,
            context.projectBundleReader,
            context.assetLibrary,
          ),
        ]
      : []),
    ...(context.materialLibrary
      ? [createKilnMaterialDef(context.materialLibrary, presentation)]
      : []),
    ...(context.reviewStore && context.assetLibrary
      ? [
          createKilnReviewDef({
            reviewStore: context.reviewStore,
            assetLibrary: context.assetLibrary,
            requirements: context.requirements,
          }),
        ]
      : []),
    ...createKilnAssetDefs({ ...context, programStore: store }, presentation),
  ]
    .map((def) => withWorkspaceContext(def, context))
    .map((def) => ({
      ...def,
      annotations: {
        readOnlyHint: [
          'kiln_source',
          'kiln_discover',
          'kiln_renderer_status',
          'kiln_export',
          'kiln_present',
        ].includes(def.name),
        destructiveHint: false,
        idempotentHint: def.name !== 'kiln_save',
        openWorldHint: false,
        ...def.annotations,
      },
    }));
}

/** Opt-in named domain operations; grouped local/native contracts remain unchanged. */
export function createKilnOperationToolRegistry(context: KilnToolContext = {}): KilnToolDef[] {
  return projectOperationDefs(createProgramDefs(context, 'operations'), context);
}

/** Canonical native workflow: shared definitions plus one host-owned terminal. */
export function createKilnNativeToolRegistry(
  suppliedContext: KilnToolContext,
  completion: NativeCompletion,
): KilnToolDef[] {
  const active = toolRequirements(suppliedContext);
  const context = {
    ...suppliedContext,
    requirements: active.binding,
    programStore: suppliedContext.programStore ?? new MemoryProgramStore(),
    programArtifacts: suppliedContext.programArtifacts ?? new ProgramArtifactStore(),
  };
  const inputSchema = z.strictObject({
    programRef: z.string().regex(programRefPattern),
  });
  const skillResourceInput = z.strictObject({
    skill: z.string().min(1).max(64),
    path: z.string().min(1).max(240).optional(),
    offset: z
      .number()
      .int()
      .min(0)
      .max(256 * 1024)
      .default(0),
    limit: z.number().int().min(1).max(16000).default(12000),
  });
  const delivery = new Set([
    'kiln_save',
    'kiln_assets',
    'kiln_export',
    'kiln_export_to',
    'kiln_import',
    'kiln_present',
  ]);
  return [
    ...createKilnProgramToolRegistry(context).filter(
      (def) => context.assetLibrary || !delivery.has(def.name),
    ),
    ...(context.skillResourceReader
      ? [
          {
            name: 'kiln_skill_resource',
            description:
              'Read a bounded text reference from a configured native skill. Omit path to list exact available reference keys. Offsets count UTF-16 characters; follow nextOffset for another page. Reads the immutable run snapshot, without filesystem access or script execution.',
            inputSchema: skillResourceInput,
            annotations: {
              readOnlyHint: true,
              destructiveHint: false,
              idempotentHint: true,
              openWorldHint: false,
            },
            run: async (raw: unknown) =>
              context.skillResourceReader!(skillResourceInput.parse(raw)),
          },
        ]
      : []),
    {
      name: 'kiln_finish',
      description:
        'Finish this run with one exact reviewed programRef. Call alone after kiln_render (or an edit that rendered). Unknown, unreviewed, evicted or differently bound revisions are rejected. Returns recorded QA acceptance separately from model completion; no implicit optimization or re-execution occurs.',
      inputSchema,
      run: async (raw: unknown) => {
        if (completion.artifact) throw new Error('This native run has already finished.');
        const { programRef } = inputSchema.parse(raw);
        const code = await context.programStore.get(programRef);
        const artifact = context.programArtifacts.get(await programReference(code), active);
        completion.artifact = artifact;
        return {
          ok: true,
          completion: 'finished',
          programRef: artifact.programRef,
          artifactGlbSha256: artifact.rendered.artifactGlbSha256,
          requirements: artifact.rendered.requirements,
          acceptance:
            (artifact.rendered.meta.qaReport as { acceptance?: string } | undefined)?.acceptance ??
            'incomplete',
          qaReport: artifact.rendered.meta.qaReport,
          viewFidelity: artifact.review.viewFidelity,
        };
      },
    },
  ];
}

const assetSelector = {
  collection: z
    .string()
    .regex(/^[a-z][a-z0-9_-]{0,79}$/)
    .describe(
      'Collection ID (list with kiln_assets action=collections): the user destination, else project.',
    )
    .default('project'),
  assetId: z.string().regex(/^[a-z][a-z0-9_-]{0,79}$/),
  revisionId: z.string().regex(/^[a-z][a-z0-9_-]{0,79}$/),
};

const ASSET_CONTRACT = {
  collections: {
    fields: [],
    required: [],
    description: 'List configured asset storage collections. Collection is not project membership.',
  },
  catalog: {
    fields: ['assetId', 'query', 'offset', 'limit'],
    required: [],
    description: 'Search saved assets across configured collections with pagination.',
  },
  list: {
    fields: ['collection', 'assetId', 'query', 'offset', 'limit'],
    required: [],
    description: 'Search saved assets in one collection with pagination.',
  },
  get: {
    fields: ['collection', 'assetId', 'revisionId'],
    required: ['assetId'],
    description:
      'Read a saved revision and its download descriptors. Omit revisionId for the newest revision.',
  },
  restore: {
    fields: ['collection', 'assetId', 'revisionId'],
    required: ['assetId'],
    description:
      'Restore exact saved source as programRef for editing or rendering. Omit revisionId for the newest revision. Does not overwrite the saved revision. Binary-only assets have no source.',
  },
} satisfies Record<string, KilnActionContract>;

/**
 * The revision a get or restore without `revisionId` means: the newest, the
 * one no later revision names as its parent, ties to the latest `createdAt`
 * (c40 of 1 October 2026 called get with the asset id alone and was refused).
 */
export async function newestRevision(
  target: {
    list(
      collection: string,
    ): Promise<
      { assetId: string; revisionId: string; parentRevision?: string | null; createdAt: string }[]
    >;
  },
  collection: string,
  assetId: string,
  listCall = `kiln_assets { action: 'list', collection: '${collection}' }`,
): Promise<string> {
  const revisions = (await target.list(collection)).filter((a) => a.assetId === assetId);
  if (!revisions.length)
    throw new Error(`Unknown asset ${assetId} in ${collection}; ${listCall} lists them.`);
  const parents = new Set(revisions.map((a) => a.parentRevision).filter(Boolean));
  const heads = revisions.filter((a) => !parents.has(a.revisionId));
  const newest = (heads.length ? heads : revisions).sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );
  return newest[0]!.revisionId;
}

const roundCompact = (value: number) => Number(value.toFixed(COMPACT_DECIMALS));

/**
 * What a child save changed against its parent revision (#245): triangle, vertex, draw and
 * material counts as parent, child and delta, the drawn bounds sizes and delta, and whether
 * the drawn world-space triangles are identical whatever their node, primitive or vertex
 * order. Per-node changes stay with `kiln_inspect` compare; a silhouette or image delta stays
 * a review question. A comparison that cannot be made never fails the save.
 */
async function parentRevisionComparison(
  parent: Uint8Array | undefined,
  child: Uint8Array,
): Promise<Record<string, unknown>> {
  try {
    if (!parent) throw new Error('the parent revision has no asset.glb.');
    const { compareRevisionTotals } = await import('../revision-comparison');
    const compared = await compareRevisionTotals(parent, child);
    const size = (bounds: typeof compared.before.bounds) => bounds?.size.map(roundCompact) ?? null;
    return {
      counts: Object.fromEntries(
        Object.entries(compared.counts).map(([key, count]) => [
          key,
          { parent: count.before, child: count.after, delta: count.delta },
        ]),
      ),
      bounds: {
        parent: size(compared.before.bounds),
        child: size(compared.after.bounds),
        delta: compared.boundsDelta && {
          min: compared.boundsDelta.min.map(roundCompact),
          max: compared.boundsDelta.max.map(roundCompact),
          size: compared.boundsDelta.size.map(roundCompact),
        },
      },
      geometryIdentical: compared.geometryIdentical,
      ...(compared.uvIdentical === undefined ? {} : { uvIdentical: compared.uvIdentical }),
    };
  } catch (error) {
    return {
      unavailable: `Parent comparison unavailable: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * The save-time report (#277): the revision being saved against its declared neighbours. It runs
 * only when the call's bound project pins this exact collection and asset at a stated placement,
 * so standalone work pays nothing and hears nothing. A check that cannot run never fails a save.
 */
async function savedComposition(
  context: KilnToolContext,
  library: import('../assets').AssetLibrary,
  { collection, assetId }: { collection: string; assetId?: string },
  glb: Uint8Array,
): Promise<import('../project-composition').ProjectCompositionReportV1 | undefined> {
  const project = context.workspace?.current()?.project;
  if (
    !project ||
    !assetId ||
    !project.inventory.some(
      ({ asset, placement }) =>
        placement && asset?.collectionId === collection && asset.assetId === assetId,
    )
  )
    return undefined;
  const { composeProjectModules, failedCompositionReport } = await import('../project-composition');
  try {
    return await composeProjectModules(project, library, {
      subject: { collectionId: collection, assetId, glb },
    });
  } catch (error) {
    return failedCompositionReport(project, error);
  }
}

/**
 * The evaluation `kiln_save` persists, without its preview and with nothing written: a destination
 * audit reads these bytes before a save, not after one (#309).
 */
export async function buildProgramGlb(
  programRef: string,
  context: KilnToolContext,
  params?: ParamsInputV1,
): Promise<RenderResult> {
  if (!context.programStore) throw new Error('Building a programRef requires a program store.');
  const code = await context.programStore.get(programRef);
  await context.prepareBuildProvenance?.();
  const callContext = { ...context, requirements: toolRequirements(context).binding };
  try {
    return await evaluateGeneratedSource(code, callContext, 'off', params);
  } catch (error) {
    const refused = await describeRefusedParams(error, params, () =>
      evaluateGeneratedSource(code, callContext),
    );
    throw refused ? new Error(refused.error) : error;
  }
}

/**
 * A variant of a saved revision, built from its source under this host's engine. Nothing is
 * saved or retained as reviewed; the saved GLB stays the default build. `kiln_export` and the
 * local viewer share this path.
 */
export async function buildSavedRevisionVariant(
  record: import('../assets').AssetRecord,
  context: KilnToolContext,
  params: ParamsInputV1,
): Promise<{
  programRef: string;
  rendered: RenderResult;
  params?: { preset?: string; values: Record<string, ParamValue> };
  /**
   * False when this engine or its policy builds the source to other bytes than the saved
   * ones; the variant then derives from that current build, not the saved GLB.
   */
  defaultBuildMatchesSaved: boolean;
}> {
  if (!context.programStore) throw new Error('Building a variant requires a program store.');
  const source = record.files['source.kiln.js'];
  if (!source)
    throw new Error('This revision is binary-only: it has no source to build a variant from.');
  const code = new TextDecoder('utf-8', { fatal: true }).decode(source);
  const programRef = await retainProgram(context.programStore, code);
  const rendered = await buildProgramGlb(programRef, context, params);
  const base = await buildProgramGlb(programRef, context);
  return {
    programRef,
    rendered,
    ...paramsField(rendered),
    defaultBuildMatchesSaved: base.artifactGlbSha256 === record.manifest.files['asset.glb']?.sha256,
  };
}

/**
 * The last source-built export per program store. `kiln_export` answers with two links and a
 * host reads both, so without this one export would build the source three times over. One
 * entry, replaced by the next such export and released with its store; callers never mutate it.
 */
const carriedExports = new WeakMap<
  object,
  { key: string; output: Promise<import('../asset-export').AssetGlbExport> }
>();

type SavedRuntimeExportOptions = Pick<
  import('../asset-export').AssetGlbExportOptions,
  'metadataFileName' | 'textures' | 'target'
>;

/**
 * The runtime export of a saved revision that carries its sizes, as `kiln export --carry-shapes`
 * writes it: the revision's source is built at other values under this host's engine, the way
 * `buildSavedRevisionVariant` builds one. `kiln_export`, its resources and `kiln_export_to` share it.
 */
export async function carriedShapesRuntimeExport(
  record: import('../assets').AssetRecord,
  context: KilnToolContext,
  options: Pick<
    import('../asset-export').AssetGlbExportOptions,
    'metadataFileName' | 'textures'
  > = {},
): Promise<import('../asset-export').AssetGlbExport> {
  if (!record.files['source.kiln.js'])
    throw new Error(
      'This revision is binary-only: it has no source to rebuild its sizes from. Omit carryShapes for the runtime export without carried sizes.',
    );
  return sourceBuiltRuntimeExport(record, context, options, true);
}

/**
 * The runtime export of a saved revision, as `kiln export --profile runtime` writes it. When the
 * save left parameters `NOT_CLASSIFIED`, the export classifies them from builds of the saved
 * source under this host's engine; otherwise nothing is built. `kiln_export`, its resources and
 * `kiln_export_to` share it.
 */
export async function savedRuntimeExport(
  record: import('../assets').AssetRecord,
  context: KilnToolContext,
  options: SavedRuntimeExportOptions = {},
): Promise<import('../asset-export').AssetGlbExport> {
  const { exportAssetGlb } = await import('../asset-export');
  const { unclassifiedParams, validateParamBindings } = await import('../param-bindings');
  const unclassified = unclassifiedParams(
    validateParamBindings(record.manifest.build?.paramBindings),
  );
  // Without a source or a store the export refuses, naming the parameters it cannot classify.
  if (!unclassified.length || !record.files['source.kiln.js'] || !context.programStore)
    return exportAssetGlb(record, { profile: 'runtime', ...options });
  return sourceBuiltRuntimeExport(record, context, options, false);
}

async function sourceBuiltRuntimeExport(
  record: import('../assets').AssetRecord,
  context: KilnToolContext,
  options: SavedRuntimeExportOptions,
  carryShapes: boolean,
): Promise<import('../asset-export').AssetGlbExport> {
  const source = record.files['source.kiln.js']!;
  const store = context.programStore;
  if (!store)
    throw new Error(
      carryShapes
        ? 'Carrying sizes requires a program store.'
        : 'Building the saved source requires a program store.',
    );
  // A revision is immutable, so its ids and the options decide the bytes.
  const key = JSON.stringify([
    record.manifest.assetId,
    record.manifest.revisionId,
    carryShapes,
    options.metadataFileName ?? null,
    options.textures ?? null,
    options.target ?? null,
  ]);
  const held = carriedExports.get(store);
  if (held?.key === key) return held.output;
  const output = (async () => {
    const code = new TextDecoder('utf-8', { fatal: true }).decode(source);
    const programRef = await retainProgram(store, code);
    const builds = async (values: Record<string, ParamValue>) =>
      (await buildProgramGlb(programRef, context, { values })).glb;
    return (await import('../asset-export')).exportAssetGlb(record, {
      profile: 'runtime',
      ...options,
      ...(carryShapes ? { paramBuilds: builds } : { classifyBuilds: builds }),
    });
  })();
  carriedExports.set(store, { key, output });
  // A failed build is not kept: the next call builds again and reports its own error.
  output.catch(() => {
    if (carriedExports.get(store)?.output === output) carriedExports.delete(store);
  });
  return output;
}

/** Build one current-policy revision for ordinary save or explicit migration. */
export async function buildProgramAssetDraft(
  code: string,
  context: KilnToolContext,
  backdrop?: BackdropId,
): Promise<
  Pick<import('../assets').AssetDraft, 'code' | 'glb' | 'preview' | 'previewInfo' | 'build'>
> {
  await context.prepareBuildProvenance?.();
  const callContext = {
    ...context,
    requirements: toolRequirements(context).binding,
  };
  const rendered = await evaluateGeneratedSource(code, callContext);
  // Recorded beside the declaration; the saved GLB itself stays the untagged default build.
  const paramBindings = await classifyBuiltParams(
    code,
    callContext,
    rendered,
    SAVE_CLASSIFY_BUILDS,
  );
  const unclassified = (await import('../param-bindings')).unclassifiedParams(paramBindings);
  let preview: Uint8Array | undefined;
  let previewInfo: import('../assets').AssetManifest['preview'];
  try {
    // The preview is the default six-view sheet on the named backdrop, and
    // the manifest records the one actually painted, so a preview reviewed
    // on `dark` ships on `dark` and a reader never has to guess.
    const result = await runRenderViews(
      {
        code,
        ...(backdrop ? { capture: { backdrop } } : {}),
      } as z.infer<typeof renderViewsInput>,
      { ...callContext, evaluatorPort: { render: async () => rendered } },
    );
    if (!result.ok || !result.pngBase64) throw new Error(result.error ?? 'Preview unavailable');
    preview = Uint8Array.from(Buffer.from(result.pngBase64, 'base64'));
    previewInfo = {
      fidelity: result.derivativeReceipts
        ? result.viewFidelity
        : await persistedPreviewFidelity(result.viewFidelity, rendered.glb),
      backdrop: result.capture?.backdrop ?? DEFAULT_BACKDROP_ID,
    };
  } catch (error) {
    previewInfo = {
      error: error instanceof Error ? error.message : String(error),
    };
  }
  const dependencies = [
    ...(rendered.materialResourceProvenance ?? []),
    ...(rendered.materialLibraryDependencies ?? []).map((manifest) => ({
      kind: `kiln.material.v${manifest.schemaVersion}`,
      delivery: 'runtime',
      manifest,
    })),
  ];
  const project = context.workspace?.current()?.project;
  return {
    code,
    glb: rendered.glb,
    preview,
    previewInfo,
    build: {
      engine: context.localExecution?.runtimeIdentity ?? 'source-development:unverified',
      options: {
        ...context.assetBuildOptions,
        ...(project ? { projectId: project.projectId, projectRevision: project.revisionId } : {}),
        ...rendered.rebuildOptions,
        requirements: rendered.requirements,
        ...(rendered.requirements.binding
          ? {
              requirementsCheckpoint: createRequirementsCheckpoint(
                await programReference(code),
                rendered.requirements.binding,
              ),
            }
          : {}),
      },
      // First, so the save receipt's few warnings show it.
      warnings: unclassified.length
        ? [
            `Parameters not classified at save (its ${SAVE_CLASSIFY_BUILDS}-build budget was spent): ${unclassified.join(', ')}. A runtime export classifies them from the saved source; kiln_render with params { sweep: true } reports every parameter.`,
            ...rendered.warnings,
          ]
        : rendered.warnings,
      integration: rendered.integrationManifest,
      qa: rendered.meta.qaReport,
      ...(rendered.params ? { params: rendered.params.declaration } : {}),
      ...(paramBindings ? { paramBindings } : {}),
      dependencies,
      rebuild: dependencies.some((d) => d.delivery === 'runtime')
        ? 'external-dependencies-required'
        : 'engine-required',
    },
  };
}

/** All asset operation schemas live here, alongside the existing tool definitions. */
export function createKilnAssetDefs(
  context: KilnToolContext,
  presentation: 'grouped' | 'operations' = 'grouped',
): KilnToolDef[] {
  const listCall = (collection: string) =>
    presentation === 'operations'
      ? `kiln_assets_search({ collection: '${collection}' })`
      : `kiln_assets { action: 'list', collection: '${collection}' }`;
  const selector =
    presentation === 'operations'
      ? {
          ...assetSelector,
          collection: assetSelector.collection.describe(
            'Collection ID from kiln_assets_collections; default project.',
          ),
        }
      : assetSelector;
  const library = () => {
    if (!context.assetLibrary)
      throw new Error(
        'No asset library configured. The local CLI/MCP host supplies workspace collections; embedded hosts must inject assetLibrary.',
      );
    return context.assetLibrary;
  };
  const links = async (collection: string, asset: import('../assets').AssetManifest) => ({
    ok: true,
    collection,
    asset: {
      assetId: asset.assetId,
      revisionId: asset.revisionId,
      parentRevision: asset.parentRevision,
      name: asset.name,
      tags: asset.tags,
      createdAt: asset.createdAt,
      editable: asset.editable,
      files: asset.files,
      build: asset.build && {
        engine: asset.build.engine,
        rebuild: asset.build.rebuild,
        warningCount: asset.build.warnings.length,
        warnings: asset.build.warnings.slice(0, 3).map((warning) => cutWarning(warning)),
      },
    },
    resources: (await import('../assets-resources')).assetLinks(collection, asset),
    downloadUrls: await context.assetDownloadUrls?.(collection, asset.assetId, asset.revisionId),
  });
  const saveInput = z.object({
    collection: selector.collection,
    programRef: z.string(),
    name: z.string().min(1).max(200),
    assetId: selector.assetId.optional(),
    parentRevision: selector.revisionId.optional(),
    tags: z.array(z.string().max(80)).max(30).optional(),
    brief: z.string().max(8000).optional(),
    description: z.string().max(4000).optional(),
    attribution: z
      .object({
        model: z.string().max(200).optional(),
        harness: z.string().max(200).optional(),
        author: z.string().max(200).optional(),
      })
      .optional(),
    backdrop: z
      .enum(BACKDROP_IDS as [BackdropId, ...BackdropId[]])
      .optional()
      .describe('Preview backdrop: the one the reviewed sheet used.'),
  });
  const assetsInput = z.object({
    action: z.enum(['collections', 'catalog', 'list', 'get', 'restore']).default('list'),
    collection: selector.collection,
    assetId: selector.assetId.optional(),
    revisionId: selector.revisionId
      .optional()
      .describe('get, restore: the saved revision; omitted, the newest.'),
    query: z.string().max(200).optional(),
    offset: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(50).default(20),
  });
  const exportInput = z.object(selector);
  const carryShapesInput = z
    .boolean()
    .optional()
    .describe(
      'Runtime only, saved revision with source: rebuilds it to carry each size that moves in straight lines as morph targets, listed in the sidecar params.shapes.',
    );
  const profileExportInput = exportInput.extend({
    assetId: selector.assetId.optional(),
    revisionId: selector.revisionId.optional(),
    programRef: z
      .string()
      .regex(programRefPattern)
      .optional()
      .describe(
        'A program to build instead of a saved revision; assetId and revisionId stay unset.',
      ),
    profile: z
      .enum(['editable', 'runtime'])
      .default('editable')
      .describe(
        'editable preserves canonical source/GLB/build resources. runtime returns a standalone GLB and versioned review-metadata sidecar; no source bundle or geometry optimization.',
      ),
    params: paramsRecordInput.describe(
      'Values for the parameters the source declares with defineParams: { preset?, values? }. Builds that variant from source and returns its GLB; nothing is saved. Shape: kiln_discover ids ["shape:params"].',
    ),
    carryShapes: carryShapesInput,
  });
  const exportToInput = exportInput.extend({
    path: z
      .string()
      .max(240)
      .describe(
        'Root-relative .glb path with forward slashes, e.g. game/door.glb; runtime adds door.kiln-metadata.json beside it.',
      ),
    profile: z
      .enum(['runtime', 'editable'])
      .default('runtime')
      .describe('runtime: standalone GLB plus metadata sidecar. editable: exact saved GLB only.'),
    target: z
      .enum(['three'])
      .optional()
      .describe('Runtime only: a three.js delivery GLB (instancing, quantization, meshopt).'),
    textures: z
      .enum(['manifest'])
      .optional()
      .describe(
        'Runtime only: name each embedded image by sha256 in the sidecar, so a host can share images across assets. CLI --textures external writes them as separate files instead.',
      ),
    carryShapes: carryShapesInput,
  });
  const importInput = z.object({
    ...selector,
    sourceCollection: selector.collection,
  });
  return [
    {
      name: 'kiln_save',
      description:
        'Save a completed source revision into the user-requested collection, or project when none was requested. Persists exact GLB, source, preview and build record. Use programRef returned by render/edit. To revise an asset, pass assetId and parentRevision; earlier revisions stay intact, and the result comparison gives triangle, vertex, draw and material deltas, the bounds delta and geometryIdentical against the parent. Returns downloadable resources; draft renders never populate collections.',
      inputSchema: saveInput,
      run: async (raw) => {
        const { backdrop, ...input } = saveInput.parse(raw);
        const target = library();
        const activeRequirements = toolRequirements(context);
        const callContext = {
          ...context,
          requirements: activeRequirements.binding,
        };
        let parent: import('../assets').AssetRecord | undefined;
        if (input.assetId && input.parentRevision) {
          parent = await readSavedRevision(
            target,
            input.collection,
            input.assetId,
            input.parentRevision,
            listCall(input.collection),
          );
          assertSavedRequirementsAuthorized(parent.manifest, activeRequirements);
        }
        const code = await context.programStore!.get(input.programRef);
        const draft = await buildProgramAssetDraft(code, callContext, backdrop);
        const composition = await savedComposition(context, target, input, draft.glb);
        const asset = await target.save(input.collection, {
          ...input,
          ...draft,
          ...(composition ? { build: { ...draft.build!, composition } } : {}),
        });
        return {
          ...(await links(input.collection, asset)),
          ...(composition ? { composition } : {}),
          ...(parent
            ? { comparison: await parentRevisionComparison(parent.files['asset.glb'], draft.glb) }
            : {}),
        };
      },
    },
    {
      name: 'kiln_assets',
      description:
        'Browse saved assets: collections discovers storage; catalog searches all configured collections; list searches one. Both searches paginate. get returns a build record/downloads; restore loads exact source for kiln_source/kiln_edit. Collection is not project membership. Binary-only assets cannot restore source.',
      inputSchema: assetsInput,
      actionContract: ASSET_CONTRACT,
      run: async (raw) => {
        const input = assetsInput.parse(raw);
        const activeRequirements = toolRequirements(context);
        const target = library();
        if (input.action === 'collections') return { collections: target.collections() };
        if (input.action === 'catalog') {
          const catalog = await listAssetCatalog(target);
          const query = input.query;
          const all = catalog.entries.filter(
            ({ manifest: a }) =>
              (!input.assetId || a.assetId === input.assetId) &&
              (!query || matchesAssetQuery(`${a.name} ${a.tags.join(' ')}`, query)),
          );
          return {
            errors: catalog.errors,
            total: all.length,
            nextOffset: input.offset + input.limit < all.length ? input.offset + input.limit : null,
            assets: all
              .slice(input.offset, input.offset + input.limit)
              .map(({ collectionId, manifest: a }) => ({
                collection: collectionId,
                assetId: a.assetId,
                revisionId: a.revisionId,
                parentRevision: a.parentRevision,
                name: a.name,
                tags: a.tags,
                editable: a.editable,
                createdAt: a.createdAt,
              })),
          };
        }
        if (input.action === 'list') {
          const query = input.query;
          const all = (await target.list(input.collection)).filter(
            (a) =>
              (!input.assetId || a.assetId === input.assetId) &&
              (!query || matchesAssetQuery(`${a.name} ${a.tags.join(' ')}`, query)),
          );
          return {
            collection: input.collection,
            total: all.length,
            nextOffset: input.offset + input.limit < all.length ? input.offset + input.limit : null,
            assets: all.slice(input.offset, input.offset + input.limit).map((a) => ({
              assetId: a.assetId,
              revisionId: a.revisionId,
              parentRevision: a.parentRevision,
              name: a.name,
              tags: a.tags,
              editable: a.editable,
              createdAt: a.createdAt,
            })),
          };
        }
        if (ASSET_CONTRACT[input.action].required.some((field) => !input[field as 'assetId']))
          throw new Error(
            `kiln_assets ${input.action} requires assetId; kiln_assets { action: 'list', collection: '${input.collection}' } lists them.`,
          );
        const revisionId =
          input.revisionId ??
          (await newestRevision(
            target,
            input.collection,
            input.assetId!,
            listCall(input.collection),
          ));
        const record = await readSavedRevision(
          target,
          input.collection,
          input.assetId!,
          revisionId,
          listCall(input.collection),
        );
        if (input.action === 'get') return links(input.collection, record.manifest);
        const saved = assertSavedRequirementsAuthorized(record.manifest, activeRequirements);
        const code = record.files['source.kiln.js'];
        if (!code) throw new Error('Source unavailable: this asset contains only a GLB');
        return {
          ...(await links(input.collection, record.manifest)),
          programRef: await retainProgram(
            context.programStore!,
            new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(code),
          ),
          requirements: activeRequirements,
          savedRequirements: saved,
          acceptance: 'reevaluation-required',
        };
      },
    },
    {
      name: 'kiln_present',
      description:
        'Present one exact saved revision. Supporting MCP App clients show an interactive 3D card with GLB, editable ZIP, and source downloads. Every host receives exact artifact descriptors with resource URIs in the JSON result; verified hosts may also receive core MCP resource-link blocks. This tool does not launch a local browser in coding harnesses. Call after saving or when the user wants to see or download an asset.',
      inputSchema: exportInput,
      outputSchema: z.object({
        ok: z.literal(true),
        collection: z.string(),
        asset: assetManifestSchema
          .pick({
            assetId: true,
            revisionId: true,
            parentRevision: true,
            name: true,
            tags: true,
            createdAt: true,
            editable: true,
            files: true,
          })
          .extend({
            build: z
              .object({
                engine: z.string(),
                rebuild: z.enum(['engine-required', 'external-dependencies-required']),
                warningCount: z.number().int(),
                warnings: z.array(z.string()),
              })
              .optional(),
          }),
        resources: z.array(
          z.object({
            type: z.literal('resource_link'),
            name: z.string(),
            uri: z.string(),
            mimeType: z.string(),
            size: z.number().int().nonnegative(),
            annotations: z.object({
              audience: z.array(z.enum(['user', 'assistant'])),
              priority: z.number(),
            }),
          }),
        ),
        downloadUrls: z.record(z.string(), z.string()).optional(),
      }),
      ui: {
        resourceUri: KILN_ASSET_WIDGET_URI,
        data: async (output) =>
          (await import('../asset-widget')).assetWidgetData(
            library(),
            output as {
              collection: string;
              asset: { assetId: string; revisionId: string };
            },
          ),
      },
      run: async (raw) => {
        const input = exportInput.parse(raw);
        return links(
          input.collection,
          (await library().read(input.collection, input.assetId, input.revisionId)).manifest,
        );
      },
    },
    {
      name: 'kiln_export',
      description:
        'Export one saved revision, or the GLB a programRef builds. With programRef, nothing is saved: it returns a resource for the bytes kiln_save would persist, so a destination audit can read them before a save. Default editable returns exact GLB, source, preview, and manifest descriptors; configured hosts may include portable editable ZIP download URLs. Opt-in runtime returns a standalone GLB plus a versioned metadata sidecar: it moves Kiln review clips out of GLB extras, keeps native animation and application metadata, and marks the parameters it carries, listing them in the sidecar. Resource URIs remain readable through resources/read. Canonical revisions never change; no binary bytes are placed in tool text.',
      inputSchema: profileExportInput,
      run: async (raw) => {
        const input = profileExportInput.parse(raw);
        // Advertised opaque; one build takes values or a preset, never a sweep.
        const params = hostParams(
          input.params === undefined ? undefined : paramValuesInput.parse(input.params),
        );
        if (input.programRef) {
          if (input.assetId || input.revisionId)
            throw new Error(
              'kiln_export takes programRef or assetId and revisionId, not both: programRef builds a program, the others select a saved revision.',
            );
          if (input.carryShapes)
            throw new Error(
              'carryShapes exports a saved revision. Call kiln_save with this programRef first, then export that revision with profile runtime and carryShapes.',
            );
          if (input.profile === 'runtime')
            throw new Error(
              'The runtime profile exports a saved revision. Call kiln_save with this programRef first, or omit profile for the built GLB.',
            );
          const rendered = await buildProgramGlb(input.programRef, context, params);
          const { inspectDrawDiagnostics } = await import('../draw-diagnostics');
          return {
            ok: true,
            programRef: input.programRef,
            profile: input.profile,
            ...paramsField(rendered),
            sha256: rendered.artifactGlbSha256,
            triangles: rendered.tris,
            drawDiagnostics: await inspectDrawDiagnostics(rendered.glb),
            resources: [
              (await import('../assets-resources')).programBuildLink(
                input.programRef,
                rendered,
                params,
              ),
            ],
          };
        }
        if (!input.assetId || !input.revisionId)
          throw new Error(
            'kiln_export requires assetId and revisionId for a saved revision, or programRef for a built program.',
          );
        const record = await readSavedRevision(
          library(),
          input.collection,
          input.assetId,
          input.revisionId,
          listCall(input.collection),
        );
        const { inspectDrawDiagnostics } = await import('../draw-diagnostics');
        if (input.carryShapes) {
          if (input.profile !== 'runtime')
            throw new Error(
              'carryShapes requires profile runtime: the editable profile returns the saved files unchanged. Add profile runtime.',
            );
          if (params)
            throw new Error(
              'carryShapes carries every size of the saved revision; params builds one variant. Omit params to carry sizes, or omit carryShapes and profile for the variant GLB.',
            );
          const output = await carriedShapesRuntimeExport(record, context);
          if (output.profile !== 'runtime') throw new Error('Expected runtime export');
          return {
            ok: true,
            drawDiagnostics: await inspectDrawDiagnostics(output.glb),
            profile: input.profile,
            collection: input.collection,
            asset: {
              assetId: input.assetId,
              revisionId: input.revisionId,
              name: record.manifest.name,
            },
            resources: await (await import('../assets-resources')).runtimeAssetLinks(
              input.collection,
              record,
              output,
              { carryShapes: true },
            ),
          };
        }
        if (params) {
          // A variant is built from the revision's source under this host's engine; the saved
          // GLB and its runtime derivative stay the default build.
          if (input.profile === 'runtime')
            throw new Error(
              'params builds a variant from source, which the runtime profile does not do: it derives from the saved GLB. Omit profile for the variant GLB, or omit params for the runtime export.',
            );
          const { programRef, rendered, defaultBuildMatchesSaved } =
            await buildSavedRevisionVariant(record, context, params);
          return {
            ok: true,
            programRef,
            profile: input.profile,
            collection: input.collection,
            asset: {
              assetId: input.assetId,
              revisionId: input.revisionId,
              name: record.manifest.name,
            },
            ...paramsField(rendered),
            defaultBuildMatchesSaved,
            sha256: rendered.artifactGlbSha256,
            triangles: rendered.tris,
            drawDiagnostics: await inspectDrawDiagnostics(rendered.glb),
            resources: [
              (await import('../assets-resources')).programBuildLink(programRef, rendered, params),
            ],
          };
        }
        if (input.profile === 'runtime') {
          const output = await savedRuntimeExport(record, context);
          if (output.profile !== 'runtime') throw new Error('Expected runtime export');
          return {
            ok: true,
            drawDiagnostics: await inspectDrawDiagnostics(output.glb),
            profile: input.profile,
            collection: input.collection,
            asset: {
              assetId: input.assetId,
              revisionId: input.revisionId,
              name: record.manifest.name,
            },
            resources: await (await import('../assets-resources')).runtimeAssetLinks(
              input.collection,
              record,
              output,
            ),
          };
        }
        return {
          ...(await links(input.collection, record.manifest)),
          drawDiagnostics: await inspectDrawDiagnostics(record.files['asset.glb']!),
        };
      },
    },
    ...(context.exportRoot && context.assetLibrary
      ? [createKilnExportToDef(context.exportRoot, exportToInput, library, listCall, context)]
      : []),
    {
      name: 'kiln_import',
      description:
        'Copy a pinned asset revision between configured collections, preserving identity and provenance. Copies never track later edits automatically. For a GLB or downloaded ZIP on disk, use kiln import <file> --collection <name> in the CLI.',
      inputSchema: importInput,
      run: async (raw) => {
        const input = importInput.parse(raw);
        const target = library();
        const record = await readSavedRevision(
          target,
          input.sourceCollection,
          input.assetId,
          input.revisionId,
          listCall(input.sourceCollection),
        );
        await target.import(input.collection, [record]);
        return links(input.collection, record.manifest);
      },
    },
  ];
}

/** `kiln_export_to` (#207): only with a host export root; the CLI export receipt, root-relative. */
function createKilnExportToDef(
  writer: import('../export-root').ExportRootWriter,
  inputSchema: z.ZodType<{
    collection: string;
    assetId: string;
    revisionId: string;
    path: string;
    profile: 'runtime' | 'editable';
    target?: 'three';
    textures?: 'manifest';
    carryShapes?: boolean;
  }>,
  library: () => import('../assets').AssetLibrary,
  listCall: (collection: string) => string,
  context: KilnToolContext,
): KilnToolDef {
  return {
    name: 'kiln_export_to',
    description:
      "Write one saved revision's GLB to a path under the host's export root. Default runtime writes the GLB plus a matching .kiln-metadata.json sidecar; editable writes the exact saved GLB; target three derives a three.js delivery GLB. Never replaces an existing file. Returns the CLI export receipt with root-relative paths, bytes and sha256.",
    inputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    run: async (raw) => {
      const input = inputSchema.parse(raw);
      if (input.target !== undefined && input.profile !== 'runtime')
        throw new Error('target requires profile runtime');
      // The editable branch publishes the exact saved GLB without calling the exporter, so
      // the shared runtime guard never sees this combination: refuse it here instead of
      // accepting the option and silently dropping it.
      if (input.textures !== undefined && input.profile !== 'runtime')
        throw new Error('textures requires profile runtime');
      if (input.carryShapes && (input.profile !== 'runtime' || input.target !== undefined))
        throw new Error(
          'carryShapes requires profile runtime without target: a derived file would need every size derived again. Omit target to carry sizes.',
        );
      const { validateExportPath } = await import('../export-root');
      const destination = validateExportPath(input.path);
      const { validateMetadataFileName } = await import('../asset-export');
      if (input.profile === 'runtime') validateMetadataFileName(destination.metadataFileName);
      const record = await readSavedRevision(
        library(),
        input.collection,
        input.assetId,
        input.revisionId,
        listCall(input.collection),
      );
      const files: { kind: 'glb' | 'metadata'; path: string; data: Uint8Array }[] = [];
      if (input.profile === 'runtime') {
        const options = {
          metadataFileName: destination.metadataFileName,
          ...(input.textures ? { textures: input.textures } : {}),
        };
        const output = input.carryShapes
          ? await carriedShapesRuntimeExport(record, context, options)
          : await savedRuntimeExport(record, context, {
              ...options,
              ...(input.target ? { target: input.target } : {}),
            });
        if (output.profile !== 'runtime') throw new Error('Expected runtime export');
        files.push(
          { kind: 'glb', path: destination.path, data: output.glb },
          { kind: 'metadata', path: destination.metadataPath, data: output.metadata.bytes },
        );
      } else files.push({ kind: 'glb', path: destination.path, data: record.files['asset.glb']! });
      // Sidecar first, as the CLI publishes: an interrupted pair never leaves a GLB alone.
      await writer.writeNew([...files].reverse());
      const { inspectDrawDiagnostics } = await import('../draw-diagnostics');
      const digest = async (data: Uint8Array) =>
        `sha256:${Array.from(
          new Uint8Array(await crypto.subtle.digest('SHA-256', Uint8Array.from(data))),
          (byte) => byte.toString(16).padStart(2, '0'),
        ).join('')}`;
      return {
        ok: true,
        collection: input.collection,
        assetId: input.assetId,
        revisionId: input.revisionId,
        profile: input.profile,
        ...(input.target ? { target: input.target } : {}),
        format: 'glb',
        drawDiagnostics: await inspectDrawDiagnostics(files[0]!.data),
        files: await Promise.all(
          files.map(async ({ kind, path, data }) => ({
            kind,
            path,
            bytes: data.byteLength,
            sha256: await digest(data),
          })),
        ),
      };
    },
  };
}
