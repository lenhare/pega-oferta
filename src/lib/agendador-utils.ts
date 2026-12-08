/**
 * Utilitarios puros do Agendador de Postagens:
 * - parsing de dias da semana, horarios de janela, data de inicio e duracao
 * - avaliacao se uma postagem deve ser disparada no instante atual (no fuso configurado)
 * - formatacao de Markdown para WhatsApp
 */

export interface DestinoPostagem {
  tipo: "whatsapp_grupo" | "conexao";
  id: string;
  nome: string;
}

export interface PostagemAgendada {
  id: string;
  titulo: string;
  conteudo: string;
  imagem_url: string;
  imagem_base64: string;
  intervalo_min: number;
  duracao_dias: number | null;
  data_inicio: string; // YYYY-MM-DD ou YYYY-MM-DDTHH:mm ou ISO
  destinos: DestinoPostagem[];
  hora_inicio: string; // HH:MM
  hora_fim: string; // HH:MM
  dias_semana: number[]; // 0=Dom, 1=Seg, ..., 6=Sab
  ativa: boolean;
  total_envios: number;
  ultimo_envio_em: string | null;
  ultimo_status: string;
  ultimo_erro: string;
  criado_em: string;
  atualizado_em: string;
}

export const DIAS_SEMANA_INFO = [
  { id: 0, curto: "Dom", nome: "Domingo" },
  { id: 1, curto: "Seg", nome: "Segunda" },
  { id: 2, curto: "Ter", nome: "Terça" },
  { id: 3, curto: "Qua", nome: "Quarta" },
  { id: 4, curto: "Qui", nome: "Quinta" },
  { id: 5, curto: "Sex", nome: "Sexta" },
  { id: 6, curto: "Sáb", nome: "Sábado" },
] as const;

export const TODOS_DIAS_SEMANA = [0, 1, 2, 3, 4, 5, 6];

