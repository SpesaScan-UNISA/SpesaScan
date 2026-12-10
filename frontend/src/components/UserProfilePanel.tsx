import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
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
  ) => Promise<void> | void;
}

const ALLERGY_PRESETS = [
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

const INTOLERANCE_PRESETS = [
  'Lattosio',
  'Fruttosio',
  'Istamina',
  'Nichel',
  'Lievito',
  'Sorbitolo',
  'Caffeina',
];

const DIETARY_PRESETS = [
  'Vegano',
  'Vegetariano',
  'Senza glutine',
  'Senza lattosio',
  'Senza zuccheri aggiunti',
  'Senza olio di palma',
  'Biologico',
  'Halal',
  'Kosher',
];

const ADDITIVE_PRESETS = [
  'E171',
  'E250',
  'E251',
  'E621',
  'E950',
  'E951',
  'E102',
  'E211',
];

function getInitials(name?: string, email?: string): string {
  const source = (name || email || 'U').trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatUpdatedDate(iso: string | null | undefined): string {
  if (!iso) return 'Mai salvato in cloud';
  try {
    return new Intl.DateTimeFormat('it-IT', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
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

  const [allergyDraft, setAllergyDraft] = useState('');
  const [intoleranceDraft, setIntoleranceDraft] = useState('');
  const [dietaryDraft, setDietaryDraft] = useState('');
  const [additiveDraft, setAdditiveDraft] = useState('');

  useEffect(() => {
    setAllergies(profile?.allergies ?? []);
    setIntolerances(profile?.intolerances ?? []);
    setDietaryPreferences(profile?.dietaryPreferences ?? []);
    setAvoidAdditives(profile?.avoidAdditives ?? []);
    setCustomNotes(profile?.customNotes ?? '');
  }, [profile]);

  const toggleItem = (
    list: string[],
    setList: (next: string[]) => void,
    item: string,
    uppercase = false
  ) => {
    const normalized = uppercase ? item.trim().toUpperCase() : item.trim();
    const exists = list.some((entry) => entry.toLowerCase() === normalized.toLowerCase());
    if (exists) {
      setList(list.filter((entry) => entry.toLowerCase() !== normalized.toLowerCase()));
    } else {
      setList([...list, normalized]);
    }
  };

  const addCustomItem = (
    rawValue: string,
    clearDraft: (val: string) => void,
    list: string[],
    setList: (next: string[]) => void,
    uppercase = false
  ) => {
    const tokens = rawValue
      .split(',')
      .map((t) => (uppercase ? t.trim().toUpperCase() : t.trim()))
      .filter(Boolean);

    if (tokens.length === 0) return;

    const merged = [...list];
    for (const token of tokens) {
      if (!merged.some((existing) => existing.toLowerCase() === token.toLowerCase())) {
        merged.push(token);
      }
    }
    setList(merged);
    clearDraft('');
  };

  const handleTagKeyDown = (
    e: KeyboardEvent<HTMLInputElement>,
    rawValue: string,
    clearDraft: (val: string) => void,
    list: string[],
    setList: (next: string[]) => void,
    uppercase = false
  ) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addCustomItem(rawValue, clearDraft, list, setList, uppercase);
    }
  };

  const handleResetUnsaved = () => {
    setAllergies(profile?.allergies ?? []);
    setIntolerances(profile?.intolerances ?? []);
    setDietaryPreferences(profile?.dietaryPreferences ?? []);
    setAvoidAdditives(profile?.avoidAdditives ?? []);
    setCustomNotes(profile?.customNotes ?? '');
    setAllergyDraft('');
    setIntoleranceDraft('');
    setDietaryDraft('');
    setAdditiveDraft('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void onSaveProfile({
      allergies,
      intolerances,
      dietaryPreferences,
      avoidAdditives,
      customNotes: customNotes.trim(),
    });
  };

  if (!isAuthenticated) {
    return (
      <section className="card profile-guest-card">
        <div className="profile-guest-header">
          <span className="profile-guest-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </span>
          <div>
            <span className="card-eyebrow">PROFILO PERSONALE · AZURE COSMOS DB</span>
            <h2 className="card-title">Personalizza i controlli su allergeni, intolleranze e diete</h2>
            <p className="card-subtitle">
              Accedi con Microsoft Entra ID per salvare il tuo profilo alimentare in cloud e ricevere
              avvisi automatici durante ogni scansione codice a barre, foto OCR e confronto prodotti.
            </p>
          </div>
        </div>

        <div className="profile-benefits-grid section-divider">
          <div className="profile-benefit-item">
            <strong>Allergeni e intolleranze</strong>
            <span>Segnalazione immediata di ingredienti incompatibili su ogni prodotto.</span>
          </div>
          <div className="profile-benefit-item">
            <strong>Regimi e preferenze</strong>
            <span>Filtri per dieta vegana, vegetariana, senza glutine, senza lattosio e altro.</span>
          </div>
          <div className="profile-benefit-item">
            <strong>Storico sincronizzato</strong>
            <span>Salvataggio automatico delle scansioni nel tuo account SpesaScan.</span>
          </div>
        </div>

        <div className="action-row section-divider">
          <button type="button" className="btn btn-primary" onClick={onLogin}>
            Accedi con Microsoft Entra ID
          </button>
        </div>
      </section>
    );
  }

  const totalActiveRules =
    allergies.length + intolerances.length + dietaryPreferences.length + avoidAdditives.length;

  return (
    <form onSubmit={handleSubmit} className="profile-layout">
      <section className="card profile-hero-card">
        <div className="profile-identity-row">
          <div className="profile-avatar" aria-hidden="true">
            {getInitials(userDisplayName, userEmail)}
          </div>
          <div className="profile-identity-meta">
            <div className="profile-identity-badges">
              <span className="card-eyebrow">PROFILO ALIMENTARE CLOUD</span>
              <span className="source-tag">Azure Cosmos DB</span>
            </div>
            <h2 className="card-title">{userDisplayName || 'Utente SpesaScan'}</h2>
            {userEmail && <p className="profile-email">{userEmail}</p>}
          </div>
        </div>

        <div className="profile-stats-bar section-divider">
          <div className="profile-stat-pill">
            <span className="profile-stat-value">{totalActiveRules}</span>
            <span className="profile-stat-label">Regole attive</span>
          </div>
          <div className="profile-stat-pill">
            <span className="profile-stat-value">{allergies.length}</span>
            <span className="profile-stat-label">Allergie</span>
          </div>
          <div className="profile-stat-pill">
            <span className="profile-stat-value">{intolerances.length}</span>
            <span className="profile-stat-label">Intolleranze</span>
          </div>
          <div className="profile-stat-pill">
            <span className="profile-stat-value">{dietaryPreferences.length}</span>
            <span className="profile-stat-label">Regimi</span>
          </div>
          <div className="profile-stat-pill">
            <span className="profile-stat-value">{avoidAdditives.length}</span>
            <span className="profile-stat-label">Additivi evitati</span>
          </div>
        </div>
      </section>

      {loading && (
        <div className="alert info" role="status">
          <span className="alert-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </span>
          <div>
            <span className="alert-title">Caricamento profilo in corso</span>
            <p className="alert-body">Recupero delle preferenze salvate su Azure Cosmos DB...</p>
          </div>
        </div>
      )}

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
            <span className="alert-title">Errore profilo</span>
            <p className="alert-body">{error}</p>
          </div>
        </div>
      )}

      {saveSuccess && (
        <div className="alert success" role="status">
          <span className="alert-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </span>
          <div>
            <span className="alert-title">Profilo alimentare salvato</span>
            <p className="alert-body">
              Le nuove regole sono attive immediatamente su scansioni codice a barre, OCR e confronto.
            </p>
          </div>
        </div>
      )}

      <div className="profile-sections-grid">
        <section className="card profile-section-card">
          <div className="profile-section-head">
            <div>
              <span className="tag-badge allergen">Allergie UE</span>
              <h3 className="profile-section-title">Allergie alimentari</h3>
              <p className="profile-section-desc">
                Segnala subito il prodotto come non compatibile se presente.
              </p>
            </div>
            <span className="profile-count-badge">{allergies.length}</span>
          </div>

          <div className="profile-active-box">
            {allergies.length === 0 ? (
              <span className="action-hint">Nessuna allergia selezionata.</span>
            ) : (
              <div className="badge-list">
                {allergies.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="profile-selected-pill allergen"
                    onClick={() => toggleItem(allergies, setAllergies, item)}
                    title={`Rimuovi ${item}`}
                  >
                    <span>{item}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="profile-presets-block">
            <span className="field-label">Selezione rapida allergeni comuni:</span>
            <div className="chip-row">
              {ALLERGY_PRESETS.map((preset) => {
                const selected = allergies.some(
                  (a) => a.toLowerCase() === preset.toLowerCase()
                );
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`chip${selected ? ' active' : ''}`}
                    onClick={() => toggleItem(allergies, setAllergies, preset)}
                  >
                    {selected ? '✓ ' : '+ '}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="profile-add-row">
            <input
              type="text"
              className="text-input"
              value={allergyDraft}
              onChange={(e) => setAllergyDraft(e.target.value)}
              onKeyDown={(e) =>
                handleTagKeyDown(e, allergyDraft, setAllergyDraft, allergies, setAllergies)
              }
              placeholder="Aggiungi allergia personalizzata..."
              aria-label="Aggiungi allergia personalizzata"
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                addCustomItem(allergyDraft, setAllergyDraft, allergies, setAllergies)
              }
            >
              Aggiungi
            </button>
          </div>
        </section>

        <section className="card profile-section-card">
          <div className="profile-section-head">
            <div>
              <span className="tag-badge warning">Intolleranze</span>
              <h3 className="profile-section-title">Intolleranze e sensibilità</h3>
              <p className="profile-section-desc">
                Evidenzia ingredienti da evitare per sensibilità specifiche.
              </p>
            </div>
            <span className="profile-count-badge">{intolerances.length}</span>
          </div>

          <div className="profile-active-box">
            {intolerances.length === 0 ? (
              <span className="action-hint">Nessuna intolleranza selezionata.</span>
            ) : (
              <div className="badge-list">
                {intolerances.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="profile-selected-pill warning"
                    onClick={() => toggleItem(intolerances, setIntolerances, item)}
                    title={`Rimuovi ${item}`}
                  >
                    <span>{item}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="profile-presets-block">
            <span className="field-label">Selezione rapida intolleranze:</span>
            <div className="chip-row">
              {INTOLERANCE_PRESETS.map((preset) => {
                const selected = intolerances.some(
                  (i) => i.toLowerCase() === preset.toLowerCase()
                );
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`chip${selected ? ' active' : ''}`}
                    onClick={() => toggleItem(intolerances, setIntolerances, preset)}
                  >
                    {selected ? '✓ ' : '+ '}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="profile-add-row">
            <input
              type="text"
              className="text-input"
              value={intoleranceDraft}
              onChange={(e) => setIntoleranceDraft(e.target.value)}
              onKeyDown={(e) =>
                handleTagKeyDown(
                  e,
                  intoleranceDraft,
                  setIntoleranceDraft,
                  intolerances,
                  setIntolerances
                )
              }
              placeholder="Aggiungi intolleranza (es. nichel)..."
              aria-label="Aggiungi intolleranza"
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                addCustomItem(
                  intoleranceDraft,
                  setIntoleranceDraft,
                  intolerances,
                  setIntolerances
                )
              }
            >
              Aggiungi
            </button>
          </div>
        </section>

        <section className="card profile-section-card">
          <div className="profile-section-head">
            <div>
              <span className="tag-badge safe">Stile alimentare</span>
              <h3 className="profile-section-title">Regimi e preferenze</h3>
              <p className="profile-section-desc">
                Verifica automaticamente la coerenza con la tua dieta.
              </p>
            </div>
            <span className="profile-count-badge">{dietaryPreferences.length}</span>
          </div>

          <div className="profile-active-box">
            {dietaryPreferences.length === 0 ? (
              <span className="action-hint">Nessun regime alimentare selezionato.</span>
            ) : (
              <div className="badge-list">
                {dietaryPreferences.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="profile-selected-pill safe"
                    onClick={() => toggleItem(dietaryPreferences, setDietaryPreferences, item)}
                    title={`Rimuovi ${item}`}
                  >
                    <span>{item}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="profile-presets-block">
            <span className="field-label">Scelte dietetiche frequenti:</span>
            <div className="chip-row">
              {DIETARY_PRESETS.map((preset) => {
                const selected = dietaryPreferences.some(
                  (d) => d.toLowerCase() === preset.toLowerCase()
                );
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`chip${selected ? ' active' : ''}`}
                    onClick={() =>
                      toggleItem(dietaryPreferences, setDietaryPreferences, preset)
                    }
                  >
                    {selected ? '✓ ' : '+ '}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="profile-add-row">
            <input
              type="text"
              className="text-input"
              value={dietaryDraft}
              onChange={(e) => setDietaryDraft(e.target.value)}
              onKeyDown={(e) =>
                handleTagKeyDown(
                  e,
                  dietaryDraft,
                  setDietaryDraft,
                  dietaryPreferences,
                  setDietaryPreferences
                )
              }
              placeholder="Aggiungi preferenza (es. basso contenuto di sodio)..."
              aria-label="Aggiungi preferenza alimentare"
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                addCustomItem(
                  dietaryDraft,
                  setDietaryDraft,
                  dietaryPreferences,
                  setDietaryPreferences
                )
              }
            >
              Aggiungi
            </button>
          </div>
        </section>

        <section className="card profile-section-card">
          <div className="profile-section-head">
            <div>
              <span className="tag-badge additive">Codici E-xxx</span>
              <h3 className="profile-section-title">Additivi da evitare</h3>
              <p className="profile-section-desc">
                Genera un avviso se il codice E è rilevato nell&apos;etichetta.
              </p>
            </div>
            <span className="profile-count-badge">{avoidAdditives.length}</span>
          </div>

          <div className="profile-active-box">
            {avoidAdditives.length === 0 ? (
              <span className="action-hint">Nessun additivo filtrato.</span>
            ) : (
              <div className="badge-list">
                {avoidAdditives.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="profile-selected-pill additive"
                    onClick={() => toggleItem(avoidAdditives, setAvoidAdditives, item, true)}
                    title={`Rimuovi ${item}`}
                  >
                    <span>{item}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="profile-presets-block">
            <span className="field-label">Codici E più monitorati:</span>
            <div className="chip-row">
              {ADDITIVE_PRESETS.map((preset) => {
                const selected = avoidAdditives.some(
                  (a) => a.toLowerCase() === preset.toLowerCase()
                );
                return (
                  <button
                    key={preset}
                    type="button"
                    className={`chip${selected ? ' active' : ''}`}
                    onClick={() =>
                      toggleItem(avoidAdditives, setAvoidAdditives, preset, true)
                    }
                  >
                    {selected ? '✓ ' : '+ '}
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="profile-add-row">
            <input
              type="text"
              className="text-input"
              value={additiveDraft}
              onChange={(e) => setAdditiveDraft(e.target.value)}
              onKeyDown={(e) =>
                handleTagKeyDown(
                  e,
                  additiveDraft,
                  setAdditiveDraft,
                  avoidAdditives,
                  setAvoidAdditives,
                  true
                )
              }
              placeholder="Es. E330, E202, E471..."
              aria-label="Aggiungi codice additivo da evitare"
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                addCustomItem(
                  additiveDraft,
                  setAdditiveDraft,
                  avoidAdditives,
                  setAvoidAdditives,
                  true
                )
              }
            >
              Aggiungi
            </button>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="profile-notes-header">
          <label htmlFor="profile-custom-notes" className="field-label">
            Note alimentari personali (opzionale)
          </label>
          <span className="action-hint">{customNotes.length} / 500 caratteri</span>
        </div>
        <textarea
          id="profile-custom-notes"
          rows={3}
          maxLength={500}
          className="textarea-input"
          value={customNotes}
          onChange={(e) => setCustomNotes(e.target.value)}
          placeholder="Annota eventuali indicazioni aggiuntive (es. evitare zuccheri raffinati a colazione, preferire prodotti italiani)..."
        />

        <div className="profile-save-bar section-divider">
          <span className="action-hint">
            Ultimo aggiornamento: <strong>{formatUpdatedDate(profile?.updatedAt)}</strong>
          </span>

          <div className="action-row">
            <button
              type="button"
              className="btn btn-tertiary"
              onClick={handleResetUnsaved}
              disabled={saving || loading}
            >
              Annulla modifiche
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || loading}
            >
              {saving ? 'Salvataggio su Azure...' : 'Salva profilo alimentare'}
            </button>
          </div>
        </div>
      </section>
    </form>
  );
}
