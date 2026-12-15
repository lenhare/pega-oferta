/**
 * Utilitarios puros do modulo Familia Nintendo Switch Online (NSO).
 * Sem dependencias de SQLite/Next para testes unitarios rapidos.
 */

export const MAX_MEMBROS_NSO = 8;
export const PLANO_NSO_PADRAO = "NSO + Pacote Adicional (Anual)";
export const VALOR_NSO_PADRAO = 421.99;

/**
 * Normaliza telefone brasileiro para somente digitos com DDI 55 (ex.: 5511999998888).
 */
export function normalizarWhatsappNso(valor: string): string {
  const digitos = (valor || "").replace(/\D/g, "");
  if (!digitos) return "";
  if (digitos.startsWith("55") && digitos.length >= 12) return digitos;
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return digitos;
}

export function jidWhatsappDeNumero(whatsapp: string): string {
  const trimmed = (whatsapp || "").trim();
  if (!trimmed) return "";
  if (trimmed.includes("@")) return trimmed;
  const digitos = normalizarWhatsappNso(trimmed);
  return digitos ? `${digitos}@s.whatsapp.net` : "";
}

export function formatarWhatsappBr(whatsapp: string): string {
  const d = normalizarWhatsappNso(whatsapp);
  if (d.startsWith("55") && d.length === 13) {
    return `(${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
  }
  if (d.startsWith("55") && d.length === 12) {
    return `(${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`;
  }
  return d || whatsapp;
}

export function calcularCotaPix(valorTotal: number, vagas = MAX_MEMBROS_NSO): number {
  const total = Number(valorTotal) || 0;
  const qtd = Math.max(1, Math.round(vagas));
  if (total <= 0) return 0;
  return Math.ceil((total / qtd) * 100) / 100;
}

export function formatarReaisNso(valor: number): string {
  const n = Number(valor) || 0;
  return `R$ ${n.toFixed(2).replace(".", ",")}`;
}

export function diasParaVencimento(dataVencimentoIso?: string | null, agoraMs = Date.now()): number | null {
  if (!dataVencimentoIso || !dataVencimentoIso.trim()) return null;
  const alvo = Date.parse(
    dataVencimentoIso.length === 10 ? `${dataVencimentoIso}T23:59:59-03:00` : dataVencimentoIso
  );
  if (Number.isNaN(alvo)) return null;
  return Math.ceil((alvo - agoraMs) / (24 * 3600 * 1000));
}

export function estaEmJanelaRenovacao(dataVencimentoIso?: string | null, diasAlerta = 30, agoraMs = Date.now()): boolean {
  const dias = diasParaVencimento(dataVencimentoIso, agoraMs);
  return dias !== null && dias <= diasAlerta;
}

export function formatarDataBr(iso?: string | null): string {
  if (!iso) return "—";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function montarMensagemCobrancaPix(dados: {
  nomeMembro?: string;
  nomeFamilia: string;
  plano: string;
  valorCota: number;
  admNome: string;
  admPixChave: string;
  admPixNome?: string;
}): string {
  const saudacao = dados.nomeMembro ? `Olá, ${dados.nomeMembro}! ` : "Pessoal! ";
  return [
    `🎮 *Família Nintendo Switch Online — ${dados.nomeFamilia}*`,
    "",
    `${saudacao}Sua vaga no plano *${dados.plano}* está confirmada!`,
    `💰 *Valor da cota (dividido por 8):* ${formatarReaisNso(dados.valorCota)}`,
    `🔑 *Chave Pix do ADM (${dados.admNome}):* \`${dados.admPixChave || "(definir chave)"}\``,
    dados.admPixNome ? `👤 *Titular Pix:* ${dados.admPixNome}` : "",
    "",
    "Assim que fizer o Pix, envie o comprovante por aqui para marcarmos como pago. Valeu!",
  ]
    .filter(Boolean)
    .join("\n");
}

export function montarMensagemEmailsParaAdm(dados: {
  admNome: string;
  nomeFamilia: string;
  plano: string;
  emails: Array<{ nome: string; email: string }>;
}): string {
  const lista = dados.emails
    .map((m, idx) => `${idx + 1}. ${m.nome}: ${m.email || "(sem e-mail)"}`)
    .join("\n");
  return [
    `👑 *Lista de e-mails — ${dados.nomeFamilia}*`,
    "",
    `Olá, ${dados.admNome}! Seguem os e-mails dos membros para adicionar no grupo família (${dados.plano}) em accounts.nintendo.com:`,
    "",
    lista || "(Nenhum membro com e-mail cadastrado)",
    "",
    "Assim que enviar os convites, avise por aqui para liberarmos os envios do Pix!",
  ].join("\n");
}

export function montarMensagemRenovacaoD30(dados: {
  nomeMembro?: string;
  nomeFamilia: string;
  dataVencimento: string;
  valorCota: number;
}): string {
  const saudacao = dados.nomeMembro ? `Olá, ${dados.nomeMembro}! ` : "Pessoal! ";
  return [
    `🔔 *Aviso de Renovação (D-30) — ${dados.nomeFamilia}*`,
    "",
    `${saudacao}A assinatura da nossa família Nintendo Switch Online vence em *${formatarDataBr(dados.dataVencimento)}*.`,
    `💰 Valor estimado da cota: *${formatarReaisNso(dados.valorCota)}*`,
    "",
    "Responda por favor:",
    "✅ *VOU RENOVAR* (manter minha vaga)",
    "❌ *VOU SAIR* (liberar vaga para a fila de espera)",
    "",
    "Precisamos fechar a lista com antecedência para não interromper o plano!",
  ].join("\n");
}
