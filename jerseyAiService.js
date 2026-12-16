/* global Buffer */
const { uploadJerseyAsset } = require('./jerseyStorageService');
const { CRICKET_TEAM_CATALOG } = require('./jerseyTeamResolver');

const DEFAULT_MODEL = 'black-forest-labs/FLUX.1-schnell';
const DEFAULT_DAILY_QUOTA = 10;

const COLOUR_KEYWORDS = [
  ['royal blue', '#1D4ED8'],
  ['రాయల్ బ్లూ', '#1D4ED8'],
  ['रॉयल ब्लू', '#1D4ED8'],
  ['navy', '#0B1B36'],
  ['నేవీ', '#0B1B36'],
  ['నేవీ బ్లూ', '#0B1B36'],
  ['नेवी', '#0B1B36'],
  ['black', '#111827'],
  ['నలుపు', '#111827'],
  ['నల్ల', '#111827'],
  ['బ్లాక్', '#111827'],
  ['nalupu', '#111827'],
  ['काला', '#111827'],
  ['काले', '#111827'],
  ['काली', '#111827'],
  ['ब्लैक', '#111827'],
  ['kaala', '#111827'],
  ['gold', '#D6A23A'],
  ['golden', '#D6A23A'],
  ['బంగారు', '#D6A23A'],
  ['గోల్డ్', '#D6A23A'],
  ['గోల్డెన్', '#D6A23A'],
  ['bangaaru', '#D6A23A'],
  ['सुनहरा', '#D6A23A'],
  ['सुनहरी', '#D6A23A'],
  ['गोल्ड', '#D6A23A'],
  ['गोल्डन', '#D6A23A'],
  ['yellow', '#FACC15'],
  ['పసుపు', '#FACC15'],
  ['ఎల్లో', '#FACC15'],
  ['pasupu', '#FACC15'],
  ['पीला', '#FACC15'],
  ['पीले', '#FACC15'],
  ['पीली', '#FACC15'],
  ['peela', '#FACC15'],
  ['crimson', '#B91C1C'],
  ['red', '#DC2626'],
  ['ఎరుపు', '#DC2626'],
  ['రెడ్', '#DC2626'],
  ['erupu', '#DC2626'],
  ['लाल', '#DC2626'],
  ['रेड', '#DC2626'],
  ['laal', '#DC2626'],
  ['maroon', '#7F1D1D'],
  ['orange', '#EA580C'],
  ['నారింజ', '#EA580C'],
  ['ఆరెంజ్', '#EA580C'],
  ['नारंगी', '#EA580C'],
  ['ऑरेंज', '#EA580C'],
  ['saffron', '#F97316'],
  ['కాషాయం', '#F97316'],
  ['भगवा', '#F97316'],
  ['केसरी', '#F97316'],
  ['emerald', '#15803D'],
  ['green', '#16A34A'],
  ['ఆకుపచ్చ', '#16A34A'],
  ['పచ్చ', '#16A34A'],
  ['గ్రీన్', '#16A34A'],
  ['akupacha', '#16A34A'],
  ['हरा', '#16A34A'],
  ['हरे', '#16A34A'],
  ['हरी', '#16A34A'],
  ['ग्रीन', '#16A34A'],
  ['neon', '#22C55E'],
  ['నియాన్', '#22C55E'],
  ['नियॉन', '#22C55E'],
  ['teal', '#0F766E'],
  ['sky', '#38BDF8'],
  ['blue', '#1D4ED8'],
  ['నీలం', '#1D4ED8'],
  ['నీలి', '#1D4ED8'],
  ['బ్లూ', '#1D4ED8'],
  ['neelam', '#1D4ED8'],
  ['नीला', '#1D4ED8'],
  ['नीले', '#1D4ED8'],
  ['नीली', '#1D4ED8'],
  ['ब्लू', '#1D4ED8'],
  ['neela', '#1D4ED8'],
  ['purple', '#6D28D9'],
  ['ఊదా', '#6D28D9'],
  ['పర్పుల్', '#6D28D9'],
  ['बैंगनी', '#6D28D9'],
  ['पर्पल', '#6D28D9'],
  ['violet', '#7C3AED'],
  ['pink', '#EC4899'],
  ['గులాబీ', '#EC4899'],
  ['పింక్', '#EC4899'],
  ['गुलाबी', '#EC4899'],
  ['पिंक', '#EC4899'],
  ['white', '#FFFFFF'],
  ['తెలుపు', '#FFFFFF'],
  ['వైట్', '#FFFFFF'],
  ['telupu', '#FFFFFF'],
  ['सफेद', '#FFFFFF'],
  ['सफ़ेद', '#FFFFFF'],
  ['व्हाइट', '#FFFFFF'],
  ['safed', '#FFFFFF'],
  ['silver', '#CBD5E1'],
  ['సిల్వర్', '#CBD5E1'],
  ['सिल्वर', '#CBD5E1'],
  ['grey', '#475569'],
  ['gray', '#475569'],
  ['బూడిద', '#475569'],
  ['గ్రే', '#475569'],
  ['ग्रे', '#475569'],
];

