import { useEffect, useState, type FormEvent } from 'react';
import type { UserDietaryProfile } from '../services/userDataService';

interface UserProfilePanelProps {
  isAuthenticated: boolean;
  userDisplayName?: string;
  userEmail?: string;
  profile: UserDietaryProfile | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  saveSuccess: boolean;
  onLogin: () => void;
  onSaveProfile: (
    updated: Omit<UserDietaryProfile, 'id' | 'userId' | 'email' | 'displayName' | 'updatedAt'>
  ) => Promise<void>;
}

const COMMON_ALLERGIES = [
  'Glutine',
  'Latte',
  'Uova',
  'Frutta a guscio',
  'Arachidi',
  'Soia',
  'Pesce',
  'Crostacei',
  'Molluschi',
  'Sedano',
  'Senape',
  'Semi di sesamo',
  'Solfiti',
  'Lupini',
];

const COMMON_INTOLERANCES = ['Lattosio', 'Fruttosio', 'Istamina', 'Nichel', 'Sorbitolo'];

const COMMON_DIETARY_PREFERENCES = [
  'Senza glutine',
  'Senza lattosio',
  'Vegetariano',
  'Vegano',
  'Senza zuccheri aggiunti',
];

const COMMON_AVOID_ADDITIVES = ['E102', 'E110', 'E129', 'E211', 'E250', 'E320', 'E621', 'E951'];

function toggleItem(list: string[], value: string): string[] {
  const exists = list.some((item) => item.toLowerCase() === value.toLowerCase());
  if (exists) {
    return list.filter((item) => item.toLowerCase() !== value.toLowerCase());
  }
  return [...list, value];
}

