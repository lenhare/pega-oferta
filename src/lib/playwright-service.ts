import fs from "node:fs";
import path from "node:path";
import {
  getConfigAfiliadoApis,
  listarIdsMarcas,
  markCookieStatus,
  salvarConfigAfiliadoApis,
  type ConfigAfiliadoApis,
} from "./afiliado-config";
import { DEFAULT_USER_AGENT } from "./browser-headers";
import { produtoUnicoNoHtml, proximoPuloNoHtml } from "./encurtador-html";
import { urlPublica } from "./rede-segura";
import {
  extractAndMergeSetCookies,
  formatPlaywrightCookiesToString,
  mergeCookieStrings,
  normalizarCookieHeader,
  parseCookiesToPlaywright,
} from "./cookie-utils";

export {
  extractAndMergeSetCookies,
  formatPlaywrightCookiesToString,
  mergeCookieStrings,
  normalizarCookieHeader,
  parseCookiesToPlaywright,
};

type PwBrowser = import("playwright-core").Browser;
type PwBrowserContext = import("playwright-core").BrowserContext;

export interface RefreshResult {
  success: boolean;
  reason?: string;
  cookieCount?: number;
  csrfToken?: string;
  finalUrl?: string;
  error?: string;
  message: string;
  timestamp?: number;
}

const refreshMLPromises = new Map<string, Promise<RefreshResult>>();
const refreshAmazonPromises = new Map<string, Promise<RefreshResult>>();

const AUTO_REFRESH_INTERVAL_MS = 25 * 60 * 1000; // 25 min keep-alive
let lastAutoRefreshTime = 0;

function escopoKey(marcaId?: string | null): string {
  return (marcaId || "").trim() || "global";
}

function encontrarChromiumDoPlaywright(): string | null {
  const cacheDirs = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.platform === "win32" && process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "ms-playwright")
      : null,
    process.platform === "darwin" && process.env.HOME
      ? path.join(process.env.HOME, "Library", "Caches", "ms-playwright")
      : null,
    process.env.HOME ? path.join(process.env.HOME, ".cache", "ms-playwright") : null,
  ].filter((d): d is string => Boolean(d && fs.existsSync(d)));

  for (const dir of cacheDirs) {
    try {
      const pastas = fs
        .readdirSync(dir)
        .filter((n) => /^chromium-\d+$/i.test(n))
        .sort()
        .reverse();
      for (const pasta of pastas) {
        const candidatos =
          process.platform === "win32"
            ? [
                path.join(dir, pasta, "chrome-win64", "chrome.exe"),
                path.join(dir, pasta, "chrome-win", "chrome.exe"),
              ]
            : process.platform === "darwin"
              ? [
                  path.join(
                    dir,
                    pasta,
                    "chrome-mac-arm64",
                    "Google Chrome for Testing.app",
                    "Contents",
                    "MacOS",
                    "Google Chrome for Testing"
                  ),
                  path.join(dir, pasta, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
                ]
              : [
                  path.join(dir, pasta, "chrome-linux64", "chrome"),
                  path.join(dir, pasta, "chrome-linux", "chrome"),
                ];
        const achado = candidatos.find((p) => fs.existsSync(p));
        if (achado) return achado;
      }
    } catch {
      /* ignora pasta sem permissao */
    }
  }
  return null;
}

export function getChromiumExecutablePath(): string | null {
  const envPath =
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
    process.env.PUPPETEER_EXECUTABLE_PATH ||
    process.env.PEGA_ML_BROWSER;
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  if (process.platform === "win32") {
    const winPaths = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    ];
    const local = process.env.LOCALAPPDATA;
    if (local) {
      winPaths.push(`${local}\\Google\\Chrome\\Application\\chrome.exe`);
      winPaths.push(`${local}\\Microsoft\\Edge\\Application\\msedge.exe`);
      winPaths.push(`${local}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`);
    }
    for (const p of winPaths) {
      if (fs.existsSync(p)) return p;
    }
    return encontrarChromiumDoPlaywright();
  }

  if (process.platform === "darwin") {
    const macPaths = [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
    for (const p of macPaths) {
      if (fs.existsSync(p)) return p;
    }
    return encontrarChromiumDoPlaywright();
  }

  const linuxPaths = [
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/microsoft-edge",
    "/usr/bin/brave-browser",
  ];
  for (const p of linuxPaths) {
    if (fs.existsSync(p)) return p;
  }
  return encontrarChromiumDoPlaywright();
}

