import { validateChatUrl, safeUrlSummary } from "./duck-url.mjs";

const FORM_SELECTOR = 'form[data-testid="chat-compositor"]';
const FIELD_SELECTOR = 'textarea[aria-label="Mensage"]';
const POKEN;
  if (!supabaseUrl || !publishableKey || !oidcToken) {
    throw new Error("Faltam variáveis obrigatórias para conectar o executor à nuvem.");
  }
  return {
    functionUrl: `${supabaseUrl.replace(/\/$/, "")}/functions/v1/yshmall-worker`,
    publishableKey,
    oidcToken
  };
}

async function callWorkerApi(config, endpoint, body = {}) {
  const response = await fetch(`${config.functionUrl}/${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": config.publishableKey,
      "Authorization": `Bearer ${config.oidcToken}`,
      "Cache-Control": "no-store"
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const safeMessage = typeof payload.message === "string" ? payload.message :
      typeof payload.error === "string" ? payload.error : `A nuvem respondeu com HTTP ${response.status}.`;
    throw new Error(safeMessage.slice(0, 300));
  }
  return payload;
}

async function stage(config, queueId, workerId, nextStage) {
  const result = await callWorkerApi(config, "stage", {
    queueId,
    workerId,
    stage: nextStage
  });
  if (result.updated !== true) throw new Error("A reserva da mensagem expirou; outro executor poderá assumir a fila.");
}

async function complete(config, job, workerId, status, resultCode, resultMessage) {
  const result = await callWorkerApi(config, "complete", {
    queueId: job.id,
    workerId,
    status,
    resultCode,
    resultMessage
  });
  if (result.completed !== true) throw new Error("Não foi possível registrar o resultado desta mensagem.");
}

async function inspectComposer(page) {
  return await page.evaluate(({ formSelector, fieldSelector, buttonSelector }) => {
    const visible = element => {
      if (!(element instanceof HTMLElement)) return false;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return style.display !== "none" && style.visibility !== "hidden" &&
        rect.width > 0 && rect.height > 0;
    };
    const forms = [...document.querySelectorAll(formSelector)].filter(visible);
    const fields = forms.flatMap(form => [...form.querySelectorAll(fieldSelector)].filter(visible));
    const buttons = forms.flatMap(form => [...form.querySelectorAll(buttonSelector)].filter(visible));
    return {
      host: location.hostname,
      pathIsChat: /^\/chat\/[^/]+\/?$/.test(location.pathname),
      challenge: Boolean(
        document.querySelector('iframe[src*="challenges.cloudflare.com"]') ||
        document.querySelector('input[name="cf-turnstile-response"]')
      ),
      formCount: forms.length,
      fieldCount: fields.length,
      buttonCount: buttons.length,
      fieldBelongsToForm: fields.length === 1 && fields[0].form === forms[0],
      buttonEnabled: buttons.length === 1 ? !buttons[0].disabled : false
    };
  }, {
    formSelector: FORM_SELECTOR,
    fieldSelector: FIELD_SELECTOR,
    buttonSelector: BUTTON_SELECTOR
  });
}

async function installSessionStorage(context, state) {
  const origins = Array.isArray(state.origins) ? state.origins : [];
  await context.addInitScript((entries) => {
    try {
      const entry = entries.find(item => item.origin === window.location.origin);
      if (!entry || !Array.isArray(entry.sessionStorage)) return;
      for (const item of entry.sessionStorage) {
        if (item && typeof item.name === "string" && typeof item.value === "string") {
          window.sessionStorage.setItem(item.name, item.value);
        }
      }
    } catch {
      // Browser storage can be unavailable in restricted contexts; the worker
      // will still validate whether the chat composer became available.
    }
  }, origins);
}

async function processJob({ browser, config, job, workerId, storageState, openDelayMs = 0 }) {
  const target = validateChatUrl(job.chat_url);
  if (typeof job.message_text !== "string" || !job.message_text.trim()) {
    await complete(config, job, workerId, "failed", "empty_message", "A mensagem estava vazia; nada foi enviado.");
    return;
  }

  let context;
  let page;
  let sendStageStarted = false;
  try {
    validateStorageState(storageState);
    await stage(config, job.id, workerId, "opening");
    context = await browser.newContext({
      storageState,
      viewport: { width: 1365, height: 900 },
      locale: "pt-BR"
    });
    await installSessionStorage(context, storageState);
    page = await context.newPage();

    const navigation = await page.goto(target.href, {
      waitUntil: "domcontentloaded",
      timeout: 30000
    });
    await delay(OPEN_DELAY_MS);

    const firstInspection = await inspectComposer(page);
    if (firstInspection.challenge) {
      await complete(config, job, workerId, "failed", "security_challenge_required",
        "O Ducks solicitou uma verificação de segurança. Nenhum envio foi realizado.");
      return;
    }
    if (!firstInspection.pathIsChat || !["duckapps.com.br", "app.duckapps.com.br"].includes(firstInspection.host)) {
      await complete(config, job, workerId, "failed", "authentication_required",
        "A sessão do Ducks expirou ou redirecionou para outra página. Reconecte a conta na extensão.");
      return;
    }

    await stage(config, job.id, workerId, "waiting");
    try {
      await page.waitForFunction(({ formSelector, fieldSelector }) => {
        const forms = [...document.querySelectorAll(formSelector)].filter(form => {
          const rect = form.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        return forms.length === 1 && forms[0].querySelectorAll(fieldSelector).length === 1;
      }, { formSelector: FORM_SELECTOR, fieldSelector: FIELD_SELECTOR }, { timeout: 15000 });
    } catch {
      const check = await inspectComposer(page);
      const resultCode = check.challenge ? "security_challenge_required" : "composer_not_found";
      const reason = check.challenge
        ? "O Ducks solicitou uma verificação de segurança. Nenhum envio foi realizado."
        : "Não encontrei o campo de mensagem esperado. A mensagem não foi enviada.";
      await complete(config, job, workerId, "failed", resultCode, reason);
      return;
    }

    const inspection = await inspectComposer(page);
    if (inspection.challenge) {
      await complete(config, job, workerId, "failed", "security_challenge_required",
        "O Ducks solicitou uma verificação de segurança. Nenhum envio foi realizado.");
      return;
    }
    if (inspection.formCount !== 1 || inspection.fieldCount !== 1 ||
        inspection.buttonCount !== 1 || !inspection.fieldBelongsToForm || !inspection.buttonEnabled) {
      await complete(config, job, workerId, "failed", "composer_not_ready",
        "O formulário ou o botão de envio não passou na verificação de segurança. Nada foi enviado.");
      return;
    }

    const finalText = composeMessage(job, new Date());
    const form = page.locator(FORM_SELECTOR);
    const field = form.locator(FIELD_SELECTOR);
    const button = form.locator(BUTTON_SELECTOR);
    if (await field.count() !== 1 || await button.count() !== 1 || !(await button.isEnabled())) {
      await complete(config, job, workerId, "failed", "composer_changed",
        "O compositor mudou antes do preenchimento. Nada foi enviado.");
      return;
    }

    // The saved message replaces any existing draft, matching the extension's
    // established behavior. The cloud executor never logs message text.
    await field.fill(finalText);

    const latestInspection = await inspectComposer(page);
    if (latestInspection.challenge || latestInspection.formCount !== 1 ||
        latestInspection.fieldCount !== 1 || latestInspection.buttonCount !== 1 ||
        !latestInspection.fieldBelongsToForm || !latestInspection.buttonEnabled ||
        await field.inputValue() !== finalText || !(await button.isEnabled())) {
      await complete(config, job, workerId, "failed", "draft_only",
        "O texto ficou no campo, mas o botão correto não passou na conferência final. Nada foi enviado.");
      return;
    }

    await stage(config, job.id, workerId, "sending");
    sendStageStarted = true;
    await button.click({ timeout: 5000 });
    try {
      await page.waitForFunction(selector => {
        const fieldElement = document.querySelector(selector);
        return fieldElement instanceof HTMLTextAreaElement && fieldElement.value === "";
      }, FIELD_SELECTOR, { timeout: 2500 });
      await complete(config, job, workerId, "sent", "ui_cleared",
        "A interface limpou o campo após o clique. Confira o histórico do Ducks para confirmar a publicação.");
    } catch {
      await complete(config, job, workerId, "uncertain", "submit_clicked",
        "O botão foi acionado, mas a interface não confirmou limpando o campo. Confira o histórico antes de tentar novamente.");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha inesperada no executor remoto.";
    if (sendStageStarted) {
      await complete(config, job, workerId, "uncertain", "send_result_uncertain",
        "O executor falhou depois de iniciar o clique. Confira o histórico do Ducks; a mensagem não será repetida automaticamente.").catch(() => {});
    } else {
      await complete(config, job, workerId, "failed", "worker_error",
        `A preparação falhou antes do envio: ${message.slice(0, 300)}`).catch(() => {});
    }
  } finally {
    if (context) await context.close().catch(() => {});
    if (page) await page.close().catch(() => {});
  }
}

export async function runWorker({ config = getConfig(), chromium, now = Date.now(), maxWindowMs = WORKER_WINDOW_MS } = {}) {
  if (!chromium) {
    const { chromium: installedChromium } = await import("playwright");
    chromium = installedChromium;
  }

  let browser;
  let handled = 0;
  let lastOwner = null;
  let firstChatOpened = false;
  const deadline = now + maxWindowMs;
  try {
    while (Date.now() < deadline) {
      const claim = await callWorkerApi(config, "claim", {});
      if (!claim.ok) {
        if (claim.code === "session_missing") throw new Error("A sessão do Ducks ainda não foi conectada à nuvem.");
        throw new Error("A nuvem não autorizou a leitura da fila.");
      }
      const jobs = Array.isArray(claim.jobs) ? claim.jobs : [];
      if (jobs.length === 0) break;
      const job = jobs[0];
      if (!claim.sessionState) {
        await complete(config, job, claim.workerId, "failed", "session_missing", "A sessão do Ducks não está disponível.");
        handled += 1;
        continue;
      }
      if (!browser) browser = await chromium.launch({ headless: true });
      await processJob({
        browser,
        config,
        job,
        workerId: claim.workerId,
        storageState: claim.sessionState,
        openDelayMs: firstChatOpened ? 0 : OPEN_DELAY_MS
      });
      firstChatOpened = true;
      handled += 1;
      lastOwner = job.owner_id;
      if (Date.now() + BETWEEN_MESSAGES_MS < deadline) await delay(BETWEEN_MESSAGES_MS);
      else break;
    }
    return { processed: handled, lastOwnerPresent: Boolean(lastOwner) };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function main() {
  const allowSend = process.env.YSHMALL_ALLOW_SEND === "true";
  if (!allowSend) {
    console.log(JSON.stringify({ status: "locked", reason: "workflow_dispatch_requires_allow_send_confirmation" }));
    return;
  }
  const config = getConfig();
  const result = await runWorker({ config });
  console.log(JSON.stringify({ status: "worker_finished", ...result, sentMessageTextLogged: false }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : "Falha no executor remoto.");
    process.exitCode = 1;
  });
}
