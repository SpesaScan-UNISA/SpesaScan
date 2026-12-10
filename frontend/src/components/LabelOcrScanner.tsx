import { useEffect, useState, type ChangeEvent } from "react";
import { analyzeLabelImage, type OcrJobResult } from "../services/ocrService";
import {
  createScanHistoryItem,
  evaluateProductCompatibility,
  type CompatibilityEvaluation,
  type UserDietaryProfile,
} from "../services/userDataService";
import { IngredientsAnalyzer } from "./IngredientsAnalyzer";

export interface OcrExtractedPayload {
  productName?: string;
  ingredientsText: string;
}

interface LabelOcrScannerProps {
  isAuthenticated?: boolean;
  userProfile?: UserDietaryProfile | null;
  acquireIdToken?: () => Promise<string | null>;
  onScanSaved?: () => void;
}

const APIM_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  "https://apim-spesascan-a.azure-api.net/spesascan"
).replace(/\/+$/, "");

const APIM_SUBSCRIPTION_KEY =
  (import.meta.env.VITE_APIM_SUBSCRIPTION_KEY as string | undefined)?.trim() || "";

function getCompatibilityAlertClass(status: CompatibilityEvaluation["status"]): string {
  if (status === "compatible") return "alert success section-divider";
  if (status === "incompatible") return "alert error section-divider";
  if (status === "warning") return "alert warning section-divider";
  return "alert info section-divider";
}

function getCompatibilityTitle(status: CompatibilityEvaluation["status"]): string {
  if (status === "compatible") return "Compatibile con il tuo profilo alimentare";
  if (status === "incompatible") return "Non compatibile con il tuo profilo alimentare";
  if (status === "warning") return "Attenzione: verifica gli ingredienti rilevati";
  return "Profilo alimentare non impostato";
}

