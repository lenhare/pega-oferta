import { gerarId } from "./db";
import { fetchSeguro, urlPublica } from "./rede-segura";
import { getDbV3 } from "./db-v3";
import { detectarLoja, type LojaDetectada } from "./afiliado";
import { getConfigAfiliadoApis } from "./afiliado-config";
import { DEFAULT_USER_AGENT, getPlatformHeaders } from "./browser-headers";
import { buscarProdutoAliExpressApi, encurtarMercadoLivre, unwrapMLDeviceConfigUrl } from "./afiliado-apis";
import { buscarMetadadosAmazonCreators } from "./amazon-creators-api";
import { buscarMetadadosMercadoLivreApi } from "./mercadolivre-api";
import { consultaShopee, credenciaisShopee } from "./shopee-api";
import {
  connectBrowser,
  normalizarCookieHeader,
  parseCookiesToPlaywright,
  temPlaywrightDisponivel,
} from "./playwright-service";
import {
  ehUrlBloqueio,
  extrairItemIdShopee,
  extrairMetadadosDeHtml,
  extrairTituloDoSlugUrl,
  parseNumeroPreco,
  type MetadadosProduto,
} from "./scraper-html";

export {
  ehTituloGenericoOuBloqueado,
  ehUrlBloqueio,
  extrairItemIdShopee,
  extrairMetadadosDeHtml,
  extrairTituloDoSlugUrl,
  parseNumeroPreco,
  type MetadadosProduto,
} from "./scraper-html";

const VAZIO: MetadadosProduto = {
  imagemUrl: "",
  tituloPagina: "",
  precoAtual: 0,
  precoAntigo: 0,
};

function mesclarMetadados(base: MetadadosProduto, extra: Partial<MetadadosProduto>): MetadadosProduto {
  const precoAtual = base.precoAtual || extra.precoAtual || 0;
  let precoAntigo = base.precoAntigo || extra.precoAntigo || 0;
  if (precoAntigo <= precoAtual) precoAntigo = 0;
  return {
    imagemUrl: base.imagemUrl || extra.imagemUrl || "",
    tituloPagina: base.tituloPagina || extra.tituloPagina || "",
    precoAtual,
    precoAntigo,
  };
}

/**
 * Shopee Affiliate Open API (GraphQL): busca produto oficial direto por itemId.
 * Muito mais rapido e confiavel que raspar HTML (que na Shopee e SPA/bloqueado).
 */
async function extrairShopeeViaApi(
  urlStr: string,
  marcaId?: string | null
): Promise<MetadadosProduto | null> {
  const ids = extrairItemIdShopee(urlStr);
  if (!ids) return null;
  const cred = credenciaisShopee(marcaId);
  if (!cred) return null;

  const itemIdNum = Number(ids.itemId);
  if (!Number.isSafeInteger(itemIdNum) || itemIdNum <= 0) return null;

  type RespShopee = {
    productOfferV2?: {
      nodes?: Array<{
        productName?: string;
        imageUrl?: string;
        price?: string | number;
        priceMin?: string | number;
        priceMax?: string | number;
        priceDiscountRate?: number;
      }>;
    };
  };

  const query = `query { productOfferV2(itemId: ${ids.itemId}, limit: 1) { nodes { productName imageUrl price priceMin priceMax priceDiscountRate } } }`;
  const r = await consultaShopee<RespShopee>(query, cred, 8_000);
  if (!r.ok) return null;
  const node = r.data.productOfferV2?.nodes?.[0];
  if (!node) return null;

  const precoAtual = parseNumeroPreco(String(node.priceMin ?? node.price ?? ""));
  const desconto = Number(node.priceDiscountRate || 0);
  let precoAntigo = 0;
  if (precoAtual > 0 && desconto > 0 && desconto < 95) {
    precoAntigo = Math.round((precoAtual / (1 - desconto / 100)) * 100) / 100;
  } else {
    const maxP = parseNumeroPreco(String(node.priceMax ?? ""));
    if (maxP > precoAtual) precoAntigo = maxP;
  }

  return {
    imagemUrl: (node.imageUrl || "").trim(),
    tituloPagina: (node.productName || "").trim(),
    precoAtual,
    precoAntigo: precoAntigo > precoAtual ? precoAntigo : 0,
  };
}