export function getPlaywrightWsUrl(customConfig?: Partial<ConfigAfiliadoApis> | null): string {
  const config = customConfig || getConfigAfiliadoApis();
  const rawUrl =
    config?.playwright_url ||
    process.env.PLAYWRIGHT_DRIVER_URL ||
    process.env.PLAYWRIGHT_WS_ENDPOINT ||
    process.env.PLAYWRIGHT_SERVER_URL ||
    "";
  return rawUrl.trim();
}

export function temPlaywrightDisponivel(customConfig?: Partial<ConfigAfiliadoApis> | null): boolean {
  return Boolean(getPlaywrightWsUrl(customConfig) || getChromiumExecutablePath());
}

/**
 * Conecta a uma instancia de browser (remota via WebSocket Playwright, CDP ou Chromium local).
 */
export async function connectBrowser(
  customConfig?: Partial<ConfigAfiliadoApis> | null
): Promise<{ browser: PwBrowser; isRemote: boolean; type: "playwright" | "cdp" | "local" }> {
  const { chromium } = await import("playwright-core");
  const wsUrl = getPlaywrightWsUrl(customConfig);

  if (wsUrl) {
    console.log(`[Playwright] Tentando conexao WebSocket com ${wsUrl}...`);
    try {
      const browser = await chromium.connect(wsUrl, { timeout: 15_000 });
      console.log(`[Playwright] Conectado via Playwright WS (${wsUrl})`);
      return { browser, isRemote: true, type: "playwright" };
    } catch (wsErr) {
      const msg = wsErr instanceof Error ? wsErr.message : String(wsErr);
      console.warn(`[Playwright] Falha em chromium.connect (${msg}). Tentando connectOverCDP...`);
    }

    try {
      const browser = await chromium.connectOverCDP(wsUrl, { timeout: 15_000 });
      console.log(`[Playwright] Conectado via CDP WS (${wsUrl})`);
      return { browser, isRemote: true, type: "cdp" };
    } catch (cdpErr) {
      const msg = cdpErr instanceof Error ? cdpErr.message : String(cdpErr);
      console.warn(`[Playwright] Falha em chromium.connectOverCDP: ${msg}`);
    }
  }

  const execPath = getChromiumExecutablePath();
  if (execPath) {
    console.log(`[Playwright] Inicializando Chromium local em ${execPath}...`);
    try {
      const browser = await chromium.launch({
        executablePath: execPath,
        headless: true,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-blink-features=AutomationControlled",
          "--disable-dev-shm-usage",
          "--disable-gpu",
          "--no-first-run",
          "--no-zygote",
        ],
      });
      console.log("[Playwright] Conectado ao Chromium local.");
      return { browser, isRemote: false, type: "local" };
    } catch (launchErr) {
      const msg = launchErr instanceof Error ? launchErr.message : String(launchErr);
      console.error("[Playwright] Falha ao iniciar Chromium local:", msg);
    }
  }

  throw new Error(
    `Nenhum servidor Playwright ou Chromium disponivel. (PLAYWRIGHT_DRIVER_URL='${wsUrl}', Executavel Local='${execPath || "nao encontrado"}')`
  );
}

export async function testPlaywrightConnection(customConfig?: Partial<ConfigAfiliadoApis> | null) {
  const wsUrl = getPlaywrightWsUrl(customConfig);
  try {
    const { browser, isRemote, type } = await connectBrowser(customConfig);
    const version = browser.version();
    await browser.close().catch(() => {});
    return {
      success: true,
      wsUrl,
      isRemote,
      type,
      browserVersion: version,
      message: `Conexao estabelecida com sucesso (${type}, Chromium ${version})`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      wsUrl,
      isRemote: false,
      browserVersion: null as string | null,
      error: msg,
      message: `Falha na conexao com o Playwright: ${msg}`,
    };
  }
}

