import {
  BlobServiceClient,
  BlobSASPermissions,
  generateBlobSASQueryParameters,
} from "@azure/storage-blob";
import { DefaultAzureCredential } from "@azure/identity";

let serviceClient: BlobServiceClient | null = null;

function client(): BlobServiceClient {
  if (serviceClient) return serviceClient;
  const account = process.env.AZURE_STORAGE_ACCOUNT_NAME;
  if (!account) {
    throw new Error("AZURE_STORAGE_ACCOUNT_NAME not set");
  }
  serviceClient = new BlobServiceClient(
    `https://${account}.blob.core.windows.net`,
    new DefaultAzureCredential(),
  );
  return serviceClient;
}

export async function uploadBuffer(
  container: string,
  path: string,
  buffer: Buffer,
  contentType: string,
): Promise<void> {
  const c = client().getContainerClient(container);
  await c.createIfNotExists();
  const blob = c.getBlockBlobClient(path);
  await blob.uploadData(buffer, {
    blobHTTPHeaders: { blobContentType: contentType },
  });
}

export async function getDownloadUrl(
  container: string,
  path: string,
  ttlMinutes = 5,
): Promise<string> {
  const svc = client();
  const c = svc.getContainerClient(container);
  const blob = c.getBlockBlobClient(path);

  const startsOn = new Date(Date.now() - 60 * 1000); // 1 min skew
  const expiresOn = new Date(Date.now() + ttlMinutes * 60 * 1000);

  const userDelegationKey = await svc.getUserDelegationKey(startsOn, expiresOn);

  const sas = generateBlobSASQueryParameters(
    {
      containerName: container,
      blobName: path,
      permissions: BlobSASPermissions.parse("r"),
      startsOn,
      expiresOn,
    },
    userDelegationKey,
    svc.accountName,
  );

  return `${blob.url}?${sas.toString()}`;
}

export async function deleteBlob(container: string, path: string): Promise<void> {
  const c = client().getContainerClient(container);
  await c.deleteBlob(path, { deleteSnapshots: "include" });
}