async function buscarHtmlComHeaders(
  urlStr: string,
  headers: Record<string, string>,
  timeoutMs = 10_000
): Promise<{ html: string; finalUrl: string; ok: boolean; bloqueado: boolean }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetchSeguro(urlStr, {
      redirect: "follow",
      signal: controller.signal,
      headers,
    });
    const finalUrl = res.url || urlStr;
    if (!res.ok) {
      clearTimeout(timer);
      return { html: "", finalUrl, ok: false, bloqueado: res.status === 403 || res.status === 503 };
    }
    const html = (await res.text()).slice(0, 2_000_000);
    clearTimeout(timer);
    const bloqueado = ehUrlBloqueio(finalUrl);
    return { html, finalUrl, ok: true, bloqueado };
  } catch {
    return { html: "", finalUrl: urlStr, ok: false, bloqueado: false };
  }
}

/**
 * Fallback via Playwright (navegador real): usado quando o fetch simples cai em pagina
 * SPA vazia (Shopee/AliExpress) ou verificacao de navegador (Mercado Livre com cookie configurado).
 * Nao tenta resolver nem burlar CAPTCHA: se cair em tela de captcha/login, retorna vazio.
 */
async function extrairViaPlaywright(
  urlStr: string,
  loja: LojaDetectada,
  marcaId?: string | null
): Promise<MetadadosProduto> {
  if (!(await urlPublica(urlStr))) return { ...VAZIO };

  const config = getConfigAfiliadoApis(marcaId);
  if (!temPlaywrightDisponivel(config)) return { ...VAZIO };

  // No Mercado Livre sem cookie, o Playwright tambem cai em /gz/account-verification — evita abrir browser a toa
  if (loja === "mercadolivre" && !config.mercado_livre_cookie) {
    return { ...VAZIO };
  }

  let browser: import("playwright-core").Browser | null = null;
  let context: import("playwright-core").BrowserContext | null = null;

  try {
    const conn = await connectBrowser(config);
    browser = conn.browser;

    const ua =
      loja === "mercadolivre"
        ? config.mercado_livre_user_agent || config.browser_user_agent || DEFAULT_USER_AGENT
        : loja === "amazon"
          ? config.amazon_user_agent || config.browser_user_agent || DEFAULT_USER_AGENT
          : config.browser_user_agent || DEFAULT_USER_AGENT;

    context = await browser.newContext({
      userAgent: ua,
      viewport: { width: 1366, height: 768 },
      locale: "pt-BR",
      timezoneId: "America/Sao_Paulo",
    });

    if (loja === "mercadolivre" && config.mercado_livre_cookie) {
      const cookies = parseCookiesToPlaywright(config.mercado_livre_cookie, ".mercadolivre.com.br");
      if (cookies.length > 0) await context.addCookies(cookies);
    } else if (loja === "amazon" && config.amazon_cookie) {
      const cookies = parseCookiesToPlaywright(config.amazon_cookie, ".amazon.com.br");
      if (cookies.length > 0) await context.addCookies(cookies);
    }

    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "webdriver", { get: () => undefined });
    });

    await page.route("**/*", (route) => {
      const tipo = route.request().resourceType();
      const bloquear =
        loja === "mercadolivre"
          ? tipo === "font" || tipo === "media"
          : tipo === "image" || tipo === "font" || tipo === "media" || tipo === "stylesheet";
      if (bloquear) {
        route.abort().catch(() => {});
      } else {
        route.continue().catch(() => {});
      }
    });

    await page.goto(urlStr, { waitUntil: "domcontentloaded", timeout: 25_000 });
    if (loja === "mercadolivre") {
      await page
        .waitForSelector('h1.ui-pdp-title, .ui-pdp-price, meta[itemprop="price"]', { timeout: 5_000 })
        .catch(() => {});
    } else {
      await page.waitForLoadState("load", { timeout: 6_000 }).catch(() => {});
    }

    const finalUrl = page.url();
    if (ehUrlBloqueio(finalUrl)) {
      console.warn(`[Scraper Playwright:${loja}] Redirecionado para verificacao/bloqueio: ${finalUrl}`);
      return { ...VAZIO };
    }

    const html = (await page.content()).slice(0, 2_000_000);
    return extrairMetadadosDeHtml(html, finalUrl);
  } catch (err) {
    console.warn(`[Scraper Playwright:${loja}] Falha ao raspar ${urlStr}:`, err instanceof Error ? err.message : err);
    return { ...VAZIO };
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
  }
}

/**
 * Estrategia de vitrine /social/ do Mercado Livre (usada quando ha cookie do Link Builder):
 * converte a URL do produto em meli.la / /social/ e le a pagina publica da vitrine (sem cookies de login),
 * onde o ML entrega _n.ctx.r= com titulo, foto em alta resolucao, preco atual e preco antigo sem CAPTCHA.
 */