/**
 * RENOVACAO AUTOMATICA DA SESSAO DO MERCADO LIVRE (isolada por marcaId)
 */
export async function refreshMercadoLivreSession(
  customConfig?: Partial<ConfigAfiliadoApis> | null,
  marcaId?: string | null
): Promise<RefreshResult> {
  const key = escopoKey(marcaId);
  const existente = refreshMLPromises.get(key);
  if (existente) {
    console.log(`[Playwright ML Refresh:${key}] Renovacao ja em andamento, aguardando...`);
    return existente;
  }

  const prom = (async () => {
    const config = { ...getConfigAfiliadoApis(marcaId), ...(customConfig || {}) };
    if (!config.mercado_livre_cookie) {
      return { success: false, reason: "no_cookie", message: "Nenhum cookie do Mercado Livre configurado." };
    }

    let browserInstance: PwBrowser | null = null;
    let context: PwBrowserContext | null = null;

    try {
      const { browser } = await connectBrowser(config);
      browserInstance = browser;

      const userAgent = config.mercado_livre_user_agent || config.browser_user_agent || DEFAULT_USER_AGENT;
      context = await browser.newContext({
        userAgent,
        viewport: { width: 1366, height: 768 },
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
      });

      const pwCookies = parseCookiesToPlaywright(config.mercado_livre_cookie, ".mercadolivre.com.br");
      if (pwCookies.length > 0) {
        await context.addCookies(pwCookies);
      }

      const page = await context.newPage();
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "webdriver", { get: () => undefined });
      });

      console.log(`[Playwright ML Refresh:${key}] Navegando ate linkbuilder...`);
      await page.goto("https://www.mercadolivre.com.br/afiliados/linkbuilder", {
        waitUntil: "domcontentloaded",
        timeout: 35_000,
      });

      await new Promise((r) => setTimeout(r, 2500));

      const finalUrl = page.url();
      if (finalUrl.includes("/login") || finalUrl.includes("/identification") || finalUrl.includes("challenge-running")) {
        markCookieStatus("mercadolivre", false, "Sessao deslogada pelo Mercado Livre", false, marcaId);
        return {
          success: false,
          reason: "login_required",
          finalUrl,
          message: "Sessao deslogada ou verificacao exigida pelo Mercado Livre. Sincronize novamente.",
        };
      }

      const csrfToken = await page.evaluate(() => {
        const meta =
          document.querySelector('meta[name="csrf-token"]') || document.querySelector('meta[content*="csrf"]');
        if (meta && meta.getAttribute("content")) return meta.getAttribute("content") || "";

        const input = (document.querySelector('input[name="_csrf"]') ||
          document.querySelector('input[name="csrf-token"]')) as HTMLInputElement | null;
        if (input && input.value) return input.value;

        for (const s of Array.from(document.scripts)) {
          const match = s.textContent?.match(/"csrfToken"\s*:\s*["']([^"']+)["']/);
          if (match && match[1]) return match[1];
        }
        return "";
      });

      const freshCookies = await context.cookies([
        "https://www.mercadolivre.com.br",
        "https://mercadolivre.com.br",
        "https://produto.mercadolivre.com.br",
      ]);

      if (!freshCookies || freshCookies.length === 0) {
        return { success: false, reason: "empty_cookies", message: "Nenhum cookie capturado do Mercado Livre." };
      }

      const mergedCookieStr = mergeCookieStrings(config.mercado_livre_cookie, freshCookies);
      const updates: Partial<ConfigAfiliadoApis> = { mercado_livre_cookie: mergedCookieStr };
      if (csrfToken) updates.mercado_livre_csrf = csrfToken;
      salvarConfigAfiliadoApis(updates, marcaId);
      markCookieStatus("mercadolivre", true, null, true, marcaId);

      console.log(`[Playwright ML Refresh:${key}] Sessao renovada (${freshCookies.length} cookies).`);
      return {
        success: true,
        cookieCount: freshCookies.length,
        csrfToken: csrfToken || "(inalterado)",
        timestamp: Date.now(),
        message: `Cookies do Mercado Livre renovados com sucesso (${freshCookies.length} cookies)!`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[Playwright ML Refresh:${key}] Erro:`, msg);
      return { success: false, reason: "error", error: msg, message: `Falha na renovacao: ${msg}` };
    } finally {
      if (context) await context.close().catch(() => {});
      if (browserInstance) await browserInstance.close().catch(() => {});
      refreshMLPromises.delete(key);
    }
  })();

  refreshMLPromises.set(key, prom);
  return prom;
}

/**
 * GERA LINK DE AFILIADO DO MERCADO LIVRE DIRETAMENTE VIA PLAYWRIGHT (isolado por marcaId)
 */
export async function generateMLLinkViaPlaywright(
  targetUrl: string,
  tagOverride?: string,
  customConfig?: Partial<ConfigAfiliadoApis> | null,
  marcaId?: string | null
): Promise<string> {
  const config = { ...getConfigAfiliadoApis(marcaId), ...(customConfig || {}) };
  let browserInstance: PwBrowser | null = null;
  let context: PwBrowserContext | null = null;

  try {
    const { browser } = await connectBrowser(config);
    browserInstance = browser;

    const userAgent = config.mercado_livre_user_agent || config.browser_user_agent || DEFAULT_USER_AGENT;
    context = await browser.newContext({
      userAgent,
      viewport: { width: 1366, height: 768 },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });

    const pwCookies = parseCookiesToPlaywright(config.mercado_livre_cookie, ".mercadolivre.com.br");
    if (pwCookies.length > 0) {
      await context.addCookies(pwCookies);
    }

    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });

    console.log(`[Playwright ML Gen:${escopoKey(marcaId)}] Abrindo linkbuilder...`);
    await page.goto("https://www.mercadolivre.com.br/afiliados/linkbuilder", {
      waitUntil: "domcontentloaded",
      timeout: 35_000,
    });
    await new Promise((r) => setTimeout(r, 1500));

    const tag = (tagOverride || config.mercado_livre_tag || "").trim();
    const result = await page.evaluate(
      async ({ urlArg, tagArg }) => {
        try {
          const metaCsrf = document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";
          const payload: { urls: string[]; tag?: string } = { urls: [urlArg] };
          if (tagArg) payload.tag = tagArg;
          const res = await fetch("/affiliate-program/api/v2/affiliates/createLink", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-csrf-token": metaCsrf,
            },
            body: JSON.stringify(payload),
          });
          if (!res.ok) {
            const errText = await res.text();
            return { error: `Status ${res.status}: ${errText}` };
          }
          return await res.json();
        } catch (e) {
          return { error: e instanceof Error ? e.message : String(e) };
        }
      },
      { urlArg: targetUrl, tagArg: tag }
    );

    const freshCookies = await context.cookies(["https://www.mercadolivre.com.br"]);
    if (freshCookies && freshCookies.length > 0) {
      const merged = mergeCookieStrings(config.mercado_livre_cookie, freshCookies);
      salvarConfigAfiliadoApis({ mercado_livre_cookie: merged }, marcaId);
      markCookieStatus("mercadolivre", true, null, true, marcaId);
    }

    if (result && !result.error) {
      let affiliateUrl: string | null = null;
      if (Array.isArray(result.urls) && result.urls[0]) {
        const u = result.urls[0];
        affiliateUrl = u.short_url || u.shortenedUrl || (u.link && u.link !== targetUrl ? u.link : null);
      } else if (result.shortenedUrl || (result.link && result.link !== targetUrl)) {
        affiliateUrl = result.shortenedUrl || result.link;
      }
      if (affiliateUrl && affiliateUrl !== targetUrl) {
        console.log(`[Playwright ML Gen:${escopoKey(marcaId)}] Link gerado: ${affiliateUrl}`);
        return affiliateUrl;
      }
    }

    throw new Error(result?.error || "Nao foi possivel extrair URL encurtada do Playwright");
  } finally {
    if (context) await context.close().catch(() => {});
    if (browserInstance) await browserInstance.close().catch(() => {});
  }
}

/**
 * RENOVACAO AUTOMATICA DA SESSAO DA AMAZON (isolada por marcaId)
 */
export async function refreshAmazonSession(
  customConfig?: Partial<ConfigAfiliadoApis> | null,
  marcaId?: string | null
): Promise<RefreshResult> {
  const key = escopoKey(marcaId);
  const existente = refreshAmazonPromises.get(key);
  if (existente) return existente;

  const prom = (async () => {
    const config = { ...getConfigAfiliadoApis(marcaId), ...(customConfig || {}) };
    if (!config.amazon_cookie) {
      return { success: false, reason: "no_cookie", message: "Nenhum cookie da Amazon cadastrado." };
    }

    let browserInstance: PwBrowser | null = null;
    let context: PwBrowserContext | null = null;

    try {
      const { browser } = await connectBrowser(config);
      browserInstance = browser;

      const userAgent = config.amazon_user_agent || config.browser_user_agent || DEFAULT_USER_AGENT;
      context = await browser.newContext({
        userAgent,
        viewport: { width: 1366, height: 768 },
        locale: "pt-BR",
      });

      const pwCookies = parseCookiesToPlaywright(config.amazon_cookie, ".amazon.com.br");
      if (pwCookies.length > 0) {
        await context.addCookies(pwCookies);
      }

      const page = await context.newPage();
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "webdriver", { get: () => undefined });
      });

      console.log(`[Playwright Amazon Refresh:${key}] Navegando na Amazon para keep-alive...`);
      await page.goto("https://www.amazon.com.br/", {
        waitUntil: "domcontentloaded",
        timeout: 35_000,
      });
      await new Promise((r) => setTimeout(r, 2500));

      const freshCookies = await context.cookies(["https://www.amazon.com.br", "https://amazon.com.br"]);
      if (freshCookies && freshCookies.length > 0) {
        const merged = mergeCookieStrings(config.amazon_cookie, freshCookies);
        salvarConfigAfiliadoApis({ amazon_cookie: merged }, marcaId);
        markCookieStatus("amazon", true, null, true, marcaId);
        console.log(`[Playwright Amazon Refresh:${key}] Cookies atualizados (${freshCookies.length}).`);
        return {
          success: true,
          cookieCount: freshCookies.length,
          timestamp: Date.now(),
          message: `Cookies da Amazon renovados com sucesso (${freshCookies.length} cookies)!`,
        };
      }

      return {
        success: false,
        reason: "empty_cookies",
        message: "Nenhum cookie retornado pela Amazon durante a sessao.",
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Playwright Amazon Refresh:${key}] Falha no keep-alive:`, msg);
      return { success: false, error: msg, message: `Falha ao renovar cookies da Amazon: ${msg}` };
    } finally {
      if (context) await context.close().catch(() => {});
      if (browserInstance) await browserInstance.close().catch(() => {});
      refreshAmazonPromises.delete(key);
    }
  })();

  refreshAmazonPromises.set(key, prom);
  return prom;
}

