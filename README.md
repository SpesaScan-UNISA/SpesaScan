# **SpesaScan** 🛒🔍

**Lettura, traduzione e confronto intelligente delle etichette alimentari**

**SpesaScan** è una web application cloud-native sviluppata per il corso di **Cloud Computing (Università degli Studi di Salerno, a.a. 2026/27)** che aiuta i consumatori a comprendere in modo semplice e immediato ciò che acquistano al supermercato, direttamente da smartphone o computer.

🌐 **Applicazione live:** <https://stspesascanb.z38.web.core.windows.net/>

---

## **1. Funzionalità Principali**

### **Acquisizione Prodotti & OCR**
* **Scansione Codice a Barre (EAN / UPC):** inserimento manuale oppure lettura diretta da foto (*on-device* nel browser) per recuperare scheda prodotto, Nutri-Score, ingredienti, allergeni e additivi tramite *Open Food Facts*.
* **Foto Etichetta & OCR Asincrono:** caricamento della foto di un'etichetta alimentare con estrazione automatica di testo, ingredienti, allergeni e valori nutrizionali.

### **Traduzione & Analisi Intelligente (AI)**
* **Traduzione Automatica e su Richiesta:** traduzione immediata in italiano delle etichette e degli ingredienti di prodotti esteri.
* **Spiegazione AI degli Additivi (RAG):** analisi automatica degli ingredienti basata su schede normative europee (UE/EFSA) per spiegare in linguaggio semplice eventuali criticità o divieti.

### **Personalizzazione & Confronto**
* **Profilo Alimentare & Compatibilità:** autenticazione facoltativa con account istituzionale Microsoft per salvare allergie, intolleranze e regimi alimentari, ricevendo avvisi automatici di incompatibilità durante le scansioni.
* **Confronto Affiancato Prodotti:** paragone diretto tra due prodotti (selezionabili dallo storico delle scansioni oppure acquisiti al momento tramite codice a barre o foto etichetta) su allergeni, additivi e compatibilità con il proprio profilo.

---

## **2. Architettura e Servizi Microsoft Azure**

Il sistema è distribuito su due sottoscrizioni *Azure for Students* nella region **Italy North** (`italynorth`), progettato secondo un approccio *serverless* e *pay-per-use* a costo fisso nullo:

### **Frontend & Autenticazione**
* **Azure Storage (Static Website)** + **GitHub Actions:** hosting e deploy continuo della Single Page Application React/TypeScript.
* **Microsoft Entra ID:** autenticazione sicura con flusso OAuth 2.0 Authorization Code + PKCE (modalità ospite disponibile per le scansioni).

### **Gateway & Backend Serverless**
* **Azure API Management (Consumption):** punto d'ingresso unico con protezione tramite Subscription Key, regole CORS e routing cross-subscription.
* **Azure Functions (Node.js / TypeScript):** funzioni serverless distribuite sulle due sottoscrizioni per gestire acquisizione prodotti, pipeline OCR, traduzione, analisi AI e dati utente.

### **Pipeline OCR & Multilingua**
* **Azure Blob Storage** + **Azure Event Grid:** upload sicuro tramite SAS Token temporanei ed elaborazione asincrona guidata da eventi.
* **Azure AI Document Intelligence** & **Azure AI Translator:** lettura ottica delle etichette e traduzione automatica in italiano.

### **Intelligenza Artificiale, Dati & Monitoraggio**
* **Azure AI Search** + **Azure OpenAI:** motore RAG basato su indice normativo UE/EFSA per la spiegazione degli additivi.
* **Azure Cosmos DB for NoSQL (Free Tier):** persistenza dei profili alimentari e dello storico delle scansioni per il confronto prodotti.
* **Application Insights:** monitoraggio, log e telemetria delle prestazioni.

---

## **3. Struttura del Repository**

```text
SpesaScan/
├── frontend/          # Web app React + TypeScript + Vite
├── api/               # Azure Functions (Node.js / TypeScript v4)
├── data/              # Dataset normativo UE/EFSA sugli additivi
├── scripts/           # Script di utilità e indicizzazione su Azure AI Search
└── .github/workflows/ # Pipeline CI/CD per il deploy automatico del frontend
```

---

## **4. Team**

### **Sviluppo & Architettura Cloud**
* **Gianmarco Amatruda** – Acquisizione prodotti (barcode e foto), API Management, Blob Storage, Event Grid, OCR (Document Intelligence) e Traduzione (AI Translator).
* **Rosario Saggese** – Frontend React, Autenticazione (Entra ID), Profili & Storico (Cosmos DB), Motore RAG (AI Search + Azure OpenAI) e Confronto prodotti.
