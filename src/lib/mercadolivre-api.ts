import { gravarCfg, lerCfg } from "./afiliado-config";
import type { MetadadosProduto } from "./scraper-html";

const ML_API_BASE = "https://api.mercadolibre.com";
const ML_AUTH_BASE = "https://auth.mercadolivre.com.br/authorization";

export interface MlApiConfig {
  client_id: string;
  client_secret: string;
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

export function getMlApiConfig(): MlApiConfig {
  const client_id = lerCfg("ml_api_client_id") || (process.env.ML_API_CLIENT_ID || "").trim();
  const client_secret = lerCfg("ml_api_client_secret") || (process.env.ML_API_CLIENT_SECRET || "").trim();
  const access_token = lerCfg("ml_api_access_token");
  const refresh_token = lerCfg("ml_api_refresh_token");
  const expires_at = Number(lerCfg("ml_api_expires_at") || "0") || 0;
  return { client_id, client_secret, access_token, refresh_token, expires_at };
}

export function salvarMlApiConfig(updates: Partial<MlApiConfig>) {
  if (updates.client_id !== undefined) gravarCfg("ml_api_client_id", updates.client_id.trim());
  if (updates.client_secret !== undefined) gravarCfg("ml_api_client_secret", updates.client_secret.trim());
  if (updates.access_token !== undefined) gravarCfg("ml_api_access_token", updates.access_token.trim());
  if (updates.refresh_token !== undefined) gravarCfg("ml_api_refresh_token", updates.refresh_token.trim());
  if (updates.expires_at !== undefined) gravarCfg("ml_api_expires_at", String(updates.expires_at || 0));
}

export function limparMlApiConfig() {
  salvarMlApiConfig({
    client_id: "",
    client_secret: "",
    access_token: "",
    refresh_token: "",
    expires_at: 0,
  });
}

export function mlApiConfigurada(): boolean {
  const cfg = getMlApiConfig();
  return Boolean(cfg.access_token || (cfg.client_id && cfg.client_secret));
}

export function montarUrlAutorizacaoMl(redirectUri: string, state: string): string {
  const cfg = getMlApiConfig();
  const params = new URLSearchParams({
    response_type: "code",
    client_id: cfg.client_id,
    redirect_uri: redirectUri,
    state,
  });
  return `${ML_AUTH_BASE}?${params.toString()}`;
}

/**
 * Extrai IDs oficiais do Mercado Livre a partir de qualquer URL de produto/anuncio:
 * - `wid=MLB3851689295` (query ou hash) -> itemId
 * - `/MLB-1234567890` ou `/MLB1234567890` -> itemId
 * - `/p/MLB21437681` -> productId (catalogo)
 */
export function extrairIdsMercadoLivre(urlStr: string): { itemId: string; productId: string } {
  let itemId = "";
  let productId = "";
  if (!urlStr) return { itemId, productId };

  const widMatch = urlStr.match(/[?&#]wid=(MLB\d{6,})/i);
  if (widMatch?.[1]) {
    itemId = widMatch[1].toUpperCase();
  }

  const prodMatch = urlStr.match(/\/p\/(MLB\d{6,})/i);
  if (prodMatch?.[1]) {
    productId = prodMatch[1].toUpperCase();
  }

  if (!itemId) {
    const itemMatch = urlStr.match(/(?:produto\.mercadolivre\.com\.br|mercadolivre\.com\.br)[^?#]*\/(MLB)-(\d{7,})/i);
    if (itemMatch?.[1] && itemMatch?.[2]) {
      itemId = `MLB${itemMatch[2]}`;
    } else if (!productId) {
      const bareItem = urlStr.match(/(?:produto\.mercadolivre\.com\.br|mercadolivre\.com\.br)[^?#]*\/(MLB)(\d{9,})/i);
      if (bareItem?.[1] && bareItem?.[2]) {
        itemId = `MLB${bareItem[2]}`;
      }
    }
  }

  return { itemId, productId };
}

function normalizarImagemMl(url?: string | null): string {
  const u = (url || "").trim();
  if (!u || !/^https?:\/\//i.test(u)) return "";
  return u
    .replace(/^http:\/\//i, "https://")
    .replace(/-[IV]\.(jpg|jpeg|webp)$/i, "-O.$1");
}

interface MlTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  message?: string;
  error?: string;
  error_description?: string;
}

async function requisitarTokenMl(params: Record<string, string>): Promise<
  { ok: true; access_token: string; refresh_token?: string; expires_at: number } | { ok: false; erro: string }
> {
  try {
    const body = new URLSearchParams(params);
    const res = await fetch(`${ML_API_BASE}/oauth/token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
      signal: AbortSignal.timeout(12_000),
    });

    const data = (await res.json().catch(() => ({}))) as MlTokenResponse;
    if (!res.ok || !data.access_token) {
      const detalhe = data.error_description || data.message || data.error || `HTTP ${res.status}`;
      return { ok: false, erro: `OAuth Mercado Livre falhou: ${detalhe}` };
    }

    const expiresIn = Number(data.expires_in || 21600);
    const expires_at = Date.now() + Math.max(60, expiresIn - 300) * 1000;
    return {
      ok: true,
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at,
    };
  } catch (err) {
    return { ok: false, erro: err instanceof Error ? err.message : String(err) };
  }
}

export async function trocarCodigoOAuthMl(
  code: string,
  redirectUri: string
): Promise<{ ok: true } | { ok: false; erro: string }> {
  const cfg = getMlApiConfig();
  if (!cfg.client_id || !cfg.client_secret) {
    return { ok: false, erro: "App ID e Client Secret do Mercado Livre nao configurados." };
  }

  const r = await requisitarTokenMl({
    grant_type: "authorization_code",
    client_id: cfg.client_id,
    client_secret: cfg.client_secret,
    code,
    redirect_uri: redirectUri,
  });
  if (!r.ok) return r;

  salvarMlApiConfig({
    access_token: r.access_token,
    refresh_token: r.refresh_token || cfg.refresh_token,
    expires_at: r.expires_at,
  });
  return { ok: true };
}

let refreshEmAndamento: Promise<string | null> | null = null;

export async function obterAccessTokenMl(forcarRefresh = false): Promise<string | null> {
  const cfg = getMlApiConfig();
  if (!forcarRefresh && cfg.access_token && (cfg.expires_at === 0 || Date.now() < cfg.expires_at)) {
    return cfg.access_token;
  }

  if (!cfg.client_id || !cfg.client_secret) {
    return cfg.access_token || null;
  }

  if (refreshEmAndamento) return refreshEmAndamento;

  refreshEmAndamento = (async () => {
    try {
      if (cfg.refresh_token) {
        const r = await requisitarTokenMl({
          grant_type: "refresh_token",
          client_id: cfg.client_id,
          client_secret: cfg.client_secret,
          refresh_token: cfg.refresh_token,
        });
        if (r.ok) {
          salvarMlApiConfig({
            access_token: r.access_token,
            refresh_token: r.refresh_token || cfg.refresh_token,
            expires_at: r.expires_at,
          });
          return r.access_token;
        }
        console.warn("[ML API] Refresh token falhou:", r.erro);
      }

      // Fallback para client_credentials caso o usuario ainda nao tenha autorizado via OAuth
      const cc = await requisitarTokenMl({
        grant_type: "client_credentials",
        client_id: cfg.client_id,
        client_secret: cfg.client_secret,
      });
      if (cc.ok) {
        salvarMlApiConfig({
          access_token: cc.access_token,
          expires_at: cc.expires_at,
        });
        return cc.access_token;
      }
      console.warn("[ML API] client_credentials falhou:", cc.erro);
      return null;
    } finally {
      refreshEmAndamento = null;
    }
  })();

  return refreshEmAndamento;
}

async function mlApiGetJson<T>(endpoint: string, tentarRefresh = true): Promise<T | null> {
  const token = await obterAccessTokenMl(false);
  if (!token) return null;

  try {
    const res = await fetch(`${ML_API_BASE}${endpoint}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (res.status === 401 && tentarRefresh) {
      const novo = await obterAccessTokenMl(true);
      if (novo) return mlApiGetJson<T>(endpoint, false);
      return null;
    }

    if (!res.ok) {
      console.warn(`[ML API] GET ${endpoint} retornou HTTP ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

interface MlItemApi {
  id?: string;
  title?: string;
  price?: number;
  base_price?: number;
  original_price?: number | null;
  sale_price?: { amount?: number; regular_amount?: number | null } | null;
  secure_thumbnail?: string;
  thumbnail?: string;
  pictures?: Array<{ secure_url?: string; url?: string }>;
}

interface MlProductApi {
  id?: string;
  name?: string;
  pictures?: Array<{ url?: string }>;
  buy_box_winner?: {
    item_id?: string;
    price?: number;
    original_price?: number | null;
  } | null;
}

interface MlProductItemsApi {
  results?: Array<{
    item_id?: string;
    price?: number;
    original_price?: number | null;
  }>;
}

interface MlSearchApi {
  results?: Array<{
    id?: string;
    catalog_product_id?: string | null;
    title?: string;
    price?: number;
    original_price?: number | null;
    sale_price?: { amount?: number; regular_amount?: number | null } | null;
    thumbnail?: string;
  }>;
}

function extrairMetaDeItem(item: MlItemApi): MetadadosProduto {
  const saleAmt = typeof item.sale_price?.amount === "number" && item.sale_price.amount > 0 ? item.sale_price.amount : 0;
  const precoAtual =
    saleAmt ||
    (typeof item.price === "number" && item.price > 0 ? item.price : 0) ||
    (typeof item.base_price === "number" && item.base_price > 0 ? item.base_price : 0);
  const regAmt =
    typeof item.sale_price?.regular_amount === "number" && item.sale_price.regular_amount > precoAtual
      ? item.sale_price.regular_amount
      : 0;
  const orig =
    regAmt ||
    (typeof item.original_price === "number" && item.original_price > precoAtual ? item.original_price : 0);
  const foto = normalizarImagemMl(
    item.pictures?.[0]?.secure_url || item.pictures?.[0]?.url || item.secure_thumbnail || item.thumbnail
  );
  return {
    tituloPagina: (item.title || "").trim(),
    imagemUrl: foto,
    precoAtual,
    precoAntigo: orig,
  };
}

/**
 * Consulta metadados oficiais (titulo, foto e preco) de um produto do Mercado Livre
 * usando a API oficial OAuth2 (sem scraping/CAPTCHA).
 */
export async function buscarMetadadosMercadoLivreApi(urlStr: string): Promise<MetadadosProduto | null> {
  if (!mlApiConfigurada()) return null;

  const { itemId, productId } = extrairIdsMercadoLivre(urlStr);
  if (!itemId && !productId) return null;

  if (itemId) {
    const item = await mlApiGetJson<MlItemApi>(`/items/${encodeURIComponent(itemId)}`);
    if (item && (item.title || item.price || item.sale_price?.amount)) {
      const m = extrairMetaDeItem(item);
      if (m.precoAtual <= 0) {
        const sp = await mlApiGetJson<{ amount?: number; regular_amount?: number | null }>(
          `/items/${encodeURIComponent(itemId)}/sale_price`
        );
        if (sp?.amount && sp.amount > 0) {
          m.precoAtual = sp.amount;
          if (sp.regular_amount && sp.regular_amount > m.precoAtual) m.precoAntigo = sp.regular_amount;
        }
      }
      return m;
    }
  }

  if (productId) {
    const prod = await mlApiGetJson<MlProductApi>(`/products/${encodeURIComponent(productId)}`);
    if (prod) {
      let precoAtual = typeof prod.buy_box_winner?.price === "number" ? prod.buy_box_winner.price : 0;
      let precoAntigo =
        typeof prod.buy_box_winner?.original_price === "number" && prod.buy_box_winner.original_price > precoAtual
          ? prod.buy_box_winner.original_price
          : 0;
      let imagemUrl = normalizarImagemMl(prod.pictures?.[0]?.url);
      let tituloPagina = (prod.name || "").trim();

      if (precoAtual <= 0 && prod.buy_box_winner?.item_id) {
        const winnerItem = await mlApiGetJson<MlItemApi>(`/items/${encodeURIComponent(prod.buy_box_winner.item_id)}`);
        if (winnerItem) {
          const m = extrairMetaDeItem(winnerItem);
          if (m.precoAtual > 0) precoAtual = m.precoAtual;
          if (m.precoAntigo > precoAtual) precoAntigo = m.precoAntigo;
          if (!imagemUrl && m.imagemUrl) imagemUrl = m.imagemUrl;
          if (!tituloPagina && m.tituloPagina) tituloPagina = m.tituloPagina;
        }
      }

      // Fallback 1: /products/{id}/items?status=active
      if (precoAtual <= 0) {
        const lista = await mlApiGetJson<MlProductItemsApi>(
          `/products/${encodeURIComponent(productId)}/items?status=active&limit=5`
        );
        const resultados = lista?.results || [];
        const comPreco = resultados.find((r) => typeof r.price === "number" && r.price > 0);
        if (comPreco && comPreco.price) {
          precoAtual = comPreco.price;
          if (comPreco.original_price && comPreco.original_price > precoAtual) {
            precoAntigo = comPreco.original_price;
          }
        } else if (resultados[0]?.item_id) {
          const primeiroItem = await mlApiGetJson<MlItemApi>(`/items/${encodeURIComponent(resultados[0].item_id)}`);
          if (primeiroItem) {
            const m = extrairMetaDeItem(primeiroItem);
            if (m.precoAtual > 0) precoAtual = m.precoAtual;
            if (m.precoAntigo > precoAtual) precoAntigo = m.precoAntigo;
          }
        }
      }

      // Fallback 2: busca oficial por catalog_product_id
      if (precoAtual <= 0) {
        const busca = await mlApiGetJson<MlSearchApi>(
          `/sites/MLB/search?catalog_product_id=${encodeURIComponent(productId)}&limit=5`
        );
        const hit =
          busca?.results?.find((r) => r.catalog_product_id === productId && (r.sale_price?.amount || r.price)) ||
          busca?.results?.find((r) => r.sale_price?.amount || r.price);
        if (hit) {
          const p = hit.sale_price?.amount || hit.price || 0;
          if (p > 0) {
            precoAtual = p;
            const orig = hit.sale_price?.regular_amount || hit.original_price || 0;
            if (orig > precoAtual) precoAntigo = orig;
          }
        }
      }

      // Fallback 3: busca pelo titulo com match exato de catalog_product_id
      if (precoAtual <= 0 && tituloPagina) {
        const busca = await mlApiGetJson<MlSearchApi>(
          `/sites/MLB/search?q=${encodeURIComponent(tituloPagina.slice(0, 80))}&limit=10`
        );
        const hit = busca?.results?.find(
          (r) => r.catalog_product_id === productId && ((r.sale_price?.amount || r.price || 0) > 0)
        );
        if (hit) {
          const p = hit.sale_price?.amount || hit.price || 0;
          if (p > 0) {
            precoAtual = p;
            const orig = hit.sale_price?.regular_amount || hit.original_price || 0;
            if (orig > precoAtual) precoAntigo = orig;
          }
        }
      }

      if (tituloPagina || imagemUrl || precoAtual > 0) {
        return { tituloPagina, imagemUrl, precoAtual, precoAntigo };
      }
    }
  }

  return null;
}

export async function testarConexaoMlApi(): Promise<
  { ok: true; usuario?: string; exemplo?: MetadadosProduto | null; mensagem: string } | { ok: false; erro: string }
> {
  const token = await obterAccessTokenMl(false);
  if (!token) {
    return {
      ok: false,
      erro: "Nao foi possivel obter access_token. Verifique App ID/Client Secret e clique em 'Autorizar no Mercado Livre'.",
    };
  }

  const me = await mlApiGetJson<{ nickname?: string; id?: number }>("/users/me");
  const exemplo = await buscarMetadadosMercadoLivreApi("https://www.mercadolivre.com.br/p/MLB21437681");

  if (me?.nickname) {
    const extra =
      exemplo && exemplo.precoAtual > 0
        ? ` | Teste produto OK: ${exemplo.tituloPagina.slice(0, 40)} (R$ ${exemplo.precoAtual.toFixed(2)})`
        : "";
    return {
      ok: true,
      usuario: me.nickname,
      exemplo,
      mensagem: `API oficial conectada como @${me.nickname}${extra}`,
    };
  }

  if (exemplo && (exemplo.tituloPagina || exemplo.precoAtual > 0)) {
    return {
      ok: true,
      exemplo,
      mensagem: `API oficial funcionando! Produto teste: ${exemplo.tituloPagina.slice(0, 45)} (R$ ${exemplo.precoAtual.toFixed(2)})`,
    };
  }

  return {
    ok: false,
    erro: "Token obtido, mas a API recusou a consulta. Clique em 'Autorizar no Mercado Livre' para concluir o OAuth2.",
  };
}
