/**
 * Stage 2 Scaffolding: Browser Cache API helper for storing quantized ONNX weights
 * locally across phone & laptop sessions so models download once.
 */

const MODEL_CACHE_NAME = 'chord-onnx-models-v1';

export async function isModelCached(modelUrl: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open(MODEL_CACHE_NAME);
    const match = await cache.match(modelUrl);
    return Boolean(match);
  } catch {
    return false;
  }
}

/**
 * Checks whether an ONNX model binary actually exists on the server
 * (guards against SPA/Vite dev server HTML 200 fallbacks).
 */
export async function probeRemoteModel(modelUrl: string): Promise<boolean> {
  if (typeof fetch === 'undefined') return false;
  try {
    const res = await fetch(modelUrl, { method: 'HEAD' });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) return false;
    return true;
  } catch {
    return false;
  }
}

export async function loadOrCacheModelBuffer(
  modelUrl: string,
  onProgress?: (loadedBytes: number, totalBytes: number | null) => void,
): Promise<ArrayBuffer> {
  if (typeof caches !== 'undefined') {
    const cache = await caches.open(MODEL_CACHE_NAME);
    const cached = await cache.match(modelUrl);
    if (cached) {
      return await cached.arrayBuffer();
    }
  }

  const response = await fetch(modelUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch ONNX model (${response.status}): ${modelUrl}`);
  }
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error(`Expected binary ONNX model at ${modelUrl}, received HTML fallback.`);
  }

  const totalHeader = response.headers.get('content-length');
  const totalBytes = totalHeader ? Number(totalHeader) : null;

  if (!response.body || !onProgress) {
    const buffer = await response.arrayBuffer();
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(MODEL_CACHE_NAME);
      await cache.put(modelUrl, new Response(buffer.slice(0)));
    }
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      onProgress(loadedBytes, totalBytes);
    }
  }

  const merged = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  if (typeof caches !== 'undefined') {
    const cache = await caches.open(MODEL_CACHE_NAME);
    await cache.put(modelUrl, new Response(merged.buffer.slice(0)));
  }

  return merged.buffer;
}

export async function clearCachedModels(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(MODEL_CACHE_NAME);
}
