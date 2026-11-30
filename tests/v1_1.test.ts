import { describe, expect, it } from "vitest";
import {
  JsonExtractionError,
  extractJson,
  extractJsonOrThrow,
  extractJsonStream,
  repairJsonText,
} from "../src/index.js";

describe("v1.1.0 — Single quotes, unquoted keys & UTF-8 BOM repair", () => {
  it("repairs Python-style single-quoted dicts while handling embedded quotes", () => {
    const raw = `\`\`\`json
{'title': 'He said "hello"', 'contraction': 'don\\'t panic', 'active': True, 'meta': None,}
\`\`\``;

    const res = extractJson<{
      title: string;
      contraction: string;
      active: boolean;
      meta: null;
    }>(raw);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.repaired).toBe(true);
    expect(res.repairs).toContain("normalize-quotes");
    expect(res.repairs).toContain("normalize-python-literals");
    expect(res.repairs).toContain("strip-trailing-commas");
    expect(res.data).toEqual({
      title: 'He said "hello"',
      contraction: "don't panic",
      active: true,
      meta: null,
    });
  });

  it("never corrupts apostrophes inside standard double-quoted JSON strings", () => {
    const raw = '{"message": "It\'s working and won\'t break!", "ok": true}';
    const res = extractJson<{ message: string; ok: boolean }>(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.strategy).toBe("direct");
    expect(res.data.message).toBe("It's working and won't break!");
  });

  it("quotes bare unquoted object keys in JS/JSON5-style LLM outputs", () => {
    const raw = `{
      title: "Hash Tables",
      max_score: 100,
      nested: { is-valid: true, $ref: "abc" },
      items: ["a:b", "not:a:key"]
    }`;

    const res = extractJson<{
      title: string;
      max_score: number;
      nested: { "is-valid": boolean; $ref: string };
      items: string[];
    }>(raw);

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.repairs).toContain("quote-unquoted-keys");
    expect(res.data).toEqual({
      title: "Hash Tables",
      max_score: 100,
      nested: { "is-valid": true, $ref: "abc" },
      items: ["a:b", "not:a:key"],
    });
  });

  it("handles UTF-8 BOM cleanly in both extractJson and repairJsonText", () => {
    const withBom = '\uFEFF{"bom": true}';
    const rep = repairJsonText(withBom);
    expect(rep.repairs).toContain("strip-bom");
    expect(rep.text).toBe('{"bom": true}');

    const res = extractJson<{ bom: boolean }>(withBom);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.data.bom).toBe(true);
  });
});

describe("v1.1.0 — extractJsonOrThrow & JsonExtractionError", () => {
  it("returns typed data directly on success", () => {
    const data = extractJsonOrThrow<{ score: number }>('```json\n{"score": 98}\n```');
    expect(data).toEqual({ score: 98 });
  });

  it("throws typed JsonExtractionError with code and raw payload on failure", () => {
    try {
      extractJsonOrThrow("No json anywhere here");
      expect.unreachable("Should have thrown JsonExtractionError");
    } catch (err) {
      expect(err).toBeInstanceOf(JsonExtractionError);
      const jErr = err as JsonExtractionError;
      expect(jErr.code).toBe("NO_JSON_FOUND");
      expect(jErr.raw).toBe("No json anywhere here");
    }
  });
});

describe("v1.1.0 — extractJsonStream (AsyncIterable & Web ReadableStream)", () => {
  it("yields deduplicated incremental snapshots from an AsyncIterable<string>", async () => {
    async function* tokenStream(): AsyncGenerator<string> {
      yield "Sure! Here is your JSON:\n```json\n";
      yield '{"topic": "OS"';
      yield "   "; // whitespace-only chunk should be deduped!
      yield ', "cards": ["cgr';
      yield 'oups", "MVCC"]';
      yield "}\n```";
    }

    const snapshots: { topic?: string; cards?: string[] }[] = [];
    for await (const snap of extractJsonStream<{ topic?: string; cards?: string[] }>(
      tokenStream()
    )) {
      snapshots.push(snap.data);
    }

    expect(snapshots.length).toBeGreaterThanOrEqual(3);
    expect(snapshots[0]).toEqual({ topic: "OS" });
    expect(snapshots[snapshots.length - 1]).toEqual({
      topic: "OS",
      cards: ["cgroups", "MVCC"],
    });
  });

  it("consumes a Web ReadableStream<Uint8Array> with split multi-byte UTF-8 characters", async () => {
    const full = '```json\n{"emoji": "🚀", "status": "ok"}\n```';
    const bytes = new TextEncoder().encode(full);

    // Deliberately split inside the 4-byte 🚀 UTF-8 sequence!
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 21));
        controller.enqueue(bytes.slice(21, 23));
        controller.enqueue(bytes.slice(23));
        controller.close();
      },
    });

    let last: { emoji?: string; status?: string } | null = null;
    for await (const snap of extractJsonStream<{ emoji?: string; status?: string }>(
      stream
    )) {
      last = snap.data;
    }

    expect(last).toEqual({ emoji: "🚀", status: "ok" });
  });

  it("emits every chunk snapshot when dedupe: false", async () => {
    async function* chunks(): AsyncGenerator<string> {
      yield '{"a": 1';
      yield "   ";
      yield "}";
    }

    const count: number[] = [];
    for await (const snap of extractJsonStream<{ a: number }>(chunks(), {
      dedupe: false,
    })) {
      count.push(snap.data.a);
    }
    expect(count.length).toBeGreaterThanOrEqual(3);
  });
});
