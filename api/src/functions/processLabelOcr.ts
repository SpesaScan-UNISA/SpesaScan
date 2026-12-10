import { app, EventGridEvent, InvocationContext } from "@azure/functions";
import { BlobServiceClient } from "@azure/storage-blob";
import { translateTextsToItalian } from "../utils/translator";

interface ExtractedLabelData {
  productName: string | null;
  ingredientsText: string | null;
  allergens: string[];
  nutritionFacts: Record<string, string>;
}

const COMMON_ALLERGENS = [
  "glutine",
  "frumento",
  "grano",
  "orzo",
  "segale",
  "avena",
  "crostacei",
  "uova",
  "pesce",
  "arachidi",
  "soia",
  "latte",
  "lattosio",
  "frutta a guscio",
  "mandorle",
  "nocciole",
  "noci",
  "pistacchi",
  "sedano",
  "senape",
  "sesamo",
  "anidride solforosa",
  "solfiti",
  "lupini",
  "molluschi",
];

function parseItalianLabelText(rawText: string, lines: string[]): ExtractedLabelData {
  const normalized = rawText.replace(/\r/g, "");

  // 1. Nome prodotto euristico: prima riga significativa non numerica prima di "ingredienti"
  const firstMeaningfulLine =
    lines.find(
      (l) =>
        l.trim().length >= 3 &&
        !/^(ingredienti|valori nutrizionali|dichiarazione nutrizionale|da consumarsi|peso netto|\d+)/i.test(
          l.trim()
        )
    ) || null;

  // 2. Estrazione blocco Ingredienti
  const ingredientsMatch = normalized.match(
    /(?:ingredienti|ingredients)\s*[:\-]?\s*([\s\S]*?)(?=(?:\n\s*(?:valori nutrizionali|dichiarazione nutrizionale|informazioni nutrizionali|energia|conservare|da consumarsi|prodotto da|peso netto|allergeni)\b|$))/i
  );
  const ingredientsText = ingredientsMatch
    ? ingredientsMatch[1].replace(/\n+/g, " ").replace(/\s{2,}/g, " ").trim()
    : null;

  // 3. Rilevamento allergeni presenti nel testo
  const lowerText = normalized.toLowerCase();
  const allergens = Array.from(
    new Set(COMMON_ALLERGENS.filter((allergen) => lowerText.includes(allergen)))
  );

  // 4. Estrazione rapida valori nutrizionali (per 100g / 100ml)
  const nutritionFacts: Record<string, string> = {};
  const nutrientPatterns: Array<[string, RegExp]> = [
    ["Energia", /energia[^\n\d]*(\d+(?:[.,]\d+)?\s*kJ\s*\/?\s*\d+(?:[.,]\d+)?\s*kcal|\d+(?:[.,]\d+)?\s*kcal)/i],
    ["Grassi", /(?:^|\n)\s*grassi\b[^\n\d]*(\d+(?:[.,]\d+)?\s*g)/i],
    ["di cui acidi grassi saturi", /(?:acidi grassi\s+)?saturi\b[^\n\d]*(\d+(?:[.,]\d+)?\s*g)/i],
    ["Carboidrati", /carboidrati\b[^\n\d]*(\d+(?:[.,]\d+)?\s*g)/i],
    ["di cui zuccheri", /zuccheri\b[^\n\d]*(\d+(?:[.,]\d+)?\s*g)/i],
    ["Fibre", /fibre\b[^\n\d]*(\d+(?:[.,]\d+)?\s*g)/i],
    ["Proteine", /proteine\b[^\n\d]*(\d+(?:[.,]\d+)?\s*g)/i],
    ["Sale", /(?:^|\n)\s*sale\b[^\n\d]*(\d+(?:[.,]\d+)?\s*g)/i],
  ];

  for (const [label, regex] of nutrientPatterns) {
    const match = normalized.match(regex);
    if (match?.[1]) {
      nutritionFacts[label] = match[1].trim();
    }
  }

  return {
    productName: firstMeaningfulLine ? firstMeaningfulLine.trim() : null,
    ingredientsText,
    allergens,
    nutritionFacts,
  };
}

async function saveJobState(
  blobServiceClient: BlobServiceClient,
  jobId: string,
  payload: Record<string, unknown>
): Promise<void> {
  const containerClient = blobServiceClient.getContainerClient("ocr-results");
  const jsonString = JSON.stringify(payload);
  await containerClient
    .getBlockBlobClient(`${jobId}.json`)
    .upload(jsonString, Buffer.byteLength(jsonString), {
      blobHTTPHeaders: { blobContentType: "application/json" },
    });
}

