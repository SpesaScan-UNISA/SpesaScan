import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  createScanHistoryItem,
  evaluateProductCompatibility,
  type CompatibilityStatus,
  type ScanHistoryItem,
  type UserDietaryProfile,
} from '../services/userDataService';

interface ProductComparisonPanelProps {
  isAuthenticated: boolean;
  scanHistory: ScanHistoryItem[];
  userProfile: UserDietaryProfile | null;
  loadingHistory: boolean;
  onLogin: () => Promise<void>;
  onRefreshHistory: () => Promise<void>;
  acquireIdToken: () => Promise<string | null>;
}

const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  'https://apim-spesascan-a.azure-api.net/spesascan'
).replace(/\/+$/, '');

const API_SUBSCRIPTION_KEY =
  (import.meta.env.VITE_APIM_SUBSCRIPTION_KEY as string | undefined)?.trim() || '';

function formatStatusLabel(status: CompatibilityStatus): string {
  if (status === 'compatible') return 'Compatibile con il profilo';
  if (status === 'warning') return 'Attenzione agli additivi/ingredienti';
  if (status === 'incompatible') return 'Non compatibile con il profilo';
  return 'Profilo non configurato / Dati parziali';
}

function getStatusBadgeClass(status: CompatibilityStatus): string {
  if (status === 'compatible') return 'tag-badge success';
  if (status === 'warning') return 'tag-badge warning';
  if (status === 'incompatible') return 'tag-badge danger';
  return 'tag-badge neutral';
}

function formatSourceLabel(source: ScanHistoryItem['source']): string {
  if (source === 'barcode') return 'Codice a barre';
  if (source === 'ocr') return 'Foto etichetta OCR';
  return 'Inserimento manuale';
}

