import { getDb, type Marca } from "./db";
import { ehLojaOficial } from "./afiliado";
import { extrairUrls, parsearTextoOferta } from "./parser";
import { gerarBannerSeAtivo } from "./banner-postagem";
import { emModoTeste } from "./disparador";
import { cabecalhosWhatsapp } from "./segredo-interno";
import {
  buscarGrupoModerado,
  getConfigModeracao,
  incrementarAvisoParticipante,
  INSTANCIA_MODERADOR,
  listarGruposModerados,
  marcarParticipanteBanido,
  registrarLogModeracao,
} from "./moderacao-db";
import {
  encontrarPalavraProibida,
  formatarMensagemModeracao,
  numeroDoParticipante,
} from "./moderacao-regras";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

function waHeaders() {
  return { "Content-Type": "application/json", ...cabecalhosWhatsapp() };
}

function pausaHumana(minMs: number, maxMs: number): Promise<void> {
  const ms = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
  return new Promise((r) => setTimeout(r, ms));
}

let filaAcoesModerador: Promise<unknown> = Promise.resolve();

/** Serializa acoes no WhatsApp Moderador para evitar rajadas em ataques de spam (raid). */
function enfileirarAcaoModerador<T>(fn: () => Promise<T>): Promise<T> {
  const prox = filaAcoesModerador.then(fn, fn);
  filaAcoesModerador = prox.catch(() => null);
  return prox;
}

