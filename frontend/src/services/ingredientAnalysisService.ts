export interface UserDietaryPreferences {
  vegan: boolean;
  vegetarian: boolean;
  glutenFree: boolean;
  allergies: string[];
}

export interface AdditiveAnalysisItem {
  code: string;
  name: string;
  category: string;
  euStatus: string;
  adi: string;
  riskBadge: "sicuro" | "attenzione" | "vietato";
  explanation: string;
  sourceRef: string;
}

export interface IngredientRoleItem {
  name: string;
  role: string;
}

export interface IngredientAnalysisPayload {
  summary: string;
  overallRiskLevel: "basso" | "moderato" | "attenzione";
  allergensDetected: string[];
  dietaryCompatibility: {
    vegan: boolean | null;
    vegetarian: boolean | null;
    glutenFree: boolean | null;
    warnings: string[];
  };
  additivesAnalysis: AdditiveAnalysisItem[];
  ingredientsBreakdown: IngredientRoleItem[];
}

export interface AnalyzeIngredientsResponse {
  productName: string;
  ragSourcesCount: number;
  analysis: IngredientAnalysisPayload;
}

export async function analyzeIngredientsWithRag(params: {
  productName?: string;
  ingredientsText: string;
  userPreferences: UserDietaryPreferences;
}): Promise<AnalyzeIngredientsResponse> {
  const baseUrl = (
    import.meta.env.VITE_API_BASE_URL ||
    "https://apim-spesascan-a.azure-api.net/spesascan"
  ).replace(/\/+$/, "");

  const subscriptionKey = import.meta.env.VITE_APIM_SUBSCRIPTION_KEY || "";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (subscriptionKey) {
    headers["Ocp-Apim-Subscription-Key"] = subscriptionKey;
  }

  const response = await fetch(`${baseUrl}/ingredients/analyze`, {
    method: "POST",
    headers,
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    let message = `Errore HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.error) message = errJson.error;
    } catch {
      // ignora body non JSON
    }
    throw new Error(message);
  }

  return (await response.json()) as AnalyzeIngredientsResponse;
}

export interface CompareProductInputPayload {
  productName: string;
  brand?: string;
  ingredientsText: string;
  allergens: string[];
  additives: string[];
  compatibilityStatus?: string;
}

export interface CompareProductsAiPayload {
  headline: string;
  preferredChoice: "A" | "B" | "pareggio";
  comparisonSummary: string;
  keyDifferences: string[];
  profileNote: string;
}

export interface CompareProductsAiResponse {
  productAName: string;
  productBName: string;
  comparison: CompareProductsAiPayload;
}

export async function compareProductsWithAi(params: {
  productA: CompareProductInputPayload;
  productB: CompareProductInputPayload;
  userPreferences?: {
    allergies?: string[];
    intolerances?: string[];
    dietaryPreferences?: string[];
    avoidAdditives?: string[];
  };
}): Promise<CompareProductsAiResponse> {
  const baseUrl = (
    import.meta.env.VITE_API_BASE_URL ||
    "https://apim-spesascan-a.azure-api.net/spesascan"
  ).replace(/\/+$/, "");

  const subscriptionKey = import.meta.env.VITE_APIM_SUBSCRIPTION_KEY || "";

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (subscriptionKey) {
    headers["Ocp-Apim-Subscription-Key"] = subscriptionKey;
  }

  const response = await fetch(`${baseUrl}/products/compare`, {
    method: "POST",
    headers,
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    let message = `Errore HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson?.error) message = errJson.error;
    } catch {
      // ignora body non JSON
    }
    throw new Error(message);
  }

  return (await response.json()) as CompareProductsAiResponse;
}
