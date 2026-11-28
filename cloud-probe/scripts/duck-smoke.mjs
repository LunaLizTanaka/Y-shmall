import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { validateChatUrl } from "./scripts/duck-url.mjs";

async function main() {
  const target = validateChatUrl(process.env.CHAT_URL);
  const browser = await chromium.launch({ headless: true });
  let report;

  try {
    const context = await browser.newContext({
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
        ? "chat_controls_detected"
        : "composer_detected_send_not_ready";
    }

    report = {
      status,
      targetHost: target.hostname,
      finalHost: new URL(page.url()).hostname,
      responseStatus,
      navigationFailed,
      ...inspection,
      sentMessage: false,
      cookiesSaved: false,
      conversationTextSaved: false,
      checkedAt: new Date().toISOString()
    };

    await mkdir("artifacts", { recursive: true });
    await writeFile("artifacts/duck-smoke-report.json", JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(() => {
  console.error("O teste de navegador não conseguiu concluir. Consulte o status da execução.");
  process.exitCode = 1;
});
