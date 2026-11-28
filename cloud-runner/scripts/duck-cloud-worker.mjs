import { validateChatUrl } from "./duck-url.mjs";

const FORM = 'form[data-testid="chat-compositor"]';
const FIELD = 'textarea[aria-label="Mensagem"]';
const BUTTON = 'button[aria-label="Enviar mensagem"][type="submit"]';
const ALLOWED_DOMAINS = /(^|\.)duckapps\.com\.br$/;
const ALLOWED_ORIGINS = new Set(["https://duckapps.com.br", "https://app.duckapps.com.br"]);
const FIRST_OPEN_DELAY_MS = 1000;
const BETWEEN_MESSAGES_MS = 1000;
const WORKER_WINDOW_MS = 180000;

export function validateStorageState(state) {
  if (!state || typeof state !== "object" || !Array.isArray(state.cookies) || !Array.isArray(state.origins)) {
    throw new Error("A sessão armazenada está em formato inválido.");
  }
  for (const cookie of state.cookies) {
    if (!cookie || typeof cookie.domain !== "string" || !ALLOWED_DOMAINS.test(cookie.domain)) {
      throw new Error("A sessão contém cookie fora do domínio permitido do Ducks.");
    }
  }
  for (const origin of state.origins) {
    if (!origin || !ALLOWED_ORIGINS.has(origin.origin)) {
      throw new Error("A sessão contém origem fora dos domínios permitidos do Ducks.");
    }
    if (origin.localStorage !== undefined && !Array.isArray(origin.localStorage)) {
      throw new Error("O armazenamento local da sessão é inválido.");
    }
    if (origin.sessionStorage !== undefined && !Array.isArray(origin.sessionStorage)) {
      throw new Error("O armazenamento temporário da sessão é inválido.");
    }
  }
  return state;
}

export function formatDateTime(date, format = "br", timeZone = "America/Fortaleza") {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) throw new Error("Data inválida.");
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone, day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  if (format === "iso") return p.year + "-" + p.month + "-" + p.day + " " + p.hour + ":" + p.minute;
  if (format === "br_simple") return p.day + "/" + p.month + "/" + p.year + " - " + p.hour + ":" + p.minute;
  return p.day + "/" + p.month + "/" + p.year + " às " + p.hour + ":" + p.minute;
}

export function composeMessage(job, now = new Date()) {
  if (!job || typeof job.message_text !== "string" || !job.message_text.trim()) throw new Error("A mensagem está vazia.");
  if (job.message_text.length > 6000) throw new Error("A mensagem ultrapassa o limite de 6.000 caracteres.");
  if (job.include_datetime === true) {
    return formatDateTime(now, job.datetime_format, job.time_zone || "America/Fortaleza") + "\n" + job.message_text;
  }
  return job.message_text;
}

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function getConfig() {
  const url = process.env.YSHMALL_SUPABASE_URL;
  const key = process.env.YSHMALL_SUPABASE_PUBLISHABLE_KEY;
  const token = process.env.YSHMALL_OIDC_TOKEN;
  if (!url || !key || !token) throw new Error("Faltam variáveis para conectar o executor à nuvem.");
  return { functionUrl: url.replace(/\/$/, "") + "/functions/v1/yshmall-worker", key, token };
}

async function api(config, endpoint, body = {}) {
  const response = await fetch(config.functionUrl + "/" + endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": config.key,
      "Authorization": "Bearer " + config.token,
      "Cache-Control": "no-store"
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = typeof payload.message === "string" ? payload.message :
      typeof payload.error === "string" ? payload.error : "Erro HTTP " + response.status + " na nuvem.";
    throw new Error(reason.slice(0, 300));
  }
  return payload;
}

async function stage(config, job, workerId, value) {
  const result = await api(config, "stage", { queueId: job.id, workerId, stage: value });
  if (result.updated !== true) throw new Error("A reserva da mensagem expirou.");
}

async function complete(config, job, workerId, status, code, message) {
  const result = await api(config, "complete", {
    queueId: job.id, workerId, status, resultCode: code, resultMessage: message
  });
  if (result.completed !== true) throw new Error("Não foi possível registrar o resultado da mensagem.");
}

async function installSessionStorage(context, state) {
  await context.addInitScript(entries => {
    try {
      const entry = entries.find(x => x.origin === location.origin);
      if (!entry || !Array.isArray(entry.sessionStorage)) return;
      for (const item of entry.sessionStorage) {
        if (item && typeof item.name === "string" && typeof item.value === "string") {
          sessionStorage.setItem(item.name, item.value);
        }
      }
    } catch { /* Browser storage may be unavailable; composer check will fail safely. */ }
  }, state.origins || []);
}

async function inspect(page) {
  return page.evaluate(({ form, field, button }) => {
    const visible = el => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
    };
    const forms = [...document.querySelectorAll(form)].filter(visible);
    const fields = forms.flatMap(x => [...x.querySelectorAll(field)].filter(visible));
    const buttons = forms.flatMap(x => [...x.querySelectorAll(button)].filter(visible));
    return {
      host: location.hostname,
      isChat: /^\/chat\/[^/]+\/?$/.test(location.pathname),
      challenge: Boolean(document.querySelector('iframe[src*="challenges.cloudflare.com"]') ||
        document.querySelector('input[name="cf-turnstile-response"]')),
      forms: forms.length,
      fields: fields.length,
      buttons: buttons.length,
      fieldInForm: fields.length === 1 && fields[0].form === forms[0],
      buttonEnabled: buttons.length === 1 && !buttons[0].disabled
    };
  }, { form: FORM, field: FIELD, button: BUTTON });
}

