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
  detectedLanguage?: string;
  detectionConfidence?: number;
  isTranslated?: boolean;
  originalRawText?: string;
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

const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (limite Document Intelligence F0)

async function validateImageFile(file: File): Promise<"image/jpeg" | "image/png"> {
  if (file.size === 0) {
    throw new Error("Il file selezionato è vuoto.");
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("Immagine troppo grande: la dimensione massima consentita è 4 MB.");
  }

  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());

  const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isPng =
    header[0] === 0x89 &&
    header[1] === 0x50 &&
    header[2] === 0x4e &&
    header[3] === 0x47 &&
    header[4] === 0x0d &&
    header[5] === 0x0a &&
    header[6] === 0x1a &&
    header[7] === 0x0a;

  if (isJpeg) return "image/jpeg";
  if (isPng) return "image/png";

  throw new Error(
    "Formato non supportato: carica un'immagine valida in formato JPG/JPEG o PNG (non WebP)."
  );
}

export async function analyzeLabelImage(
  file: File,
  onStatusChange?: (status: string) => void
): Promise<OcrJobResult> {
  if (!APIM_SUBSCRIPTION_KEY) {
    throw new Error("Configurazione mancante: VITE_APIM_SUBSCRIPTION_KEY non impostata.");
  }

  const verifiedContentType = await validateImageFile(file);

  // 1. Richiesta SAS URL temporaneo (Valet Key) tramite API Management
  onStatusChange?.("Inizializzazione caricamento sicuro...");
  const initRes = await fetch(`${APIM_BASE_URL}/ocr/upload-url`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Ocp-Apim-Subscription-Key": APIM_SUBSCRIPTION_KEY,
    },
    body: JSON.stringify({ contentType: verifiedContentType }),
  });

  if (!initRes.ok) {
    const errBody = await initRes.json().catch(() => ({}));
    throw new Error(errBody.error || `Errore inizializzazione upload (${initRes.status})`);
  }

  const { jobId, uploadUrl } = (await initRes.json()) as UploadUrlResponse;

  // 2. Upload diretto binario su Azure Blob Storage (container privato label-uploads)
  onStatusChange?.("Caricamento foto etichetta su Azure Storage...");
  const uploadRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "x-ms-blob-type": "BlockBlob",
      "Content-Type": verifiedContentType,
    },
    body: file,
  });

  if (!uploadRes.ok) {
    throw new Error(`Caricamento su Blob Storage fallito (${uploadRes.status})`);
  }

  // 3. Polling asincrono (Claim-Check) fino al completamento di Document Intelligence + Translator
  onStatusChange?.("Lettura OCR e traduzione automatica in corso (Azure AI)...");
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

  throw new Error("Timeout analisi OCR: riprova con un'immagine più nitida.");
}
