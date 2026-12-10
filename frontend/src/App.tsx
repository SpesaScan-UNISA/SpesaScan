import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { InteractionRequiredAuthError } from '@azure/msal-browser';
import { useIsAuthenticated, useMsal } from '@azure/msal-react';
import { LabelOcrScanner } from './components/LabelOcrScanner';
import { IngredientsAnalyzer } from './components/IngredientsAnalyzer';
import { UserProfilePanel } from './components/UserProfilePanel';
import { ProductComparisonPanel } from './components/ProductComparisonPanel';
import { isEntraConfigured, loginRequest } from './config/msalConfig';
import { decodeBarcodeFromImage } from './services/barcodeImageService';
import { translateTextToItalian } from './services/translationService';
import {
  createScanHistoryItem,
  evaluateProductCompatibility,
  getScanHistory,
  getUserProfile,
  saveUserProfile,
  type CompatibilityEvaluation,
  type ScanHistoryItem,
  type UserDietaryProfile,
} from './services/userDataService';
import './App.css';

interface ProductData {
  barcode?: string;
  code?: string;
  source?: string;
  name?: string;
  product_name?: string;
  brand?: string;
  brands?: string;
  nutriscore?: string | null;
  nutriscore_grade?: string;
  novaGroup?: number | string | null;
  nova_group?: number | string;
  ingredientsText?: string;
  ingredients_text?: string;
  allergens?: string[] | string;
  additives?: string[] | string;
  imageUrl?: string | null;
  image_url?: string;
  [key: string]: unknown;
}

type ActiveMode = 'barcode' | 'ocr' | 'profile' | 'compare';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/$/, '') ?? '';
const API_SUBSCRIPTION_KEY = (import.meta.env.VITE_APIM_SUBSCRIPTION_KEY as string | undefined)?.trim() ?? '';

const SAMPLE_BARCODES = [
  { label: 'Nutella', code: '3017620422003' },
  { label: 'Spaghetti Barilla', code: '8076809513753' },
  { label: 'Coca-Cola', code: '5449000000996' },
];

const ALLERGEN_TRANSLATIONS_IT: Record<string, string> = {
  gluten: 'Glutine',
  glutine: 'Glutine',
  wheat: 'Frumento (grano)',
  ble: 'Frumento (grano)',
  'blé': 'Frumento (grano)',
  rye: 'Segale',
  seigle: 'Segale',
  barley: 'Orzo',
  orge: 'Orzo',
  oats: 'Avena',
  avoine: 'Avena',
  spelt: 'Farro',
  'épeautre': 'Farro',
  kamut: 'Grano khorasan (Kamut)',
  crustaceans: 'Crostacei',
  crustacean: 'Crostacei',
  'crustacés': 'Crostacei',
  eggs: 'Uova',
  egg: 'Uova',
  'œufs': 'Uova',
  oeufs: 'Uova',
  fish: 'Pesce',
  fishes: 'Pesce',
  poisson: 'Pesce',
  poissons: 'Pesce',
  peanuts: 'Arachidi',
  peanut: 'Arachidi',
  arachides: 'Arachidi',
  arachide: 'Arachidi',
  soybeans: 'Soia',
  soybean: 'Soia',
  soy: 'Soia',
  soya: 'Soia',
  soja: 'Soia',
  milk: 'Latte',
  lait: 'Latte',
  lactose: 'Lattosio',
  nuts: 'Frutta a guscio',
  'tree nuts': 'Frutta a guscio',
  'fruits à coque': 'Frutta a guscio',
  almonds: 'Mandorle',
  almond: 'Mandorle',
  amandes: 'Mandorle',
  hazelnuts: 'Nocciole',
  hazelnut: 'Nocciole',
  noisettes: 'Nocciole',
  walnuts: 'Noci',
  walnut: 'Noci',
  noix: 'Noci',
  cashews: 'Anacardi',
  cashew: 'Anacardi',
  'noix de cajou': 'Anacardi',
  'pecan nuts': 'Noci di pecan',
  pecans: 'Noci di pecan',
  'noix de pécan': 'Noci di pecan',
  'brazil nuts': 'Noci del Brasile',
  'noix du brésil': 'Noci del Brasile',
  'pistachio nuts': 'Pistacchi',
  pistachios: 'Pistacchi',
  pistache: 'Pistacchi',
  'macadamia nuts': 'Noci di macadamia',
  'noix de macadamia': 'Noci di macadamia',
  celery: 'Sedano',
  'céleri': 'Sedano',
  mustard: 'Senape',
  moutarde: 'Senape',
  'sesame seeds': 'Semi di sesamo',
  sesame: 'Semi di sesamo',
  'graines de sésame': 'Semi di sesamo',
  'sulphur dioxide and sulphites': 'Anidride solforosa e solfiti',
  'sulfur dioxide and sulfites': 'Anidride solforosa e solfiti',
  sulphites: 'Solfiti',
  sulfites: 'Solfiti',
  'anhydride sulfureux et sulfites': 'Anidride solforosa e solfiti',
  lupin: 'Lupini',
  lupins: 'Lupini',
  molluscs: 'Molluschi',
  mollusks: 'Molluschi',
  mollusques: 'Molluschi',
};

