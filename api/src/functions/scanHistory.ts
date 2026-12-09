import { randomUUID } from "crypto";
import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  getCosmosContainer,
  sanitizeStringArray,
  verifyEntraToken,
} from "../utils/authAndCosmos";

export type CompatibilityStatus = "compatible" | "warning" | "incompatible" | "unknown";
export type ScanSource = "barcode" | "ocr" | "manual";

export interface ScanHistoryItem {
  id: string;
  userId: string;
  source: ScanSource;
  barcode?: string;
  productName: string;
  brand?: string;
  ingredientsText?: string;
  allergensDetected: string[];
  additivesDetected: string[];
  compatibilityStatus: CompatibilityStatus;
  compatibilityReasons: string[];
  scannedAt: string;
}

const ALLOWED_SOURCES: ScanSource[] = ["barcode", "ocr", "manual"];
const ALLOWED_STATUSES: CompatibilityStatus[] = [
  "compatible",
  "warning",
  "incompatible",
  "unknown",
];

export async function scanHistoryHandler(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  let user;
  try {
    user = await verifyEntraToken(request);
  } catch (err) {
    context.warn("Unauthorized scanHistory request:", (err as Error).message);
    return {
      status: 401,
      jsonBody: { error: "Token Microsoft Entra ID mancante o non valido." },
    };
  }

  try {
    const container = getCosmosContainer("scan-history");

    if (request.method === "GET") {
      const rawLimit = Number(request.query.get("limit") || "20");
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(Math.trunc(rawLimit), 1), 50)
        : 20;

      const querySpec = {
        query:
          "SELECT TOP @limit * FROM c WHERE c.userId = @userId ORDER BY c.scannedAt DESC",
        parameters: [
          { name: "@limit", value: limit },
          { name: "@userId", value: user.userId },
        ],
      };

      const { resources } = await container.items
        .query<ScanHistoryItem>(querySpec, { partitionKey: user.userId })
        .fetchAll();

      return {
        status: 200,
        jsonBody: {
          items: resources,
          count: resources.length,
        },
      };
    }

    if (request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const productName =
        typeof body.productName === "string" ? body.productName.trim().slice(0, 200) : "";

      if (!productName) {
        return {
          status: 400,
          jsonBody: { error: "Il campo 'productName' è obbligatorio." },
        };
      }

      const rawSource = typeof body.source === "string" ? body.source : "barcode";
      const source: ScanSource = ALLOWED_SOURCES.includes(rawSource as ScanSource)
        ? (rawSource as ScanSource)
        : "barcode";

      const rawStatus =
        typeof body.compatibilityStatus === "string" ? body.compatibilityStatus : "unknown";
      const compatibilityStatus: CompatibilityStatus = ALLOWED_STATUSES.includes(
        rawStatus as CompatibilityStatus
      )
        ? (rawStatus as CompatibilityStatus)
        : "unknown";

      const scanRecord: ScanHistoryItem = {
        id: randomUUID(),
        userId: user.userId,
        source,
        barcode:
          typeof body.barcode === "string" && body.barcode.trim()
            ? body.barcode.trim().slice(0, 64)
            : undefined,
        productName,
        brand:
          typeof body.brand === "string" && body.brand.trim()
            ? body.brand.trim().slice(0, 120)
            : undefined,
        ingredientsText:
          typeof body.ingredientsText === "string" && body.ingredientsText.trim()
            ? body.ingredientsText.trim().slice(0, 4000)
            : undefined,
        allergensDetected: sanitizeStringArray(body.allergensDetected, 40, 80),
        additivesDetected: sanitizeStringArray(body.additivesDetected, 40, 80),
        compatibilityStatus,
        compatibilityReasons: sanitizeStringArray(body.compatibilityReasons, 20, 200),
        scannedAt: new Date().toISOString(),
      };

      const { resource } = await container.items.create<ScanHistoryItem>(scanRecord);
      return {
        status: 201,
        jsonBody: resource ?? scanRecord,
      };
    }

    return { status: 405, jsonBody: { error: "Method not allowed." } };
  } catch (err) {
    context.error("Error in scanHistoryHandler:", err);
    return {
      status: 500,
      jsonBody: { error: "Errore interno durante l'accesso allo storico su Cosmos DB." },
    };
  }
}

app.http("scanHistory", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "user/scans",
  handler: scanHistoryHandler,
});
