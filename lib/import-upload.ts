const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_FILE_BYTES + 64 * 1024;

export class ImportUploadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function readImportUpload(req: Request) {
  const contentType = req.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data(?:;|$)/i.test(contentType) || !req.body) {
    throw new ImportUploadError('File Excel (.xlsx) wajib diunggah.', 400);
  }
  const tooLarge = () => new ImportUploadError('Ukuran file maksimal 5 MB.', 413);
  if (Number(req.headers.get('content-length')) > MAX_MULTIPART_BYTES) throw tooLarge();

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_MULTIPART_BYTES) {
        await reader.cancel().catch(() => {});
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  const form = await new Response(body, { headers: { 'content-type': contentType } }).formData();
  const file = form.get('file');
  if (!(file instanceof File)) throw new ImportUploadError('File Excel (.xlsx) wajib diunggah.', 400);
  if (!file.name.toLowerCase().endsWith('.xlsx')) throw new ImportUploadError('Format file harus .xlsx.', 400);
  if (file.size > MAX_FILE_BYTES) throw tooLarge();
  return {
    studioId: String(form.get('studioId') ?? '').trim(),
    allowOverwriteVerified: form.get('allowOverwriteVerified') === 'true',
    file,
  };
}
