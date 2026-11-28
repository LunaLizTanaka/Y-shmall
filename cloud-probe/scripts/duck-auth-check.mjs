import { chromium } from "playwright";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateChatUrl } from "./duck-url.mjs";

function loadStorageState(encoded) {
  if (!encoded) {
    throw new Error("O segredo DUCKS_STORAGE_STATE_B64 ainda não foi configurado no GitHub.");
  }

  let state;
  try {
    state = JSON.parse(Buffer.from(encoded, "base64").toString("utf8"));
  } catch {
    throw new Error("O segredo configurado não contém um storageState JSON válido.");
  }

  if (!state || !Array.isArray(state.cookies) || !Array.isArray(state.origins)) {
    throw new Error("O storageState precisa conter os arrays cookies e origins.");
  }
  return state;
}

async function main() {
  const target = validateChatUrl(process.env.CHAT_URL);
  const storageState = loadStorageState(process.env.DUCKS_STORAGE_STATE_B64);
  const tempDir = await mkdtemp(join(tmpdir(), "yshmall-auth-"));
  const statePath = join(tempDir, "storage-state.json");
  let browser;

  try {
    await writeFile(statePath, JSON.stringify(storageState), { mode: 0o600 });
    // Keep credentials only in the runner's temporary filesystem.
    // Never log or upload this file.
    delete storageState.cookies;
    delete storageState.origins;

    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      storageState: statePath,
      viewport: { width: 1365, height: 900 },
      locale: "pt-BR"
    });
    const page = await context.newPage();
    let responseStatus = null;
    let navigationFailed = false;

    try {
      const response = await page.goto(target.href, {
        waitUntil: "domcontentloaded",
        timeout: 35000
      });
      responseStatus = response?.status() ?? null;
      await page.waitForTimeout(5000);
    } catch {
      navigationFailed = true;
    }

    const inspection = await page.evaluate(() => {
      const visible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden" &&
          rect.width > 0 && rect.height > 0;
      };

      const forms = [...document.querySelectorAll('form[data-testid="chat-compositor"]')].filter(visible);
      const fields = forms.flatMap(form =>
        [...form.querySelectorAll('textarea[aria-label="Mensagem"]')].filter(visible)
      );
      const buttons = forms.flatMap(form =>
        [...form.querySelectorAll('button[aria-label="Enviar mensagem"][type="submit"]')].filter(visible)
      );

      return {
        chatPathVisible: /^\/chat\/[^/]+\/?$/.test(location.pathname),
        composerCount: forms.length,
        messageFieldCount: fields.length,
        sendButtonCount: buttons.length,
        sendButtonEnabled: buttons.length === 1 ? !buttons[0].disabled : null,
        securityChallengeVisible: Boolean(
          document.querySelector('iframe[src*="challenges.cloudflare.com"]') ||
          document.querySelector('input[name="cf-turnstile-response"]')
        )
      };
    });

    let status = "composer_not_found";
    if (inspection.securityChallengeVisible) status = "manual_security_check_required";
    else if (!inspection.chatPathVisible) status = "login_or_redirect_required";
    else if (inspection.composerCount === 1 && inspection.messageFieldCount === 1) {
      status = inspection.sendButtonCount === 1 && inspection.sendButtonEnabled
        ? "authenticated_chat_controls_detected"
        : "composer_detected_send_not_ready";
    }

    const report = {
      status,
      targetHost: target.hostname,
      finalHost: new URL(page.url()).hostname,
      responseStatus,
      navigationFailed,
      ...inspection,
      sentMessage: false,
      storageStateSaved: false,
      conversationTextSaved: false,
      checkedAt: new Date().toISOString()
    };

    await mkdir("artifacts", { recursive: true });
    await writeFile("artifacts/duck-auth-report.json", JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));

    await context.close();
    if (status !== "authenticated_chat_controls_detected") {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  // Print only a controlled message; never print environment variables or session data.
  console.error(error instanceof Error ? error.message : "Falha no teste de autenticação.");
  process.exitCode = 1;
});
