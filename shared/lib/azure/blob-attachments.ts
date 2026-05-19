// shared/lib/azure/blob-attachments.ts
//
// Helper for uploading chat-tile attachments to Azure Blob Storage.
// Auth: Managed Identity (DefaultAzureCredential). Container is created on
// demand; storage account name comes from AZURE_STORAGE_ACCOUNT (the same
// account used by projektplaner — see docs/projektplaner-blob-setup.md).

import { BlobServiceClient } from "@azure/storage-blob";
import { DefaultAzureCredential } from "@azure/identity";
import { randomUUID } from "crypto";

const CONTAINER = process.env.AZURE_CHAT_ATTACHMENT_CONTAINER || "chat-attachments";

let cachedClient: BlobServiceClient | null = null;

function getServiceClient(): BlobServiceClient {
    if (cachedClient) return cachedClient;
    const account = process.env.AZURE_STORAGE_ACCOUNT;
    if (!account) throw new Error("AZURE_STORAGE_ACCOUNT env var not set — blob attachments disabled.");
    cachedClient = new BlobServiceClient(`https://${account}.blob.core.windows.net`, new DefaultAzureCredential());
    return cachedClient;
}

export async function uploadAttachment(input: {
    userId: number;
    threadId: string;
    filename: string;
    mime: string;
    data: Buffer;
}): Promise<string> {
    const container = getServiceClient().getContainerClient(CONTAINER);
    await container.createIfNotExists();
    const safeName = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const blobName = `${input.userId}/${input.threadId}/${randomUUID()}-${safeName}`;
    const block = container.getBlockBlobClient(blobName);
    await block.uploadData(input.data, {
        blobHTTPHeaders: { blobContentType: input.mime },
    });
    return block.url;
}

export async function getAttachmentBuffer(blobUrl: string): Promise<Buffer> {
    const u = new URL(blobUrl);
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length < 2) throw new Error("invalid_blob_url");
    const containerName = parts[0];
    const blobName = parts.slice(1).join("/");
    const container = getServiceClient().getContainerClient(containerName);
    const block = container.getBlockBlobClient(blobName);
    const download = await block.downloadToBuffer();
    return download;
}
