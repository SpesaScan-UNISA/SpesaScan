# SpesaScan 🛒🔍

Lettura e confronto intelligente delle etichette alimentari

SpesaScan è una web application cloud-native sviluppata per il corso di Cloud Computing (Università degli Studi di Salerno, a.a. 2026/27) che aiuta i consumatori a comprendere in modo semplice e immediato ciò che acquistano al supermercato, direttamente da smartphone o computer.

🌐 Applicazione live: https://stspesascanb.z38.web.core.windows.net/

 ## ✨ Funzionalità Principali

Scansione Codice a Barre (EAN / UPC): inserimento manuale o lettura da foto direttamente nel browser per recuperare scheda prodotto, Nutri-Score, ingredienti, allergeni e additivi tramite Open Food Facts.

Foto Etichetta & OCR Asincrono: caricamento della foto di un'etichetta alimentare con estrazione automatica di testo, ingredienti, allergeni e valori nutrizionali.

Traduzione Automatica: traduzione immediata in italiano di ingredienti ed etichette di prodotti esteri.

Spiegazione AI degli Additivi (RAG): analisi degli ingredienti basata su schede normative europee (UE/EFSA) per spiegare in linguaggio semplice eventuali rischi o criticità.

Profilo Alimentare & Compatibilità: autenticazione con account istituzionale Microsoft per salvare allergie, intolleranze e regimi alimentari, ricevendo avvisi automatici di incompatibilità durante le scansioni.

Confronto Affiancato Prodotti: paragone diretto tra due prodotti (recuperati dallo storico o scansionati al momento) su allergeni, additivi e compatibilità con il proprio profilo.

## ☁️ Architettura e Servizi Microsoft Azure

Il sistema è distribuito su due sottoscrizioni Azure for Students nella region Italy North (italynorth), progettato secondo un approccio serverless e pay-per-use a costo fisso nullo:

Frontend & Autenticazione:

Azure Storage (Static Website) + GitHub Actions per l'hosting e il deploy continuo della SPA React/TypeScript.

Microsoft Entra ID per il login sicuro con flusso OAuth 2.0 + PKCE (modalità ospite disponibile per le scansioni).

Gateway & Backend Serverless:

Azure API Management (Consumption) come punto d'ingresso unico con protezione tramite Subscription Key, CORS e routing cross-subscription.

Azure Functions (Node.js / TypeScript) suddivise su due Function App per gestire acquisizione prodotti, pipeline OCR, traduzione, analisi AI e dati utente.

Pipeline OCR & Multilingua:

Azure Blob Storage + Azure Event Grid per l'elaborazione asincrona guidata da eventi delle foto caricate.

Azure AI Document Intelligence & Azure AI Translator per la lettura ottica delle etichette e la traduzione in italiano.

Intelligenza Artificiale & Dati:

Azure AI Search + Azure OpenAI (gpt-4.1-mini e text-embedding-3-small) per la ricerca normativa sugli additivi (RAG).

Azure Cosmos DB for NoSQL (Free Tier) per memorizzare profili alimentari e storico delle scansioni.

Application Insights per il monitoraggio e la telemetria.

## 📁 Struttura del Repository

SpesaScan/
├── frontend/          # Web app React + TypeScript + Vite
├── api/               # Azure Functions (Node.js / TypeScript v4)
├── data/              # Dataset normativo UE/EFSA sugli additivi
├── scripts/           # Script di utilità e indicizzazione su Azure AI Search
└── .github/workflows/ # Pipeline CI/CD per il deploy automatico del frontend


## 👥 Team

Gianmarco Amatruda – Pipeline acquisizione prodotti, API Management, Blob Storage, Event Grid, OCR (Document Intelligence) e Traduzione (AI Translator).

Rosario Saggese – Frontend React, Autenticazione (Entra ID), Profili & Storico (Cosmos DB), Motore RAG (AI Search + Azure OpenAI) e Confronto prodotti.
