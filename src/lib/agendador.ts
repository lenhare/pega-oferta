import { gerarId, getConfigOperacao, getDb, type Conexao } from "./db";
import {
  deveDispararPostagem,
  formatarMarkdownParaWhatsApp,
  normalizarHoraHHMM,
  parsearDestinos,
  parsearDiasSemana,
  TODOS_DIAS_SEMANA,
  type DestinoPostagem,
  type PostagemAgendada,
} from "./agendador-utils";
import { MSG_MODO_TESTE } from "./disparador";
import { EnderecoBloqueado, fetchConexao } from "./rede-segura";
import { cabecalhosWhatsapp } from "./segredo-interno";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

let tabelaPronta = false;
let rodando = false;

interface PostagemRow {
  id: string;
  titulo: string;
  conteudo: string;
  imagem_url: string;
  imagem_base64: string;
  intervalo_min: number;
  duracao_dias: number | null;
  data_inicio: string;
  destinos_json: string;
  hora_inicio: string;
  hora_fim: string;
  dias_semana: string;
  ativa: number;
  total_envios: number;
  ultimo_envio_em: string | null;
  ultimo_status: string;
  ultimo_erro: string;
  criado_em: string;
  atualizado_em: string;
}

export function getDbAgendador() {
  const db = getDb();
  if (!tabelaPronta) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS postagens_agendadas (
        id TEXT PRIMARY KEY,
        titulo TEXT NOT NULL DEFAULT '',
        conteudo TEXT NOT NULL,
        imagem_url TEXT NOT NULL DEFAULT '',
        imagem_base64 TEXT NOT NULL DEFAULT '',
        intervalo_min INTEGER NOT NULL DEFAULT 60,
        duracao_dias INTEGER,
        data_inicio TEXT NOT NULL,
        destinos_json TEXT NOT NULL DEFAULT '[]',
        hora_inicio TEXT NOT NULL DEFAULT '08:00',
        hora_fim TEXT NOT NULL DEFAULT '22:00',
        dias_semana TEXT NOT NULL DEFAULT '0,1,2,3,4,5,6',
        ativa INTEGER NOT NULL DEFAULT 1,
        total_envios INTEGER NOT NULL DEFAULT 0,
        ultimo_envio_em TEXT,
        ultimo_status TEXT NOT NULL DEFAULT '',
        ultimo_erro TEXT NOT NULL DEFAULT '',
        criado_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
    `);
    tabelaPronta = true;
  }
  return db;
}

function rowParaPostagem(r: PostagemRow): PostagemAgendada {
  return {
    id: r.id,
    titulo: r.titulo || "",
    conteudo: r.conteudo || "",
    imagem_url: r.imagem_url || "",
    imagem_base64: r.imagem_base64 || "",
    intervalo_min: Number(r.intervalo_min) || 60,
    duracao_dias: r.duracao_dias === null || r.duracao_dias === undefined ? null : Number(r.duracao_dias),
    data_inicio: r.data_inicio,
    destinos: parsearDestinos(r.destinos_json),
    hora_inicio: normalizarHoraHHMM(r.hora_inicio, "08:00"),
    hora_fim: normalizarHoraHHMM(r.hora_fim, "22:00"),
    dias_semana: parsearDiasSemana(r.dias_semana),
    ativa: Boolean(r.ativa),
    total_envios: Number(r.total_envios) || 0,
    ultimo_envio_em: r.ultimo_envio_em || null,
    ultimo_status: r.ultimo_status || "",
    ultimo_erro: r.ultimo_erro || "",
    criado_em: r.criado_em,
    atualizado_em: r.atualizado_em,
  };
}

export interface InputPostagemAgendada {
  titulo?: string;
  conteudo?: string;
  imagem_url?: string;
  imagem_base64?: string;
  intervalo_min?: number;
  duracao_dias?: number | null | "";
  data_inicio?: string;
  destinos?: DestinoPostagem[];
  hora_inicio?: string;
  hora_fim?: string;
  dias_semana?: number[] | string;
  ativa?: boolean;
}

export function listarPostagensAgendadas(): Array<
  PostagemAgendada & { resumo_agendamento: string; expirada: boolean }
> {
  const db = getDbAgendador();
  const rows = db
    .prepare("SELECT * FROM postagens_agendadas ORDER BY ativa DESC, criado_em DESC")
    .all() as unknown as PostagemRow[];
  const agora = new Date();
  return rows.map((r) => {
    const post = rowParaPostagem(r);
    const av = deveDispararPostagem(post, agora);
    return {
      ...post,
      resumo_agendamento: av.motivo,
      expirada: av.expirada,
    };
  });
}

export function obterPostagemAgendada(id: string): PostagemAgendada | null {
  const db = getDbAgendador();
  const row = db
    .prepare("SELECT * FROM postagens_agendadas WHERE id = ?")
    .get(id) as unknown as PostagemRow | undefined;
  return row ? rowParaPostagem(row) : null;
}

function normalizarDuracao(v: number | null | "" | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

export function criarPostagemAgendada(input: InputPostagemAgendada): PostagemAgendada {
  const db = getDbAgendador();
  const conteudo = (input.conteudo || "").trim();
  if (!conteudo) throw new Error("Conteúdo do post é obrigatório.");

  const destinos = parsearDestinos(input.destinos);
  if (destinos.length === 0) throw new Error("Selecione pelo menos um destino.");

  const intervaloMin = Math.max(1, Math.min(43_200, Math.floor(Number(input.intervalo_min) || 60)));
  const duracaoDias = normalizarDuracao(input.duracao_dias);
  const agoraIso = new Date().toISOString();
  const dataInicio = (input.data_inicio || "").trim() || agoraIso.slice(0, 16);
  const horaInicio = normalizarHoraHHMM(input.hora_inicio, "08:00");
  const horaFim = normalizarHoraHHMM(input.hora_fim, "22:00");
  const dias = parsearDiasSemana(input.dias_semana);
  const diasFinal = dias.length > 0 ? dias : TODOS_DIAS_SEMANA;
  const ativa = input.ativa === undefined ? 1 : input.ativa ? 1 : 0;

  const id = gerarId("agd");
  db.prepare(
    `INSERT INTO postagens_agendadas (
      id, titulo, conteudo, imagem_url, imagem_base64,
      intervalo_min, duracao_dias, data_inicio, destinos_json,
      hora_inicio, hora_fim, dias_semana, ativa,
      total_envios, ultimo_envio_em, ultimo_status, ultimo_erro, criado_em, atualizado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, '', '', ?, ?)`
  ).run(
    id,
    (input.titulo || "").trim().slice(0, 120),
    conteudo.slice(0, 4096),
    (input.imagem_url || "").trim().slice(0, 1000),
    (input.imagem_base64 || "").trim().slice(0, 4_000_000),
    intervaloMin,
    duracaoDias,
    dataInicio,
    JSON.stringify(destinos),
    horaInicio,
    horaFim,
    diasFinal.join(","),
    ativa,
    agoraIso,
    agoraIso
  );

  return obterPostagemAgendada(id)!;
}

export function atualizarPostagemAgendada(
  id: string,
  input: InputPostagemAgendada
): PostagemAgendada | null {
  const db = getDbAgendador();
  const atual = obterPostagemAgendada(id);
  if (!atual) return null;

  const conteudo = input.conteudo !== undefined ? input.conteudo.trim() : atual.conteudo;
  if (!conteudo) throw new Error("Conteúdo do post é obrigatório.");

  const destinos = input.destinos !== undefined ? parsearDestinos(input.destinos) : atual.destinos;
  if (destinos.length === 0) throw new Error("Selecione pelo menos um destino.");

  const intervaloMin =
    input.intervalo_min !== undefined
      ? Math.max(1, Math.min(43_200, Math.floor(Number(input.intervalo_min) || 60)))
      : atual.intervalo_min;

  const duracaoDias =
    input.duracao_dias !== undefined ? normalizarDuracao(input.duracao_dias) : atual.duracao_dias;

  const dataInicio =
    input.data_inicio !== undefined && input.data_inicio.trim()
      ? input.data_inicio.trim()
      : atual.data_inicio;

  const horaInicio =
    input.hora_inicio !== undefined ? normalizarHoraHHMM(input.hora_inicio, "08:00") : atual.hora_inicio;

  const horaFim =
    input.hora_fim !== undefined ? normalizarHoraHHMM(input.hora_fim, "22:00") : atual.hora_fim;

  const dias =
    input.dias_semana !== undefined ? parsearDiasSemana(input.dias_semana) : atual.dias_semana;
  if (dias.length === 0) throw new Error("Selecione pelo menos um dia da semana ativo.");

  const ativa = input.ativa !== undefined ? (input.ativa ? 1 : 0) : atual.ativa ? 1 : 0;

  db.prepare(
    `UPDATE postagens_agendadas SET
      titulo = ?,
      conteudo = ?,
      imagem_url = ?,
      imagem_base64 = ?,
      intervalo_min = ?,
      duracao_dias = ?,
      data_inicio = ?,
      destinos_json = ?,
      hora_inicio = ?,
      hora_fim = ?,
      dias_semana = ?,
      ativa = ?,
      atualizado_em = ?
    WHERE id = ?`
  ).run(
    input.titulo !== undefined ? input.titulo.trim().slice(0, 120) : atual.titulo,
    conteudo.slice(0, 4096),
    input.imagem_url !== undefined ? input.imagem_url.trim().slice(0, 1000) : atual.imagem_url,
    input.imagem_base64 !== undefined ? input.imagem_base64.trim().slice(0, 4_000_000) : atual.imagem_base64,
    intervaloMin,
    duracaoDias,
    dataInicio,
    JSON.stringify(destinos),
    horaInicio,
    horaFim,
    dias.join(","),
    ativa,
    new Date().toISOString(),
    id
  );

  return obterPostagemAgendada(id);
}

export function excluirPostagemAgendada(id: string): boolean {
  const db = getDbAgendador();
  const r = db.prepare("DELETE FROM postagens_agendadas WHERE id = ?").run(id);
  return Number(r.changes) > 0;
}

function extrairBufferDataUrl(dataUrl: string): { mime: string; buffer: Buffer } | null {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!m) return null;
  try {
    return { mime: m[1], buffer: Buffer.from(m[2], "base64") };
  } catch {
    return null;
  }
}

async function enviarParaConexaoPost(
  conexao: Conexao,
  textoMarkdown: string,
  imagemUrl: string,
  imagemBase64: string
): Promise<{ ok: boolean; detalhe: string }> {
  const textoWa = formatarMarkdownParaWhatsApp(textoMarkdown);
  try {
    if (conexao.tipo === "telegram") {
      if (!conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Token ou Chat ID do Telegram não configurado." };
      }

      const temFotoUrl = Boolean(imagemUrl) && textoMarkdown.length <= 1024;
      const fotoBin = !temFotoUrl && imagemBase64 && textoMarkdown.length <= 1024 ? extrairBufferDataUrl(imagemBase64) : null;

      const enviarTg = async (markdown: boolean) => {
        if (fotoBin) {
          const form = new FormData();
          form.append("chat_id", conexao.destino);
          form.append("caption", textoMarkdown);
          if (markdown) form.append("parse_mode", "Markdown");
          const ext = fotoBin.mime.split("/")[1] || "png";
          form.append("photo", new Blob([new Uint8Array(fotoBin.buffer)], { type: fotoBin.mime }), `post.${ext}`);
          const res = await fetch(`https://api.telegram.org/bot${conexao.token}/sendPhoto`, {
            method: "POST",
            body: form,
            signal: AbortSignal.timeout(15_000),
          });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
          return { ok: Boolean(res.ok && data.ok), detalhe: data.description || `Telegram HTTP ${res.status}` };
        }

        const endpoint = `https://api.telegram.org/bot${conexao.token}/${temFotoUrl ? "sendPhoto" : "sendMessage"}`;
        const body: Record<string, unknown> = temFotoUrl
          ? { chat_id: conexao.destino, photo: imagemUrl, caption: textoMarkdown }
          : { chat_id: conexao.destino, text: textoMarkdown, disable_web_page_preview: false };
        if (markdown) body.parse_mode = "Markdown";
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15_000),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
        return { ok: Boolean(res.ok && data.ok), detalhe: data.description || `Telegram HTTP ${res.status}` };
      };

      let r = await enviarTg(true);
      if (!r.ok && /parse entities/i.test(r.detalhe)) r = await enviarTg(false);
      return r.ok ? { ok: true, detalhe: "Enviado via Telegram." } : { ok: false, detalhe: r.detalhe };
    }

    if (conexao.tipo === "whatsapp_evolution") {
      if (!conexao.endpoint || !conexao.instancia || !conexao.token || !conexao.destino) {
        return { ok: false, detalhe: "Configure URL, instância, apikey e grupo na Evolution API." };
      }
      const base = conexao.endpoint.replace(/\/+$/, "");
      const media = imagemUrl || imagemBase64;
      const url = media
        ? `${base}/message/sendMedia/${encodeURIComponent(conexao.instancia)}`
        : `${base}/message/sendText/${encodeURIComponent(conexao.instancia)}`;
      const res = await fetchConexao(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: conexao.token },
        body: JSON.stringify(
          media
            ? { number: conexao.destino, mediatype: "image", media, caption: textoWa }
            : { number: conexao.destino, text: textoWa }
        ),
      });
      return res.ok
        ? { ok: true, detalhe: "Enviado via Evolution API." }
        : { ok: false, detalhe: `Evolution API HTTP ${res.status}.` };
    }

    if (conexao.tipo === "whatsapp_zapi") {
      if (!conexao.endpoint || !conexao.destino) {
        return { ok: false, detalhe: "Configure a URL da Z-API e o destino." };
      }
      const res = await fetchConexao(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { "Client-Token": conexao.token } : {}),
        },
        body: JSON.stringify({ phone: conexao.destino, message: textoWa }),
      });
      return res.ok
        ? { ok: true, detalhe: "Enviado via Z-API." }
        : { ok: false, detalhe: `Z-API HTTP ${res.status}.` };
    }

    if (conexao.tipo === "whatsapp_baileys") {
      const base = (conexao.endpoint || WA_URL).replace(/\/+$/, "");
      if (!conexao.destino) return { ok: false, detalhe: "Destino Baileys não informado." };
      const res = await fetch(`${base}/enviar`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp(conexao.token) },
        body: JSON.stringify({
          destino: conexao.destino,
          texto: textoWa,
          ...(imagemBase64 ? { imagem_base64: imagemBase64 } : {}),
          ...(imagemUrl ? { imagem_url: imagemUrl } : {}),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      return res.ok
        ? { ok: true, detalhe: "Enviado via WhatsApp QR." }
        : { ok: false, detalhe: `Baileys HTTP ${res.status}.` };
    }

    if (conexao.tipo === "webhook") {
      if (!conexao.endpoint) return { ok: false, detalhe: "URL do webhook não configurada." };
      const res = await fetchConexao(conexao.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(conexao.token ? { Authorization: `Bearer ${conexao.token}` } : {}),
        },
        body: JSON.stringify({
          destino: conexao.destino,
          mensagem: textoMarkdown,
          imagem_url: imagemUrl,
          imagem_base64: imagemBase64,
        }),
      });
      return res.ok
        ? { ok: true, detalhe: "Enviado via Webhook." }
        : { ok: false, detalhe: `Webhook HTTP ${res.status}.` };
    }

    return { ok: false, detalhe: "Tipo de conexão desconhecido." };
  } catch (err) {
    return {
      ok: false,
      detalhe:
        err instanceof EnderecoBloqueado
          ? "Endereço local bloqueado por segurança."
          : err instanceof Error
            ? err.message
            : "Falha ao enviar para conexão.",
    };
  }
}

