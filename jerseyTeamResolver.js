/**
 * Cricket Team Recognition & Identity Resolver
 * Covers International, IPL, WPL, PSL, BBL, CPL & domestic teams.
 * Never invents official team colours or logos for unknown/custom clubs.
 */

const CRICKET_TEAM_CATALOG = [
  // International
  { id: 'intl-ind', name: 'India', shortName: 'IND', league: 'International', country: 'India', aliases: ['team india', 'men in blue', 'bcci'], primaryColour: '#1D4ED8', secondaryColour: '#0F172A', accentColour: '#F97316', styleHint: 'royal blue with vibrant saffron and sky accents' },
  { id: 'intl-aus', name: 'Australia', shortName: 'AUS', league: 'International', country: 'Australia', aliases: ['aussies', 'baggy green'], primaryColour: '#EAB308', secondaryColour: '#15803D', accentColour: '#FFFFFF', styleHint: 'canary gold with bottle green trim' },
  { id: 'intl-eng', name: 'England', shortName: 'ENG', league: 'International', country: 'England', aliases: ['three lions'], primaryColour: '#DC2626', secondaryColour: '#1E3A8A', accentColour: '#FFFFFF', styleHint: 'crimson red and deep navy' },
  { id: 'intl-nz', name: 'New Zealand', shortName: 'NZ', league: 'International', country: 'New Zealand', aliases: ['black caps', 'blackcaps', 'kiwis'], primaryColour: '#111827', secondaryColour: '#374151', accentColour: '#2DD4BF', styleHint: 'obsidian black with fern teal and silver trim' },
  { id: 'intl-sa', name: 'South Africa', shortName: 'SA', league: 'International', country: 'South Africa', aliases: ['proteas', 'rsa'], primaryColour: '#15803D', secondaryColour: '#FACC15', accentColour: '#FFFFFF', styleHint: 'protea emerald green with gold stripes' },
  { id: 'intl-pak', name: 'Pakistan', shortName: 'PAK', league: 'International', country: 'Pakistan', aliases: ['green shirts', 'shaheens'], primaryColour: '#166534', secondaryColour: '#84CC16', accentColour: '#FFFFFF', styleHint: 'deep forest green with lime star geometric accents' },
  { id: 'intl-sl', name: 'Sri Lanka', shortName: 'SL', league: 'International', country: 'Sri Lanka', aliases: ['lions'], primaryColour: '#1E3A8A', secondaryColour: '#F59E0B', accentColour: '#60A5FA', styleHint: 'cobalt blue with lion gold patterns' },
  { id: 'intl-ban', name: 'Bangladesh', shortName: 'BAN', league: 'International', country: 'Bangladesh', aliases: ['tigers'], primaryColour: '#15803D', secondaryColour: '#DC2626', accentColour: '#FFFFFF', styleHint: 'emerald green with crimson chest accent' },
  { id: 'intl-afg', name: 'Afghanistan', shortName: 'AFG', league: 'International', country: 'Afghanistan', aliases: ['blue tigers'], primaryColour: '#1D4ED8', secondaryColour: '#DC2626', accentColour: '#FACC15', styleHint: 'azure blue with red and gold trim' },
  { id: 'intl-wi', name: 'West Indies', shortName: 'WI', league: 'International', country: 'West Indies', aliases: ['windies'], primaryColour: '#7F1D1D', secondaryColour: '#FBBF24', accentColour: '#FFFFFF', styleHint: 'deep maroon with Caribbean gold highlights' },
  { id: 'intl-ire', name: 'Ireland', shortName: 'IRE', league: 'International', country: 'Ireland', aliases: [], primaryColour: '#16A34A', secondaryColour: '#0F172A', accentColour: '#FFFFFF', styleHint: 'shamrock green and slate navy' },
  { id: 'intl-sco', name: 'Scotland', shortName: 'SCO', league: 'International', country: 'Scotland', aliases: [], primaryColour: '#1E1B4B', secondaryColour: '#7C3AED', accentColour: '#FFFFFF', styleHint: 'deep indigo with thistle tartan accents' },
  { id: 'intl-ned', name: 'Netherlands', shortName: 'NED', league: 'International', country: 'Netherlands', aliases: ['dutch', 'oranje'], primaryColour: '#EA580C', secondaryColour: '#0F172A', accentColour: '#FFFFFF', styleHint: 'bright Dutch orange with dark navy trim' },
  { id: 'intl-zim', name: 'Zimbabwe', shortName: 'ZIM', league: 'International', country: 'Zimbabwe', aliases: ['chevrons'], primaryColour: '#B91C1C', secondaryColour: '#EAB308', accentColour: '#111827', styleHint: 'crimson red with yellow chevron accents' },
  { id: 'intl-nep', name: 'Nepal', shortName: 'NEP', league: 'International', country: 'Nepal', aliases: ['rhinos'], primaryColour: '#1D4ED8', secondaryColour: '#DC2626', accentColour: '#FFFFFF', styleHint: 'royal blue with Himalayan crimson' },

  // IPL Franchises
  { id: 'ipl-csk', name: 'Chennai Super Kings', shortName: 'CSK', league: 'IPL', country: 'India', aliases: ['chennai', 'super kings', 'whistle podu'], primaryColour: '#FACC15', secondaryColour: '#1E3A8A', accentColour: '#EA580C', styleHint: 'iconic golden yellow with royal navy shoulders' },
  { id: 'ipl-mi', name: 'Mumbai Indians', shortName: 'MI', league: 'IPL', country: 'India', aliases: ['mumbai', 'paltan'], primaryColour: '#004BA0', secondaryColour: '#0B1B36', accentColour: '#D6A23A', styleHint: 'cobalt marine blue with gold trim' },
  { id: 'ipl-rcb', name: 'Royal Challengers Bengaluru', shortName: 'RCB', league: 'IPL', country: 'India', aliases: ['rcb', 'royal challengers', 'bangalore', 'bengaluru'], primaryColour: '#B91C1C', secondaryColour: '#111827', accentColour: '#D6A23A', styleHint: 'crimson red and jet black with gold accents' },
  { id: 'ipl-gt', name: 'Gujarat Titans', shortName: 'GT', league: 'IPL', country: 'India', aliases: ['gujarat', 'titans'], primaryColour: '#1B2133', secondaryColour: '#0F172A', accentColour: '#C6A355', styleHint: 'midnight navy with champagne gold lightning trim' },
  { id: 'ipl-rr', name: 'Rajasthan Royals', shortName: 'RR', league: 'IPL', country: 'India', aliases: ['rajasthan', 'royals'], primaryColour: '#DB2777', secondaryColour: '#1E3A8A', accentColour: '#FFFFFF', styleHint: 'vivid pink and royal blue regal trim' },
  { id: 'ipl-kkr', name: 'Kolkata Knight Riders', shortName: 'KKR', league: 'IPL', country: 'India', aliases: ['kolkata', 'knight riders'], primaryColour: '#3B0764', secondaryColour: '#1E1B4B', accentColour: '#D6A23A', styleHint: 'deep imperial purple with metallic gold trim' },
  { id: 'ipl-srh', name: 'Sunrisers Hyderabad', shortName: 'SRH', league: 'IPL', country: 'India', aliases: ['sunrisers', 'hyderabad'], primaryColour: '#EA580C', secondaryColour: '#111827', accentColour: '#FACC15', styleHint: 'fiery sunrise orange and black flames' },
  { id: 'ipl-dc', name: 'Delhi Capitals', shortName: 'DC', league: 'IPL', country: 'India', aliases: ['delhi', 'capitals'], primaryColour: '#1D4ED8', secondaryColour: '#DC2626', accentColour: '#FFFFFF', styleHint: 'electric blue and tiger red' },
  { id: 'ipl-pbks', name: 'Punjab Kings', shortName: 'PBKS', league: 'IPL', country: 'India', aliases: ['punjab', 'kings xi'], primaryColour: '#DC2626', secondaryColour: '#E5E7EB', accentColour: '#D6A23A', styleHint: 'scarlet red with silver and gold accents' },
  { id: 'ipl-lsg', name: 'Lucknow Super Giants', shortName: 'LSG', league: 'IPL', country: 'India', aliases: ['lucknow', 'super giants'], primaryColour: '#0F172A', secondaryColour: '#1D4ED8', accentColour: '#EA580C', styleHint: 'deep slate blue with azure and orange highlights' },

  // WPL Franchises
  { id: 'wpl-mi', name: 'Mumbai Indians Women', shortName: 'MI-W', league: 'WPL', country: 'India', aliases: ['mumbai indians wpl', 'mi women'], primaryColour: '#004BA0', secondaryColour: '#D6A23A', accentColour: '#F97316', styleHint: 'royal blue with vibrant coral gold accent' },
  { id: 'wpl-rcb', name: 'Royal Challengers Bengaluru Women', shortName: 'RCB-W', league: 'WPL', country: 'India', aliases: ['rcb women', 'rcb wpl'], primaryColour: '#B91C1C', secondaryColour: '#0F172A', accentColour: '#D6A23A', styleHint: 'crimson red, charcoal black, and gold crest trim' },
  { id: 'wpl-dc', name: 'Delhi Capitals Women', shortName: 'DC-W', league: 'WPL', country: 'India', aliases: ['dc women', 'delhi women'], primaryColour: '#1D4ED8', secondaryColour: '#DC2626', accentColour: '#FBBF24', styleHint: 'capital blue with bold crimson streak' },
  { id: 'wpl-gg', name: 'Gujarat Giants', shortName: 'GG', league: 'WPL', country: 'India', aliases: ['gujarat giants'], primaryColour: '#EA580C', secondaryColour: '#FACC15', accentColour: '#111827', styleHint: 'burnt orange and amber gold' },
  { id: 'wpl-upw', name: 'UP Warriorz', shortName: 'UPW', league: 'WPL', country: 'India', aliases: ['up warriorz', 'warriorz'], primaryColour: '#6D28D9', secondaryColour: '#FACC15', accentColour: '#FFFFFF', styleHint: 'regal violet with golden yellow lightning' },

  // PSL
  { id: 'psl-lq', name: 'Lahore Qalandars', shortName: 'LQ', league: 'PSL', country: 'Pakistan', aliases: ['qalandars', 'lahore'], primaryColour: '#15803D', secondaryColour: '#111827', accentColour: '#84CC16', styleHint: 'vivid green and charcoal stripes' },
  { id: 'psl-kk', name: 'Karachi Kings', shortName: 'KK', league: 'PSL', country: 'Pakistan', aliases: ['karachi'], primaryColour: '#1D4ED8', secondaryColour: '#DC2626', accentColour: '#D6A23A', styleHint: 'royal blue and red with gold collar' },
  { id: 'psl-iu', name: 'Islamabad United', shortName: 'IU', league: 'PSL', country: 'Pakistan', aliases: ['islamabad'], primaryColour: '#B91C1C', secondaryColour: '#F97316', accentColour: '#FACC15', styleHint: 'scarlet red and saffron orange' },
  { id: 'psl-pz', name: 'Peshawar Zalmi', shortName: 'PZ', league: 'PSL', country: 'Pakistan', aliases: ['zalmi', 'peshawar'], primaryColour: '#EAB308', secondaryColour: '#111827', accentColour: '#FFFFFF', styleHint: 'bright yellow and midnight black' },
  { id: 'psl-ms', name: 'Multan Sultans', shortName: 'MS', league: 'PSL', country: 'Pakistan', aliases: ['sultans', 'multan'], primaryColour: '#0F766E', secondaryColour: '#15803D', accentColour: '#FACC15', styleHint: 'emerald turquoise with gold accents' },
  { id: 'psl-qg', name: 'Quetta Gladiators', shortName: 'QG', league: 'PSL', country: 'Pakistan', aliases: ['gladiators', 'quetta'], primaryColour: '#581C87', secondaryColour: '#1E1B4B', accentColour: '#FACC15', styleHint: 'imperial purple with gold armor pattern' },

  // BBL
  { id: 'bbl-ss', name: 'Sydney Sixers', shortName: 'SIX', league: 'BBL', country: 'Australia', aliases: ['sixers'], primaryColour: '#EC4899', secondaryColour: '#111827', accentColour: '#FFFFFF', styleHint: 'magenta pink with sleek black shoulders' },
  { id: 'bbl-ps', name: 'Perth Scorchers', shortName: 'SCO', league: 'BBL', country: 'Australia', aliases: ['scorchers', 'perth'], primaryColour: '#EA580C', secondaryColour: '#111827', accentColour: '#FACC15', styleHint: 'flame orange and carbon black' },
  { id: 'bbl-ms', name: 'Melbourne Stars', shortName: 'STA', league: 'BBL', country: 'Australia', aliases: ['stars'], primaryColour: '#16A34A', secondaryColour: '#052E16', accentColour: '#FFFFFF', styleHint: 'emerald green with dark forest pattern' },
  { id: 'bbl-mr', name: 'Melbourne Renegades', shortName: 'REN', league: 'BBL', country: 'Australia', aliases: ['renegades'], primaryColour: '#DC2626', secondaryColour: '#111827', accentColour: '#FFFFFF', styleHint: 'crimson red and matte black' },
  { id: 'bbl-bh', name: 'Brisbane Heat', shortName: 'HEA', league: 'BBL', country: 'Australia', aliases: ['heat', 'brisbane'], primaryColour: '#0284C7', secondaryColour: '#0C4A6E', accentColour: '#FFFFFF', styleHint: 'electric teal-blue with icy white trim' },
  { id: 'bbl-as', name: 'Adelaide Strikers', shortName: 'STR', league: 'BBL', country: 'Australia', aliases: ['strikers', 'adelaide'], primaryColour: '#0369A1', secondaryColour: '#111827', accentColour: '#38BDF8', styleHint: 'cobalt sky blue with dark navy' },
  { id: 'bbl-hh', name: 'Hobart Hurricanes', shortName: 'HUR', league: 'BBL', country: 'Australia', aliases: ['hurricanes', 'hobart'], primaryColour: '#6D28D9', secondaryColour: '#1E1B4B', accentColour: '#FFFFFF', styleHint: 'hurricane purple with crisp white' },
  { id: 'bbl-st', name: 'Sydney Thunder', shortName: 'THU', league: 'BBL', country: 'Australia', aliases: ['thunder'], primaryColour: '#65A30D', secondaryColour: '#111827', accentColour: '#FFFFFF', styleHint: 'lime thunder green and obsidian black' },

  // CPL
  { id: 'cpl-tkr', name: 'Trinbago Knight Riders', shortName: 'TKR', league: 'CPL', country: 'Trinidad & Tobago', aliases: ['trinbago'], primaryColour: '#B91C1C', secondaryColour: '#111827', accentColour: '#D6A23A', styleHint: 'deep red, black, and gold trim' },
  { id: 'cpl-gaw', name: 'Guyana Amazon Warriors', shortName: 'GAW', league: 'CPL', country: 'Guyana', aliases: ['guyana', 'amazon warriors'], primaryColour: '#15803D', secondaryColour: '#EAB308', accentColour: '#FFFFFF', styleHint: 'Amazon rainforest green with yellow trim' },
  { id: 'cpl-br', name: 'Barbados Royals', shortName: 'BR', league: 'CPL', country: 'Barbados', aliases: ['barbados'], primaryColour: '#DB2777', secondaryColour: '#1E3A8A', accentColour: '#FACC15', styleHint: 'royal pink and Caribbean blue' },
  { id: 'cpl-slk', name: 'St Lucia Kings', shortName: 'SLK', league: 'CPL', country: 'Saint Lucia', aliases: ['st lucia'], primaryColour: '#0284C7', secondaryColour: '#EAB308', accentColour: '#FFFFFF', styleHint: 'cerulean island blue with gold' },

  // Other Domestic & Global Franchises
  { id: 'mlc-tsk', name: 'Texas Super Kings', shortName: 'TSK', league: 'MLC', country: 'USA', aliases: ['texas'], primaryColour: '#FACC15', secondaryColour: '#1E3A8A', accentColour: '#FFFFFF', styleHint: 'golden yellow with lone-star navy' },
  { id: 'sa20-mict', name: 'MI Cape Town', shortName: 'MICT', league: 'SA20', country: 'South Africa', aliases: ['cape town'], primaryColour: '#004BA0', secondaryColour: '#0B1B36', accentColour: '#D6A23A', styleHint: 'ocean blue with gold trim' },
  { id: 'dom-mum', name: 'Mumbai Ranji', shortName: 'MUM', league: 'Ranji Trophy', country: 'India', aliases: ['mumbai domestic', 'mumbai ranji'], primaryColour: '#1D4ED8', secondaryColour: '#0B1B36', accentColour: '#FFFFFF', styleHint: 'classic royal blue and crisp white' },
  { id: 'dom-kar', name: 'Karnataka Ranji', shortName: 'KAR', league: 'Ranji Trophy', country: 'India', aliases: ['karnataka'], primaryColour: '#B91C1C', secondaryColour: '#EAB308', accentColour: '#FFFFFF', styleHint: 'karnataka crimson and yellow' },
];

