import { gerarId, getDb, type Conexao, type Marca } from "./db";
import { parsearTextoOferta } from "./parser";
import { ehLojaOficial, ehPaginaDeProduto } from "./afiliado";
import { jaExisteRecente, passaNosFiltros, reservarDedup } from "./coletor";
import { registrarCupomAutomatico } from "./scraper-og";
import { registrarPrecoHistorico } from "./db-v3";
import { getDbGrupos, triarTodos } from "./grupos";
import { classificarNichos, NICHOS_POR_ID } from "./nichos";
import { extrairTextoDeMensagemTelegram, normalizarChatIdTelegram, type TelegramBotMessageLike } from "./telegram-bot-parser";

const CHAVE_TOKEN = "telegram_espelho_bot_token";
const CHAVE_USERNAME = "telegram_espelho_bot_username";
const CHAVE_NOME = "telegram_espelho_bot_nome";
const CHAVE_FONTE = "telegram_espelho_bot_fonte"; // "dedicado" | "conexao:<id>"
const CHAVE_OFFSET = "telegram_espelho_offset";
const CHAVE_ERRO = "telegram_espelho_ultimo_erro";

export interface GrupoBotTelegram {
  chat_id: string;
  titulo: string;
  tipo: "group" | "supergroup" | "channel";
  username: string;
  nicho: string;
  espelhando: number;
  total_coletadas: number;
  ultimo_visto: string;
  criado_em: string;
}

export interface StatusBotTelegram {
  configurado: boolean;
  username: string | null;
  nome: string | null;
  fonte_token: "dedicado" | "conexao" | null;
  erro: string | null;
}

export interface ResultadoSyncBotTelegram {
  ok: boolean;
  lidas: number;
  novas: number;
  duplicadas: number;
  filtradas: number;
  grupos_descobertos: number;
  erro?: string;
}

interface TelegramChatApi {
  id: number;
  type: string;
  title?: string;
  username?: string;
}

interface TelegramUpdateApi {
  update_id: number;
  message?: TelegramBotMessageLike & { chat?: TelegramChatApi };
  channel_post?: TelegramBotMessageLike & { chat?: TelegramChatApi };
  my_chat_member?: {
    chat?: TelegramChatApi;
    new_chat_member?: { status?: string };
  };
}

function garantirTabelaTelegramBot() {
  const db = getDbGrupos();
  db.exec(`
    CREATE TABLE IF NOT EXISTS telegram_bot_grupos (
      chat_id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'group',
      username TEXT NOT NULL DEFAULT '',
      nicho TEXT NOT NULL DEFAULT '',
      espelhando INTEGER NOT NULL DEFAULT 0,
      total_coletadas INTEGER NOT NULL DEFAULT 0,
      ultimo_visto TEXT NOT NULL,
      criado_em TEXT NOT NULL
    );
  `);
  const cols = (db.prepare("PRAGMA table_info(telegram_bot_grupos)").all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!cols.includes("nicho")) {
    db.exec("ALTER TABLE telegram_bot_grupos ADD COLUMN nicho TEXT NOT NULL DEFAULT ''");
  }
  return db;
}

function normalizarNichoTelegram(nicho?: string | null): string {
  const limpo = (nicho || "").trim();
  if (!limpo) return "";
  return limpo
    .split(",")
    .map((x) => x.trim())
    .filter((x) => NICHOS_POR_ID.has(x))
    .join(",");
}

function lerCfg(chave: string): string {
  const db = getDb();
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as { valor: string } | undefined;
  return row?.valor || "";
}

function gravarCfg(chave: string, valor: string) {
  const db = getDb();
  db.prepare(
    "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
  ).run(chave, valor);
}

function apagarCfg(chave: string) {
  const db = getDb();
  db.prepare("DELETE FROM configuracoes WHERE chave = ?").run(chave);
}

function obterTokenBotAtual(): { token: string; fonte: "dedicado" | "conexao" | null } {
  const dedicado = lerCfg(CHAVE_TOKEN).trim();
  if (dedicado) return { token: dedicado, fonte: "dedicado" };

  const fonteRef = lerCfg(CHAVE_FONTE).trim();
  if (fonteRef.startsWith("conexao:")) {
    const cnxId = fonteRef.slice("conexao:".length);
    const db = getDb();
    const cnx = db.prepare("SELECT token FROM conexoes WHERE id = ? AND tipo = 'telegram'").get(cnxId) as
      | { token: string }
      | undefined;
    if (cnx?.token?.trim()) {
      return { token: cnx.token.trim(), fonte: "conexao" };
    }
  }
  return { token: "", fonte: null };
}

