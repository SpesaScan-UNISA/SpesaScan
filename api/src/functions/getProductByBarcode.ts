import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";

// Struttura parziale dei dati restituiti dall'API v2 di Open Food Facts
interface OpenFoodFactsProduct {
  product_name?: string;
  product_name_it?: string;
  brands?: string;
  image_front_url?: string;
  nutriscore_grade?: string;
  nova_group?: number;
  ingredients_text?: string;
  ingredients_text_it?: string;
  allergens_tags?: string[];
  additives_tags?: string[];
  nutriments?: Record<string, number | string>;
}

interface OpenFoodFactsApiResponse {
  status: number; // 1 = prodotto trovato, 0 = prodotto non presente nel catalogo
  code?: string;
  product?: OpenFoodFactsProduct;
}

export async function getProductByBarcode(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  // 1. Leggiamo il codice a barre dal parametro di rotta /api/products/{barcode}
  const barcode = (request.params.barcode ?? "").trim();

  // Validazione base: i codici EAN/UPC standard hanno tra 8 e 14 cifre numeriche
  if (!/^\d{8,14}$/.test(barcode)) {
    return {
      status: 400,
      jsonBody: {
        error: "Invalid barcode format. Expected 8 to 14 digits.",
        barcode,
      },
    };
  }

  context.log(`[func-spesascan-a] Fetching product from Open Food Facts for barcode: ${barcode}`);

  try {
    // 2. Chiamata all'API pubblica Open Food Facts v2
    // Open Food Facts richiede un User-Agent identificativo per evitare blocchi/rate-limit
    const offUrl = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json`;
    const response = await fetch(offUrl, {
      headers: {
        "User-Agent": "SpesaScan-UNISA/1.0 (Cloud Computing Project)",
        Accept: "application/json",
      },
    });

    if (!response.ok && response.status !== 404) {
      context.error(`Open Food Facts HTTP error: ${response.status}`);
      return {
        status: 502,
        jsonBody: { error: "Upstream error from Open Food Facts", upstreamStatus: response.status },
      };
    }

    const data = (await response.json()) as OpenFoodFactsApiResponse;

    // 3. Se status !== 1, il prodotto non è nel database (in Fase 3 attiverà il flusso foto + OCR)
    if (data.status !== 1 || !data.product) {
      return {
        status: 404,
        jsonBody: {
          found: false,
          barcode,
          message: "Product not found in Open Food Facts. Label photo OCR required.",
        },
      };
    }

    const p = data.product;

    // 4. Normalizziamo la risposta JSON per API Management e il Frontend React
    return {
      status: 200,
      jsonBody: {
        found: true,
        source: "open-food-facts",
        barcode: data.code ?? barcode,
        name: p.product_name_it || p.product_name || "Prodotto senza nome",
        brand: p.brands ?? "Marca non disponibile",
        imageUrl: p.image_front_url ?? null,
        nutriscore: p.nutriscore_grade ?? null,
        novaGroup: p.nova_group ?? null,
        ingredientsText: p.ingredients_text_it || p.ingredients_text || "",
        allergens: p.allergens_tags ?? [],
        additives: p.additives_tags ?? [],
        nutriments: p.nutriments ?? {},
      },
    };
  } catch (err) {
    context.error("Unexpected error calling Open Food Facts:", err);
    return {
      status: 500,
      jsonBody: { error: "Internal server error while fetching product data." },
    };
  }
}

// Registrazione della Function nel Programming Model v4
// Rotta esposta: GET /api/products/{barcode}
app.http("getProductByBarcode", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "products/{barcode}",
  handler: getProductByBarcode,
});
