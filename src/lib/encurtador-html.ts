/**
 * Helpers puros para seguir redirecionamentos de encurtadores personalizados
 * (ex.: bit.ly, descpromo.com, cutt.ly, dominios proprios com HTML/JS/meta-refresh/query).
 * Sem dependencias externas para facilitar testes unitarios diretos.
 */

const EXTENSOES_ESTATICAS = /\.(?:js|mjs|cjs|css|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|eot|map|json|xml)(?:[?#]|$)/i;

/** Lojas de destino conhecidas (nao sao encurtadores — nao devem sofrer extracao de redirect no HTML nem abrir Chromium). */
const LOJAS_DESTINO_CONHECIDAS =
  /(^|\.)(magazineluiza\.com\.br|magazinevoce\.com\.br|kabum\.com\.br|casasbahia\.com\.br|pontofrio\.com\.br|extra\.com\.br|americanas\.com\.br|submarino\.com\.br|shoptime\.com\.br|pichau\.com\.br|terabyteshop\.com\.br|fastshop\.com\.br|carrefour\.com\.br|netshoes\.com\.br|nike\.com\.br|adidas\.com\.br|centauro\.com\.br|electrolux\.com\.br|brastemp\.com\.br|motorola\.com\.br|gocase\.com\.br|lacoste\.com|webcontinental\.com\.br|nuuvem\.com|steampowered\.com|store\.steampowered\.com|nintendo\.com|playstation\.com|xbox\.com|epicgames\.com|gog\.com|shein\.com|temu\.com)$/i;

/** Lojas e agregadores conhecidos que nao vale abrir Chromium para desencurtar. */
const LOJAS_NAO_OFICIAIS =
  /(^|\.)(magazineluiza\.com\.br|magazinevoce\.com\.br|kabum\.com\.br|casasbahia\.com\.br|pontofrio\.com\.br|extra\.com\.br|americanas\.com\.br|submarino\.com\.br|shoptime\.com\.br|pichau\.com\.br|terabyteshop\.com\.br|fastshop\.com\.br|carrefour\.com\.br|netshoes\.com\.br|nike\.com\.br|adidas\.com\.br|centauro\.com\.br|electrolux\.com\.br|brastemp\.com\.br|motorola\.com\.br|gocase\.com\.br|lacoste\.com|webcontinental\.com\.br|nuuvem\.com|steampowered\.com|store\.steampowered\.com|nintendo\.com|playstation\.com|xbox\.com|epicgames\.com|gog\.com|shein\.com|temu\.com|promobit\.com\.br|pechinchou\.com\.br)$/i;

/** Detecta se o HTML ja e uma pagina real de produto (ex.: Next.js com JSON-LD Product), nunca um encurtador. */
function parecePaginaDeProdutoHtml(html: string, base: string): boolean {
  const host = hostDe(base);
  if (host && LOJAS_DESTINO_CONHECIDAS.test(host)) return true;
  if (/"@type"\s*:\s*"(?:Product|ProductGroup)"/i.test(html)) return true;
  if (/<meta\b[^>]*property=["']og:type["'][^>]*content=["']product(?:\.item)?["']/i.test(html)) return true;
  if (/<meta\b[^>]*content=["']product(?:\.item)?["'][^>]*property=["']og:type["']/i.test(html)) return true;
  return false;
}

function resolverUrl(valor: string, base: string): string | null {
  const limpo = (valor || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/&amp;/g, "&")
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/");
  if (!limpo) return null;
  try {
    const u = new URL(limpo, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

function hostDe(urlStr: string): string {
  try {
    return new URL(urlStr).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

function ehHostLojaOuEncurtadorOficial(host: string): boolean {
  if (!host) return false;
  return /(^|\.)(amazon\.com(?:\.br)?|amzn\.[a-z.]+|a\.co|link\.amazon|mercadoli[vb]re\.com(?:\.[a-z]{2})?|meli\.la|shopee\.com(?:\.br)?|s\.shopee\.com\.br|shope\.ee|shp\.ee|aliexpress\.com|s\.click\.aliexpress\.com)$/i.test(
    host
  );
}

/**
 * Extrai destino do header HTTP `Refresh: 0; url=https://...`.
 */
export function extrairUrlHeaderRefresh(headerValue: string | null | undefined, base: string): string | null {
  if (!headerValue) return null;
  const m = headerValue.match(/\burl\s*=\s*(['"]?)([^'";\s]+)\1/i);
  if (!m?.[2]) return null;
  return resolverUrl(m[2], base);
}

const PARAMS_REDIRECIONAMENTO = [
  "url",
  "u",
  "redirect",
  "redirect_url",
  "redirect_uri",
  "target",
  "target_url",
  "to",
  "dest",
  "destination",
  "go",
  "link",
  "r",
  "dl_target_url",
  "ued",
];

/**
 * Alguns encurtadores/trackers levam o link real em parametro de query (?url=https%3A%2F%2F...).
 * So retorna se o destino for http(s) diferente da propria URL.
 */
export function destinoEmQueryParam(urlStr: string): string | null {
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    return null;
  }
  for (const chave of PARAMS_REDIRECIONAMENTO) {
    const val = (u.searchParams.get(chave) || "").trim();
    if (!val || !/^https?:\/\//i.test(val)) continue;
    const resolvido = resolverUrl(val, urlStr);
    if (resolvido && resolvido !== urlStr && !EXTENSOES_ESTATICAS.test(resolvido)) {
      return resolvido;
    }
  }
  return null;
}

/**
 * Proximo pulo escondido no HTML de um encurtador/intersticial:
 * - <meta http-equiv="refresh" content="0;url=..."> (em qualquer ordem de atributos)
 * - location.href / window.location / top.location / location.replace / location.assign / window.open
 * - JSON embutido (Next.js / SPA / API) com chaves redirectUrl, targetUrl, destinationUrl, long_url, etc.
 * - <link rel="canonical"> / <meta property="og:url"> apontando para loja ou encurtador oficial
 */
export function proximoPuloNoHtml(html: string, base: string): string | null {
  if (!html) return null;

  // 1. Meta refresh em qualquer ordem de atributos
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\bhttp-equiv\s*=\s*["']?refresh["']?/i.test(tag)) continue;
    const content = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const val = content?.[1] || content?.[2] || content?.[3] || "";
    const urlMatch = val.match(/\burl\s*=\s*(['"]?)([^'";\s]+)\1/i);
    if (urlMatch?.[2]) {
      const dest = resolverUrl(urlMatch[2], base);
      if (dest && dest !== base) return dest;
    }
  }

  // Se o HTML ja e uma pagina real de produto (ex.: KaBuM/Next.js com banners contendo redirectUrl),
  // nao tenta extrair redirecionamentos JS/JSON para nao sequestrar a URL do produto.
  if (parecePaginaDeProdutoHtml(html, base)) {
    return null;
  }

  // 2. Redirecionamento via JS direto
  const jsPatterns = [
    /(?:window\.|document\.|top\.|self\.|parent\.)?location(?:\.href)?\s*(?:=|\.replace\(|\.assign\()\s*["'`]([^"'`]+)["'`]/i,
    /window\.open\(\s*["'`](https?:\/\/[^"'`]+)["'`]/i,
  ];
  for (const re of jsPatterns) {
    const m = html.match(re);
    if (m?.[1] && /^(?:https?:|\/)/i.test(m[1].trim())) {
      const dest = resolverUrl(m[1], base);
      if (dest && dest !== base && !EXTENSOES_ESTATICAS.test(dest)) return dest;
    }
  }

  // 3. JSON embutido em encurtadores modernos (Next.js / Nuxt / SPA)
  const jsonMatch = html.match(
    /"(?:redirect_?url|target_?url|destination_?url|destination|long_?url|original_?url|affiliate_?url|offer_?url|product_?url|go_?url|short_?target)"\s*:\s*"(https?:(?:\\\/|\/){2}[^"]+)"/i
  );
  if (jsonMatch?.[1]) {
    const dest = resolverUrl(jsonMatch[1], base);
    if (dest && dest !== base && !EXTENSOES_ESTATICAS.test(dest)) return dest;
  }

  // 4. Canonical ou og:url (em qualquer ordem de atributos) apontando para loja/encurtador oficial
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']canonical["']/i.test(tag)) continue;
    const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    const dest = href ? resolverUrl(href, base) : null;
    if (dest && dest !== base && ehHostLojaOuEncurtadorOficial(hostDe(dest))) return dest;
  }
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\bproperty\s*=\s*["']og:url["']/i.test(tag)) continue;
    const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1];
    const dest = content ? resolverUrl(content, base) : null;
    if (dest && dest !== base && ehHostLojaOuEncurtadorOficial(hostDe(dest))) return dest;
  }

  return null;
}

/**
 * Pagina intermediaria (agregador, encurtador personalizado com botao/intersticial) contendo
 * UM unico link de produto ou encurtador oficial de loja: pega ele para seguir ate o produto.
 */
export function produtoUnicoNoHtml(html: string): string | null {
  if (!html) return null;
  const texto = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/").replace(/&amp;/g, "&");

  // Primeiro tenta URLs diretas de pagina de produto
  const produtos = new Map<string, string>();
  const padroesProduto: Array<[RegExp, (m: RegExpMatchArray) => [string, string]]> = [
    [
      /https?:\/\/(?:www\.)?amazon\.com(?:\.br)?\/(?:[^"'\s<>]*\/)?(?:dp|gp\/product)\/([A-Z0-9]{10})/gi,
      (m) => [`amz:${m[1].toUpperCase()}`, `https://www.amazon.com.br/dp/${m[1].toUpperCase()}`],
    ],
    [
      /https?:\/\/(?:www\.)?mercadolivre\.com\.br\/[^"'\s<>?#]*\/(?:p|up)\/(MLBU?\d+)/gi,
      (m) => [`ml:${m[1].toUpperCase()}`, m[0]],
    ],
    [
      /https?:\/\/produto\.mercadolivre\.com\.br\/(MLB-\d+)[^"'\s<>?#]*/gi,
      (m) => [`ml:${m[1].toUpperCase()}`, m[0]],
    ],
    [
      /https?:\/\/(?:www\.)?shopee\.com\.br\/[^"'\s<>?#]*-i\.(\d+)\.(\d+)/gi,
      (m) => [`shp:${m[2]}`, m[0]],
    ],
    [
      /https?:\/\/(?:www\.)?shopee\.com\.br\/(?:product|opaanlp)\/(\d+)\/(\d+)/gi,
      (m) => [`shp:${m[2]}`, m[0]],
    ],
    [
      /https?:\/\/(?:[a-z]{2,3}\.)?aliexpress\.com\/item\/(\d+)\.html/gi,
      (m) => [`ali:${m[1]}`, m[0]],
    ],
  ];
  for (const [re, f] of padroesProduto) {
    for (const m of texto.matchAll(re)) {
      const [chave, url] = f(m);
      if (!produtos.has(chave)) produtos.set(chave, url);
    }
  }
  if (produtos.size === 1) return Array.from(produtos.values())[0];

  // Se nao achou produto direto, procura UM link curto oficial da loja escondido no HTML
  // (muitos encurtadores personalizados redirecionam via botao/JS para amzn.to, meli.la, s.shopee.com.br, etc.)
  const encurtadoresLoja = new Map<string, string>();
  const padroesEncurtador: RegExp[] = [
    /https?:\/\/(?:www\.)?(?:amzn\.to|a\.co|link\.amazon)\/[A-Za-z0-9_-]{4,}/gi,
    /https?:\/\/(?:www\.)?meli\.la\/[A-Za-z0-9_-]{4,}/gi,
    /https?:\/\/(?:www\.)?mercadoli[vb]re\.com(?:\.br)?\/(?:sec|social)\/[A-Za-z0-9_.-]+(?:\?[^"'\s<>]*)?/gi,
    /https?:\/\/(?:s\.shopee\.com\.br|shope\.ee|shp\.ee)\/[A-Za-z0-9_-]{4,}/gi,
    /https?:\/\/s\.click\.aliexpress\.com\/(?:e\/[A-Za-z0-9_-]+|deep_link\.htm\?[^"'\s<>]+)/gi,
  ];
  for (const re of padroesEncurtador) {
    for (const m of texto.matchAll(re)) {
      const limpo = m[0].replace(/[.,;:!?)\]]+$/, "");
      const chave = limpo.split("?")[0].toLowerCase();
      if (!encurtadoresLoja.has(chave)) encurtadoresLoja.set(chave, limpo);
    }
  }
  if (encurtadoresLoja.size === 1) return Array.from(encurtadoresLoja.values())[0];

  return null;
}

/**
 * Detecta se a resposta HTTP/HTML indica bloqueio anti-bot (Cloudflare/WAF) ou redirecionador JS
 * que precisa de um navegador headless (Playwright) para resolver.
 */
export function pareceBloqueioOuJsChallenge(status: number, html: string): boolean {
  if (status === 403 || status === 429 || status === 503 || status === 520 || status === 521) {
    return true;
  }
  if (!html) return false;
  const trecho = html.slice(0, 30_000).toLowerCase();
  if (
    trecho.includes("cf-browser-verification") ||
    trecho.includes("challenge-platform") ||
    trecho.includes("just a moment...") ||
    trecho.includes("checking your browser") ||
    trecho.includes("enable javascript and cookies to continue") ||
    trecho.includes("redirecting...")
  ) {
    return true;
  }
  // Pagina pequena com <script> (tipico de redirecionador JS ofuscado/SPA)
  if (html.length < 25_000 && /<script\b/i.test(trecho) && /(?:location|redirect|window\.open|settimeout)/i.test(trecho)) {
    return true;
  }
  return false;
}

/**
 * Decide se vale acionar o fallback de navegador (Playwright) para desencurtar essa URL.
 * Evita abrir Chromium para homepages (sem caminho) ou lojas nao-oficiais conhecidas (Magalu, KaBuM, etc.).
 */
export function deveTentarPlaywright(urlStr: string, status: number, html: string): boolean {
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    return false;
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || LOJAS_NAO_OFICIAIS.test(host)) return false;
  // Homepage sem caminho (ex.: https://grupos.nintendobarato.com.br/) nao e encurtador de oferta
  if (!u.pathname || u.pathname === "/") return false;
  return status === 0 || pareceBloqueioOuJsChallenge(status, html);
}
