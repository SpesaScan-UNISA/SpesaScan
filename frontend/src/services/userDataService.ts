export interface UserDietaryProfile {
  id?: string;
  userId?: string;
  email?: string;
  displayName?: string;
  allergies: string[];
  intolerances: string[];
  dietaryPreferences: string[];
  avoidAdditives: string[];
  customNotes: string;
  updatedAt: string | null;
}

export type CompatibilityStatus = 'compatible' | 'warning' | 'incompatible' | 'unknown';
export type ScanSource = 'barcode' | 'ocr' | 'manual';

export interface ScanHistoryItem {
  id: string;
  userId: string;
  source: ScanSource;
  barcode?: string;
  productName: string;
  brand?: string;
  ingredientsText?: string;
  allergensDetected: string[];
  additivesDetected: string[];
  compatibilityStatus: CompatibilityStatus;
  compatibilityReasons: string[];
  scannedAt: string;
}

export interface CompatibilityEvaluation {
  status: CompatibilityStatus;
  reasons: string[];
}

const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'https://apim-spesascan-a.azure-api.net/spesascan'
).replace(/\/+$/, '');

const API_SUBSCRIPTION_KEY =
  (import.meta.env.VITE_APIM_SUBSCRIPTION_KEY as string | undefined)?.trim() || '';

function buildAuthorizedHeaders(idToken: string, includeJsonContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
  };
  if (API_SUBSCRIPTION_KEY) {
    headers['Ocp-Apim-Subscription-Key'] = API_SUBSCRIPTION_KEY;
  }
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: string; message?: string };
    if (data.error) return data.error;
    if (data.message) return data.message;
  } catch {
    // ignora errori di parsing
  }
  return `Errore HTTP ${response.status}`;
}

export async function getUserProfile(idToken: string): Promise<UserDietaryProfile> {
  const response = await fetch(`${API_BASE_URL}/user/profile`, {
    method: 'GET',
    headers: buildAuthorizedHeaders(idToken),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as UserDietaryProfile;
}

export async function saveUserProfile(
  idToken: string,
  profile: Omit<UserDietaryProfile, 'id' | 'userId' | 'email' | 'displayName' | 'updatedAt'>
): Promise<UserDietaryProfile> {
  const response = await fetch(`${API_BASE_URL}/user/profile`, {
    method: 'PUT',
    headers: buildAuthorizedHeaders(idToken, true),
    body: JSON.stringify(profile),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as UserDietaryProfile;
}

export async function getScanHistory(idToken: string, limit = 25): Promise<ScanHistoryItem[]> {
  const response = await fetch(`${API_BASE_URL}/user/scans?limit=${limit}`, {
    method: 'GET',
    headers: buildAuthorizedHeaders(idToken),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  const data = (await response.json()) as { items?: ScanHistoryItem[] };
  return Array.isArray(data.items) ? data.items : [];
}

export async function createScanHistoryItem(
  idToken: string,
  payload: {
    source: ScanSource;
    barcode?: string;
    productName: string;
    brand?: string;
    ingredientsText?: string;
    allergensDetected: string[];
    additivesDetected: string[];
    compatibilityStatus: CompatibilityStatus;
    compatibilityReasons: string[];
  }
): Promise<ScanHistoryItem> {
  const response = await fetch(`${API_BASE_URL}/user/scans`, {
    method: 'POST',
    headers: buildAuthorizedHeaders(idToken, true),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return (await response.json()) as ScanHistoryItem;
}

export function evaluateProductCompatibility(
  params: {
    ingredientsText: string;
    allergens: string[];
    additives: string[];
  },
  profile: UserDietaryProfile | null
): CompatibilityEvaluation {
  if (!profile) {
    return { status: 'unknown', reasons: [] };
  }

  const hasPreferences =
    profile.allergies.length > 0 ||
    profile.intolerances.length > 0 ||
    profile.dietaryPreferences.length > 0 ||
    profile.avoidAdditives.length > 0;

  if (!hasPreferences) {
    return { status: 'unknown', reasons: [] };
  }

  const ingredientsLower = params.ingredientsText.toLowerCase();
  const allergensLower = params.allergens.map((a) => a.toLowerCase());
  const additivesUpper = params.additives.map((a) => a.toUpperCase());

  const incompatibleReasons: string[] = [];
  const warningReasons: string[] = [];

  for (const allergy of profile.allergies) {
    const term = allergy.trim().toLowerCase();
    if (!term) continue;
    const inAllergens = allergensLower.some((a) => a.includes(term) || term.includes(a));
    const inIngredients = ingredientsLower.includes(term);
    if (inAllergens || inIngredients) {
      incompatibleReasons.push(`Allergene rilevato: ${allergy}`);
    }
  }

  for (const intolerance of profile.intolerances) {
    const term = intolerance.trim().toLowerCase();
    if (!term) continue;
    const inAllergens = allergensLower.some((a) => a.includes(term) || term.includes(a));
    const inIngredients = ingredientsLower.includes(term);
    if (inAllergens || inIngredients) {
      incompatibleReasons.push(`Intolleranza rilevata: ${intolerance}`);
    }
  }

  for (const additive of profile.avoidAdditives) {
    const code = additive.trim().toUpperCase();
    if (!code) continue;
    const matched = additivesUpper.some((a) => a.includes(code)) || ingredientsLower.includes(code.toLowerCase());
    if (matched) {
      warningReasons.push(`Additivo da evitare presente: ${code}`);
    }
  }

  for (const pref of profile.dietaryPreferences) {
    const p = pref.toLowerCase();
    if (p.includes('senza glutine') || p.includes('gluten')) {
      if (
        allergensLower.some((a) => a.includes('glutine') || a.includes('frumento') || a.includes('orzo') || a.includes('segale')) ||
        ingredientsLower.includes('glutine') ||
        ingredientsLower.includes('frumento')
      ) {
        incompatibleReasons.push('Non compatibile con dieta Senza glutine');
      }
    }
    if (p.includes('senza lattosio') || p.includes('lattosio')) {
      if (
        allergensLower.some((a) => a.includes('latte') || a.includes('lattosio')) ||
        ingredientsLower.includes('latte') ||
        ingredientsLower.includes('lattosio')
      ) {
        incompatibleReasons.push('Non compatibile con dieta Senza lattosio');
      }
    }
    if (p.includes('vegan')) {
      if (
        allergensLower.some((a) => ['latte', 'uova', 'pesce', 'crostacei', 'molluschi'].some((k) => a.includes(k))) ||
        ['latte', 'uova', 'miele', 'burro', 'strutto', 'gelatina'].some((k) => ingredientsLower.includes(k))
      ) {
        warningReasons.push('Possibili ingredienti di origine animale (verifica dieta Vegana)');
      }
    }
  }

  if (incompatibleReasons.length > 0) {
    return {
      status: 'incompatible',
      reasons: Array.from(new Set([...incompatibleReasons, ...warningReasons])),
    };
  }

  if (warningReasons.length > 0) {
    return {
      status: 'warning',
      reasons: Array.from(new Set(warningReasons)),
    };
  }

  if (!params.ingredientsText && params.allergens.length === 0) {
    return {
      status: 'unknown',
      reasons: ['Ingredienti non dichiarati: impossibile confermare la piena compatibilità.'],
    };
  }

  return {
    status: 'compatible',
    reasons: ['Nessun allergene, intolleranza o additivo sconsigliato rilevato rispetto al tuo profilo.'],
  };
}