const MULTILINGUAL_TEAM_TOKENS = {
  'intl-india': ['ఇండియా', 'భారత్', 'టీమ్ ఇండియా', 'इंडिया', 'भारत', 'टीम इंडिया', 'bharat'],
  'ipl-rcb': ['ఆర్సీబీ', 'ఆర్‌సీబీ', 'బెంగళూరు', 'రాయల్ ఛాలెంజర్స్', 'आरसीबी', 'बेंगलुरु', 'रॉयल चैलेंजर्स'],
  'ipl-csk': ['చెన్నై', 'సిఎస్కే', 'సీఎస్కే', 'चेन्नई', 'सीएसके'],
  'ipl-mi': ['ముంబై', 'ఎంఐ', 'मुंबई', 'एमआई'],
  'ipl-srh': ['హైదరాబాద్', 'సన్‌రైజర్స్', 'एसआरएच', 'हैदराबाद', 'सनराइजर्स'],
  'ipl-kkr': ['కోల్‌కతా', 'కేకేఆర్', 'कोलकाता', 'केकेआर'],
  'ipl-rr': ['రాజస్థాన్', 'राजस्थान'],
  'ipl-gt': ['గుజరాత్', 'गुजरात'],
  'ipl-dc': ['ఢిల్లీ', 'दिल्ली'],
  'ipl-pbks': ['పంజాబ్', 'पंजाब'],
  'ipl-lsg': ['లక్నో', 'लखनऊ'],
};

function detectPromptLanguage(userPrompt = '', preferredLang = 'en') {
  const raw = String(userPrompt || '').trim();
  if (/[\u0C00-\u0C7F]/.test(raw)) return 'te';
  if (/[\u0900-\u097F]/.test(raw)) return 'hi';

  const lower = raw.toLowerCase();
  if (/(nalupu|pasupu|erupu|neelam|telupu|bangaaru|kaavali|cheyandi|jersy|akupacha)/.test(lower)) {
    return 'te';
  }
  if (/(kaala|peela|laal|neela|safed|hara|sona|chahiye|banao|karo)/.test(lower)) {
    return 'hi';
  }

  return preferredLang === 'te' || preferredLang === 'hi' ? preferredLang : 'en';
}

