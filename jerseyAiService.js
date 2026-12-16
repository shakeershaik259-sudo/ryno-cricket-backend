/* global Buffer */
const { uploadJerseyAsset } = require('./jerseyStorageService');
const { CRICKET_TEAM_CATALOG } = require('./jerseyTeamResolver');

const DEFAULT_MODEL = 'black-forest-labs/FLUX.1-schnell';
const DEFAULT_DAILY_QUOTA = 10;

const COLOUR_KEYWORDS = [
  ['royal blue', '#1D4ED8'],
  ['navy', '#0B1B36'],
  ['black', '#111827'],
  ['gold', '#D6A23A'],
  ['yellow', '#FACC15'],
  ['crimson', '#B91C1C'],
  ['red', '#DC2626'],
  ['maroon', '#7F1D1D'],
  ['orange', '#EA580C'],
  ['saffron', '#F97316'],
  ['emerald', '#15803D'],
  ['green', '#16A34A'],
  ['neon', '#22C55E'],
  ['teal', '#0F766E'],
  ['sky', '#38BDF8'],
  ['blue', '#1D4ED8'],
  ['purple', '#6D28D9'],
  ['violet', '#7C3AED'],
  ['pink', '#EC4899'],
  ['white', '#FFFFFF'],
  ['silver', '#CBD5E1'],
  ['grey', '#475569'],
];

function parseNaturalJerseyRequest(userPrompt = '', prevMeta = {}) {
  const raw = String(userPrompt || '').trim();
  const lower = raw.toLowerCase();

  // Detect any recognized franchise / national team mentioned in the sentence
  let matchedTeam = null;
  for (const team of CRICKET_TEAM_CATALOG) {
    const names = [team.name, team.shortName, ...(team.aliases || [])]
      .filter(Boolean)
      .map((n) => n.toLowerCase());
    if (
      names.some((token) => {
        if (token.length <= 3) {
          return new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower);
        }
        return lower.includes(token);
      })
    ) {
      matchedTeam = team;
      break;
    }
  }

  // Extract explicit colour words in order mentioned
  const foundColours = [];
  const matchesWithIdx = [];
  for (const [word, hex] of COLOUR_KEYWORDS) {
    const idx = lower.indexOf(word);
    if (idx >= 0) {
      matchesWithIdx.push({ idx, word, hex });
    }
  }
  matchesWithIdx.sort((a, b) => a.idx - b.idx);
  for (const m of matchesWithIdx) {
    if (!foundColours.includes(m.hex)) {
      foundColours.push(m.hex);
    }
  }

  const teamName = matchedTeam?.name || prevMeta.teamName || 'Custom Cricket Club';
  const leagueName = matchedTeam?.league || prevMeta.leagueName || 'Custom Concept';
  const primaryColour =
    foundColours[0] || matchedTeam?.primaryColour || prevMeta.primaryColour || '#0B1B36';
  const secondaryColour =
    foundColours[1] || matchedTeam?.secondaryColour || prevMeta.secondaryColour || '#1E3A8A';
  const accentColour =
    foundColours[2] || matchedTeam?.accentColour || prevMeta.accentColour || '#D6A23A';

  const sleeveType =
    lower.includes('full sleeve') || lower.includes('long sleeve')
      ? 'FULL'
      : lower.includes('short sleeve') || lower.includes('half sleeve')
        ? 'SHORT'
        : prevMeta.sleeveType || 'SHORT';

  const collarType = lower.includes('polo')
    ? 'POLO'
    : lower.includes('v-neck') || lower.includes('v neck')
      ? 'V_NECK'
      : lower.includes('round neck') || lower.includes('crew')
        ? 'ROUND_NECK'
        : prevMeta.collarType || 'ROUND_NECK';

  const patternType = lower.includes('stripe')
    ? 'STRIPES'
    : lower.includes('lightning')
      ? 'LIGHTNING'
      : lower.includes('gradient')
        ? 'GRADIENT'
        : lower.includes('retro')
          ? 'RETRO'
          : lower.includes('minimal')
            ? 'MINIMAL'
            : lower.includes('abstract')
              ? 'ABSTRACT'
              : lower.includes('geometric')
                ? 'GEOMETRIC'
                : prevMeta.patternType || 'GEOMETRIC';

  const numMatch = /(?:number|no\.?|#)\s*(\d{1,3})\b/i.exec(raw);
  const playerNumber = numMatch ? numMatch[1] : prevMeta.playerNumber || '';

  return {
    teamName,
    leagueName,
    designName: `${teamName} Concept`,
    primaryColour,
    secondaryColour,
    accentColour,
    sleeveType,
    collarType,
    patternType,
    playerNumber,
    playerName: prevMeta.playerName || '',
    isVerifiedTeam: Boolean(matchedTeam),
  };
}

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

