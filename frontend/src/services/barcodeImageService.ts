import { BrowserMultiFormatReader } from "@zxing/library";

interface NativeBarcodeResult {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<NativeBarcodeResult[]>;
}

interface WindowWithBarcodeDetector extends Window {
  BarcodeDetector?: new (options?: { formats?: string[] }) => NativeBarcodeDetector;
}

async function assertJpegOrPng(file: File): Promise<void> {
  if (file.size === 0) {
    throw new Error("Il file selezionato è vuoto.");
  }

  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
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

  if (!isJpeg && !isPng) {
    throw new Error("Formato non supportato: carica una foto del codice a barre in JPG/JPEG o PNG.");
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Impossibile leggere l'immagine del codice a barre."));
    img.src = src;
  });
}

function createRotatedPngDataUrl(img: HTMLImageElement): string | null {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (!width || !height) return null;

  const canvas = document.createElement("canvas");
  canvas.width = height;
  canvas.height = width;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -width / 2, -height / 2);

  return canvas.toDataURL("image/png");
}

export async function decodeBarcodeFromImage(file: File): Promise<string> {
  await assertJpegOrPng(file);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);

    // 1. Tentativo con API nativa BarcodeDetector (Chromium / Android / Edge)
    const DetectorCtor = (window as WindowWithBarcodeDetector).BarcodeDetector;
    if (DetectorCtor) {
      try {
        const detector = new DetectorCtor({
          formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"],
        });
        const detected = await detector.detect(img);
        const value = detected.find((item) => item.rawValue?.trim())?.rawValue?.trim();
        if (value) {
          return value;
        }
      } catch {
        // Fallback automatico su ZXing
      }
    }

    // 2. Fallback cross-browser con ZXing (orientamento originale)
    const reader = new BrowserMultiFormatReader();
    try {
      const result = await reader.decodeFromImageUrl(objectUrl);
      const text = result.getText()?.trim();
      if (text) {
        return text;
      }
    } catch {
      // Prova rotazione 90° se il codice a barre è verticale
    }

    // 3. Tentativo su immagine ruotata di 90°
    const rotatedDataUrl = createRotatedPngDataUrl(img);
    if (rotatedDataUrl) {
      try {
        const rotatedResult = await reader.decodeFromImageUrl(rotatedDataUrl);
        const rotatedText = rotatedResult.getText()?.trim();
        if (rotatedText) {
          return rotatedText;
        }
      } catch {
        // Nessun barcode rilevato
      }
    }

    throw new Error(
      "Nessun codice a barre rilevato nella foto. Avvicinati al codice mantenendolo nitido oppure inserisci le cifre manualmente."
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