export interface ResultadoDisparoPostagem {
  ok: boolean;
  simulado?: boolean;
  enviados: number;
  total: number;
  detalhe: string;
  resultados: Array<{ destino: string; ok: boolean; erro?: string }>;
}

export async function dispararPostagemAgendada(
  id: string,
  forcar = false
): Promise<ResultadoDisparoPostagem> {
  const db = getDbAgendador();
  const post = obterPostagemAgendada(id);
  if (!post) {
    return { ok: false, enviados: 0, total: 0, detalhe: "Postagem agendada não encontrada.", resultados: [] };
  }
  if (!forcar) {
    const av = deveDispararPostagem(post);
    if (!av.pode) {
      return { ok: false, enviados: 0, total: post.destinos.length, detalhe: av.motivo, resultados: [] };
    }
  }
  if (post.destinos.length === 0) {
    return { ok: false, enviados: 0, total: 0, detalhe: "Nenhum destino configurado.", resultados: [] };
  }

  const agoraIso = new Date().toISOString();
  const cfg = getConfigOperacao();

  if (cfg.modo_teste) {
    db.prepare(
      `UPDATE postagens_agendadas
       SET total_envios = total_envios + 1, ultimo_envio_em = ?, ultimo_status = 'simulado', ultimo_erro = '', atualizado_em = ?
       WHERE id = ?`
    ).run(agoraIso, agoraIso, post.id);
    return {
      ok: true,
      simulado: true,
      enviados: post.destinos.length,
      total: post.destinos.length,
      detalhe: MSG_MODO_TESTE,
      resultados: post.destinos.map((d) => ({ destino: d.nome, ok: true })),
    };
  }

  const textoWa = formatarMarkdownParaWhatsApp(post.conteudo);
  const resultados: Array<{ destino: string; ok: boolean; erro?: string }> = [];

  for (const d of post.destinos) {
    if (d.tipo === "whatsapp_grupo") {
      try {
        const res = await fetch(`${WA_URL}/enviar`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
          body: JSON.stringify({
            destino: d.id,
            texto: textoWa,
            ...(post.imagem_base64 ? { imagem_base64: post.imagem_base64 } : {}),
            ...(post.imagem_url ? { imagem_url: post.imagem_url } : {}),
          }),
          signal: AbortSignal.timeout(15_000),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
        resultados.push({
          destino: d.nome,
          ok: Boolean(res.ok && data.ok !== false),
          erro: res.ok && data.ok !== false ? undefined : data.erro || `WhatsApp HTTP ${res.status}`,
        });
      } catch (e) {
        resultados.push({
          destino: d.nome,
          ok: false,
          erro: e instanceof Error ? e.message : "Serviço WhatsApp indisponível.",
        });
      }
    } else if (d.tipo === "conexao") {
      const cnx = db
        .prepare("SELECT * FROM conexoes WHERE id = ?")
        .get(d.id) as unknown as Conexao | undefined;
      if (!cnx) {
        resultados.push({ destino: d.nome, ok: false, erro: "Conexão removida." });
      } else {
        const r = await enviarParaConexaoPost(cnx, post.conteudo, post.imagem_url, post.imagem_base64);
        resultados.push({ destino: d.nome, ok: r.ok, erro: r.ok ? undefined : r.detalhe });
      }
    }
  }

  const enviados = resultados.filter((r) => r.ok).length;
  const erros = resultados.filter((r) => !r.ok).map((r) => `${r.destino}: ${r.erro}`);
  const status = enviados > 0 ? "enviado" : "erro";

  db.prepare(
    `UPDATE postagens_agendadas
     SET total_envios = total_envios + ?, ultimo_envio_em = ?, ultimo_status = ?, ultimo_erro = ?, atualizado_em = ?
     WHERE id = ?`
  ).run(enviados > 0 ? 1 : 0, agoraIso, status, erros.join(" | ").slice(0, 500), agoraIso, post.id);

  return {
    ok: enviados > 0,
    enviados,
    total: post.destinos.length,
    detalhe:
      enviados === post.destinos.length
        ? `Postagem enviada para ${enviados} destino(s).`
        : enviados > 0
          ? `Enviada para ${enviados}/${post.destinos.length} destino(s). Falhas: ${erros.join("; ")}`
          : `Falha ao enviar: ${erros.join("; ")}`,
    resultados,
  };
}

/** Tick executado periodicamente no servidor (instrumentation-node.ts). */
export async function rodarAgendadorPostagens(): Promise<{ disparadas: number; expiradas: number }> {
  if (rodando) return { disparadas: 0, expiradas: 0 };
  rodando = true;
  try {
    const db = getDbAgendador();
    const rows = db
      .prepare("SELECT * FROM postagens_agendadas WHERE ativa = 1")
      .all() as unknown as PostagemRow[];

    const agora = new Date();
    let disparadas = 0;
    let expiradas = 0;

    for (const r of rows) {
      const post = rowParaPostagem(r);
      const av = deveDispararPostagem(post, agora);
      if (av.expirada) {
        db.prepare(
          "UPDATE postagens_agendadas SET ativa = 0, ultimo_status = 'encerrada', atualizado_em = ? WHERE id = ?"
        ).run(agora.toISOString(), post.id);
        expiradas++;
        continue;
      }
      if (av.pode) {
        const res = await dispararPostagemAgendada(post.id, true);
        if (res.ok) disparadas++;
      }
    }

    return { disparadas, expiradas };
  } finally {
    rodando = false;
  }
}