const CLOUDFLARE_FLUX_MODEL = '@cf/black-forest-labs/flux-1-schnell';

function getAiConfig() {
  const cfAccountId = String(process.env.CF_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const cfApiToken = String(process.env.CF_API_TOKEN || process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const pollinationsKey = String(process.env.POLLINATIONS_API_KEY || '').trim();
  const hfApiKey = String(process.env.HF_API_TOKEN || process.env.AI_IMAGE_API_KEY || '').trim();
  const explicitProvider = String(process.env.AI_IMAGE_PROVIDER || '').trim().toLowerCase();

  let provider = explicitProvider || 'huggingface';
  if (!explicitProvider) {
    if (cfAccountId && cfApiToken) {
      provider = 'cloudflare';
    } else if (pollinationsKey) {
      provider = 'pollinations';
    } else {
      provider = 'huggingface';
    }
  }

  const defaultModel =
    provider === 'cloudflare'
      ? CLOUDFLARE_FLUX_MODEL
      : provider === 'pollinations'
        ? 'pollinations/flux'
        : DEFAULT_MODEL;
  const modelIdentifier = String(process.env.AI_IMAGE_MODEL || defaultModel).trim();
  const dailyQuota = Math.max(1, Number(process.env.AI_DAILY_QUOTA) || DEFAULT_DAILY_QUOTA);

  const isConfigured =
    (provider === 'cloudflare' && Boolean(cfAccountId && cfApiToken)) ||
    (provider === 'pollinations' && Boolean(pollinationsKey)) ||
    Boolean(hfApiKey) ||
    Boolean(cfAccountId && cfApiToken);

  return {
    provider,
    modelIdentifier,
    apiKey: hfApiKey,
    cfAccountId,
    cfApiToken,
    pollinationsKey,
    isConfigured,
    dailyQuota,
  };
}

/**
 * Builds a clean, descriptive prompt for AI jersey textile & silhouette concept generation.
 * Explicitly keeps letters, numbers, and official trademarked logos out of the AI bitmap
 * so editable SVG overlays handle accurate typography and authorized logos cleanly.
 */
function buildJerseyGenerationPrompt(input = {}) {
  const rawUserPrompt = String(input.userPrompt || '').trim();
  const parsed = rawUserPrompt
    ? parseNaturalJerseyRequest(rawUserPrompt, input.previousMeta || {})
    : {};
  const merged = { ...parsed, ...input };

  const teamLabel = String(merged.teamName || 'Cricket Club').trim();
  const leagueLabel = merged.leagueName ? `(${merged.leagueName} style inspiration)` : '';
  const primary = String(merged.primaryColour || '#0B1B36').trim();
  const secondary = String(merged.secondaryColour || '#1E3A8A').trim();
  const accent = String(merged.accentColour || '#D6A23A').trim();
  const sleeve = merged.sleeveType === 'FULL' ? 'full-sleeve' : 'short-sleeve';
  const collarMap = {
    POLO: 'classic polo collar with placket',
    ROUND_NECK: 'athletic crew round-neck collar',
    V_NECK: 'sharp modern V-neck collar',
  };
  const collar = collarMap[merged.collarType] || 'athletic sports collar';
  const styleDesc = STYLE_LABELS[merged.stylePreset] || STYLE_LABELS.MODERN;
  const patternDesc = PATTERN_LABELS[merged.patternType] || PATTERN_LABELS.GEOMETRIC;
  const refInstruction =
    input.hasReferenceImage && input.referenceInstruction
      ? `${REFERENCE_MODE_LABELS[input.referenceInstruction] || REFERENCE_MODE_LABELS.CUSTOM_INSPIRED}.`
      : '';
  const customNote = String(input.designNotes || '').trim().slice(0, 220);

  if (rawUserPrompt) {
    return [
      `High-resolution studio product photography of a cricket match jersey (front and back view mockup side by side) designed from user description: "${rawUserPrompt.slice(0, 350)}".`,
      `Team inspiration: ${teamLabel} ${leagueLabel}. Cut: ${sleeve}, ${collar}.`,
      `Colour scheme: ${primary} primary, ${secondary} secondary, ${accent} accents, crisp athletic polyester dry-fit weave, sharp studio lighting on clean dark slate background.`,
      input.hasReferenceImage ? 'Respect any uploaded reference style cues cleanly.' : '',
      'Original fan-inspired sports concept, no watermarks or distorted gibberish text.',
    ]
      .filter(Boolean)
      .join(' ');
  }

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

const FALLBACK_HF_MODEL = 'stabilityai/stable-diffusion-3-medium-diffusers';

function buildInferenceCandidates(modelIdentifier) {
  const candidates = [];
  if (modelIdentifier === 'black-forest-labs/FLUX.1-schnell') {
    candidates.push({
      modelUsed: 'black-forest-labs/FLUX.1-schnell (fal-ai)',
      endpoint: 'https://router.huggingface.co/fal-ai/fal-ai/flux/schnell',
      body: (prompt) => ({
        prompt,
        image_size: { width: 768, height: 768 },
        num_inference_steps: 4,
      }),
    });
  } else {
    candidates.push({
      modelUsed: modelIdentifier,
      endpoint: `https://router.huggingface.co/hf-inference/models/${encodeURIComponent(modelIdentifier).replace(/%2F/g, '/')}`,
      body: (prompt) => ({
        inputs: prompt,
        parameters: {
          width: 768,
          height: 768,
          num_inference_steps: 4,
        },
      }),
    });
  }

  candidates.push({
    modelUsed: FALLBACK_HF_MODEL,
    endpoint: `https://router.huggingface.co/hf-inference/models/${FALLBACK_HF_MODEL}`,
    body: (prompt) => ({
      inputs: prompt,
      parameters: {
        width: 768,
        height: 768,
      },
    }),
  });

  return candidates;
}

async function parseInferenceImageResponse(res) {
  const contentType = String(res.headers?.get?.('content-type') || 'image/png').toLowerCase();
  if (contentType.includes('application/json')) {
    const json = await res.json();
    const imageUrl = json?.images?.[0]?.url || json?.data?.[0]?.url;
    if (!imageUrl) {
      const err = new Error('AI image provider returned JSON without an image URL.');
      err.statusCode = 502;
      throw err;
    }
    const imgRes = await fetch(imageUrl);
    if (!imgRes.ok) {
      const err = new Error(`Failed to fetch generated image asset (HTTP ${imgRes.status}).`);
      err.statusCode = 502;
      throw err;
    }
    const imgType = String(imgRes.headers?.get?.('content-type') || 'image/png').toLowerCase();
    const arr = await imgRes.arrayBuffer();
    return {
      buffer: Buffer.from(arr),
      mimeType: imgType.includes('jpeg') ? 'image/jpeg' : imgType.includes('webp') ? 'image/webp' : 'image/png',
    };
  }

  const arrayBuf = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuf),
    mimeType: contentType.includes('jpeg') ? 'image/jpeg' : contentType.includes('webp') ? 'image/webp' : 'image/png',
  };
}

async function callHuggingFaceInference({ modelIdentifier, apiKey, prompt }) {
  const candidates = buildInferenceCandidates(modelIdentifier);
  let lastError = null;

  for (let c = 0; c < candidates.length; c++) {
    const candidate = candidates[c];
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(candidate.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'image/png, application/json',
        },
        body: JSON.stringify(candidate.body(prompt)),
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
        lastError = err;
        // Fallback to the next provider/model if this route is deprecated (410/404) or lacks provider credits (402/403)
        if ([402, 403, 404, 410].includes(res.status) && c < candidates.length - 1) {
          break;
        }
        throw err;
      }

      const image = await parseInferenceImageResponse(res);
      return {
        ...image,
        modelUsed: candidate.modelUsed,
      };
    }
  }

  throw lastError || new Error('AI image generation timed out while warming up the model. Please retry.');
}

