import { gerarId, getDb } from "./db";
import {
  MSG_AVISO_PADRAO,
  MSG_BAN_PADRAO,
  normalizarBlacklist,
  numeroDoParticipante,
} from "./moderacao-regras";

export const INSTANCIA_MODERADOR = "moderador";

export interface GrupoModerado {
  jid: string;
  nome: string;
  marca_id: string;
  ativo: number;
  converter_links: number;
  filtrar_ofensas: number;
  ignorar_admins: number;
  criado_em: string;
}

export interface ConfigModeracao {
  blacklist: string[];
  limite_avisos: number;
  msg_aviso: string;
  msg_ban: string;
}

export interface AvisoParticipante {
  id: string;
  grupo_jid: string;
  grupo_nome?: string;
  participante_jid: string;
  participante_numero: string;
  participante_nome: string;
  total_avisos: number;
  ultimo_motivo: string;
  banido: number;
  atualizado_em: string;
}

export type TipoLogModeracao = "link_convertido" | "aviso" | "banimento" | "erro";

export interface LogModeracao {
  id: string;
  grupo_jid: string;
  grupo_nome: string;
  participante_jid: string;
  participante_nome: string;
  tipo: TipoLogModeracao;
  detalhe: string;
  texto_original: string;
  criado_em: string;
}

let inicializado = false;

