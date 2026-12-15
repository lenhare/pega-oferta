import { gerarId, getDb } from "./db";
import {
  estaEmJanelaRenovacao,
  MAX_MEMBROS_NSO,
  normalizarWhatsappNso,
  PLANO_NSO_PADRAO,
  VALOR_NSO_PADRAO,
} from "./nso-utils";

export type ComplianceStatusNso = "pendente" | "aprovado" | "recusado";
export type FilaStatusNso = "aguardando" | "alocado" | "cancelado";
export type FamiliaStatusNso = "formando" | "aguardando_pix" | "ativa" | "renovacao" | "encerrada";
export type RenovacaoMembroStatus = "pendente" | "confirmado" | "sair";

export interface NsoFilaItem {
  id: string;
  nome: string;
  whatsapp: string;
  email_nintendo: string;
  topa_adm: number;
  compliance_contato: number;
  compliance_regras: number;
  compliance_status: ComplianceStatusNso;
  status: FilaStatusNso;
  observacoes: string;
  criado_em: string;
}

export interface NsoMembro {
  id: string;
  familia_id: string;
  fila_id: string | null;
  nome: string;
  whatsapp: string;
  email_nintendo: string;
  eh_adm: number;
  convite_enviado: number;
  pix_pago: number;
  renovacao_status: RenovacaoMembroStatus;
  ativo: number;
  criado_em: string;
}

export interface NsoFamilia {
  id: string;
  nome: string;
  plano: string;
  valor_total: number;
  adm_pix_chave: string;
  adm_pix_nome: string;
  grupo_wa_jid: string;
  grupo_wa_nome: string;
  data_inicio: string;
  data_vencimento: string;
  status: FamiliaStatusNso;
  observacoes: string;
  criado_em: string;
  atualizado_em: string;
  membros?: NsoMembro[];
}

export interface NsoLog {
  id: string;
  familia_id: string | null;
  tipo: string;
  destino: string;
  mensagem: string;
  ok: number;
  detalhe: string;
  criado_em: string;
}

let nsoPronto = false;

