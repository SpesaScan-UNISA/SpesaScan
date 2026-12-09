import { useState, type ChangeEvent } from "react";
import { analyzeLabelImage, type OcrJobResult } from "../services/ocrService";
import { IngredientsAnalyzer } from "./IngredientsAnalyzer";

export interface OcrExtractedPayload {
  productName?: string;
  ingredientsText: string;
}

export function LabelOcrScanner() {
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OcrJobResult | null>(null);
  const [showAiAnalyzer, setShowAiAnalyzer] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setShowAiAnalyzer(false);

    try {
      const ocrResult = await analyzeLabelImage(file, setStatusMessage);
      setResult(ocrResult);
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
          <span className="card-eyebrow">AZURE AI DOCUMENT INTELLIGENCE</span>
          <h2 className="card-title">Analisi Etichetta da Foto (OCR)</h2>
          <p className="card-subtitle">
            Non trovi il codice a barre? Scatta o carica una foto degli ingredienti e della tabella
            nutrizionale.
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
            <div className="chip-row">
              <span className="tag-badge success">Scansione OCR completata</span>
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