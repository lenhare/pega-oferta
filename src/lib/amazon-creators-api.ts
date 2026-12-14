import { getConfigAfiliadoApis, type ConfigAfiliadoApis } from "./afiliado-config";
import { getDb } from "./db";
import { tagValida } from "./afiliado";
import type { MetadadosProduto } from "./scraper-html";
import {
  extrairAsinAmazon,
  normalizarItemAmazonCreators,
  type AmazonCreatorsItem,
  type RawCreatorsItem,
} from "./amazon-creators-utils";

export {
  extrairAsinAmazon,
  normalizarItemAmazonCreators,
  type AmazonCreatorsItem,
  type RawCreatorsItem,
} from "./amazon-creators-utils";

/**
 * Amazon Creators API (sucessora da PA-API 5.0)
 * - Autenticacao: OAuth 2.0 Client Credentials (Login with Amazon - LwA)
 *   POST https://api.amazon.com/auth/o2/token (Content-Type: application/json, scope: creatorsapi::default)
 * - Catalogo:
 *   POST https://creatorsapi.amazon/catalog/v1/getItems
 *   POST https://creatorsapi.amazon/catalog/v1/searchItems
 *   Headers: Authorization: Bearer <token>, x-marketplace: www.amazon.com.br
 */

const TOKEN_URL = "https://api.amazon.com/auth/o2/token";
const CATALOG_BASE_URL = "https://creatorsapi.amazon/catalog/v1";
const DEFAULT_MARKETPLACE = "www.amazon.com.br";
const CREATORS_SCOPE = "creatorsapi::default";

interface TokenCacheEntry {
  accessToken: string;
  expiresAt: number;
}

const tokenCache = new Map<string, TokenCacheEntry>();

export function limparCacheAmazonCreators() {
  tokenCache.clear();
}