async function callCloudflareWorkersAi({ accountId, apiToken, modelIdentifier, prompt }) {
  const cfModel = modelIdentifier?.startsWith('@cf/') ? modelIdentifier : CLOUDFLARE_FLUX_MODEL;
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${cfModel}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prompt,
      steps: 4,
    }),
  });

  if (res.status === 429) {
    const err = new Error('Cloudflare Workers AI daily limit reached. Please retry later.');
    err.statusCode = 429;
    throw err;
  }

  const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const err = new Error(errText || `Cloudflare AI failed with HTTP ${res.status}.`);
    err.statusCode = res.status >= 400 ? res.status : 502;
    throw err;
  }

  if (contentType.includes('application/json')) {
    const json = await res.json();
    const base64 = json?.result?.image;
    if (!base64) {
      const msg = json?.errors?.[0]?.message || 'Cloudflare AI did not return an image.';
      const err = new Error(msg);
      err.statusCode = 502;
      throw err;
    }
    return {
      buffer: Buffer.from(base64, 'base64'),
      mimeType: 'image/jpeg',
      modelUsed: cfModel,
    };
  }

  const arr = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    mimeType: contentType.includes('png') ? 'image/png' : 'image/jpeg',
    modelUsed: cfModel,
  };
}

async function callPollinationsImage({ apiKey, prompt }) {
  const encodedPrompt = encodeURIComponent(prompt.slice(0, 700));
  const seed = Math.floor(Math.random() * 1000000);
  const url = apiKey
    ? `https://gen.pollinations.ai/image/${encodedPrompt}?model=flux&width=768&height=768&nologo=true&seed=${seed}`
    : `https://image.pollinations.ai/prompt/${encodedPrompt}?width=768&height=768&nologo=true&seed=${seed}`;
  const headers = apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
  const res = await fetch(url, { headers });
  const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
  if (!res.ok || !contentType.startsWith('image/')) {
    const errText = await res.text().catch(() => '');
    const err = new Error(errText || `Pollinations AI failed with HTTP ${res.status}.`);
    err.statusCode = res.status >= 400 ? res.status : 502;
    throw err;
  }
  const arr = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    mimeType: contentType.includes('png') ? 'image/png' : contentType.includes('webp') ? 'image/webp' : 'image/jpeg',
    modelUsed: 'pollinations/flux',
  };
}

