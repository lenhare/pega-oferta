/**
 * Motor puro de Multitag (sem acesso ao banco) para resolucao hierarquica de tags:
 * 1. Override do Destino / Grupo (mais especifico)
 * 2. Perfil do Contexto (clonagem, conversao, coletor, agendador, vitrine, bio, vip)
 * 3. Tag padrao da Marca (fallback garantido)
 */
const RE_TAG_AMAZON = /^[a-z0-9][a-z0-9-]{1,48}-2[0-9]$/i;

function tagAmazonValida(tag: string): boolean {
  return RE_TAG_AMAZON.test((tag || "").trim());
}

function limparSubId(v: string): string {
  return (v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 40);
}

function etiquetaDoLinkML(link: string): { word: string; tool: string } | null {
  try {
    const u = new URL(link.trim());
    const word = (u.searchParams.get("matt_word") || "").trim();
    const tool = (u.searchParams.get("matt_tool") || "").trim();
    return word && /^\d+$/.test(tool) ? { word, tool } : null;
  } catch {
    return null;
  }
}

export const CONTEXTOS_MULTITAG = [
  "clonagem",
  "conversao",
  "coletor",
  "agendador",
  "vitrine",
  "bio",
  "vip",
] as const;

export type ContextoMultitag = (typeof CONTEXTOS_MULTITAG)[number];

export interface InfoContextoMultitag {
  id: ContextoMultitag;
  nome: string;
  descricao: string;
  exemplo: string;
}

export const METADADOS_CONTEXTOS_MULTITAG: Record<ContextoMultitag, InfoContextoMultitag> = {
  clonagem: {
    id: "clonagem",
    nome: "Clonagem & Espelho",
    descricao: "Ofertas clonadas de grupos do WhatsApp ou canais espelhados do Telegram.",
    exemplo: "seunome-clone-20",
  },
  conversao: {
    id: "conversao",
    nome: "Conversão Manual & Extensão",
    descricao: "Links convertidos pelo Parser, Extensão Chrome ou API /extensao/converter.",
    exemplo: "seunome-conv-20",
  },
  coletor: {
    id: "coletor",
    nome: "Coletor Automático",
    descricao: "Ofertas coletadas automaticamente via RSS e APIs oficiais das lojas.",
    exemplo: "seunome-auto-20",
  },
  agendador: {
    id: "agendador",
    nome: "Agendador",
    descricao: "Postagens programadas disparadas pelo Agendador de campanhas.",
    exemplo: "seunome-agend-20",
  },
  vitrine: {
    id: "vitrine",
    nome: "Vitrine Pública",
    descricao: "Cliques vindos da vitrine web (/vitrine).",
    exemplo: "seunome-site-20",
  },
  bio: {
    id: "bio",
    nome: "Link na Bio",
    descricao: "Cliques vindos da página /bio (Instagram, TikTok, etc.).",
    exemplo: "seunome-bio-20",
  },
  vip: {
    id: "vip",
    nome: "Pedidos VIP & Monitor",
    descricao: "Alertas personalizados do CRM / Pedidos VIP e Monitor de Preço.",
    exemplo: "seunome-vip-20",
  },
};

export function ehContextoMultitag(valor: string | null | undefined): valor is ContextoMultitag {
  return Boolean(valor && (CONTEXTOS_MULTITAG as readonly string[]).includes(valor));
}

export interface PerfilMultitag {
  contexto: ContextoMultitag;
  ativo: boolean;
  amazon_tag: string;
  ml_word: string;
  ml_tool: string;
  shopee_subid: string;
  aliexpress_tracking_id: string;
  awin_clickref: string;
  observacoes: string;
  atualizado_em: string;
}

export interface OverrideDestinoMultitag {
  amazon_tag?: string;
  ml_word?: string;
  ml_tool?: string;
  subid?: string;
  subid_automatico?: boolean;
  aliexpress_tracking_id?: string;
}

export interface TagsMarcaBase {
  amazon_tag: string;
  shopee_id: string;
  mercadolivre_tag: string;
  aliexpress_id: string;
  awin_id: string;
}