export function ProductComparisonPanel({
  isAuthenticated,
  scanHistory,
  userProfile,
  loadingHistory,
  onLogin,
  onRefreshHistory,
  acquireIdToken,
}: ProductComparisonPanelProps) {
  const [adHocItems, setAdHocItems] = useState<ScanHistoryItem[]>([]);
  const [selectedLeftId, setSelectedLeftId] = useState<string>('');
  const [selectedRightId, setSelectedRightId] = useState<string>('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [targetSlot, setTargetSlot] = useState<'left' | 'right'>('left');
  const [fetchingBarcode, setFetchingBarcode] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const availableProducts = useMemo(() => {
    const merged = [...adHocItems, ...scanHistory];
    const seen = new Set<string>();
    return merged.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [adHocItems, scanHistory]);

  useEffect(() => {
    if (availableProducts.length >= 1 && !selectedLeftId) {
      setSelectedLeftId(availableProducts[0].id);
    }
    if (availableProducts.length >= 2 && !selectedRightId) {
      setSelectedRightId(availableProducts[1].id);
    }
  }, [availableProducts, selectedLeftId, selectedRightId]);

  const leftProduct = useMemo(
    () => availableProducts.find((item) => item.id === selectedLeftId) || null,
    [availableProducts, selectedLeftId]
  );

  const rightProduct = useMemo(
    () => availableProducts.find((item) => item.id === selectedRightId) || null,
    [availableProducts, selectedRightId]
  );

  const leftEvaluation = useMemo(() => {
    if (!leftProduct) return null;
    if (userProfile) {
      return evaluateProductCompatibility(
        {
          ingredientsText: leftProduct.ingredientsText || '',
          allergens: leftProduct.allergensDetected || [],
          additives: leftProduct.additivesDetected || [],
        },
        userProfile
      );
    }
    return {
      status: leftProduct.compatibilityStatus,
      reasons: leftProduct.compatibilityReasons || [],
    };
  }, [leftProduct, userProfile]);

  const rightEvaluation = useMemo(() => {
    if (!rightProduct) return null;
    if (userProfile) {
      return evaluateProductCompatibility(
        {
          ingredientsText: rightProduct.ingredientsText || '',
          allergens: rightProduct.allergensDetected || [],
          additives: rightProduct.additivesDetected || [],
        },
        userProfile
      );
    }
    return {
      status: rightProduct.compatibilityStatus,
      reasons: rightProduct.compatibilityReasons || [],
    };
  }, [rightProduct, userProfile]);

  const handleSwapProducts = () => {
    setSelectedLeftId(selectedRightId);
    setSelectedRightId(selectedLeftId);
  };

  const handleAddBarcodeToCompare = async (e: FormEvent) => {
    e.preventDefault();
    const cleanCode = barcodeInput.trim();
    if (!cleanCode) return;

    setFetchingBarcode(true);
    setFetchError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/products/${encodeURIComponent(cleanCode)}`, {
        headers: {
          'Ocp-Apim-Subscription-Key': API_SUBSCRIPTION_KEY,
        },
      });

      if (response.status === 404) {
        throw new Error(`Prodotto con codice ${cleanCode} non trovato su Open Food Facts.`);
      }

      if (!response.ok) {
        throw new Error(`Errore HTTP ${response.status} durante il recupero prodotto.`);
      }

      const raw = await response.json();
      const prod = raw.product ? { ...raw.product, code: raw.code ?? cleanCode } : raw;

      const productName: string = prod.name || prod.product_name || `Prodotto ${cleanCode}`;
      const brand: string | undefined = prod.brand || prod.brands || undefined;
      const ingredientsText: string = prod.ingredientsText || prod.ingredients_text || '';
      const rawAllergens: string[] = Array.isArray(prod.allergens)
        ? prod.allergens
        : typeof prod.allergens === 'string'
        ? prod.allergens.split(',')
        : [];
      const rawAdditives: string[] = Array.isArray(prod.additives)
        ? prod.additives
        : typeof prod.additives === 'string'
        ? prod.additives.split(',')
        : [];

      const allergensDetected = Array.from(
        new Set(
          rawAllergens
            .map((a) => a.trim().replace(/^[a-z]{2}:/i, '').replace(/[-_]+/g, ' ').trim())
            .filter((a) => Boolean(a) && a.toLowerCase() !== 'none')
        )
      );

      const additivesDetected = Array.from(
        new Set(
          rawAdditives
            .map((a) => a.trim().replace(/^[a-z]{2}:/i, '').replace(/[-_]+/g, ' ').trim().toUpperCase())
            .filter(Boolean)
        )
      );

      const evalResult = evaluateProductCompatibility(
        {
          ingredientsText,
          allergens: allergensDetected,
          additives: additivesDetected,
        },
        userProfile
      );

      let createdItem: ScanHistoryItem = {
        id: `local-${cleanCode}-${Date.now()}`,
        userId: 'guest',
        source: 'barcode',
        barcode: prod.barcode || prod.code || cleanCode,
        productName,
        brand,
        ingredientsText,
        allergensDetected,
        additivesDetected,
        compatibilityStatus: evalResult.status,
        compatibilityReasons: evalResult.reasons,
        scannedAt: new Date().toISOString(),
      };

      if (isAuthenticated) {
        try {
          const idToken = await acquireIdToken();
          if (idToken) {
            createdItem = await createScanHistoryItem(idToken, {
              source: 'barcode',
              barcode: createdItem.barcode,
              productName,
              brand,
              ingredientsText,
              allergensDetected,
              additivesDetected,
              compatibilityStatus: evalResult.status,
              compatibilityReasons: evalResult.reasons,
            });
            await onRefreshHistory();
          }
        } catch {
          // Mantiene comunque l'elemento disponibile in locale per il confronto
        }
      }

      setAdHocItems((prev) => [createdItem, ...prev]);
      if (targetSlot === 'left') {
        setSelectedLeftId(createdItem.id);
        setTargetSlot('right');
      } else {
        setSelectedRightId(createdItem.id);
        setTargetSlot('left');
      }
      setBarcodeInput('');
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Impossibile recuperare il prodotto.');
    } finally {
      setFetchingBarcode(false);
    }
  };

  const comparisonSummary = useMemo(() => {
    if (!leftProduct || !rightProduct) return null;

    const leftAllergensCount = leftProduct.allergensDetected?.length || 0;
    const rightAllergensCount = rightProduct.allergensDetected?.length || 0;
    const leftAdditivesCount = leftProduct.additivesDetected?.length || 0;
    const rightAdditivesCount = rightProduct.additivesDetected?.length || 0;

    const highlights: string[] = [];

    if (leftAllergensCount !== rightAllergensCount) {
      const cleaner =
        leftAllergensCount < rightAllergensCount ? leftProduct.productName : rightProduct.productName;
      highlights.push(
        `${cleaner} presenta meno allergeni dichiarati (${Math.min(
          leftAllergensCount,
          rightAllergensCount
        )} contro ${Math.max(leftAllergensCount, rightAllergensCount)}).`
      );
    } else {
      highlights.push(`Entrambi i prodotti dichiarano ${leftAllergensCount} allergeni.`);
    }

    if (leftAdditivesCount !== rightAdditivesCount) {
      const cleaner =
        leftAdditivesCount < rightAdditivesCount ? leftProduct.productName : rightProduct.productName;
      highlights.push(
        `${cleaner} contiene meno additivi (${Math.min(
          leftAdditivesCount,
          rightAdditivesCount
        )} contro ${Math.max(leftAdditivesCount, rightAdditivesCount)}).`
      );
    } else {
      highlights.push(`Entrambi i prodotti contengono ${leftAdditivesCount} additivi rilevati.`);
    }

    if (leftEvaluation && rightEvaluation && leftEvaluation.status !== rightEvaluation.status) {
      const rank: Record<CompatibilityStatus, number> = {
        compatible: 3,
        warning: 2,
        unknown: 1,
        incompatible: 0,
      };
      if (rank[leftEvaluation.status] > rank[rightEvaluation.status]) {
        highlights.push(
          `${leftProduct.productName} risulta più adatto al tuo profilo alimentare rispetto a ${rightProduct.productName}.`
        );
      } else if (rank[rightEvaluation.status] > rank[leftEvaluation.status]) {
        highlights.push(
          `${rightProduct.productName} risulta più adatto al tuo profilo alimentare rispetto a ${leftProduct.productName}.`
        );
      }
    }

    return highlights;
  }, [leftProduct, rightProduct, leftEvaluation, rightEvaluation]);

  return (
    <>
      <section className="card">
        <div className="card-header">
          <span className="card-eyebrow">SELETTORE RAPIDO DA COSMOS DB</span>
          <h2 className="card-title">Confronto Affiancato tra Due Prodotti</h2>
          <p className="card-subtitle">
            Seleziona due prodotti già analizzati (da codice a barre o foto OCR) oppure aggiungine
            uno al volo tramite codice EAN per confrontare allergeni, additivi e compatibilità.
          </p>
        </div>

        {!isAuthenticated && (
          <div className="alert info" role="status">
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
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
            </span>
            <div className="form-stack">
              <div>
                <span className="alert-title">Accedi per caricare lo storico da Cosmos DB</span>
                <p className="alert-body">
                  Con il tuo account Microsoft ritrovi automaticamente tutti i prodotti già
                  scansionati. Puoi comunque confrontare due prodotti inserendo i codici a barre qui
                  sotto.
                </p>
              </div>
              <div className="action-row">
                <button type="button" className="btn btn-primary" onClick={() => void onLogin()}>
                  Accedi con Microsoft
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="compare-selectors section-divider">
          <div className="compare-selector-box">
            <label htmlFor="compare-left-select" className="field-label">
              Prodotto A
            </label>
            <select
              id="compare-left-select"
              className="text-input"
              value={selectedLeftId}
              onChange={(e) => setSelectedLeftId(e.target.value)}
              disabled={loadingHistory && availableProducts.length === 0}
            >
              <option value="">-- Seleziona Prodotto A --</option>
              {availableProducts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.productName} {item.brand ? `(${item.brand})` : ''} —{' '}
                  {formatSourceLabel(item.source)}
                </option>
              ))}
            </select>
          </div>

          <div className="compare-swap-col">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleSwapProducts}
              disabled={!selectedLeftId && !selectedRightId}
              title="Inverti Prodotto A e Prodotto B"
            >
              Inverti A / B
            </button>
          </div>

          <div className="compare-selector-box">
            <label htmlFor="compare-right-select" className="field-label">
              Prodotto B
            </label>
            <select
              id="compare-right-select"
              className="text-input"
              value={selectedRightId}
              onChange={(e) => setSelectedRightId(e.target.value)}
              disabled={loadingHistory && availableProducts.length === 0}
            >
              <option value="">-- Seleziona Prodotto B --</option>
              {availableProducts.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.productName} {item.brand ? `(${item.brand})` : ''} —{' '}
                  {formatSourceLabel(item.source)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleAddBarcodeToCompare} className="section-divider">
          <label htmlFor="compare-barcode-input" className="field-label">
            Aggiungi un prodotto al confronto tramite codice a barre (EAN / UPC)
          </label>
          <div className="search-form">
            <div className="input-wrapper">
              <span className="input-icon" aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                id="compare-barcode-input"
                type="text"
                inputMode="numeric"
                className="text-input with-icon"
                placeholder="Es. 8076809513753"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
              />
            </div>

            <select
              aria-label="Slot di destinazione"
              className="text-input compare-slot-select"
              value={targetSlot}
              onChange={(e) => setTargetSlot(e.target.value as 'left' | 'right')}
            >
              <option value="left">Inserisci in Prodotto A</option>
              <option value="right">Inserisci in Prodotto B</option>
            </select>

            <button type="submit" className="btn btn-primary" disabled={fetchingBarcode}>
              {fetchingBarcode ? 'Caricamento...' : 'Carica nel confronto'}
            </button>
          </div>

          <div className="chip-row section-divider">
            <span className="action-hint">Codici rapidi di prova:</span>
            <button
              type="button"
              className="chip"
              onClick={() => setBarcodeInput('3017620422003')}
              disabled={fetchingBarcode}
            >
              Nutella (3017620422003)
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => setBarcodeInput('8076809513753')}
              disabled={fetchingBarcode}
            >
              Spaghetti Barilla (8076809513753)
            </button>
            <button
              type="button"
              className="chip"
              onClick={() => setBarcodeInput('5449000000996')}
              disabled={fetchingBarcode}
            >
              Coca-Cola (5449000000996)
            </button>
            {isAuthenticated && (
              <button
                type="button"
                className="chip"
                onClick={() => void onRefreshHistory()}
                disabled={loadingHistory}
              >
                {loadingHistory ? 'Aggiornamento storico...' : 'Aggiorna elenco da Cosmos DB'}
              </button>
            )}
          </div>
        </form>

        {fetchError && (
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
              <span className="alert-title">Prodotto non aggiunto</span>
              <p className="alert-body">{fetchError}</p>
            </div>
          </div>
        )}
      </section>

      {leftProduct && rightProduct && comparisonSummary && (
        <div className="alert info" role="status">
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
            <span className="alert-title">Sintesi del confronto</span>
            <p className="alert-body">{comparisonSummary.join(' ')}</p>
          </div>
        </div>
      )}

      {(leftProduct || rightProduct) && (
        <section className="compare-grid">
          {[
            { slot: 'Prodotto A', product: leftProduct, evaluation: leftEvaluation },
            { slot: 'Prodotto B', product: rightProduct, evaluation: rightEvaluation },
          ].map(({ slot, product, evaluation }) => (
            <article key={slot} className="card compare-card">
              <div className="meta-top">
                <span className="barcode-tag">{slot}</span>
                {product && <span className="source-tag">{formatSourceLabel(product.source)}</span>}
                {product?.barcode && <span className="barcode-tag">EAN: {product.barcode}</span>}
              </div>

              {!product ? (
                <p className="card-subtitle section-divider">
                  Seleziona un prodotto dal menu a tendina o carica un codice a barre per questo
                  slot.
                </p>
              ) : (
                <>
                  <h3 className="compare-product-title">{product.productName}</h3>
                  <p className="brand-name">{product.brand || 'Marca non specificata'}</p>

                  {evaluation && (
                    <div className="section-divider">
                      <span className={getStatusBadgeClass(evaluation.status)}>
                        {formatStatusLabel(evaluation.status)}
                      </span>
                      {evaluation.reasons.length > 0 && (
                        <p className="action-hint section-divider">
                          {evaluation.reasons.join(' • ')}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="details-grid section-divider">
                    <div className="detail-section">
                      <h4>Allergeni rilevati ({product.allergensDetected?.length || 0})</h4>
                      <div className="badge-list">
                        {product.allergensDetected && product.allergensDetected.length > 0 ? (
                          product.allergensDetected.map((allergen) => (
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
                      <h4>Additivi rilevati ({product.additivesDetected?.length || 0})</h4>
                      <div className="badge-list">
                        {product.additivesDetected && product.additivesDetected.length > 0 ? (
                          product.additivesDetected.map((additive) => (
                            <span key={additive} className="tag-badge additive">
                              {additive}
                            </span>
                          ))
                        ) : (
                          <span className="tag-badge neutral">Nessun additivo rilevato</span>
                        )}
                      </div>
                    </div>

                    <div className="detail-section">
                      <h4>Ingredienti</h4>
                      <p className="ingredients-text">
                        {product.ingredientsText ||
                          'Elenco ingredienti non disponibile per questo prodotto.'}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </article>
          ))}
        </section>
      )}
    </>
  );
}
