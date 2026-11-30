# Changelog

All notable changes to `llm-json-fence` are documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-11-30

### Added
- **`extractJsonStream<T>(source, options?)`**: Native async generator supporting both `AsyncIterable<string | Uint8Array>` (OpenAI / Gemini / Anthropic SDK streams) and Web `ReadableStream<string | Uint8Array>` with multi-byte UTF-8 safe decoding and consecutive-snapshot deduplication (`dedupe: true` by default).
- **`extractJsonOrThrow<T>(input, options?)` & `JsonExtractionError`**: Ergonomic throwing API with typed `.code` (`ExtractErrorCode`) and `.raw` properties for backend routes and scripts.
- **Single-Quoted & Unquoted-Key FSM Repairs (`normalize-quotes`, `quote-unquoted-keys`)**: Safely repairs Python-style single-quoted dicts (`{'a': 'b'}`) and JS/JSON5 bare object keys (`{ title: "Quiz" }`) without corrupting apostrophes inside double-quoted strings.
- **UTF-8 BOM Handling (`strip-bom`)**: Cleanly strips leading `\uFEFF` byte-order marks.

### Tests
- Expanded Vitest suite from 21 to **30 unit tests** covering single-quoted dicts, unquoted keys, UTF-8 BOM, split multi-byte UTF-8 `ReadableStream` chunks, deduplication, and `JsonExtractionError`.

## [1.0.0] - 2026-11-26

### Added
- Initial zero-dependency release with dual ESM/CJS builds and strict TypeScript types.
- 5-stage extraction pipeline: `direct` fast-path, `fence` markdown extractor, string-aware `balanced` FSM scanner, structural `repaired` engine (comments, trailing commas, control chars, Pythonic literals), and `partial` streaming completion.
- `extractJson`, `extractAllJson`, `parsePartialJson`, and stateful `createJsonStreamParser`.
- Zero-coupling `SchemaValidator<T>` supporting both plain TypeScript type guards and Zod/Valibot `.safeParse()`.