export interface TagsResolvidas {
  amazon_tag: string;
  ml_word: string;
  ml_tool: string;
  mercadolivre_tag: string;
  shopee_subid: string;
  aliexpress_tracking_id: string;
  awin_clickref: string;
  origem: {
    amazon: "destino" | "contexto" | "marca" | "nenhuma";
    mercadolivre: "destino" | "contexto" | "marca" | "nenhuma";
    shopee: "destino" | "contexto" | "auto" | "nenhuma";
    aliexpress: "destino" | "contexto" | "marca" | "nenhuma";
    awin: "destino" | "contexto" | "auto" | "nenhuma";
  };
}

export function limparTrackingAliExpress(valor: string): string {
  return (valor || "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 60);
}

export function validarDadosPerfilMultitag(dados: {
  amazon_tag?: string;
  ml_link?: string;
  ml_word?: string;
  ml_tool?: string;
  limpar_ml?: boolean;
  shopee_subid?: string;
  aliexpress_tracking_id?: string;
  awin_clickref?: string;
}): {
  erro: string | null;
  amazon_tag?: string;
  ml_word?: string;
  ml_tool?: string;
  shopee_subid?: string;
  aliexpress_tracking_id?: string;
  awin_clickref?: string;
} {
  let amazon_tag: string | undefined;
  if (dados.amazon_tag !== undefined) {
    amazon_tag = dados.amazon_tag.trim();
    if (amazon_tag && !tagAmazonValida(amazon_tag)) {
      return { erro: "Tag da Amazon inválida. Ela deve terminar em -20 (ex.: seunome-clone-20)." };
    }
  }

  let ml_word: string | undefined;
  let ml_tool: string | undefined;
  if (dados.limpar_ml) {
    ml_word = "";
    ml_tool = "";
  } else if (dados.ml_link?.trim()) {
    const lido = etiquetaDoLinkML(dados.ml_link);
    if (!lido) {
      return {
        erro: "Cole um link longo do Mercado Livre com etiqueta (contendo matt_word= e matt_tool=).",
      };
    }
    ml_word = lido.word;
    ml_tool = lido.tool;
  } else if (dados.ml_word !== undefined || dados.ml_tool !== undefined) {
    const w = (dados.ml_word || "").trim();
    const t = (dados.ml_tool || "").trim();
    if ((w && !t) || (!w && t)) {
      return { erro: "No Mercado Livre, informe matt_word e matt_tool juntos." };
    }
    if (t && !/^\d+$/.test(t)) {
      return { erro: "O matt_tool do Mercado Livre deve conter apenas números." };
    }
    ml_word = w;
    ml_tool = t;
  }

  const shopee_subid =
    dados.shopee_subid !== undefined ? limparSubId(dados.shopee_subid) : undefined;
  const aliexpress_tracking_id =
    dados.aliexpress_tracking_id !== undefined
      ? limparTrackingAliExpress(dados.aliexpress_tracking_id)
      : undefined;
  const awin_clickref =
    dados.awin_clickref !== undefined ? limparSubId(dados.awin_clickref) : undefined;

  return {
    erro: null,
    amazon_tag,
    ml_word,
    ml_tool,
    shopee_subid,
    aliexpress_tracking_id,
    awin_clickref,
  };
}

/**
 * Resolve as tags efetivas combinando:
 * Destino (grupo/canal) > Contexto (clonagem/conversao/...) > Marca (padrao).
 */
export function resolverTagsEfetivas(params: {
  marca?: Partial<TagsMarcaBase> | null;
  contexto?: Partial<PerfilMultitag> | null;
  destino?: OverrideDestinoMultitag | null;
}): TagsResolvidas {
  const ctxAtivo = params.contexto && params.contexto.ativo !== false ? params.contexto : null;
  const dest = params.destino || null;
  const marca = params.marca || null;

  // 1. Amazon
  let amazon_tag = "";
  let origemAmazon: TagsResolvidas["origem"]["amazon"] = "nenhuma";
  if (dest?.amazon_tag && tagAmazonValida(dest.amazon_tag)) {
    amazon_tag = dest.amazon_tag.trim();
    origemAmazon = "destino";
  } else if (ctxAtivo?.amazon_tag && tagAmazonValida(ctxAtivo.amazon_tag)) {
    amazon_tag = ctxAtivo.amazon_tag.trim();
    origemAmazon = "contexto";
  } else if (marca?.amazon_tag?.trim()) {
    amazon_tag = marca.amazon_tag.trim();
    origemAmazon = "marca";
  }

  // 2. Mercado Livre
  let ml_word = "";
  let ml_tool = "";
  let mercadolivre_tag = "";
  let origemMl: TagsResolvidas["origem"]["mercadolivre"] = "nenhuma";
  if (dest?.ml_word && dest?.ml_tool && /^\d+$/.test(dest.ml_tool)) {
    ml_word = dest.ml_word.trim();
    ml_tool = dest.ml_tool.trim();
    mercadolivre_tag = `${ml_word}|${ml_tool}`;
    origemMl = "destino";
  } else if (ctxAtivo?.ml_word && ctxAtivo?.ml_tool && /^\d+$/.test(ctxAtivo.ml_tool)) {
    ml_word = ctxAtivo.ml_word.trim();
    ml_tool = ctxAtivo.ml_tool.trim();
    mercadolivre_tag = `${ml_word}|${ml_tool}`;
    origemMl = "contexto";
  } else if (marca?.mercadolivre_tag?.trim()) {
    mercadolivre_tag = marca.mercadolivre_tag.trim();
    const partes = mercadolivre_tag.split("|");
    if (partes.length === 2 && partes[0].trim() && /^\d+$/.test(partes[1].trim())) {
      ml_word = partes[0].trim();
      ml_tool = partes[1].trim();
    }
    origemMl = "marca";
  }

  // 3. Shopee Sub-ID
  // Se o destino tiver um subid EXPLICITO (subid_automatico === false), ele ganha.
  // Se o destino so tiver o subid automatico, mas o contexto tiver subid configurado, combina ou prioriza contexto.
  let shopee_subid = "";
  let origemShopee: TagsResolvidas["origem"]["shopee"] = "nenhuma";
  const destSubidLimpo = dest?.subid ? limparSubId(dest.subid) : "";
  const ctxSubidLimpo = ctxAtivo?.shopee_subid ? limparSubId(ctxAtivo.shopee_subid) : "";
  if (destSubidLimpo && !dest?.subid_automatico) {
    shopee_subid = destSubidLimpo;
    origemShopee = "destino";
  } else if (ctxSubidLimpo) {
    shopee_subid = ctxSubidLimpo;
    origemShopee = "contexto";
  } else if (destSubidLimpo) {
    shopee_subid = destSubidLimpo;
    origemShopee = "auto";
  }

  // 4. AliExpress Tracking ID
  let aliexpress_tracking_id = "";
  let origemAli: TagsResolvidas["origem"]["aliexpress"] = "nenhuma";
  if (dest?.aliexpress_tracking_id?.trim()) {
    aliexpress_tracking_id = limparTrackingAliExpress(dest.aliexpress_tracking_id);
    origemAli = "destino";
  } else if (ctxAtivo?.aliexpress_tracking_id?.trim()) {
    aliexpress_tracking_id = limparTrackingAliExpress(ctxAtivo.aliexpress_tracking_id);
    origemAli = "contexto";
  } else if (marca?.aliexpress_id?.trim()) {
    aliexpress_tracking_id = marca.aliexpress_id.trim();
    origemAli = "marca";
  }

  // 5. Awin clickref
  let awin_clickref = "";
  let origemAwin: TagsResolvidas["origem"]["awin"] = "nenhuma";
  const ctxAwinLimpo = ctxAtivo?.awin_clickref ? limparSubId(ctxAtivo.awin_clickref) : "";
  if (destSubidLimpo && !dest?.subid_automatico) {
    awin_clickref = destSubidLimpo;
    origemAwin = "destino";
  } else if (ctxAwinLimpo) {
    awin_clickref = ctxAwinLimpo;
    origemAwin = "contexto";
  } else if (destSubidLimpo) {
    awin_clickref = destSubidLimpo;
    origemAwin = "auto";
  }

  return {
    amazon_tag,
    ml_word,
    ml_tool,
    mercadolivre_tag,
    shopee_subid,
    aliexpress_tracking_id,
    awin_clickref,
    origem: {
      amazon: origemAmazon,
      mercadolivre: origemMl,
      shopee: origemShopee,
      aliexpress: origemAli,
      awin: origemAwin,
    },
  };
}

/**
 * Aplica as tags resolvidas em uma copia da marca para passar ao converterLinkAfiliado().
 */
export function aplicarTagsNaMarca<T extends TagsMarcaBase>(
  marca: T,
  tags: TagsResolvidas
): T {
  return {
    ...marca,
    amazon_tag: tags.amazon_tag || marca.amazon_tag,
    mercadolivre_tag: tags.mercadolivre_tag || marca.mercadolivre_tag,
  };
}
