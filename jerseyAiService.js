/* global Buffer */
const fs = require('fs');
const { uploadJerseyAsset, resolveLocalAssetPath } = require('./jerseyStorageService');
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
        : prevMeta.collarType || 'POLO';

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

const SPOKEN_NUMBER_WORDS = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15',
  sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20',
  thirty: '30', forty: '40', fifty: '50', sixty: '60', seventy: '70',
  eighty: '80', ninety: '90', fortyfive: '45', ninetytwo: '92',
  'forty five': '45', 'forty-five': '45', 'thirty three': '33', 'thirty-three': '33',
  'twenty three': '23', 'twenty-three': '23', 'ninety nine': '99', 'ninety-nine': '99',
  'సెవెన్': '7', 'ఏడు': '7', 'పది': '10', 'పద్దెనిమిది': '18', 'నలభై ఐదు': '45',
  'सात': '7', 'दस': '10', 'अठारह': '18', 'पैंतालीस': '45', 'तिरेपन': '53',
  saat: '7', das: '10', atharah: '18', paintalis: '45',
  okati: '1', rendu: '2', moodu: '3', nalugu: '4', aidu: '5', aaru: '6', edu: '7', enimidi: '8', tommidi: '9', padi: '10',
};

function extractSpokenNumber(raw) {
  const digitMatch = /(?:number|no\.?|#|jersey\s+no\.?|నంబర్|నెంబర్|నం\.?|नंबर|संख्या)\s*(\d{1,3})\b/i.exec(raw);
  if (digitMatch) return digitMatch[1];

  const standaloneDigit = /\b(\d{1,2})\b/.exec(raw);
  if (standaloneDigit && !/\b(?:20\d{2}|19\d{2})\b/.test(standaloneDigit[1])) {
    return standaloneDigit[1];
  }

  const lower = String(raw || '').toLowerCase();
  const multiWord = /(?:number|no\.?|నంబర్|నెంబర్|नंबर)\s+([a-z\u0900-\u097F\u0C00-\u0C7F]+(?:\s+[a-z\u0900-\u097F\u0C00-\u0C7F]+)?)/i.exec(raw);
  if (multiWord) {
    const candidate = multiWord[1].trim().toLowerCase();
    if (SPOKEN_NUMBER_WORDS[candidate]) return SPOKEN_NUMBER_WORDS[candidate];
    const singleToken = candidate.split(/\s+/)[0];
    if (SPOKEN_NUMBER_WORDS[singleToken]) return SPOKEN_NUMBER_WORDS[singleToken];
  }

  for (const [word, digits] of Object.entries(SPOKEN_NUMBER_WORDS)) {
    if (lower.includes(`number ${word}`) || lower.includes(`no ${word}`)) {
      return digits;
    }
  }
  return '';
}

function extractPlayerName(raw) {
  const text = String(raw || '').trim();
  const patterns = [
    /(?:player\s*name|back\s*name|name\s*on\s*back|name\s+as|with\s+name)\s*[:\-]?\s*["']?([A-Za-z][A-Za-z.\s]{1,18})["']?/i,
    /(?:పేరు|नाम)\s*[:\-]?\s*["']?([A-Za-z\u0900-\u097F\u0C00-\u0C7F]{2,18})["']?/i,
    /["']([A-Z]{2,16})["']\s+(?:on\s+the\s+back|back|number)/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && m[1]) {
      const cleaned = m[1]
        .replace(/\b(?:and|with|number|no|jersey|on|back|for)\b.*$/i, '')
        .trim();
      if (cleaned.length >= 2 && cleaned.length <= 18) {
        return cleaned.toUpperCase();
      }
    }
  }
  return '';
}

const numVal = extractSpokenNumber(raw);
const playerNumber = numVal || prevMeta.playerNumber || '';
const parsedPlayerName = extractPlayerName(raw) || prevMeta.playerName || '';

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
    playerName: parsedPlayerName,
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

const CLOUDFLARE_FLUX2_MODEL = '@cf/black-forest-labs/flux-2-dev';
const CLOUDFLARE_LUCID_MODEL = '@cf/leonardo/lucid-origin';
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
      ? CLOUDFLARE_FLUX2_MODEL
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
const HEX_COLOUR_NAMES = {
  '#0B1B36': 'midnight navy blue',
  '#0F3460': 'royal blue',
  '#14569B': 'India azure blue',
  '#1E3A8A': 'cobalt blue',
  '#2563EB': 'vibrant electric blue',
  '#0E213C': 'deep navy blue',
  '#102C4E': 'ocean navy',
  '#0C1A32': 'dark navy',
  '#1D3B6C': 'sapphire blue',
  '#F9B400': 'golden yellow',
  '#E59800': 'amber gold',
  '#EAB308': 'bright yellow',
  '#FFD400': 'canary yellow',
  '#D6A23A': 'metallic gold',
  '#D4AF37': 'gold',
  '#C8102E': 'crimson red',
  '#B71C1C': 'deep scarlet red',
  '#E11D48': 'cherry red',
  '#DC2626': 'fiery red',
  '#FF4D00': 'flame orange',
  '#F97316': 'bright orange',
  '#FF6600': 'tangerine orange',
  '#111827': 'matte charcoal black',
  '#0F172A': 'obsidian black',
  '#18181B': 'jet black',
  '#006A4E': 'emerald forest green',
  '#007A4D': 'South Africa emerald green',
  '#15803D': 'kelly green',
  '#3B1E6D': 'royal purple',
  '#4C1D95': 'violet purple',
  '#DB2777': 'magenta pink',
  '#EC4899': 'rose pink',
  '#F4F6F9': 'crisp pure white',
  '#FFFFFF': 'pure white',
  '#CBD5E1': 'platinum silver grey',
  '#94A3B8': 'steel silver',
  '#0D9488': 'deep teal',
  '#06B6D4': 'electric cyan',
  '#5C1222': 'maroon burgundy',
  '#1E7A4C': 'jade green',
  '#126E4D': 'forest green',
  '#D97706': 'rich saffron amber',
};

function hexToColourName(hex) {
  const clean = String(hex || '').trim().toUpperCase();
  if (!clean) return 'navy blue';
  if (HEX_COLOUR_NAMES[clean]) return HEX_COLOUR_NAMES[clean];

  const m = /^#([0-9A-F]{6})$/.exec(clean);
  if (!m) return clean;
  const r = parseInt(m[1].slice(0, 2), 16);
  const g = parseInt(m[1].slice(2, 4), 16);
  const b = parseInt(m[1].slice(4, 6), 16);

  if (r > 220 && g > 220 && b > 220) return 'crisp white';
  if (r < 42 && g < 42 && b < 48) return 'matte black';
  if (r > 190 && g > 140 && b < 80) return 'golden yellow';
  if (r > 190 && g > 75 && b < 70) return 'vibrant orange';
  if (r > 165 && g < 75 && b < 75) return 'crimson red';
  if (g > 130 && r < 90 && b < 110) return 'emerald green';
  if (b > 130 && r < 95 && g < 130) return 'royal blue';
  if (r > 165 && b > 120 && g < 110) return 'magenta pink';
  if (r > 90 && b > 125 && g < 85) return 'royal purple';
  if (b > 130 && g > 120 && r < 85) return 'teal cyan';
  return `${clean} tone`;
}

const CRICKET_SILHOUETTE_ANCHOR =
  'Authentic IPL T20 and ICC ODI professional CRICKET JERSEY SHIRT ONLY (upper-body cricket shirt garment floating cleanly on invisible torso form with empty dark background below the curved shirt hem — strictly NO shorts, NO trousers, NO pants, NO skirts). Cricket apparel details: structured cricket shoulder yoke, breathable underarm micro-mesh gussets, athletic cricket chest sublimation panels, subtle generic cricket club crest (not a football shield). Strictly NOT a football or soccer jersey, no Nike swoosh, no Adidas three stripes.';

const CRICKET_NEGATIVE_PROMPT =
  'football jersey, soccer kit, football shorts, soccer shorts, shorts, pants, trousers, skirt, Nike swoosh, Adidas stripes, Puma logo, soccer ball, European football crest, mannequin head, blurry, watermark, deformed sleeves';

function buildJerseyGenerationPrompt(input = {}) {
  const rawUserPrompt = String(input.userPrompt || '').trim();
  const parsed = rawUserPrompt
    ? parseNaturalJerseyRequest(rawUserPrompt, input.previousMeta || {})
    : {};
  const merged = { ...parsed, ...input };

  const teamLabel = String(merged.teamName || 'Cricket Club').trim();
  const leagueLabel = merged.leagueName ? `(${merged.leagueName} cricket style inspiration)` : '';
  const primary = String(merged.primaryColour || '#0B1B36').trim();
  const secondary = String(merged.secondaryColour || '#1E3A8A').trim();
  const accent = String(merged.accentColour || '#D6A23A').trim();
  const primaryName = hexToColourName(primary);
  const secondaryName = hexToColourName(secondary);
  const accentName = hexToColourName(accent);
  const sleeve = merged.sleeveType === 'FULL' ? 'full-sleeve' : 'short-sleeve';
  const collarMap = {
    POLO: 'classic cricket polo collar with 2-button front placket',
    ROUND_NECK: 'athletic cricket crew-neck ribbed collar',
    V_NECK: 'modern T20 cricket V-neck / mandarin placket collar',
  };
  const collar = collarMap[merged.collarType] || 'classic cricket polo collar with front placket';
  const styleDesc = STYLE_LABELS[merged.stylePreset] || STYLE_LABELS.MODERN;
  const patternDesc = PATTERN_LABELS[merged.patternType] || PATTERN_LABELS.GEOMETRIC;
  const refInstruction =
    input.hasReferenceImage && input.referenceInstruction
      ? `${REFERENCE_MODE_LABELS[input.referenceInstruction] || REFERENCE_MODE_LABELS.CUSTOM_INSPIRED}.`
      : '';
  const customNote = String(input.designNotes || '').trim().slice(0, 220);

  if (rawUserPrompt) {
    const hasNonLatin = /[^\x20-\x7E]/.test(rawUserPrompt);
    const numClause = merged.playerNumber ? `Back cricket jersey shows crisp large number "${merged.playerNumber}".` : '';
    const nameClause = merged.playerName ? `Upper back displays bold player surname "${merged.playerName}".` : '';
    const refClause = input.hasReferenceImage
      ? 'Adapt and elevate the design cues, collar style, stripes, and panel blocking from input_image_0 into a clean cricket shirt layout.'
      : '';
    return [
      'Luxury pro ICC/IPL T20 CRICKET JERSEY SHIRT product photography: symmetrically arranged cricket shirt FRONT view on left half and BACK view on right half side-by-side on a dark matte obsidian studio background.',
      hasNonLatin ? '' : `Bespoke creative brief: "${rawUserPrompt.slice(0, 350)}".`,
      `Cricket Identity: ${teamLabel} ${leagueLabel}. ${CRICKET_SILHOUETTE_ANCHOR} Pattern: custom sublimated ${patternDesc}, flat-lock contrast stitching, ribbed sleeve cuff trim. Cut: ${sleeve}, ${collar}. ${nameClause} ${numClause}`,
      `Palette precision: ${primaryName} (${primary}) primary cricket fabric, ${secondaryName} (${secondary}) architectural shoulder/side panelling & sleeves, ${accentName} (${accent}) collar & cuff piping. Studio rim lighting showcasing breathable dry-fit cricket mesh weave.`,
      refClause,
      'Original unique cricket sportswear shirt design, razor-sharp fabric folds, no watermarks, no deformed sleeves, no gibberish text.',
    ]
      .filter(Boolean)
      .join(' ');
  }

  return [
    `Original fan-inspired ICC/IPL T20 CRICKET JERSEY SHIRT studio flat-lay mockup for "${teamLabel}" ${leagueLabel} (shirt top ONLY, no shorts, no football/soccer kit).`,
    `Style: ${styleDesc}. Pattern: ${patternDesc}. Cut: ${sleeve}, ${collar}.`,
    `Colour palette: primary ${primaryName} (${primary}), secondary ${secondaryName} (${secondary}), accent trims ${accentName} (${accent}).`,
    refInstruction,
    customNote ? `Additional direction: ${customNote}.` : '',
    'Professional studio lighting on neutral backdrop, breathable cricket dry-fit mesh weave texture.',
    'Important: NO random text, NO letters, NO jersey numbers, NO football/soccer shorts or crests, NO trademarked brand marks or watermarks on chest or sleeves so custom typography overlays stay clean.',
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
        negative_prompt: CRICKET_NEGATIVE_PROMPT,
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

async function resolveInputImageBuffer(rawImageUrl) {
  const raw = String(rawImageUrl || '').trim();
  if (!raw) return null;

  const dataMatch = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(raw);
  if (dataMatch) {
    const mimeType = dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
    return { buffer: Buffer.from(dataMatch[2], 'base64'), mimeType };
  }

  if (raw.includes('/api/jersey-studio/assets/')) {
    const parts = raw.split('/api/jersey-studio/assets/')[1]?.split('/');
    if (parts && parts.length === 2) {
      const localPath = resolveLocalAssetPath(parts[0], parts[1].split('?')[0]);
      if (localPath && fs.existsSync(localPath)) {
        const lower = localPath.toLowerCase();
        const mimeType = lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';
        return { buffer: fs.readFileSync(localPath), mimeType };
      }
    }
  }

  if (/^https?:\/\//i.test(raw) && typeof fetch === 'function') {
    try {
      const res = await fetch(raw);
      if (res.ok) {
        const ct = String(res.headers?.get?.('content-type') || 'image/jpeg').toLowerCase();
        const arr = await res.arrayBuffer();
        if (arr.byteLength > 0) {
          return {
            buffer: Buffer.from(arr),
            mimeType: ct.includes('png') ? 'image/png' : ct.includes('webp') ? 'image/webp' : 'image/jpeg',
          };
        }
      }
    } catch {
      // non-fatal; proceed without input image
    }
  }
  return null;
}

async function parseCloudflareImageResponse(res, cfModel) {
  const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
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

async function callCloudflareWorkersAi({
  accountId,
  apiToken,
  modelIdentifier,
  prompt,
  referenceImage,
  width = 768,
  height = 768,
  steps,
}) {
  const primaryCf = modelIdentifier?.startsWith('@cf/') ? modelIdentifier : CLOUDFLARE_FLUX2_MODEL;
  const candidateModels = Array.from(
    new Set([primaryCf, CLOUDFLARE_FLUX2_MODEL, CLOUDFLARE_LUCID_MODEL, CLOUDFLARE_FLUX_MODEL])
  );

  let lastErr = null;
  for (let i = 0; i < candidateModels.length; i++) {
    const cfModel = candidateModels[i];
    const hasMore = i < candidateModels.length - 1;
    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${cfModel}`;

    let fetchOpts;
    if (cfModel === CLOUDFLARE_FLUX2_MODEL) {
      if (typeof FormData === 'undefined') {
        continue;
      }
      const form = new FormData();
      form.append('prompt', prompt);
      form.append('steps', String(steps || 18));
      form.append('width', String(width));
      form.append('height', String(height));
      if (referenceImage?.buffer && typeof Blob !== 'undefined') {
        form.append(
          'input_image_0',
          new Blob([referenceImage.buffer], { type: referenceImage.mimeType || 'image/jpeg' }),
          'reference.jpg'
        );
      }
      fetchOpts = {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiToken}` },
        body: form,
      };
    } else if (cfModel === CLOUDFLARE_LUCID_MODEL) {
      fetchOpts = {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt,
          negative_prompt: CRICKET_NEGATIVE_PROMPT,
          guidance: 5.5,
          num_steps: steps || 24,
          width,
          height,
        }),
      };
    } else {
      fetchOpts = {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt,
          steps: 6,
        }),
      };
    }

    try {
      const res = await fetch(endpoint, fetchOpts);
      if (res.status === 429) {
        const err = new Error('Cloudflare Workers AI daily limit reached. Please retry later.');
        err.statusCode = 429;
        lastErr = err;
        if (hasMore) continue;
        throw err;
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const err = new Error(errText || `Cloudflare AI failed with HTTP ${res.status}.`);
        err.statusCode = res.status >= 400 ? res.status : 502;
        lastErr = err;
        if (hasMore) continue;
        throw err;
      }

      return await parseCloudflareImageResponse(res, cfModel);
    } catch (err) {
      lastErr = err;
      if (!hasMore) throw err;
    }
  }

  throw lastErr || new Error('Cloudflare AI generation failed.');
}

