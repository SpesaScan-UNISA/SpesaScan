import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";

interface UserPreferences {
  vegan?: boolean;
  vegetarian?: boolean;
  glutenFree?: boolean;
  allergies?: string[];
}

interface AnalyzeRequestBody {
  productName?: string;
  ingredientsText?: string;
  userPreferences?: UserPreferences;
}

interface AdditiveSearchDoc {
  id: string;
  code: string;
  name_it: string;
  name_en: string;
  aliases?: string[];
  category: string;
  eu_status: string;
  adi_mg_kg_bw: string;
  dietary_flags?: string[];
  description_it: string;
  efsa_notes: string;
  source_ref: string;
}

interface SearchApiResponse {
  value?: AdditiveSearchDoc[];
}

interface OpenAIChatResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCandidateTerms(ingredientsText: string): {
  eCodes: string[];
  searchQuery: string;
} {
  const eCodeMatches = ingredientsText.match(/\bE\s?-?\d{3,4}[a-z]?\b/gi) || [];
  const eCodes = Array.from(
    new Set(
      eCodeMatches.map((m) =>
        m.replace(/\s|-/g, "").replace(/^e/i, "E").toLowerCase()
      )
    )
  );

  const tokens = ingredientsText
    .split(/[,;:()[\]\n]+/)
    .map((part) => part.replace(/\b\d+([.,]\d+)?\s*%/g, "").trim())
    .filter((part) => part.length >= 3 && part.length <= 60)
    .slice(0, 25);

  const combinedTerms = Array.from(new Set([...eCodes, ...tokens]));
  const searchQuery = combinedTerms.join(" ").slice(0, 500) || ingredientsText.slice(0, 300);

  return { eCodes, searchQuery };
}

function verifyAdditiveMatch(doc: AdditiveSearchDoc, normalizedIngredients: string): boolean {
  const codePattern = new RegExp(`\\b${doc.code.toLowerCase()}\\b`, "i");
  if (codePattern.test(normalizedIngredients)) {
    return true;
  }

  const candidates = [doc.name_it, doc.name_en, ...(doc.aliases || [])]
    .map(normalizeText)
    .filter((term) => term.length >= 4);

  return candidates.some((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "i");
    return regex.test(normalizedIngredients);
  });
}

async function retrieveAdditivesFromSearch(
  ingredientsText: string,
  searchEndpoint: string,
  searchQueryKey: string,
  indexName: string
): Promise<AdditiveSearchDoc[]> {
  const { searchQuery } = extractCandidateTerms(ingredientsText);
  const cleanEndpoint = searchEndpoint.replace(/\/+$/, "");
  const url = `${cleanEndpoint}/indexes/${indexName}/docs/search?api-version=2024-07-01`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": searchQueryKey,
    },
    body: JSON.stringify({
      search: searchQuery,
      top: 12,
      select:
        "id,code,name_it,name_en,aliases,category,eu_status,adi_mg_kg_bw,dietary_flags,description_it,efsa_notes,source_ref",
    }),
  });

  if (!response.ok) {
    const errorDetail = await response.text();
    throw new Error(`Azure AI Search error (${response.status}): ${errorDetail}`);
  }

  const data = (await response.json()) as SearchApiResponse;
  const normalizedIngredients = normalizeText(ingredientsText);

  return (data.value || []).filter((doc) =>
    verifyAdditiveMatch(doc, normalizedIngredients)
  );
}

