import crypto from "node:crypto";
import {
  getConfigAfiliadoApis,
  markCookieStatus,
  salvarConfigAfiliadoApis,
  type ConfigAfiliadoApis,
} from "./afiliado-config";
import {
  normalizarProdutosAliExpressPayload,
  type AliExpressHotProductRaw,
  type AliExpressOfertaNormalizada,
} from "./coletor-parsers";
import { getPlatformHeaders } from "./browser-headers";
import { buscarAdvertiserIdAwin, parsearMapaAnunciantesAwin } from "./awin-utils";
import { normalizeMercadoLivreUrl, unwrapMLDeviceConfigUrl } from "./cookie-utils";
import {
  extractAndMergeSetCookies,
  generateMLLinkViaPlaywright,
  normalizarCookieHeader,
  refreshAmazonSession,
  refreshMercadoLivreSession,
  temPlaywrightDisponivel,
} from "./playwright-service";

export { normalizeMercadoLivreUrl, unwrapMLDeviceConfigUrl };

const cacheAmazon = new Map<string, string>();
const cacheML = new Map<string, string>();
const cacheAli = new Map<string, string>();
const cacheAwin = new Map<string, string>();

export function limparCachesAfiliadoApis() {
  cacheAmazon.clear();
  cacheML.clear();
  cacheAli.clear();
  cacheAwin.clear();
}

