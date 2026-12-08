import crypto from "node:crypto";
import { EnderecoBloqueado, fetchSeguro } from "./rede-segura";
import {
  destinoEmQueryParam,
  deveTentarPlaywright,
  extrairUrlHeaderRefresh,
  produtoUnicoNoHtml,
  proximoPuloNoHtml,
} from "./encurtador-html";
import type { Marca } from "./db";
import { buscarAdvertiserIdAwin } from "./awin-utils";
import { obterMapaAnunciantesAwinConsolidado } from "./afiliado-config";

export type LojaDetectada =
  | "amazon"
  | "mercadolivre"
  | "shopee"
  | "aliexpress"
  | "awin"
  | "outra";

export const NOMES_LOJAS: Record<LojaDetectada, string> = {
  amazon: "Amazon",
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  awin: "Awin",
  outra: "Loja",
};

/** Lojas com link oficial de afiliado. So esses links vao para os grupos. */
export const LOJAS_OFICIAIS = ["amazon", "mercadolivre", "shopee", "aliexpress"] as const;
export type LojaOficial = (typeof LOJAS_OFICIAIS)[number];

export function ehLojaOficial(loja: string): loja is LojaOficial {
  return (LOJAS_OFICIAIS as readonly string[]).includes(loja);
}

/** Lojas disponiveis para filtro nos grupos e redes (lojas oficiais + Awin). */
export const LOJAS_PERMITIDAS = [...LOJAS_OFICIAIS, "awin"] as const;
export type LojaPermitida = (typeof LOJAS_PERMITIDAS)[number];

export function ehLojaPermitida(loja: string): loja is LojaPermitida {
  return (LOJAS_PERMITIDAS as readonly string[]).includes(loja);
}

