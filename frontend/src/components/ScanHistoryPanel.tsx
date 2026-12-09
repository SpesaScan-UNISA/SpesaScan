import type { CompatibilityStatus, ScanHistoryItem } from '../services/userDataService';

interface ScanHistoryPanelProps {
  isAuthenticated: boolean;
  items: ScanHistoryItem[];
  loading: boolean;
  error: string | null;
  onLogin: () => void;
  onRefresh: () => void;
  onRescanBarcode: (barcode: string) => void;
}

function getStatusBadgeInfo(status: CompatibilityStatus): {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
} {
  switch (status) {
    case 'compatible':
      return { label: 'Compatibile', tone: 'success' };
    case 'warning':
      return { label: 'Attenzione', tone: 'warning' };
    case 'incompatible':
      return { label: 'Non compatibile', tone: 'danger' };
    default:
      return { label: 'Da verificare', tone: 'neutral' };
  }
}

export function ScanHistoryPanel({
  isAuthenticated,
  items,
  loading,
  error,
  onLogin,
  onRefresh,
  onRescanBarcode,
}: ScanHistoryPanelProps) {
  if (!isAuthenticated) {
    return (
      <section className="card">
        <div className="card-header">
          <span className="card-eyebrow">Cronologia Cloud</span>
          <h3 className="card-title">Storico Scansioni</h3>
          <p className="card-subtitle">
            Accedi con il tuo account Microsoft per consultare lo storico dei prodotti analizzati
            salvato nel tuo spazio personale su Azure Cosmos DB.
          </p>
        </div>

        <div className="alert info">
          <span className="alert-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </span>
          <div className="form-stack">
            <div>
              <span className="alert-title">Accesso richiesto</span>
              <p className="alert-body">
                Lo storico delle scansioni è partizionato per utente tramite il token Entra ID.
              </p>
            </div>
            <div className="action-row">
              <button type="button" className="btn btn-primary" onClick={onLogin}>
                Accedi con Microsoft Entra ID
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="card">
      <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
        <div>
          <span className="card-eyebrow">Azure Cosmos DB • Partition Key /userId</span>
          <h3 className="card-title">Storico Scansioni ({items.length})</h3>
          <p className="card-subtitle">
            Elenco cronologico delle ultime scansioni registrate nel tuo profilo.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={onRefresh}
          disabled={loading}
        >
          {loading ? 'Aggiornamento...' : 'Aggiorna elenco'}
        </button>
      </div>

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
            <span className="alert-title">Errore caricamento storico</span>
            <p className="alert-body">{error}</p>
          </div>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="alert info" role="status">
          <span className="alert-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          </span>
          <div>
            <span className="alert-title">Nessuna scansione salvata</span>
            <p className="alert-body">
              Scansiona un prodotto nella scheda &ldquo;Codice a barre&rdquo; mentre sei connesso:
              verrà registrato automaticamente qui.
            </p>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="history-list">
          {items.map((item) => {
            const badge = getStatusBadgeInfo(item.compatibilityStatus);
            return (
              <article key={item.id} className="history-item">
                <div className="history-item-top">
                  <div>
                    <div className="meta-top">
                      {item.barcode && <span className="barcode-tag">EAN: {item.barcode}</span>}
                      <span className="source-tag">
                        {new Date(item.scannedAt).toLocaleString('it-IT')}
                      </span>
                    </div>
                    <h4 className="history-item-title">{item.productName}</h4>
                    {item.brand && <p className="brand-name">{item.brand}</p>}
                  </div>

                  <span className={`tag-badge ${badge.tone}`}>{badge.label}</span>
                </div>

                {item.compatibilityReasons.length > 0 && (
                  <p className="action-hint" style={{ marginTop: '0.5rem' }}>
                    {item.compatibilityReasons.join(' • ')}
                  </p>
                )}

                {item.allergensDetected.length > 0 && (
                  <div className="badge-list" style={{ marginTop: '0.5rem' }}>
                    {item.allergensDetected.map((allergen) => (
                      <span key={allergen} className="tag-badge allergen">
                        {allergen}
                      </span>
                    ))}
                  </div>
                )}

                {item.barcode && (
                  <div className="action-row" style={{ marginTop: '0.75rem' }}>
                    <button
                      type="button"
                      className="btn btn-tertiary"
                      onClick={() => onRescanBarcode(item.barcode!)}
                    >
                      Riapri scheda prodotto
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