export async function processLabelOcr(
  event: EventGridEvent,
  context: InvocationContext
): Promise<void> {
  const connStr = process.env.LABEL_STORAGE_CONNECTION_STRING;
  const diEndpoint = process.env.DOCUMENT_INTELLIGENCE_ENDPOINT;
  const diKey = process.env.DOCUMENT_INTELLIGENCE_KEY;

  if (!connStr || !diEndpoint || !diKey) {
    context.error("Missing required OCR environment variables.");
    return;
  }

  const eventData = (event.data || {}) as { url?: string };
  if (!eventData.url) {
    context.warn("Event Grid event missing data.url");
    return;
  }

  const parsedUrl = new URL(eventData.url);
  const prefix = "/label-uploads/";
  if (!parsedUrl.pathname.startsWith(prefix)) {
    context.log(`Ignoring blob outside label-uploads: ${parsedUrl.pathname}`);
    return;
  }

  const blobName = decodeURIComponent(parsedUrl.pathname.slice(prefix.length));
  const jobId = blobName.replace(/\.[^/.]+$/, "");
  const blobServiceClient = BlobServiceClient.fromConnectionString(connStr);

  try {
    context.log(`Starting OCR processing for jobId=${jobId}, blob=${blobName}`);
    await saveJobState(blobServiceClient, jobId, {
      jobId,
      blobName,
      status: "processing",
      updatedAt: new Date().toISOString(),
    });

    // 1. Scarica l'immagine privata da label-uploads
    const uploadsClient = blobServiceClient.getContainerClient("label-uploads");
    const imageBuffer = await uploadsClient.getBlockBlobClient(blobName).downloadToBuffer();

    // 2. Invia l'immagine a Azure AI Document Intelligence (prebuilt-read)
    const baseEndpoint = diEndpoint.replace(/\/+$/, "");
    const analyzeUrl = `${baseEndpoint}/documentintelligence/documentModels/prebuilt-read:analyze?api-version=2024-11-30`;

    const submitResponse = await fetch(analyzeUrl, {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": diKey,
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(imageBuffer),
    });

    if (!submitResponse.ok) {
      const errText = await submitResponse.text();
      throw new Error(`Document Intelligence submit failed (${submitResponse.status}): ${errText}`);
    }

    const operationLocation = submitResponse.headers.get("operation-location");
    if (!operationLocation) {
      throw new Error("Missing Operation-Location header from Document Intelligence.");
    }

    // 3. Polling asincrono sul risultato dell'analisi OCR
    let analyzeResult: {
      content?: string;
      pages?: Array<{ lines?: Array<{ content?: string }> }>;
    } | null = null;

    for (let attempt = 0; attempt < 25; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const pollResponse = await fetch(operationLocation, {
        headers: { "Ocp-Apim-Subscription-Key": diKey },
      });

      if (!pollResponse.ok) {
        throw new Error(`Document Intelligence poll failed (${pollResponse.status})`);
      }

      const pollData = (await pollResponse.json()) as {
        status?: string;
        error?: { message?: string };
        analyzeResult?: {
          content?: string;
          pages?: Array<{ lines?: Array<{ content?: string }> }>;
        };
      };

      if (pollData.status === "succeeded") {
        analyzeResult = pollData.analyzeResult || {};
        break;
      }

      if (pollData.status === "failed") {
        throw new Error(pollData.error?.message || "Document Intelligence reported analysis failure.");
      }
    }

    if (!analyzeResult) {
      throw new Error("Document Intelligence timed out after 30 seconds.");
    }

    const originalRawText = (analyzeResult.content || "").trim();
    const originalLines =
      analyzeResult.pages?.flatMap((page) =>
        (page.lines || []).map((line) => line.content || "").filter(Boolean)
      ) || [];

    // 4. Rilevamento lingua e traduzione automatica in italiano con Azure AI Translator
    let effectiveRawText = originalRawText;
    let effectiveLines = originalLines;
    let detectedLanguage = "it";
    let detectionConfidence = 1;
    let isTranslated = false;

    if (originalRawText.length > 0 && process.env.AZURE_TRANSLATOR_KEY) {
      try {
        const translation = await translateTextsToItalian(
          [originalRawText, ...originalLines],
          "it"
        );
        detectedLanguage = translation.detectedLanguage;
        detectionConfidence = translation.confidence;
        isTranslated = translation.isTranslated;
        if (translation.isTranslated) {
          effectiveRawText = translation.translatedTexts[0] || originalRawText;
          effectiveLines = translation.translatedTexts.slice(1);
        }
      } catch (trErr) {
        const trMsg = trErr instanceof Error ? trErr.message : "Translation error";
        context.warn(`Translator skipped for jobId=${jobId}: ${trMsg}`);
      }
    }

    const extracted = parseItalianLabelText(effectiveRawText, effectiveLines);

    await saveJobState(blobServiceClient, jobId, {
      jobId,
      blobName,
      status: "completed",
      completedAt: new Date().toISOString(),
      detectedLanguage,
      detectionConfidence,
      isTranslated,
      originalRawText,
      rawText: effectiveRawText,
      lines: effectiveLines,
      extracted,
    });

    context.log(
      `OCR completed for jobId=${jobId} (lang=${detectedLanguage}, translated=${isTranslated})`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown OCR error";
    context.error(`OCR failed for jobId=${jobId}: ${message}`);
    await saveJobState(blobServiceClient, jobId, {
      jobId,
      blobName,
      status: "failed",
      error: message,
      failedAt: new Date().toISOString(),
    });
  }
}

app.eventGrid("processLabelOcr", {
  handler: processLabelOcr,
});
