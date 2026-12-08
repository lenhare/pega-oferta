/**
 * Persistencia da configuracao do Banner de Postagem por marca na tabela `configuracoes`.
 * Cada marca possui seu proprio kit (`marca:<marcaId>:banner_postagem_config`).
 * A marca principal faz fallback para a chave global legada (`banner_postagem_config`)
 * para manter compatibilidade com configuracoes salvas antes do suporte multi-marca.
 */
import { getDb, type Marca } from "./db";
import {
  BANNER_CONFIG_PADRAO,
  validarConfigBanner,
  type BannerConfig,
} from "./banner-tipos";

const CHAVE_GLOBAL = "banner_postagem_config";

export function chaveBannerMarca(marcaId?: string | null): string {
  const id = (marcaId || "").trim();
  return id ? `marca:${id}:${CHAVE_GLOBAL}` : CHAVE_GLOBAL;
}

/** Retorna o ID da marca principal (primeira marca ativa cadastrada), ou null. */
export function obterMarcaPrincipalId(): string | null {
  try {
    const row = getDb()
      .prepare("SELECT id FROM marcas WHERE ativa = 1 ORDER BY criado_em ASC LIMIT 1")
      .get() as { id: string } | undefined;
    return row?.id || null;
  } catch {
    return null;
  }
}

export function ehMarcaPrincipal(marcaId?: string | null): boolean {
  const id = (marcaId || "").trim();
  if (!id) return true;
  const principal = obterMarcaPrincipalId();
  return !principal || principal === id;
}

export function buscarMarcaPorId(marcaId?: string | null): Pick<Marca, "id" | "nome" | "slug"> | null {
  const id = (marcaId || "").trim();
  if (!id) return null;
  try {
    const row = getDb()
      .prepare("SELECT id, nome, slug FROM marcas WHERE id = ?")
      .get(id) as Pick<Marca, "id" | "nome" | "slug"> | undefined;
    return row || null;
  } catch {
    return null;
  }
}

export function temConfigBannerPropria(marcaId?: string | null): boolean {
  const id = (marcaId || "").trim();
  if (!id) return false;
  const row = getDb()
    .prepare("SELECT 1 FROM configuracoes WHERE chave = ?")
    .get(chaveBannerMarca(id));
  return Boolean(row);
}

function parseConfigSalva(valor: string | undefined): BannerConfig | null {
  if (!valor) return null;
  try {
    const r = validarConfigBanner(JSON.parse(valor));
    return "config" in r ? r.config : null;
  } catch {
    return null;
  }
}

export function lerConfigBanner(marcaId?: string | null): BannerConfig {
  const db = getDb();
  const id = (marcaId || "").trim();

  if (id) {
    const rowMarca = db
      .prepare("SELECT valor FROM configuracoes WHERE chave = ?")
      .get(chaveBannerMarca(id)) as { valor: string } | undefined;
    const parsedMarca = parseConfigSalva(rowMarca?.valor);
    if (parsedMarca) return parsedMarca;

    // Somente a marca principal herda a chave global legada; novas marcas comecam limpas.
    if (!ehMarcaPrincipal(id)) {
      return { ...BANNER_CONFIG_PADRAO };
    }
  }

  const rowGlobal = db
    .prepare("SELECT valor FROM configuracoes WHERE chave = ?")
    .get(CHAVE_GLOBAL) as { valor: string } | undefined;
  return parseConfigSalva(rowGlobal?.valor) ?? { ...BANNER_CONFIG_PADRAO };
}

export function salvarConfigBanner(config: BannerConfig, marcaId?: string | null): BannerConfig {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(chaveBannerMarca(marcaId), JSON.stringify(config));
  return config;
}
