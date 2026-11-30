import { createJsonStreamParser } from "./extract.js";
import type { ExtractSuccess, StreamExtractOptions } from "./types.js";

type TextChunkSource =
  | AsyncIterable<string | Uint8Array>
  | ReadableStream<string | Uint8Array>;

/**
 * Async generator that consumes an LLM token stream (`AsyncIterable<string | Uint8Array>`
 * or Web `ReadableStream<string | Uint8Array>`) and yields typed, validated JSON snapshots
 * as tokens arrive.
 *
 * Consecutive duplicate snapshots (e.g., chunks containing only whitespace or incomplete
 * object keys) are suppressed by default (`dedupe: true`) to prevent wasted UI re-renders.
 */
export async function* extractJsonStream<T = unknown>(
  source: TextChunkSource,
  options: StreamExtractOptions<T> = {}
): AsyncGenerator<ExtractSuccess<T>, void, void> {
  const { dedupe = true, ...extractOpts } = options;
  const parser = createJsonStreamParser<T>(extractOpts);
  const decoder = new TextDecoder();
  let lastEmittedRaw: string | null = null;

  for await (const rawChunk of toAsyncIterable(source)) {
    const textChunk =
      typeof rawChunk === "string"
        ? rawChunk
        : decoder.decode(rawChunk, { stream: true });

    if (!textChunk) continue;

    const res = parser.push(textChunk);
    if (res.ok) {
      if (!dedupe || res.rawJson !== lastEmittedRaw) {
        lastEmittedRaw = res.rawJson;
        yield res;
      }
    }
  }

  // Flush any trailing multi-byte UTF-8 decoder state
  const trailing = decoder.decode();
  if (trailing) {
    parser.push(trailing);
  }

  // Emit final strict parse if it differs from the last partial snapshot
  const finalRes = parser.finish();
  if (finalRes.ok && (!dedupe || finalRes.rawJson !== lastEmittedRaw)) {
    yield finalRes;
  }
}

async function* toAsyncIterable(
  source: TextChunkSource
): AsyncIterable<string | Uint8Array> {
  if (isReadableStream(source)) {
    const reader = source.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value !== undefined) yield value;
      }
    } finally {
      reader.releaseLock();
    }
    return;
  }

  for await (const chunk of source) {
    yield chunk;
  }
}

function isReadableStream(
  value: TextChunkSource
): value is ReadableStream<string | Uint8Array> {
  return (
    typeof value === "object" &&
    value !== null &&
    "getReader" in value &&
    typeof value.getReader === "function"
  );
}
