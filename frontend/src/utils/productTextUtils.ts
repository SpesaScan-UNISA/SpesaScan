export const ALLERGEN_TRANSLATIONS_IT: Record<string, string> = {
  gluten: 'Glutine',
  glutine: 'Glutine',
  wheat: 'Frumento (grano)',
  ble: 'Frumento (grano)',
  'blé': 'Frumento (grano)',
  rye: 'Segale',
  seigle: 'Segale',
  barley: 'Orzo',
  orge: 'Orzo',
  oats: 'Avena',
  avoine: 'Avena',
  spelt: 'Farro',
  'épeautre': 'Farro',
  kamut: 'Grano khorasan (Kamut)',
  crustaceans: 'Crostacei',
  crustacean: 'Crostacei',
  'crustacés': 'Crostacei',
  eggs: 'Uova',
  egg: 'Uova',
  'œufs': 'Uova',
  oeufs: 'Uova',
  fish: 'Pesce',
  fishes: 'Pesce',
  poisson: 'Pesce',
  poissons: 'Pesce',
  peanuts: 'Arachidi',
  peanut: 'Arachidi',
  arachides: 'Arachidi',
  arachide: 'Arachidi',
  soybeans: 'Soia',
  soybean: 'Soia',
  soy: 'Soia',
  soya: 'Soia',
  soja: 'Soia',
  milk: 'Latte',
  lait: 'Latte',
  lactose: 'Lattosio',
  nuts: 'Frutta a guscio',
  'tree nuts': 'Frutta a guscio',
  'fruits à coque': 'Frutta a guscio',
  almonds: 'Mandorle',
  almond: 'Mandorle',
  amandes: 'Mandorle',
  hazelnuts: 'Nocciole',
  hazelnut: 'Nocciole',
  noisettes: 'Nocciole',
  walnuts: 'Noci',
  walnut: 'Noci',
  noix: 'Noci',
  cashews: 'Anacardi',
  cashew: 'Anacardi',
  'noix de cajou': 'Anacardi',
  'pecan nuts': 'Noci di pecan',
  pecans: 'Noci di pecan',
  'noix de pécan': 'Noci di pecan',
  'brazil nuts': 'Noci del Brasile',
  'noix du brésil': 'Noci del Brasile',
  'pistachio nuts': 'Pistacchi',
  pistachios: 'Pistacchi',
  pistache: 'Pistacchi',
  'macadamia nuts': 'Noci di macadamia',
  'noix de macadamia': 'Noci di macadamia',
  celery: 'Sedano',
  'céleri': 'Sedano',
  mustard: 'Senape',
  moutarde: 'Senape',
  'sesame seeds': 'Semi di sesamo',
  sesame: 'Semi di sesamo',
  'graines de sésame': 'Semi di sesamo',
  'sulphur dioxide and sulphites': 'Anidride solforosa e solfiti',
  'sulfur dioxide and sulfites': 'Anidride solforosa e solfiti',
  sulphites: 'Solfiti',
  sulfites: 'Solfiti',
  'anhydride sulfureux et sulfites': 'Anidride solforosa e solfiti',
  lupin: 'Lupini',
  lupins: 'Lupini',
  molluscs: 'Molluschi',
  mollusks: 'Molluschi',
  mollusques: 'Molluschi',
};

export function translateAllergensToItalian(raw: string[] | string | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  const translated = items
    .map((item) => item.trim().replace(/^[a-z]{2}:/i, '').replace(/[-_]+/g, ' ').trim())
    .filter((item) => Boolean(item) && item.toLowerCase() !== 'none')
    .map((item) => {
      const key = item.toLowerCase();
      return ALLERGEN_TRANSLATIONS_IT[key] ?? item.charAt(0).toUpperCase() + item.slice(1);
    });

  return Array.from(new Set(translated));
}

export function cleanAdditiveList(raw: string[] | string | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  const cleaned = items
    .map((item) => item.trim().replace(/^[a-z]{2}:/i, '').replace(/[-_]+/g, ' ').trim().toUpperCase())
    .filter(Boolean);

  return Array.from(new Set(cleaned));
}

export function formatIngredientsText(raw: string | undefined | null): string {
  if (!raw) return '';

  let text = raw
    // Rimuove i marcatori Open Food Facts attorno agli allergeni (es. _grano_ -> grano)
    .replace(/_([^_]+)_/g, '$1')
    .replace(/_/g, '')
    // Converte doppi apostrofi tipografici grezzi (es. ''0'' -> "0")
    .replace(/''/g, '"')
    // Normalizza spazi multipli e a capo
    .replace(/\s+/g, ' ')
    // Rimuove spazi prima di punteggiatura (es. "addesante :" -> "addesante:")
    .replace(/\s+([,:;.])/g, '$1')
    // Assicura uno spazio dopo i due punti o la virgola quando manca
    .replace(/([,:;])([^\s\d)"'])/g, '$1 $2')
    // Rimuove eventuali virgole o punti e virgola residui a fine frase
    .replace(/[,;:\s]+$/, '')
    .trim();

  if (!text) return '';

  // Prima lettera maiuscola
  text = text.charAt(0).toUpperCase() + text.slice(1);

  if (!/[.!?]$/.test(text)) {
    text += '.';
  }

  return text;
}