export async function analyzeIngredients(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  let body: AnalyzeRequestBody;
  try {
    body = ((await request.json()) as AnalyzeRequestBody) || {};
  } catch {
    return {
      status: 400,
      jsonBody: { error: "Request body must be valid JSON." },
    };
  }

  const ingredientsText = (body.ingredientsText || "").trim();
  const productName = (body.productName || "Prodotto alimentare").trim();
  const userPreferences: UserPreferences = body.userPreferences || {};

  if (!ingredientsText) {
    return {
      status: 400,
      jsonBody: { error: "Field 'ingredientsText' is required and cannot be empty." },
    };
  }

  if (ingredientsText.length > 5000) {
    return {
      status: 400,
      jsonBody: { error: "Field 'ingredientsText' exceeds maximum allowed length (5000 chars)." },
    };
  }

  const searchEndpoint = process.env.AZURE_SEARCH_ENDPOINT;
  const searchQueryKey = process.env.AZURE_SEARCH_QUERY_KEY;
  const indexName = process.env.AZURE_SEARCH_INDEX_NAME || "additives-index";
  const openAiEndpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const openAiApiKey = process.env.AZURE_OPENAI_API_KEY;
  const openAiDeployment = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4.1-mini";

  if (!searchEndpoint || !searchQueryKey || !openAiEndpoint || !openAiApiKey) {
    context.error("Missing required Azure AI Search or Azure OpenAI environment variables.");
    return {
      status: 500,
      jsonBody: { error: "AI analysis service is not configured on the server." },
    };
  }

  try {
    const matchedAdditives = await retrieveAdditivesFromSearch(
      ingredientsText,
      searchEndpoint,
      searchQueryKey,
      indexName
    );

    const systemPrompt = `Sei l'assistente esperto di sicurezza alimentare e normativa europea di SpesaScan.
Analizza l'elenco ingredienti fornito dall'utente e rispondi ESCLUSIVAMENTE con un oggetto JSON valido (senza markdown né testo extra) con questa struttura esatta:
{
  "summary": "Sintesi chiara in italiano (max 3 frasi) su profilo nutrizionale/ingredienti, additivi rilevati ed eventuali criticità.",
  "overallRiskLevel": "basso" | "moderato" | "attenzione",
  "allergensDetected": ["elenco allergeni UE Reg. 1169/2011 individuati nel testo"],
  "dietaryCompatibility": {
    "vegan": true | false | null,
    "vegetarian": true | false | null,
    "glutenFree": true | false | null,
    "warnings": ["eventuali avvisi specifici rispetto alle preferenze o allergie dell'utente"]
  },
  "additivesAnalysis": [
    {
      "code": "codice E (es. E330)",
      "name": "nome additivo in italiano",
      "category": "categoria funzionale",
      "euStatus": "stato autorizzativo UE",
      "adi": "Dose Giornaliera Ammissibile EFSA",
      "riskBadge": "sicuro" | "attenzione" | "vietato",
      "explanation": "spiegazione sintetica basata sui documenti EFSA/UE",
      "sourceRef": "riferimento normativo ufficiale"
    }
  ],
  "ingredientsBreakdown": [
    {
      "name": "nome ingrediente principale",
      "role": "ruolo nell'alimento (es. base, dolcificante, grasso, emulsionante, aroma)"
    }
  ]
}

REGOLE RIGOROSE DI GROUNDING:
1. Per gli additivi presenti nel CONTESTO RAG UE/EFSA fornito, usa SOLO i dati ufficiali del contesto (eu_status, adi_mg_kg_bw, efsa_notes, source_ref). Non inventare MAI valori ADI o riferimenti normativi.
2. Se un additivo ha eu_status "Vietato nell'UE" (es. E171), imposta riskBadge su "vietato" e overallRiskLevel su "attenzione".
3. Se ci sono allergeni dichiarati dall'utente presenti negli ingredienti (o derivati come lecitina di soia o solfiti E220), segnalalo chiaramente in dietaryCompatibility.warnings e imposta overallRiskLevel su "attenzione".
4. Se un additivo E-xxx compaia negli ingredienti ma NON sia nel CONTESTO RAG, segnalalo con sourceRef "Non presente nella Knowledge Base EFSA locale — verifica Reg. (CE) 1333/2008" senza inventare l'ADI.`;

    const userPrompt = JSON.stringify({
      productName,
      ingredientsText,
      userPreferences,
      ragContextEuEfsa: matchedAdditives,
    });

    const cleanOpenAiEndpoint = openAiEndpoint.replace(/\/+$/, "");
    const openAiUrl = `${cleanOpenAiEndpoint}/openai/deployments/${openAiDeployment}/chat/completions?api-version=2024-10-21`;

    const aiResponse = await fetch(openAiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-key": openAiApiKey,
      },
      body: JSON.stringify({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.1,
        max_tokens: 1400,
        response_format: { type: "json_object" },
      }),
    });

    if (!aiResponse.ok) {
      const errBody = await aiResponse.text();
      throw new Error(`Azure OpenAI error (${aiResponse.status}): ${errBody}`);
    }

    const aiData = (await aiResponse.json()) as OpenAIChatResponse;
    const rawContent = aiData.choices?.[0]?.message?.content;

    if (!rawContent) {
      throw new Error("Empty completion returned by Azure OpenAI.");
    }

    const parsedAnalysis = JSON.parse(rawContent);

    return {
      status: 200,
      jsonBody: {
        productName,
        ragSourcesCount: matchedAdditives.length,
        analysis: parsedAnalysis,
      },
    };
  } catch (err) {
    context.error("Error during RAG ingredient analysis:", err);
    return {
      status: 502,
      jsonBody: {
        error: "Failed to complete AI ingredient and additive analysis.",
      },
    };
  }
}

app.http("analyzeIngredients", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "ingredients/analyze",
  handler: analyzeIngredients,
});
