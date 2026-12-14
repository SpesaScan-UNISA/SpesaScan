import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";

interface ProductCompareInput {
  productName?: string;
  brand?: string;
  ingredientsText?: string;
  allergens?: string[];
  additives?: string[];
  compatibilityStatus?: string;
}

interface CompareUserPreferences {
  allergies?: string[];
  intolerances?: string[];
  dietaryPreferences?: string[];
  avoidAdditives?: string[];
}

interface CompareProductsRequestBody {
  productA?: ProductCompareInput;
  productB?: ProductCompareInput;
  userPreferences?: CompareUserPreferences;
}

interface OpenAIChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
}

function sanitizeProduct(raw?: ProductCompareInput) {
  return {
    productName: (raw?.productName || "Prodotto non specificato").trim().slice(0, 160),
    brand: (raw?.brand || "").trim().slice(0, 100),
    ingredientsText: (raw?.ingredientsText || "Ingredienti non disponibili").trim().slice(0, 2500),
    allergens: Array.isArray(raw?.allergens)
      ? raw!.allergens.map((a) => String(a).trim()).filter(Boolean).slice(0, 25)
      : [],
    additives: Array.isArray(raw?.additives)
      ? raw!.additives.map((a) => String(a).trim().toUpperCase()).filter(Boolean).slice(0, 25)
      : [],
    compatibilityStatus: (raw?.compatibilityStatus || "unknown").trim(),
  };
}

export async function compareProducts(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  let body: CompareProductsRequestBody;
  try {
    body = ((await request.json()) as CompareProductsRequestBody) || {};
  } catch {
    return {
      status: 400,
      jsonBody: { error: "Il body della richiesta deve essere un JSON valido." },
    };
  }

  if (!body.productA || !body.productB) {
    return {
      status: 400,
      jsonBody: { error: "Sono richiesti entrambi i prodotti ('productA' e 'productB')." },
    };
  }

  const openAiEndpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim();
  const openAiApiKey = process.env.AZURE_OPENAI_API_KEY?.trim();
  const openAiDeployment = process.env.AZURE_OPENAI_DEPLOYMENT?.trim() || "gpt-4.1-mini";

  if (!openAiEndpoint || !openAiApiKey) {
    context.error("Missing AZURE_OPENAI_ENDPOINT or AZURE_OPENAI_API_KEY in Application Settings.");
    return {
      status: 500,
      jsonBody: { error: "Servizio Azure OpenAI non configurato sul server." },
    };
  }

  const productA = sanitizeProduct(body.productA);
  const productB = sanitizeProduct(body.productB);
  const userPreferences = body.userPreferences || {};

  const systemPrompt = `Sei l'assistente nutrizionale e di sicurezza alimentare di SpesaScan.
Confronta due prodotti alimentari (Prodotto A e Prodotto B) in base a ingredienti, additivi, allergeni e profilo utente.
Rispondi ESCLUSIVAMENTE con un oggetto JSON valido (senza markdown né testo esterno) con questa struttura:
{
  "headline": "Verdetto sintetico in 1 frase (max 120 caratteri)",
  "preferredChoice": "A" | "B" | "pareggio",
  "comparisonSummary": "Commento comparativo chiaro in italiano (max 3-4 frasi) sulla qualità degli ingredienti, presenza di additivi/conservanti, zuccheri o grassi e idoneità generale.",
  "keyDifferences": [
    "Differenza rilevante 1",
    "Differenza rilevante 2"
  ],
  "profileNote": "Osservazione specifica sulla compatibilità con allergie, intolleranze o preferenze dell'utente (oppure nota neutra se il profilo non è impostato)."
}

REGOLE RIGOROSE:
1. Basati SOLO sugli ingredienti, allergeni e additivi forniti nel prompt. Non inventare valori nutrizionali o ingredienti assenti.
2. Se uno dei due prodotti contiene allergeni o ingredienti incompatibili con il profilo utente mentre l'altro è compatibile, segnala chiaramente quest'ultimo come preferibile e spiega il motivo in profileNote.
3. Valuta positivamente liste ingredienti più corte, meno additivi critici (es. nitriti, edulcoranti intensivi, coloranti artificiali) e grassi di migliore qualità.`;

  const userPrompt = JSON.stringify({
    productA,
    productB,
    userPreferences,
  });

  try {
    const cleanEndpoint = openAiEndpoint.replace(/\/+$/, "");
    const url = `${cleanEndpoint}/openai/deployments/${openAiDeployment}/chat/completions?api-version=2024-10-21`;

    const response = await fetch(url, {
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
        temperature: 0.2,
        max_tokens: 700,
        response_format: { type: "json_object" },
      }),
    });

    if (!response.ok) {
      const errDetail = await response.text();
      throw new Error(`Azure OpenAI error (${response.status}): ${errDetail}`);
    }

    const completion = (await response.json()) as OpenAIChatCompletionResponse;
    const rawContent = completion.choices?.[0]?.message?.content;

    if (!rawContent) {
      throw new Error("Risposta vuota da Azure OpenAI.");
    }

    const parsed = JSON.parse(rawContent);

    return {
      status: 200,
      jsonBody: {
        productAName: productA.productName,
        productBName: productB.productName,
        comparison: parsed,
      },
    };
  } catch (err) {
    context.error("Error in compareProducts:", err);
    return {
      status: 502,
      jsonBody: { error: "Impossibile generare il commento comparativo AI." },
    };
  }
}

app.http("compareProducts", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "products/compare",
  handler: compareProducts,
});
