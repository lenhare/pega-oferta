export const PLATAFORMAS_JOGOS = [
  "Nintendo Switch",
  "PlayStation 5",
  "PlayStation 4",
  "Xbox Series X|S",
  "Xbox One",
  "PC",
  "Retrô / Portátil",
] as const;

export type PlataformaJogo = (typeof PLATAFORMAS_JOGOS)[number] | string;

export type TipoAnuncioJogo = "venda" | "troca" | "ambos";
export type EstadoConservacaoJogo = "lacrado" | "seminovo" | "usado_otimo" | "usado_marcas";
export type MidiaJogo = "fisica" | "digital";
export type EntregaJogo = "correios" | "maos" | "ambos" | "combinar";
export type StatusAnuncioJogo = "pendente" | "aprovado" | "rejeitado" | "vendido" | "pausado";
export type NivelPatrocinioJogo = "" | "destaque" | "super_destaque";
export type AcaoInteracaoJogo = "like" | "pass" | "superlike" | "contato";

export const LABEL_TIPO_ANUNCIO: Record<TipoAnuncioJogo, string> = {
  venda: "Venda",
  troca: "Troca",
  ambos: "Venda ou Troca",
};

export const LABEL_ESTADO_JOGO: Record<EstadoConservacaoJogo, string> = {
  lacrado: "Lacrado",
  seminovo: "Seminovo",
  usado_otimo: "Usado (ótimo estado)",
  usado_marcas: "Usado (marcas de uso)",
};

export const LABEL_MIDIA_JOGO: Record<MidiaJogo, string> = {
  fisica: "Mídia Física",
  digital: "Mídia Digital",
};

export const LABEL_ENTREGA_JOGO: Record<EntregaJogo, string> = {
  correios: "Envio / Correios",
  maos: "Retirada em mãos",
  ambos: "Envio ou em mãos",
  combinar: "A combinar",
};

export const LABEL_STATUS_ANUNCIO: Record<StatusAnuncioJogo, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  rejeitado: "Rejeitado",
  vendido: "Vendido / Trocado",
  pausado: "Pausado",
};

export function normalizarWhatsappJogo(valor: string): string {
  const digitos = (valor || "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.length >= 10 && digitos.length <= 11 && !digitos.startsWith("55")) {
    return `55${digitos}`;
  }
  return digitos;
}

export function formatarWhatsappJogo(valor: string): string {
  const d = normalizarWhatsappJogo(valor);
  if (!d) return "";
  if (d.startsWith("55") && d.length >= 12) {
    const ddd = d.slice(2, 4);
    const resto = d.slice(4);
    return `+55 (${ddd}) ${resto.slice(0, -4)}-${resto.slice(-4)}`;
  }
  return `+${d}`;
}

