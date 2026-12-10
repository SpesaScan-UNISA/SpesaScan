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
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const nextPreviewUrl = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextPreviewUrl;
    });

    setLoading(true);
    setError(null);
    setResult(null);
    setCompatibility(null);
    setSavedToHistoryBanner(false);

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
            Non trovi il codice a barre? Scatta o carica una foto degli ingredienti e della tabella
            nutrizionale: il testo viene estratto, tradotto automaticamente in italiano se necessario
            e analizzato con Azure AI.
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
                {statusMessage || "Caricamento e lettura etichetta tramite Azure AI..."}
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
            <div className="product-layout">
              {previewUrl && (
                <div className="product-img-frame">
                  <a
                    href={previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Apri foto etichetta a schermo intero"
                  >
                    <img
                      src={previewUrl}
                      alt={extracted?.productName || "Foto etichetta caricata"}
                      className="product-img"
                    />
                  </a>
                </div>
              )}

              <div className="result-meta">
                <div className="chip-row">
                  <span className="tag-badge success">Scansione OCR completata</span>
                  {result.isTranslated && result.detectedLanguage && (
                    <span className="tag-badge info">
                      Tradotto automaticamente ({result.detectedLanguage.toUpperCase()} &rarr; IT)
                    </span>
                  )}
                  {savedToHistoryBanner && (
                    <span className="tag-badge neutral">Salvato nello storico</span>
                  )}
                </div>

                {extracted?.productName && (
                  <h3 style={{ marginTop: "0.65rem", marginBottom: "0.35rem" }}>
                    {extracted.productName}
                  </h3>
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
                    <h4>Ingredienti estratti</h4>
                    <p className="ingredients-text">
                      {resolvedIngredients ||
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
            </div>
          </div>
        )}
      </section>

      {!loading && result && (
        <IngredientsAnalyzer
          initialProductName={extracted?.productName || "Prodotto da etichetta OCR"}
          initialIngredientsText={resolvedIngredients}
          autoAnalyze={true}
        />
      )}
    </>
  );
}