interface RetriableError extends Error {
  nonRetriable?: boolean;
  authError?: boolean;
  productSpecific?: boolean;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2, delayMs = 1200): Promise<T> {
  let attempt = 0;
  while (attempt < maxRetries) {
    try {
      return await fn();
    } catch (err) {
      attempt++;
      const e = err as RetriableError;
      if (attempt >= maxRetries || e.nonRetriable) throw err;
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error("Max retries exceeded");
}

/**
 * 1. AMAZON SITESTRIPE (amzn.to) via cookie de sessao (isolado por marcaId)
 */
export async function encurtarAmazonSiteStripe(
  longUrl: string,
  marcaId?: string | null,
  customConfig?: Partial<ConfigAfiliadoApis>
): Promise<{ ok: true; link: string } | { ok: false; erro: string }> {
  const config = { ...getConfigAfiliadoApis(marcaId), ...(customConfig || {}) };
  let cookie = normalizarCookieHeader(config.amazon_cookie);
  if (!cookie) return { ok: false, erro: "Cookie da Amazon nao configurado." };

  const chaveCache = `${marcaId || "global"}|${longUrl}`;
  const emCache = cacheAmazon.get(chaveCache);
  if (emCache) return { ok: true, link: emCache };

  const attempt = async () => {
    const urlObj = new URL("https://www.amazon.com.br/associates/sitestripe/getShortUrl");
    urlObj.searchParams.set("longUrl", longUrl);
    urlObj.searchParams.set("marketplaceId", "526970");

    const headers = getPlatformHeaders("amazon", config, {
      cookie,
      referer: "https://www.amazon.com.br/",
      isXHR: true,
    });

    const response = await fetch(urlObj.toString(), {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(10_000),
    });

    try {
      const merged = extractAndMergeSetCookies(response.headers, cookie);
      if (merged && merged !== cookie) {
        cookie = merged;
        salvarConfigAfiliadoApis({ amazon_cookie: merged }, marcaId);
      }
    } catch {
      /* ignore */
    }

    if (!response.ok) {
      const err = new Error(`Amazon SiteStripe status ${response.status}`) as RetriableError;
      if (response.status === 401 || response.status === 403) err.authError = true;
      throw err;
    }

    const text = await response.text();
    if (text.trim().startsWith("<")) {
      const err = new Error("Amazon retornou HTML (cookie expirado ou invalido)") as RetriableError;
      err.nonRetriable = true;
      err.authError = true;
      throw err;
    }

    let data: { shortUrl?: string; short_url?: string; url?: string; isOk?: boolean };
    try {
      data = JSON.parse(text);
    } catch (parseErr) {
      const err = new Error(
        `Falha ao ler JSON do SiteStripe: ${parseErr instanceof Error ? parseErr.message : parseErr}`
      ) as RetriableError;
      err.nonRetriable = true;
      throw err;
    }

    const short = data.shortUrl || data.short_url || data.url;
    if (!short || short === longUrl) {
      const err = new Error(
        "SiteStripe nao retornou shortUrl (verifique se o cookie contem sessao de associado)"
      ) as RetriableError;
      err.nonRetriable = true;
      err.authError = true;
      throw err;
    }
    return short;
  };

  try {
    const link = await withRetry(attempt, 2, 1000);
    markCookieStatus("amazon", true, null, false, marcaId);
    if (cacheAmazon.size > 2000) cacheAmazon.clear();
    cacheAmazon.set(chaveCache, link);
    return { ok: true, link };
  } catch (err) {
    const e = err as RetriableError;
    if (e.authError && temPlaywrightDisponivel(config)) {
      try {
        console.log(`[Amazon SiteStripe:${marcaId || "global"}] Auto-renovacao via Playwright...`);
        const refreshRes = await refreshAmazonSession(config, marcaId);
        if (refreshRes.success) {
          cookie = normalizarCookieHeader(getConfigAfiliadoApis(marcaId).amazon_cookie);
          const link = await attempt();
          markCookieStatus("amazon", true, null, false, marcaId);
          cacheAmazon.set(chaveCache, link);
          return { ok: true, link };
        }
      } catch (pwErr) {
        console.warn("[Amazon SiteStripe] Auto-cura via Playwright falhou:", pwErr instanceof Error ? pwErr.message : pwErr);
      }
    }
    if (e.authError) markCookieStatus("amazon", false, e.message, false, marcaId);
    return { ok: false, erro: e.message || "Falha ao encurtar na Amazon SiteStripe." };
  }
}

/**
 * 2. MERCADO LIVRE LINK BUILDER (meli.la / mercadolivre.com/sec) via Cookie + CSRF + Playwright (isolado por marcaId)
 */
export async function fetchMLCsrfToken(
  cookie: string,
  config: ConfigAfiliadoApis,
  marcaId?: string | null
): Promise<string | null> {
  try {
    const headers = getPlatformHeaders("mercadolivre", config, {
      cookie,
      referer: "https://www.mercadolivre.com.br/",
    });

    const response = await fetch("https://www.mercadolivre.com.br/afiliados/linkbuilder", {
      headers,
      signal: AbortSignal.timeout(12_000),
    });

    try {
      const merged = extractAndMergeSetCookies(response.headers, cookie);
      if (merged && merged !== cookie) {
        salvarConfigAfiliadoApis({ mercado_livre_cookie: merged }, marcaId);
      }
    } catch {
      /* ignore */
    }

    if (!response.ok) return null;
    const html = await response.text();

    const metaMatch =
      html.match(/<meta[^>]*name=["']csrf-token["'][^>]*content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*name=["']csrf-token["']/i);
    if (metaMatch?.[1]) return metaMatch[1];

    const inputMatch = html.match(/name=["']_csrf["'][^>]*value=["']([^"']+)["']/i);
    if (inputMatch?.[1]) return inputMatch[1];

    const jsMatch = html.match(/"csrfToken"\s*:\s*["']([^"']+)["']/);
    if (jsMatch?.[1]) return jsMatch[1];

    return null;
  } catch (e) {
    console.error("[ML CSRF] Falha ao buscar token:", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * O campo `tag` do endpoint createLink do ML aceita apenas o `matt_word` (ex: "descontoverso").
 * Se o usuario colou `usuario:ID` ou uma URL com `matt_word=...&matt_tool=...`, extrai somente o `matt_word`.
 */
function extrairTagLinkBuilderML(valor?: string | null): string {
  const bruto = (valor || "").trim();
  if (!bruto) return "";
  let word = "";
  if (/matt_(word|tool)=/i.test(bruto)) {
    try {
      const u = new URL(bruto.startsWith("http") ? bruto : `https://x.com/?${bruto.replace(/^.*\?/, "")}`);
      word = (u.searchParams.get("matt_word") || "").trim();
    } catch {
      word = "";
    }
  } else if (bruto.includes(":")) {
    const partes = bruto
      .split(":")
      .map((x) => x.trim())
      .filter(Boolean);
    if (partes[0]?.toLowerCase() === "matt") partes.shift();
    word = partes[0] || "";
  } else if (!/^\d+$/.test(bruto)) {
    word = bruto;
  }
  return /^[A-Za-z0-9._-]{2,60}$/.test(word) ? word : "";
}

export async function encurtarMercadoLivre(
  url: string,
  tagFallback = "",
  marcaId?: string | null,
  customConfig?: Partial<ConfigAfiliadoApis>
): Promise<{ ok: true; link: string } | { ok: false; erro: string }> {
  const config = { ...getConfigAfiliadoApis(marcaId), ...(customConfig || {}) };
  let cookie = normalizarCookieHeader(config.mercado_livre_cookie);
  if (!cookie) return { ok: false, erro: "Cookie do Mercado Livre nao configurado." };

  const tag = extrairTagLinkBuilderML(config.mercado_livre_tag) || extrairTagLinkBuilderML(tagFallback);
  const normalizedUrl = normalizeMercadoLivreUrl(url);

  const chaveCache = `${marcaId || "global"}|${tag}|${normalizedUrl}`;
  const emCache = cacheML.get(chaveCache);
  if (emCache) return { ok: true, link: emCache };

  const attempt = async () => {
    const jitter = Math.floor(Math.random() * 900) + 600;
    await new Promise((r) => setTimeout(r, jitter));

    let csrfToken = config.mercado_livre_csrf || "";
    if (!csrfToken && cookie) {
      csrfToken = (await fetchMLCsrfToken(cookie, config, marcaId)) || "";
      if (csrfToken) salvarConfigAfiliadoApis({ mercado_livre_csrf: csrfToken }, marcaId);
    }

    const headers = getPlatformHeaders("mercadolivre", config, {
      cookie,
      origin: "https://www.mercadolivre.com.br",
      referer: "https://www.mercadolivre.com.br/afiliados/linkbuilder",
      isXHR: true,
      contentType: "application/json",
    });
    if (csrfToken) headers["x-csrf-token"] = csrfToken;

    const payload: { urls: string[]; tag?: string } = { urls: [normalizedUrl] };
    if (tag) payload.tag = tag;

    const response = await fetch("https://www.mercadolivre.com.br/affiliate-program/api/v2/affiliates/createLink", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000),
    });

    try {
      const merged = extractAndMergeSetCookies(response.headers, cookie);
      if (merged && merged !== cookie) {
        cookie = merged;
        salvarConfigAfiliadoApis({ mercado_livre_cookie: merged }, marcaId);
      }
    } catch {
      /* ignore */
    }

    if (!response.ok) {
      const errorText = (await response.text().catch(() => "")).slice(0, 240);
      const err = new Error(`ML LinkBuilder status ${response.status}: ${errorText}`) as RetriableError;
      if (response.status === 401 || response.status === 403) err.authError = true;
      throw err;
    }

    const text = await response.text();
    if (text.trim().startsWith("<")) {
      const err = new Error("ML retornou HTML (sessao expirada ou desafio de verificacao)") as RetriableError;
      err.nonRetriable = true;
      err.authError = true;
      throw err;
    }

    let data: Record<string, unknown>;
    try {
      data = JSON.parse(text);
    } catch (parseErr) {
      const err = new Error(
        `Falha ao ler JSON do Mercado Livre: ${parseErr instanceof Error ? parseErr.message : parseErr}`
      ) as RetriableError;
      err.nonRetriable = true;
      throw err;
    }

    const extrairUrlCurta = (item: Record<string, unknown> | undefined): string | null => {
      if (!item) return null;
      const s = item.short_url || item.shortenedUrl || item.shortUrl || item.short_link;
      if (typeof s === "string" && s.startsWith("http")) return s;
      const l = item.link || item.url;
      if (
        typeof l === "string" &&
        l.startsWith("http") &&
        l !== normalizedUrl &&
        l !== url &&
        !l.startsWith(normalizedUrl) &&
        (/meli\.la|\/sec\/|matt_word=/i.test(l) || Boolean(item.link))
      ) {
        return l;
      }
      return null;
    };

    if (Array.isArray(data.urls) && data.urls[0]) {
      const u = data.urls[0] as Record<string, unknown>;
      const short = extrairUrlCurta(u);
      if (short) return short;
      const statusLower = typeof u.status === "string" ? u.status.toLowerCase() : "";
      if (
        u.error ||
        u.error_code ||
        u.error_message ||
        (statusLower && statusLower !== "ok" && statusLower !== "success")
      ) {
        const detalhe = String(u.error_message || u.error || u.message || u.error_code || u.status || "nao elegivel");
        const err = new Error(`ML nao gerou link para este produto: ${detalhe}`) as RetriableError;
        err.productSpecific = true;
        err.nonRetriable = true;
        throw err;
      }
    }

    if (Array.isArray(data) && data[0]) {
      const short = extrairUrlCurta(data[0] as Record<string, unknown>);
      if (short) return short;
    }

    if (Array.isArray(data.links) && data.links[0]) {
      const short = extrairUrlCurta(data.links[0] as Record<string, unknown>);
      if (short) return short;
    }

    const direct = extrairUrlCurta(data);
    if (direct) return direct;

    const resumo = text.replace(/\s+/g, " ").slice(0, 260);
    const err = new Error(
      `Mercado Livre nao retornou URL encurtada (short_url) [tag=${tag || "vazia"}]: ${resumo}`
    ) as RetriableError;
    err.productSpecific = true;
    err.nonRetriable = true;
    throw err;
  };

  try {
    const link = await withRetry(attempt, 2, 1000);
    markCookieStatus("mercadolivre", true, null, false, marcaId);
    if (cacheML.size > 2000) cacheML.clear();
    cacheML.set(chaveCache, link);
    return { ok: true, link };
  } catch (err) {
    const e = err as RetriableError;
    console.warn(`[ML Affiliate:${marcaId || "global"}] HTTP com cookies falhou (${e.message}).`);

    if (!e.productSpecific && temPlaywrightDisponivel(config)) {
      try {
        if (e.authError) {
          console.log(`[ML Affiliate:${marcaId || "global"}] Acionando auto-renovacao via Playwright...`);
          const refreshRes = await refreshMercadoLivreSession(config, marcaId);
          if (refreshRes.success) {
            const freshConfig = getConfigAfiliadoApis(marcaId);
            cookie = normalizarCookieHeader(freshConfig.mercado_livre_cookie);
            config.mercado_livre_csrf = freshConfig.mercado_livre_csrf;
            try {
              const link = await attempt();
              markCookieStatus("mercadolivre", true, null, false, marcaId);
              cacheML.set(chaveCache, link);
              return { ok: true, link };
            } catch (retryErr) {
              console.warn(
                "[ML Affiliate] HTTP pos-renovacao falhou, gerando via Playwright:",
                retryErr instanceof Error ? retryErr.message : retryErr
              );
              const link = await generateMLLinkViaPlaywright(normalizedUrl, tag, freshConfig, marcaId);
              cacheML.set(chaveCache, link);
              return { ok: true, link };
            }
          }
        }

        console.log(`[ML Affiliate:${marcaId || "global"}] Gerando link direto no Playwright...`);
        const link = await generateMLLinkViaPlaywright(normalizedUrl, tag, config, marcaId);
        cacheML.set(chaveCache, link);
        return { ok: true, link };
      } catch (pwErr) {
        console.error("[ML Affiliate] Auto-cura via Playwright falhou:", pwErr instanceof Error ? pwErr.message : pwErr);
      }
    }

    if (e.authError) markCookieStatus("mercadolivre", false, e.message, false, marcaId);
    return { ok: false, erro: e.message || "Falha ao encurtar link no Mercado Livre." };
  }
}

export function extrairProductIdAliExpress(urlStr: string): string {
  if (!urlStr) return "";
  const m =
    urlStr.match(/\/(?:item|i)\/(\d{6,})\.html/i) ||
    urlStr.match(/[?&](?:productId|itemId|product_id)=(\d{6,})/i) ||
    urlStr.match(/\/(\d{12,})(?:\.html|[/?#]|$)/);
  return m?.[1] || "";
}

/**
 * Busca titulo, foto e preco em BRL direto pela API oficial AliExpress Affiliate
 * (`aliexpress.affiliate.productdetail.get`), usando o mesmo App Key / App Secret do encurtador.
 */
export async function buscarProdutoAliExpressApi(
  urlStr: string,
  marcaId?: string | null
): Promise<{ imagemUrl: string; tituloPagina: string; precoAtual: number; precoAntigo: number } | null> {
  const config = getConfigAfiliadoApis(marcaId);
  const appKey = config.aliexpress_app_key;
  const appSecret = config.aliexpress_app_secret;
  if (!appKey || !appSecret) return null;

  const productId = extrairProductIdAliExpress(urlStr);
  if (!productId) return null;

  const timestamp = new Date().toISOString().replace(/T/, " ").replace(/\..+/, "");
  const params: Record<string, string> = {
    method: "aliexpress.affiliate.productdetail.get",
    app_key: appKey,
    timestamp,
    format: "json",
    v: "2.0",
    sign_method: "md5",
    product_ids: productId,
    target_currency: "BRL",
    target_language: "PT",
    country: "BR",
  };
  if (config.aliexpress_tracking_id) {
    params.tracking_id = config.aliexpress_tracking_id;
  }

  const sortedKeys = Object.keys(params).sort();
  let queryStr = "";
  for (const k of sortedKeys) queryStr += k + params[k];
  const sign = crypto
    .createHash("md5")
    .update(appSecret + queryStr + appSecret)
    .digest("hex")
    .toUpperCase();

  try {
    const searchParams = new URLSearchParams({ ...params, sign });
    const response = await fetch(`https://api-sg.aliexpress.com/sync?${searchParams.toString()}`, {
      method: "GET",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;

    const data = (await response.json()) as {
      aliexpress_affiliate_productdetail_get_response?: {
        resp_result?: {
          result?: {
            products?: {
              product?: Array<{
                product_title?: string;
                target_sale_price?: string | number;
                sale_price?: string | number;
                target_original_price?: string | number;
                original_price?: string | number;
                product_main_image_url?: string;
              }>;
            };
          };
        };
      };
    };

    const prod =
      data.aliexpress_affiliate_productdetail_get_response?.resp_result?.result?.products?.product?.[0];
    if (!prod) return null;

    const parseNum = (v: string | number | undefined): number => {
      if (typeof v === "number") return Number.isFinite(v) ? v : 0;
      const n = Number(String(v || "").replace(",", ".").replace(/[^\d.]/g, ""));
      return Number.isFinite(n) ? n : 0;
    };

    const precoAtual = parseNum(prod.target_sale_price ?? prod.sale_price);
    const origRaw = parseNum(prod.target_original_price ?? prod.original_price);
    const precoAntigo = origRaw > precoAtual ? origRaw : 0;

    return {
      tituloPagina: (prod.product_title || "").trim(),
      imagemUrl: (prod.product_main_image_url || "").trim(),
      precoAtual,
      precoAntigo,
    };
  } catch (e) {
    console.warn("[AliExpress API] Falha em productdetail.get:", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Busca produtos quentes/em promocao direto na API oficial AliExpress Affiliate
 * (`aliexpress.affiliate.hotproduct.query`) com precos em BRL e links de afiliado prontos.
 */
export async function buscarProdutosQuentesAliExpressApi(
  marcaId?: string | null,
  opcoes?: { keywords?: string; pageNo?: number; pageSize?: number; minDiscount?: number; minCommission?: number }
): Promise<{ ok: true; itens: AliExpressOfertaNormalizada[] } | { ok: false; erro: string }> {
  const config = getConfigAfiliadoApis(marcaId, true);
  const appKey = config.aliexpress_app_key;
  const appSecret = config.aliexpress_app_secret;
  const trackingId = config.aliexpress_tracking_id;
  if (!appKey || !appSecret || !trackingId) {
    return { ok: false, erro: "App Key, App Secret e Tracking ID do AliExpress nao configurados." };
  }

  const keywordsEfetivo = (opcoes?.keywords || "").trim() || "oferta";
  const timestamp = new Date().toISOString().replace(/T/, " ").replace(/\..+/, "");
  const params: Record<string, string> = {
    method: "aliexpress.affiliate.product.query",
    app_key: appKey,
    timestamp,
    format: "json",
    v: "2.0",
    sign_method: "md5",
    tracking_id: trackingId,
    target_currency: "BRL",
    target_language: "PT",
    ship_to_country: "BR",
    sort: "LAST_VOLUME_DESC",
    keywords: keywordsEfetivo,
    page_no: String(Math.max(1, opcoes?.pageNo || 1)),
    page_size: String(Math.min(50, Math.max(1, opcoes?.pageSize || 20))),
  };

  const sortedKeys = Object.keys(params).sort();
  let queryStr = "";
  for (const k of sortedKeys) queryStr += k + params[k];
  const sign = crypto
    .createHash("md5")
    .update(appSecret + queryStr + appSecret)
    .digest("hex")
    .toUpperCase();

  try {
    const searchParams = new URLSearchParams({ ...params, sign });
    const response = await fetch(`https://api-sg.aliexpress.com/sync?${searchParams.toString()}`, {
      method: "GET",
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      return { ok: false, erro: `AliExpress Hot Products retornou HTTP ${response.status}.` };
    }

    const data = (await response.json()) as {
      aliexpress_affiliate_product_query_response?: {
        resp_result?: {
          resp_msg?: string;
          resp_code?: number;
          result?: {
            products?: {
              product?: AliExpressHotProductRaw[];
            };
          };
        };
      };
      aliexpress_affiliate_hotproduct_query_response?: {
        resp_result?: {
          resp_msg?: string;
          resp_code?: number;
          result?: {
            products?: {
              product?: AliExpressHotProductRaw[];
            };
          };
        };
      };
      error_response?: { msg?: string; sub_msg?: string };
    };

    if (data.error_response) {
      return {
        ok: false,
        erro: data.error_response.sub_msg || data.error_response.msg || "Erro na AliExpress API.",
      };
    }

    const rawProducts =
      data.aliexpress_affiliate_product_query_response?.resp_result?.result?.products?.product ||
      data.aliexpress_affiliate_hotproduct_query_response?.resp_result?.result?.products?.product ||
      [];
    const itens = normalizarProdutosAliExpressPayload(rawProducts, {
      minDiscount: opcoes?.minDiscount,
      minCommission: opcoes?.minCommission,
    });
    return { ok: true, itens };
  } catch (e) {
    return {
      ok: false,
      erro: e instanceof Error ? e.message : "Falha ao consultar AliExpress Hot Products.",
    };
  }
}

/**
 * 3. ALIEXPRESS TOP API (aliexpress.affiliate.link.generate -> s.click.aliexpress.com/e/...) (isolado por marcaId)
 */
export async function encurtarAliExpress(
  url: string,
  marcaId?: string | null,
  customConfig?: Partial<ConfigAfiliadoApis>
): Promise<{ ok: true; link: string } | { ok: false; erro: string }> {
  const config = { ...getConfigAfiliadoApis(marcaId), ...(customConfig || {}) };
  const appKey = config.aliexpress_app_key;
  const appSecret = config.aliexpress_app_secret;
  const trackingId = config.aliexpress_tracking_id;

  if (!appKey || !appSecret || !trackingId) {
    return { ok: false, erro: "App Key, App Secret e Tracking ID do AliExpress nao configurados." };
  }

  const chaveCache = `${marcaId || "global"}|${trackingId}|${url}`;
  const emCache = cacheAli.get(chaveCache);
  if (emCache) return { ok: true, link: emCache };

  const timestamp = new Date().toISOString().replace("T", " ").replace(/\..+/, "");
  const params: Record<string, string> = {
    method: "aliexpress.affiliate.link.generate",
    app_key: appKey,
    timestamp,
    format: "json",
    v: "2.0",
    sign_method: "md5",
    tracking_id: trackingId,
    source_values: url,
    promotion_link_type: "0",
  };

  const sortedKeys = Object.keys(params).sort();
  let queryStr = "";
  for (const key of sortedKeys) queryStr += key + params[key];

  const signature = crypto
    .createHash("md5")
    .update(appSecret + queryStr + appSecret)
    .digest("hex")
    .toUpperCase();

  try {
    const searchParams = new URLSearchParams({ ...params, sign: signature });
    const response = await fetch("https://api-sg.aliexpress.com/sync", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: searchParams.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return { ok: false, erro: `AliExpress API status ${response.status}` };
    }

    const data = (await response.json()) as {
      aliexpress_affiliate_link_generate_response?: {
        resp_result?: {
          resp_msg?: string;
          result?: {
            promotion_links?: {
              promotion_link?: Array<{ promotion_link?: string; message?: string }>;
            };
          };
        };
      };
      error_response?: { msg?: string; sub_msg?: string };
    };

    const promo =
      data.aliexpress_affiliate_link_generate_response?.resp_result?.result?.promotion_links?.promotion_link?.[0];
    if (promo?.promotion_link) {
      if (cacheAli.size > 2000) cacheAli.clear();
      cacheAli.set(chaveCache, promo.promotion_link);
      return { ok: true, link: promo.promotion_link };
    }

    const msg =
      promo?.message ||
      data.aliexpress_affiliate_link_generate_response?.resp_result?.resp_msg ||
      data.error_response?.sub_msg ||
      data.error_response?.msg ||
      "AliExpress API nao retornou promotion_link.";
    return { ok: false, erro: msg };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com o AliExpress." };
  }
}

/**
 * 4. AWIN LINK BUILDER API (POST /publishers/{publisherId}/linkbuilder/generate -> https://tidd.ly/...)
 * Requer Publisher ID, Token OAuth2 Bearer e Advertiser ID (extraido do link ou do Mapeamento de Anunciantes).
 */
export async function encurtarAwin(
  url: string,
  publisherId: string,
  marcaId?: string | null,
  customConfig?: Partial<ConfigAfiliadoApis>,
  advertiserIdOverride?: number
): Promise<{ ok: true; link: string; urlLonga?: string } | { ok: false; erro: string }> {
  const config = { ...getConfigAfiliadoApis(marcaId), ...(customConfig || {}) };
  const token = (config.awin_api_token || "").trim();
  const publisher = (publisherId || "").replace(/\D/g, "");

  if (!publisher) {
    return { ok: false, erro: "Publisher ID da Awin nao configurado." };
  }
  if (!token) {
    return { ok: false, erro: "Token de API (OAuth2 Bearer Token) da Awin nao configurado." };
  }

  let advertiserId = advertiserIdOverride && advertiserIdOverride > 0 ? advertiserIdOverride : 0;
  let destinationUrl = url.trim();

  if (!advertiserId) {
    const mapa = parsearMapaAnunciantesAwin(config.awin_advertiser_map);
    const encontrado = buscarAdvertiserIdAwin(url, mapa);
    if (!encontrado) {
      return {
        ok: false,
        erro: "Dominio nao encontrado no Mapeamento de Anunciantes da Awin.",
      };
    }
    advertiserId = encontrado.advertiserId;
    destinationUrl = encontrado.destinationUrl;
  }

  const chaveCache = `${marcaId || "global"}|${publisher}|${advertiserId}|${destinationUrl}`;
  const emCache = cacheAwin.get(chaveCache);
  if (emCache) return { ok: true, link: emCache };

  try {
    const response = await fetch(
      `https://api.awin.com/publishers/${encodeURIComponent(publisher)}/linkbuilder/generate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          advertiserId,
          destinationUrl,
          shorten: true,
        }),
        signal: AbortSignal.timeout(12_000),
      }
    );

    const text = await response.text().catch(() => "");
    let data: {
      shortUrl?: string;
      url?: string;
      description?: string;
      message?: string;
      error?: string;
    } = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      /* resposta nao-JSON */
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, erro: "A Awin recusou o Token de API (401/403). Confira seu OAuth2 Bearer Token." };
    }

    if (!response.ok) {
      const detalhe = data.description || data.message || data.error || text.slice(0, 180);
      return {
        ok: false,
        erro: `Awin Link Builder respondeu ${response.status}${detalhe ? `: ${detalhe}` : "."}`,
      };
    }

    const link = (data.shortUrl || data.url || "").trim();
    if (!link) {
      return { ok: false, erro: "Awin Link Builder nao retornou shortUrl nem url." };
    }

    if (cacheAwin.size > 2000) cacheAwin.clear();
    cacheAwin.set(chaveCache, link);
    return { ok: true, link, urlLonga: data.url };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com a API da Awin." };
  }
}
