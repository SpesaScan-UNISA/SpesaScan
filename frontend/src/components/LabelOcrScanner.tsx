import { useState, type ChangeEvent } from "react";
import { analyzeLabelImage, type OcrJobResult } from "../services/ocrService";

export interface OcrExtractedPayload {
  productName?: string;
  ingredientsText: string;
}

interface LabelOcrScannerProps {
  onOcrComplete?: (payload: OcrExtractedPayload) => void;
}

export function LabelOcrScanner({ onOcrComplete }: LabelOcrScannerProps) {
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OcrJobResult | null>(null);
  const [sentToAnalyzer, setSentToAnalyzer] = useState(false);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setLoading(true);
    setError(null);
    setResult(null);
    setSentToAnalyzer(false);

    try {
      const ocrResult = await analyzeLabelImage(file, setStatusMessage);
      setResult(ocrResult);

      const resolvedIngredients = (
        ocrResult.extracted?.ingredientsText ||
        ocrResult.rawText ||
        ""
      ).trim();

      if (resolvedIngredients && onOcrComplete) {
        onOcrComplete({
          productName: ocrResult.extracted?.productName || undefined,
          ingredientsText: resolvedIngredients,
        });
        setSentToAnalyzer(true);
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

  return (
    <section className="card">
      <h2
        style={{
          marginTop: 0,
          marginBottom: "0.4rem",
          fontSize: "1.2rem",
          color: "#263238",
        }}
      >
        Analisi Etichetta da Foto (Azure AI OCR)
      </h2>
      <p style={{ color: "#526477", fontSize: "0.95rem", marginTop: 0, marginBottom: "1rem" }}>
        Non trovi il codice a barre? Scatta o carica una foto degli ingredienti e della tabella
        nutrizionale.
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" }}>
        <label
          style={{
            display: "inline-block",
            padding: "0.7rem 1.25rem",
            backgroundColor: loading ? "#526477" : "#11796F",
            color: "#FFFFFF",
            borderRadius: "10px",
            cursor: loading ? "not-allowed" : "pointer",
            fontWeight: 600,
            fontSize: "0.95rem",
          }}
        >
          {loading ? "Analisi in corso..." : "Scatta o carica foto etichetta"}
          <input
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            capture="environment"
            onChange={handleFileChange}
            disabled={loading}
            style={{ display: "none" }}
          />
        </label>

        <span style={{ color: "#526477", fontSize: "0.85rem" }}>
          Formati accettati: <strong>JPG / JPEG, PNG</strong> (max 4 MB)
        </span>
      </div>

      {loading && statusMessage && (
        <div
          style={{
            marginTop: "0.9rem",
            padding: "0.65rem 0.9rem",
            borderRadius: "8px",
            backgroundColor: "#DDF3EF",
            color: "#0D625B",
            fontWeight: 500,
            fontSize: "0.9rem",
          }}
        >
          {statusMessage}
        </div>
      )}

      {error && (
        <div
          style={{
            marginTop: "1rem",
            padding: "0.75rem 1rem",
            borderRadius: "8px",
            border: "1px solid #D9534F",
            backgroundColor: "#FFFFFF",
            color: "#D9534F",
            fontWeight: 500,
          }}
        >
          {error}
        </div>
      )}

      {result && (
        <div style={{ marginTop: "1.25rem", borderTop: "1px solid #DCE4E8", paddingTop: "1rem" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
            <span
              style={{
                display: "inline-block",
                padding: "0.2rem 0.65rem",
                borderRadius: "999px",
                backgroundColor: "#2E9D68",
                color: "#FFFFFF",
                fontSize: "0.8rem",
                fontWeight: 600,
              }}
            >
              Scansione OCR completata
            </span>

            {sentToAnalyzer && (
              <span
                style={{
                  display: "inline-block",
                  padding: "0.2rem 0.65rem",
                  borderRadius: "999px",
                  backgroundColor: "#DDF3EF",
                  color: "#0D625B",
                  border: "1px solid #11796F",
                  fontSize: "0.8rem",
                  fontWeight: 600,
                }}
              >
                Ingredienti trasferiti all&apos;analisi AI sottostante
              </span>
            )}
          </div>

          {extracted?.productName && (
            <h3 style={{ marginTop: 0, marginBottom: "0.65rem", color: "#263238" }}>
              {extracted.productName}
            </h3>
          )}

          {extracted?.allergens && extracted.allergens.length > 0 && (
            <div
              style={{
                padding: "0.75rem 1rem",
                borderRadius: "10px",
                backgroundColor: "#DDF3EF",
                border: "1px solid #F2C14E",
                color: "#263238",
                marginBottom: "0.85rem",
              }}
            >
              <strong style={{ color: "#D9534F" }}>Allergeni rilevati:</strong>{" "}
              {extracted.allergens.join(", ")}
            </div>
          )}

          {extracted?.ingredientsText && (
            <p style={{ marginBottom: "0.85rem", color: "#263238", lineHeight: 1.55 }}>
              <strong>Ingredienti:</strong> {extracted.ingredientsText}
            </p>
          )}

          {nutritionEntries.length > 0 && (
            <div style={{ marginBottom: "0.85rem" }}>
              <strong style={{ color: "#263238" }}>Valori nutrizionali rilevati:</strong>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "0.45rem",
                  marginTop: "0.5rem",
                }}
              >
                {nutritionEntries.map(([key, value]) => (
                  <span
                    key={key}
                    style={{
                      padding: "0.25rem 0.65rem",
                      borderRadius: "999px",
                      backgroundColor: "#DDF3EF",
                      border: "1px solid #4285B8",
                      color: "#263238",
                      fontSize: "0.85rem",
                    }}
                  >
                    <strong>{key}:</strong> {value}
                  </span>
                ))}
              </div>
            </div>
          )}

          {result.rawText && (
            <details style={{ marginTop: "0.65rem" }}>
              <summary style={{ cursor: "pointer", color: "#11796F", fontWeight: 600 }}>
                Mostra testo completo estratto dall&apos;OCR
              </summary>
              <pre
                style={{
                  marginTop: "0.5rem",
                  whiteSpace: "pre-wrap",
                  backgroundColor: "#F0F4F8",
                  border: "1px solid #DCE4E8",
                  color: "#263238",
                  padding: "0.85rem",
                  borderRadius: "10px",
                  fontSize: "0.85rem",
                }}
              >
                {result.rawText}
              </pre>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
