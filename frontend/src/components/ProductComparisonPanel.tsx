import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { decodeBarcodeFromImage } from '../services/barcodeImageService';
import { analyzeLabelImage } from '../services/ocrService';
import {
  createScanHistoryItem,
  evaluateProductCompatibility,
  type CompatibilityStatus,
  type ScanHistoryItem,
  type UserDietaryProfile,
} from '../services/userDataService';
import {
  compareProductsWithAi,
  type CompareProductsAiResponse,
} from '../services/ingredientAnalysisService';
import {
  cleanAdditiveList,
  formatIngredientsText,
  translateAllergensToItalian,
} from '../utils/productTextUtils';

interface ProductComparisonPanelProps {
  isAuthenticated: boolean;
  scanHistory: ScanHistoryItem[];
  userProfile: UserDietaryProfile | null;
  loadingHistory: boolean;
  onLogin: () => Promise<void>;
  onRefreshHistory: () => Promise<void>;
  acquireIdToken: () => Promise<string | null>;
}

interface ProductSlotSelectorProps {
  slotLabel: string;
  selectedProduct: ScanHistoryItem | null;
  availableProducts: ScanHistoryItem[];
  isAuthenticated: boolean;
  loadingHistory: boolean;
  userProfile: UserDietaryProfile | null;
  onSelectProduct: (item: ScanHistoryItem) => void;
  onNewProductLoaded: (item: ScanHistoryItem) => void;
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
  return 'Nessun profilo alimentare impostato';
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

function getDropdownBadge(
  item: ScanHistoryItem,
  userProfile: UserDietaryProfile | null
): { label: string; className: string } {
  const translatedAllergens = translateAllergensToItalian(item.allergensDetected);
  const status: CompatibilityStatus = userProfile
    ? evaluateProductCompatibility(
        {
          ingredientsText: item.ingredientsText || '',
          allergens: translatedAllergens,
          additives: item.additivesDetected || [],
        },
        userProfile
      ).status
    : item.compatibilityStatus;

  if (status === 'compatible') {
    return { label: 'Compatibile', className: 'tag-badge success' };
  }
  if (status === 'warning') {
    return { label: 'Attenzione', className: 'tag-badge warning' };
  }
  if (status === 'incompatible') {
    return { label: 'Non adatto', className: 'tag-badge danger' };
  }

  const count = translatedAllergens.length;
  return {
    label: count === 0 ? '0 allergeni' : count === 1 ? '1 allergene' : `${count} allergeni`,
    className: count === 0 ? 'tag-badge safe' : 'tag-badge neutral',
  };
}

function ProductSlotSelector({
  slotLabel,
  selectedProduct,
  availableProducts,
  isAuthenticated,
  loadingHistory,
  userProfile,
  onSelectProduct,
  onNewProductLoaded,
  onLogin,
  onRefreshHistory,
  acquireIdToken,
}: ProductSlotSelectorProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [activePopover, setActivePopover] = useState<'none' | 'input' | 'dropdown'>('none');
  const [barcodeValue, setBarcodeValue] = useState('');
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [slotError, setSlotError] = useState<string | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setActivePopover('none');
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const persistIfAuthenticated = async (
    draft: Omit<ScanHistoryItem, 'id' | 'userId' | 'scannedAt'>
  ): Promise<ScanHistoryItem> => {
    const fallbackItem: ScanHistoryItem = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId: 'guest',
      scannedAt: new Date().toISOString(),
      ...draft,
    };

    if (!isAuthenticated) {
      return fallbackItem;
    }

    try {
      const idToken = await acquireIdToken();
      if (idToken) {
        const saved = await createScanHistoryItem(idToken, draft);
        void onRefreshHistory();
        return saved;
      }
    } catch {
      // Mantiene l'elemento disponibile in locale se il salvataggio cloud non riesce
    }

    return fallbackItem;
  };

