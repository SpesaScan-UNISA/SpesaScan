import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { translateTextsToItalian } from "../utils/translator";

const MAX_TOTAL_CHARS = 10000;
const LANG_CODE_REGEX = /^[a-z]{2,3}(?:-[a-zA-Z]{2,4})?$/;

export async function translateText(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  if (!process.env.AZURE_TRANSLATOR_KEY) {
    context.error("Missing AZURE_TRANSLATOR_KEY configuration.");
    return { status: 500, jsonBody: { error: "Translator service not configured." } };
  }

  let body: { text?: unknown; texts?: unknown; to?: unknown };
  try {
    body = (await request.json()) as { text?: unknown; texts?: unknown; to?: unknown };
  } catch {
    return { status: 400, jsonBody: { error: "Invalid JSON payload." } };
  }

  const targetLang =
    typeof body.to === "string" && LANG_CODE_REGEX.test(body.to.trim())
      ? body.to.trim()
      : "it";

  let inputs: string[] = [];
  if (Array.isArray(body.texts)) {
    inputs = body.texts.filter((item): item is string => typeof item === "string");
  } else if (typeof body.text === "string") {
    inputs = [body.text];
  }

  if (inputs.length === 0 || inputs.every((t) => t.trim().length === 0)) {
    return { status: 400, jsonBody: { error: "Provide a non-empty 'text' or 'texts' field." } };
  }

  const totalChars = inputs.reduce((sum, t) => sum + t.length, 0);
  if (totalChars > MAX_TOTAL_CHARS) {
    return {
      status: 413,
      jsonBody: { error: `Text exceeds maximum allowed length (${MAX_TOTAL_CHARS} chars).` },
    };
  }

  try {
    const result = await translateTextsToItalian(inputs, targetLang);
    return {
      status: 200,
      jsonBody: {
        detectedLanguage: result.detectedLanguage,
        confidence: result.confidence,
        targetLanguage: targetLang,
        isTranslated: result.isTranslated,
        translatedText: result.translatedTexts[0] || "",
        translatedTexts: result.translatedTexts,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Translation failed.";
    context.error(`Translation error: ${message}`);
    return { status: 502, jsonBody: { error: "Failed to translate text with Azure AI Translator." } };
  }
}

app.http("translateText", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "translate",
  handler: translateText,
});
