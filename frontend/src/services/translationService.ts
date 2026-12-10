export interface TranslationResponse {
  detectedLanguage: string;
  confidence: number;
  targetLanguage: string;
  isTranslated: boolean;
  translatedText: string;
  translatedTexts: string[];
}

const APIM_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'https://apim-spesascan-a.azure-api.net/spesascan'
).replace(/\/+$/, '');

const APIM_SUBSCRIPTION_KEY =
  (import.meta.env.VITE_APIM_SUBSCRIPTION_KEY as string | undefined)?.trim() || '';

export async function translateTextToItalian(
  text: string,
  targetLanguage = 'it'
): Promise<TranslationResponse> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error('Nessun testo disponibile da tradurre.');
  }

  if (!APIM_SUBSCRIPTION_KEY) {
    throw new Error('Configurazione mancante: VITE_APIM_SUBSCRIPTION_KEY non impostata.');
  }

  const response = await fetch(`${APIM_BASE_URL}/translate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Ocp-Apim-Subscription-Key': APIM_SUBSCRIPTION_KEY,
    },
    body: JSON.stringify({
      text: cleanText,
      to: targetLanguage,
    }),
  });

  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Errore traduzione Azure AI (${response.status})`);
  }

  return (await response.json()) as TranslationResponse;
}
