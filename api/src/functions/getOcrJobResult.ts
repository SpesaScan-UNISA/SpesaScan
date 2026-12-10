import { app, HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { BlobServiceClient } from "@azure/storage-blob";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getOcrJobResult(
  request: HttpRequest,
  context: InvocationContext
): Promise<HttpResponseInit> {
  const jobId = (request.params.jobId || "").trim();
  if (!UUID_REGEX.test(jobId)) {
    return { status: 400, jsonBody: { error: "Invalid jobId format." } };
  }

  const connStr = process.env.LABEL_STORAGE_CONNECTION_STRING;
  if (!connStr) {
    context.error("Missing LABEL_STORAGE_CONNECTION_STRING");
    return { status: 500, jsonBody: { error: "Storage configuration missing on server." } };
  }

  try {
    const blobServiceClient = BlobServiceClient.fromConnectionString(connStr);
    const containerClient = blobServiceClient.getContainerClient("ocr-results");
    const blobClient = containerClient.getBlockBlobClient(`${jobId}.json`);

    const exists = await blobClient.exists();
    if (!exists) {
      return { status: 404, jsonBody: { error: "OCR job not found." } };
    }

    const buffer = await blobClient.downloadToBuffer();
    const jobData = JSON.parse(buffer.toString("utf-8"));

    return {
      status: 200,
      jsonBody: jobData,
    };
  } catch (err) {
    context.error(`Error fetching OCR job ${jobId}:`, err);
    return {
      status: 500,
      jsonBody: { error: "Failed to retrieve OCR job status." },
    };
  }
}

app.http("getOcrJobResult", {
  methods: ["GET"],
  authLevel: "anonymous",
  route: "ocr/jobs/{jobId}",
  handler: getOcrJobResult,
});
