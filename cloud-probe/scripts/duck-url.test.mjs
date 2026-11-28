import test from "node:test";
import assert from "node:assert/strict";
import { safeUrlSummary, validateChatUrl } from "./duck-url.mjs";

test("aceita conversa em app.duckapps.com.br", () => {
  const url = validateChatUrl("https://app.duckapps.com.br/chat/gBlDKs3u");
  assert.equal(url.hostname, "app.duckapps.com.br");
  assert.deepEqual(safeUrlSummary(url), {
    hostname: "app.duckapps.com.br",
    path: "/chat/{id}"
  });
});

test("aceita conversa em duckapps.com.br", () => {
  assert.equal(
    validateChatUrl("https://duckapps.com.br/chat/776bb669-f4bc-4f9d-805d-332551d2de36").hostname,
    "duckapps.com.br"
  );
});

test("rejeita HTTP", () => {
  assert.throws(() => validateChatUrl("http://app.duckapps.com.br/chat/abc"), /HTTPS/);
});

test("rejeita outros domínios", () => {
  assert.throws(() => validateChatUrl("https://example.com/chat/abc"), /Somente/);
});

test("rejeita página que não é conversa", () => {
  assert.throws(() => validateChatUrl("https://app.duckapps.com.br/home"), /diretamente/);
});

test("rejeita credenciais embutidas", () => {
  assert.throws(() => validateChatUrl("https://user:pass@app.duckapps.com.br/chat/abc"), /usuário ou senha/);
});
