import { useState, type FormEvent } from 'react';
import './App.css';

interface ProductData {
  barcode?: string;
  code?: string;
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

export default function App() {
  const [barcode, setBarcode] = useState('');
  const [product, setProduct] = useState<ProductData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const searchProduct = async (codeToSearch: string) => {
    const cleanCode = codeToSearch.trim();
    if (!cleanCode) return;

    setLoading(true);
    setError(null);
    setProduct(null);

    try {
      const response = await fetch(`${API_BASE_URL}/products/${encodeURIComponent(cleanCode)}`, {
        headers: {
          'Ocp-Apim-Subscription-Key': API_SUBSCRIPTION_KEY,
        },
      });

      if (response.status === 404) {
        setError(`Nessun prodotto trovato per il codice a barre "${cleanCode}".`);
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
    void searchProduct(barcode);
  };

  const handleSampleClick = (sampleCode: string) => {
    setBarcode(sampleCode);
    void searchProduct(sampleCode);
  };

  const displayName = product?.name || product?.product_name || 'Nome prodotto non disponibile';
  const displayBrand = product?.brand || product?.brands || 'Marca non specificata';
  const displayNutri = (product?.nutriscore || product?.nutriscore_grade || 'N/D').toString().toUpperCase();
  const displayNova = product?.novaGroup ?? product?.nova_group;
  const displayIngredients =
    product?.ingredientsText || product?.ingredients_text || 'Elenco ingredienti non disponibile.';
  const displayImage = product?.imageUrl || product?.image_url;

  const formattedAllergens = Array.isArray(product?.allergens)
    ? product.allergens.length > 0
      ? product.allergens.map((a) => a.replace(/^[a-z]{2}:/, '')).join(', ')
      : 'Nessun allergene segnalato'
    : product?.allergens || 'Nessun allergene segnalato';

  return (
    <main className="container">
      <header className="header">
        <h1>SpesaScan</h1>
        <p className="subtitle">Analisi intelligente di etichette, ingredienti e allergeni</p>
      </header>

      <section className="card">
        <form onSubmit={handleSubmit} className="search-form">
          <input
            type="text"
            inputMode="numeric"
            placeholder="Inserisci codice a barre (es. 3017620422003)"
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            aria-label="Codice a barre"
            required
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Ricerca...' : 'Scansiona'}
          </button>
        </form>

        <div className="samples">
          <span>Test rapido:</span>
          {SAMPLE_BARCODES.map((item) => (
            <button
              key={item.code}
              type="button"
              className="chip"
              onClick={() => handleSampleClick(item.code)}
              disabled={loading}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {error && <div className="alert error">{error}</div>}

      {product && (
        <section className="card result">
          <div className="result-header">
            {displayImage && <img src={displayImage} alt={displayName} className="product-img" />}
            <div>
              <span className="badge">Codice: {product.barcode || product.code || barcode}</span>
              <h2>{displayName}</h2>
              <p className="brand">{displayBrand}</p>
              <div className="scores">
                <span className="pill">Nutri-Score: <strong>{displayNutri}</strong></span>
                {displayNova && (
                  <span className="pill">Gruppo NOVA: <strong>{displayNova}</strong></span>
                )}
              </div>
            </div>
          </div>

          <div className="details-block">
            <h3>Ingredienti</h3>
            <p>{displayIngredients}</p>
          </div>

          <div className="details-block">
            <h3>Allergeni</h3>
            <p>{formattedAllergens}</p>
          </div>

          <details className="raw-json">
            <summary>Risposta JSON dal Gateway (debug / demo)</summary>
            <pre>{JSON.stringify(product, null, 2)}</pre>
          </details>
        </section>
      )}
    </main>
  );
}
