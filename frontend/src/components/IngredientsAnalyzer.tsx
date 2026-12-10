import { useEffect, useRef, useState } from "react";
import {
  analyzeIngredientsWithRag,
  type AnalyzeIngredientsResponse,
  type AdditiveAnalysisItem,
  type UserDietaryPreferences,
} from "../services/ingredientAnalysisService";

interface IngredientsAnalyzerProps {
  initialProductName?: string;
  initialIngredientsText?: string;
  autoAnalyze?: boolean;
}

const DEMO_SAMPLE_TEXT =
  "Acqua, zucchero, anidride carbonica, colorante E150d, acidificante acido citrico (E330), conservante sorbato di potassio (E202), edulcoranti acesulfame K (E950) e aspartame (E951), aromi naturali.";

function getRiskBadgeClass(badge: AdditiveAnalysisItem["riskBadge"]): string {
  if (badge === "vietato") return "tag-badge danger";
  if (badge === "attenzione") return "tag-badge warning";
  return "tag-badge success";
}

function getBannerClass(level: "basso" | "moderato" | "attenzione"): string {
  if (level === "attenzione") return "rag-summary-banner attention";
  if (level === "moderato") return "rag-summary-banner moderate";
  return "rag-summary-banner low";
}

export function IngredientsAnalyzer({
  initialProductName = "",
  initialIngredientsText = "",
  autoAnalyze = false,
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

  const lastAutoRunKeyRef = useRef<string>("");

  useEffect(() => {
    setProductName(initialProductName);
  }, [initialProductName]);

  useEffect(() => {
    setIngredientsText(initialIngredientsText);
    if (!autoAnalyze) {
      setResult(null);
      setError(null);
    }
  }, [initialIngredientsText, autoAnalyze]);

  useEffect(() => {
    if (!autoAnalyze) return;

    const cleaned = initialIngredientsText.trim();
    if (!cleaned) {
      setLoading(false);
      setError(null);
      setResult(null);
      return;
    }

    const normalizedName = initialProductName.trim() || "Prodotto alimentare";
    const runKey = `${normalizedName}::${cleaned}`;
    if (lastAutoRunKeyRef.current === runKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastAutoRunKeyRef.current = runKey;
      setLoading(true);
      setError(null);
      setResult(null);

      analyzeIngredientsWithRag({
        productName: normalizedName,
        ingredientsText: cleaned,
        userPreferences: {
          vegan: false,
          vegetarian: false,
          glutenFree: false,
          allergies: [],
        },
      })
        .then((data) => {
          if (!cancelled) {
            setResult(data);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            const msg =
              err instanceof Error
                ? err.message
                : "Servizio AI temporaneamente non raggiungibile.";
            setError(msg);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [autoAnalyze, initialProductName, initialIngredientsText]);

  const togglePreference = (key: "vegan" | "vegetarian" | "glutenFree") => {
    setPreferences((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleLoadDemo = () => {
    setProductName("Bevanda gassata esempio");
    setIngredientsText(DEMO_SAMPLE_TEXT);
    setResult(null);
    setError(null);
  };

  const handleReset = () => {
    setProductName("");
    setIngredientsText("");
    setAllergyInput("");
    setResult(null);
    setError(null);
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
    setResult(null);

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

  const missingAutoIngredients = autoAnalyze && !initialIngredientsText.trim();

  return (
    <section className="card">
      <div className="card-header">
        <div className="additive-header">
          <div>
            <span className="card-eyebrow">AZURE AI SEARCH + OPENAI RAG (EFSA / UE)</span>
            <h2 className="card-title">Analisi Intelligente Ingredienti &amp; Additivi</h2>
            <p className="card-subtitle">
              Verifica additivi alimentari (E-xxx), Dose Giornaliera Ammissibile (ADI), allergeni e
              compatibilità dietetica con fonti normative verificate.
            </p>
          </div>

          {!autoAnalyze ? (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleLoadDemo}
              disabled={loading}
            >
              Carica etichetta demo
            </button>
          ) : (
            !missingAutoIngredients && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAnalyze}
                disabled={loading}
              >
                {loading ? "Analisi in corso..." : "Riesegui analisi RAG"}
              </button>
            )
          )}
        </div>
      </div>

      {!autoAnalyze && (
        <div className="form-stack">
          <div>
            <label htmlFor="rag-product-name" className="field-label">
              Nome prodotto (opzionale)
            </label>
            <input
              id="rag-product-name"
              type="text"
              className="text-input"
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="Es. Biscotti integrali o testo estratto da OCR"
            />
          </div>

          <div>
            <label htmlFor="rag-ingredients-text" className="field-label">
              Lista ingredienti
            </label>
            <textarea
              id="rag-ingredients-text"
              rows={4}
              className="textarea-input"
              value={ingredientsText}
              onChange={(e) => setIngredientsText(e.target.value)}
              placeholder="Incolla gli ingredienti o usa il testo rilevato da codice a barre / foto OCR..."
            />
          </div>

          <div className="chip-row">
            <span className="field-label">Preferenze:</span>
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
                  className={`chip${active ? " active" : ""}`}
                  onClick={() => togglePreference(key)}
                  disabled={loading}
                >
                  {active ? "✓ " : ""}
                  {label}
                </button>
              );
            })}

            <input
              type="text"
              className="inline-filter-input"
              value={allergyInput}
              onChange={(e) => setAllergyInput(e.target.value)}
              placeholder="Allergie (es. soia, solfiti, frutta a guscio)"
              aria-label="Allergie personali"
            />
          </div>

          <div className="action-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleAnalyze}
              disabled={loading}
            >
              {loading ? "Analisi RAG in corso..." : "Analizza ingredienti con AI (RAG EFSA/UE)"}
            </button>

            <button
              type="button"
              className="btn btn-tertiary"
              onClick={handleReset}
              disabled={loading || (!productName && !ingredientsText && !allergyInput && !result)}
            >
              Pulisci campi
            </button>
          </div>
        </div>
      )}

      {missingAutoIngredients && (
        <div className="alert warning section-divider" role="status">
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
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </span>
          <div>
            <span className="alert-title">Ingredienti non disponibili nel catalogo</span>
            <p className="alert-body">
              Questo prodotto non riporta la lista ingredienti su Open Food Facts: usa la scheda{" "}
              <strong>Foto etichetta OCR</strong> per analizzare una foto della confezione.
            </p>
          </div>
        </div>
      )}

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
            <span className="alert-title">Analisi RAG in corso</span>
            <p className="alert-body">
              Recupero fonti normative EFSA/UE da Azure AI Search e generazione valutazione...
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
            <span className="alert-title">Nota servizio AI</span>
            <p className="alert-body">{error}</p>
          </div>
        </div>
      )}

      {!loading && result && (
        <div className="form-stack section-divider">
          <div className={getBannerClass(result.analysis.overallRiskLevel)}>
            <div className="rag-summary-header">
              <strong>Esito analisi: {result.analysis.overallRiskLevel.toUpperCase()}</strong>
              <span className="source-tag">
                Fonti EFSA/UE recuperate: {result.ragSourcesCount}
              </span>
            </div>
            <p className="alert-body">{result.analysis.summary}</p>
          </div>

          {(result.analysis.allergensDetected.length > 0 ||
            result.analysis.dietaryCompatibility.warnings.length > 0) && (
            <div className="alert warning" role="status">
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
                  <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </span>
              <div>
                <span className="alert-title">Allergeni e avvertenze personalizzate</span>
                {result.analysis.allergensDetected.length > 0 && (
                  <p className="alert-body">
                    <strong>Allergeni rilevati:</strong>{" "}
                    {result.analysis.allergensDetected.join(", ")}
                  </p>
                )}
                {result.analysis.dietaryCompatibility.warnings.map((w, idx) => (
                  <p key={idx} className="alert-body">
                    - {w}
                  </p>
                ))}
              </div>
            </div>
          )}

          <div className="detail-section">
            <h4>
              Additivi alimentari individuati ({result.analysis.additivesAnalysis.length})
            </h4>
            {result.analysis.additivesAnalysis.length === 0 ? (
              <p className="card-subtitle">
                Nessun additivo codificato E-xxx individuato nell&apos;elenco ingredienti.
              </p>
            ) : (
              <div className="additive-list">
                {result.analysis.additivesAnalysis.map((item) => (
                  <article key={`${item.code}-${item.name}`} className="additive-item">
                    <div className="additive-header">
                      <div>
                        <strong className="additive-title">
                          {item.code} — {item.name}
                        </strong>{" "}
                        <span className="additive-category">({item.category})</span>
                      </div>
                      <span className={getRiskBadgeClass(item.riskBadge)}>{item.euStatus}</span>
                    </div>
                    <p className="additive-desc">{item.explanation}</p>
                    <div className="additive-meta">
                      <span>
                        <strong>ADI EFSA:</strong> {item.adi}
                      </span>
                      <span>
                        <strong>Fonte:</strong> {item.sourceRef}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