export function formatarPrecoJogo(valor: number): string {
  if (!Number.isFinite(valor) || valor <= 0) return "A combinar";
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function dataHojeIso(ref: Date = new Date()): string {
  const ano = ref.getFullYear();
  const mes = String(ref.getMonth() + 1).padStart(2, "0");
  const dia = String(ref.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function somarDiasIso(dias: number, ref: Date = new Date()): string {
  const alvo = new Date(ref.getTime());
  alvo.setDate(alvo.getDate() + Math.max(1, Math.round(dias)));
  return dataHojeIso(alvo);
}

export function patrocinioEstaAtivo(
  anuncio: { patrocinado: number; patrocinio_ate?: string | null },
  hojeIso: string = dataHojeIso()
): boolean {
  if (!anuncio.patrocinado) return false;
  const ate = (anuncio.patrocinio_ate || "").trim().slice(0, 10);
  if (!ate) return true;
  return ate >= hojeIso;
}

export function diasRestantesPatrocinio(
  patrocinioAte?: string | null,
  hojeIso: string = dataHojeIso()
): number | null {
  const ate = (patrocinioAte || "").trim().slice(0, 10);
  if (!ate || !/^\d{4}-\d{2}-\d{2}$/.test(ate)) return null;
  const d1 = new Date(`${hojeIso}T00:00:00Z`).getTime();
  const d2 = new Date(`${ate}T00:00:00Z`).getTime();
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
}

export interface DeckAnuncioMin {
  id: string;
  patrocinado: number;
  patrocinio_nivel?: string | null;
  patrocinio_ate?: string | null;
  prioridade?: number;
  criado_em: string;
  atualizado_em?: string;
}

/**
 * Monta o baralho do Tinder de Jogos:
 * - Anúncios patrocinados ativos têm prioridade e são intercalados no deck
 *   (1 no topo + 1 a cada `frequenciaPatrocinado` orgânicos).
 * - Patrocinados expirados caem automaticamente para a fila orgânica.
 */
export function montarDeckJogos<T extends DeckAnuncioMin>(
  anuncios: T[],
  frequenciaPatrocinado = 3,
  hojeIso: string = dataHojeIso()
): T[] {
  const freq = Math.max(1, Math.min(20, Math.round(frequenciaPatrocinado || 3)));
  const patrocinados: T[] = [];
  const organicos: T[] = [];

  for (const item of anuncios) {
    if (patrocinioEstaAtivo(item, hojeIso)) {
      patrocinados.push(item);
    } else {
      organicos.push(item);
    }
  }

  patrocinados.sort((a, b) => {
    const pesoA = a.patrocinio_nivel === "super_destaque" ? 2 : 1;
    const pesoB = b.patrocinio_nivel === "super_destaque" ? 2 : 1;
    if (pesoB !== pesoA) return pesoB - pesoA;
    const prioDiff = (b.prioridade || 0) - (a.prioridade || 0);
    if (prioDiff !== 0) return prioDiff;
    return (b.atualizado_em || b.criado_em).localeCompare(a.atualizado_em || a.criado_em);
  });

  organicos.sort((a, b) => b.criado_em.localeCompare(a.criado_em));

  if (patrocinados.length === 0) return organicos;
  if (organicos.length === 0) return patrocinados;

  const resultado: T[] = [];
  let idxPat = 0;
  let idxOrg = 0;

  // Abre o baralho com um patrocinado em destaque
  resultado.push(patrocinados[idxPat++]);

  let contagemOrganicos = 0;
  while (idxOrg < organicos.length) {
    resultado.push(organicos[idxOrg++]);
    contagemOrganicos++;
    if (contagemOrganicos >= freq && idxPat < patrocinados.length) {
      resultado.push(patrocinados[idxPat++]);
      contagemOrganicos = 0;
    }
  }

  while (idxPat < patrocinados.length) {
    resultado.push(patrocinados[idxPat++]);
  }

  return resultado;
}

export function montarLinkWhatsappMatch(anuncio: {
  titulo: string;
  plataforma: string;
  tipo: string;
  preco: number;
  vendedor_whatsapp: string;
  vendedor_nome?: string;
}): string {
  const numero = normalizarWhatsappJogo(anuncio.vendedor_whatsapp);
  if (!numero) return "";
  const acao =
    anuncio.tipo === "troca"
      ? "propor uma troca"
      : anuncio.tipo === "venda"
        ? `comprar${anuncio.preco > 0 ? ` (${formatarPrecoJogo(anuncio.preco)})` : ""}`
        : `comprar ou trocar${anuncio.preco > 0 ? ` (${formatarPrecoJogo(anuncio.preco)})` : ""}`;
  const saudacao = anuncio.vendedor_nome ? `Olá ${anuncio.vendedor_nome}!` : "Olá!";
  const texto = `${saudacao} Dei Match no seu anúncio de "${anuncio.titulo}" (${anuncio.plataforma}) no Match de Jogos e tenho interesse em ${acao}. Ainda está disponível?`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

export function montarLinkWhatsappPatrocinio(
  whatsappComercial: string,
  titulo: string,
  plataforma: string
): string {
  const numero = normalizarWhatsappJogo(whatsappComercial);
  if (!numero) return "";
  const texto = `Olá! Acabei de cadastrar o jogo "${titulo}" (${plataforma}) no Match de Jogos e quero patrocinar para ficar em destaque no topo!`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

export function corPlataforma(plataforma: string): {
  bg: string;
  fg: string;
  gradiente: string;
} {
  const p = (plataforma || "").toLowerCase();
  if (p.includes("nintendo") || p.includes("switch")) {
    return {
      bg: "rgba(230, 0, 18, 0.14)",
      fg: "#dc2626",
      gradiente: "linear-gradient(135deg, #991b1b 0%, #dc2626 55%, #f97316 100%)",
    };
  }
  if (p.includes("playstation") || p.includes("ps5") || p.includes("ps4")) {
    return {
      bg: "rgba(37, 99, 235, 0.14)",
      fg: "#2563eb",
      gradiente: "linear-gradient(135deg, #1e3a8a 0%, #2563eb 55%, #38bdf8 100%)",
    };
  }
  if (p.includes("xbox")) {
    return {
      bg: "rgba(22, 163, 74, 0.14)",
      fg: "#16a34a",
      gradiente: "linear-gradient(135deg, #14532d 0%, #16a34a 55%, #4ade80 100%)",
    };
  }
  if (p.includes("pc")) {
    return {
      bg: "rgba(124, 58, 237, 0.14)",
      fg: "#7c3aed",
      gradiente: "linear-gradient(135deg, #3b0764 0%, #7c3aed 55%, #c084fc 100%)",
    };
  }
  return {
    bg: "rgba(180, 83, 9, 0.14)",
    fg: "#b45309",
    gradiente: "linear-gradient(135deg, #451a03 0%, #b45309 55%, #f59e0b 100%)",
  };
}
