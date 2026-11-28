import test from "node:test";
import assert from "node:assert/strict";
import { validateChatUrl } from "./duck-url.mjs";
import { composeMessage, formatDateTime, validateStorageState } from "./duck-cloud-worker.mjs";

test("accepts only direct HTTPS Ducks chat links", () => {
  assert.equal(validateChatUrl("https://app.duckapps.com.br/chat/abc").hostname, "app.duckapps.com.br");
  assert.throws(() => validateChatUrl("http://app.duckapps.com.br/chat/abc"), /HTTPS/);
  assert.throws(() => validateChatUrl("https://example.com/chat/abc"), /Somente/);
  assert.throws(() => validateChatUrl("https://duckapps.com.br/account"), /diretamente/);
  assert.throws(() => validateChatUrl("https://user:pass@duckapps.com.br/chat/abc"), /usuário ou senha/);
});

test("formats date and time in the schedule's timezone", () => {
  const instant = new Date("2026-11-28T15:05:00.000Z");
  assert.equal(formatDateTime(instant, "br", "America/Fortaleza"), "28/11/2026 às 12:05");
  assert.equal(formatDateTime(instant, "br_simple", "America/Fortaleza"), "28/11/2026 - 12:05");
  assert.equal(formatDateTime(instant, "iso", "America/Fortaleza"), "2026-11-28 12:05");
});

test("date prefix is added only when requested", () => {
  const job = {
    message_text: "Mensagem de teste",
    include_datetime: true,
    datetime_format: "iso",
    time_zone: "America/Fortaleza"
  };
  assert.equal(
    composeMessage(job, new Date("2026-11-28T15:05:00.000Z")),
    "2026-11-28 12:05\nMensagem de teste"
  );
  assert.equal(composeMessage({ ...job, include_datetime: false }), "Mensagem de teste");
});

test("rejects blank and oversized messages", () => {
  assert.throws(() => composeMessage({ message_text: "   " }), /vazia/);
  assert.throws(() => composeMessage({ message_text: "x".repeat(6001) }), /6.000/);
});

test("accepts only storage state for Ducks origins and cookies", () => {
  const state = {
    cookies: [{ name: "session", value: "not-a-real-secret", domain: ".duckapps.com.br", path: "/" }],
    origins: [{ origin: "https://app.duckapps.com.br", localStorage: [], sessionStorage: [] }]
  };
  assert.equal(validateStorageState(state), state);
  assert.throws(() => validateStorageState({ ...state, cookies: [{ name: "x", domain: ".example.com" }] }), /cookie fora/);
  assert.throws(() => validateStorageState({ ...state, origins: [{ origin: "https://example.com", localStorage: [] }] }), /origem fora/);
});
