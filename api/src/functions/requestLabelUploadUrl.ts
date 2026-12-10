import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import {
  BlobSASPermissions,
  BlobServiceClient,
  SASProtocol,
  StorageSharedKeyCredential,
  generateBlobSASQueryParameters,
} from "@azure/storage-blob";
import { randomUUID } from "crypto";

const ALLOWED_MIME_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
};

function parseConnectionString(connStr: string): { accountName: string; accountKey: string } {
  const parts = Object.fromEntries(
    connStr
      .split(";")
      .filter(Boolean)
      .map((part) => {
        const idx = part.indexOf("=");
        return [part.slice(0, idx), part.slice(idx + 1)];
      })
  );

  if (!parts.AccountName || !parts.AccountKey) {
    throw new Error("Invalid LABEL_STORAGE_CONNECTION_STRING configuration.");
  }

  return { accountName: parts.AccountName, accountKey: parts.AccountKey };
}

export async function requestLabelUploadUrl(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  try {
    const connStr = process.env.LABEL_STORAGE_CONNECTION_STRING;
    if (!connStr) {
      context.error("Missing LABEL_STORAGE_CONNECTION_STRING");
      return { status: 500, jsonBody: { error: "Storage configuration missing on server." } };
    }

    let body: { contentType?: string } = {};
    try {
      body = (await request.json()) as { contentType?: string };
    } catch {
      body = {};
    }

    const contentType = (body.contentType || "image/jpeg").toLowerCase().trim();
    const ext = ALLOWED_MIME_TYPES[contentType];
    if (!ext) {
      return {
        status: 400,
        jsonBody: {
          error: "Unsupported file type. Allowed types: image/jpeg, image/png.",
        },
      };
    }

    const jobId = randomUUID();
    const blobName = `${jobId}.${ext}`;
    const uploadsContainer = "label-uploads";
    const resultsContainer = "ocr-results";

    const { accountName, accountKey } = parseConnectionString(connStr);
    const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);

    const startsOn = new Date(Date.now() - 60 * 1000);
    const expiresOn = new Date(Date.now() + 5 * 60 * 1000);

    const sasToken = generateBlobSASQueryParameters(
      {
        containerName: uploadsContainer,
        blobName,
        permissions: BlobSASPermissions.parse("cw"),
        startsOn,
        expiresOn,
        protocol: SASProtocol.Https,
        contentType,
      },
      sharedKeyCredential
    ).toString();

    const uploadUrl = `https://${accountName}.blob.core.windows.net/${uploadsContainer}/${blobName}?${sasToken}`;

    const blobServiceClient = BlobServiceClient.fromConnectionString(connStr);
    const resultsClient = blobServiceClient.getContainerClient(resultsContainer);
    const initialPayload = JSON.stringify({
      jobId,
      blobName,
      status: "pending",
      createdAt: new Date().toISOString(),
    });

    await resultsClient
      .getBlockBlobClient(`${jobId}.json`)
      .upload(initialPayload, Buffer.byteLength(initialPayload), {
        blobHTTPHeaders: { blobContentType: "application/json" },
      });

    return {
      status: 201,
      jsonBody: {
        jobId,
        blobName,
        uploadUrl,
        expiresInSeconds: 300,
      },
    };
  } catch (err) {
    context.error("Error generating upload SAS URL:", err);
    return {
      status: 500,
      jsonBody: { error: "Failed to initialize label upload." },
    };
  }
}

app.http("requestLabelUploadUrl", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "ocr/upload-url",
  handler: requestLabelUploadUrl,
});
