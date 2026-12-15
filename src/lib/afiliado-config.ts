import { getDb } from "./db";
import { parsearMapaAnunciantesAwin } from "./awin-utils";

/**
 * Configuracoes de cookies, APIs de afiliados e Playwright salvas na tabela `configuracoes`.
 * Credenciais de loja podem ser isoladas por marca (`marca:<marcaId>:<chave>`) com fallback
 * automatico para a chave global (`<chave>`), permitindo multiplas contas de afiliado no mesmo painel.
 */

export interface ConfigAfiliadoApis {
  amazon_cookie: string;
  amazon_user_agent: string;
  amazon_creators_client_id: string;
  amazon_creators_client_secret: string;
  mercado_livre_cookie: string;
  mercado_livre_csrf: string;
  mercado_livre_tag: string;
  mercado_livre_user_agent: string;
  aliexpress_app_key: string;
  aliexpress_app_secret: string;
  aliexpress_tracking_id: string;
  awin_api_token: string;
  awin_advertiser_map: string;
  playwright_url: string;
  browser_user_agent: string;
  auto_cookie_refresh_enabled: boolean;
}

export interface CookieHealthStatus {
  valid: boolean;
  error: string | null;
  lastChecked: number;
  lastRefreshed?: number;
}

const CHAVES_POR_MARCA = new Set<string>([
  "amazon_cookie",
  "amazon_user_agent",
  "amazon_creators_client_id",
  "amazon_creators_client_secret",
  "mercado_livre_cookie",
  "mercado_livre_csrf",
  "mercado_livre_tag",
  "mercado_livre_user_agent",
  "aliexpress_app_key",
  "aliexpress_app_secret",
  "aliexpress_tracking_id",
  "shopee_api_app_id",
  "shopee_api_secret",
  "awin_api_token",
  "awin_advertiser_map",
]);

const g = globalThis as typeof globalThis & {
  __pegaCookieStatusMap?: Record<string, CookieHealthStatus>;
};

function statusKey(platform: "amazon" | "mercadolivre", marcaId?: string | null): string {
  const escopo = (marcaId || "").trim() || "global";
  return `${escopo}:${platform}`;
}

