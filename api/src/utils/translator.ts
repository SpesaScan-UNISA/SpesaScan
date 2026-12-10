export interface TranslationBatchResult {
  detectedLanguage: string;
  confidence: number;
  isTranslated: boolean;
  translatedTexts: string[];
}

interface TranslatorApiItem {
  detectedLanguage?: {
    language?: string;
    score?: number;
  };
  translations?: Array<{
    text?: string;
    to?: string;
  }>;
}

export async function translateTextsToItalian(
  texts: string[],
  targetLang = "it"
): Promise<TranslationBatchResult> {
  const endpoint = (
    process.env.AZURE_TRANSLATOR_ENDPOINT || "https://api.cognitive.microsofttranslator.com/"
  ).replace(/\/+$/, "");
  const region = process.env.AZURE_TRANSLATOR_REGION || "italynorth";
  const key = process.env.AZURE_TRANSLATOR_KEY;

  if (!key) {
    throw new Error("Missing AZURE_TRANSLATOR_KEY environment variable.");
  }

  const sanitized = texts.map((t) => (typeof t === "string" ? t : ""));
  const nonEmptyIndices = sanitized
    .map((t, idx) => (t.trim().length > 0 ? idx : -1))
    .filter((idx) => idx >= 0);

  if (nonEmptyIndices.length === 0) {
    return {
      detectedLanguage: targetLang,
      confidence: 1,
      isTranslated: false,
      translatedTexts: sanitized,
    };
  }

  const requestBody = nonEmptyIndices.map((idx) => ({ Text: sanitized[idx] }));
  const url = `${endpoint}/translate?api-version=3.0&to=${encodeURIComponent(targetLang)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Ocp-Apim-Subscription-Region": region,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Azure AI Translator failed (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as TranslatorApiItem[];
  const detectedLanguage = data[0]?.detectedLanguage?.language || targetLang;
  const confidence = data[0]?.detectedLanguage?.score ?? 1;
  const isTranslated = detectedLanguage.toLowerCase() !== targetLang.toLowerCase();

  const translatedTexts = [...sanitized];
  nonEmptyIndices.forEach((originalIdx, batchIdx) => {
    const translated = data[batchIdx]?.translations?.[0]?.text;
    if (translated && isTranslated) {
      translatedTexts[originalIdx] = translated;
    }
  });

  return {
    detectedLanguage,
    confidence,
    isTranslated,
    translatedTexts,
  };
}