export function LabelOcrScanner({
  isAuthenticated = false,
  userProfile = null,
  acquireIdToken,
  onScanSaved,
}: LabelOcrScannerProps) {
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OcrJobResult | null>(null);
  const [compatibility, setCompatibility] = useState<CompatibilityEvaluation | null>(null);
  const [savedToHistoryBanner, setSavedToHistoryBanner] = useState(false);

  const [uploadedPreviewUrl, setUploadedPreviewUrl] = useState<string | null>(null);
  const [offImageFailed, setOffImageFailed] = useState(false);

  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [manualTranslatedText, setManualTranslatedText] = useState<string | null>(null);
  const [manualDetectedLang, setManualDetectedLang] = useState<string | null>(null);
  const [showOriginalText, setShowOriginalText] = useState(false);

  useEffect(() => {
    return () => {
      if (uploadedPreviewUrl) {
        URL.revokeObjectURL(uploadedPreviewUrl);
      }
    };
  }, [uploadedPreviewUrl]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const nextPreview = URL.createObjectURL(file);
    setUploadedPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextPreview;
    });

    setLoading(true);
    setError(null);
    setResult(null);
    setCompatibility(null);
    setSavedToHistoryBanner(false);
    setOffImageFailed(false);
    setTranslationError(null);
    setManualTranslatedText(null);
    setManualDetectedLang(null);
    setShowOriginalText(false);

    try {
      const ocrResult = await analyzeLabelImage(file, setStatusMessage);
      setResult(ocrResult);

      const extracted = ocrResult.extracted;
      const resolvedIngredients = (
        extracted?.ingredientsText ||
        ocrResult.rawText ||
        ""
      ).trim();
      const detectedAllergens = extracted?.allergens || [];
      const detectedProductName =
        extracted?.productName?.trim() ||
        `Etichetta OCR (${new Date().toLocaleDateString("it-IT")})`;

      const evalResult = evaluateProductCompatibility(
        {
          ingredientsText: resolvedIngredients,
          allergens: detectedAllergens,
          additives: [],
        },
        userProfile
      );
      setCompatibility(evalResult);

      if (isAuthenticated && acquireIdToken) {
        try {
          const idToken = await acquireIdToken();
          if (idToken) {
            await createScanHistoryItem(idToken, {
              source: "ocr",
              productName: detectedProductName,
              brand: extracted?.matchedBrand || undefined,
              barcode: extracted?.matchedBarcode || undefined,
              ingredientsText: resolvedIngredients,
              allergensDetected: detectedAllergens,
              additivesDetected: [],
              compatibilityStatus: evalResult.status,
              compatibilityReasons: evalResult.reasons,
            });
            setSavedToHistoryBanner(true);
            onScanSaved?.();
          }
        } catch {
          // Non bloccare la visualizzazione OCR se il salvataggio nello storico fallisce
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto durante l'OCR.");
    } finally {
      setLoading(false);
      setStatusMessage("");
      event.target.value = "";
    }
  };

  const handleManualTranslate = async () => {
    if (!result) return;
    const sourceText = (
      result.originalRawText ||
      result.extracted?.ingredientsText ||
      result.rawText ||
      ""
    ).trim();
    if (!sourceText) return;

    setTranslating(true);
    setTranslationError(null);

    try {
      const response = await fetch(`${APIM_BASE_URL}/translate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(APIM_SUBSCRIPTION_KEY
            ? { "Ocp-Apim-Subscription-Key": APIM_SUBSCRIPTION_KEY }
            : {}),
        },
        body: JSON.stringify({ text: sourceText, to: "it" }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(
          errData.error || `Errore Azure AI Translator (HTTP ${response.status})`
        );
      }

      const data = (await response.json()) as {
        detectedLanguage?: string;
        translatedText?: string;
      };

      const translated = (data.translatedText || sourceText).trim();
      setManualTranslatedText(translated);
      setManualDetectedLang(data.detectedLanguage || result.detectedLanguage || "auto");
      setShowOriginalText(false);

      const updatedEval = evaluateProductCompatibility(
        {
          ingredientsText: translated,
          allergens: result.extracted?.allergens || [],
          additives: [],
        },
        userProfile
      );
      setCompatibility(updatedEval);
    } catch (err) {
      setTranslationError(
        err instanceof Error ? err.message : "Impossibile tradurre il testo con Azure AI."
      );
    } finally {
      setTranslating(false);
    }
  };

  const extracted = result?.extracted;
  const nutritionEntries = Object.entries(extracted?.nutritionFacts || {});

  const baseItalianIngredients = (
    manualTranslatedText ||
    extracted?.ingredientsText ||
    result?.rawText ||
    ""
  ).trim();

  const displayedIngredients =
    showOriginalText && result?.originalRawText
      ? result.originalRawText
      : baseItalianIngredients;

  const isTranslatedActive = Boolean(result?.isTranslated || manualTranslatedText);
  const effectiveDetectedLang = (
    manualDetectedLang ||
    result?.detectedLanguage ||
    ""
  ).toUpperCase();

  const offImageUrl = extracted?.productImageUrl || null;
  const useOffImage = Boolean(offImageUrl && !offImageFailed);
  const activePhotoUrl = useOffImage ? offImageUrl : uploadedPreviewUrl;

  return (
    <>
      <section className="card">
        <div className="card-header">
          <span className="card-eyebrow">AZURE AI DOCUMENT INTELLIGENCE + TRANSLATOR</span>
          <h2 className="card-title">Analisi Etichetta da Foto (OCR)</h2>
          <p className="card-subtitle">
            Non trovi il codice a barre? Scatta o carica una foto degli ingredienti e della tabella
            nutrizionale: il testo viene estratto, tradotto in italiano con Azure AI Translator e
            analizzato automaticamente.
          </p>
        </div>

        <div className="action-row">
          <label className="btn btn-primary" aria-disabled={loading}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            {loading ? "Analisi OCR in corso..." : "Scatta o carica foto etichetta"}
            <input
              type="file"
              accept="image/jpeg,image/png,.jpg,.jpeg,.png"
              capture="environment"
              onChange={handleFileChange}
              disabled={loading}
              hidden
            />
          </label>

          <span className="action-hint">
            Formati accettati: <strong>JPG / JPEG, PNG</strong> (max 4 MB)
          </span>
        </div>

        {loading && (
          <div className="alert info section-divider" role="status">
            <span className="alert-icon" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </span>
            <div>
              <span className="alert-title">Elaborazione immagine in corso</span>
              <p className="alert-body">
                {statusMessage || "Caricamento, lettura OCR e traduzione tramite Azure AI..."}
              </p>
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="alert error section-divider" role="alert">
            <span className="alert-icon" aria-hidden="true">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </span>
            <div>
              <span className="alert-title">Errore scansione OCR</span>
              <p className="alert-body">{error}</p>
            </div>
          </div>
        )}

        {!loading && result && (
          <div className="section-divider">
            <div className="result-header">
              {activePhotoUrl && (
                <div className="product-img-frame">
                  <img
                    src={activePhotoUrl}
                    alt={extracted?.productName || "Foto prodotto"}
                    className="product-img"
                    referrerPolicy="no-referrer"
                    onError={() => {
                      if (useOffImage) {
                        setOffImageFailed(true);
                      }
                    }}
                  />
                </div>
              )}

              <div className="result-meta">
                <div className="meta-top">
                  <span className="tag-badge success">Scansione OCR completata</span>
                  {extracted?.matchedBarcode && (
                    <span className="barcode-tag">EAN: {extracted.matchedBarcode}</span>
                  )}
                  <span className="source-tag">
                    {useOffImage ? "Foto da Open Food Facts" : "Foto etichetta caricata"}
                  </span>
                  {isTranslatedActive && effectiveDetectedLang && (
                    <span className="tag-badge info">
                      Azure AI Translator ({effectiveDetectedLang} &rarr; IT)
                    </span>
                  )}
                  {savedToHistoryBanner && (
                    <span className="tag-badge neutral">Salvato nello storico</span>
                  )}
                </div>

                {extracted?.productName && <h3>{extracted.productName}</h3>}
                {extracted?.matchedBrand && (
                  <p className="brand-name">{extracted.matchedBrand}</p>
                )}

                <div className="action-row" style={{ marginTop: "0.65rem" }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleManualTranslate}
                    disabled={translating || !baseItalianIngredients}
                  >
                    {translating
                      ? "Traduzione Azure AI in corso..."
                      : isTranslatedActive
                      ? "Ritraduci in italiano (Azure AI)"
                      : "Traduci in italiano (Azure AI)"}
                  </button>

                  {result.originalRawText &&
                    result.originalRawText !== baseItalianIngredients && (
                      <button
                        type="button"
                        className="btn btn-tertiary"
                        onClick={() => setShowOriginalText((prev) => !prev)}
                      >
                        {showOriginalText ? "Mostra testo in italiano" : "Mostra testo originale"}
                      </button>
                    )}
                </div>

                {translationError && (
                  <p className="action-hint" style={{ color: "#D9534F", marginTop: "0.4rem" }}>
                    {translationError}
                  </p>
                )}

                {compatibility && compatibility.reasons.length > 0 && (
                  <div className={getCompatibilityAlertClass(compatibility.status)} role="status">
                    <div>
                      <span className="alert-title">
                        {getCompatibilityTitle(compatibility.status)}
                      </span>
                      <p className="alert-body">{compatibility.reasons.join(" • ")}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="details-grid section-divider">
              <div className="detail-section">
                <h4>Allergeni rilevati ({extracted?.allergens?.length || 0})</h4>
                <div className="badge-list">
                  {extracted?.allergens && extracted.allergens.length > 0 ? (
                    extracted.allergens.map((allergen) => (
                      <span key={allergen} className="tag-badge allergen">
                        {allergen}
                      </span>
                    ))
                  ) : (
                    <span className="tag-badge safe">Nessun allergene segnalato</span>
                  )}
                </div>
              </div>

              <div className="detail-section">
                <h4>
                  {showOriginalText
                    ? "Testo originale estratto dall'etichetta"
                    : "Ingredienti e testo estratto (IT)"}
                </h4>
                <p className="ingredients-text">
                  {displayedIngredients ||
                    "Nessun testo ingredienti leggibile rilevato dall'immagine."}
                </p>
              </div>

              {nutritionEntries.length > 0 && (
                <div className="detail-section">
                  <h4>Valori nutrizionali rilevati</h4>
                  <div className="badge-list">
                    {nutritionEntries.map(([key, value]) => (
                      <span key={key} className="tag-badge info">
                        {key}: {value}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {!loading && result && (
        <IngredientsAnalyzer
          initialProductName={extracted?.productName || "Prodotto da etichetta OCR"}
          initialIngredientsText={baseItalianIngredients}
          autoAnalyze={true}
        />
      )}
    </>
  );
}
