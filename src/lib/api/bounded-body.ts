export type BoundedBodyResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string };

export async function readBoundedBody(
  request: Request,
  maximumBytes: number,
): Promise<BoundedBodyResult<Uint8Array>> {
  if (!Number.isInteger(maximumBytes) || maximumBytes < 1) {
    return { ok: false, message: "Request body size limit is invalid." };
  }
  const declaredLength = request.headers.get("content-length");
  if (declaredLength) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) return { ok: false, message: "Content-Length is invalid." };
    if (length > maximumBytes) return { ok: false, message: "Request body exceeds the configured size limit." };
  }
  if (!request.body) return { ok: false, message: "Request body is required." };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      total += value.byteLength;
      if (total > maximumBytes) {
        await reader.cancel("Request body exceeded configured limit.");
        return { ok: false, message: "Request body exceeds the configured size limit." };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, message: "Request body could not be read." };
  } finally {
    reader.releaseLock();
  }
  if (total < 1) return { ok: false, message: "Request body is required." };
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { ok: true, data: bytes };
}

export async function readBoundedJson(
  request: Request,
  maximumBytes: number,
): Promise<BoundedBodyResult<unknown>> {
  const bytes = await readBoundedBody(request, maximumBytes);
  if (!bytes.ok) return bytes;
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.data); }
  catch { return { ok: false, message: "Request body must contain valid UTF-8 JSON." }; }
  try { return { ok: true, data: JSON.parse(text) as unknown }; }
  catch { return { ok: false, message: "Request body must contain valid JSON." }; }
}