async function callPollinationsImage({ apiKey, prompt }) {
  const encodedPrompt = encodeURIComponent(prompt.slice(0, 900));
  const encodedNeg = encodeURIComponent(CRICKET_NEGATIVE_PROMPT);
  const seed = Math.floor(Math.random() * 1000000);
  const url = apiKey
    ? `https://gen.pollinations.ai/image/${encodedPrompt}?model=flux&width=768&height=768&nologo=true&seed=${seed}&negative_prompt=${encodedNeg}`
    : `https://image.pollinations.ai/prompt/${encodedPrompt}?width=768&height=768&nologo=true&seed=${seed}&negative_prompt=${encodedNeg}`;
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

async function generateProviderImage({ cfg, prompt, referenceImage, width = 768, height = 768, steps }) {
  if (cfg.cfAccountId && cfg.cfApiToken && cfg.provider === 'cloudflare') {
    return callCloudflareWorkersAi({
      accountId: cfg.cfAccountId,
      apiToken: cfg.cfApiToken,
      modelIdentifier: cfg.modelIdentifier,
      prompt,
      referenceImage,
      width,
      height,
      steps,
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
          modelIdentifier: CLOUDFLARE_FLUX2_MODEL,
          prompt,
          referenceImage,
          width,
          height,
          steps,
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
    'You are an elite IPL and ICC CRICKET jersey creative director inside Innings.',
    'The user may write or speak in English, Telugu (Telugu script or Tenglish), Hindi (Devanagari or Hinglish), or mixed languages.',
    'Transform their request into an original, designer-grade CRICKET JERSEY SHIRT ONLY (upper-body cricket shirt only — NEVER a football/soccer jersey, NEVER shorts or trousers, NEVER Nike/Adidas swooshes) with authentic cricket details: IPL/T20/ODI style polo or athletic mandarin cricket collar with front placket, raglan/shoulder yokes, underarm micro-mesh gussets, bold cricket chest/side sublimation artwork, and flat-lock contrast seams.',
    'Default collarType to "POLO" unless the user explicitly asks for round-neck or V-neck.',
    'Always preserve unchanged design attributes from previousMeta if this is a follow-up modification (like "make it full sleeve" or "change collar to round neck" in any language).',
    'Respond ONLY with a valid JSON object (no markdown fences) having these exact keys:',
    '{"detectedLanguage":"en|te|hi","teamName":"string","leagueName":"string","primaryColour":"#RRGGBB","secondaryColour":"#RRGGBB","accentColour":"#RRGGBB","sleeveType":"SHORT|FULL","collarType":"POLO|ROUND_NECK|V_NECK","patternType":"GEOMETRIC|STRIPES|GRADIENT|LIGHTNING|MINIMAL|RETRO|ABSTRACT","playerName":"string","playerNumber":"string","englishFluxPrompt":"detailed English product photography prompt for an IPL/ICC CRICKET JERSEY SHIRT ONLY (never football kit, no shorts, no Nike/Adidas logos) showing symmetrical FRONT view on left and BACK view on right","replyText":"natural concise confirmation in detectedLanguage (Telugu script if te, Devanagari Hindi if hi, English if en)"}',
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
        max_tokens: 520,
        temperature: 0.35,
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

    const colorDirective = [
      `${hexToColourName(extractedMeta.primaryColour)} (${extractedMeta.primaryColour}) primary`,
      `${hexToColourName(extractedMeta.secondaryColour)} (${extractedMeta.secondaryColour}) secondary`,
      `${hexToColourName(extractedMeta.accentColour)} (${extractedMeta.accentColour}) accent trim`,
    ].join(', ');
    const nameNumDirective = [
      extractedMeta.playerName ? `upper back name "${extractedMeta.playerName}"` : '',
      extractedMeta.playerNumber ? `large back number "${extractedMeta.playerNumber}"` : '',
    ]
      .filter(Boolean)
      .join(' and ');

    const rawFlux = String(parsed.englishFluxPrompt || '').trim();
    const cleanFlux =
      rawFlux && !/[\u0C00-\u0C7F\u0900-\u097F]/.test(rawFlux)
        ? `${rawFlux} ${CRICKET_SILHOUETTE_ANCHOR} Exact palette: ${colorDirective}. ${nameNumDirective ? `Show ${nameNumDirective}.` : ''} Symmetrical studio product photograph showing cricket shirt FRONT view on left and BACK view on right side-by-side on clean dark obsidian background, breathable dry-fit cricket mesh weave, no watermarks.`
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
    const referenceImage = input.referenceImageUrl
      ? await resolveInputImageBuffer(input.referenceImageUrl)
      : null;

    const generated = await generateProviderImage({
      cfg,
      prompt,
      referenceImage,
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

/**
 * Generates matching Right-Side (90°) and Left-Side (270°) profile studio views conditioned
 * directly on the generated Front|Back jersey image (`input_image_0`) for an exact 4-angle 360° turnaround.
 */
async function generateJersey360Views({ userId, designId, imageUrl, meta }) {
  const cfg = getAiConfig();
  if (!cfg.isConfigured || typeof fetch !== 'function') {
    return {
      success: false,
      statusCode: 503,
      error: 'AI 360° turnaround requires Cloudflare Workers AI or image provider keys on the server.',
    };
  }

  const cleanImageUrl = String(imageUrl || '').trim();
  if (!cleanImageUrl) {
    return {
      success: false,
      statusCode: 400,
      error: 'Source jersey imageUrl is required to generate 360° side angles.',
    };
  }

  const primaryName = hexToColourName(meta?.primaryColour || '#0B1B36');
  const secondaryName = hexToColourName(meta?.secondaryColour || '#1E3A8A');
  const accentName = hexToColourName(meta?.accentColour || '#D6A23A');
  const sleeveLabel = meta?.sleeveType === 'FULL' ? 'full-sleeve' : 'short-sleeve';
  const collarLabel =
    meta?.collarType === 'POLO'
      ? 'polo collar'
      : meta?.collarType === 'V_NECK'
        ? 'V-neck collar'
        : 'round-neck collar';

  const sidePrompt = [
    'Studio product photography 360-degree side turnaround of the EXACT SAME IPL/ICC T20 CRICKET JERSEY SHIRT TOP ONLY shown in input_image_0 (strictly upper-body cricket shirt only, NO shorts, NO trousers, NOT a football/soccer jersey), against the exact same dark matte obsidian studio background.',
    'Symmetrical dual-side layout: left half shows the clean RIGHT-SIDE 90-degree profile view (showing the cricket shoulder yoke seam, sleeve cuff piping, breathable side mesh gusset, and curved cricket shirt hem), and right half shows the clean LEFT-SIDE 270-degree profile view (showing the left shoulder, sleeve cuff, and underarm cricket mesh panel).',
    `Preserve exact ${sleeveLabel} cricket cut, ${collarLabel}, ${primaryName} / ${secondaryName} / ${accentName} colours, sublimated cricket patterns, and fabric micro-mesh weave from input_image_0 seamlessly. No football shorts, no brand swooshes, no watermarks, no random distortion.`,
  ].join(' ');

  try {
    const referenceImage = await resolveInputImageBuffer(cleanImageUrl);
    const generated = await generateProviderImage({
      cfg,
      prompt: sidePrompt,
      referenceImage,
      width: 768,
      height: 768,
      steps: 14,
    });

    const stored = await uploadJerseyAsset({
      userId,
      designId: `${designId || `jd-${Date.now()}`}-side360`,
      assetKind: 'back-ai',
      rawBuffer: generated.buffer,
      mimeType: generated.mimeType,
    });

    if (!stored.success || !stored.url) {
      return {
        success: false,
        statusCode: 502,
        error: stored.error || 'Could not store 360° side turnaround artwork.',
      };
    }

    return {
      success: true,
      sideArtworkUrl: stored.url,
      modelUsed: generated.modelUsed || cfg.modelIdentifier,
      modelIdentifier: generated.modelUsed || cfg.modelIdentifier,
    };
  } catch (err) {
    return {
      success: false,
      statusCode: err?.statusCode || 502,
      error: err?.message || 'Could not generate 360° side views right now.',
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
          initial_prompt:
            'Innings Cricket Jersey Studio: CSK, RCB, MI, India, GT, KKR, SRH, RR, DC, PBKS, LSG, Australia, yellow, blue, red, black, gold, polo collar, V-neck, round neck, full sleeve, short sleeve, stripes, lightning, gradient, జెర్సీ, రంగు, ఫుల్ స్లీవ్, నంబర్, जर्सी, रंग, कॉलर, नंबर.',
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
  CLOUDFLARE_FLUX2_MODEL,
  CLOUDFLARE_LUCID_MODEL,
  CLOUDFLARE_FLUX_MODEL,
  getAiConfig,
  detectPromptLanguage,
  parseNaturalJerseyRequest,
  buildJerseyGenerationPrompt,
  generateJerseyArtwork,
  generateJersey360Views,
  transcribeJerseyVoiceAudio,
};