/**
 * Rotina de keep-alive preventivo de cookies via Playwright para TODAS as marcas (e global).
 */
export async function autoRefreshCookiesRoutine() {
  const globalCfg = getConfigAfiliadoApis();
  if (!globalCfg.auto_cookie_refresh_enabled) return;
  if (!temPlaywrightDisponivel(globalCfg)) return;

  const now = Date.now();
  if (now - lastAutoRefreshTime < AUTO_REFRESH_INTERVAL_MS) return;
  lastAutoRefreshTime = now;

  // Escopos a renovar: global (se tiver cookies) + cada marca que tenha cookies proprios
  const escopos: Array<{ id: string | null; label: string }> = [];
  if (globalCfg.mercado_livre_cookie || globalCfg.amazon_cookie) {
    escopos.push({ id: null, label: "global" });
  }
  for (const m of listarIdsMarcas()) {
    const cfgPropria = getConfigAfiliadoApis(m.id, false);
    if (cfgPropria.mercado_livre_cookie || cfgPropria.amazon_cookie) {
      escopos.push({ id: m.id, label: m.nome || m.id });
    }
  }
  if (!escopos.length) return;

  console.log(`[Playwright Keep-Alive] Renovando cookies para ${escopos.length} conta(s)...`);

  for (const escopo of escopos) {
    const cfg = getConfigAfiliadoApis(escopo.id, false);
    if (cfg.mercado_livre_cookie) {
      try {
        const res = await refreshMercadoLivreSession(cfg, escopo.id);
        if (res.success) {
          console.log(`[Playwright Keep-Alive:${escopo.label}] ML renovado (${res.cookieCount} cookies).`);
        }
      } catch (e) {
        console.warn(`[Playwright Keep-Alive:${escopo.label}] Falha ML:`, e instanceof Error ? e.message : e);
      }
    }
    if (cfg.amazon_cookie) {
      try {
        await refreshAmazonSession(cfg, escopo.id);
      } catch (e) {
        console.warn(`[Playwright Keep-Alive:${escopo.label}] Falha Amazon:`, e instanceof Error ? e.message : e);
      }
    }
  }
}