async function extrairMercadoLivreViaStorefront(
  urlStr: string,
  marcaId?: string | null
): Promise<MetadadosProduto | null> {
  const config = getConfigAfiliadoApis(marcaId);
  let storefrontUrl = urlStr;

  const jaEhVitrine = /meli\.la|\/social\//i.test(urlStr);
  if (!jaEhVitrine) {
    if (!config.mercado_livre_cookie) return null;
    const conv = await encurtarMercadoLivre(urlStr, "", marcaId);
    if (!conv.ok || !conv.link || !/meli\.la|\/social\//i.test(conv.link)) {
      return null;
    }
    storefrontUrl = conv.link;
  }

  const headers = getPlatformHeaders("mercadolivre", config);
  delete headers["Accept-Encoding"];
  delete headers["cookie"];
  delete headers["Cookie"];

  const resp = await buscarHtmlComHeaders(storefrontUrl, headers, 10_000);
  const unwrapped = unwrapMLDeviceConfigUrl(resp.finalUrl || storefrontUrl);

  let html = resp.html;
  let finalUrl = unwrapped;

  if (unwrapped !== (resp.finalUrl || storefrontUrl)) {
    const sub = await buscarHtmlComHeaders(unwrapped, headers, 10_000);
    if (sub.ok && !sub.bloqueado && sub.html) {
      html = sub.html;
      finalUrl = unwrapMLDeviceConfigUrl(sub.finalUrl || unwrapped);
    }
  }

  if (!html || ehUrlBloqueio(finalUrl)) return null;
  const parsed = extrairMetadadosDeHtml(html, finalUrl);
  if (parsed.tituloPagina || parsed.imagemUrl || parsed.precoAtual > 0) {
    return parsed;
  }
  return null;
}