  const fetchProductByCode = async (rawCode: string) => {
    const cleanCode = rawCode.trim();
    if (!cleanCode) return;

    setBusyMessage('Ricerca prodotto tramite codice a barre...');
    setSlotError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/products/${encodeURIComponent(cleanCode)}`, {
        headers: {
          'Ocp-Apim-Subscription-Key': API_SUBSCRIPTION_KEY,
        },
      });

      if (response.status === 404) {
        throw new Error(
          `Codice ${cleanCode} non trovato su Open Food Facts. Prova con la foto dell'etichetta OCR.`
        );
      }

      if (!response.ok) {
        throw new Error(`Errore HTTP ${response.status} dal gateway API Management.`);
      }

      const raw = await response.json();
      const prod = raw.product ? { ...raw.product, code: raw.code ?? cleanCode } : raw;

      const productName: string = prod.name || prod.product_name || `Prodotto ${cleanCode}`;
      const brand: string | undefined = prod.brand || prod.brands || undefined;
      const ingredientsText = formatIngredientsText(prod.ingredientsText || prod.ingredients_text);
      const allergensDetected = translateAllergensToItalian(prod.allergens);
      const additivesDetected = cleanAdditiveList(prod.additives);

      const evalResult = evaluateProductCompatibility(
        {
          ingredientsText,
          allergens: allergensDetected,
          additives: additivesDetected,
        },
        userProfile
      );

      const item = await persistIfAuthenticated({
        source: 'barcode',
        barcode: prod.barcode || prod.code || cleanCode,
        productName,
        brand,
        ingredientsText,
        allergensDetected,
        additivesDetected,
        compatibilityStatus: evalResult.status,
        compatibilityReasons: evalResult.reasons,
      });

      onNewProductLoaded(item);
      setBarcodeValue('');
      setActivePopover('none');
    } catch (err) {
      setSlotError(err instanceof Error ? err.message : 'Impossibile recuperare il prodotto.');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleBarcodeFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void fetchProductByCode(barcodeValue);
  };

  const handleBarcodePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBusyMessage('Lettura codice a barre dalla foto...');
    setSlotError(null);

    try {
      const decodedCode = await decodeBarcodeFromImage(file);
      setBarcodeValue(decodedCode);
      await fetchProductByCode(decodedCode);
    } catch (err) {
      setSlotError(
        err instanceof Error ? err.message : 'Impossibile leggere il codice a barre dalla foto.'
      );
      setBusyMessage(null);
    } finally {
      e.target.value = '';
    }
  };

  const handleLabelOcrPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBusyMessage('Analisi OCR e traduzione etichetta in corso...');
    setSlotError(null);

    try {
      const ocrResult = await analyzeLabelImage(file, setBusyMessage);
      const extracted = ocrResult.extracted;
      const ingredientsText = formatIngredientsText(
        extracted?.ingredientsText || ocrResult.rawText || ''
      );
      const allergensDetected = translateAllergensToItalian(extracted?.allergens || []);
      const productName =
        extracted?.productName?.trim() ||
        `Etichetta OCR (${new Date().toLocaleDateString('it-IT')})`;

      const evalResult = evaluateProductCompatibility(
        {
          ingredientsText,
          allergens: allergensDetected,
          additives: [],
        },
        userProfile
      );

      const item = await persistIfAuthenticated({
        source: 'ocr',
        productName,
        ingredientsText,
        allergensDetected,
        additivesDetected: [],
        compatibilityStatus: evalResult.status,
        compatibilityReasons: evalResult.reasons,
      });

      onNewProductLoaded(item);
      setActivePopover('none');
    } catch (err) {
      setSlotError(
        err instanceof Error ? err.message : "Errore durante l'analisi OCR dell'etichetta."
      );
    } finally {
      setBusyMessage(null);
      e.target.value = '';
    }
  };

  const isBusy = Boolean(busyMessage);

  return (
    <div className="compare-selector-box" ref={wrapperRef}>
      <span className="field-label">{slotLabel}</span>

      <div className={`compare-combo${activePopover !== 'none' ? ' is-open' : ''}`}>
        <button
          type="button"
          className="compare-combo-left"
          onClick={() => {
            setSlotError(null);
            setActivePopover((prev) => (prev === 'input' ? 'none' : 'input'));
          }}
          title="Clicca per inserire codice a barre o foto"
        >
          {selectedProduct ? (
            <span className="compare-combo-value">
              {selectedProduct.productName}
              {selectedProduct.brand ? ` (${selectedProduct.brand})` : ''}
            </span>
          ) : (
            <span className="compare-combo-placeholder">
              Inserisci codice a barre o carica foto...
            </span>
          )}
          <span className="compare-combo-hint">EAN / Foto</span>
        </button>

        <button
          type="button"
          className="compare-combo-arrow"
          aria-label={`Apri elenco prodotti salvati per ${slotLabel}`}
          aria-expanded={activePopover === 'dropdown'}
          onClick={() => {
            setSlotError(null);
            setActivePopover((prev) => (prev === 'dropdown' ? 'none' : 'dropdown'));
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
      </div>

      {activePopover === 'input' && (
        <div className="compare-popover" role="region" aria-label={`Acquisizione ${slotLabel}`}>
          <div className="compare-popover-header">
            <span className="compare-popover-title">
              Acquisisci {slotLabel} (codice EAN o foto)
            </span>
            <button
              type="button"
              className="compare-popover-close"
              onClick={() => setActivePopover('none')}
              disabled={isBusy}
            >
              Chiudi
            </button>
          </div>

          <form onSubmit={handleBarcodeFormSubmit} className="compare-inline-form">
            <input
              type="text"
              inputMode="numeric"
              className="text-input"
              placeholder="Inserisci codice a barre (es. 3017620422003)"
              value={barcodeValue}
              onChange={(e) => setBarcodeValue(e.target.value)}
              disabled={isBusy}
              autoFocus
            />
            <button type="submit" className="btn btn-primary" disabled={isBusy || !barcodeValue.trim()}>
              Cerca
            </button>
          </form>

          <div className="compare-photo-actions">
            <label className="btn btn-secondary" aria-disabled={isBusy}>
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
                <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                <line x1="8" y1="9" x2="8" y2="15" />
                <line x1="12" y1="9" x2="12" y2="15" />
                <line x1="16" y1="9" x2="16" y2="15" />
              </svg>
              Foto codice a barre
              <input
                type="file"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                capture="environment"
                onChange={handleBarcodePhotoUpload}
                disabled={isBusy}
                hidden
              />
            </label>

            <label className="btn btn-secondary" aria-disabled={isBusy}>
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
              Foto etichetta OCR
              <input
                type="file"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                capture="environment"
                onChange={handleLabelOcrPhotoUpload}
                disabled={isBusy}
                hidden
              />
            </label>
          </div>

          {busyMessage && (
            <p className="action-hint section-divider" role="status">
              {busyMessage}
            </p>
          )}

          {slotError && (
            <div className="alert error section-divider" role="alert">
              <p className="alert-body">{slotError}</p>
            </div>
          )}
        </div>
      )}

      {activePopover === 'dropdown' && (
        <div className="compare-popover" role="listbox" aria-label={`Storico prodotti ${slotLabel}`}>
          <div className="compare-popover-header">
            <span className="compare-popover-title">Prodotti analizzati (Cosmos DB)</span>
            <button
              type="button"
              className="compare-popover-close"
              onClick={() => setActivePopover('none')}
            >
              Chiudi
            </button>
          </div>

          {loadingHistory && availableProducts.length === 0 ? (
            <p className="action-hint">Caricamento storico scansioni...</p>
          ) : availableProducts.length > 0 ? (
            <ul className="compare-dropdown-list">
              {availableProducts.map((item) => {
                const isSelected = selectedProduct?.id === item.id;
                const badge = getDropdownBadge(item, userProfile);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`compare-dropdown-item${isSelected ? ' selected' : ''}`}
                      onClick={() => {
                        onSelectProduct(item);
                        setActivePopover('none');
                      }}
                    >
                      <span className="compare-dropdown-item-main">
                        <span className="compare-dropdown-item-name">
                          {item.productName} {item.brand ? `(${item.brand})` : ''}
                        </span>
                        <span className="compare-dropdown-item-sub">
                          {formatSourceLabel(item.source)}
                          {item.barcode ? ` • EAN: ${item.barcode}` : ''}
                        </span>
                      </span>
                      <span className={badge.className}>{badge.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="form-stack">
              <p className="action-hint">
                {isAuthenticated
                  ? 'Nessun prodotto salvato nello storico. Clicca sul lato sinistro del box per inserire un codice EAN o caricare una foto.'
                  : 'Accedi con Microsoft per caricare i prodotti salvati nello storico oppure clicca sul lato sinistro del box per inserire un codice EAN o una foto.'}
              </p>
              {!isAuthenticated && (
                <button type="button" className="btn btn-primary" onClick={() => void onLogin()}>
                  Accedi con Microsoft
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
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

  const leftAllergens = useMemo(
    () => (leftProduct ? translateAllergensToItalian(leftProduct.allergensDetected) : []),
    [leftProduct]
  );

  const rightAllergens = useMemo(
    () => (rightProduct ? translateAllergensToItalian(rightProduct.allergensDetected) : []),
    [rightProduct]
  );

  const leftCleanIngredients = useMemo(
    () => (leftProduct ? formatIngredientsText(leftProduct.ingredientsText) : ''),
    [leftProduct]
  );

  const rightCleanIngredients = useMemo(
    () => (rightProduct ? formatIngredientsText(rightProduct.ingredientsText) : ''),
    [rightProduct]
  );

  const leftEvaluation = useMemo(() => {
    if (!leftProduct) return null;
    if (userProfile) {
      return evaluateProductCompatibility(
        {
          ingredientsText: leftCleanIngredients,
          allergens: leftAllergens,
          additives: leftProduct.additivesDetected || [],
        },
        userProfile
      );
    }
    return {
      status: leftProduct.compatibilityStatus,
      reasons: leftProduct.compatibilityReasons || [],
    };
  }, [leftProduct, userProfile, leftCleanIngredients, leftAllergens]);

  const rightEvaluation = useMemo(() => {
    if (!rightProduct) return null;
    if (userProfile) {
      return evaluateProductCompatibility(
        {
          ingredientsText: rightCleanIngredients,
          allergens: rightAllergens,
          additives: rightProduct.additivesDetected || [],
        },
        userProfile
      );
    }
    return {
      status: rightProduct.compatibilityStatus,
      reasons: rightProduct.compatibilityReasons || [],
    };
  }, [rightProduct, userProfile, rightCleanIngredients, rightAllergens]);

  const comparisonSummary = useMemo(() => {
    if (!leftProduct || !rightProduct) return null;

    const leftAllergensCount = leftAllergens.length;
    const rightAllergensCount = rightAllergens.length;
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
  }, [leftProduct, rightProduct, leftAllergens, rightAllergens, leftEvaluation, rightEvaluation]);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResultState, setAiResultState] = useState<{
    pairKey: string;
    data: CompareProductsAiResponse;
  } | null>(null);

  const currentPairKey =
    leftProduct && rightProduct ? `${leftProduct.id}::${rightProduct.id}` : null;

  const activeAiComparison =
    currentPairKey && aiResultState?.pairKey === currentPairKey
      ? aiResultState.data
      : null;

  const handleGenerateAiComparison = async () => {
    if (!leftProduct || !rightProduct || !currentPairKey) return;

    setAiLoading(true);
    setAiError(null);

    try {
      const response = await compareProductsWithAi({
        productA: {
          productName: leftProduct.productName,
          brand: leftProduct.brand,
          ingredientsText: leftCleanIngredients || leftProduct.ingredientsText || '',
          allergens: leftAllergens,
          additives: leftProduct.additivesDetected || [],
          compatibilityStatus: leftEvaluation?.status || leftProduct.compatibilityStatus,
        },
        productB: {
          productName: rightProduct.productName,
          brand: rightProduct.brand,
          ingredientsText: rightCleanIngredients || rightProduct.ingredientsText || '',
          allergens: rightAllergens,
          additives: rightProduct.additivesDetected || [],
          compatibilityStatus: rightEvaluation?.status || rightProduct.compatibilityStatus,
        },
        userPreferences: userProfile
          ? {
              allergies: userProfile.allergies,
              intolerances: userProfile.intolerances,
              dietaryPreferences: userProfile.dietaryPreferences,
              avoidAdditives: userProfile.avoidAdditives,
            }
          : undefined,
      });

      setAiResultState({ pairKey: currentPairKey, data: response });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Impossibile generare il commento comparativo AI in questo momento.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <>
      <section className="card">
        <div className="card-header">
          <span className="card-eyebrow">CONFRONTO MULTIMODALE E STORICO COSMOS DB</span>
          <h2 className="card-title">Confronto Affiancato tra Due Prodotti</h2>
          <p className="card-subtitle">
            Premi la freccia a destra di ciascun box per scegliere dallo storico salvato, oppure
            clicca sul lato sinistro per inserire un codice a barre o caricare una foto di codice a
            barre o etichetta.
          </p>
        </div>

        <div className="compare-selectors">
          <ProductSlotSelector
            slotLabel="Prodotto A"
            selectedProduct={leftProduct}
            availableProducts={availableProducts}
            isAuthenticated={isAuthenticated}
            loadingHistory={loadingHistory}
            userProfile={userProfile}
            onSelectProduct={(item) => setSelectedLeftId(item.id)}
            onNewProductLoaded={(item) => {
              setAdHocItems((prev) => [item, ...prev]);
              setSelectedLeftId(item.id);
            }}
            onLogin={onLogin}
            onRefreshHistory={onRefreshHistory}
            acquireIdToken={acquireIdToken}
          />

          <div className="compare-vertical-divider" aria-hidden="true" />

          <ProductSlotSelector
            slotLabel="Prodotto B"
            selectedProduct={rightProduct}
            availableProducts={availableProducts}
            isAuthenticated={isAuthenticated}
            loadingHistory={loadingHistory}
            userProfile={userProfile}
            onSelectProduct={(item) => setSelectedRightId(item.id)}
            onNewProductLoaded={(item) => {
              setAdHocItems((prev) => [item, ...prev]);
              setSelectedRightId(item.id);
            }}
            onLogin={onLogin}
            onRefreshHistory={onRefreshHistory}
            acquireIdToken={acquireIdToken}
          />
        </div>
      </section>

      {leftProduct && rightProduct && comparisonSummary && (
        <>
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
            <div style={{ width: '100%' }}>
              <span className="alert-title">Sintesi del confronto</span>
              <p className="alert-body">{comparisonSummary.join(' ')}</p>
              <div className="action-row" style={{ marginTop: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleGenerateAiComparison()}
                  disabled={aiLoading}
                >
                  {aiLoading
                    ? 'Generazione commento AI in corso...'
                    : activeAiComparison
                      ? 'Rigenera commento comparativo AI'
                      : 'Genera commento comparativo con AI'}
                </button>
              </div>
            </div>
          </div>

          {!aiLoading && aiError && (
            <div className="alert error" role="alert">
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
                <span className="alert-title">Nota commento comparativo AI</span>
                <p className="alert-body">{aiError}</p>
              </div>
            </div>
          )}

          {!aiLoading && activeAiComparison && (
            <section className="card">
              <div className="card-header">
                <div className="meta-top">
                  <span className="card-eyebrow">COMMENTO COMPARATIVO AI • AZURE OPENAI</span>
                  <span
                    className={
                      activeAiComparison.comparison.preferredChoice === 'pareggio'
                        ? 'tag-badge neutral'
                        : 'tag-badge success'
                    }
                  >
                    {activeAiComparison.comparison.preferredChoice === 'A'
                      ? `Scelta consigliata: Prodotto A (${activeAiComparison.productAName})`
                      : activeAiComparison.comparison.preferredChoice === 'B'
                        ? `Scelta consigliata: Prodotto B (${activeAiComparison.productBName})`
                        : 'Sostanziale parità'}
                  </span>
                </div>
                <h3 className="card-title">{activeAiComparison.comparison.headline}</h3>
                <p className="card-subtitle">
                  {activeAiComparison.comparison.comparisonSummary}
                </p>
              </div>

              {activeAiComparison.comparison.keyDifferences?.length > 0 && (
                <div className="detail-section">
                  <h4>Differenze principali rilevate</h4>
                  <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.25rem' }}>
                    {activeAiComparison.comparison.keyDifferences.map((diff, idx) => (
                      <li key={idx} style={{ marginBottom: '0.3rem' }}>
                        {diff}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeAiComparison.comparison.profileNote && (
                <div className="alert info section-divider" role="status">
                  <div>
                    <span className="alert-title">Compatibilità con il tuo profilo</span>
                    <p className="alert-body">{activeAiComparison.comparison.profileNote}</p>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {(leftProduct || rightProduct) && (
        <section className="compare-grid">
          {[
            {
              slot: 'Prodotto A',
              product: leftProduct,
              allergens: leftAllergens,
              cleanIngredients: leftCleanIngredients,
              evaluation: leftEvaluation,
            },
            {
              slot: 'Prodotto B',
              product: rightProduct,
              allergens: rightAllergens,
              cleanIngredients: rightCleanIngredients,
              evaluation: rightEvaluation,
            },
          ].map(({ slot, product, allergens, cleanIngredients, evaluation }) => (
            <article key={slot} className="card compare-card">
              <div className="meta-top">
                <span className="barcode-tag">{slot}</span>
                {product && <span className="source-tag">{formatSourceLabel(product.source)}</span>}
                {product?.barcode && <span className="barcode-tag">EAN: {product.barcode}</span>}
              </div>

              {!product ? (
                <p className="card-subtitle section-divider">
                  Usa il selettore in alto per scegliere dallo storico o acquisire un prodotto via
                  codice a barre o foto.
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
                      <h4>Allergeni rilevati ({allergens.length})</h4>
                      <div className="badge-list">
                        {allergens.length > 0 ? (
                          allergens.map((allergen) => (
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
                        {cleanIngredients ||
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
