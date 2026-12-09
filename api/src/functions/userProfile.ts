import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  getCosmosContainer,
  sanitizeStringArray,
  verifyEntraToken,
} from "../utils/authAndCosmos";

export interface UserDietaryProfile {
  id: string;
  userId: string;
  email?: string;
  displayName?: string;
  allergies: string[];
  intolerances: string[];
  dietaryPreferences: string[];
  avoidAdditives: string[];
  customNotes: string;
  updatedAt: string | null;
}

export async function userProfileHandler(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  let user;
  try {
    user = await verifyEntraToken(request);
  } catch (err) {
    context.warn("Unauthorized userProfile request:", (err as Error).message);
    return {
      status: 401,
      jsonBody: { error: "Token Microsoft Entra ID mancante o non valido." },
    };
  }

  try {
    const container = getCosmosContainer("user-profiles");

    if (request.method === "GET") {
      try {
        const { resource } = await container
          .item(user.userId, user.userId)
          .read<UserDietaryProfile>();

        if (resource) {
          return { status: 200, jsonBody: resource };
        }
      } catch (readErr: unknown) {
        const statusCode = (readErr as { code?: number })?.code;
        if (statusCode !== 404) {
          throw readErr;
        }
      }

      const emptyProfile: UserDietaryProfile = {
        id: user.userId,
        userId: user.userId,
        email: user.email,
        displayName: user.displayName,
        allergies: [],
        intolerances: [],
        dietaryPreferences: [],
        avoidAdditives: [],
        customNotes: "",
        updatedAt: null,
      };
      return { status: 200, jsonBody: emptyProfile };
    }

    if (request.method === "PUT") {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const customNotes =
        typeof body.customNotes === "string" ? body.customNotes.trim().slice(0, 500) : "";

      const profileToSave: UserDietaryProfile = {
        id: user.userId,
        userId: user.userId,
        email: user.email,
        displayName: user.displayName,
        allergies: sanitizeStringArray(body.allergies),
        intolerances: sanitizeStringArray(body.intolerances),
        dietaryPreferences: sanitizeStringArray(body.dietaryPreferences),
        avoidAdditives: sanitizeStringArray(body.avoidAdditives),
        customNotes,
        updatedAt: new Date().toISOString(),
      };

      const { resource } = await container.items.upsert<UserDietaryProfile>(profileToSave);
      return { status: 200, jsonBody: resource ?? profileToSave };
    }

    return { status: 405, jsonBody: { error: "Method not allowed." } };
  } catch (err) {
    context.error("Error in userProfileHandler:", err);
    return {
      status: 500,
      jsonBody: { error: "Errore interno durante l'accesso al profilo su Cosmos DB." },
    };
  }
}

app.http("userProfile", {
  methods: ["GET", "PUT"],
  authLevel: "anonymous",
  route: "user/profile",
  handler: userProfileHandler,
});