async function generateProviderImage({ cfg, prompt }) {
  if (cfg.cfAccountId && cfg.cfApiToken && cfg.provider === 'cloudflare') {
    return callCloudflareWorkersAi({
      accountId: cfg.cfAccountId,
      apiToken: cfg.cfApiToken,
      modelIdentifier: cfg.modelIdentifier,
      prompt,
    });
  }

  if (cfg.pollinationsKey && cfg.provider === 'pollinations') {
    return callPollinationsImage({
      apiKey: cfg.pollinationsKey,
      prompt,
    });
  }

  try {
    return await callHuggingFaceInference({
      modelIdentifier: cfg.modelIdentifier,
      apiKey: cfg.apiKey,
      prompt,
    });
  } catch (hfErr) {
    // If HuggingFace credits are exhausted (402), try free fallback only when credits/provider failed
    if (hfErr?.statusCode === 402) {
      if (cfg.cfAccountId && cfg.cfApiToken) {
        return callCloudflareWorkersAi({
          accountId: cfg.cfAccountId,
          apiToken: cfg.cfApiToken,
          modelIdentifier: CLOUDFLARE_FLUX_MODEL,
          prompt,
        });
      }
      if (cfg.pollinationsKey) {
        return callPollinationsImage({
          apiKey: cfg.pollinationsKey,
          prompt,
        });
      }
      try {
        return await callPollinationsImage({ apiKey: '', prompt });
      } catch {
        const creditErr = new Error(
          'HuggingFace monthly credits reached $0 (HTTP 402). Add free Cloudflare Workers AI keys (CF_ACCOUNT_ID & CF_API_TOKEN — 10,000 free neurons/day, no card needed) or POLLINATIONS_API_KEY in Render Environment Variables.'
        );
        creditErr.statusCode = 402;
        throw creditErr;
      }
    }
    throw hfErr;
  }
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

  const extractedMeta = input.userPrompt
    ? parseNaturalJerseyRequest(input.userPrompt, input.previousMeta || {})
    : {
        teamName: input.teamName || 'Cricket Club',
        leagueName: input.leagueName,
        designName: `${input.teamName || 'Cricket Club'} Concept`,
        primaryColour: input.primaryColour || '#0B1B36',
        secondaryColour: input.secondaryColour || '#1E3A8A',
        accentColour: input.accentColour || '#D6A23A',
        sleeveType: input.sleeveType || 'SHORT',
        collarType: input.collarType || 'ROUND_NECK',
        patternType: input.patternType || 'GEOMETRIC',
        playerName: '',
        playerNumber: '',
        isVerifiedTeam: false,
      };
  const prompt = buildJerseyGenerationPrompt(input);
  const sleeveLabel = extractedMeta.sleeveType === 'FULL' ? 'full-sleeve' : 'short-sleeve';
  const collarReadable =
    extractedMeta.collarType === 'POLO'
      ? 'polo collar'
      : extractedMeta.collarType === 'V_NECK'
        ? 'V-neck collar'
        : 'round-neck collar';

  if (!cfg.isConfigured || typeof fetch !== 'function') {
    return {
      success: true,
      aiGenerated: false,
      fallbackReason: 'AI_KEY_NOT_CONFIGURED',
      modelIdentifier: 'innings-studio-concept-preview',
      prompt,
      extractedMeta,
      replyText:
        `Created a ${sleeveLabel}, ${collarReadable} concept preview for ${extractedMeta.teamName}. ` +
        `Add free Cloudflare Workers AI keys (CF_ACCOUNT_ID + CF_API_TOKEN) or HF_API_TOKEN in Render Environment Variables to generate photorealistic FLUX.1 Schnell jersey images.`,
      frontArtworkUrl: null,
      backArtworkUrl: null,
      disclaimer:
        'Live FLUX.1 Schnell generation activates once Cloudflare Workers AI or HuggingFace keys are configured on the server.',
      quota: {
        usedToday: usageBefore.count,
        dailyLimit: cfg.dailyQuota,
        remainingToday: Math.max(0, cfg.dailyQuota - usageBefore.count),
      },
    };
  }

  try {
    const generated = await generateProviderImage({
      cfg,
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
      modelIdentifier: generated.modelUsed || cfg.modelIdentifier,
      prompt,
      extractedMeta,
      replyText:
        `Here is your ${extractedMeta.teamName} ${sleeveLabel} ${collarReadable} jersey concept (` +
        `${extractedMeta.primaryColour} / ${extractedMeta.secondaryColour} with ${extractedMeta.accentColour} trim). ` +
        `Ask me to tweak any colour, pattern, sleeves, or style anytime!`,
      frontArtworkUrl: stored.success ? stored.url : null,
      backArtworkUrl: null,
      disclaimer:
        'Original AI-generated fan-inspired concept. Not official team merchandise.',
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
  parseNaturalJerseyRequest,
  buildJerseyGenerationPrompt,
  generateJerseyArtwork,
};