function hostDoLink(urlStr: string): string {
  const t = (urlStr || "").trim();
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Dominios reais de cada loja (lista fixa). Nada de "amazon.<qualquer coisa>": amazon.zz ou
 * shopee.xyz podem ser registrados por qualquer um e nao sao loja oficial.
 */
const DOMINIOS_LOJA: Record<LojaOficial, readonly string[]> = {
  amazon: [
    "amazon.com", "amazon.com.br", "amazon.ca", "amazon.com.mx", "amazon.co.uk", "amazon.de",
    "amazon.fr", "amazon.it", "amazon.es", "amazon.nl", "amazon.se", "amazon.pl", "amazon.com.be",
    "amazon.com.tr", "amazon.ae", "amazon.sa", "amazon.eg", "amazon.in", "amazon.co.jp",
    "amazon.sg", "amazon.com.au", "amazon.cn", "amazon.ie",
  ],
  mercadolivre: [
    "mercadolivre.com.br", "mercadolivre.com", "mercadolibre.com", "mercadolibre.com.ar",
    "mercadolibre.com.mx", "mercadolibre.cl", "mercadolibre.com.co", "mercadolibre.com.pe",
    "mercadolibre.com.uy", "mercadolibre.com.ve", "mercadolibre.com.ec", "mercadolibre.com.bo",
    "mercadolibre.com.py", "mercadolibre.co.cr", "mercadolibre.com.do", "mercadolibre.com.pa",
    "mercadolibre.com.gt", "mercadolibre.com.hn", "mercadolibre.com.ni", "mercadolibre.com.sv",
  ],
  shopee: [
    "shopee.com.br", "shopee.com", "shopee.com.mx", "shopee.com.co", "shopee.cl", "shopee.co.id",
    "shopee.com.my", "shopee.ph", "shopee.sg", "shopee.co.th", "shopee.tw", "shopee.vn",
  ],
  aliexpress: ["aliexpress.com", "aliexpress.us", "aliexpress.ru"],
};

/** Site da loja de verdade (onde fica a pagina do produto): o dominio oficial ou um subdominio dele. */
function hostDeLoja(host: string): LojaOficial | null {
  const h = host.replace(/\.$/, "");
  for (const loja of LOJAS_OFICIAIS) {
    if (DOMINIOS_LOJA[loja].some((d) => h === d || h.endsWith(`.${d}`))) return loja;
  }
  return null;
}

/**
 * Detecta a loja pelo DOMINIO do link (nao por pedaco de texto: "loja.com" nao e "a.co").
 * Sem lista fixa de encurtador: qualquer dominio com o nome da loja (amazon.*, *.amazon, amzn.*,
 * mercadolivre/mercadolibre, meli.la, shopee/shope.ee/shp.ee, aliexpress) conta.
 */
export function detectarLoja(urlStr: string): LojaDetectada {
  const host = hostDoLink(urlStr);
  if (!host) return "outra";
  const loja = hostDeLoja(host);
  if (loja) return loja;
  if (/(^|\.)(amzn\.[a-z.]+|a\.co)$|(^|\.)amazon$|\.amazon\.[a-z.]+$/.test(host)) return "amazon";
  if (/(^|\.)(meli\.la|mercadoli[vb]re\.[a-z.]+)$/.test(host)) return "mercadolivre";
  if (/(^|\.)(shope\.ee|shp\.ee|shopee\.[a-z.]+)$/.test(host)) return "shopee";
  if (/(^|\.)aliexpress\.[a-z.]+$/.test(host)) return "aliexpress";
  if (/(^|\.)(awin1\.com|tidd\.ly)$/.test(host)) return "awin";
  return "outra";
}

/**
 * Ja e a pagina da loja (e nao um encurtador/redirecionador/vitrine)? So esses vao pro grupo.
 * Excecoes que sao links oficiais gerados com a SUA conta:
 * - amzn.to (Amazon SiteStripe)
 * - meli.la e mercadolivre.com/sec/ (Mercado Livre Link Builder)
 * - s.shopee.com.br (API da Shopee)
 * - s.click.aliexpress.com/deep_link.htm e /e/ (AliExpress Portals / TOP API)
 * A validacao de que o link curto pertence a sua conta e feita em linkComTagDoUsuario.
 */
export function linkDeLojaOficial(url: string | null | undefined): boolean {
  const u = (url || "").trim();
  const host = hostDoLink(u);
  if (!host) return false;
  if (/^amzn\.to$/i.test(host)) return true;
  if (/^meli\.la$/i.test(host)) return true;
  if (/mercadoli[vb]re\.com(\.[a-z]{2})?\/sec\//i.test(u)) return true;
  if (/^s\.shopee\.com\.br$/i.test(host)) return true;
  if (/^s\.click\.aliexpress\.com$/i.test(host)) return /\/(deep_link\.htm|e\/)/i.test(u);
  if (/^tidd\.ly$/i.test(host)) return true;
  if (/(^|\.)awin1\.com$/i.test(host) && /\/cread\.php/i.test(u)) return true;
  if (!hostDeLoja(host)) return false;
  if (/mercadoli[vb]re\.com(\.[a-z]{2})?\/social\//i.test(u)) return false;
  return true;
}

const UA_EXPANDIR =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

export function ehVitrineML(url: string): boolean {
  return /mercadoli[vb]re\.com(\.[a-z]{2})?\/social\//i.test(url || "");
}

/** Pagina que e o produto em si (nao busca, nao vitrine). */
export function ehPaginaDeProduto(url: string): boolean {
  const loja = hostDeLoja(hostDoLink(url));
  if (!loja) return false;
  if (loja === "amazon") return /\/(dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}/i.test(url);
  if (loja === "mercadolivre") return /\/(?:p|up)\/MLBU?\d+|MLBU?-?\d{7,}/i.test(url) && !ehVitrineML(url);
  if (loja === "shopee") return /-i\.\d+\.\d+|\/(?:product|opaanlp)\/\d+\/\d+/i.test(url);
  return /\/item\/\d+\.html/.test(url);
}

/**
 * Chegou na loja de verdade? (pagina da loja oficial, link awin1.com/cread.php com ued, ou dominio
 * configurado no Mapeamento de Anunciantes da Awin). Daqui pra frente nao segue mais: evita que
 * o desencurtador raspe paginas de produto (ex.: KaBuM/Next.js) como se fossem encurtadores.
 */
export function chegouNaLoja(url: string, marcaId?: string | null): boolean {
  const host = hostDoLink(url);
  if (!host) return false;
  if (/^(s\.shopee\.|shope\.ee|shp\.ee|s\.click\.aliexpress\.|tidd\.ly$)/.test(host)) return false;
  if (/mercadoli[vb]re\.com(\.[a-z]{2})?\/(sec|social)\//i.test(url)) return false;

  let caminho = "";
  try {
    caminho = new URL(/^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`).pathname;
  } catch {
    return false;
  }
  if (/\/(unsupported|error|captcha|login|signin|gz\/account-verification|gz\/webdevice)(\.html)?([/?#]|$)/i.test(caminho)) return false;

  if (hostDeLoja(host)) return true;

  // Link awin1.com/cread.php completo (com awinmid + ued) ou dominio de anunciante Awin configurado
  const mapaAwin = obterMapaAnunciantesAwinConsolidado(marcaId);
  if (buscarAdvertiserIdAwin(url, mapaAwin)) return true;

  return false;
}

function extrairSetCookies(headers: Headers): string[] {
  const h = headers as Headers & { getSetCookie?: () => string[] };
  if (typeof h.getSetCookie === "function") {
    return h.getSetCookie();
  }
  const single = headers.get("set-cookie");
  return single ? [single] : [];
}

function guardarCookiesDoHost(cookiesPorHost: Map<string, Map<string, string>>, url: string, headers: Headers) {
  const host = hostDoLink(url);
  if (!host) return;
  const setCookies = extrairSetCookies(headers);
  if (setCookies.length === 0) return;
  let jar = cookiesPorHost.get(host);
  if (!jar) {
    jar = new Map<string, string>();
    cookiesPorHost.set(host, jar);
  }
  for (const linha of setCookies) {
    const par = linha.split(";")[0]?.trim() || "";
    const eq = par.indexOf("=");
    if (eq > 0) {
      jar.set(par.slice(0, eq).trim(), par.slice(eq + 1).trim());
    }
  }
}

function headerCookieDoHost(cookiesPorHost: Map<string, Map<string, string>>, url: string): string {
  const jar = cookiesPorHost.get(hostDoLink(url));
  if (!jar || jar.size === 0) return "";
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

async function abrir(
  url: string,
  cookiesPorHost?: Map<string, Map<string, string>>
): Promise<{ status: number; local: string; refresh: string; html: string } | null> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const headers: Record<string, string> = {
        "User-Agent": UA_EXPANDIR,
        "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Upgrade-Insecure-Requests": "1",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "none",
      };
      const cookieHeader = cookiesPorHost ? headerCookieDoHost(cookiesPorHost, url) : "";
      if (cookieHeader) headers.Cookie = cookieHeader;

      const res = await fetchSeguro(url, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers,
      });
      if (cookiesPorHost) guardarCookiesDoHost(cookiesPorHost, url, res.headers);
      const local = res.headers.get("location") || "";
      const refresh = res.headers.get("refresh") || "";
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      let html = "";
      if (res.status < 300 && (!ct || ct.includes("html") || ct.includes("xhtml"))) {
        html = (await res.text()).slice(0, 1_500_000);
      } else {
        await res.body?.cancel().catch(() => {});
      }
      clearTimeout(timer);
      return { status: res.status, local, refresh, html };
    } catch (e) {
      if (e instanceof EnderecoBloqueado) return null;
      /* tenta mais uma vez */
    }
  }
  return null;
}

/**
 * Link de afiliado do ML (meli.la, mercadolivre.com/sec) de outra pessoa abre a VITRINE dela
 * (/social/<perfil>?matt_tool=<tag dela>), nao o produto. A vitrine traz o produto em destaque
 * no card "card-featured": pega o link limpo do produto, sem a tag de ninguem.
 */
function produtoDoHtmlDaVitrineML(htmlBruto: string): string | null {
  const html = htmlBruto.replace(/\\u002F/gi, "/");
  // So o card "card-featured" diz qual produto o link divulga. Sem ele (produto acabou, link
  // de vitrine geral), NAO chuta: o carrossel da vitrine muda a cada acesso e mandaria o produto errado.
  const inicio = html.indexOf('"id":"card-featured"');
  if (inicio < 0) return null;
  const trecho = html.slice(inicio, inicio + 40000);
  const m =
    trecho.match(/"url":"(?:https?:\/\/)?((?:www\.)?mercadolivre\.com\.br\/[^"?#]*\/(?:p|up)\/MLBU?\d+)/i) ||
    trecho.match(/"url":"(?:https?:\/\/)?((?:produto|www)\.mercadolivre\.com\.br\/MLB-\d+[^"?#]*)/i);
  return m ? `https://${m[1]}` : null;
}

export async function produtoDaVitrineML(urlVitrine: string): Promise<string | null> {
  if (!ehVitrineML(urlVitrine)) return null;
  const r = await abrir(urlVitrine);
  return r?.html ? produtoDoHtmlDaVitrineML(r.html) : null;
}

async function seguirPorHttp(
  urlInicial: string,
  vistos: Set<string>,
  cookiesPorHost: Map<string, Map<string, string>>,
  marcaId?: string | null
): Promise<{ atual: string; ultimoStatus: number; ultimoHtml: string }> {
  let atual = urlInicial;
  let ultimoStatus = 0;
  let ultimoHtml = "";

  for (let pulo = 0; pulo < 12; pulo++) {
    if (chegouNaLoja(atual, marcaId)) return { atual, ultimoStatus, ultimoHtml };
    if (vistos.has(atual)) return { atual, ultimoStatus, ultimoHtml };
    vistos.add(atual);

    const r = await abrir(atual, cookiesPorHost);
    if (!r) {
      const porQuery = destinoEmQueryParam(atual);
      if (porQuery && !vistos.has(porQuery)) {
        atual = porQuery;
        continue;
      }
      return { atual, ultimoStatus: 0, ultimoHtml: "" };
    }

    ultimoStatus = r.status;
    ultimoHtml = r.html;

    if (r.status >= 300 && r.status < 400 && r.local) {
      try {
        let proximo = new URL(r.local, atual).toString();
        // ML redireciona bots para /gz/account-verification?go=<url_real> ou /gz/webdevice/config?go=<url_real>
        if (/mercadoli[vb]re\.com(\.[a-z]{2})?\/gz\/(?:account-verification|webdevice)/i.test(proximo)) {
          const go = new URL(proximo).searchParams.get("go");
          if (go && /^https?:\/\//i.test(go)) proximo = go;
        }
        atual = proximo;
      } catch {
        return { atual, ultimoStatus, ultimoHtml };
      }
      continue;
    }

    if (r.refresh) {
      const viaRefresh = extrairUrlHeaderRefresh(r.refresh, atual);
      if (viaRefresh && !vistos.has(viaRefresh)) {
        atual = viaRefresh;
        continue;
      }
    }

    if (ehVitrineML(atual)) {
      const prod = produtoDoHtmlDaVitrineML(r.html);
      return { atual: prod || atual, ultimoStatus, ultimoHtml };
    }

    const proximo =
      (r.html ? proximoPuloNoHtml(r.html, atual) || produtoUnicoNoHtml(r.html) : null) ||
      destinoEmQueryParam(atual);
    if (!proximo || proximo === atual) {
      return { atual, ultimoStatus, ultimoHtml };
    }
    atual = proximo;
  }

  return { atual, ultimoStatus, ultimoHtml };
}

/**
 * Do link que chegou (encurtador de qualquer tipo, redirecionador, vitrine, link de afiliado de
 * outra pessoa) ate a pagina da loja. Nao depende de lista de encurtadores: segue pulo a pulo
 * qualquer link que ainda nao seja a loja (ate 12 pulos) e para assim que chega nela.
 * Se um encurtador personalizado bloquear fetch (Cloudflare/WAF/JS), tenta fallback via Playwright.
 * Se nao chegar na loja, devolve o ultimo endereco (e a oferta cai em "Sem link oficial de loja").
 */
export async function desencurtarUrl(
  urlInicial: string,
  opcoes?: { marcaId?: string | null }
): Promise<string> {
  const inicial = urlInicial.trim();
  if (!/^https?:\/\//i.test(inicial)) return inicial;

  const marcaId = opcoes?.marcaId;
  const vistos = new Set<string>();
  const cookiesPorHost = new Map<string, Map<string, string>>();
  const passo1 = await seguirPorHttp(inicial, vistos, cookiesPorHost, marcaId);

  if (chegouNaLoja(passo1.atual, marcaId) || ehLojaOficial(detectarLoja(passo1.atual))) {
    return passo1.atual;
  }

  // Fallback com navegador headless para encurtadores personalizados protegidos por Cloudflare ou JS
  if (deveTentarPlaywright(passo1.atual, passo1.ultimoStatus, passo1.ultimoHtml)) {
    try {
      const { desencurtarUrlViaPlaywright } = await import("./playwright-service");
      const viaPw = await desencurtarUrlViaPlaywright(passo1.atual);
      if (viaPw && viaPw !== passo1.atual) {
        if (chegouNaLoja(viaPw, marcaId)) return viaPw;
        const passo2 = await seguirPorHttp(viaPw, vistos, cookiesPorHost, marcaId);
        return passo2.atual;
      }
    } catch {
      /* Playwright indisponivel ou erro de execucao: segue com ultimo endereco */
    }
  }

  return passo1.atual;
}

export function extrairHashDedup(urlStr: string, tituloFallback = ""): string {
  const loja = detectarLoja(urlStr);

  // Amazon ASIN
  if (loja === "amazon") {
    const m = urlStr.match(/(?:\/dp\/|\/gp\/product\/|\/product\/)([A-Z0-9]{10})/i);
    if (m) return `amazon:${m[1].toUpperCase()}`;
  }

  // Mercado Livre MLB / MLBU ID
  if (loja === "mercadolivre") {
    const m = urlStr.match(/(MLBU?-?\d{7,14})/i);
    if (m) return `mercadolivre:${m[1].replace("-", "").toUpperCase()}`;
  }

  // Shopee item ID
  if (loja === "shopee") {
    const m =
      urlStr.match(/-i\.(\d+)\.(\d+)/) ||
      urlStr.match(/\/(?:product|opaanlp)\/(\d+)\/(\d+)/i);
    if (m) return `shopee:${m[2]}`;
  }

  // AliExpress item ID
  if (loja === "aliexpress") {
    const m = urlStr.match(/\/item\/(\d+)\.html/);
    if (m) return `aliexpress:${m[1]}`;
  }

  // Fallback por URL limpa (sem query) ou titulo normalizado
  try {
    const u = new URL(urlStr);
    const base = `${u.hostname}${u.pathname}`.toLowerCase().replace(/\/+$/, "");
    const digest = crypto.createHash("sha1").update(base).digest("hex").slice(0, 12);
    return `${loja}:${digest}`;
  } catch {
    const norm = tituloFallback
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .slice(0, 60);
    const digest = crypto.createHash("sha1").update(norm || urlStr).digest("hex").slice(0, 12);
    return `${loja}:${digest}`;
  }
}

const TAGS_PLACEHOLDER = new Set([
  "suatag-20",
  "sua_tag_ml",
  "seu_id_shopee",
  "seu_id_aliexpress",
  "seu_id_awin",
  "pegaoferta-20",
]);

export function tagValida(valor?: string | null): string {
  const limpa = (valor || "").trim();
  if (!limpa || TAGS_PLACEHOLDER.has(limpa.toLowerCase())) return "";
  return limpa;
}

/**
 * Tag do Mercado Livre. O link oficial do Gerador de Links leva DOIS parametros:
 * matt_word (seu usuario de afiliado) e matt_tool (o ID da ferramenta/conta).
 * So o matt_tool nao identifica a conta. Aceita:
 *  - "usuario:12345678" (formato salvo)
 *  - "matt:usuario:12345678"
 *  - o link longo inteiro gerado pelo ML (com matt_word= e matt_tool=)
 *  - so um dos dois (fica marcado como incompleto)
 */
export function lerTagMercadoLivre(valor?: string | null): {
  word: string;
  tool: string;
  completa: boolean;
} {
  const limpa = tagValida(valor);
  let word = "";
  let tool = "";
  if (/matt_(word|tool)=/i.test(limpa)) {
    try {
      const u = new URL(limpa.startsWith("http") ? limpa : `https://x.com/?${limpa.replace(/^.*\?/, "")}`);
      word = (u.searchParams.get("matt_word") || "").trim();
      tool = (u.searchParams.get("matt_tool") || "").trim();
    } catch {
      /* segue vazio */
    }
  } else if (limpa.includes(":")) {
    const partes = limpa.split(":").map((x) => x.trim()).filter(Boolean);
    if (partes[0]?.toLowerCase() === "matt") partes.shift();
    word = partes[0] || "";
    tool = partes[1] || "";
  } else if (/^\d+$/.test(limpa)) {
    tool = limpa;
  } else {
    word = limpa;
  }
  // Link colado no lugar da tag (ex.: a vitrine .../social/perfil) virava matt_word=https:
  // so vale usuario de afiliado de verdade e ID numerico.
  if (!/^[A-Za-z0-9._-]{2,60}$/.test(word)) word = "";
  if (!/^\d{3,20}$/.test(tool)) tool = "";
  return { word, tool, completa: Boolean(word && tool) };
}

/** Mensagem pro usuario quando o que ele colou nao serve como tag do Mercado Livre (null = ok). */
export function erroTagMercadoLivre(valor?: string | null): string | null {
  const bruto = (valor || "").trim();
  if (!bruto || !tagValida(bruto)) return null;
  if (lerTagMercadoLivre(bruto).completa) return null;
  if (/\/social\//i.test(bruto) && !/matt_(word|tool)=/i.test(bruto)) {
    return "Esse é o link da sua vitrine do Mercado Livre, não a sua tag. No Gerador de Links do ML, gere o link de um produto, abra e cole aqui a URL longa (com matt_word= e matt_tool=), ou digite usuario:ID.";
  }
  return "Tag do Mercado Livre incompleta ou inválida. Precisa do usuário (matt_word) e do ID numérico (matt_tool): cole a URL longa do Gerador de Links ou digite usuario:ID.";
}

/** Formato salvo no banco: "usuario:id". */
export function normalizarTagMercadoLivre(valor?: string | null): string {
  const t = lerTagMercadoLivre(valor);
  if (t.word && t.tool) return `${t.word}:${t.tool}`;
  return t.word || t.tool;
}

export function converterLinkAfiliado(
  urlExpandida: string,
  marca: Pick<
    Marca,
    "amazon_tag" | "shopee_id" | "mercadolivre_tag" | "aliexpress_id" | "awin_id"
  >
): { urlAfiliado: string; loja: LojaDetectada; convertido: boolean } {
  const loja = detectarLoja(urlExpandida);

  try {
    const u = new URL(urlExpandida);

    // Limpa parametros de rastreio de terceiros
    const remover = [
      "tag",
      "ref",
      "ref_",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
      "fbclid",
      "gclid",
      "matt_tool",
      "matt_word",
      "af_siteid",
      "aff_fcid",
      "aff_fsk",
      "aff_platform",
      "sk",
      // Amazon (link de outro afiliado)
      "linkCode",
      "linkId",
      "ascsubtag",
      "btn_type",
      "btn_ref",
      "creative",
      "creativeASIN",
      "camp",
      // Shopee (link de outro afiliado)
      "mmp_pid",
      "uls_trackid",
      "sp_atk",
      "xptdk",
      "af_sub_siteid",
      "af_click_lookback",
      // Mercado Livre
      "forceInApp",
      "matt_event_ts",
      "matt_d2id",
    ];
    for (const p of remover) u.searchParams.delete(p);

    const amz = tagValida(marca.amazon_tag);
    const ml = tagValida(marca.mercadolivre_tag);
    const shp = tagValida(marca.shopee_id);
    const ali = tagValida(marca.aliexpress_id);
    const awin = tagValida(marca.awin_id);

    if (loja === "amazon" && amz) {
      const m = urlExpandida.match(/(?:\/dp\/|\/gp\/product\/)([A-Z0-9]{10})/i);
      const urlLimpa = m
        ? `https://www.amazon.com.br/dp/${m[1].toUpperCase()}?tag=${encodeURIComponent(amz)}`
        : (() => {
            u.searchParams.set("tag", amz);
            return u.toString();
          })();
      return { urlAfiliado: urlLimpa, loja, convertido: true };
    }

    if (loja === "mercadolivre" && ml) {
      const t = lerTagMercadoLivre(ml);
      if (t.word) u.searchParams.set("matt_word", t.word);
      if (t.tool) u.searchParams.set("matt_tool", t.tool);
      return { urlAfiliado: u.toString(), loja, convertido: t.completa };
    }

    if (loja === "shopee" && shp) {
      u.searchParams.set("utm_source", `an_${shp}`);
      u.searchParams.set("utm_medium", "affiliates");
      return { urlAfiliado: u.toString(), loja, convertido: true };
    }

    // AliExpress Portals: a chave da conta (aff_short_key) vai no deep link oficial
    // s.click.aliexpress.com/deep_link.htm apontando pro produto limpo.
    if (loja === "aliexpress" && ali) {
      const m = urlExpandida.match(/\/item\/(\d+)\.html/);
      const alvo = m ? `https://pt.aliexpress.com/item/${m[1]}.html` : `${u.origin}${u.pathname}`;
      return {
        urlAfiliado: `https://s.click.aliexpress.com/deep_link.htm?aff_short_key=${encodeURIComponent(
          ali
        )}&dl_target_url=${encodeURIComponent(alvo)}`,
        loja,
        convertido: true,
      };
    }

    // Awin: o link ja traz o ID da loja (awinmid). Mantem a loja e troca so o
    // afiliado (awinaffid) pelo seu Publisher ID.
    if (awin && loja === "awin") {
      const awinOriginal = new URL(urlExpandida);
      const mid = awinOriginal.searchParams.get("awinmid") || awinOriginal.searchParams.get("mid");
      const destino = awinOriginal.searchParams.get("ued") || awinOriginal.searchParams.get("p");
      if (mid && destino && /awin1\.com$/i.test(awinOriginal.hostname)) {
        return {
          urlAfiliado: `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(
            mid
          )}&awinaffid=${encodeURIComponent(awin)}&ued=${encodeURIComponent(destino)}`,
          loja,
          convertido: true,
        };
      }
      return { urlAfiliado: urlExpandida, loja, convertido: false };
    }

    return { urlAfiliado: u.toString(), loja, convertido: false };
  } catch {
    return { urlAfiliado: urlExpandida, loja, convertido: false };
  }
}

/** Links curtos da Shopee: a comissao vai para quem GEROU o link, e nao da pra saber quem foi so pelo endereco. */
export function linkCurtoShopee(url: string): boolean {
  try {
    return /(^|\.)(s\.shopee\.com\.br|shope\.ee|shp\.ee)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function linkCurtoAmazon(url: string): boolean {
  try {
    return /(^|\.)(amzn\.[a-z.]+|a\.co)$/i.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function linkCurtoML(url: string): boolean {
  try {
    const u = new URL(url);
    return /(^|\.)meli\.la$/i.test(u.hostname) || /mercadoli[vb]re\.com(\.[a-z]{2})?\/sec\//i.test(url);
  } catch {
    return false;
  }
}

export function linkCurtoAliExpress(url: string): boolean {
  try {
    const u = new URL(url);
    return /^s\.click\.aliexpress\.com$/i.test(u.hostname) && /\/e\//i.test(u.pathname);
  } catch {
    return false;
  }
}

export function linkCurtoAwin(url: string): boolean {
  try {
    const u = new URL(url);
    return /^tidd\.ly$/i.test(u.hostname);
  } catch {
    return false;
  }
}

/**
 * O link carrega a SUA tag? Confere o parametro de cada loja contra o que esta salvo na marca.
 * Links curtos oficiais (amzn.to, meli.la, mercadolivre.com/sec/, s.shopee.com.br, s.click.aliexpress.com/e/, tidd.ly)
 * so contam quando a respectiva API/cookie esta ligada E o link original da oferta e o produto expandido
 * (ou seja, nao e um link curto de terceiro que nao abriu).
 */
export function linkComTagDoUsuario(
  url: string | null | undefined,
  marca:
    | (Pick<Marca, "amazon_tag" | "shopee_id" | "mercadolivre_tag" | "aliexpress_id"> & { awin_id?: string })
    | null
    | undefined,
  opcoes: {
    shopeeApiAtiva: boolean;
    amazonCookieAtivo?: boolean;
    mercadoLivreCookieAtivo?: boolean;
    aliexpressApiAtiva?: boolean;
    awinApiAtiva?: boolean;
    urlOriginal?: string | null;
  }
): boolean {
  if (!url || !marca) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const loja = detectarLoja(url);
  const original = (opcoes.urlOriginal || "").trim();

  if (loja === "amazon") {
    if (linkCurtoAmazon(url)) {
      return Boolean(
        opcoes.amazonCookieAtivo &&
          /^amzn\.to$/i.test(u.hostname) &&
          detectarLoja(original) === "amazon" &&
          !linkCurtoAmazon(original)
      );
    }
    const tag = tagValida(marca.amazon_tag);
    return Boolean(tag) && u.searchParams.get("tag") === tag;
  }
  if (loja === "mercadolivre") {
    if (linkCurtoML(url)) {
      return Boolean(
        opcoes.mercadoLivreCookieAtivo &&
          detectarLoja(original) === "mercadolivre" &&
          !linkCurtoML(original) &&
          !ehVitrineML(original)
      );
    }
    const t = lerTagMercadoLivre(marca.mercadolivre_tag);
    return t.completa && u.searchParams.get("matt_word") === t.word && u.searchParams.get("matt_tool") === t.tool;
  }
  if (loja === "shopee") {
    if (linkCurtoShopee(url)) {
      // Aceito so se a API oficial esta ligada E o produto original foi aberto (nao e o link curto de terceiro)
      return (
        opcoes.shopeeApiAtiva &&
        /^s\.shopee\.com\.br$/i.test(u.hostname) &&
        detectarLoja(original) === "shopee" &&
        !linkCurtoShopee(original)
      );
    }
    const id = tagValida(marca.shopee_id);
    return Boolean(id) && u.searchParams.get("utm_source") === `an_${id}`;
  }
  if (loja === "aliexpress") {
    if (linkCurtoAliExpress(url)) {
      return Boolean(
        opcoes.aliexpressApiAtiva &&
          detectarLoja(original) === "aliexpress" &&
          !linkCurtoAliExpress(original)
      );
    }
    const id = tagValida(marca.aliexpress_id);
    return (
      Boolean(id) &&
      u.hostname === "s.click.aliexpress.com" &&
      u.searchParams.get("aff_short_key") === id
    );
  }
  if (loja === "awin") {
    if (linkCurtoAwin(url)) {
      return Boolean(opcoes.awinApiAtiva && tagValida(marca.awin_id) && !linkCurtoAwin(original));
    }
    const id = tagValida(marca.awin_id);
    return Boolean(id) && /(^|\.)awin1\.com$/i.test(u.hostname) && u.searchParams.get("awinaffid") === id;
  }
  return false;
}

export function formatarMoeda(valor: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}