function normalizeText(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ');
}

function scoreTeamMatch(queryNorm, team) {
  const nameNorm = normalizeText(team.name);
  const shortNorm = normalizeText(team.shortName);
  const aliases = (team.aliases || []).map(normalizeText);

  if (nameNorm === queryNorm || shortNorm === queryNorm) return 100;
  if (aliases.includes(queryNorm)) return 92;
  if (nameNorm.startsWith(queryNorm)) return 80;
  if (nameNorm.includes(queryNorm) || aliases.some((a) => a.includes(queryNorm))) return 65;

  const queryTokens = queryNorm.split(' ').filter((w) => w.length >= 2);
  if (queryTokens.length > 0 && queryTokens.every((t) => nameNorm.includes(t))) {
    return 60;
  }
  return 0;
}

/**
 * Resolves any user-entered cricket team query into:
 * - 'verified': high-confidence single recognized team with palette suggestions
 * - 'ambiguous': multiple matching teams (asks user to select exact league/team)
 * - 'user_team': matches a user-created saved team from innings_teams
 * - 'unverified_custom': club/school/unknown team (no invented official colours or logos)
 */
function resolveCricketTeam(query, userSavedTeams = []) {
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    return {
      status: 'empty',
      query: '',
      candidates: [],
      team: null,
    };
  }

  const queryNorm = normalizeText(cleanQuery);

  // Check user's own saved Innings teams first
  const savedMatches = (Array.isArray(userSavedTeams) ? userSavedTeams : [])
    .filter((t) => t?.name && normalizeText(t.name) === queryNorm)
    .map((t) => ({
      id: t.id,
      name: t.name,
      shortName: t.name.slice(0, 4).toUpperCase(),
      league: 'My Saved Club / Team',
      country: 'Custom',
      isVerified: false,
      isUserTeam: true,
      logoUrl: t.logoUrl || null,
      primaryColour: null,
      secondaryColour: null,
      accentColour: null,
      styleHint: 'custom club kit',
    }));

  const scored = CRICKET_TEAM_CATALOG.map((team) => ({
    team,
    score: scoreTeamMatch(queryNorm, team),
  }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    if (savedMatches.length > 0) {
      return {
        status: 'user_team',
        query: cleanQuery,
        team: savedMatches[0],
        candidates: savedMatches,
        disclaimer: 'Using your saved Innings team. Choose or customize your own club colours below.',
      };
    }
    return {
      status: 'unverified_custom',
      query: cleanQuery,
      team: {
        id: `custom-${queryNorm.replace(/\s+/g, '-')}`,
        name: cleanQuery,
        shortName: cleanQuery.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() || 'XI',
        league: 'Custom / Local Club',
        country: null,
        isVerified: false,
        isUserTeam: false,
        logoUrl: null,
        primaryColour: null,
        secondaryColour: null,
        accentColour: null,
        styleHint: 'original custom cricket club concept',
      },
      candidates: [],
      disclaimer:
        'Team colours could not be verified as an official league franchise. Pick your own colours or upload a team logo.',
    };
  }

  const topScore = scored[0].score;
  const closeMatches = scored.filter((item) => item.score >= Math.max(60, topScore - 15)).map((i) => ({
    ...i.team,
    isVerified: true,
    isUserTeam: false,
  }));

  // Exact match on a unique full name or short code wins directly
  const exactHits = scored.filter((item) => item.score === 100).map((i) => ({
    ...i.team,
    isVerified: true,
    isUserTeam: false,
  }));

  if (exactHits.length === 1 && savedMatches.length === 0) {
    return {
      status: 'verified',
      query: cleanQuery,
      team: exactHits[0],
      candidates: closeMatches.slice(0, 6),
      disclaimer:
        'Suggested colours reflect the team visual identity. Generated artwork is an original fan-inspired concept, not official merchandise.',
    };
  }

  if (closeMatches.length > 1 || savedMatches.length > 0) {
    const mergedCandidates = [...savedMatches, ...closeMatches].slice(0, 8);
    return {
      status: 'ambiguous',
      query: cleanQuery,
      team: mergedCandidates[0],
      candidates: mergedCandidates,
      disclaimer: 'Multiple matching teams found. Please select the exact team or league you want.',
    };
  }

  return {
    status: 'verified',
    query: cleanQuery,
    team: closeMatches[0],
    candidates: closeMatches,
    disclaimer:
      'Suggested colours reflect the team visual identity. Generated artwork is an original fan-inspired concept, not official merchandise.',
  };
}

function searchCricketTeams(query = '', limit = 12) {
  const clean = normalizeText(query);
  if (!clean) {
    return CRICKET_TEAM_CATALOG.slice(0, limit).map((t) => ({ ...t, isVerified: true }));
  }
  return CRICKET_TEAM_CATALOG.map((team) => ({ team, score: scoreTeamMatch(clean, team) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => ({ ...entry.team, isVerified: true }));
}

module.exports = {
  CRICKET_TEAM_CATALOG,
  resolveCricketTeam,
  searchCricketTeams,
};