function getNutriscoreTone(grade: string): 'success' | 'warning' | 'danger' | 'info' {
  const normalized = grade.toUpperCase();
  if (normalized === 'A' || normalized === 'B') return 'success';
  if (normalized === 'C') return 'warning';
  if (normalized === 'D' || normalized === 'E') return 'danger';
  return 'info';
}

function getNovaTone(nova: number | string): 'success' | 'warning' | 'danger' | 'info' {
  const num = Number(nova);
  if (num === 1 || num === 2) return 'success';
  if (num === 3) return 'warning';
  if (num === 4) return 'danger';
  return 'info';
}

function translateAllergensToItalian(raw: string[] | string | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  const translated = items
    .map((item) => item.trim().replace(/^[a-z]{2}:/i, '').replace(/[-_]+/g, ' ').trim())
    .filter((item) => Boolean(item) && item.toLowerCase() !== 'none')
    .map((item) => {
      const key = item.toLowerCase();
      return ALLERGEN_TRANSLATIONS_IT[key] ?? item.charAt(0).toUpperCase() + item.slice(1);
    });

  return Array.from(new Set(translated));
}

function cleanAdditiveList(raw: string[] | string | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  const cleaned = items
    .map((item) => item.trim().replace(/^[a-z]{2}:/i, '').replace(/[-_]+/g, ' ').trim().toUpperCase())
    .filter(Boolean);

  return Array.from(new Set(cleaned));
}

