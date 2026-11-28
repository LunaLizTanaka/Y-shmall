const ALLOWED_HOSTS = new Set(["duckapps.com.br", "app.duckapps.com.br"]);

export function validateChatUrl(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Informe o link de uma conversa do Ducks.");
  }

  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("O endereço informado não é uma URL válida.");
  }

  if (url.protocol !== "https:") {
    throw new Error("Por segurança, somente HTTPS é permitido.");
  }
  if (!ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error("Somente duckapps.com.br e app.duckapps.com.br são permitidos.");
  }
  if (!/^\/chat\/[^/]+\/?$/.test(url.pathname)) {
    throw new Error("O link precisa apontar diretamente para uma conversa (/chat/ID).");
  }
  if (url.username || url.password) {
    throw new Error("Links com usuário ou senha embutidos não são permitidos.");
  }

  return url;
}

export function safeUrlSummary(url) {
  return {
    hostname: url.hostname,
    path: "/chat/{id}"
  };
}
