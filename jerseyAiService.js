/* global Buffer */
const { uploadJerseyAsset } = require('./jerseyStorageService');

const DEFAULT_MODEL = 'black-forest-labs/FLUX.1-schnell';
const DEFAULT_DAILY_QUOTA = 10;

const STYLE_LABELS = {
  TRADITIONAL: 'classic heritage cricket kit aesthetic with timeless structured panels',
  MODERN: 'sleek modern pro T20 cricket kit with crisp athletic paneling',
  MINIMALIST: 'clean minimalist luxury sportswear with subtle tonal textures',
  GEOMETRIC: 'aggressive angular geometric patterns and sharp dynamic shards',
  GRADIENT: 'smooth dual-tone gradient blend across torso and shoulders',
  PRO: 'broadcast-grade elite match jersey silhouette with breathable mesh panels',
  RETRO: '90s retro World Cup inspired cricket jersey striping',
  CUSTOM: 'original bespoke cricket club jersey concept',
};

const PATTERN_LABELS = {
  STRIPES: 'vertical and diagonal athletic stripes',
  GEOMETRIC: 'sharp geometric tessellation',
  GRADIENT: 'rich smooth colour fade gradient',
  LIGHTNING: 'dynamic lightning bolt energy motifs',
  ABSTRACT: 'artistic abstract brushstroke texture',
  MINIMAL: 'ultra-clean solid breathable fabric weave',
  RETRO: 'classic retro chevron and waistband stripes',
  AI_CUSTOM: 'bespoke signature sublimation artwork',
};

const REFERENCE_MODE_LABELS = {
  RECOLOUR: 'adapt the garment layout and styling into the target team colours',
  CHANGE_PATTERN: 'retain the overall silhouette while reimagining the torso surface pattern',
  KEEP_PALETTE: 'preserve the reference colour palette with refreshed athletic panel styling',
  MODERNIZE: 'modernize the concept with sleek ergonomic raglan cuts and mesh textures',
  REPLACE_LOGOS: 'keep clean uncluttered chest and sleeve zones with zero copied brand logos',
  CUSTOM_INSPIRED: 'create a fresh original concept inspired by the reference aesthetic',
};

function getAiConfig() {
  const provider = String(process.env.AI_IMAGE_PROVIDER || 'huggingface').trim().toLowerCase();
  const modelIdentifier = String(process.env.AI_IMAGE_MODEL || DEFAULT_MODEL).trim();
  const apiKey = String(process.env.HF_API_TOKEN || process.env.AI_IMAGE_API_KEY || '').trim();
  const dailyQuota = Math.max(1, Number(process.env.AI_DAILY_QUOTA) || DEFAULT_DAILY_QUOTA);

  return {
    provider,
    modelIdentifier,
    apiKey,
    isConfigured: Boolean(apiKey),
    dailyQuota,
  };
}

/**
 * Builds a clean, descriptive prompt for AI jersey textile & silhouette concept generation.
 * Explicitly keeps letters, numbers, and official trademarked logos out of the AI bitmap
 * so editable SVG overlays handle accurate typography and authorized logos cleanly.
 */
function buildJerseyGenerationPrompt(input = {}) {
  const teamLabel = String(input.teamName || 'Cricket Club').trim();
  const leagueLabel = input.leagueName ? `(${input.leagueName} style inspiration)` : '';
  const primary = String(input.primaryColour || '#0B1B36').trim();
  const secondary = String(input.secondaryColour || '#1E3A8A').trim();
  const accent = String(input.accentColour || '#D6A23A').trim();
  const sleeve = input.sleeveType === 'FULL' ? 'full-sleeve' : 'short-sleeve';
  const collarMap = {
    POLO: 'classic polo collar with placket',
    ROUND_NECK: 'athletic crew round-neck collar',
    V_NECK: 'sharp modern V-neck collar',
  };
  const collar = collarMap[input.collarType] || 'athletic sports collar';
  const styleDesc = STYLE_LABELS[input.stylePreset] || STYLE_LABELS.MODERN;
  const patternDesc = PATTERN_LABELS[input.patternType] || PATTERN_LABELS.GEOMETRIC;
  const refInstruction =
    input.hasReferenceImage && input.referenceInstruction
      ? `${REFERENCE_MODE_LABELS[input.referenceInstruction] || REFERENCE_MODE_LABELS.CUSTOM_INSPIRED}.`
      : '';
  const customNote = String(input.designNotes || '').trim().slice(0, 220);

  return [
    `Original fan-inspired cricket jersey fabric pattern and front studio garment flat-lay mockup for "${teamLabel}" ${leagueLabel}.`,
    `Style: ${styleDesc}. Pattern: ${patternDesc}. Cut: ${sleeve}, ${collar}.`,
    `Colour palette: primary ${primary}, secondary ${secondary}, accent trims ${accent}.`,
    refInstruction,
    customNote ? `Additional direction: ${customNote}.` : '',
    'Professional studio lighting on neutral backdrop, ultra-crisp polyester dry-fit weave texture.',
    'Important: NO random text, NO letters, NO jersey numbers, NO trademarked brand marks or watermarks on chest or sleeves so custom typography overlays stay clean.',
  ]
    .filter(Boolean)
    .join(' ');
}