export async function extrairMetadadosUrl(
  urlStr: string,
  marcaId?: string | null
): Promise<MetadadosProduto> {
  if (!urlStr || !/^https?:\/\//i.test(urlStr)) {
    return { ...VAZIO };
  }

  // Se for link awin1.com/cread.php?ued=..., extrai a URL real do produto para raspar titulo, preco e foto
  let alvo = urlStr;
  try {
    const u = new URL(urlStr);
    if (/(^|\.)awin1\.com$/i.test(u.hostname)) {
      const ued = (u.searchParams.get("ued") || u.searchParams.get("p") || "").trim();
      if (ued && /^https?:\/\//i.test(ued)) alvo = ued;
    }
  } catch {
    /* segue com urlStr */
  }

  const loja = detectarLoja(alvo);
  let meta: MetadadosProduto = { ...VAZIO };

  // 1. Shopee: API oficial primeiro (instantanea e sem bloqueio)
  if (loja === "shopee") {
    const apiMeta = await extrairShopeeViaApi(alvo, marcaId);
    if (apiMeta && (apiMeta.imagemUrl || apiMeta.tituloPagina || apiMeta.precoAtual > 0)) {
      meta = mesclarMetadados(meta, apiMeta);
      if (meta.imagemUrl && meta.tituloPagina && meta.precoAtual > 0) {
        return meta;
      }
    }
  }

  // 1b. Mercado Livre: vitrine /social/ via Link Builder (titulo, foto e preco sem CAPTCHA) + API oficial OAuth2
  if (loja === "mercadolivre") {
    const storefrontMeta = await extrairMercadoLivreViaStorefront(alvo, marcaId).catch(() => null);
    if (storefrontMeta && (storefrontMeta.imagemUrl || storefrontMeta.tituloPagina || storefrontMeta.precoAtual > 0)) {
      meta = mesclarMetadados(meta, storefrontMeta);
      if (meta.imagemUrl && meta.tituloPagina && meta.precoAtual > 0) {
        return meta;
      }
    }

    const mlApiMeta = await buscarMetadadosMercadoLivreApi(alvo);
    if (mlApiMeta && (mlApiMeta.imagemUrl || mlApiMeta.tituloPagina || mlApiMeta.precoAtual > 0)) {
      meta = mesclarMetadados(meta, mlApiMeta);
      if (meta.imagemUrl && meta.tituloPagina && meta.precoAtual > 0) {
        return meta;
      }
    }
  }

  // 1c. AliExpress: API oficial productdetail.get primeiro (titulo, foto e preco em BRL sem SPA)
  if (loja === "aliexpress") {
    const aliMeta = await buscarProdutoAliExpressApi(alvo, marcaId);
    if (aliMeta && (aliMeta.imagemUrl || aliMeta.tituloPagina || aliMeta.precoAtual > 0)) {
      meta = mesclarMetadados(meta, aliMeta);
      if (meta.imagemUrl && meta.tituloPagina && meta.precoAtual > 0) {
        return meta;
      }
    }
  }

  // 1d. Amazon: Creators API (sucessora da PA-API 5.0) via OAuth2 LwA + Catalog getItems
  if (loja === "amazon") {
    const amzMeta = await buscarMetadadosAmazonCreators(alvo, marcaId);
    if (amzMeta && (amzMeta.imagemUrl || amzMeta.tituloPagina || amzMeta.precoAtual > 0)) {
      meta = mesclarMetadados(meta, amzMeta);
      if (meta.imagemUrl && meta.tituloPagina && meta.precoAtual > 0) {
        return meta;
      }
    }
  }

  // 2. Fetch HTTP com headers completos de navegador (+ cookies configurados quando aplicavel)
  const config = getConfigAfiliadoApis(marcaId);
  const platform: "amazon" | "mercadolivre" | "geral" =
    loja === "amazon" ? "amazon" : loja === "mercadolivre" ? "mercadolivre" : "geral";

  const cookie =
    loja === "amazon" && config.amazon_cookie
      ? normalizarCookieHeader(config.amazon_cookie)
      : loja === "mercadolivre" && config.mercado_livre_cookie
        ? normalizarCookieHeader(config.mercado_livre_cookie)
        : "";

  const headers = getPlatformHeaders(platform, config, {
    cookie: cookie || undefined,
  });

  // Remove Accept-Encoding manual para o fetch nativo do Node descomprimir gzip/br corretamente
  delete headers["Accept-Encoding"];

  const resp = await buscarHtmlComHeaders(alvo, headers, 10_000);
  if (resp.ok && !resp.bloqueado && resp.html) {
    meta = mesclarMetadados(meta, extrairMetadadosDeHtml(resp.html, resp.finalUrl));
  }

  // 2b. Se faltou foto ou preco com Chrome UA (ex.: 403/503, Cloudflare ou verificacao de conta), tenta UA de previa social
  const tentarSocial = !meta.imagemUrl || !meta.precoAtual;
  if (tentarSocial) {
    const respSocial = await buscarHtmlComHeaders(
      alvo,
      {
        "User-Agent": "WhatsApp/2.24.16.76 A",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9",
      },
      10_000
    );
    if (respSocial.ok && !respSocial.bloqueado && respSocial.html) {
      meta = mesclarMetadados(meta, extrairMetadadosDeHtml(respSocial.html, respSocial.finalUrl));
    }
  }

  // 3. Fallback via Playwright se faltou imagem, titulo ou preco (inclui lojas Awin / genericas protegidas por JS/WAF)
  const incompleto = !meta.imagemUrl || !meta.tituloPagina || !meta.precoAtual;
  if (incompleto) {
    const pwMeta = await extrairViaPlaywright(alvo, loja, marcaId);
    meta = mesclarMetadados(meta, pwMeta);
  }

  // 4. Ultimo recurso para titulo: extrai do slug da URL se nao conseguiu ler a pagina
  if (!meta.tituloPagina) {
    const slugTitle = extrairTituloDoSlugUrl(alvo);
    if (slugTitle) meta.tituloPagina = slugTitle;
  }

  return meta;
}

export function registrarCupomAutomatico(
  codigo: string,
  loja: string,
  tituloOferta: string
): boolean {
  const limpo = codigo.trim().toUpperCase();
  if (!limpo || limpo.length < 4) return false;
  const db = getDbV3();

  const existe = db
    .prepare("SELECT id FROM cupons WHERE codigo = ? AND loja = ? LIMIT 1")
    .get(limpo, loja) as { id: string } | undefined;

  if (existe) {
    db.prepare("UPDATE cupons SET status = 'ativo', reportes_expirado = 0 WHERE id = ?").run(
      existe.id
    );
    return false;
  }

  db.prepare(`
    INSERT INTO cupons (id, codigo, loja, descricao, valor_minimo, status, reportes_expirado, validade, criado_em)
    VALUES (?, ?, ?, ?, 0, 'ativo', 0, '', ?)
  `).run(
    gerarId("cup"),
    limpo,
    loja || "outra",
    tituloOferta.slice(0, 120),
    new Date().toISOString()
  );
  return true;
}
