import { useState, type ChangeEvent, type FormEvent } from 'react';
import { LabelOcrScanner, type OcrExtractedPayload } from './components/LabelOcrScanner';
import { IngredientsAnalyzer } from './components/IngredientsAnalyzer';
import { decodeBarcodeFromImage } from './services/barcodeImageService';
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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/$/, '') ?? '';
const API_SUBSCRIPTION_KEY = (import.meta.env.VITE_APIM_SUBSCRIPTION_KEY as string | undefined)?.trim() ?? '';

const SAMPLE_BARCODES = [
  { label: 'Nutella', code: '3017620422003' },
  { label: 'Spaghetti Barilla', code: '8076809513753' },
  { label: 'Coca-Cola', code: '5449000000996' },
];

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

function cleanTagList(raw: string[] | string | undefined, uppercase = false): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  return items
    .map((item) => item.trim().replace(/^[a-z]{2}:/i, '').replace(/-/g, ' '))
    .filter(Boolean)
    .map((item) => (uppercase ? item.toUpperCase() : item.charAt(0).toUpperCase() + item.slice(1)));
}

export default function App() {
  const [barcode, setBarcode] = useState('');
  const [product, setProduct] = useState<ProductData | null>(null);
  const [ocrExtracted, setOcrExtracted] = useState<OcrExtractedPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [decodingBarcodePhoto, setDecodingBarcodePhoto] = useState(false);
  const [detectedFromPhoto, setDetectedFromPhoto] = useState<string | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const searchProduct = async (codeToSearch: string) => {
    const cleanCode = codeToSearch.trim();
    if (!cleanCode) return;

    setLoading(true);
    setError(null);
    setNotFoundCode(null);
    setProduct(null);
    setOcrExtracted(null);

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
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Errore di rete sconosciuto';
      setError(`Impossibile contattare il backend: ${message}`);
    } finally {
      setLoading(false);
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
    setDetectedFromPhoto(null);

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

  const analyzerProductName = ocrExtracted?.productName || rawProductName;
  const analyzerIngredientsText = ocrExtracted?.ingredientsText || rawIngredientsText;

  const displayName = rawProductName || 'Nome prodotto non disponibile';
  const displayBrand = product?.brand || product?.brands || 'Marca non specificata';
  const displayNutri = (product?.nutriscore || product?.nutriscore_grade || 'N/D').toString().toUpperCase();
  const displayNova = product?.novaGroup ?? product?.nova_group;
  const displayIngredients =
    rawIngredientsText || 'Elenco ingredienti non disponibile per questo prodotto.';
  const displayImage = product?.imageUrl || product?.image_url;

  const allergenList = cleanTagList(product?.allergens, false);
  const additiveList = cleanTagList(product?.additives, true);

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

          <span className="env-pill">
            <span className="env-dot" aria-hidden="true" />
            Cloud API · Italy North
          </span>
        </div>
      </header>

      <main className="container">
        <section className="hero-intro">
          <h2>Controlla cosa metti nel carrello</h2>
          <p>Inserisci il codice a barre di un prodotto alimentare oppure scatta una foto per verificare ingredienti, allergeni, additivi e profilo nutrizionale.</p>
        </section>

        <section className="card">
          <form onSubmit={handleSubmit}>
            <label htmlFor="barcode-input" className="search-label">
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
                  placeholder="Es. 3017620422003"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn-primary" disabled={loading || decodingBarcodePhoto}>
                {loading ? 'Analisi in corso...' : 'Scansiona'}
              </button>
            </div>
          </form>

          <div
            style={{
              marginTop: '0.85rem',
              paddingTop: '0.85rem',
              borderTop: '1px solid #DCE4E8',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.55rem 0.95rem',
                borderRadius: '10px',
                backgroundColor: '#DDF3EF',
                border: '1px solid #11796F',
                color: '#0D625B',
                fontWeight: 600,
                fontSize: '0.9rem',
                cursor: loading || decodingBarcodePhoto ? 'not-allowed' : 'pointer',
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
              {decodingBarcodePhoto ? 'Lettura codice a barre...' : 'Scatta o carica foto codice a barre'}
              <input
                type="file"
                accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                capture="environment"
                onChange={handleBarcodePhotoChange}
                disabled={loading || decodingBarcodePhoto}
                style={{ display: 'none' }}
              />
            </label>

            <span style={{ color: '#526477', fontSize: '0.85rem' }}>
              Formati accettati: <strong>JPG / JPEG, PNG</strong>
            </span>
          </div>

          {detectedFromPhoto && (
            <div
              style={{
                marginTop: '0.75rem',
                padding: '0.5rem 0.85rem',
                borderRadius: '8px',
                backgroundColor: '#DDF3EF',
                color: '#0D625B',
                fontSize: '0.88rem',
                fontWeight: 500,
              }}
            >
              Codice a barre rilevato dalla foto: <strong>{detectedFromPhoto}</strong>
            </div>
          )}

          <div className="samples">
            <span>Prodotti di esempio:</span>
            {SAMPLE_BARCODES.map((item) => (
              <button
                key={item.code}
                type="button"
                className="chip"
                onClick={() => handleSampleClick(item.code)}
                disabled={loading || decodingBarcodePhoto}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>

        <LabelOcrScanner onOcrComplete={setOcrExtracted} />

        <IngredientsAnalyzer
          initialProductName={analyzerProductName}
          initialIngredientsText={analyzerIngredientsText}
        />

        {error && (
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

        {notFoundCode && (
          <div className="alert warning" role="status">
            <span className="alert-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </span>
            <div>
              <span className="alert-title">Prodotto non presente nel catalogo ({notFoundCode})</span>
              <p className="alert-body">
                Il codice a barre non è stato trovato su Open Food Facts. Usa il riquadro <strong>Analisi Etichetta da Foto (Azure AI OCR)</strong> qui sopra per scattare o caricare una foto dell&apos;etichetta.
              </p>
            </div>
          </div>
        )}

        {product && (
          <section className="card">
            <div className="result-header">
              {displayImage && (
                <div className="product-img-frame">
                  <img src={displayImage} alt={displayName} className="product-img" />
                </div>
              )}

              <div className="result-meta">
                <div className="meta-top">
                  <span className="barcode-tag">EAN: {product.barcode || product.code || barcode}</span>
                  <span className="source-tag">Open Food Facts</span>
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
                <p className="ingredients-text">{displayIngredients}</p>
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

            <details className="raw-json">
              <summary>Ispeziona risposta JSON dal Gateway (debug / demo)</summary>
              <pre>{JSON.stringify(product, null, 2)}</pre>
            </details>
          </section>
        )}
      </main>

      <footer className="footer">
        SpesaScan · Architettura Serverless Cloud Computing (UNISA)
      </footer>
    </div>
  );
}