export function obterStatusBotTelegram(): StatusBotTelegram {
  const { token, fonte } = obterTokenBotAtual();
  if (!token) {
    return { configurado: false, username: null, nome: null, fonte_token: null, erro: null };
  }
  return {
    configurado: true,
    username: lerCfg(CHAVE_USERNAME) || null,
    nome: lerCfg(CHAVE_NOME) || null,
    fonte_token: fonte,
    erro: lerCfg(CHAVE_ERRO) || null,
  };
}

export function listarConexoesTelegramDisponiveis(): Array<{ id: string; nome: string; ultimo_status: string }> {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, nome, ultimo_status FROM conexoes WHERE tipo = 'telegram' AND token != '' ORDER BY criado_em ASC")
    .all() as unknown as Array<Pick<Conexao, "id" | "nome" | "ultimo_status">>;
  return rows;
}

export function listarGruposBotTelegram(): GrupoBotTelegram[] {
  const db = garantirTabelaTelegramBot();
  return db
    .prepare("SELECT * FROM telegram_bot_grupos ORDER BY espelhando DESC, ultimo_visto DESC")
    .all() as unknown as GrupoBotTelegram[];
}

export async function salvarBotTelegram(opcoes: {
  token?: string;
  usarConexaoId?: string;
  limpar?: boolean;
}): Promise<{ ok: boolean; status: StatusBotTelegram; erro?: string }> {
  if (opcoes.limpar) {
    apagarCfg(CHAVE_TOKEN);
    apagarCfg(CHAVE_USERNAME);
    apagarCfg(CHAVE_NOME);
    apagarCfg(CHAVE_FONTE);
    apagarCfg(CHAVE_OFFSET);
    apagarCfg(CHAVE_ERRO);
    return { ok: true, status: obterStatusBotTelegram() };
  }

  let token = (opcoes.token || "").trim();
  let fonte = "dedicado";

  if (!token && opcoes.usarConexaoId) {
    const db = getDb();
    const cnx = db
      .prepare("SELECT id, token FROM conexoes WHERE id = ? AND tipo = 'telegram'")
      .get(opcoes.usarConexaoId) as { id: string; token: string } | undefined;
    if (!cnx || !cnx.token?.trim()) {
      return { ok: false, status: obterStatusBotTelegram(), erro: "Conexão do Telegram sem token salvo." };
    }
    token = cnx.token.trim();
    fonte = `conexao:${cnx.id}`;
  }

  if (!token) {
    return { ok: false, status: obterStatusBotTelegram(), erro: "Informe o token do Bot gerado pelo @BotFather." };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getMe`, {
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: { username?: string; first_name?: string };
      description?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        status: obterStatusBotTelegram(),
        erro: data.description || "Token inválido. Confira o token no @BotFather.",
      };
    }

    if (fonte === "dedicado") {
      gravarCfg(CHAVE_TOKEN, token);
      gravarCfg(CHAVE_FONTE, "dedicado");
    } else {
      apagarCfg(CHAVE_TOKEN);
      gravarCfg(CHAVE_FONTE, fonte);
    }
    gravarCfg(CHAVE_USERNAME, data.result?.username || "");
    gravarCfg(CHAVE_NOME, data.result?.first_name || "Bot Telegram");
    apagarCfg(CHAVE_ERRO);

    return { ok: true, status: obterStatusBotTelegram() };
  } catch (err) {
    return {
      ok: false,
      status: obterStatusBotTelegram(),
      erro: err instanceof Error ? err.message : "Erro ao validar o Bot no Telegram.",
    };
  }
}

export async function adicionarGrupoBotPorChatId(
  chatIdBruto: string,
  nichoBruto?: string
): Promise<{ ok: boolean; grupo?: GrupoBotTelegram; erro?: string }> {
  const { token } = obterTokenBotAtual();
  if (!token) {
    return { ok: false, erro: "Conecte primeiro um Bot do Telegram." };
  }

  const normalizado = normalizarChatIdTelegram(chatIdBruto);
  if (!normalizado) {
    return { ok: false, erro: "Informe um Chat ID válido (ex: -1001234567890) ou @nome_do_grupo." };
  }

  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/getChat?chat_id=${encodeURIComponent(normalizado)}`,
      { signal: AbortSignal.timeout(10_000) }
    );
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: TelegramChatApi;
      description?: string;
    };
    if (!res.ok || !data.ok || !data.result) {
      return {
        ok: false,
        erro:
          data.description ||
          "Não foi possível acessar esse grupo/canal. Verifique se o bot já foi adicionado lá.",
      };
    }

    const chat = data.result;
    if (chat.type !== "group" && chat.type !== "supergroup" && chat.type !== "channel") {
      return { ok: false, erro: "Esse ID não pertence a um grupo ou canal do Telegram." };
    }

    const db = garantirTabelaTelegramBot();
    const agora = new Date().toISOString();
    const chatId = String(chat.id);
    const titulo = (chat.title || chat.username || chatId).slice(0, 120);
    const username = chat.username || "";
    const nicho = normalizarNichoTelegram(nichoBruto);

    db.prepare(`
      INSERT INTO telegram_bot_grupos (chat_id, titulo, tipo, username, nicho, espelhando, total_coletadas, ultimo_visto, criado_em)
      VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)
      ON CONFLICT(chat_id) DO UPDATE SET
        titulo = excluded.titulo,
        tipo = excluded.tipo,
        username = excluded.username,
        nicho = CASE WHEN excluded.nicho != '' THEN excluded.nicho ELSE telegram_bot_grupos.nicho END,
        espelhando = 1,
        ultimo_visto = excluded.ultimo_visto
    `).run(chatId, titulo, chat.type, username, nicho, agora, agora);

    const grupo = db
      .prepare("SELECT * FROM telegram_bot_grupos WHERE chat_id = ?")
      .get(chatId) as unknown as GrupoBotTelegram;
    return { ok: true, grupo };
  } catch (err) {
    return {
      ok: false,
      erro: err instanceof Error ? err.message : "Erro ao consultar o grupo no Telegram.",
    };
  }
}