let syncBrowserEmAndamento = false;

/**
 * Abre uma janela visivel do Chrome/Edge local com perfil persistente ISOLADO POR MARCA
 * (`dados/playwright-profile/<marcaId>`) para sincronizar cookies + CSRF + User-Agent.
 */
export async function syncCookiesViaLocalBrowser(
  platform: "amazon" | "mercadolivre",
  marcaId?: string | null
): Promise<RefreshResult> {
  if (syncBrowserEmAndamento) {
    return {
      success: false,
      reason: "busy",
      message: "Ja existe uma janela de sincronizacao aberta. Conclua ou feche ela antes de tentar novamente.",
    };
  }

  const execPath = getChromiumExecutablePath();
  if (!execPath) {
    return {
      success: false,
      reason: "no_local_browser",
      message:
        "Chrome/Edge local nao encontrado nesta maquina. Em servidor/Docker remoto, use o botao 'Sincronizar cookies' da Extensao Chrome.",
    };
  }

  syncBrowserEmAndamento = true;
  let context: PwBrowserContext | null = null;

  try {
    const { chromium } = await import("playwright-core");
    const dadosDir = process.env.PEGA_DADOS_DIR || path.join(process.cwd(), "dados");
    const safeMarca = (marcaId || "").trim().replace(/[^A-Za-z0-9_-]/g, "_") || "default";
    const profileDir = path.join(dadosDir, "playwright-profile", safeMarca);
    fs.mkdirSync(profileDir, { recursive: true });

    context = await chromium.launchPersistentContext(profileDir, {
      executablePath: execPath,
      headless: false,
      viewport: { width: 1280, height: 820 },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
      args: ["--disable-blink-features=AutomationControlled", "--no-first-run"],
    });

    const page = context.pages()[0] || (await context.newPage());
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });

    const targetUrl =
      platform === "mercadolivre"
        ? "https://www.mercadolivre.com.br/afiliados/linkbuilder"
        : "https://www.amazon.com.br/";

    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => {});

    const deadline = Date.now() + 180_000;
    let autenticado = false;
    let csrfToken = "";
    let userAgent = "";

    while (Date.now() < deadline) {
      if (page.isClosed()) break;

      if (platform === "mercadolivre") {
        const curUrl = page.url();
        const emLogin =
          curUrl.includes("/login") ||
          curUrl.includes("/identification") ||
          curUrl.includes("challenge-running") ||
          curUrl.includes("account-verification");
        if (!emLogin && curUrl.includes("mercadolivre.com.br/afiliados")) {
          await new Promise((r) => setTimeout(r, 2000));
          const info = await page
            .evaluate(() => {
              const meta =
                document.querySelector('meta[name="csrf-token"]') || document.querySelector('meta[content*="csrf"]');
              let csrf = meta?.getAttribute("content") || "";
              if (!csrf) {
                const input = (document.querySelector('input[name="_csrf"]') ||
                  document.querySelector('input[name="csrf-token"]')) as HTMLInputElement | null;
                csrf = input?.value || "";
              }
              if (!csrf) {
                for (const s of Array.from(document.scripts)) {
                  const m = s.textContent?.match(/"csrfToken"\s*:\s*["']([^"']+)["']/);
                  if (m?.[1]) {
                    csrf = m[1];
                    break;
                  }
                }
              }
              return { csrf, ua: navigator.userAgent };
            })
            .catch(() => ({ csrf: "", ua: "" }));
          csrfToken = info.csrf;
          userAgent = info.ua;
          autenticado = true;
          break;
        }
      } else {
        const cookiesNow = await context.cookies(["https://www.amazon.com.br", "https://amazon.com.br"]).catch(() => []);
        const temSessao = cookiesNow.some((c) =>
          ["at-acbbr", "sst-acbbr", "sess-at-acbbr"].includes(c.name) && Boolean(c.value)
        );
        if (temSessao) {
          await new Promise((r) => setTimeout(r, 1500));
          userAgent = await page.evaluate(() => navigator.userAgent).catch(() => "");
          autenticado = true;
          break;
        }
      }

      await new Promise((r) => setTimeout(r, 1500));
    }

    const urls =
      platform === "mercadolivre"
        ? ["https://www.mercadolivre.com.br", "https://mercadolivre.com.br", "https://produto.mercadolivre.com.br"]
        : ["https://www.amazon.com.br", "https://amazon.com.br"];

    const freshCookies = await context.cookies(urls).catch(() => []);
    if (!freshCookies.length) {
      return {
        success: false,
        reason: "empty_cookies",
        message: "Nenhum cookie foi capturado. Faca login na loja e tente novamente.",
      };
    }

    const cookieStr = formatPlaywrightCookiesToString(freshCookies);
    if (platform === "mercadolivre") {
      const updates: Partial<ConfigAfiliadoApis> = { mercado_livre_cookie: cookieStr };
      if (csrfToken) updates.mercado_livre_csrf = csrfToken;
      if (userAgent) updates.mercado_livre_user_agent = userAgent;
      salvarConfigAfiliadoApis(updates, marcaId);
      markCookieStatus("mercadolivre", autenticado, autenticado ? null : "Login nao confirmado", true, marcaId);
    } else {
      const updates: Partial<ConfigAfiliadoApis> = { amazon_cookie: cookieStr };
      if (userAgent) updates.amazon_user_agent = userAgent;
      salvarConfigAfiliadoApis(updates, marcaId);
      markCookieStatus("amazon", autenticado, autenticado ? null : "Login nao confirmado", true, marcaId);
    }

    const nomeLoja = platform === "mercadolivre" ? "Mercado Livre" : "Amazon";
    return {
      success: autenticado,
      cookieCount: freshCookies.length,
      csrfToken: csrfToken || undefined,
      timestamp: Date.now(),
      message: autenticado
        ? `Cookies do ${nomeLoja} sincronizados com sucesso (${freshCookies.length} cookies)!`
        : `Janela fechada antes de confirmar login (${freshCookies.length} cookies capturados). Faca login e tente novamente.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      reason: "error",
      error: msg,
      message: `Falha ao sincronizar cookies pelo navegador: ${msg}`,
    };
  } finally {
    if (context) await context.close().catch(() => {});
    syncBrowserEmAndamento = false;
  }
}

const cacheDesencurtarPw = new Map<string, { url: string | null; expiraEm: number }>();
let filaDesencurtarPw: Promise<unknown> = Promise.resolve();

/**
 * Fallback com navegador headless para encurtadores personalizados que usam
 * protecao anti-bot (Cloudflare/WAF) ou redirecionamento por JavaScript complexo.
 * Valida cada URL com `urlPublica` (protecao SSRF) e serializa execucoes.
 */
export async function desencurtarUrlViaPlaywright(urlInicial: string): Promise<string | null> {
  if (!temPlaywrightDisponivel()) return null;
  const alvo = (urlInicial || "").trim();
  if (!/^https?:\/\//i.test(alvo)) return null;

  const agora = Date.now();
  const cached = cacheDesencurtarPw.get(alvo);
  if (cached && cached.expiraEm > agora) return cached.url;

  if (!(await urlPublica(alvo))) return null;

  const tarefa = filaDesencurtarPw.then(async (): Promise<string | null> => {
    const cachedAgora = cacheDesencurtarPw.get(alvo);
    if (cachedAgora && cachedAgora.expiraEm > Date.now()) return cachedAgora.url;

    let browserInstance: PwBrowser | null = null;
    let context: PwBrowserContext | null = null;
    let resultado: string | null = null;

    try {
      const { browser } = await connectBrowser();
      browserInstance = browser;
      context = await browser.newContext({
        userAgent: DEFAULT_USER_AGENT,
        viewport: { width: 1280, height: 720 },
        locale: "pt-BR",
        timezoneId: "America/Sao_Paulo",
      });

      const page = await context.newPage();
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "webdriver", { get: () => undefined });
      });

      await page.route("**/*", async (route) => {
        const req = route.request();
        const tipo = req.resourceType();
        if (tipo === "image" || tipo === "media" || tipo === "font" || tipo === "stylesheet") {
          await route.abort().catch(() => {});
          return;
        }
        const reqUrl = req.url();
        if (/^https?:\/\//i.test(reqUrl) && !(await urlPublica(reqUrl))) {
          await route.abort("blockedbyclient").catch(() => {});
          return;
        }
        await route.continue().catch(() => {});
      });

      await page.goto(alvo, { waitUntil: "domcontentloaded", timeout: 12_000 }).catch(() => {});

      // Aguarda redirecionamentos JS curtos (ex.: setTimeout / SPA router / Cloudflare JS check)
      const inicioHost = new URL(alvo).hostname.toLowerCase();
      for (let i = 0; i < 6; i++) {
        const atualUrl = page.url();
        if (atualUrl && atualUrl !== alvo && /^https?:\/\//i.test(atualUrl)) {
          try {
            const atualHost = new URL(atualUrl).hostname.toLowerCase();
            if (atualHost !== inicioHost) break;
          } catch {
            /* continua */
          }
        }
        await new Promise((r) => setTimeout(r, 500));
      }

      let finalUrl = page.url();
      if (finalUrl && /^https?:\/\//i.test(finalUrl) && finalUrl !== alvo) {
        if (await urlPublica(finalUrl)) resultado = finalUrl;
      }

      if (!resultado) {
        const html = await page.content().catch(() => "");
        const base = finalUrl && /^https?:\/\//i.test(finalUrl) ? finalUrl : alvo;
        const doHtml = proximoPuloNoHtml(html, base) || produtoUnicoNoHtml(html);
        if (doHtml && doHtml !== alvo && (await urlPublica(doHtml))) {
          resultado = doHtml;
        }
      }
    } catch {
      resultado = null;
    } finally {
      if (context) await context.close().catch(() => {});
      if (browserInstance) await browserInstance.close().catch(() => {});
    }

    if (cacheDesencurtarPw.size > 200) {
      const primeiraChave = cacheDesencurtarPw.keys().next().value;
      if (primeiraChave) cacheDesencurtarPw.delete(primeiraChave);
    }
    cacheDesencurtarPw.set(alvo, { url: resultado, expiraEm: Date.now() + 5 * 60_000 });
    return resultado;
  });

  filaDesencurtarPw = tarefa.catch(() => null);
  return tarefa;
}