export function normalizarHoraHHMM(valor: string | null | undefined, padrao: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec((valor || "").trim());
  if (!m) return padrao;
  const h = Math.max(0, Math.min(23, Number(m[1])));
  const min = Math.max(0, Math.min(59, Number(m[2])));
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function minutosDeHHMM(hhmm: string, padrao: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
  if (!m) return padrao;
  return Math.max(0, Math.min(23, Number(m[1]))) * 60 + Math.max(0, Math.min(59, Number(m[2])));
}

export function parsearDiasSemana(raw: string | number[] | null | undefined): number[] {
  const lista = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw
          .split(/[,\s;]+/)
          .map((x) => Number(x.trim()))
      : [];
  const validos = Array.from(new Set(lista.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort(
    (a, b) => a - b
  );
  return validos;
}

export function parsearDestinos(raw: unknown): DestinoPostagem[] {
  let arr: unknown[] = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      arr = [];
    }
  }
  const vistos = new Set<string>();
  const saida: DestinoPostagem[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const tipo = obj.tipo === "conexao" ? "conexao" : obj.tipo === "whatsapp_grupo" ? "whatsapp_grupo" : null;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const nome = typeof obj.nome === "string" ? obj.nome.trim() : id;
    if (!tipo || !id) continue;
    const chave = `${tipo}:${id}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push({ tipo, id, nome: nome || id });
  }
  return saida;
}

/** Verifica se (horaAtual, minutoAtual) esta dentro da janela [horaInicio, horaFim). Suporta virada de meia-noite. */
export function estaDentroDaJanelaHorario(
  horaInicio: string,
  horaFim: string,
  horaAtual: number,
  minutoAtual: number
): boolean {
  const atual = horaAtual * 60 + minutoAtual;
  const ini = minutosDeHHMM(horaInicio, 0);
  const fim = minutosDeHHMM(horaFim, 23 * 60 + 59);
  if (ini === fim) return true;
  return ini < fim ? atual >= ini && atual <= fim : atual >= ini || atual <= fim;
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

export function relogioLocalNoFuso(
  agora: Date = new Date(),
  fuso: string = process.env.PEGA_FUSO || "America/Sao_Paulo"
): { ano: number; mes: number; dia: number; hora: number; minuto: number; diaSemana: number } {
  try {
    const partes = new Intl.DateTimeFormat("en-US", {
      timeZone: fuso,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(agora);
    const get = (t: string) => partes.find((p) => p.type === t)?.value || "";
    const wd = get("weekday").slice(0, 3).toLowerCase();
    return {
      ano: Number(get("year")) || agora.getFullYear(),
      mes: Number(get("month")) || agora.getMonth() + 1,
      dia: Number(get("day")) || agora.getDate(),
      hora: (Number(get("hour")) || 0) % 24,
      minuto: Number(get("minute")) || 0,
      diaSemana: WEEKDAY_MAP[wd] ?? agora.getDay(),
    };
  } catch {
    return {
      ano: agora.getFullYear(),
      mes: agora.getMonth() + 1,
      dia: agora.getDate(),
      hora: agora.getHours(),
      minuto: agora.getMinutes(),
      diaSemana: agora.getDay(),
    };
  }
}

/**
 * Interpreta `data_inicio` (`YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`, ou ISO completo).
 * Quando nao tem timezone explicito, compara usando a data/hora local no fuso configurado.
 */
function parsearDataInicioMs(dataInicio: string, agora: Date, fuso: string): number {
  const s = (dataInicio || "").trim();
  if (!s) return 0;

  // Se ja tem Z ou offset (+HH:MM / -HH:MM), Date.parse e exato
  if (/(Z|[+-]\d{2}:\d{2})$/i.test(s)) {
    const ts = Date.parse(s);
    return Number.isNaN(ts) ? 0 : ts;
  }

  // Formato local YYYY-MM-DD ou YYYY-MM-DDTHH:mm(:ss)?
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    const localAgora = relogioLocalNoFuso(agora, fuso);
    const utcAgoraLocal = Date.UTC(
      localAgora.ano,
      localAgora.mes - 1,
      localAgora.dia,
      localAgora.hora,
      localAgora.minuto,
      0
    );
    const offsetMs = utcAgoraLocal - agora.getTime();
    const alvoUtc = Date.UTC(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      m[4] ? Number(m[4]) : 0,
      m[5] ? Number(m[5]) : 0,
      m[6] ? Number(m[6]) : 0
    );
    return alvoUtc - offsetMs;
  }

  const ts = Date.parse(s);
  return Number.isNaN(ts) ? 0 : ts;
}

export interface AvaliacaoDisparo {
  pode: boolean;
  motivo: string;
  expirada: boolean;
}

export function deveDispararPostagem(
  post: Pick<
    PostagemAgendada,
    | "ativa"
    | "destinos"
    | "data_inicio"
    | "duracao_dias"
    | "dias_semana"
    | "hora_inicio"
    | "hora_fim"
    | "intervalo_min"
    | "ultimo_envio_em"
  >,
  agora: Date = new Date(),
  fuso: string = process.env.PEGA_FUSO || "America/Sao_Paulo"
): AvaliacaoDisparo {
  if (!post.ativa) {
    return { pode: false, motivo: "Pausada", expirada: false };
  }
  if (!post.destinos || post.destinos.length === 0) {
    return { pode: false, motivo: "Sem destinos selecionados", expirada: false };
  }

  const agoraMs = agora.getTime();
  const inicioMs = parsearDataInicioMs(post.data_inicio, agora, fuso);

  if (inicioMs > 0 && agoraMs < inicioMs) {
    return { pode: false, motivo: "Aguardando data de início", expirada: false };
  }

  if (post.duracao_dias !== null && post.duracao_dias !== undefined && post.duracao_dias > 0 && inicioMs > 0) {
    const fimMs = inicioMs + post.duracao_dias * 86_400_000;
    if (agoraMs > fimMs) {
      return { pode: false, motivo: "Duração encerrada", expirada: true };
    }
  }

  const relogio = relogioLocalNoFuso(agora, fuso);
  if (!post.dias_semana.includes(relogio.diaSemana)) {
    return { pode: false, motivo: "Fora dos dias ativos", expirada: false };
  }

  if (!estaDentroDaJanelaHorario(post.hora_inicio, post.hora_fim, relogio.hora, relogio.minuto)) {
    return { pode: false, motivo: `Fora da janela (${post.hora_inicio}–${post.hora_fim})`, expirada: false };
  }

  const intervaloMin = Math.max(1, Number(post.intervalo_min) || 60);
  if (post.ultimo_envio_em) {
    const ultimoMs = Date.parse(post.ultimo_envio_em);
    if (!Number.isNaN(ultimoMs)) {
      const faltaMs = intervaloMin * 60_000 - (agoraMs - ultimoMs);
      if (faltaMs > 0) {
        const faltaMin = Math.ceil(faltaMs / 60_000);
        return {
          pode: false,
          motivo: faltaMin >= 60 ? `Próximo em ~${Math.ceil(faltaMin / 60)}h` : `Próximo em ~${faltaMin} min`,
          expirada: false,
        };
      }
    }
  }

  return { pode: true, motivo: "Pronta para envio", expirada: false };
}

/**
 * Converte Markdown padrao (**negrito**, ~~tachado~~) para o dialeto do WhatsApp (*negrito*, ~tachado~),
 * preservando *negrito*, _italico_, ~tachado~ e `codigo` ja escritos no estilo WhatsApp.
 */
export function formatarMarkdownParaWhatsApp(conteudo: string): string {
  return (conteudo || "")
    .replace(/\*\*(.+?)\*\*/g, "*$1*")
    .replace(/~~(.+?)~~/g, "~$1~")
    .trim();
}