function lerStatusPersistido(k: string): CookieHealthStatus | null {
  try {
    const raw = lerCfg(`cookie_status:${k}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieHealthStatus>;
    if (typeof parsed.valid !== "boolean") return null;
    return {
      valid: parsed.valid,
      error: typeof parsed.error === "string" ? parsed.error : null,
      lastChecked: Number(parsed.lastChecked) || 0,
      lastRefreshed: typeof parsed.lastRefreshed === "number" ? parsed.lastRefreshed : undefined,
    };
  } catch {
    return null;
  }
}

export function getCookieStatus(marcaId?: string | null): Record<"amazon" | "mercadolivre", CookieHealthStatus> {
  if (!g.__pegaCookieStatusMap) g.__pegaCookieStatusMap = {};
  const map = g.__pegaCookieStatusMap;
  const kAmz = statusKey("amazon", marcaId);
  const kMl = statusKey("mercadolivre", marcaId);
  if (!map[kAmz]) {
    const salvo = lerStatusPersistido(kAmz);
    if (salvo) map[kAmz] = salvo;
  }
  if (!map[kMl]) {
    const salvo = lerStatusPersistido(kMl);
    if (salvo) map[kMl] = salvo;
  }
  return {
    amazon: map[kAmz] || { valid: true, error: null, lastChecked: 0 },
    mercadolivre: map[kMl] || { valid: true, error: null, lastChecked: 0 },
  };
}

export function markCookieStatus(
  platform: "amazon" | "mercadolivre",
  valid: boolean,
  error: string | null = null,
  refreshed = false,
  marcaId?: string | null
) {
  if (!g.__pegaCookieStatusMap) g.__pegaCookieStatusMap = {};
  const k = statusKey(platform, marcaId);
  const prev = g.__pegaCookieStatusMap[k] || lerStatusPersistido(k);
  const novo: CookieHealthStatus = {
    valid,
    error,
    lastChecked: Date.now(),
    lastRefreshed: refreshed ? Date.now() : prev?.lastRefreshed,
  };
  g.__pegaCookieStatusMap[k] = novo;
  try {
    gravarCfg(`cookie_status:${k}`, JSON.stringify(novo));
  } catch {
    /* ignora se DB indisponivel */
  }
}

export interface AlertaIntegracao {
  plataforma: "amazon" | "mercadolivre";
  marcaNome: string;
  erro: string;
}

/**
 * Retorna alertas de cookies/sessoes expirados (persistidos no SQLite) para exibir no topo do painel.
 */
export function listarAlertasIntegracoes(): AlertaIntegracao[] {
  const alertas: AlertaIntegracao[] = [];
  const marcas = listarIdsMarcas();
  const escopos: Array<{ id: string | null; nome: string }> =
    marcas.length > 0 ? marcas.map((m) => ({ id: m.id, nome: m.nome })) : [{ id: null, nome: "Principal" }];

  for (const escopo of escopos) {
    const cfg = getConfigAfiliadoApis(escopo.id, true);
    const st = getCookieStatus(escopo.id);
    if (cfg.amazon_cookie && st.amazon.valid === false) {
      alertas.push({
        plataforma: "amazon",
        marcaNome: escopo.nome,
        erro: st.amazon.error || "Cookie do Amazon SiteStripe expirado.",
      });
    }
    if (cfg.mercado_livre_cookie && st.mercadolivre.valid === false) {
      alertas.push({
        plataforma: "mercadolivre",
        marcaNome: escopo.nome,
        erro: st.mercadolivre.error || "Cookie do Mercado Livre Link Builder expirado.",
      });
    }
  }
  return alertas;
}

export function chaveMarca(chave: string, marcaId?: string | null): string {
  const m = (marcaId || "").trim();
  if (m && CHAVES_POR_MARCA.has(chave)) return `marca:${m}:${chave}`;
  return chave;
}

export function lerCfg(chave: string): string {
  const row = getDb().prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return (row?.valor || "").trim();
}

/**
 * Le uma configuracao da marca (com fallback opcional para a configuracao global).
 */
export function lerCfgMarca(chave: string, marcaId?: string | null, usarFallbackGlobal = true): string {
  const m = (marcaId || "").trim();
  if (m && CHAVES_POR_MARCA.has(chave)) {
    const proprio = lerCfg(`marca:${m}:${chave}`);
    if (proprio) return proprio;
    if (!usarFallbackGlobal) return "";
  }
  return lerCfg(chave);
}

export function gravarCfg(chave: string, valor: string) {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(chave, valor);
}

export function gravarCfgMarca(chave: string, valor: string, marcaId?: string | null) {
  gravarCfg(chaveMarca(chave, marcaId), valor);
}

export function getConfigAfiliadoApis(marcaId?: string | null, usarFallbackGlobal = true): ConfigAfiliadoApis {
  const autoRefreshRaw = lerCfg("auto_cookie_refresh_enabled");
  return {
    amazon_cookie: lerCfgMarca("amazon_cookie", marcaId, usarFallbackGlobal),
    amazon_user_agent: lerCfgMarca("amazon_user_agent", marcaId, usarFallbackGlobal),
    amazon_creators_client_id:
      lerCfgMarca("amazon_creators_client_id", marcaId, usarFallbackGlobal) ||
      (usarFallbackGlobal ? (process.env.AMAZON_CREATORS_CLIENT_ID || "").trim() : ""),
    amazon_creators_client_secret:
      lerCfgMarca("amazon_creators_client_secret", marcaId, usarFallbackGlobal) ||
      (usarFallbackGlobal ? (process.env.AMAZON_CREATORS_CLIENT_SECRET || "").trim() : ""),
    mercado_livre_cookie: lerCfgMarca("mercado_livre_cookie", marcaId, usarFallbackGlobal),
    mercado_livre_csrf: lerCfgMarca("mercado_livre_csrf", marcaId, usarFallbackGlobal),
    mercado_livre_tag: lerCfgMarca("mercado_livre_tag", marcaId, usarFallbackGlobal),
    mercado_livre_user_agent: lerCfgMarca("mercado_livre_user_agent", marcaId, usarFallbackGlobal),
    aliexpress_app_key: lerCfgMarca("aliexpress_app_key", marcaId, usarFallbackGlobal),
    aliexpress_app_secret: lerCfgMarca("aliexpress_app_secret", marcaId, usarFallbackGlobal),
    aliexpress_tracking_id: lerCfgMarca("aliexpress_tracking_id", marcaId, usarFallbackGlobal),
    awin_api_token:
      lerCfgMarca("awin_api_token", marcaId, usarFallbackGlobal) ||
      (usarFallbackGlobal ? (process.env.AWIN_API_TOKEN || "").trim() : ""),
    awin_advertiser_map: lerCfgMarca("awin_advertiser_map", marcaId, usarFallbackGlobal),
    playwright_url: lerCfg("playwright_url"),
    browser_user_agent: lerCfg("browser_user_agent"),
    auto_cookie_refresh_enabled: autoRefreshRaw !== "0" && autoRefreshRaw !== "false",
  };
}

export function salvarConfigAfiliadoApis(updates: Partial<ConfigAfiliadoApis>, marcaId?: string | null) {
  const mapa: Array<[keyof ConfigAfiliadoApis, string]> = [
    ["amazon_cookie", "amazon_cookie"],
    ["amazon_user_agent", "amazon_user_agent"],
    ["amazon_creators_client_id", "amazon_creators_client_id"],
    ["amazon_creators_client_secret", "amazon_creators_client_secret"],
    ["mercado_livre_cookie", "mercado_livre_cookie"],
    ["mercado_livre_csrf", "mercado_livre_csrf"],
    ["mercado_livre_tag", "mercado_livre_tag"],
    ["mercado_livre_user_agent", "mercado_livre_user_agent"],
    ["aliexpress_app_key", "aliexpress_app_key"],
    ["aliexpress_app_secret", "aliexpress_app_secret"],
    ["aliexpress_tracking_id", "aliexpress_tracking_id"],
    ["awin_api_token", "awin_api_token"],
    ["awin_advertiser_map", "awin_advertiser_map"],
    ["playwright_url", "playwright_url"],
    ["browser_user_agent", "browser_user_agent"],
  ];

  for (const [campo, chave] of mapa) {
    if (updates[campo] !== undefined) {
      gravarCfgMarca(chave, String(updates[campo] ?? "").trim(), marcaId);
    }
  }
  if (updates.auto_cookie_refresh_enabled !== undefined) {
    gravarCfg("auto_cookie_refresh_enabled", updates.auto_cookie_refresh_enabled ? "1" : "0");
  }
}

export function amazonCookieAtivo(marcaId?: string | null): boolean {
  return Boolean(lerCfgMarca("amazon_cookie", marcaId, true));
}

export function amazonCreatorsApiAtiva(marcaId?: string | null): boolean {
  const cfg = getConfigAfiliadoApis(marcaId, true);
  return Boolean(cfg.amazon_creators_client_id && cfg.amazon_creators_client_secret);
}

export function mercadoLivreCookieAtivo(marcaId?: string | null): boolean {
  return Boolean(lerCfgMarca("mercado_livre_cookie", marcaId, true));
}

export function aliexpressApiAtiva(marcaId?: string | null): boolean {
  return Boolean(
    lerCfgMarca("aliexpress_app_key", marcaId, true) &&
      lerCfgMarca("aliexpress_app_secret", marcaId, true) &&
      lerCfgMarca("aliexpress_tracking_id", marcaId, true)
  );
}

export function awinApiAtiva(marcaId?: string | null): boolean {
  return Boolean(lerCfgMarca("awin_api_token", marcaId, true) || (process.env.AWIN_API_TOKEN || "").trim());
}

/** Lista todas as marcas existentes para o keep-alive do Playwright renovar cada conta separadamente. */
export function listarIdsMarcas(): Array<{ id: string; nome: string }> {
  try {
    return getDb().prepare("SELECT id, nome FROM marcas ORDER BY criado_em ASC").all() as Array<{
      id: string;
      nome: string;
    }>;
  } catch {
    return [];
  }
}

/**
 * Retorna o mapa de anunciantes Awin (dominio -> advertiserId).
 * Quando marcaId e informado, usa o mapa da marca (com fallback global).
 * Sem marcaId, consolida todos os mapas configurados no banco (global + marcas).
 */
export function obterMapaAnunciantesAwinConsolidado(marcaId?: string | null): Record<string, number> {
  try {
    if (marcaId) {
      const cfg = getConfigAfiliadoApis(marcaId, true);
      return parsearMapaAnunciantesAwin(cfg.awin_advertiser_map);
    }
    const db = getDb();
    const rows = db
      .prepare(
        "SELECT valor FROM configuracoes WHERE chave = 'awin_advertiser_map' OR chave LIKE 'marca:%:awin_advertiser_map'"
      )
      .all() as Array<{ valor: string }>;
    const consolidado: Record<string, number> = {};
    for (const r of rows) {
      Object.assign(consolidado, parsearMapaAnunciantesAwin(r.valor));
    }
    return consolidado;
  } catch {
    return {};
  }
}

export function statusIntegracoesAfiliados(marcaId?: string | null) {
  const cfg = getConfigAfiliadoApis(marcaId, true);
  const cfgPropria = marcaId ? getConfigAfiliadoApis(marcaId, false) : cfg;
  const cookieStatus = getCookieStatus(marcaId);

  return {
    marca_id: (marcaId || "").trim() || null,
    amazon: {
      configurado: Boolean(cfg.amazon_cookie),
      proprio: Boolean(cfgPropria.amazon_cookie),
      user_agent: cfg.amazon_user_agent,
      status: cookieStatus.amazon,
      creators_api: {
        configurado: Boolean(cfg.amazon_creators_client_id && cfg.amazon_creators_client_secret),
        proprio: Boolean(cfgPropria.amazon_creators_client_id && cfgPropria.amazon_creators_client_secret),
        client_id: cfg.amazon_creators_client_id,
      },
    },
    mercadolivre: {
      configurado: Boolean(cfg.mercado_livre_cookie),
      proprio: Boolean(cfgPropria.mercado_livre_cookie),
      tag: cfg.mercado_livre_tag,
      tem_csrf: Boolean(cfg.mercado_livre_csrf),
      user_agent: cfg.mercado_livre_user_agent,
      status: cookieStatus.mercadolivre,
    },
    aliexpress: {
      configurado: Boolean(cfg.aliexpress_app_key && cfg.aliexpress_app_secret && cfg.aliexpress_tracking_id),
      proprio: Boolean(cfgPropria.aliexpress_app_key && cfgPropria.aliexpress_app_secret && cfgPropria.aliexpress_tracking_id),
      app_key: cfg.aliexpress_app_key,
      tracking_id: cfg.aliexpress_tracking_id,
    },
    awin: {
      configurado: Boolean(cfg.awin_api_token),
      proprio: Boolean(cfgPropria.awin_api_token),
      tem_token: Boolean(cfg.awin_api_token),
      advertiser_map: cfg.awin_advertiser_map,
      total_anunciantes: Object.keys(parsearMapaAnunciantesAwin(cfg.awin_advertiser_map)).length,
    },
    playwright: {
      url: cfg.playwright_url,
      env_url: (
        process.env.PLAYWRIGHT_DRIVER_URL ||
        process.env.PLAYWRIGHT_WS_ENDPOINT ||
        process.env.PLAYWRIGHT_SERVER_URL ||
        ""
      ).trim(),
      auto_cookie_refresh_enabled: cfg.auto_cookie_refresh_enabled,
      browser_user_agent: cfg.browser_user_agent,
    },
  };
}
