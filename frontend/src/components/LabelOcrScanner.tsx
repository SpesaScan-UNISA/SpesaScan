import { useState, type ChangeEvent } from "react";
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
  const [showAiAnalyzer, setShowAiAnalyzer] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setCompatibility(null);
    setSavedToHistoryBanner(false);
    setShowAiAnalyzer(false);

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
        extracted?.productName?.trim() || `Etichetta OCR (${new Date().toLocaleDateString("it-IT")})`;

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
          // Non bloccare la visualizzazione OCR se il salvataggio storico fallisce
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

  const extracted = result?.extracted;
  const nutritionEntries = Object.entries(extracted?.nutritionFacts || {});
  const resolvedIngredients = (
    extracted?.ingredientsText ||
    result?.rawText ||
    ""
  ).trim();

  return (
    <>
      <section className="card">
        <div className="card-header">
          <span className="card-eyebrow">AZURE AI DOCUMENT INTELLIGENCE + TRANSLATOR</span>
          <h2 className="card-title">Analisi Etichetta da Foto (OCR)</h2>
          <p className="card-subtitle">
            Scatta o carica una foto degli ingredienti e della tabella nutrizionale: anche le
            etichette estere vengono tradotte automaticamente in italiano.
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

        {!loading && result && compatibility && compatibility.status !== "unknown" && (
          <div
            className={`alert section-divider ${
              compatibility.status === "compatible"
                ? "success"
                : compatibility.status === "warning"
                ? "warning"
                : "error"
            }`}
            role="status"
          >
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
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
            </span>
            <div>
              <span className="alert-title">
                {compatibility.status === "compatible"
                  ? "Etichetta compatibile con il tuo profilo alimentare"
                  : compatibility.status === "warning"
                  ? "Attenzione: verifica gli ingredienti per il tuo profilo"
                  : "Allerta: prodotto NON compatibile con il tuo profilo"}
              </span>
              <p className="alert-body">{compatibility.reasons.join(" • ")}</p>
            </div>
          </div>
        )}

        {!loading && result && (
          <div className="section-divider">
            <div className="chip-row">
              <span className="tag-badge success">Scansione OCR completata</span>
              {result.isTranslated && result.detectedLanguage && (
                <span className="tag-badge info">
                  Tradotto automaticamente da {result.detectedLanguage.toUpperCase()} a IT
                </span>
              )}
              {!result.isTranslated && result.detectedLanguage && (
                <span className="tag-badge neutral">
                  Lingua rilevata: {result.detectedLanguage.toUpperCase()}
                </span>
              )}
              {savedToHistoryBanner && (
                <span className="tag-badge success">Salvato nello storico</span>
              )}
            </div>

            <div className="details-grid">
              {extracted?.productName && (
                <div className="detail-section">
                  <h4>Prodotto rilevato</h4>
                  <p className="ingredients-text">{extracted.productName}</p>
                </div>
              )}

              {extracted?.allergens && extracted.allergens.length > 0 && (
                <div className="detail-section">
                  <h4>Allergeni rilevati</h4>
                  <div className="badge-list">
                    {extracted.allergens.map((allergen) => (
                      <span key={allergen} className="tag-badge allergen">
                        {allergen}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {extracted?.ingredientsText && (
                <div className="detail-section">
                  <h4>Ingredienti estratti</h4>
                  <p className="ingredients-text">{extracted.ingredientsText}</p>
                </div>
              )}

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

            {resolvedIngredients && (
              <div className="action-row section-divider">
                <button
                  type="button"
                  className={showAiAnalyzer ? "btn btn-tertiary" : "btn btn-primary"}
                  onClick={() => setShowAiAnalyzer((prev) => !prev)}
                >
                  {showAiAnalyzer
                    ? "Chiudi analisi ingredienti AI"
                    : "Analizza ingredienti con AI (RAG EFSA/UE)"}
                </button>
              </div>
            )}

            {result.rawText && (
              <details className="raw-json">
                <summary>Mostra testo completo estratto dall&apos;OCR</summary>
                <pre>{result.rawText}</pre>
              </details>
            )}

            {result.isTranslated && result.originalRawText && (
              <details className="raw-json">
                <summary>
                  Mostra testo originale in lingua estera ({result.detectedLanguage?.toUpperCase()})
                </summary>
                <pre>{result.originalRawText}</pre>
              </details>
            )}
          </div>
        )}
      </section>

      {!loading && result && showAiAnalyzer && resolvedIngredients && (
        <IngredientsAnalyzer
          initialProductName={extracted?.productName || ""}
          initialIngredientsText={resolvedIngredients}
        />
      )}
    </>
  );
}