export function alternarGrupoBotTelegram(chatId: string, espelhando: boolean): GrupoBotTelegram | null {
  const db = garantirTabelaTelegramBot();
  db.prepare("UPDATE telegram_bot_grupos SET espelhando = ? WHERE chat_id = ?").run(espelhando ? 1 : 0, chatId);
  return (
    (db.prepare("SELECT * FROM telegram_bot_grupos WHERE chat_id = ?").get(chatId) as unknown as GrupoBotTelegram) ||
    null
  );
}

export function atualizarNichoGrupoBotTelegram(chatId: string, nichoBruto: string): GrupoBotTelegram | null {
  const db = garantirTabelaTelegramBot();
  const nicho = normalizarNichoTelegram(nichoBruto);
  const atual = db
    .prepare("SELECT * FROM telegram_bot_grupos WHERE chat_id = ?")
    .get(chatId) as unknown as GrupoBotTelegram | undefined;
  if (!atual) return null;

  db.prepare("UPDATE telegram_bot_grupos SET nicho = ? WHERE chat_id = ?").run(nicho, chatId);

  // Atualiza retroativamente ofertas ja coletadas desse grupo/canal
  if (nicho && atual.titulo) {
    const nichosExtra = nicho.split(",").filter(Boolean);
    const ofertasGrupo = db
      .prepare("SELECT id, titulo, nichos FROM ofertas WHERE fonte_id IS NULL AND origem_label = ? LIMIT 1000")
      .all(atual.titulo) as Array<{ id: string; titulo: string; nichos: string | null }>;
    const upd = db.prepare("UPDATE ofertas SET nichos = ? WHERE id = ?");
    for (const o of ofertasGrupo) {
      const conjunto = new Set(
        (o.nichos || "").split(",").map((x) => x.trim()).filter(Boolean)
      );
      if (conjunto.size === 0) {
        for (const auto of classificarNichos(o.titulo)) conjunto.add(auto);
      }
      for (const n of nichosExtra) conjunto.add(n);
      upd.run(Array.from(conjunto).join(","), o.id);
    }
    try {
      triarTodos();
    } catch {
      /* proximo ciclo */
    }
  }

  return (
    (db.prepare("SELECT * FROM telegram_bot_grupos WHERE chat_id = ?").get(chatId) as unknown as GrupoBotTelegram) ||
    null
  );
}

