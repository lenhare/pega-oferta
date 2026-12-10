/**
 * Regras puras da Gerencia de Grupos (blacklist de palavras ofensivas e formatacao de avisos).
 * Sem dependencias externas para poder ser testado direto com `npm test`.
 */

export const MSG_AVISO_PADRAO =
  "⚠️ {{usuario}}, sua mensagem foi removida por conter conteúdo não permitido neste grupo.\nAviso *{{avisos}}/{{limite}}* — ao atingir {{limite}} avisos você será removido automaticamente.";

export const MSG_BAN_PADRAO =
  "🚫 {{usuario}} atingiu o limite de *{{limite}}/{{limite}}* avisos por linguagem inadequada e foi removido do grupo.";

/** Remove acentos, converte para minusculas e normaliza espacos. */
export function normalizarTextoModeracao(texto: string): string {
  return (texto || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Limpa, deduplica e ordena lista de palavras/expressoes proibidas. */
export function normalizarBlacklist(palavras: string[]): string[] {
  const vistas = new Map<string, string>();
  for (const bruta of palavras || []) {
    const limpa = String(bruta || "").replace(/\s+/g, " ").trim();
    if (!limpa || limpa.length < 2) continue;
    const chave = normalizarTextoModeracao(limpa);
    if (!chave || vistas.has(chave)) continue;
    vistas.set(chave, limpa);
  }
  return Array.from(vistas.values());
}

function escaparRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Verifica se o texto contem alguma palavra/expressao da blacklist.
 * Usa fronteiras de palavra para evitar falsos positivos (ex.: "puta" nao casa com "computador"),
 * ignorando acentos e caixa (maiusculas/minusculas).
 */
export function encontrarPalavraProibida(texto: string, blacklist: string[]): string | null {
  const normTexto = normalizarTextoModeracao(texto);
  if (!normTexto || !blacklist?.length) return null;

  for (const original of blacklist) {
    const termo = normalizarTextoModeracao(original);
    if (!termo || termo.length < 2) continue;
    const padrao = new RegExp(`(?:^|[^a-z0-9])${escaparRegex(termo)}(?:$|[^a-z0-9])`, "i");
    if (padrao.test(normTexto)) {
      return original;
    }
  }
  return null;
}

/** Formata template de aviso ou banimento substituindo {{usuario}}, {{avisos}}, {{limite}} e {{palavra}}. */
export function formatarMensagemModeracao(
  template: string,
  vars: { usuario: string; avisos: number; limite: number; palavra?: string }
): string {
  return (template || "")
    .replaceAll("{{usuario}}", vars.usuario)
    .replaceAll("{{avisos}}", String(vars.avisos))
    .replaceAll("{{limite}}", String(vars.limite))
    .replaceAll("{{palavra}}", vars.palavra || "")
    .trim();
}

/** Extrai o numero limpo de um JID de participante (ex.: "5511999998888:1@s.whatsapp.net" -> "5511999998888"). */
export function numeroDoParticipante(jid: string): string {
  return (jid || "").split(":")[0]!.split("@")[0]!.replace(/\D/g, "");
}