function parseNaturalJerseyRequest(userPrompt = '', prevMeta = {}) {
  const raw = String(userPrompt || '').trim();
  const lower = raw.toLowerCase();

  // Detect any recognized franchise / national team mentioned in English, Telugu, or Hindi
  let matchedTeam = null;
  for (const team of CRICKET_TEAM_CATALOG) {
    const extraAliases = MULTILINGUAL_TEAM_TOKENS[team.id] || [];
    const names = [team.name, team.shortName, ...(team.aliases || []), ...extraAliases]
      .filter(Boolean)
      .map((n) => n.toLowerCase());
    if (
      names.some((token) => {
        if (token.length <= 3 && /^[a-z0-9]+$/i.test(token)) {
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

  const isFullSleeve =
    lower.includes('full sleeve') ||
    lower.includes('long sleeve') ||
    lower.includes('ఫుల్ స్లీవ్') ||
    lower.includes('పొడవు చేతులు') ||
    lower.includes('फुल स्लीव') ||
    lower.includes('पूरी बाजू');
  const isShortSleeve =
    lower.includes('short sleeve') ||
    lower.includes('half sleeve') ||
    lower.includes('హాఫ్ స్లీవ్') ||
    lower.includes('షార్ట్ స్లీవ్') ||
    lower.includes('हाफ स्लीव') ||
    lower.includes('आधी बाजू');

  const sleeveType = isFullSleeve ? 'FULL' : isShortSleeve ? 'SHORT' : prevMeta.sleeveType || 'SHORT';

  const isPolo =
    lower.includes('polo') ||
    lower.includes('పోలో') ||
    lower.includes('కాలర్') ||
    lower.includes('पोलो') ||
    lower.includes('कॉलर');
  const isVNeck =
    lower.includes('v-neck') ||
    lower.includes('v neck') ||
    lower.includes('వి నెక్') ||
    lower.includes('वी नेक');
  const isRoundNeck =
    lower.includes('round neck') ||
    lower.includes('crew') ||
    lower.includes('రౌండ్ నెక్') ||
    lower.includes('गोल गला') ||
    lower.includes('राउंड नेक');

  const collarType = isPolo
    ? 'POLO'
    : isVNeck
      ? 'V_NECK'
      : isRoundNeck
        ? 'ROUND_NECK'
        : prevMeta.collarType || 'ROUND_NECK';

  const patternType =
    lower.includes('stripe') || lower.includes('గీతలు') || lower.includes('చారలు') || lower.includes('धारियां')
      ? 'STRIPES'
      : lower.includes('lightning') || lower.includes('మెరుపు') || lower.includes('बिजली')
        ? 'LIGHTNING'
        : lower.includes('gradient') || lower.includes('షేడ్') || lower.includes('ग्रेडिएंट')
          ? 'GRADIENT'
          : lower.includes('retro') || lower.includes('క్లాసిక్') || lower.includes('रेट्रो')
            ? 'RETRO'
            : lower.includes('minimal') || lower.includes('సింపుల్') || lower.includes('सिंपल')
              ? 'MINIMAL'
              : lower.includes('abstract')
                ? 'ABSTRACT'
                : lower.includes('geometric') || lower.includes('జామెట్రిక్') || lower.includes('ज्योमेट्रिक')
                  ? 'GEOMETRIC'
                  : prevMeta.patternType || 'GEOMETRIC';

  const numMatch = /(?:number|no\.?|#|నంబర్|నెంబర్|నం\.?|नंबर|संख्या)\s*(\d{1,3})\b/i.exec(raw);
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
    const hasNonLatin = /[^\x20-\x7E]/.test(rawUserPrompt);
    const numClause = merged.playerNumber ? `Back jersey number ${merged.playerNumber}.` : '';
    return [
      `High-resolution studio product photography of a cricket match jersey (front and back view mockup side by side).`,
      hasNonLatin ? '' : `Designed from user description: "${rawUserPrompt.slice(0, 350)}".`,
      `Team inspiration: ${teamLabel} ${leagueLabel}. Pattern: ${patternDesc}. Cut: ${sleeve}, ${collar}. ${numClause}`,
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

function buildLocalizedJerseyReply(lang, meta, isOfflinePreview) {
  const isFull = meta.sleeveType === 'FULL';
  const sleeveMap = {
    en: isFull ? 'full-sleeve' : 'short-sleeve',
    te: isFull ? 'ఫుల్ స్లీవ్' : 'హాఫ్ స్లీవ్',
    hi: isFull ? 'फुल स्लीव' : 'हाफ स्लीव',
  };
  const collarMap = {
    POLO: { en: 'polo collar', te: 'పోలో కాలర్', hi: 'पोलो कॉलर' },
    V_NECK: { en: 'V-neck collar', te: 'వి-నెక్ కాలర్', hi: 'वी-नेक कॉलर' },
    ROUND_NECK: { en: 'round-neck collar', te: 'రౌండ్-నెక్ కాలర్', hi: 'राउंड-नेक कॉलर' },
  };
  const collarObj = collarMap[meta.collarType] || collarMap.ROUND_NECK;
  const sleeveTxt = sleeveMap[lang] || sleeveMap.en;
  const collarTxt = collarObj[lang] || collarObj.en;
  const numTag = meta.playerNumber ? ` (#${meta.playerNumber})` : '';

  if (lang === 'te') {
    if (isOfflinePreview) {
      return `${meta.teamName} కోసం ${sleeveTxt}, ${collarTxt} జెర్సీ ప్రివ్యూ${numTag} సిద్ధమైంది. ప్రత్యక్ష FLUX AI చిత్రాల కోసం సర్వర్ AI కీలను కనెక్ట్ చేయండి.`;
    }
    return `మీ ${meta.teamName}${numTag} ${sleeveTxt} ${collarTxt} జెర్సీ డిజైన్ సిద్ధంగా ఉంది (${meta.primaryColour} / ${meta.secondaryColour}, ${meta.accentColour} ట్రిమ్). ఏదైనా రంగు, స్లీవ్ లేదా ప్యాటర్న్ మార్చాలంటే చెప్పండి!`;
  }

  if (lang === 'hi') {
    if (isOfflinePreview) {
      return `आपके ${meta.teamName} के लिए ${sleeveTxt}, ${collarTxt} जर्सी प्रिव्यू${numTag} तैयार है। लाइव FLUX AI इमेज के लिए सर्वर AI कुंजी सेट करें।`;
    }
    return `आपकी ${meta.teamName}${numTag} ${sleeveTxt} ${collarTxt} जर्सी डिज़ाइन तैयार है (${meta.primaryColour} / ${meta.secondaryColour}, ${meta.accentColour} ट्रिम के साथ)। कोई भी रंग, स्लीव या पैटर्न बदलने के लिए बोलें या लिखें!`;
  }

  if (isOfflinePreview) {
    return (
      `Created a ${sleeveTxt}, ${collarTxt} concept preview for ${meta.teamName}${numTag}. ` +
      `Add free Cloudflare Workers AI keys (CF_ACCOUNT_ID + CF_API_TOKEN) or HF_API_TOKEN in Render Environment Variables to generate photorealistic FLUX.1 Schnell jersey images.`
    );
  }
  return (
    `Here is your ${meta.teamName}${numTag} ${sleeveTxt} ${collarTxt} jersey concept (` +
    `${meta.primaryColour} / ${meta.secondaryColour} with ${meta.accentColour} trim). ` +
    `Ask me to tweak any colour, pattern, sleeves, or style anytime!`
  );
}

function sanitizeHexColour(val, fallback) {
  const str = String(val || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(str) ? str.toUpperCase() : fallback;
}

async function understandJerseyPromptWithAi({
  accountId,
  apiToken,
  userPrompt,
  previousMeta,
  fallbackMeta,
  fallbackLang,
  hasReferenceImage,
}) {
  if (!accountId || !apiToken || !userPrompt || typeof fetch !== 'function') {
    return null;
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/meta/llama-3.1-8b-instruct`;
  const systemMsg = [
    'You are an expert cricket jersey designer AI inside Innings.',
    'The user may write or speak in English, Telugu (Telugu script or Tenglish), Hindi (Devanagari or Hinglish), or mixed languages.',
    'Extract all requested visual details (team inspiration, exact colours & HEX codes, stripes/patterns/motifs, shoulder/collar/cuff accents, sleeve length, collar type, jersey number, player name) and translate them into a detailed English studio photography prompt for FLUX.1 image generation.',
    'Always preserve unchanged design attributes from previousMeta if this is a follow-up modification (like "make it full sleeve" or "change collar to polo" in any language).',
    'Respond ONLY with a valid JSON object (no markdown fences) having these exact keys:',
    '{"detectedLanguage":"en|te|hi","teamName":"string","leagueName":"string","primaryColour":"#RRGGBB","secondaryColour":"#RRGGBB","accentColour":"#RRGGBB","sleeveType":"SHORT|FULL","collarType":"ROUND_NECK|POLO|V_NECK","patternType":"GEOMETRIC|STRIPES|GRADIENT|LIGHTNING|MINIMAL|RETRO|ABSTRACT","playerName":"string","playerNumber":"string","englishFluxPrompt":"detailed English studio photography prompt showing front and back view of the exact cricket match jersey described by the user","replyText":"natural concise confirmation in detectedLanguage (Telugu script if te, Devanagari Hindi if hi, English if en)"}',
  ].join(' ');

  const userMsg = JSON.stringify({
    userRequest: String(userPrompt).slice(0, 600),
    previousDesign: previousMeta || null,
    hasReferenceImage: Boolean(hasReferenceImage),
    fallbackLanguageHint: fallbackLang,
  });

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: systemMsg },
          { role: 'user', content: userMsg },
        ],
        max_tokens: 450,
        temperature: 0.2,
      }),
    });

    if (!res.ok) return null;
    const json = await res.json();
    const rawText = String(json?.result?.response || '').trim();
    const firstBrace = rawText.indexOf('{');
    const lastBrace = rawText.lastIndexOf('}');
    if (firstBrace < 0 || lastBrace <= firstBrace) return null;

    const parsed = JSON.parse(rawText.slice(firstBrace, lastBrace + 1));
    const lang = ['en', 'te', 'hi'].includes(parsed.detectedLanguage)
      ? parsed.detectedLanguage
      : fallbackLang;

    const sleeve = parsed.sleeveType === 'FULL' ? 'FULL' : parsed.sleeveType === 'SHORT' ? 'SHORT' : fallbackMeta.sleeveType;
    const collar = ['ROUND_NECK', 'POLO', 'V_NECK'].includes(parsed.collarType)
      ? parsed.collarType
      : fallbackMeta.collarType;
    const pattern = ['GEOMETRIC', 'STRIPES', 'GRADIENT', 'LIGHTNING', 'MINIMAL', 'RETRO', 'ABSTRACT'].includes(parsed.patternType)
      ? parsed.patternType
      : fallbackMeta.patternType;

    const extractedMeta = {
      teamName: String(parsed.teamName || fallbackMeta.teamName).trim(),
      leagueName: String(parsed.leagueName || fallbackMeta.leagueName || 'Custom Concept').trim(),
      designName: `${String(parsed.teamName || fallbackMeta.teamName).trim()} Concept`,
      primaryColour: sanitizeHexColour(parsed.primaryColour, fallbackMeta.primaryColour),
      secondaryColour: sanitizeHexColour(parsed.secondaryColour, fallbackMeta.secondaryColour),
      accentColour: sanitizeHexColour(parsed.accentColour, fallbackMeta.accentColour),
      sleeveType: sleeve,
      collarType: collar,
      patternType: pattern,
      playerName: String(parsed.playerName ?? fallbackMeta.playerName ?? '').trim().toUpperCase().slice(0, 14),
      playerNumber: String(parsed.playerNumber ?? fallbackMeta.playerNumber ?? '').replace(/\D/g, '').slice(0, 3),
      isVerifiedTeam: fallbackMeta.isVerifiedTeam,
    };

    const rawFlux = String(parsed.englishFluxPrompt || '').trim();
    const cleanFlux =
      rawFlux && !/[\u0C00-\u0C7F\u0900-\u097F]/.test(rawFlux)
        ? `${rawFlux} High-resolution studio product photography (front and back view side by side) on clean dark slate background, breathable dry-fit athletic polyester weave, no watermarks.`
        : null;

    const replyText = String(parsed.replyText || '').trim() || null;
    return {
      language: lang,
      extractedMeta,
      prompt: cleanFlux,
      replyText,
    };
  } catch {
    return null;
  }
}

/**
 * Generates an original jersey artwork asset on the backend, enforces per-user daily quota,
 * and stores any generated bitmap via jerseyStorageService.
 */
async function generateJerseyArtwork({ userId, designId, input, db }) {
  const cfg = getAiConfig();
  const usageBefore = db.getJerseyDailyUsage(userId);
  let responseLang = detectPromptLanguage(input.userPrompt || '', input.language || 'en');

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

  let extractedMeta = input.userPrompt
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
  let prompt = buildJerseyGenerationPrompt(input);
  let aiReplyOverride = null;

  if (cfg.isConfigured && input.userPrompt && cfg.cfAccountId && cfg.cfApiToken) {
    const aiUnderstood = await understandJerseyPromptWithAi({
      accountId: cfg.cfAccountId,
      apiToken: cfg.cfApiToken,
      userPrompt: input.userPrompt,
      previousMeta: input.previousMeta,
      fallbackMeta: extractedMeta,
      fallbackLang: responseLang,
      hasReferenceImage: Boolean(input.hasReferenceImage),
    });
    if (aiUnderstood) {
      responseLang = aiUnderstood.language || responseLang;
      extractedMeta = aiUnderstood.extractedMeta || extractedMeta;
      if (aiUnderstood.prompt) prompt = aiUnderstood.prompt;
      if (aiUnderstood.replyText) aiReplyOverride = aiUnderstood.replyText;
    }
  }

  if (!cfg.isConfigured || typeof fetch !== 'function') {
    return {
      success: true,
      aiGenerated: false,
      fallbackReason: 'AI_KEY_NOT_CONFIGURED',
      modelIdentifier: 'innings-studio-concept-preview',
      prompt,
      extractedMeta,
      language: responseLang,
      replyText: aiReplyOverride || buildLocalizedJerseyReply(responseLang, extractedMeta, true),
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
      language: responseLang,
      replyText: aiReplyOverride || buildLocalizedJerseyReply(responseLang, extractedMeta, false),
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

async function transcribeJerseyVoiceAudio({ audioDataUrl, language }) {
  const cfg = getAiConfig();
  const raw = String(audioDataUrl || '').trim();
  if (!raw) {
    return { success: false, statusCode: 400, error: 'Audio recording is required.' };
  }

  let mimeType = 'audio/mp4';
  let base64 = raw;
  const match = /^data:([^;,]+);base64,(.+)$/i.exec(raw);
  if (match) {
    mimeType = match[1].trim().toLowerCase();
    base64 = match[2].trim();
  }

  if (!base64 || base64.length > 5_500_000) {
    return {
      success: false,
      statusCode: 400,
      error: 'Voice clip is empty or too long. Please keep recordings under 30 seconds.',
    };
  }

  const audioBuffer = Buffer.from(base64, 'base64');
  if (!audioBuffer.length) {
    return { success: false, statusCode: 400, error: 'Could not decode recorded audio.' };
  }

  const langHint = language === 'te' || language === 'hi' || language === 'en' ? language : undefined;

  if (cfg.cfAccountId && cfg.cfApiToken) {
    // Try whisper-large-v3-turbo with base64 JSON. When language === 'auto' or omitted, Whisper auto-detects English, Telugu, or Hindi automatically!
    const turboEndpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.cfAccountId)}/ai/run/@cf/openai/whisper-large-v3-turbo`;
    try {
      const turboRes = await fetch(turboEndpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.cfApiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          audio: base64,
          task: 'transcribe',
          ...(langHint ? { language: langHint } : {}),
        }),
      });
      if (turboRes.ok) {
        const json = await turboRes.json();
        const text = String(json?.result?.text || '').trim();
        if (text) {
          const detectedLanguage = detectPromptLanguage(text, langHint || 'en');
          return {
            success: true,
            text,
            detectedLanguage,
            provider: '@cf/openai/whisper-large-v3-turbo',
          };
        }
      }
    } catch {
      // fall through to binary whisper endpoint below
    }

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.cfAccountId)}/ai/run/@cf/openai/whisper`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.cfApiToken}`,
        'Content-Type': 'application/octet-stream',
      },
      body: audioBuffer,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        success: false,
        statusCode: res.status >= 400 ? res.status : 502,
        error: errText || 'Voice transcription failed.',
      };
    }

    const json = await res.json();
    const text = String(json?.result?.text || '').trim();
    if (!text) {
      return {
        success: false,
        statusCode: 422,
        error: 'Could not hear clear speech. Please speak again closer to the mic.',
      };
    }
    return {
      success: true,
      text,
      detectedLanguage: detectPromptLanguage(text, langHint || 'en'),
      provider: '@cf/openai/whisper',
    };
  }

  if (cfg.apiKey) {
    const endpoint = 'https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3-turbo';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': mimeType,
      },
      body: audioBuffer,
    });
    if (res.ok) {
      const json = await res.json();
      const text = String(json?.text || '').trim();
      if (text) return { success: true, text, provider: 'huggingface-whisper' };
    }
  }

  return {
    success: false,
    statusCode: 503,
    error: 'Voice transcription requires Cloudflare Workers AI or HuggingFace configuration on the server.',
  };
}

module.exports = {
  DEFAULT_MODEL,
  DEFAULT_DAILY_QUOTA,
  getAiConfig,
  detectPromptLanguage,
  parseNaturalJerseyRequest,
  buildJerseyGenerationPrompt,
  generateJerseyArtwork,
  transcribeJerseyVoiceAudio,
};
