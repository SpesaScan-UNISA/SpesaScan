export interface OcrExtractedData {
  productName: string | null;
  ingredientsText: string | null;
  allergens: string[];
  nutritionFacts: Record<string, string>;
}

export interface OcrJobResult {
  jobId: string;
  blobName: string;
  status: "pending" | "processing" | "completed" | "failed";
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string;
  failedAt?: string;
  error?: string;
  rawText?: string;
  lines?: string[];
  extracted?: OcrExtractedData;
}

interface UploadUrlResponse {
  jobId: string;
  blobName: string;
  uploadUrl: string;
  expiresInSeconds: number;
}

const APIM_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ||
  "https://apim-spesascan-a.azure-api.net/spesascan"
).replace(/\/+$/, "");

const APIM_SUBSCRIPTION_KEY =
  (import.meta.env.VITE_APIM_SUBSCRIPTION_KEY as string | undefined)?.trim() || "";

export async function analyzeLabelImage(
  file: File,
  onStatusChange?: (status: string) => void
): Promise<OcrJobResult> {
  if (!APIM_SUBSCRIPTION_KEY) {
    throw new Error("Configurazione mancante: VITE_APIM_SUBSCRIPTION_KEY non impostata.");
  }

  onStatusChange?.("Inizializzazione caricamento sicuro...");
  const initRes = await fetch(`${APIM_BASE_URL}/ocr/upload-url`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Ocp-Apim-Subscription-Key": APIM_SUBSCRIPTION_KEY,
    },
    body: JSON.stringify({ contentType: file.type || "image/jpeg" }),
  });

  if (!initRes.ok) {
    const errBody = await initRes.json().catch(() => ({}));
    throw new Error(errBody.error || `Errore inizializzazione upload (${initRes.status})`);
  }

  const { jobId, uploadUrl } = (await initRes.json()) as UploadUrlResponse;

  onStatusChange?.("Caricamento foto etichetta su Azure Storage...");
  const uploadRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "x-ms-blob-type": "BlockBlob",
      "Content-Type": file.type || "image/jpeg",
    },
    body: file,
  });

  if (!uploadRes.ok) {
    throw new Error(`Caricamento su Blob Storage fallito (${uploadRes.status})`);
  }

  onStatusChange?.("Analisi OCR dell'etichetta in corso (Azure AI)...");
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1500));

    const jobRes = await fetch(`${APIM_BASE_URL}/ocr/jobs/${jobId}`, {
      headers: {
        "Ocp-Apim-Subscription-Key": APIM_SUBSCRIPTION_KEY,
      },
    });

    if (!jobRes.ok) {
      throw new Error(`Errore lettura stato OCR (${jobRes.status})`);
    }

    const jobData = (await jobRes.json()) as OcrJobResult;

    if (jobData.status === "completed") {
      return jobData;
    }

    if (jobData.status === "failed") {
      throw new Error(jobData.error || "Analisi OCR non riuscita.");
    }
  }

  throw new Error("Timeout analisi OCR: riprova con un'immagine piÃ¹ nitida.");
}