async function chamarBaileys(rota: string, body: Record<string, unknown>) {
  const res = await fetch(`${WA_URL}/${rota}`, {
    method: "POST",
    headers: waHeaders(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
  return { ok: res.ok && data.ok !== false, erro: data.erro || (!res.ok ? `HTTP ${res.status}` : "") };
}

/** Sincroniza a lista de grupos moderados ativos com o servico local do WhatsApp. */
export async function sincronizarGruposModeracaoNoBaileys(): Promise<boolean> {
  try {
    const ativos = listarGruposModerados()
      .filter((g) => g.ativo === 1)
      .map((g) => g.jid);
    const r = await chamarBaileys("moderacao", { grupos: ativos });
    return r.ok;
  } catch {
    return false;
  }
}

export interface EventoMensagemModeracao {
  instancia?: string;
  jid: string;
  nome_grupo?: string;
  msg_key: { remoteJid?: string; fromMe?: boolean; id: string; participant?: string };
  participant: string;
  push_name?: string;
  texto: string;
  eh_admin?: boolean;
}

export interface ResultadoModeracao {
  acao: "ignorado" | "aviso" | "banimento" | "link_convertido" | "erro";
  detalhe?: string;
}

/**
 * Processa uma mensagem recebida num grupo moderado pelo WhatsApp Moderador:
 * 1) Se tiver palavra ofensiva da blacklist: apaga a mensagem, registra warning (ban no 3º ou limite configurado).
 * 2) Se tiver link de loja parceira: apaga a mensagem, converte para link afiliado e reposta no template da marca.
 */
export async function processarEventoModeracao(
  evento: EventoMensagemModeracao
): Promise<ResultadoModeracao> {
  const grupo = buscarGrupoModerado(evento.jid);
  if (!grupo || grupo.ativo !== 1) {
    return { acao: "ignorado", detalhe: "Grupo nao esta ativo na moderacao." };
  }

  if (grupo.ignorar_admins === 1 && evento.eh_admin) {
    return { acao: "ignorado", detalhe: "Mensagem de administrador ignorada." };
  }

  const instancia = (evento.instancia || INSTANCIA_MODERADOR).trim() || INSTANCIA_MODERADOR;
  const nomeGrupo = evento.nome_grupo || grupo.nome || evento.jid;
  const participanteJid = evento.participant || evento.msg_key?.participant || "";
  const participanteNum = numeroDoParticipante(participanteJid);
  const participanteLabel = participanteNum ? `@${participanteNum}` : evento.push_name || "Participante";
  const participanteNome = evento.push_name || participanteNum || participanteJid;
  const config = getConfigModeracao();
  const modoTeste = emModoTeste();

  // 1. Filtro de palavras ofensivas (prioridade maxima)
  if (grupo.filtrar_ofensas === 1 && config.blacklist.length > 0) {
    const palavra = encontrarPalavraProibida(evento.texto, config.blacklist);
    if (palavra) {
      if (!modoTeste) {
        const del = await enfileirarAcaoModerador(async () => {
          await pausaHumana(1200, 2500);
          return chamarBaileys("deletar", {
            instancia,
            jid: evento.jid,
            msg_key: evento.msg_key,
          });
        }).catch((e) => ({ ok: false, erro: e instanceof Error ? e.message : "Erro ao deletar" }));
        if (!del.ok) {
          registrarLogModeracao({
            grupo_jid: evento.jid,
            grupo_nome: nomeGrupo,
            participante_jid: participanteJid,
            participante_nome: participanteNome,
            tipo: "erro",
            detalhe: `Falha ao apagar mensagem ofensiva ("${palavra}"): ${del.erro}`,
            texto_original: evento.texto,
          });
        }
      }

      const aviso = incrementarAvisoParticipante({
        grupo_jid: evento.jid,
        participante_jid: participanteJid || participanteNome,
        participante_nome: participanteNome,
        motivo: `Palavra bloqueada: ${palavra}`,
      });

      const atingiuLimite = aviso.total_avisos >= config.limite_avisos;
      const textoAviso = formatarMensagemModeracao(
        atingiuLimite ? config.msg_ban : config.msg_aviso,
        {
          usuario: participanteLabel,
          avisos: aviso.total_avisos,
          limite: config.limite_avisos,
          palavra,
        }
      );

      if (!modoTeste) {
        await enfileirarAcaoModerador(async () => {
          await pausaHumana(1000, 2200);
          return chamarBaileys("enviar", {
            instancia,
            destino: evento.jid,
            texto: textoAviso,
            mentions: participanteJid ? [participanteJid] : [],
          });
        }).catch(() => {});

        if (atingiuLimite && participanteJid) {
          const ban = await enfileirarAcaoModerador(async () => {
            await pausaHumana(1500, 3000);
            return chamarBaileys("remover-participante", {
              instancia,
              jid: evento.jid,
              participant: participanteJid,
            });
          }).catch((e) => ({ ok: false, erro: e instanceof Error ? e.message : "Erro ao remover" }));
          if (ban.ok) {
            marcarParticipanteBanido(aviso.id);
          } else {
            registrarLogModeracao({
              grupo_jid: evento.jid,
              grupo_nome: nomeGrupo,
              participante_jid: participanteJid,
              participante_nome: participanteNome,
              tipo: "erro",
              detalhe: `Aviso ${aviso.total_avisos}/${config.limite_avisos} atingido, mas falhou ao banir: ${ban.erro}`,
              texto_original: evento.texto,
            });
            return { acao: "erro", detalhe: ban.erro };
          }
        }
      } else if (atingiuLimite) {
        marcarParticipanteBanido(aviso.id);
      }

      registrarLogModeracao({
        grupo_jid: evento.jid,
        grupo_nome: nomeGrupo,
        participante_jid: participanteJid,
        participante_nome: participanteNome,
        tipo: atingiuLimite ? "banimento" : "aviso",
        detalhe: atingiuLimite
          ? `Banido ao atingir ${aviso.total_avisos}/${config.limite_avisos} avisos (termo: "${palavra}")${modoTeste ? " [modo teste]" : ""}`
          : `Aviso ${aviso.total_avisos}/${config.limite_avisos} enviado (termo: "${palavra}")${modoTeste ? " [modo teste]" : ""}`,
        texto_original: evento.texto,
      });

      return { acao: atingiuLimite ? "banimento" : "aviso" };
    }
  }

  // 2. Conversao de links de lojas parceiras (apaga original e reposta no template da marca)
  if (grupo.converter_links === 1) {
    const urls = extrairUrls(evento.texto);
    if (urls.length === 0) {
      return { acao: "ignorado", detalhe: "Sem links na mensagem." };
    }

    const db = getDb();
    const marca = (
      grupo.marca_id
        ? db.prepare("SELECT * FROM marcas WHERE id = ?").get(grupo.marca_id)
        : db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
    ) as Marca | undefined;

    if (!marca) {
      return { acao: "erro", detalhe: "Nenhuma marca configurada para conversao de links." };
    }

    const oferta = await parsearTextoOferta(evento.texto, marca);
    const ehParceira = ehLojaOficial(oferta.loja) || (oferta.loja === "awin" && oferta.convertido);
    if (!ehParceira) {
      return { acao: "ignorado", detalhe: "Link nao pertence a loja parceira." };
    }

    if (!oferta.convertido || !oferta.url_afiliado) {
      registrarLogModeracao({
        grupo_jid: evento.jid,
        grupo_nome: nomeGrupo,
        participante_jid: participanteJid,
        participante_nome: participanteNome,
        tipo: "erro",
        detalhe: `Link da loja ${oferta.loja} detectado, mas nao foi possivel converter com a tag da marca "${marca.nome}".`,
        texto_original: evento.texto,
      });
      return { acao: "erro", detalhe: "Link parceiro sem conversao de afiliado." };
    }

    if (!modoTeste) {
      const del = await enfileirarAcaoModerador(async () => {
        await pausaHumana(1200, 2500);
        return chamarBaileys("deletar", {
          instancia,
          jid: evento.jid,
          msg_key: evento.msg_key,
        });
      }).catch((e) => ({ ok: false, erro: e instanceof Error ? e.message : "Erro ao deletar" }));

      if (!del.ok) {
        registrarLogModeracao({
          grupo_jid: evento.jid,
          grupo_nome: nomeGrupo,
          participante_jid: participanteJid,
          participante_nome: participanteNome,
          tipo: "erro",
          detalhe: `Falha ao apagar mensagem com link parceiro (${oferta.loja}): ${del.erro}`,
          texto_original: evento.texto,
        });
        return { acao: "erro", detalhe: del.erro };
      }

      const banner = await gerarBannerSeAtivo({
        titulo: oferta.titulo,
        loja: oferta.loja,
        desconto_pct: oferta.desconto_pct,
        imagem_url: oferta.imagem_url,
        url_original: oferta.url_original,
        url_afiliado: oferta.url_afiliado,
      });

      const envio = await enfileirarAcaoModerador(async () => {
        await pausaHumana(1200, 2400);
        return chamarBaileys("enviar", {
          instancia,
          destino: evento.jid,
          texto: oferta.preview_mensagem,
          ...(banner ? { imagem_base64: banner.dataUrl } : oferta.imagem_url ? { imagem_url: oferta.imagem_url } : {}),
        });
      }).catch((e) => ({ ok: false, erro: e instanceof Error ? e.message : "Erro ao enviar" }));

      if (!envio.ok) {
        registrarLogModeracao({
          grupo_jid: evento.jid,
          grupo_nome: nomeGrupo,
          participante_jid: participanteJid,
          participante_nome: participanteNome,
          tipo: "erro",
          detalhe: `Mensagem apagada, mas falha ao repostar oferta convertida (${oferta.loja}): ${envio.erro}`,
          texto_original: evento.texto,
        });
        return { acao: "erro", detalhe: envio.erro };
      }
    }

    registrarLogModeracao({
      grupo_jid: evento.jid,
      grupo_nome: nomeGrupo,
      participante_jid: participanteJid,
      participante_nome: participanteNome,
      tipo: "link_convertido",
      detalhe: `Link ${oferta.loja} convertido (${marca.nome}) e repostado no template${modoTeste ? " [modo teste]" : ""}: ${oferta.titulo.slice(0, 80)}`,
      texto_original: evento.texto,
    });

    return { acao: "link_convertido" };
  }

  return { acao: "ignorado" };
}
