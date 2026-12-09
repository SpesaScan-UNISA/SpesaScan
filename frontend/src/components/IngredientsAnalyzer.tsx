import { useEffect, useState } from "react";
import {
  analyzeIngredientsWithRag,
  type AnalyzeIngredientsResponse,
  type AdditiveAnalysisItem,
  type UserDietaryPreferences,
} from "../services/ingredientAnalysisService";

interface IngredientsAnalyzerProps {
  initialProductName?: string;
  initialIngredientsText?: string;
}

const DEMO_SAMPLE_TEXT =
  "Acqua, zucchero, anidride carbonica, colorante E150d, acidificante acido citrico (E330), conservante sorbato di potassio (E202), edulcoranti acesulfame K (E950) e aspartame (E951), aromi naturali.";

export function IngredientsAnalyzer({
  initialProductName = "",
  initialIngredientsText = "",
}: IngredientsAnalyzerProps) {
  const [productName, setProductName] = useState(initialProductName);
  const [ingredientsText, setIngredientsText] = useState(initialIngredientsText);
  const [preferences, setPreferences] = useState<UserDietaryPreferences>({
    vegan: false,
    vegetarian: false,
    glutenFree: false,
    allergies: [],
  });
  const [allergyInput, setAllergyInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeIngredientsResponse | null>(null);

  useEffect(() => {
    if (initialProductName) setProductName(initialProductName);
  }, [initialProductName]);

  useEffect(() => {
    if (initialIngredientsText) {
      setIngredientsText(initialIngredientsText);
      setResult(null);
      setError(null);
    }
  }, [initialIngredientsText]);

  const togglePreference = (key: "vegan" | "vegetarian" | "glutenFree") => {
    setPreferences((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAnalyze = async () => {
    const cleaned = ingredientsText.trim();
    if (!cleaned) {
      setError("Inserisci o scansiona prima la lista degli ingredienti.");
      return;
    }

    const parsedAllergies = allergyInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setLoading(true);
    setError(null);

    try {
      const data = await analyzeIngredientsWithRag({
        productName: productName.trim() || "Prodotto alimentare",
        ingredientsText: cleaned,
        userPreferences: {
          ...preferences,
          allergies: parsedAllergies,
        },
      });
      setResult(data);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Servizio AI temporaneamente non raggiungibile.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const getRiskBadgeStyle = (badge: AdditiveAnalysisItem["riskBadge"]) => {
    if (badge === "vietato") {
      return { backgroundColor: "#FEE2E2", color: "#991B1B", border: "1px solid #FCA5A5" };
    }
    if (badge === "attenzione") {
      return { backgroundColor: "#FEF3C7", color: "#92400E", border: "1px solid #FCD34D" };
    }
    return { backgroundColor: "#DDF3EF", color: "#0D625B", border: "1px solid #99D5C9" };
  };

  const getOverallBannerStyle = (level: "basso" | "moderato" | "attenzione") => {
    if (level === "attenzione") {
      return { backgroundColor: "#FEF2F2", borderLeft: "4px solid #DC2626", color: "#7F1D1D" };
    }
    if (level === "moderato") {
      return { backgroundColor: "#FFFBEB", borderLeft: "4px solid #D97706", color: "#78350F" };
    }
    return { backgroundColor: "#DDF3EF", borderLeft: "4px solid #11796F", color: "#0D625B" };
  };

  return (
    <section
      style={{
        backgroundColor: "#FFFFFF",
        borderRadius: "16px",
        padding: "24px",
        marginTop: "24px",
        boxShadow: "0 4px 16px rgba(15, 23, 42, 0.06)",
        border: "1px solid #E2E8F0",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <span
            style={{
              backgroundColor: "#DDF3EF",
              color: "#0D625B",
              fontSize: "0.75rem",
              fontWeight: 700,
              padding: "4px 10px",
              borderRadius: "999px",
              letterSpacing: "0.03em",
            }}
          >
            AZURE AI SEARCH + OPENAI RAG (EFSA / UE)
          </span>
          <h2 style={{ margin: "8px 0 4px 0", color: "#0F172A", fontSize: "1.25rem" }}>
            Analisi Intelligente Ingredienti & Additivi
          </h2>
          <p style={{ margin: 0, color: "#475569", fontSize: "0.9rem" }}>
            Verifica additivi alimentari (E-xxx), Dose Giornaliera Ammissibile (ADI), allergeni e compatibilità dietetica con fonti normative verificate.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setProductName("Bevanda gassata esempio");
            setIngredientsText(DEMO_SAMPLE_TEXT);
            setResult(null);
            setError(null);
          }}
          style={{
            backgroundColor: "#F0F4F8",
            color: "#0D625B",
            border: "1px solid #CBD5E1",
            borderRadius: "10px",
            padding: "8px 12px",
            fontSize: "0.82rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Carica etichetta demo
        </button>
      </div>

      <div style={{ marginTop: "16px", display: "grid", gap: "12px" }}>
        <div>
          <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
            Nome prodotto (opzionale)
          </label>
          <input
            type="text"
            value={productName}
            onChange={(e) => setProductName(e.target.value)}
            placeholder="Es. Biscotti integrali o testo estratto da OCR"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "10px 12px",
              borderRadius: "10px",
              border: "1px solid #CBD5E1",
              backgroundColor: "#F8FAFC",
              fontSize: "0.95rem",
            }}
          />
        </div>

        <div>
          <label style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, color: "#334155", marginBottom: "4px" }}>
            Lista ingredienti
          </label>
          <textarea
            rows={4}
            value={ingredientsText}
            onChange={(e) => setIngredientsText(e.target.value)}
            placeholder="Incolla gli ingredienti o usa il testo rilevato da codice a barre / foto OCR..."
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "10px 12px",
              borderRadius: "10px",
              border: "1px solid #CBD5E1",
              backgroundColor: "#F8FAFC",
              fontSize: "0.95rem",
              fontFamily: "inherit",
            }}
          />
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
          <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "#334155" }}>Preferenze:</span>
          {(
            [
              ["vegan", "Vegano"],
              ["vegetarian", "Vegetariano"],
              ["glutenFree", "Senza glutine"],
            ] as const
          ).map(([key, label]) => {
            const active = preferences[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => togglePreference(key)}
                style={{
                  padding: "6px 12px",
                  borderRadius: "999px",
                  fontSize: "0.82rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  backgroundColor: active ? "#11796F" : "#F0F4F8",
                  color: active ? "#FFFFFF" : "#334155",
                  border: active ? "1px solid #0D625B" : "1px solid #CBD5E1",
                }}
              >
                {active ? "✓ " : ""}{label}
              </button>
            );
          })}

          <input
            type="text"
            value={allergyInput}
            onChange={(e) => setAllergyInput(e.target.value)}
            placeholder="Allergie (es. soia, solfiti, frutta a guscio)"
            style={{
              flex: "1 1 220px",
              padding: "6px 12px",
              borderRadius: "10px",
              border: "1px solid #CBD5E1",
              fontSize: "0.85rem",
            }}
          />
        </div>

        <button
          type="button"
          onClick={handleAnalyze}
          disabled={loading}
          style={{
            backgroundColor: loading ? "#64748B" : "#11796F",
            color: "#FFFFFF",
            border: "none",
            borderRadius: "12px",
            padding: "12px 18px",
            fontSize: "0.95rem",
            fontWeight: 700,
            cursor: loading ? "not-allowed" : "pointer",
            marginTop: "4px",
          }}
        >
          {loading ? "Analisi RAG in corso con Azure AI..." : "Analizza ingredienti con AI (RAG EFSA/UE)"}
        </button>
      </div>

      {error && (
        <div
          style={{
            marginTop: "16px",
            padding: "12px 14px",
            borderRadius: "10px",
            backgroundColor: "#FEF2F2",
            border: "1px solid #FECACA",
            color: "#991B1B",
            fontSize: "0.9rem",
          }}
        >
          <strong>Nota servizio AI:</strong> {error}
        </div>
      )}

      {result && (
        <div style={{ marginTop: "20px", display: "grid", gap: "16px" }}>
          <div
            style={{
              padding: "14px 16px",
              borderRadius: "10px",
              ...getOverallBannerStyle(result.analysis.overallRiskLevel),
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "6px" }}>
              <strong>Esito analisi: {result.analysis.overallRiskLevel.toUpperCase()}</strong>
              <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>
                Fonti EFSA/UE recuperate da Azure AI Search: {result.ragSourcesCount}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: "0.92rem", lineHeight: 1.5 }}>{result.analysis.summary}</p>
          </div>

          {(result.analysis.allergensDetected.length > 0 ||
            result.analysis.dietaryCompatibility.warnings.length > 0) && (
            <div
              style={{
                backgroundColor: "#FFFBEB",
                border: "1px solid #FDE68A",
                borderRadius: "12px",
                padding: "14px",
              }}
            >
              <strong style={{ color: "#92400E", display: "block", marginBottom: "6px" }}>
                Allergeni e avvertenze personalizzate
              </strong>
              {result.analysis.allergensDetected.length > 0 && (
                <p style={{ margin: "0 0 6px 0", fontSize: "0.88rem", color: "#78350F" }}>
                  <strong>Allergeni rilevati:</strong> {result.analysis.allergensDetected.join(", ")}
                </p>
              )}
              {result.analysis.dietaryCompatibility.warnings.map((w, idx) => (
                <p key={idx} style={{ margin: "4px 0 0 0", fontSize: "0.88rem", color: "#991B1B" }}>
                  • {w}
                </p>
              ))}
            </div>
          )}

          <div>
            <h3 style={{ margin: "0 0 10px 0", fontSize: "1.05rem", color: "#0F172A" }}>
              Additivi alimentari individuati ({result.analysis.additivesAnalysis.length})
            </h3>
            {result.analysis.additivesAnalysis.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.9rem", color: "#475569" }}>
                Nessun additivo codificato E-xxx individuato nell'elenco ingredienti.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "10px" }}>
                {result.analysis.additivesAnalysis.map((item) => (
                  <div
                    key={`${item.code}-${item.name}`}
                    style={{
                      backgroundColor: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                      borderRadius: "12px",
                      padding: "14px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                      <div>
                        <strong style={{ color: "#0F172A", fontSize: "0.98rem" }}>
                          {item.code} — {item.name}
                        </strong>{" "}
                        <span style={{ color: "#64748B", fontSize: "0.82rem" }}>({item.category})</span>
                      </div>
                      <span
                        style={{
                          ...getRiskBadgeStyle(item.riskBadge),
                          padding: "3px 10px",
                          borderRadius: "999px",
                          fontSize: "0.75rem",
                          fontWeight: 700,
                          textTransform: "uppercase",
                        }}
                      >
                        {item.euStatus}
                      </span>
                    </div>
                    <p style={{ margin: "8px 0", fontSize: "0.88rem", color: "#334155", lineHeight: 1.45 }}>
                      {item.explanation}
                    </p>
                    <div style={{ fontSize: "0.8rem", color: "#475569", display: "flex", flexWrap: "wrap", gap: "12px" }}>
                      <span><strong>ADI EFSA:</strong> {item.adi}</span>
                      <span><strong>Fonte:</strong> {item.sourceRef}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
