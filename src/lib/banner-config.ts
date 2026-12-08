/**
 * Persistencia da configuracao do Banner de Postagem na tabela `configuracoes`.
 */
import { getDb } from "./db";
import {
  BANNER_CONFIG_PADRAO,
  validarConfigBanner,
  type BannerConfig,
} from "./banner-tipos";

const CHAVE_BANNER = "banner_postagem_config";

export function lerConfigBanner(): BannerConfig {
  const row = getDb()
    .prepare("SELECT valor FROM configuracoes WHERE chave = ?")
    .get(CHAVE_BANNER) as { valor: string } | undefined;
  if (!row) return { ...BANNER_CONFIG_PADRAO };
  try {
    const r = validarConfigBanner(JSON.parse(row.valor));
    return "config" in r ? r.config : { ...BANNER_CONFIG_PADRAO };
  } catch {
    return { ...BANNER_CONFIG_PADRAO };
  }
}

export function salvarConfigBanner(config: BannerConfig): BannerConfig {
  getDb()
    .prepare(
      "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
    )
    .run(CHAVE_BANNER, JSON.stringify(config));
  return config;
}
