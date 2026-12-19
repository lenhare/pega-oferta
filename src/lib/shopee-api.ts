import crypto from "node:crypto";
import { tagValida, type LojaDetectada } from "./afiliado";
import {
  aliexpressApiAtiva,
  amazonCookieAtivo,
  getConfigAfiliadoApis,
  gravarCfgMarca,
  lerCfgMarca,
  mercadoLivreCookieAtivo,
} from "./afiliado-config";
import {
  encurtarAliExpress,
  encurtarAmazonSiteStripe,
  encurtarAwin,
  encurtarMercadoLivre,
} from "./afiliado-apis";
import {
  buscarAdvertiserIdAwin,
  montarDeepLinkAwin,
  parsearMapaAnunciantesAwin,
} from "./awin-utils";
import { getDb } from "./db";
import type { OpcoesFinalizarMultitag } from "./multitag-db";

/**
 * Shopee Affiliate Open API (Brasil) — suporta credenciais por marca (com fallback global).
 * O link que credita com seguranca e o link curto (s.shopee.com.br/...) gerado pela
 * API oficial. Sem AppID/Secret o sistema cai no utm_source=an_<id>.
 * Credenciais: https://affiliate.shopee.com.br → Open API.
 */
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";
const cache = new Map<string, string>();

export function credenciaisShopee(marcaId?: string | null): { appId: string; secret: string } | null {
  const appId = lerCfgMarca("shopee_api_app_id", marcaId, true);
  const secret = lerCfgMarca("shopee_api_secret", marcaId, true);
  return appId && secret ? { appId, secret } : null;
}

/** O que a tela pode ver: nunca devolve a Secret. */
export function statusShopeeApi(marcaId?: string | null): { configurado: boolean; proprio: boolean; app_id: string } {
  const proprioApp = marcaId ? lerCfgMarca("shopee_api_app_id", marcaId, false) : "";
  const proprioSec = marcaId ? lerCfgMarca("shopee_api_secret", marcaId, false) : "";
  return {
    configurado: Boolean(credenciaisShopee(marcaId)),
    proprio: marcaId ? Boolean(proprioApp && proprioSec) : Boolean(credenciaisShopee()),
    app_id: lerCfgMarca("shopee_api_app_id", marcaId, true),
  };
}

export function salvarCredenciaisShopee(appId: string, secret?: string, marcaId?: string | null) {
  gravarCfgMarca("shopee_api_app_id", appId.trim(), marcaId);
  // Secret vazia mantem a atual (a tela nao recebe a Secret de volta)
  if (secret !== undefined && secret.trim()) gravarCfgMarca("shopee_api_secret", secret.trim(), marcaId);
  if (!appId.trim()) gravarCfgMarca("shopee_api_secret", "", marcaId);
  cache.clear();
}

/** Chamada assinada na Open API da Shopee (o mesmo jeito do link curto). */
export async function consultaShopee<T>(
  query: string,
  cred = credenciaisShopee(),
  tempoMs = 15_000
): Promise<{ ok: true; data: T } | { ok: false; erro: string }> {
  if (!cred) return { ok: false, erro: "AppID e Secret da Shopee não configurados." };
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const assinatura = crypto.createHash("sha256").update(`${cred.appId}${timestamp}${payload}${cred.secret}`).digest("hex");
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(tempoMs),
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${cred.appId}, Timestamp=${timestamp}, Signature=${assinatura}`,
      },
      body: payload,
    });
    const d = (await res.json().catch(() => ({}))) as { data?: T; errors?: Array<{ message?: string }> };
    if (d.errors?.length) return { ok: false, erro: d.errors[0].message || "Erro na Shopee." };
    if (!res.ok || !d.data) return { ok: false, erro: `Shopee respondeu ${res.status}.` };
    return { ok: true, data: d.data };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com a Shopee." };
  }
}

/** Sub-ID: so letras e numeros (o mesmo que a Shopee aceita). */
function limparSub(v: string) {
  return v.replace(/[^A-Za-z0-9]/g, "").slice(0, 40);
}

export async function gerarLinkCurtoShopee(
  originUrl: string,
  cred = credenciaisShopee(),
  subIds: string[] = ["pegaoferta"]
): Promise<{ ok: true; link: string } | { ok: false; erro: string }> {
  if (!cred) return { ok: false, erro: "AppID e Secret da Shopee não configurados." };
  const subs = subIds.map(limparSub).filter(Boolean).slice(0, 5);
  const chaveCache = `${cred.appId}|${subs.join(",")}|${originUrl}`;
  const emCache = cache.get(chaveCache);
  if (emCache) return { ok: true, link: emCache };

  const query = `mutation{generateShortLink(input:{originUrl:${JSON.stringify(originUrl)},subIds:${JSON.stringify(subs)}}){shortLink}}`;
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const assinatura = crypto
    .createHash("sha256")
    .update(`${cred.appId}${timestamp}${payload}${cred.secret}`)
    .digest("hex");

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${cred.appId}, Timestamp=${timestamp}, Signature=${assinatura}`,
      },
      body: payload,
    });
    clearTimeout(t);
    const d = (await res.json().catch(() => ({}))) as {
      data?: { generateShortLink?: { shortLink?: string } };
      errors?: Array<{ message?: string }>;
    };
    const link = d.data?.generateShortLink?.shortLink;
    if (link) {
      if (cache.size > 2000) cache.clear();
      cache.set(chaveCache, link);
      return { ok: true, link };
    }
    return { ok: false, erro: d.errors?.[0]?.message || `Shopee respondeu ${res.status}.` };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : "Falha ao falar com a Shopee." };
  }
}

