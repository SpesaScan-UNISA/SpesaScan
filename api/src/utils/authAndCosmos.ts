import { HttpRequest } from "@azure/functions";
import { CosmosClient, Container } from "@azure/cosmos";
import { createRemoteJWKSet, jwtVerify, JWTPayload } from "jose";

export interface AuthenticatedUser {
  userId: string;
  email?: string;
  displayName?: string;
}

let cachedCosmosClient: CosmosClient | null = null;
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let cachedTenantId: string | null = null;

function getRequiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getCosmosContainer(containerName: "user-profiles" | "scan-history"): Container {
  const endpoint = getRequiredEnv("COSMOS_DB_ENDPOINT");
  const key = getRequiredEnv("COSMOS_DB_KEY");
  const databaseId = process.env.COSMOS_DB_DATABASE?.trim() || "spesascan-db";

  if (!cachedCosmosClient) {
    cachedCosmosClient = new CosmosClient({ endpoint, key });
  }
  return cachedCosmosClient.database(databaseId).container(containerName);
}

export async function verifyEntraToken(request: HttpRequest): Promise<AuthenticatedUser> {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    throw new Error("UNAUTHORIZED: Missing Bearer token");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw new Error("UNAUTHORIZED: Empty Bearer token");
  }

  const tenantId = getRequiredEnv("ENTRA_TENANT_ID");
  const clientId = getRequiredEnv("ENTRA_CLIENT_ID");

  if (!cachedJwks || cachedTenantId !== tenantId) {
    const jwksUri = new URL(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`);
    cachedJwks = createRemoteJWKSet(jwksUri);
    cachedTenantId = tenantId;
  }

  const { payload } = await jwtVerify(token, cachedJwks, {
    audience: [clientId, `api://${clientId}`],
    issuer: [
      `https://login.microsoftonline.com/${tenantId}/v2.0`,
      `https://sts.windows.net/${tenantId}/`,
    ],
  });

  const claims = payload as JWTPayload & {
    oid?: string;
    preferred_username?: string;
    email?: string;
    name?: string;
  };

  const userId = (claims.oid || claims.sub || "").trim();
  if (!userId) {
    throw new Error("UNAUTHORIZED: Token missing oid/sub claim");
  }

  return {
    userId,
    email: claims.preferred_username || claims.email,
    displayName: claims.name,
  };
}

export function sanitizeStringArray(input: unknown, maxItems = 30, maxLength = 60): string[] {
  if (!Array.isArray(input)) {
    return [];
  }
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const item = raw.trim().slice(0, maxLength);
    if (!item) continue;
    const normalizedKey = item.toLowerCase();
    if (!seen.has(normalizedKey)) {
      seen.add(normalizedKey);
      cleaned.push(item);
    }
    if (cleaned.length >= maxItems) break;
  }
  return cleaned;
}