export function getDbNso() {
  const db = getDb();
  if (nsoPronto) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS nso_fila (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      whatsapp TEXT NOT NULL,
      email_nintendo TEXT NOT NULL DEFAULT '',
      topa_adm INTEGER NOT NULL DEFAULT 0,
      compliance_contato INTEGER NOT NULL DEFAULT 0,
      compliance_regras INTEGER NOT NULL DEFAULT 0,
      compliance_status TEXT NOT NULL DEFAULT 'pendente',
      status TEXT NOT NULL DEFAULT 'aguardando',
      observacoes TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS nso_familias (
      id TEXT PRIMARY KEY,
      nome TEXT NOT NULL,
      plano TEXT NOT NULL DEFAULT '${PLANO_NSO_PADRAO}',
      valor_total REAL NOT NULL DEFAULT ${VALOR_NSO_PADRAO},
      adm_pix_chave TEXT NOT NULL DEFAULT '',
      adm_pix_nome TEXT NOT NULL DEFAULT '',
      grupo_wa_jid TEXT NOT NULL DEFAULT '',
      grupo_wa_nome TEXT NOT NULL DEFAULT '',
      data_inicio TEXT NOT NULL DEFAULT '',
      data_vencimento TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'formando',
      observacoes TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS nso_membros (
      id TEXT PRIMARY KEY,
      familia_id TEXT NOT NULL,
      fila_id TEXT,
      nome TEXT NOT NULL,
      whatsapp TEXT NOT NULL,
      email_nintendo TEXT NOT NULL DEFAULT '',
      eh_adm INTEGER NOT NULL DEFAULT 0,
      convite_enviado INTEGER NOT NULL DEFAULT 0,
      pix_pago INTEGER NOT NULL DEFAULT 0,
      renovacao_status TEXT NOT NULL DEFAULT 'pendente',
      ativo INTEGER NOT NULL DEFAULT 1,
      criado_em TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_nso_membros_familia ON nso_membros(familia_id, ativo);

    CREATE TABLE IF NOT EXISTS nso_logs (
      id TEXT PRIMARY KEY,
      familia_id TEXT,
      tipo TEXT NOT NULL,
      destino TEXT NOT NULL,
      mensagem TEXT NOT NULL DEFAULT '',
      ok INTEGER NOT NULL DEFAULT 1,
      detalhe TEXT NOT NULL DEFAULT '',
      criado_em TEXT NOT NULL
    );
  `);

  nsoPronto = true;
  return db;
}

// ---------- FILA DE ESPERA ----------

export function listarFilaNso(): NsoFilaItem[] {
  return getDbNso()
    .prepare("SELECT * FROM nso_fila ORDER BY CASE status WHEN 'aguardando' THEN 0 WHEN 'alocado' THEN 1 ELSE 2 END, criado_em ASC")
    .all() as unknown as NsoFilaItem[];
}

export function adicionarFilaNso(dados: {
  nome: string;
  whatsapp: string;
  email_nintendo?: string;
  topa_adm?: boolean;
  observacoes?: string;
  compliance_regras?: boolean;
}): NsoFilaItem {
  const db = getDbNso();
  const id = gerarId("nsof");
  const agora = new Date().toISOString();
  const wa = normalizarWhatsappNso(dados.whatsapp);

  db.prepare(`
    INSERT INTO nso_fila (
      id, nome, whatsapp, email_nintendo, topa_adm,
      compliance_contato, compliance_regras, compliance_status, status, observacoes, criado_em
    ) VALUES (?, ?, ?, ?, ?, 0, ?, 'pendente', 'aguardando', ?, ?)
  `).run(
    id,
    dados.nome.trim().slice(0, 100),
    wa || dados.whatsapp.trim().slice(0, 30),
    (dados.email_nintendo || "").trim().toLowerCase().slice(0, 140),
    dados.topa_adm ? 1 : 0,
    dados.compliance_regras ? 1 : 0,
    (dados.observacoes || "").trim().slice(0, 400),
    agora
  );

  return db.prepare("SELECT * FROM nso_fila WHERE id = ?").get(id) as unknown as NsoFilaItem;
}

export function atualizarFilaNso(
  id: string,
  updates: Partial<{
    nome: string;
    whatsapp: string;
    email_nintendo: string;
    topa_adm: boolean;
    compliance_contato: boolean;
    compliance_regras: boolean;
    compliance_status: ComplianceStatusNso;
    status: FilaStatusNso;
    observacoes: string;
  }>
): NsoFilaItem | null {
  const db = getDbNso();
  const atual = db.prepare("SELECT * FROM nso_fila WHERE id = ?").get(id) as unknown as NsoFilaItem | undefined;
  if (!atual) return null;

  const contato = updates.compliance_contato !== undefined ? (updates.compliance_contato ? 1 : 0) : atual.compliance_contato;
  const regras = updates.compliance_regras !== undefined ? (updates.compliance_regras ? 1 : 0) : atual.compliance_regras;
  let compStatus: ComplianceStatusNso = updates.compliance_status ?? atual.compliance_status;
  if (updates.compliance_status === undefined && (updates.compliance_contato !== undefined || updates.compliance_regras !== undefined)) {
    compStatus = contato === 1 && regras === 1 ? "aprovado" : "pendente";
  }

  db.prepare(`
    UPDATE nso_fila SET
      nome = ?, whatsapp = ?, email_nintendo = ?, topa_adm = ?,
      compliance_contato = ?, compliance_regras = ?, compliance_status = ?,
      status = ?, observacoes = ?
    WHERE id = ?
  `).run(
    updates.nome !== undefined ? updates.nome.trim().slice(0, 100) : atual.nome,
    updates.whatsapp !== undefined ? normalizarWhatsappNso(updates.whatsapp) || updates.whatsapp.trim() : atual.whatsapp,
    updates.email_nintendo !== undefined ? updates.email_nintendo.trim().toLowerCase().slice(0, 140) : atual.email_nintendo,
    updates.topa_adm !== undefined ? (updates.topa_adm ? 1 : 0) : atual.topa_adm,
    contato,
    regras,
    compStatus,
    updates.status ?? atual.status,
    updates.observacoes !== undefined ? updates.observacoes.trim().slice(0, 400) : atual.observacoes,
    id
  );

  return db.prepare("SELECT * FROM nso_fila WHERE id = ?").get(id) as unknown as NsoFilaItem;
}

export function removerFilaNso(id: string) {
  getDbNso().prepare("DELETE FROM nso_fila WHERE id = ?").run(id);
}

// ---------- FAMILIAS E MEMBROS ----------

export function listarFamiliasNso(): NsoFamilia[] {
  const db = getDbNso();
  const familias = db
    .prepare("SELECT * FROM nso_familias ORDER BY CASE status WHEN 'renovacao' THEN 0 WHEN 'aguardando_pix' THEN 1 WHEN 'formando' THEN 2 WHEN 'ativa' THEN 3 ELSE 4 END, criado_em DESC")
    .all() as unknown as NsoFamilia[];

  const todosMembros = db
    .prepare("SELECT * FROM nso_membros WHERE ativo = 1 ORDER BY eh_adm DESC, criado_em ASC")
    .all() as unknown as NsoMembro[];

  const porFamilia = new Map<string, NsoMembro[]>();
  for (const m of todosMembros) {
    const arr = porFamilia.get(m.familia_id) || [];
    arr.push(m);
    porFamilia.set(m.familia_id, arr);
  }

  return familias.map((f) => ({
    ...f,
    membros: porFamilia.get(f.id) || [],
  }));
}

export function contarRenovacoesUrgentesNso(diasAlerta = 30): number {
  try {
    const familias = getDbNso()
      .prepare("SELECT data_vencimento, status FROM nso_familias WHERE status IN ('ativa', 'renovacao')")
      .all() as Array<{ data_vencimento: string; status: string }>;
    return familias.filter(
      (f) => f.status === "renovacao" || estaEmJanelaRenovacao(f.data_vencimento, diasAlerta)
    ).length;
  } catch {
    return 0;
  }
}

export function criarFamiliaNso(dados: {
  nome: string;
  plano?: string;
  valor_total?: number;
  adm_pix_chave?: string;
  adm_pix_nome?: string;
  grupo_wa_jid?: string;
  grupo_wa_nome?: string;
  data_inicio?: string;
  data_vencimento?: string;
  observacoes?: string;
}): NsoFamilia {
  const db = getDbNso();
  const id = gerarId("nso");
  const agora = new Date().toISOString();
  const hoje = agora.slice(0, 10);
  const proxAno = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`;

  db.prepare(`
    INSERT INTO nso_familias (
      id, nome, plano, valor_total, adm_pix_chave, adm_pix_nome,
      grupo_wa_jid, grupo_wa_nome, data_inicio, data_vencimento,
      status, observacoes, criado_em, atualizado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'formando', ?, ?, ?)
  `).run(
    id,
    dados.nome.trim().slice(0, 80),
    (dados.plano || PLANO_NSO_PADRAO).trim().slice(0, 100),
    Number(dados.valor_total) > 0 ? Number(dados.valor_total) : VALOR_NSO_PADRAO,
    (dados.adm_pix_chave || "").trim().slice(0, 140),
    (dados.adm_pix_nome || "").trim().slice(0, 100),
    (dados.grupo_wa_jid || "").trim(),
    (dados.grupo_wa_nome || "").trim().slice(0, 120),
    (dados.data_inicio || hoje).trim(),
    (dados.data_vencimento || proxAno).trim(),
    (dados.observacoes || "").trim().slice(0, 500),
    agora,
    agora
  );

  return {
    ...(db.prepare("SELECT * FROM nso_familias WHERE id = ?").get(id) as unknown as NsoFamilia),
    membros: [],
  };
}

export function atualizarFamiliaNso(
  id: string,
  updates: Partial<{
    nome: string;
    plano: string;
    valor_total: number;
    adm_pix_chave: string;
    adm_pix_nome: string;
    grupo_wa_jid: string;
    grupo_wa_nome: string;
    data_inicio: string;
    data_vencimento: string;
    status: FamiliaStatusNso;
    observacoes: string;
  }>
): NsoFamilia | null {
  const db = getDbNso();
  const atual = db.prepare("SELECT * FROM nso_familias WHERE id = ?").get(id) as unknown as NsoFamilia | undefined;
  if (!atual) return null;

  db.prepare(`
    UPDATE nso_familias SET
      nome = ?, plano = ?, valor_total = ?, adm_pix_chave = ?, adm_pix_nome = ?,
      grupo_wa_jid = ?, grupo_wa_nome = ?, data_inicio = ?, data_vencimento = ?,
      status = ?, observacoes = ?, atualizado_em = ?
    WHERE id = ?
  `).run(
    updates.nome !== undefined ? updates.nome.trim().slice(0, 80) : atual.nome,
    updates.plano !== undefined ? updates.plano.trim().slice(0, 100) : atual.plano,
    updates.valor_total !== undefined && Number(updates.valor_total) > 0 ? Number(updates.valor_total) : atual.valor_total,
    updates.adm_pix_chave !== undefined ? updates.adm_pix_chave.trim().slice(0, 140) : atual.adm_pix_chave,
    updates.adm_pix_nome !== undefined ? updates.adm_pix_nome.trim().slice(0, 100) : atual.adm_pix_nome,
    updates.grupo_wa_jid !== undefined ? updates.grupo_wa_jid.trim() : atual.grupo_wa_jid,
    updates.grupo_wa_nome !== undefined ? updates.grupo_wa_nome.trim().slice(0, 120) : atual.grupo_wa_nome,
    updates.data_inicio !== undefined ? updates.data_inicio.trim() : atual.data_inicio,
    updates.data_vencimento !== undefined ? updates.data_vencimento.trim() : atual.data_vencimento,
    updates.status ?? atual.status,
    updates.observacoes !== undefined ? updates.observacoes.trim().slice(0, 500) : atual.observacoes,
    new Date().toISOString(),
    id
  );

  const membros = db
    .prepare("SELECT * FROM nso_membros WHERE familia_id = ? AND ativo = 1 ORDER BY eh_adm DESC, criado_em ASC")
    .all(id) as unknown as NsoMembro[];
  return {
    ...(db.prepare("SELECT * FROM nso_familias WHERE id = ?").get(id) as unknown as NsoFamilia),
    membros,
  };
}

export function removerFamiliaNso(id: string) {
  const db = getDbNso();
  db.prepare("DELETE FROM nso_membros WHERE familia_id = ?").run(id);
  db.prepare("DELETE FROM nso_logs WHERE familia_id = ?").run(id);
  db.prepare("DELETE FROM nso_familias WHERE id = ?").run(id);
}

/**
 * Pega ate 8 aprovados da fila de espera (priorizando 1 que topa ser ADM),
 * cria a familia e marca os membros como alocados.
 */
export function formarFamiliaDaFilaNso(dados?: {
  nome?: string;
  plano?: string;
  valor_total?: number;
  fila_ids?: string[];
}): { ok: true; familia: NsoFamilia; total_alocados: number } | { ok: false; erro: string } {
  const db = getDbNso();
  let candidatos: NsoFilaItem[];

  if (dados?.fila_ids && dados.fila_ids.length > 0) {
    const placeholders = dados.fila_ids.map(() => "?").join(",");
    candidatos = db
      .prepare(`SELECT * FROM nso_fila WHERE id IN (${placeholders}) AND status = 'aguardando' ORDER BY topa_adm DESC, criado_em ASC LIMIT ${MAX_MEMBROS_NSO}`)
      .all(...dados.fila_ids) as unknown as NsoFilaItem[];
  } else {
    candidatos = db
      .prepare(`SELECT * FROM nso_fila WHERE status = 'aguardando' AND compliance_status = 'aprovado' ORDER BY topa_adm DESC, criado_em ASC LIMIT ${MAX_MEMBROS_NSO}`)
      .all() as unknown as NsoFilaItem[];
  }

  if (candidatos.length === 0) {
    return {
      ok: false,
      erro: "Nenhum interessado aprovado na fila de espera. Aprove o compliance antes de formar a familia.",
    };
  }

  const totalExistentes = (db.prepare("SELECT COUNT(*) as total FROM nso_familias").get() as { total: number }).total;
  const nomeFamilia = (dados?.nome || "").trim() || `Família NSO #${totalExistentes + 1}`;
  const familia = criarFamiliaNso({
    nome: nomeFamilia,
    plano: dados?.plano,
    valor_total: dados?.valor_total,
  });

  const admCandidato = candidatos.find((c) => c.topa_adm === 1) || null;
  const agora = new Date().toISOString();
  const insMembro = db.prepare(`
    INSERT INTO nso_membros (
      id, familia_id, fila_id, nome, whatsapp, email_nintendo,
      eh_adm, convite_enviado, pix_pago, renovacao_status, ativo, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'pendente', 1, ?)
  `);
  const updFila = db.prepare("UPDATE nso_fila SET status = 'alocado' WHERE id = ?");

  for (const c of candidatos) {
    const ehAdm = admCandidato?.id === c.id ? 1 : 0;
    insMembro.run(gerarId("nsom"), familia.id, c.id, c.nome, c.whatsapp, c.email_nintendo, ehAdm, ehAdm, agora);
    updFila.run(c.id);
  }

  if (candidatos.length >= MAX_MEMBROS_NSO) {
    atualizarFamiliaNso(familia.id, { status: "aguardando_pix" });
  }

  const familiaFinal = listarFamiliasNso().find((f) => f.id === familia.id) || familia;
  return { ok: true, familia: familiaFinal, total_alocados: candidatos.length };
}

export function adicionarMembroNso(dados: {
  familia_id: string;
  fila_id?: string | null;
  nome: string;
  whatsapp: string;
  email_nintendo?: string;
  eh_adm?: boolean;
}): { ok: true; membro: NsoMembro } | { ok: false; erro: string } {
  const db = getDbNso();
  const ativos = (
    db.prepare("SELECT COUNT(*) as total FROM nso_membros WHERE familia_id = ? AND ativo = 1").get(dados.familia_id) as {
      total: number;
    }
  ).total;
  if (ativos >= MAX_MEMBROS_NSO) {
    return { ok: false, erro: `Esta família já está completa (${MAX_MEMBROS_NSO}/${MAX_MEMBROS_NSO} vagas).` };
  }

  if (dados.eh_adm) {
    db.prepare("UPDATE nso_membros SET eh_adm = 0 WHERE familia_id = ?").run(dados.familia_id);
  }

  const id = gerarId("nsom");
  const agora = new Date().toISOString();
  db.prepare(`
    INSERT INTO nso_membros (
      id, familia_id, fila_id, nome, whatsapp, email_nintendo,
      eh_adm, convite_enviado, pix_pago, renovacao_status, ativo, criado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 'pendente', 1, ?)
  `).run(
    id,
    dados.familia_id,
    dados.fila_id || null,
    dados.nome.trim().slice(0, 100),
    normalizarWhatsappNso(dados.whatsapp) || dados.whatsapp.trim(),
    (dados.email_nintendo || "").trim().toLowerCase().slice(0, 140),
    dados.eh_adm ? 1 : 0,
    dados.eh_adm ? 1 : 0,
    agora
  );

  if (dados.fila_id) {
    db.prepare("UPDATE nso_fila SET status = 'alocado' WHERE id = ?").run(dados.fila_id);
  }

  return {
    ok: true,
    membro: db.prepare("SELECT * FROM nso_membros WHERE id = ?").get(id) as unknown as NsoMembro,
  };
}

export function atualizarMembroNso(
  id: string,
  updates: Partial<{
    nome: string;
    whatsapp: string;
    email_nintendo: string;
    eh_adm: boolean;
    convite_enviado: boolean;
    pix_pago: boolean;
    renovacao_status: RenovacaoMembroStatus;
  }>
): NsoMembro | null {
  const db = getDbNso();
  const atual = db.prepare("SELECT * FROM nso_membros WHERE id = ?").get(id) as unknown as NsoMembro | undefined;
  if (!atual) return null;

  if (updates.eh_adm === true) {
    db.prepare("UPDATE nso_membros SET eh_adm = 0 WHERE familia_id = ?").run(atual.familia_id);
  }

  db.prepare(`
    UPDATE nso_membros SET
      nome = ?, whatsapp = ?, email_nintendo = ?,
      eh_adm = ?, convite_enviado = ?, pix_pago = ?, renovacao_status = ?
    WHERE id = ?
  `).run(
    updates.nome !== undefined ? updates.nome.trim().slice(0, 100) : atual.nome,
    updates.whatsapp !== undefined ? normalizarWhatsappNso(updates.whatsapp) || updates.whatsapp.trim() : atual.whatsapp,
    updates.email_nintendo !== undefined ? updates.email_nintendo.trim().toLowerCase().slice(0, 140) : atual.email_nintendo,
    updates.eh_adm !== undefined ? (updates.eh_adm ? 1 : 0) : atual.eh_adm,
    updates.convite_enviado !== undefined ? (updates.convite_enviado ? 1 : 0) : atual.convite_enviado,
    updates.pix_pago !== undefined ? (updates.pix_pago ? 1 : 0) : atual.pix_pago,
    updates.renovacao_status ?? atual.renovacao_status,
    id
  );

  return db.prepare("SELECT * FROM nso_membros WHERE id = ?").get(id) as unknown as NsoMembro;
}

export function removerMembroNso(id: string) {
  getDbNso().prepare("UPDATE nso_membros SET ativo = 0 WHERE id = ?").run(id);
}

export function substituirMembroDaFilaNso(
  familiaId: string,
  membroSaindoId: string,
  novoFilaId: string
): { ok: true; membro: NsoMembro } | { ok: false; erro: string } {
  const db = getDbNso();
  const novo = db.prepare("SELECT * FROM nso_fila WHERE id = ?").get(novoFilaId) as unknown as NsoFilaItem | undefined;
  if (!novo || novo.status !== "aguardando") {
    return { ok: false, erro: "Interessado não encontrado ou já alocado." };
  }
  db.prepare("UPDATE nso_membros SET ativo = 0 WHERE id = ? AND familia_id = ?").run(membroSaindoId, familiaId);
  return adicionarMembroNso({
    familia_id: familiaId,
    fila_id: novo.id,
    nome: novo.nome,
    whatsapp: novo.whatsapp,
    email_nintendo: novo.email_nintendo,
    eh_adm: false,
  });
}

export function renovarCicloFamiliaNso(familiaId: string, novaDataVencimento: string): NsoFamilia | null {
  const db = getDbNso();
  const hoje = new Date().toISOString().slice(0, 10);
  db.prepare(
    "UPDATE nso_membros SET pix_pago = CASE WHEN eh_adm = 1 THEN 1 ELSE 0 END, renovacao_status = 'pendente' WHERE familia_id = ? AND ativo = 1"
  ).run(familiaId);
  return atualizarFamiliaNso(familiaId, {
    data_inicio: hoje,
    data_vencimento: novaDataVencimento,
    status: "aguardando_pix",
  });
}

export function registrarLogNso(dados: {
  familia_id?: string | null;
  tipo: string;
  destino: string;
  mensagem: string;
  ok: boolean;
  detalhe?: string;
}) {
  getDbNso()
    .prepare(
      "INSERT INTO nso_logs (id, familia_id, tipo, destino, mensagem, ok, detalhe, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .run(
      gerarId("nsol"),
      dados.familia_id || null,
      dados.tipo,
      dados.destino.slice(0, 120),
      dados.mensagem.slice(0, 1000),
      dados.ok ? 1 : 0,
      (dados.detalhe || "").slice(0, 300),
      new Date().toISOString()
    );
}

export function listarLogsNso(limit = 30): NsoLog[] {
  return getDbNso()
    .prepare("SELECT * FROM nso_logs ORDER BY criado_em DESC LIMIT ?")
    .all(limit) as unknown as NsoLog[];
}