export function credenciaisAmazonCreators(
  marcaId?: string | null,
  customConfig?: Partial<ConfigAfiliadoApis>
): { clientId: string; clientSecret: string } | null {
  const cfg = { ...getConfigAfiliadoApis(marcaId, true), ...(customConfig || {}) };
  const clientId = (cfg.amazon_creators_client_id || process.env.AMAZON_CREATORS_CLIENT_ID || "").trim();
  const clientSecret = (cfg.amazon_creators_client_secret || process.env.AMAZON_CREATORS_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function obterPartnerTagAmazon(marcaId?: string | null, tagOverride?: string): string {
  const override = tagValida(tagOverride);
  if (override) return override;
  try {
    const row = (
      marcaId
        ? getDb().prepare("SELECT amazon_tag FROM marcas WHERE id = ?").get(marcaId)
        : getDb().prepare("SELECT amazon_tag FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
    ) as { amazon_tag?: string } | undefined;
    return tagValida(row?.amazon_tag) || "";
  } catch {
    return "";
  }
}

/**
 * Obtem access_token OAuth 2.0 (LwA) com cache em memoria e margem de seguranca de 60s.
 */
export async function obterTokenAmazonCreators(
  clientId: string,
  clientSecret: string,
  forcarRefresh = false
): Promise<{ ok: true; accessToken: string } | { ok: false; erro: string }> {
  const cacheKey = `${clientId}:${clientSecret.slice(0, 8)}`;
  const emCache = tokenCache.get(cacheKey);
  if (!forcarRefresh && emCache && Date.now() < emCache.expiresAt) {
    return { ok: true, accessToken: emCache.accessToken };
  }

  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
        scope: CREATORS_SCOPE,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
      message?: string;
    };

    if (!res.ok || !data.access_token) {
      const detalhe = data.error_description || data.message || data.error || `HTTP ${res.status}`;
      return { ok: false, erro: `OAuth2 Amazon Creators falhou: ${detalhe}` };
    }

    const expiresIn = Math.max(120, Number(data.expires_in || 3600));
    tokenCache.set(cacheKey, {
      accessToken: data.access_token,
      expiresAt: Date.now() + (expiresIn - 60) * 1000,
    });

    return { ok: true, accessToken: data.access_token };
  } catch (err) {
    return {
      ok: false,
      erro: err instanceof Error ? err.message : "Falha ao autenticar na Amazon Creators API.",
    };
  }
}

const RESOURCES_PADRAO = [
  "itemInfo.title",
  "images.primary.large",
  "offersV2.listings.price",
  "offersV2.listings.merchantInfo",
];

async function chamarCatalogoCreators<T>(
  path: string,
  body: Record<string, unknown>,
  cred: { clientId: string; clientSecret: string },
  tentarRefresh = true
): Promise<{ ok: true; data: T } | { ok: false; erro: string }> {
  const tokenRes = await obterTokenAmazonCreators(cred.clientId, cred.clientSecret, !tentarRefresh);
  if (!tokenRes.ok) return tokenRes;

  try {
    const res = await fetch(`${CATALOG_BASE_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenRes.accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-marketplace": DEFAULT_MARKETPLACE,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12_000),
    });

    if (res.status === 401 && tentarRefresh) {
      return chamarCatalogoCreators<T>(path, body, cred, false);
    }

    const json = (await res.json().catch(() => ({}))) as T & {
      errors?: Array<{ message?: string; code?: string }>;
      message?: string;
    };

    if (!res.ok) {
      const msg = json.errors?.[0]?.message || json.message || `Amazon Creators API retornou HTTP ${res.status}.`;
      return { ok: false, erro: msg };
    }

    return { ok: true, data: json };
  } catch (err) {
    return {
      ok: false,
      erro: err instanceof Error ? err.message : "Erro ao consultar Amazon Creators API.",
    };
  }
}

/**
 * Consulta ate 10 ASINs na Amazon Creators API (Catalog getItems).
 */
export async function buscarItensAmazonCreators(
  asins: string[],
  marcaId?: string | null,
  opcoes?: { partnerTag?: string; customConfig?: Partial<ConfigAfiliadoApis> }
): Promise<{ ok: true; itens: AmazonCreatorsItem[] } | { ok: false; erro: string }> {
  const cred = credenciaisAmazonCreators(marcaId, opcoes?.customConfig);
  if (!cred) return { ok: false, erro: "Client ID e Client Secret da Amazon Creators API nao configurados." };

  const partnerTag = obterPartnerTagAmazon(marcaId, opcoes?.partnerTag);
  if (!partnerTag) return { ok: false, erro: "Tag de associado Amazon (partnerTag) nao configurada." };

  const itemIds = asins.map((a) => a.trim().toUpperCase()).filter((a) => /^[A-Z0-9]{10}$/.test(a)).slice(0, 10);
  if (itemIds.length === 0) return { ok: false, erro: "Nenhum ASIN valido informado." };

  const resp = await chamarCatalogoCreators<{
    itemsResult?: { items?: RawCreatorsItem[] };
  }>(
    "/getItems",
    {
      itemIds,
      partnerTag,
      partnerType: "Associates",
      marketplace: DEFAULT_MARKETPLACE,
      resources: RESOURCES_PADRAO,
    },
    cred
  );

  if (!resp.ok) return resp;
  const rawItems = resp.data.itemsResult?.items || [];
  const itens = rawItems
    .map(normalizarItemAmazonCreators)
    .filter((i): i is AmazonCreatorsItem => Boolean(i));

  return { ok: true, itens };
}

/**
 * Busca ofertas/produtos na Amazon Creators API (Catalog searchItems).
 */
export async function buscarOfertasAmazonCreators(
  keywords: string,
  marcaId?: string | null,
  opcoes?: { partnerTag?: string; limit?: number; minSavingPercent?: number }
): Promise<{ ok: true; itens: AmazonCreatorsItem[] } | { ok: false; erro: string }> {
  const cred = credenciaisAmazonCreators(marcaId);
  if (!cred) return { ok: false, erro: "Client ID e Client Secret da Amazon Creators API nao configurados." };

  const partnerTag = obterPartnerTagAmazon(marcaId, opcoes?.partnerTag);
  if (!partnerTag) return { ok: false, erro: "Tag de associado Amazon (partnerTag) nao configurada." };

  const itemCount = Math.min(10, Math.max(1, opcoes?.limit || 10));
  const payload: Record<string, unknown> = {
    keywords: keywords.trim() || "oferta",
    itemCount,
    partnerTag,
    partnerType: "Associates",
    marketplace: DEFAULT_MARKETPLACE,
    resources: RESOURCES_PADRAO,
  };
  if (opcoes?.minSavingPercent && opcoes.minSavingPercent > 0) {
    payload.minSavingPercent = opcoes.minSavingPercent;
  }

  const resp = await chamarCatalogoCreators<{
    searchResult?: { items?: RawCreatorsItem[] };
  }>("/searchItems", payload, cred);

  if (!resp.ok) return resp;
  const rawItems = resp.data.searchResult?.items || [];
  const itens = rawItems
    .map(normalizarItemAmazonCreators)
    .filter((i): i is AmazonCreatorsItem => Boolean(i));

  return { ok: true, itens };
}

/**
 * Busca metadados oficiais de um produto da Amazon via Creators API (getItems).
 * Usado em scraper-og.ts antes do fallback HTML/Playwright.
 */
export async function buscarMetadadosAmazonCreators(
  urlStr: string,
  marcaId?: string | null
): Promise<MetadadosProduto | null> {
  const asin = extrairAsinAmazon(urlStr);
  if (!asin) return null;
  if (!credenciaisAmazonCreators(marcaId)) return null;

  const r = await buscarItensAmazonCreators([asin], marcaId);
  if (!r.ok || r.itens.length === 0) return null;
  const item = r.itens[0];
  return {
    imagemUrl: item.imagemUrl,
    tituloPagina: item.titulo,
    precoAtual: item.precoAtual,
    precoAntigo: item.precoAntigo,
  };
}