/**
 * Passo final da troca de link (deep links / encurtamento oficial por plataforma e por marca):
 * - Shopee: Open API GraphQL (s.shopee.com.br/...)
 * - Amazon: SiteStripe via cookie de sessao (amzn.to/...)
 * - Mercado Livre: Link Builder via cookie + CSRF + auto-cura Playwright (meli.la / mercadolivre.com/sec/...)
 * - AliExpress: TOP API (s.click.aliexpress.com/e/...)
 * Se a API/cookie nao estiver configurada ou falhar, mantem o link longo com a tag do usuario.
 */
export async function finalizarLinkAfiliado<
  T extends { urlAfiliado: string; loja: LojaDetectada; convertido: boolean },
>(
  conv: T,
  urlProduto: string,
  marcaId?: string | null,
  opcoes?: OpcoesFinalizarMultitag
): Promise<T> {
  const credShp = conv.loja === "shopee" ? credenciaisShopee(marcaId) : null;
  if (conv.loja === "shopee" && credShp) {
    let limpa = urlProduto;
    try {
      const u = new URL(urlProduto);
      for (const p of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "af_siteid", "sp_atk", "xptdk"]) {
        u.searchParams.delete(p);
      }
      limpa = u.toString();
    } catch {
      /* usa como veio */
    }
    const r = await gerarLinkCurtoShopee(limpa, credShp, opcoes?.shopeeSubIds);
    return r.ok ? { ...conv, urlAfiliado: r.link, convertido: true } : conv;
  }

  if (conv.loja === "amazon" && conv.convertido && amazonCookieAtivo(marcaId)) {
    const r = await encurtarAmazonSiteStripe(conv.urlAfiliado, marcaId);
    if (r.ok && r.link !== conv.urlAfiliado) {
      return { ...conv, urlAfiliado: r.link, convertido: true };
    }
    return conv;
  }

  if (conv.loja === "mercadolivre" && mercadoLivreCookieAtivo(marcaId)) {
    let tagFallback = "";
    try {
      tagFallback = new URL(conv.urlAfiliado).searchParams.get("matt_word") || "";
    } catch {
      /* ignora */
    }
    const r = await encurtarMercadoLivre(urlProduto, tagFallback, marcaId);
    if (r.ok && r.link !== urlProduto) {
      return { ...conv, urlAfiliado: r.link, convertido: true };
    }
    return conv;
  }

  if (conv.loja === "aliexpress" && aliexpressApiAtiva(marcaId)) {
    let limpa = urlProduto;
    try {
      const m = urlProduto.match(/\/item\/(\d+)\.html/);
      if (m) {
        limpa = `https://pt.aliexpress.com/item/${m[1]}.html`;
      } else {
        const u = new URL(urlProduto);
        limpa = `${u.origin}${u.pathname}`;
      }
    } catch {
      /* usa como veio */
    }
    const customAli = opcoes?.aliexpressTrackingId
      ? { aliexpress_tracking_id: opcoes.aliexpressTrackingId }
      : undefined;
    const r = await encurtarAliExpress(limpa, marcaId, customAli);
    if (r.ok && r.link !== urlProduto) {
      return { ...conv, urlAfiliado: r.link, convertido: true };
    }
    return conv;
  }

  // Awin: aceita links awin1.com ou dominios configurados no Mapeamento de Anunciantes -> deep link tidd.ly
  if (conv.loja === "awin" || conv.loja === "outra") {
    const publisherRow = (
      marcaId
        ? getDb().prepare("SELECT awin_id FROM marcas WHERE id = ?").get(marcaId)
        : getDb().prepare("SELECT awin_id FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
    ) as { awin_id?: string } | undefined;
    const publisherId = tagValida(publisherRow?.awin_id);

    if (publisherId) {
      const cfg = getConfigAfiliadoApis(marcaId, true);
      const mapa = parsearMapaAnunciantesAwin(cfg.awin_advertiser_map);
      const encontrado =
        buscarAdvertiserIdAwin(conv.urlAfiliado, mapa) ||
        buscarAdvertiserIdAwin(urlProduto, mapa);

      if (encontrado) {
        const clickref = opcoes?.awinClickref || "";
        if (cfg.awin_api_token) {
          const r = await encurtarAwin(
            encontrado.destinationUrl,
            publisherId,
            marcaId,
            undefined,
            encontrado.advertiserId
          );
          if (r.ok) {
            let linkFinal = r.link;
            if (clickref && /awin1\.com/i.test(linkFinal)) {
              try {
                const u = new URL(linkFinal);
                u.searchParams.set("clickref", clickref);
                linkFinal = u.toString();
              } catch {
                /* mantem */
              }
            }
            return { ...conv, loja: "awin" as LojaDetectada, urlAfiliado: linkFinal, convertido: true };
          }
        }
        let deepLink = montarDeepLinkAwin(publisherId, encontrado.advertiserId, encontrado.destinationUrl);
        if (clickref) {
          try {
            const u = new URL(deepLink);
            u.searchParams.set("clickref", clickref);
            deepLink = u.toString();
          } catch {
            /* mantem */
          }
        }
        return {
          ...conv,
          loja: "awin" as LojaDetectada,
          urlAfiliado: deepLink,
          convertido: true,
        };
      }
    }
  }

  return conv;
}