async function callHuggingFaceInference({ modelIdentifier, apiKey, prompt }) {
  const endpoint = `https://router.huggingface.co/hf-inference/models/${encodeURIComponent(modelIdentifier).replace(/%2F/g, '/')}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'image/png',
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: {
          width: 768,
          height: 768,
          num_inference_steps: 4,
        },
      }),
    });

    if (res.status === 503 && attempt === 0) {
      await new Promise((r) => setTimeout(r, 2500));
      continue;
    }

    if (res.status === 429) {
      const err = new Error('AI image service rate limit reached. Please wait a moment and try again.');
      err.statusCode = 429;
      throw err;
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const err = new Error(text || `AI image service failed with HTTP ${res.status}.`);
      err.statusCode = res.status >= 400 ? res.status : 502;
      throw err;
    }

    const contentType = res.headers.get('content-type') || 'image/png';
    const arrayBuf = await res.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType: contentType.includes('jpeg') ? 'image/jpeg' : contentType.includes('webp') ? 'image/webp' : 'image/png',
    };
  }

  throw new Error('AI image generation timed out while warming up the model. Please retry.');
}

/**
 * Generates an original jersey artwork asset on the backend, enforces per-user daily quota,
 * and stores any generated bitmap via jerseyStorageService.
 */
async function generateJerseyArtwork({ userId, designId, input, db }) {
  const cfg = getAiConfig();
  const usageBefore = db.getJerseyDailyUsage(userId);

  if (usageBefore.count >= cfg.dailyQuota) {
    return {
      success: false,
      statusCode: 429,
      error: `Daily AI generation quota reached (${usageBefore.count}/${cfg.dailyQuota} designs today). You can still edit colours, patterns, names, numbers, and save designs freely.`,
      quota: {
        usedToday: usageBefore.count,
        dailyLimit: cfg.dailyQuota,
        remainingToday: 0,
      },
    };
  }

  const prompt = buildJerseyGenerationPrompt(input);

  if (!cfg.isConfigured || typeof fetch !== 'function') {
    return {
      success: true,
      aiGenerated: false,
      fallbackReason: 'AI_KEY_NOT_CONFIGURED',
      modelIdentifier: 'innings-studio-concept-preview',
      prompt,
      frontArtworkUrl: null,
      backArtworkUrl: null,
      disclaimer:
        'Live FLUX.1 Schnell generation activates once HF_API_TOKEN is configured on the server. Using synchronized Studio vector concept preview now — all colours, patterns, and overlays remain fully editable.',
      quota: {
        usedToday: usageBefore.count,
        dailyLimit: cfg.dailyQuota,
        remainingToday: Math.max(0, cfg.dailyQuota - usageBefore.count),
      },
    };
  }

  try {
    const generated = await callHuggingFaceInference({
      modelIdentifier: cfg.modelIdentifier,
      apiKey: cfg.apiKey,
      prompt,
    });

    const stored = await uploadJerseyAsset({
      userId,
      designId: designId || `jd-${Date.now()}`,
      assetKind: 'front-ai',
      rawBuffer: generated.buffer,
      mimeType: generated.mimeType,
    });

    const nextCount = db.incrementJerseyDailyUsage(userId);
    return {
      success: true,
      aiGenerated: true,
      modelIdentifier: cfg.modelIdentifier,
      prompt,
      frontArtworkUrl: stored.success ? stored.url : null,
      backArtworkUrl: null,
      disclaimer:
        'Original AI-generated fan-inspired concept. Not official team merchandise or print-ready production art.',
      quota: {
        usedToday: nextCount,
        dailyLimit: cfg.dailyQuota,
        remainingToday: Math.max(0, cfg.dailyQuota - nextCount),
      },
    };
  } catch (err) {
    return {
      success: false,
      statusCode: err?.statusCode || 502,
      error: err?.message || 'Unable to generate AI jersey artwork right now. Please try again.',
      prompt,
      quota: {
        usedToday: usageBefore.count,
        dailyLimit: cfg.dailyQuota,
        remainingToday: Math.max(0, cfg.dailyQuota - usageBefore.count),
      },
    };
  }
}

module.exports = {
  DEFAULT_MODEL,
  DEFAULT_DAILY_QUOTA,
  getAiConfig,
  buildJerseyGenerationPrompt,
  generateJerseyArtwork,
};
