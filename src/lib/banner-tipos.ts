/**
 * Tipos, presets de tema e validacao do Banner de Postagem (1080x1080).
 * Modulo puro (sem acesso ao banco), seguro para importar no client e em testes.
 */

export type TemaBanner =
  | "neon-orange"
  | "radial-indigo"
  | "slate-minimal"
  | "sunset-crimson"
  | "personalizado";

export type OrigemSeloBanner = "marca" | "loja";

export interface BannerConfig {
  /** Se true, gera e envia o banner 1080x1080 nas postagens de ofertas. */
  ativo: boolean;
  /** Tema visual do cabecalho (mesmos presets da extensao + personalizado). */
  tema: TemaBanner;
  /** Cor inicial do gradiente quando tema === "personalizado" (#rrggbb). */
  cor_primaria: string;
  /** Cor final do gradiente quando tema === "personalizado" (#rrggbb). */
  cor_secundaria: string;
  /** Cor de fundo do corpo do banner (#rrggbb, padrao #ffffff). */
  cor_fundo: string;
  /** Exibir selo/logo a esquerda do cabecalho. */
  exibir_selo: boolean;
  /** "marca" = logo/nome da sua marca; "loja" = selo colorido da loja parceira. */
  origem_selo: OrigemSeloBanner;
  /** Texto exibido a esquerda quando origem_selo === "marca" e nao ha logo (vazio = usa nome da vitrine). */
  texto_marca: string;
  /** Logo especifico do banner em data URI (vazio = herda logo da identidade da marca). */
  logo_data_url: string;
  /** Exibir @ da marca a direita do cabecalho. */
  exibir_arroba: boolean;
  /** @ exibido a direita (vazio = herda arroba_marca da identidade da marca). */
  arroba: string;
  /** Exibir selo de desconto (% OFF) no canto superior direito do corpo, quando houver desconto. */
  exibir_desconto: boolean;
}

export const TEMAS_BANNER: Array<{
  id: TemaBanner;
  nome: string;
  descricao: string;
  cores: [string, string];
}> = [
  {
    id: "neon-orange",
    nome: "Neon Orange",
    descricao: "Padrão Pega-Oferta",
    cores: ["#f95c1f", "#c2410c"],
  },
  {
    id: "radial-indigo",
    nome: "Radial Indigo",
    descricao: "Roxo neon",
    cores: ["#7c3aed", "#5b21b6"],
  },
  {
    id: "slate-minimal",
    nome: "Slate Minimal",
    descricao: "Sóbrio escuro",
    cores: ["#334155", "#1e293b"],
  },
  {
    id: "sunset-crimson",
    nome: "Sunset Crimson",
    descricao: "Vermelho vibrante",
    cores: ["#e11d48", "#be123c"],
  },
  {
    id: "personalizado",
    nome: "Personalizado",
    descricao: "Escolha suas cores",
    cores: ["#f95c1f", "#c2410c"],
  },
];

export const SELOS_LOJA_BANNER: Record<
  string,
  { texto: string; bg: string; fg: string }
> = {
  amazon: { texto: "AMAZON", bg: "#ff9900", fg: "#ffffff" },
  mercadolivre: { texto: "MERCADO LIVRE", bg: "#ffe600", fg: "#000000" },
  shopee: { texto: "SHOPEE", bg: "#ee4d2d", fg: "#ffffff" },
  aliexpress: { texto: "ALIEXPRESS", bg: "#e60036", fg: "#ffffff" },
  shein: { texto: "SHEIN", bg: "#000000", fg: "#ffffff" },
  magazineluiza: { texto: "MAGAZINE LUIZA", bg: "#0086ff", fg: "#ffffff" },
  magalu: { texto: "MAGAZINE LUIZA", bg: "#0086ff", fg: "#ffffff" },
  awin: { texto: "AWIN", bg: "#0066cc", fg: "#ffffff" },
  tiktokshop: { texto: "TIKTOK SHOP", bg: "#fe2c55", fg: "#ffffff" },
};

export const BANNER_CONFIG_PADRAO: BannerConfig = {
  ativo: true,
  tema: "neon-orange",
  cor_primaria: "#f95c1f",
  cor_secundaria: "#c2410c",
  cor_fundo: "#ffffff",
  exibir_selo: true,
  origem_selo: "marca",
  texto_marca: "",
  logo_data_url: "",
  exibir_arroba: true,
  arroba: "",
  exibir_desconto: false,
};

const TEMAS_VALIDOS = new Set<TemaBanner>(TEMAS_BANNER.map((t) => t.id));
const LOGO_MAX_BYTES = 800 * 1024;
const RE_HEX = /^#[0-9a-f]{6}$/i;
const RE_LOGO = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

/** Devolve o par de cores [inicio, fim] do gradiente do cabecalho para a configuracao atual. */
export function coresGradienteBanner(config: Pick<BannerConfig, "tema" | "cor_primaria" | "cor_secundaria">): [string, string] {
  if (config.tema === "personalizado") {
    return [
      RE_HEX.test(config.cor_primaria) ? config.cor_primaria : BANNER_CONFIG_PADRAO.cor_primaria,
      RE_HEX.test(config.cor_secundaria) ? config.cor_secundaria : BANNER_CONFIG_PADRAO.cor_secundaria,
    ];
  }
  const preset = TEMAS_BANNER.find((t) => t.id === config.tema);
  return preset ? preset.cores : ["#f95c1f", "#c2410c"];
}

