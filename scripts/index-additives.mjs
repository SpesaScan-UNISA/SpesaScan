import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const endpoint = process.env.AZURE_SEARCH_ENDPOINT?.replace(/\/+$/, "");
const adminKey = process.env.AZURE_SEARCH_ADMIN_KEY;
const indexName = process.env.AZURE_SEARCH_INDEX_NAME || "additives-index";
const apiVersion = "2024-07-01";

if (!endpoint || !adminKey) {
  console.error(
    "Errore: imposta le variabili d'ambiente AZURE_SEARCH_ENDPOINT e AZURE_SEARCH_ADMIN_KEY prima di eseguire lo script."
  );
  process.exit(1);
}

const indexSchema = {
  name: indexName,
  fields: [
    { name: "id", type: "Edm.String", key: true, filterable: true },
    { name: "code", type: "Edm.String", searchable: true, filterable: true, sortable: true },
    { name: "name_it", type: "Edm.String", searchable: true, analyzer: "it.lucene" },
    { name: "name_en", type: "Edm.String", searchable: true, analyzer: "en.lucene" },
    { name: "aliases", type: "Collection(Edm.String)", searchable: true },
    { name: "category", type: "Edm.String", searchable: true, filterable: true },
    { name: "eu_status", type: "Edm.String", searchable: true, filterable: true },
    { name: "adi_mg_kg_bw", type: "Edm.String", searchable: false },
    { name: "dietary_flags", type: "Collection(Edm.String)", filterable: true, searchable: true },
    { name: "description_it", type: "Edm.String", searchable: true, analyzer: "it.lucene" },
    { name: "efsa_notes", type: "Edm.String", searchable: true, analyzer: "it.lucene" },
    { name: "source_ref", type: "Edm.String", searchable: true }
  ]
};

async function createOrUpdateIndex() {
  const res = await fetch(`${endpoint}/indexes/${indexName}?api-version=${apiVersion}`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "api-key": adminKey
    },
    body: JSON.stringify(indexSchema)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Errore creazione indice (${res.status}): ${errText}`);
  }
  console.log(`Indice '${indexName}' creato/aggiornato con successo.`);
}

async function uploadAdditives() {
  const filePath = resolve("data/additives-eu-efsa.json");
  const additives = JSON.parse(readFileSync(filePath, "utf-8"));

  const payload = {
    value: additives.map((item) => ({
      "@search.action": "mergeOrUpload",
      ...item
    }))
  };

  const res = await fetch(`${endpoint}/indexes/${indexName}/docs/index?api-version=${apiVersion}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": adminKey
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Errore caricamento documenti (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const succeeded = data.value?.filter((r) => r.status).length ?? 0;
  console.log(`Documenti indicizzati con successo: ${succeeded}/${additives.length}`);
}

await createOrUpdateIndex();
await uploadAdditives();