export default function App() {
  const { instance, accounts } = useMsal();
  const isAuthenticated = useIsAuthenticated();
  const activeAccount = instance.getActiveAccount() || accounts[0] || null;

  const [activeMode, setActiveMode] = useState<ActiveMode>('barcode');
  const [barcode, setBarcode] = useState('');
  const [product, setProduct] = useState<ProductData | null>(null);
  const [compatibility, setCompatibility] = useState<CompatibilityEvaluation | null>(null);
  const [showAiAnalyzer, setShowAiAnalyzer] = useState(false);
  const [loading, setLoading] = useState(false);
  const [decodingBarcodePhoto, setDecodingBarcodePhoto] = useState(false);
  const [detectedFromPhoto, setDetectedFromPhoto] = useState<string | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [translatingIngredients, setTranslatingIngredients] = useState(false);
  const [translatedIngredientsText, setTranslatedIngredientsText] = useState<string | null>(null);
  const [detectedIngredientsLang, setDetectedIngredientsLang] = useState<string | null>(null);
  const [translationError, setTranslationError] = useState<string | null>(null);

  const [userProfile, setUserProfile] = useState<UserDietaryProfile | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanHistoryItem[]>([]);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaveSuccess, setProfileSaveSuccess] = useState(false);
  const [savedToHistoryBanner, setSavedToHistoryBanner] = useState(false);

  const acquireIdToken = useCallback(async (): Promise<string | null> => {
    const account = instance.getActiveAccount() || accounts[0];
    if (!account) return null;

    try {
      const result = await instance.acquireTokenSilent({
        ...loginRequest,
        account,
      });
      return result.idToken;
    } catch (err) {
      if (err instanceof InteractionRequiredAuthError) {
        const result = await instance.acquireTokenPopup({
          ...loginRequest,
          account,
        });
        return result.idToken;
      }
      throw err;
    }
  }, [instance, accounts]);

  const loadUserCloudData = useCallback(async () => {
    if (!isAuthenticated) {
      setUserProfile(null);
      setScanHistory([]);
      return;
    }

    setLoadingProfile(true);
    setProfileError(null);

    try {
      const idToken = await acquireIdToken();
      if (!idToken) return;

      const [profileResult, historyResult] = await Promise.allSettled([
        getUserProfile(idToken),
        getScanHistory(idToken, 25),
      ]);

      if (profileResult.status === 'fulfilled') {
        setUserProfile(profileResult.value);
      } else {
        setProfileError(
          profileResult.reason instanceof Error
            ? profileResult.reason.message
            : 'Impossibile caricare il profilo.'
        );
      }

      if (historyResult.status === 'fulfilled') {
        setScanHistory(historyResult.value);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Errore autenticazione Entra ID';
      setProfileError(msg);
    } finally {
      setLoadingProfile(false);
    }
  }, [isAuthenticated, acquireIdToken]);

  useEffect(() => {
    void loadUserCloudData();
  }, [loadUserCloudData]);

  const handleLogin = async () => {
    if (!isEntraConfigured) {
      setError('Configurazione Entra ID mancante (VITE_ENTRA_CLIENT_ID / VITE_ENTRA_TENANT_ID).');
      return;
    }

    try {
      const response = await instance.loginPopup(loginRequest);
      if (response.account) {
        instance.setActiveAccount(response.account);
      }
    } catch {
      await instance.loginRedirect(loginRequest);
    }
  };

  const handleLogout = async () => {
    await instance.logoutPopup({
      account: activeAccount || undefined,
      postLogoutRedirectUri: window.location.origin,
    });
    setUserProfile(null);
    setScanHistory([]);
    setCompatibility(null);
    setSavedToHistoryBanner(false);
  };

  const handleSaveProfile = async (
    updated: Omit<UserDietaryProfile, 'id' | 'userId' | 'email' | 'displayName' | 'updatedAt'>
  ) => {
    setSavingProfile(true);
    setProfileError(null);
    setProfileSaveSuccess(false);

    try {
      const idToken = await acquireIdToken();
      if (!idToken) {
        throw new Error('Sessione utente non valida. Effettua nuovamente il login.');
      }

      const saved = await saveUserProfile(idToken, updated);
      setUserProfile(saved);
      setProfileSaveSuccess(true);

      if (product) {
        const evalResult = evaluateProductCompatibility(
          {
            ingredientsText:
              translatedIngredientsText || product.ingredientsText || product.ingredients_text || '',
            allergens: translateAllergensToItalian(product.allergens),
            additives: cleanAdditiveList(product.additives),
          },
          saved
        );
        setCompatibility(evalResult);
      }
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : 'Errore durante il salvataggio del profilo.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const switchMode = (nextMode: ActiveMode) => {
    setActiveMode(nextMode);
    setError(null);
    setNotFoundCode(null);
    setDetectedFromPhoto(null);
    setShowAiAnalyzer(false);
    setProfileSaveSuccess(false);
    setTranslationError(null);
  };

  const searchProduct = async (codeToSearch: string) => {
    const cleanCode = codeToSearch.trim();
    if (!cleanCode) return;

    setLoading(true);
    setError(null);
    setNotFoundCode(null);
    setProduct(null);
    setCompatibility(null);
    setSavedToHistoryBanner(false);
    setShowAiAnalyzer(false);
    setTranslatedIngredientsText(null);
    setDetectedIngredientsLang(null);
    setTranslationError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/products/${encodeURIComponent(cleanCode)}`, {
        headers: {
          'Ocp-Apim-Subscription-Key': API_SUBSCRIPTION_KEY,
        },
      });

      if (response.status === 404) {
        setNotFoundCode(cleanCode);
        return;
      }

      if (!response.ok) {
        throw new Error(`Errore HTTP ${response.status} dal gateway API Management`);
      }

      const data = await response.json();
      const normalized: ProductData = data.product ? { ...data.product, code: data.code ?? cleanCode } : data;
      setProduct(normalized);

      const normalizedName = normalized.name || normalized.product_name || `Prodotto ${cleanCode}`;
      const normalizedBrand = normalized.brand || normalized.brands;
      const normalizedIngredients = normalized.ingredientsText || normalized.ingredients_text || '';
      const normalizedAllergens = translateAllergensToItalian(normalized.allergens);
      const normalizedAdditives = cleanAdditiveList(normalized.additives);

      const evalResult = evaluateProductCompatibility(
        {
          ingredientsText: normalizedIngredients,
          allergens: normalizedAllergens,
          additives: normalizedAdditives,
        },
        userProfile
      );
      setCompatibility(evalResult);

      if (isAuthenticated) {
        try {
          const idToken = await acquireIdToken();
          if (idToken) {
            const savedScan = await createScanHistoryItem(idToken, {
              source: 'barcode',
              barcode: normalized.barcode || normalized.code || cleanCode,
              productName: normalizedName,
              brand: normalizedBrand,
              ingredientsText: normalizedIngredients,
              allergensDetected: normalizedAllergens,
              additivesDetected: normalizedAdditives,
              compatibilityStatus: evalResult.status,
              compatibilityReasons: evalResult.reasons,
            });
            setScanHistory((prev) => [savedScan, ...prev]);
            setSavedToHistoryBanner(true);
          }
        } catch {
          // Non bloccare la visualizzazione del prodotto se il salvataggio storico fallisce
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Errore di rete sconosciuto';
      setError(`Impossibile contattare il backend: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleTranslateIngredients = async () => {
    const sourceText = (product?.ingredientsText || product?.ingredients_text || '').trim();
    if (!sourceText || !product) return;

    setTranslatingIngredients(true);
    setTranslationError(null);

    try {
      const translation = await translateTextToItalian(sourceText, 'it');
      setDetectedIngredientsLang(translation.detectedLanguage);
      const finalText = translation.translatedText || sourceText;
      setTranslatedIngredientsText(finalText);

      const evalResult = evaluateProductCompatibility(
        {
          ingredientsText: finalText,
          allergens: translateAllergensToItalian(product.allergens),
          additives: cleanAdditiveList(product.additives),
        },
        userProfile
      );
      setCompatibility(evalResult);
    } catch (err) {
      setTranslationError(
        err instanceof Error ? err.message : 'Impossibile tradurre gli ingredienti.'
      );
    } finally {
      setTranslatingIngredients(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setDetectedFromPhoto(null);
    void searchProduct(barcode);
  };

  const handleSampleClick = (sampleCode: string) => {
    setBarcode(sampleCode);
    setDetectedFromPhoto(null);
    void searchProduct(sampleCode);
  };

  const handleBarcodePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setDecodingBarcodePhoto(true);
    setError(null);
    setNotFoundCode(null);
    setProduct(null);
    setCompatibility(null);
    setSavedToHistoryBanner(false);
    setDetectedFromPhoto(null);
    setShowAiAnalyzer(false);
    setTranslatedIngredientsText(null);
    setDetectedIngredientsLang(null);
    setTranslationError(null);

    try {
      const decodedCode = await decodeBarcodeFromImage(file);
      setBarcode(decodedCode);
      setDetectedFromPhoto(decodedCode);
      await searchProduct(decodedCode);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Impossibile leggere il codice a barre dalla foto.';
      setError(message);
    } finally {
      setDecodingBarcodePhoto(false);
      e.target.value = '';
    }
  };

  const rawProductName = product?.name || product?.product_name || '';
  const rawIngredientsText = product?.ingredientsText || product?.ingredients_text || '';
  const effectiveIngredientsText = translatedIngredientsText || rawIngredientsText;

  const displayName = rawProductName || 'Nome prodotto non disponibile';
  const displayBrand = product?.brand || product?.brands || 'Marca non specificata';
  const displayNutri = (product?.nutriscore || product?.nutriscore_grade || 'N/D').toString().toUpperCase();
  const displayNova = product?.novaGroup ?? product?.nova_group;
  const displayIngredients =
    effectiveIngredientsText || 'Elenco ingredienti non disponibile per questo prodotto.';
  const displayImage = product?.imageUrl || product?.image_url;

  const allergenList = translateAllergensToItalian(product?.allergens);
  const additiveList = cleanAdditiveList(product?.additives);
  const isBusy = loading || decodingBarcodePhoto;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-mark">
            <span className="brand-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 7V5a2 2 0 0 1 2-2h2" />
                <path d="M17 3h2a2 2 0 0 1 2 2v2" />
                <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
                <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
                <line x1="7" y1="8" x2="7" y2="16" />
                <line x1="11" y1="8" x2="11" y2="16" />
                <line x1="15" y1="8" x2="15" y2="16" />
                <line x1="18" y1="8" x2="18" y2="16" />
              </svg>
            </span>
            <div>
              <h1 className="brand-title">SpesaScan</h1>
              <p className="brand-tagline">Analisi intelligente di etichette, ingredienti e allergeni</p>
            </div>
          </div>

          <div className="auth-bar">
            {isAuthenticated && activeAccount ? (
              <>
                <span className="user-pill" title={activeAccount.username}>
                  {activeAccount.name || activeAccount.username}
                </span>
                <button type="button" className="btn btn-secondary" onClick={handleLogout}>
                  Esci
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleLogin}>
                Accedi con Microsoft
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="container">
        <section className="hero-intro">
          <h2>Controlla cosa metti nel carrello</h2>
          <p>
            Inserisci il codice a barre di un prodotto alimentare oppure scatta una foto per
            verificare ingredienti, allergeni, additivi e compatibilità con il tuo profilo.
          </p>
        </section>

        <nav className="mode-tabs" aria-label="Funzionalità SpesaScan">
          <button
            type="button"
            className={`mode-tab${activeMode === 'barcode' ? ' active' : ''}`}
            onClick={() => switchMode('barcode')}
          >
            Codice a barre
          </button>
          <button
            type="button"
            className={`mode-tab${activeMode === 'ocr' ? ' active' : ''}`}
            onClick={() => switchMode('ocr')}
          >
            Foto etichetta OCR
          </button>
          <button
            type="button"
            className={`mode-tab${activeMode === 'profile' ? ' active' : ''}`}
            onClick={() => switchMode('profile')}
          >
            Profilo alimentare
          </button>
          <button
            type="button"
            className={`mode-tab${activeMode === 'compare' ? ' active' : ''}`}
            onClick={() => switchMode('compare')}
          >
            Confronto prodotti
          </button>
        </nav>

        {activeMode === 'barcode' && (
          <>
            <section className="card">
              <form onSubmit={handleSubmit}>
                <label htmlFor="barcode-input" className="field-label">
                  Codice a barre prodotto (EAN / UPC)
                </label>
                <div className="search-form">
                  <div className="input-wrapper">
                    <span className="input-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      </svg>
                    </span>
                    <input
                      id="barcode-input"
                      type="text"
                      inputMode="numeric"
                      className="text-input with-icon"
                      placeholder="Es. 3017620422003"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                      required
                    />
                  </div>
                  <button type="submit" className="btn btn-primary" disabled={isBusy}>
                    {loading ? 'Analisi in corso...' : 'Scansiona'}
                  </button>
                </div>
              </form>

              <div className="action-row section-divider">
                <label className="btn btn-primary" aria-disabled={isBusy}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                  {decodingBarcodePhoto
                    ? 'Lettura codice a barre...'
                    : 'Scatta o carica foto codice a barre'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                    capture="environment"
                    onChange={handleBarcodePhotoChange}
                    disabled={isBusy}
                    hidden
                  />
                </label>

                <span className="action-hint">
                  Formati accettati: <strong>JPG / JPEG, PNG</strong>
                </span>
              </div>

              <div className="chip-row section-divider">
                <span className="action-hint">Prodotti di esempio:</span>
                {SAMPLE_BARCODES.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className="chip"
                    onClick={() => handleSampleClick(item.code)}
                    disabled={isBusy}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>

            {isBusy && (
              <div className="alert info" role="status">
                <span className="alert-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                </span>
                <div>
                  <span className="alert-title">Operazione in corso</span>
                  <p className="alert-body">
                    {decodingBarcodePhoto
                      ? 'Rilevamento del codice a barre dalla foto selezionata...'
                      : 'Recupero dati nutrizionali e ingredienti dal catalogo...'}
                  </p>
                </div>
              </div>
            )}

            {!isBusy && detectedFromPhoto && (
              <div className="alert info" role="status">
                <span className="alert-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                <div>
                  <span className="alert-title">Codice a barre rilevato dalla foto</span>
                  <p className="alert-body">
                    Codice EAN/UPC identificato: <strong>{detectedFromPhoto}</strong>
                  </p>
                </div>
              </div>
            )}

            {!isBusy && error && (
              <div className="alert error" role="alert">
                <span className="alert-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                </span>
                <div>
                  <span className="alert-title">Avviso scansione</span>
                  <p className="alert-body">{error}</p>
                </div>
              </div>
            )}

            {!isBusy && notFoundCode && (
              <div className="alert warning" role="status">
                <span className="alert-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                </span>
                <div className="form-stack">
                  <div>
                    <span className="alert-title">
                      Prodotto non presente nel catalogo ({notFoundCode})
                    </span>
                    <p className="alert-body">
                      Il codice a barre non è stato trovato su Open Food Facts. Puoi fotografare
                      direttamente l&apos;etichetta con Azure AI OCR.
                    </p>
                  </div>
                  <div className="action-row">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => switchMode('ocr')}
                    >
                      Vai a Foto etichetta OCR
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!isBusy && product && compatibility && compatibility.status !== 'unknown' && (
              <div
                className={`alert ${
                  compatibility.status === 'compatible'
                    ? 'success'
                    : compatibility.status === 'warning'
                    ? 'warning'
                    : 'error'
                }`}
                role="status"
              >
                <span className="alert-icon" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </span>
                <div>
                  <span className="alert-title">
                    {compatibility.status === 'compatible'
                      ? 'Prodotto compatibile con il tuo profilo alimentare'
                      : compatibility.status === 'warning'
                      ? 'Attenzione: verifica gli ingredienti per il tuo profilo'
                      : 'Allerta: prodotto NON compatibile con il tuo profilo'}
                  </span>
                  <p className="alert-body">{compatibility.reasons.join(' • ')}</p>
                </div>
              </div>
            )}

            {!isBusy && product && (
              <section className="card">
                <div className="product-layout">
                  <div className="result-header product-sidebar">
                    {displayImage && (
                      <div className="product-img-frame">
                        <img src={displayImage} alt={displayName} className="product-img" />
                      </div>
                    )}

                    <div className="result-meta">
                      <div className="meta-top">
                        <span className="barcode-tag">EAN: {product.barcode || product.code || barcode}</span>
                        <span className="source-tag">Open Food Facts</span>
                        {savedToHistoryBanner && (
                          <span className="tag-badge success">Salvato nello storico</span>
                        )}
                      </div>
                      <h3>{displayName}</h3>
                      <p className="brand-name">{displayBrand}</p>

                      <div className="scores-row">
                        <span className={`metric-badge ${getNutriscoreTone(displayNutri)}`}>
                          Nutri-Score: <strong>{displayNutri}</strong>
                        </span>
                        {displayNova !== undefined && displayNova !== null && displayNova !== '' && (
                          <span className={`metric-badge ${getNovaTone(displayNova)}`}>
                            Gruppo NOVA: <strong>{displayNova}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="details-grid">
                    <div className="detail-section">
                      <h4>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                          <line x1="16" y1="13" x2="8" y2="13" />
                          <line x1="16" y1="17" x2="8" y2="17" />
                        </svg>
                        Ingredienti dichiarati
                      </h4>
                      {detectedIngredientsLang && (
                        <div className="chip-row">
                          <span className="tag-badge info">
                            Lingua rilevata: {detectedIngredientsLang.toUpperCase()}
                            {detectedIngredientsLang.toLowerCase() !== 'it'
                              ? ' • Tradotto in italiano'
                              : ' • Già in italiano'}
                          </span>
                        </div>
                      )}
                      <p className="ingredients-text">{displayIngredients}</p>
                      {rawIngredientsText && (
                        <div className="action-row section-divider">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => void handleTranslateIngredients()}
                            disabled={translatingIngredients}
                          >
                            {translatingIngredients
                              ? 'Traduzione con Azure AI...'
                              : translatedIngredientsText
                              ? 'Aggiorna traduzione (Azure AI)'
                              : 'Traduci ingredienti in italiano (Azure AI)'}
                          </button>
                        </div>
                      )}
                      {translationError && (
                        <p className="action-hint section-divider">{translationError}</p>
                      )}
                    </div>

                    <div className="detail-section">
                      <h4>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                        </svg>
                        Allergeni
                      </h4>
                      <div className="badge-list">
                        {allergenList.length > 0 ? (
                          allergenList.map((allergen) => (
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
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" />
                          <line x1="12" y1="16" x2="12" y2="12" />
                          <line x1="12" y1="8" x2="12.01" y2="8" />
                        </svg>
                        Additivi rilevati
                      </h4>
                      <div className="badge-list">
                        {additiveList.length > 0 ? (
                          additiveList.map((additive) => (
                            <span key={additive} className="tag-badge additive">
                              {additive}
                            </span>
                          ))
                        ) : (
                          <span className="tag-badge neutral">Nessun additivo rilevato</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="action-row section-divider">
                  <button
                    type="button"
                    className={showAiAnalyzer ? 'btn btn-tertiary' : 'btn btn-primary'}
                    onClick={() => setShowAiAnalyzer((prev) => !prev)}
                  >
                    {showAiAnalyzer
                      ? 'Chiudi analisi ingredienti AI'
                      : 'Analizza ingredienti con AI (RAG EFSA/UE)'}
                  </button>
                </div>

                <details className="raw-json">
                  <summary>Ispeziona risposta JSON dal Gateway (debug / demo)</summary>
                  <pre>{JSON.stringify(product, null, 2)}</pre>
                </details>
              </section>
            )}

            {!isBusy && product && showAiAnalyzer && (
              <IngredientsAnalyzer
                initialProductName={rawProductName}
                initialIngredientsText={effectiveIngredientsText}
              />
            )}
          </>
        )}

        {activeMode === 'ocr' && (
          <LabelOcrScanner
            isAuthenticated={isAuthenticated}
            userProfile={userProfile}
            acquireIdToken={acquireIdToken}
            onScanSaved={() => void loadUserCloudData()}
          />
        )}

        {activeMode === 'profile' && (
          <UserProfilePanel
            isAuthenticated={isAuthenticated}
            userDisplayName={activeAccount?.name}
            userEmail={activeAccount?.username}
            profile={userProfile}
            loading={loadingProfile}
            saving={savingProfile}
            error={profileError}
            saveSuccess={profileSaveSuccess}
            onLogin={handleLogin}
            onSaveProfile={handleSaveProfile}
          />
        )}

        {activeMode === 'compare' && (
          <ProductComparisonPanel
            isAuthenticated={isAuthenticated}
            scanHistory={scanHistory}
            userProfile={userProfile}
            loadingHistory={loadingProfile}
            onLogin={handleLogin}
            onRefreshHistory={loadUserCloudData}
            acquireIdToken={acquireIdToken}
          />
        )}
      </main>

      <footer className="footer">
        &copy; {new Date().getFullYear()} SpesaScan. Tutti i diritti riservati.
      </footer>
    </div>
  );
}
