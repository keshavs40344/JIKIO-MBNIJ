export interface StorageUploadResult {
  storageKey: string;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: number;
}

export interface IStorageProvider {
  readonly providerName: string;
  isConfigured(): boolean;
  upload(key: string, buffer: Buffer, mimeType: string): Promise<void>;
  read?(key: string): Promise<Buffer>;
  generateSignedDownloadUrl(key: string, ttlSeconds: number): Promise<string>;
  verifySignature?(key: string, expiresAt: number, signature: string): boolean;
  delete(key: string): Promise<void>;
}