/** Resolve o selo da loja parceira a partir do nome da loja ou URL do produto. */
export function resolverSeloLojaBanner(
  loja?: string | null,
  url?: string | null
): { texto: string; bg: string; fg: string } | null {
  const chave = (loja || "").toLowerCase().trim();
  if (chave && SELOS_LOJA_BANNER[chave]) return SELOS_LOJA_BANNER[chave];

  const u = (url || "").toLowerCase();
  if (u.includes("amazon.com") || u.includes("amzn.to") || /(?:^|:\/\/|www\.|\b)a\.co(?:\/|$|\?|#)/i.test(u)) {
    return SELOS_LOJA_BANNER.amazon;
  }
  if (u.includes("mercadolivre.com") || u.includes("mercadolibre") || u.includes("mlb.link") || u.includes("meli.la")) {
    return SELOS_LOJA_BANNER.mercadolivre;
  }
  if (u.includes("shopee.com") || u.includes("shp.ee") || u.includes("shope.ee")) {
    return SELOS_LOJA_BANNER.shopee;
  }
  if (u.includes("aliexpress.com") || u.includes("s.click.aliexpress.com") || u.includes("aliexpi.com")) {
    return SELOS_LOJA_BANNER.aliexpress;
  }
  if (u.includes("shein.com")) {
    return SELOS_LOJA_BANNER.shein;
  }
  if (u.includes("magazineluiza.com") || u.includes("magazinevoce.com") || u.includes("magalu.me") || u.includes("mgl.li")) {
    return SELOS_LOJA_BANNER.magazineluiza;
  }
  if (u.includes("tiktok.com")) {
    return SELOS_LOJA_BANNER.tiktokshop;
  }
  if (chave && chave !== "outra" && chave !== "unknown") {
    return { texto: chave.toUpperCase().slice(0, 20), bg: "#94a3b8", fg: "#ffffff" };
  }
  return null;
}

/** Valida e normaliza a configuracao vinda da tela ou do banco. */
export function validarConfigBanner(
  bruto: unknown
): { config: BannerConfig } | { erro: string } {
  const b = (bruto && typeof bruto === "object" ? bruto : {}) as Partial<
    Record<keyof BannerConfig, unknown>
  >;

  const bool = (v: unknown, padrao: boolean) =>
    v === undefined ? padrao : v === true || v === "true";

  const texto = (v: unknown, padrao: string, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : padrao;

  const tema = TEMAS_VALIDOS.has(b.tema as TemaBanner)
    ? (b.tema as TemaBanner)
    : BANNER_CONFIG_PADRAO.tema;

  const corPrimaria = texto(b.cor_primaria, BANNER_CONFIG_PADRAO.cor_primaria, 7);
  if (!RE_HEX.test(corPrimaria)) {
    return { erro: "Cor primária inválida. Use o formato #rrggbb." };
  }

  const corSecundaria = texto(b.cor_secundaria, BANNER_CONFIG_PADRAO.cor_secundaria, 7);
  if (!RE_HEX.test(corSecundaria)) {
    return { erro: "Cor secundária inválida. Use o formato #rrggbb." };
  }

  const corFundo = texto(b.cor_fundo, BANNER_CONFIG_PADRAO.cor_fundo, 7);
  if (!RE_HEX.test(corFundo)) {
    return { erro: "Cor de fundo inválida. Use o formato #rrggbb." };
  }

  const logo = texto(b.logo_data_url, "", LOGO_MAX_BYTES * 2);
  if (logo && !RE_LOGO.test(logo)) {
    return { erro: "Logo inválido. Envie PNG, JPG, WebP ou SVG." };
  }
  if (logo) {
    const base64Parte = logo.split(",")[1] || "";
    const bytesEstimados = Math.floor((base64Parte.length * 3) / 4);
    if (bytesEstimados > LOGO_MAX_BYTES) {
      return { erro: "Logo grande demais (máximo 800 KB)." };
    }
  }

  const arrobaLimpo = texto(b.arroba, "", 35).replace(/^@+/, "");
  if (arrobaLimpo && !/^[A-Za-z0-9._-]{1,32}$/.test(arrobaLimpo)) {
    return { erro: "@ da marca inválido. Use letras, números, ponto, traço ou sublinhado." };
  }

  const origemSelo: OrigemSeloBanner = b.origem_selo === "loja" ? "loja" : "marca";

  return {
    config: {
      ativo: bool(b.ativo, BANNER_CONFIG_PADRAO.ativo),
      tema,
      cor_primaria: corPrimaria.toLowerCase(),
      cor_secundaria: corSecundaria.toLowerCase(),
      cor_fundo: corFundo.toLowerCase(),
      exibir_selo: bool(b.exibir_selo, BANNER_CONFIG_PADRAO.exibir_selo),
      origem_selo: origemSelo,
      texto_marca: texto(b.texto_marca, "", 32),
      logo_data_url: logo,
      exibir_arroba: bool(b.exibir_arroba, BANNER_CONFIG_PADRAO.exibir_arroba),
      arroba: arrobaLimpo ? `@${arrobaLimpo}` : "",
      exibir_desconto: bool(b.exibir_desconto, BANNER_CONFIG_PADRAO.exibir_desconto),
    },
  };
}