export function UserProfilePanel({
  isAuthenticated,
  userDisplayName,
  userEmail,
  profile,
  loading,
  saving,
  error,
  saveSuccess,
  onLogin,
  onSaveProfile,
}: UserProfilePanelProps) {
  const [allergies, setAllergies] = useState<string[]>([]);
  const [intolerances, setIntolerances] = useState<string[]>([]);
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>([]);
  const [avoidAdditives, setAvoidAdditives] = useState<string[]>([]);
  const [customNotes, setCustomNotes] = useState('');
  const [customAllergyInput, setCustomAllergyInput] = useState('');

  useEffect(() => {
    if (profile) {
      setAllergies(profile.allergies ?? []);
      setIntolerances(profile.intolerances ?? []);
      setDietaryPreferences(profile.dietaryPreferences ?? []);
      setAvoidAdditives(profile.avoidAdditives ?? []);
      setCustomNotes(profile.customNotes ?? '');
    }
  }, [profile]);

  if (!isAuthenticated) {
    return (
      <section className="card">
        <div className="card-header">
          <span className="card-eyebrow">Personalizzazione &amp; Sicurezza</span>
          <h3 className="card-title">Profilo Alimentare Personale</h3>
          <p className="card-subtitle">
            Accedi con il tuo account Microsoft per salvare allergie, intolleranze, preferenze
            alimentari e additivi da evitare su Azure Cosmos DB.
          </p>
        </div>

        <div className="alert info">
          <span className="alert-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
          </span>
          <div className="form-stack">
            <div>
              <span className="alert-title">Autenticazione richiesta</span>
              <p className="alert-body">
                I tuoi dati alimentari sono associati in modo esclusivo al tuo identificativo Entra ID
                e vengono verificati automaticamente ad ogni scansione.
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

  const handleAddCustomAllergy = () => {
    const cleaned = customAllergyInput.trim();
    if (!cleaned) return;
    if (!allergies.some((a) => a.toLowerCase() === cleaned.toLowerCase())) {
      setAllergies((prev) => [...prev, cleaned]);
    }
    setCustomAllergyInput('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSaveProfile({
      allergies,
      intolerances,
      dietaryPreferences,
      avoidAdditives,
      customNotes,
    });
  };

  return (
    <section className="card">
      <div className="card-header">
        <span className="card-eyebrow">Azure Cosmos DB • Profilo Utente</span>
        <h3 className="card-title">
          Profilo Alimentare {userDisplayName ? `di ${userDisplayName}` : ''}
        </h3>
        <p className="card-subtitle">
          {userEmail ? `Account autenticato: ${userEmail}` : 'Configura le tue restrizioni alimentari'}
          {profile?.updatedAt
            ? ` • Ultimo aggiornamento: ${new Date(profile.updatedAt).toLocaleString('it-IT')}`
            : ''}
        </p>
      </div>

      {loading ? (
        <div className="alert info" role="status">
          <span className="alert-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </span>
          <div>
            <span className="alert-title">Caricamento profilo da Cosmos DB...</span>
            <p className="alert-body">Recupero delle preferenze salvate in corso.</p>
          </div>
        </div>
      ) : (
        <form className="form-stack" onSubmit={handleSubmit}>
          <div>
            <span className="field-label">1. Allergie alimentari (Reg. UE 1169/2011)</span>
            <div className="chip-row">
              {COMMON_ALLERGIES.map((item) => {
                const active = allergies.some((a) => a.toLowerCase() === item.toLowerCase());
                return (
                  <button
                    key={item}
                    type="button"
                    className={`chip${active ? ' active' : ''}`}
                    onClick={() => setAllergies((prev) => toggleItem(prev, item))}
                    disabled={saving}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
            <div className="search-form" style={{ marginTop: '0.65rem' }}>
              <input
                type="text"
                className="text-input"
                placeholder="Aggiungi un altro allergene (es. Fragole, Kiwi...)"
                value={customAllergyInput}
                onChange={(e) => setCustomAllergyInput(e.target.value)}
                disabled={saving}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAddCustomAllergy}
                disabled={saving || !customAllergyInput.trim()}
              >
                Aggiungi
              </button>
            </div>
          </div>

          <div className="section-divider">
            <span className="field-label">2. Intolleranze specifiche</span>
            <div className="chip-row">
              {COMMON_INTOLERANCES.map((item) => {
                const active = intolerances.some((i) => i.toLowerCase() === item.toLowerCase());
                return (
                  <button
                    key={item}
                    type="button"
                    className={`chip${active ? ' active' : ''}`}
                    onClick={() => setIntolerances((prev) => toggleItem(prev, item))}
                    disabled={saving}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="section-divider">
            <span className="field-label">3. Regime e preferenze alimentari</span>
            <div className="chip-row">
              {COMMON_DIETARY_PREFERENCES.map((item) => {
                const active = dietaryPreferences.some(
                  (d) => d.toLowerCase() === item.toLowerCase()
                );
                return (
                  <button
                    key={item}
                    type="button"
                    className={`chip${active ? ' active' : ''}`}
                    onClick={() => setDietaryPreferences((prev) => toggleItem(prev, item))}
                    disabled={saving}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="section-divider">
            <span className="field-label">4. Additivi da evitare (codici E)</span>
            <div className="chip-row">
              {COMMON_AVOID_ADDITIVES.map((code) => {
                const active = avoidAdditives.some((a) => a.toUpperCase() === code.toUpperCase());
                return (
                  <button
                    key={code}
                    type="button"
                    className={`chip${active ? ' active' : ''}`}
                    onClick={() => setAvoidAdditives((prev) => toggleItem(prev, code))}
                    disabled={saving}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="section-divider">
            <label htmlFor="profile-notes" className="field-label">
              5. Note personali (opzionale)
            </label>
            <textarea
              id="profile-notes"
              className="textarea-input"
              rows={3}
              maxLength={500}
              placeholder="Es. Evitare olio di palma, preferire prodotti a basso contenuto di sale..."
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              disabled={saving}
            />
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
                <span className="alert-title">Errore salvataggio profilo</span>
                <p className="alert-body">{error}</p>
              </div>
            </div>
          )}

          {saveSuccess && !error && (
            <div className="alert success" role="status">
              <span className="alert-icon" aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </span>
              <div>
                <span className="alert-title">Profilo salvato su Azure Cosmos DB</span>
                <p className="alert-body">
                  Le tue preferenze verranno usate automaticamente per valutare i prossimi prodotti.
                </p>
              </div>
            </div>
          )}

          <div className="action-row section-divider">
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Salvataggio su Cosmos DB...' : 'Salva profilo alimentare'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