export function removerGrupoBotTelegram(chatId: string) {
  const db = garantirTabelaTelegramBot();
  db.prepare("DELETE FROM telegram_bot_grupos WHERE chat_id = ?").run(chatId);
}

let syncEmAndamento = false;
let ultimoSyncMs = 0;
const INTERVALO_MINIMO_SYNC_MS = 10_000;

export function temGrupoBotEspelhadoAtivo(): boolean {
  const { token } = obterTokenBotAtual();
  if (!token) return false;
  const db = garantirTabelaTelegramBot();
  const row = db
    .prepare("SELECT 1 FROM telegram_bot_grupos WHERE espelhando = 1 LIMIT 1")
    .get();
  return Boolean(row);
}

/**
 * Consulta `getUpdates` no Bot do Telegram, descobre grupos/canais onde o bot está
 * e importa ofertas dos grupos marcados como `espelhando = 1`.
 */
export async function sincronizarBotTelegram(opcoes?: { forcar?: boolean }): Promise<ResultadoSyncBotTelegram> {
  const res: ResultadoSyncBotTelegram = {
    ok: true,
    lidas: 0,
    novas: 0,
    duplicadas: 0,
    filtradas: 0,
    grupos_descobertos: 0,
  };

  const { token } = obterTokenBotAtual();
  if (!token) return res;

  const agoraMs = Date.now();
  if (syncEmAndamento) return res;
  if (!opcoes?.forcar && agoraMs - ultimoSyncMs < INTERVALO_MINIMO_SYNC_MS) return res;

  syncEmAndamento = true;
  ultimoSyncMs = agoraMs;

  try {
    const db = garantirTabelaTelegramBot();
    const offsetAtual = Number(lerCfg(CHAVE_OFFSET)) || 0;
    const params = new URLSearchParams({
      timeout: "0",
      limit: "100",
      allowed_updates: JSON.stringify(["message", "channel_post", "my_chat_member"]),
    });
    if (offsetAtual > 0) params.set("offset", String(offsetAtual));

    const resp = await fetch(`https://api.telegram.org/bot${token}/getUpdates?${params.toString()}`, {
      signal: AbortSignal.timeout(12_000),
    });
    const payload = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: TelegramUpdateApi[];
      description?: string;
    };

    if (!resp.ok || !payload.ok) {
      const erroMsg =
        resp.status === 409
          ? "Este bot está com webhook ativo em outro sistema. Use um bot exclusivo para espelhamento ou remova o webhook."
          : payload.description || `Telegram Bot API retornou HTTP ${resp.status}.`;
      gravarCfg(CHAVE_ERRO, erroMsg);
      return { ...res, ok: false, erro: erroMsg };
    }

    apagarCfg(CHAVE_ERRO);
    const updates = Array.isArray(payload.result) ? payload.result : [];
    if (updates.length === 0) return res;

    const marca = db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as unknown as
      | Marca
      | undefined;

    const agoraIso = new Date().toISOString();
    const upsertGrupo = db.prepare(`
      INSERT INTO telegram_bot_grupos (chat_id, titulo, tipo, username, espelhando, total_coletadas, ultimo_visto, criado_em)
      VALUES (?, ?, ?, ?, 0, 0, ?, ?)
      ON CONFLICT(chat_id) DO UPDATE SET
        titulo = excluded.titulo,
        tipo = excluded.tipo,
        username = excluded.username,
        ultimo_visto = excluded.ultimo_visto
    `);
    const insertOferta = db.prepare(`
      INSERT INTO ofertas (
        id, marca_id, fonte_id, titulo, loja, preco, preco_antigo, desconto_pct,
        cupom, url_original, url_afiliado, imagem_url, hash_dedup, status,
        cliques, exemplo, origem_label, texto_original, nichos, criado_em, enviada_em
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', 0, 0, ?, ?, ?, ?, NULL)
    `);
    const incGrupo = db.prepare(
      "UPDATE telegram_bot_grupos SET total_coletadas = total_coletadas + 1, ultimo_visto = ? WHERE chat_id = ?"
    );

    const gruposExistentes = new Set(
      (db.prepare("SELECT chat_id FROM telegram_bot_grupos").all() as Array<{ chat_id: string }>).map(
        (r) => r.chat_id
      )
    );
    const espelhadosMap = new Map(
      (
        db
          .prepare("SELECT chat_id, titulo, COALESCE(nicho, '') AS nicho FROM telegram_bot_grupos WHERE espelhando = 1")
          .all() as Array<{ chat_id: string; titulo: string; nicho: string }>
      ).map((r) => [r.chat_id, { titulo: r.titulo, nicho: r.nicho }])
    );

    let maxUpdateId = offsetAtual - 1;

    for (const upd of updates) {
      if (typeof upd.update_id === "number" && upd.update_id > maxUpdateId) {
        maxUpdateId = upd.update_id;
      }

      const chat = upd.message?.chat || upd.channel_post?.chat || upd.my_chat_member?.chat;
      if (chat && (chat.type === "group" || chat.type === "supergroup" || chat.type === "channel")) {
        const chatId = String(chat.id);
        const titulo = (chat.title || chat.username || chatId).slice(0, 120);
        const username = chat.username || "";
        upsertGrupo.run(chatId, titulo, chat.type, username, agoraIso, agoraIso);
        if (!gruposExistentes.has(chatId)) {
          gruposExistentes.add(chatId);
          res.grupos_descobertos++;
        }
        if (espelhadosMap.has(chatId)) {
          const prev = espelhadosMap.get(chatId)!;
          espelhadosMap.set(chatId, { ...prev, titulo });
        }
      }

      const msg = upd.message || upd.channel_post;
      if (!msg?.chat || !marca) continue;
      const chatId = String(msg.chat.id);
      if (!espelhadosMap.has(chatId)) continue;

      const texto = extrairTextoDeMensagemTelegram(msg);
      if (!texto) continue;

      res.lidas++;
      const oferta = await parsearTextoOferta(texto, marca, "clonagem");
      if (oferta.preco <= 0 && !oferta.cupom && !ehPaginaDeProduto(oferta.url_original)) {
        res.filtradas++;
        continue;
      }
      if ((!ehLojaOficial(oferta.loja) && !(oferta.loja === "awin" && oferta.convertido)) || !passaNosFiltros(oferta.titulo, oferta.preco, marca)) {
        res.filtradas++;
        continue;
      }
      if (jaExisteRecente(oferta.hash_dedup, oferta.titulo, oferta.url_original)) {
        res.duplicadas++;
        continue;
      }

      const liberar = reservarDedup(oferta.hash_dedup, oferta.titulo);
      try {
        const criadoEm =
          typeof msg.date === "number" && msg.date > 0
            ? new Date(msg.date * 1000).toISOString()
            : new Date().toISOString();
        const infoGrupo = espelhadosMap.get(chatId);
        const nichosOferta = new Set(classificarNichos(oferta.titulo));
        if (infoGrupo?.nicho) {
          for (const n of infoGrupo.nicho.split(",").map((x) => x.trim()).filter(Boolean)) {
            if (NICHOS_POR_ID.has(n)) nichosOferta.add(n);
          }
        }
        insertOferta.run(
          gerarId("ofr"),
          marca.id,
          oferta.titulo.slice(0, 140),
          oferta.loja,
          oferta.preco,
          oferta.preco_antigo,
          oferta.desconto_pct,
          oferta.cupom,
          oferta.url_original,
          oferta.url_afiliado,
          oferta.imagem_url,
          oferta.hash_dedup,
          infoGrupo?.titulo || "Telegram",
          texto.slice(0, 2000),
          Array.from(nichosOferta).join(","),
          criadoEm
        );
        if (oferta.cupom) registrarCupomAutomatico(oferta.cupom, oferta.loja, oferta.titulo);
        if (oferta.preco > 0) registrarPrecoHistorico(oferta.hash_dedup, oferta.preco);
        incGrupo.run(agoraIso, chatId);
        res.novas++;
      } finally {
        liberar();
      }
    }

    if (maxUpdateId >= offsetAtual) {
      gravarCfg(CHAVE_OFFSET, String(maxUpdateId + 1));
    }

    if (res.novas > 0) {
      try {
        triarTodos();
      } catch {
        /* triagem sera executada no proximo ciclo */
      }
    }

    return res;
  } catch (err) {
    const erroMsg = err instanceof Error ? err.message : "Erro ao sincronizar Bot do Telegram.";
    gravarCfg(CHAVE_ERRO, erroMsg);
    return { ...res, ok: false, erro: erroMsg };
  } finally {
    syncEmAndamento = false;
  }
}