async function processJob(browser, config, job, workerId, state, openDelayMs) {
  let context;
  let page;
  let sendingStarted = false;
  try {
    const target = validateChatUrl(job.chat_url);
    validateStorageState(state);
    if (typeof job.message_text !== "string" || !job.message_text.trim()) {
      await complete(config, job, workerId, "failed", "empty_message", "Mensagem vazia; nada foi enviado.");
      return;
    }

    await stage(config, job, workerId, "opening");
    context = await browser.newContext({ storageState: state, viewport: { width: 1365, height: 900 }, locale: "pt-BR" });
    await installSessionStorage(context, state);
    page = await context.newPage();
    await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (openDelayMs > 0) await delay(openDelayMs);

    let check = await inspect(page);
    if (check.challenge) {
      await complete(config, job, workerId, "failed", "security_challenge_required",
        "O Ducks solicitou uma verificação de segurança. Nenhum envio foi realizado.");
      return;
    }
    if (!check.isChat || !["duckapps.com.br", "app.duckapps.com.br"].includes(check.host)) {
      await complete(config, job, workerId, "failed", "authentication_required",
        "A sessão do Ducks expirou ou redirecionou para outra página. Reconecte na extensão.");
      return;
    }

    await stage(config, job, workerId, "waiting");
    try {
      await page.waitForFunction(({ form, field }) => {
        const forms = [...document.querySelectorAll(form)].filter(x => {
          const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0;
        });
        return forms.length === 1 && forms[0].querySelectorAll(field).length === 1;
      }, { form: FORM, field: FIELD }, { timeout: 15000 });
    } catch {
      check = await inspect(page);
      await complete(config, job, workerId, "failed",
        check.challenge ? "security_challenge_required" : "composer_not_found",
        "O campo de mensagem não ficou disponível. Nada foi enviado.");
      return;
    }

    check = await inspect(page);
    if (check.challenge || check.forms !== 1 || check.fields !== 1 || check.buttons !== 1 ||
        !check.fieldInForm || !check.buttonEnabled) {
      await complete(config, job, workerId, "failed", "composer_not_ready",
        "O formulário ou o botão de envio não passou na verificação. Nada foi enviado.");
      return;
    }

    const form = page.locator(FORM);
    const field = form.locator(FIELD);
    const button = form.locator(BUTTON);
    const text = composeMessage(job, new Date());
    await field.fill(text);

    check = await inspect(page);
    if (check.challenge || check.forms !== 1 || check.fields !== 1 || check.buttons !== 1 ||
        !check.fieldInForm || !check.buttonEnabled ||
        await field.inputValue() !== text || !(await button.isEnabled())) {
      await complete(config, job, workerId, "failed", "draft_only",
        "O texto ficou no campo, mas a conferência final falhou. Nada foi enviado.");
      return;
    }

    await stage(config, job, workerId, "sending");
    sendingStarted = true;
    await button.click({ timeout: 5000 });
    try {
      await page.waitForFunction(selector => {
        const el = document.querySelector(selector);
        return el instanceof HTMLTextAreaElement && el.value === "";
      }, FIELD, { timeout: 2500 });
      await complete(config, job, workerId, "sent", "ui_cleared",
        "A interface limpou o campo após o clique. Confira o histórico do Ducks para confirmar a publicação.");
    } catch {
      await complete(config, job, workerId, "uncertain", "submit_clicked",
        "O botão foi acionado, mas a interface não confirmou o resultado. Confira o histórico antes de tentar novamente.");
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Falha inesperada no executor.";
    if (sendingStarted) {
      await complete(config, job, workerId, "uncertain", "send_result_uncertain",
        "O executor falhou depois de iniciar o clique. A mensagem não será repetida automaticamente; confira o histórico.").catch(() => {});
    } else {
      await complete(config, job, workerId, "failed", "worker_error",
        "A preparação falhou antes do envio: " + reason.slice(0, 250)).catch(() => {});
    }
  } finally {
    if (context) await context.close().catch(() => {});
    if (page) await page.close().catch(() => {});
  }
}

export async function runWorker({ config = getConfig(), chromium, maxWindowMs = WORKER_WINDOW_MS } = {}) {
  if (!chromium) {
    const module = await import("playwright");
    chromium = module.chromium;
  }
  const deadline = Date.now() + maxWindowMs;
  let browser;
  let processed = 0;
  let firstChat = true;
  try {
    while (Date.now() < deadline) {
      const claim = await api(config, "claim", {});
      if (!claim.ok) throw new Error(claim.message || "A nuvem não autorizou a leitura da fila.");
      const jobs = Array.isArray(claim.jobs) ? claim.jobs : [];
      if (jobs.length === 0) break;
      const job = jobs[0];
      if (!claim.sessionState) {
        await complete(config, job, claim.workerId, "failed", "session_missing", "A sessão do Ducks não está disponível.");
        processed++;
        continue;
      }
      if (!browser) browser = await chromium.launch({ headless: true });
      await processJob(browser, config, job, claim.workerId, claim.sessionState, firstChat ? FIRST_OPEN_DELAY_MS : 0);
      firstChat = false;
      processed++;
      if (Date.now() + BETWEEN_MESSAGES_MS < deadline) await delay(BETWEEN_MESSAGES_MS);
      else break;
    }
    return { processed };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function main() {
  if (process.env.YSHMALL_ALLOW_SEND !== "true") {
    console.log(JSON.stringify({ status: "locked", reason: "explicit_workflow_confirmation_required" }));
    return;
  }
  const result = await runWorker();
  console.log(JSON.stringify({ status: "worker_finished", ...result, messageTextLogged: false }));
}

if (import.meta.url === "file://" + process.argv[1]) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : "Falha no executor remoto.");
    process.exitCode = 1;
  });
}