export function getDbModeracao() {
  const db = getDb();
  if (inicializado) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS grupos_moderados (
      jid TEXT PRIMARY KEY,
      nome TEXT NOT NULL DEFAULT '',
      marca_id TEXT NOT NULL DEFAULT '',
      ativo INTEGER NOT NULL DEFAULT 1,
      converter_links INTEGER NOT NULL DEFAULT 1,
      filtrar_ofensas INTEGER NOT NULL DEFAULT 1,
      ignorar_admins INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS moderacao_avisos (
      id TEXT PRIMARY KEY,
      grupo_jid TEXT NOT NULL,
      participante_jid TEXT NOT NULL,
      participante_numero TEXT NOT NULL DEFAULT '',
      participante_nome TEXT NOT NULL DEFAULT '',
      total_avisos INTEGER NOT NULL DEFAULT 0,
      ultimo_motivo TEXT NOT NULL DEFAULT '',
      banido INTEGER NOT NULL DEFAULT 0,
      atualizado_em TEXT NOT NULL,
      UNIQUE(grupo_jid, participante_jid)
    );

    CREATE TABLE IF NOT EXISTS moderacao_logs (
      id TEXT PRIMARY KEY,
      grupo_jid TEXT NOT NULL,
      grupo_nome TEXT NOT NULL DEFAULT '',
      participante_jid TEXT NOT NULL DEFAULT '',
      participante_nome TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL,
      detalhe TEXT NOT NULL DEFAULT '',
      texto_original TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_mod_logs_criado ON moderacao_logs(criado_em DESC);
    CREATE INDEX IF NOT EXISTS idx_mod_avisos_grupo ON moderacao_avisos(grupo_jid, atualizado_em DESC);
  `);

  inicializado = true;
  return db;
}

function lerCfg(chave: string, padrao: string): string {
  const db = getDbModeracao();
  const row = db.prepare("SELECT valor FROM configuracoes WHERE chave = ?").get(chave) as
    | { valor: string }
    | undefined;
  return row?.valor ?? padrao;
}

function gravarCfg(chave: string, valor: string) {
  const db = getDbModeracao();
  db.prepare(
    "INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor"
  ).run(chave, valor);
}

export function getConfigModeracao(): ConfigModeracao {
  let blacklist: string[] = [];
  try {
    const parsed = JSON.parse(lerCfg("mod_blacklist", "[]"));
    if (Array.isArray(parsed)) {
      blacklist = normalizarBlacklist(parsed.map((x) => String(x || "")));
    }
  } catch {
    blacklist = [];
  }
  const limiteRaw = Number(lerCfg("mod_limite_avisos", "3"));
  const limite_avisos = Number.isFinite(limiteRaw) ? Math.min(10, Math.max(1, Math.round(limiteRaw))) : 3;
  const msg_aviso = lerCfg("mod_msg_aviso", MSG_AVISO_PADRAO) || MSG_AVISO_PADRAO;
  const msg_ban = lerCfg("mod_msg_ban", MSG_BAN_PADRAO) || MSG_BAN_PADRAO;
  return { blacklist, limite_avisos, msg_aviso, msg_ban };
}

export function salvarConfigModeracao(parcial: Partial<ConfigModeracao>): ConfigModeracao {
  const atual = getConfigModeracao();
  const blacklist =
    parcial.blacklist !== undefined ? normalizarBlacklist(parcial.blacklist) : atual.blacklist;
  const limite_avisos =
    parcial.limite_avisos !== undefined
      ? Math.min(10, Math.max(1, Math.round(Number(parcial.limite_avisos) || 3)))
      : atual.limite_avisos;
  const msg_aviso =
    parcial.msg_aviso !== undefined ? parcial.msg_aviso.trim() || MSG_AVISO_PADRAO : atual.msg_aviso;
  const msg_ban =
    parcial.msg_ban !== undefined ? parcial.msg_ban.trim() || MSG_BAN_PADRAO : atual.msg_ban;

  gravarCfg("mod_blacklist", JSON.stringify(blacklist));
  gravarCfg("mod_limite_avisos", String(limite_avisos));
  gravarCfg("mod_msg_aviso", msg_aviso);
  gravarCfg("mod_msg_ban", msg_ban);
  return { blacklist, limite_avisos, msg_aviso, msg_ban };
}

export function listarGruposModerados(): GrupoModerado[] {
  const db = getDbModeracao();
  return db
    .prepare("SELECT * FROM grupos_moderados ORDER BY ativo DESC, nome ASC")
    .all() as unknown as GrupoModerado[];
}

export function buscarGrupoModerado(jid: string): GrupoModerado | undefined {
  const db = getDbModeracao();
  return db.prepare("SELECT * FROM grupos_moderados WHERE jid = ?").get(jid) as
    | GrupoModerado
    | undefined;
}

export function salvarGrupoModerado(dados: {
  jid: string;
  nome?: string;
  marca_id?: string;
  ativo?: boolean;
  converter_links?: boolean;
  filtrar_ofensas?: boolean;
  ignorar_admins?: boolean;
}): GrupoModerado {
  const db = getDbModeracao();
  const existente = buscarGrupoModerado(dados.jid);
  const agora = new Date().toISOString();

  if (existente) {
    db.prepare(`
      UPDATE grupos_moderados
      SET nome = ?, marca_id = ?, ativo = ?, converter_links = ?, filtrar_ofensas = ?, ignorar_admins = ?
      WHERE jid = ?
    `).run(
      dados.nome !== undefined ? dados.nome.trim() || existente.nome : existente.nome,
      dados.marca_id !== undefined ? dados.marca_id.trim() : existente.marca_id,
      dados.ativo !== undefined ? (dados.ativo ? 1 : 0) : existente.ativo,
      dados.converter_links !== undefined ? (dados.converter_links ? 1 : 0) : existente.converter_links,
      dados.filtrar_ofensas !== undefined ? (dados.filtrar_ofensas ? 1 : 0) : existente.filtrar_ofensas,
      dados.ignorar_admins !== undefined ? (dados.ignorar_admins ? 1 : 0) : existente.ignorar_admins,
      dados.jid
    );
  } else {
    db.prepare(`
      INSERT INTO grupos_moderados (
        jid, nome, marca_id, ativo, converter_links, filtrar_ofensas, ignorar_admins, criado_em
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      dados.jid,
      (dados.nome || dados.jid).trim(),
      (dados.marca_id || "").trim(),
      dados.ativo === false ? 0 : 1,
      dados.converter_links === false ? 0 : 1,
      dados.filtrar_ofensas === false ? 0 : 1,
      dados.ignorar_admins === false ? 0 : 1,
      agora
    );
  }
  return buscarGrupoModerado(dados.jid)!;
}

export function removerGrupoModerado(jid: string) {
  const db = getDbModeracao();
  db.prepare("DELETE FROM grupos_moderados WHERE jid = ?").run(jid);
}

export function incrementarAvisoParticipante(dados: {
  grupo_jid: string;
  participante_jid: string;
  participante_nome?: string;
  motivo: string;
}): AvisoParticipante {
  const db = getDbModeracao();
  const agora = new Date().toISOString();
  const numero = numeroDoParticipante(dados.participante_jid);
  const existente = db
    .prepare("SELECT * FROM moderacao_avisos WHERE grupo_jid = ? AND participante_jid = ?")
    .get(dados.grupo_jid, dados.participante_jid) as AvisoParticipante | undefined;

  if (existente) {
    const novoTotal = existente.total_avisos + 1;
    db.prepare(`
      UPDATE moderacao_avisos
      SET total_avisos = ?, participante_nome = ?, ultimo_motivo = ?, atualizado_em = ?
      WHERE id = ?
    `).run(
      novoTotal,
      dados.participante_nome?.trim() || existente.participante_nome,
      dados.motivo.slice(0, 160),
      agora,
      existente.id
    );
    return {
      ...existente,
      total_avisos: novoTotal,
      participante_nome: dados.participante_nome?.trim() || existente.participante_nome,
      ultimo_motivo: dados.motivo.slice(0, 160),
      atualizado_em: agora,
    };
  }

  const id = gerarId("mav");
  db.prepare(`
    INSERT INTO moderacao_avisos (
      id, grupo_jid, participante_jid, participante_numero, participante_nome,
      total_avisos, ultimo_motivo, banido, atualizado_em
    ) VALUES (?, ?, ?, ?, ?, 1, ?, 0, ?)
  `).run(
    id,
    dados.grupo_jid,
    dados.participante_jid,
    numero,
    (dados.participante_nome || "").trim(),
    dados.motivo.slice(0, 160),
    agora
  );

  return db.prepare("SELECT * FROM moderacao_avisos WHERE id = ?").get(id) as unknown as AvisoParticipante;
}

export function marcarParticipanteBanido(id: string) {
  const db = getDbModeracao();
  db.prepare("UPDATE moderacao_avisos SET banido = 1, atualizado_em = ? WHERE id = ?").run(
    new Date().toISOString(),
    id
  );
}

export function listarAvisosModeracao(limite = 100): AvisoParticipante[] {
  const db = getDbModeracao();
  return db
    .prepare(`
      SELECT a.*, COALESCE(g.nome, a.grupo_jid) AS grupo_nome
      FROM moderacao_avisos a
      LEFT JOIN grupos_moderados g ON g.jid = a.grupo_jid
      ORDER BY a.atualizado_em DESC
      LIMIT ?
    `)
    .all(limite) as unknown as AvisoParticipante[];
}

export function limparAvisoParticipante(id: string) {
  const db = getDbModeracao();
  db.prepare("DELETE FROM moderacao_avisos WHERE id = ?").run(id);
}

export function registrarLogModeracao(dados: {
  grupo_jid: string;
  grupo_nome?: string;
  participante_jid?: string;
  participante_nome?: string;
  tipo: TipoLogModeracao;
  detalhe: string;
  texto_original?: string;
}) {
  const db = getDbModeracao();
  db.prepare(`
    INSERT INTO moderacao_logs (
      id, grupo_jid, grupo_nome, participante_jid, participante_nome,
      tipo, detalhe, texto_original, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    gerarId("mlg"),
    dados.grupo_jid,
    (dados.grupo_nome || dados.grupo_jid).slice(0, 120),
    (dados.participante_jid || "").slice(0, 100),
    (dados.participante_nome || "").slice(0, 100),
    dados.tipo,
    dados.detalhe.slice(0, 400),
    (dados.texto_original || "").slice(0, 600),
    new Date().toISOString()
  );
  // Mantem no maximo 500 registros recentes
  db.prepare(`
    DELETE FROM moderacao_logs
    WHERE id NOT IN (SELECT id FROM moderacao_logs ORDER BY criado_em DESC LIMIT 500)
  `).run();
}

export function listarLogsModeracao(limite = 80): LogModeracao[] {
  const db = getDbModeracao();
  return db
    .prepare("SELECT * FROM moderacao_logs ORDER BY criado_em DESC LIMIT ?")
    .all(limite) as unknown as LogModeracao[];
}

export function limparLogsModeracao() {
  const db = getDbModeracao();
  db.prepare("DELETE FROM moderacao_logs").run();
}
