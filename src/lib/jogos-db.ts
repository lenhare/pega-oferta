import { gerarId, getDb } from "./db";
import {
  dataHojeIso,
  montarDeckJogos,
  normalizarWhatsappJogo,
  patrocinioEstaAtivo,
  type AcaoInteracaoJogo,
  type EntregaJogo,
  type EstadoConservacaoJogo,
  type MidiaJogo,
  type NivelPatrocinioJogo,
  type StatusAnuncioJogo,
  type TipoAnuncioJogo,
} from "./jogos-utils";

export interface JogoAnuncio {
  id: string;
  titulo: string;
  plataforma: string;
  tipo: TipoAnuncioJogo;
  preco: number;
  jogos_interesse: string;
  estado: EstadoConservacaoJogo;
  midia: MidiaJogo;
  cidade: string;
  entrega: EntregaJogo;
  descricao: string;
  imagem_url: string;
  vendedor_nome: string;
  vendedor_whatsapp: string;
  status: StatusAnuncioJogo;
  motivo_rejeicao: string;
  patrocinado: number;
  patrocinio_nivel: NivelPatrocinioJogo;
  patrocinio_ate: string;
  patrocinio_valor: number;
  patrocinio_badge: string;
  solicitou_patrocinio: number;
  prioridade: number;
  likes: number;
  passes: number;
  cliques_contato: number;
  criado_em: string;
  atualizado_em: string;
}

export interface JogosConfig {
  ativo: boolean;
  titulo_pagina: string;
  subtitulo_pagina: string;
  valor_patrocinio_7d: number;
  valor_patrocinio_30d: number;
  pix_patrocinio: string;
  whatsapp_comercial: string;
  frequencia_patrocinado: number;
  regras_anuncio: string;
}

export interface JogosResumo {
  pendentes: number;
  aprovados: number;
  patrocinados_ativos: number;
  patrocinados_solicitados: number;
  vendidos: number;
  total_likes: number;
  total_contatos: number;
  receita_patrocinios: number;
}

const CONFIG_PADRAO: JogosConfig = {
  ativo: true,
  titulo_pagina: "Match de Jogos",
  subtitulo_pagina: "Deslize para comprar ou trocar jogos físicos e digitais com a comunidade",
  valor_patrocinio_7d: 19.9,
  valor_patrocinio_30d: 49.9,
  pix_patrocinio: "",
  whatsapp_comercial: "",
  frequencia_patrocinado: 3,
  regras_anuncio:
    "Todos os anúncios passam por aprovação manual antes de ir ao ar. Proibido golpe, contas compartilhadas irregulares ou preços enganosos.",
};

let jogosPronto = false;

export function getDbJogos() {
  const db = getDb();
  if (jogosPronto) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS jogos_anuncios (
      id TEXT PRIMARY KEY,
      titulo TEXT NOT NULL,
      plataforma TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT 'ambos',
      preco REAL NOT NULL DEFAULT 0,
      jogos_interesse TEXT NOT NULL DEFAULT '',
      estado TEXT NOT NULL DEFAULT 'usado_otimo',
      midia TEXT NOT NULL DEFAULT 'fisica',
      cidade TEXT NOT NULL DEFAULT '',
      entrega TEXT NOT NULL DEFAULT 'combinar',
      descricao TEXT NOT NULL DEFAULT '',
      imagem_url TEXT NOT NULL DEFAULT '',
      vendedor_nome TEXT NOT NULL,
      vendedor_whatsapp TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pendente',
      motivo_rejeicao TEXT NOT NULL DEFAULT '',
      patrocinado INTEGER NOT NULL DEFAULT 0,
      patrocinio_nivel TEXT NOT NULL DEFAULT '',
      patrocinio_ate TEXT NOT NULL DEFAULT '',
      patrocinio_valor REAL NOT NULL DEFAULT 0,
      patrocinio_badge TEXT NOT NULL DEFAULT '',
      solicitou_patrocinio INTEGER NOT NULL DEFAULT 0,
      prioridade INTEGER NOT NULL DEFAULT 0,
      likes INTEGER NOT NULL DEFAULT 0,
      passes INTEGER NOT NULL DEFAULT 0,
      cliques_contato INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jogos_interacoes (
      id TEXT PRIMARY KEY,
      anuncio_id TEXT NOT NULL,
      sessao_id TEXT NOT NULL,
      acao TEXT NOT NULL,
      criado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS jogos_config (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_jogos_anuncios_status ON jogos_anuncios(status, patrocinado);
    CREATE INDEX IF NOT EXISTS idx_jogos_interacoes_sessao ON jogos_interacoes(sessao_id, anuncio_id);
  `);

  jogosPronto = true;
  return db;
}

export function getConfigJogos(): JogosConfig {
  const db = getDbJogos();
  const rows = db.prepare("SELECT chave, valor FROM jogos_config").all() as Array<{
    chave: string;
    valor: string;
  }>;
  const mapa = new Map(rows.map((r) => [r.chave, r.valor]));

  return {
    ativo: mapa.has("ativo") ? mapa.get("ativo") !== "0" : CONFIG_PADRAO.ativo,
    titulo_pagina: mapa.get("titulo_pagina") || CONFIG_PADRAO.titulo_pagina,
    subtitulo_pagina: mapa.get("subtitulo_pagina") || CONFIG_PADRAO.subtitulo_pagina,
    valor_patrocinio_7d: Number(mapa.get("valor_patrocinio_7d") ?? CONFIG_PADRAO.valor_patrocinio_7d) || 0,
    valor_patrocinio_30d: Number(mapa.get("valor_patrocinio_30d") ?? CONFIG_PADRAO.valor_patrocinio_30d) || 0,
    pix_patrocinio: mapa.get("pix_patrocinio") ?? CONFIG_PADRAO.pix_patrocinio,
    whatsapp_comercial: mapa.get("whatsapp_comercial") ?? CONFIG_PADRAO.whatsapp_comercial,
    frequencia_patrocinado: Math.max(
      1,
      Number(mapa.get("frequencia_patrocinado") ?? CONFIG_PADRAO.frequencia_patrocinado) || 3
    ),
    regras_anuncio: mapa.get("regras_anuncio") || CONFIG_PADRAO.regras_anuncio,
  };
}

export function salvarConfigJogos(parcial: Partial<JogosConfig>): JogosConfig {
  const db = getDbJogos();
  const atual = getConfigJogos();
  const proximo: JogosConfig = {
    ...atual,
    ...parcial,
    whatsapp_comercial:
      parcial.whatsapp_comercial !== undefined
        ? normalizarWhatsappJogo(parcial.whatsapp_comercial)
        : atual.whatsapp_comercial,
    frequencia_patrocinado: Math.max(
      1,
      Math.min(20, Math.round(Number(parcial.frequencia_patrocinado ?? atual.frequencia_patrocinado) || 3))
    ),
  };

  const stmt = db.prepare("INSERT OR REPLACE INTO jogos_config (chave, valor) VALUES (?, ?)");
  stmt.run("ativo", proximo.ativo ? "1" : "0");
  stmt.run("titulo_pagina", proximo.titulo_pagina.trim() || CONFIG_PADRAO.titulo_pagina);
  stmt.run("subtitulo_pagina", proximo.subtitulo_pagina.trim());
  stmt.run("valor_patrocinio_7d", String(Math.max(0, Number(proximo.valor_patrocinio_7d) || 0)));
  stmt.run("valor_patrocinio_30d", String(Math.max(0, Number(proximo.valor_patrocinio_30d) || 0)));
  stmt.run("pix_patrocinio", proximo.pix_patrocinio.trim());
  stmt.run("whatsapp_comercial", proximo.whatsapp_comercial);
  stmt.run("frequencia_patrocinado", String(proximo.frequencia_patrocinado));
  stmt.run("regras_anuncio", proximo.regras_anuncio.trim());

  return getConfigJogos();
}

export interface NovoAnuncioJogoInput {
  titulo: string;
  plataforma: string;
  tipo: TipoAnuncioJogo;
  preco?: number;
  jogos_interesse?: string;
  estado?: EstadoConservacaoJogo;
  midia?: MidiaJogo;
  cidade?: string;
  entrega?: EntregaJogo;
  descricao?: string;
  imagem_url?: string;
  vendedor_nome: string;
  vendedor_whatsapp: string;
  status?: StatusAnuncioJogo;
  patrocinado?: boolean;
  patrocinio_nivel?: NivelPatrocinioJogo;
  patrocinio_ate?: string;
  patrocinio_valor?: number;
  patrocinio_badge?: string;
  solicitou_patrocinio?: boolean;
  prioridade?: number;
}

export function criarAnuncioJogo(input: NovoAnuncioJogoInput): JogoAnuncio {
  const db = getDbJogos();
  const agora = new Date().toISOString();
  const id = gerarId("jg");
  const whatsapp = normalizarWhatsappJogo(input.vendedor_whatsapp);
  const patrocinado = input.patrocinado ? 1 : 0;

  db.prepare(
    `INSERT INTO jogos_anuncios (
      id, titulo, plataforma, tipo, preco, jogos_interesse, estado, midia, cidade, entrega,
      descricao, imagem_url, vendedor_nome, vendedor_whatsapp, status, motivo_rejeicao,
      patrocinado, patrocinio_nivel, patrocinio_ate, patrocinio_valor, patrocinio_badge,
      solicitou_patrocinio, prioridade, likes, passes, cliques_contato, criado_em, atualizado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`
  ).run(
    id,
    input.titulo.trim(),
    input.plataforma.trim(),
    input.tipo,
    Math.max(0, Number(input.preco || 0)),
    (input.jogos_interesse || "").trim(),
    input.estado || "usado_otimo",
    input.midia || "fisica",
    (input.cidade || "").trim(),
    input.entrega || "combinar",
    (input.descricao || "").trim(),
    (input.imagem_url || "").trim(),
    input.vendedor_nome.trim(),
    whatsapp,
    input.status || "pendente",
    patrocinado,
    patrocinado ? input.patrocinio_nivel || "destaque" : "",
    (input.patrocinio_ate || "").trim().slice(0, 10),
    Math.max(0, Number(input.patrocinio_valor || 0)),
    (input.patrocinio_badge || "").trim(),
    input.solicitou_patrocinio ? 1 : 0,
    Math.round(Number(input.prioridade || 0)),
    agora,
    agora
  );

  return buscarAnuncioJogo(id)!;
}

export function buscarAnuncioJogo(id: string): JogoAnuncio | null {
  const db = getDbJogos();
  const row = db.prepare("SELECT * FROM jogos_anuncios WHERE id = ?").get(id) as
    | JogoAnuncio
    | undefined;
  return row || null;
}

export function listarAnunciosJogos(filtro?: {
  status?: StatusAnuncioJogo | "todos";
  plataforma?: string;
  tipo?: TipoAnuncioJogo | "todos";
  patrocinado?: "todos" | "ativos" | "solicitados";
  busca?: string;
}): JogoAnuncio[] {
  const db = getDbJogos();
  const all = db
    .prepare("SELECT * FROM jogos_anuncios ORDER BY criado_em DESC")
    .all() as unknown as JogoAnuncio[];

  const hoje = dataHojeIso();
  const termo = (filtro?.busca || "").trim().toLowerCase();

  return all.filter((item) => {
    if (filtro?.status && filtro.status !== "todos" && item.status !== filtro.status) return false;
    if (filtro?.plataforma && filtro.plataforma !== "todas" && item.plataforma !== filtro.plataforma) {
      return false;
    }
    if (filtro?.tipo && filtro.tipo !== "todos" && item.tipo !== filtro.tipo) return false;
    if (filtro?.patrocinado === "ativos" && !patrocinioEstaAtivo(item, hoje)) return false;
    if (filtro?.patrocinado === "solicitados" && !item.solicitou_patrocinio) return false;
    if (termo) {
      const texto = `${item.titulo} ${item.plataforma} ${item.vendedor_nome} ${item.cidade} ${item.jogos_interesse}`.toLowerCase();
      if (!texto.includes(termo)) return false;
    }
    return true;
  });
}

export function listarDeckPublicoJogos(opts?: {
  plataforma?: string;
  tipo?: TipoAnuncioJogo | "todos";
  busca?: string;
  sessao_id?: string;
  incluir_vistos?: boolean;
}): { deck: JogoAnuncio[]; total_aprovados: number } {
  const db = getDbJogos();
  const config = getConfigJogos();
  const aprovados = db
    .prepare("SELECT * FROM jogos_anuncios WHERE status = 'aprovado'")
    .all() as unknown as JogoAnuncio[];

  let vistos = new Set<string>();
  if (opts?.sessao_id && !opts.incluir_vistos) {
    const rows = db
      .prepare(
        "SELECT DISTINCT anuncio_id FROM jogos_interacoes WHERE sessao_id = ? AND acao IN ('like', 'pass', 'superlike')"
      )
      .all(opts.sessao_id) as Array<{ anuncio_id: string }>;
    vistos = new Set(rows.map((r) => r.anuncio_id));
  }

  const termo = (opts?.busca || "").trim().toLowerCase();
  const filtrados = aprovados.filter((item) => {
    if (vistos.has(item.id)) return false;
    if (opts?.plataforma && opts.plataforma !== "todas" && item.plataforma !== opts.plataforma) {
      return false;
    }
    if (opts?.tipo && opts.tipo !== "todos") {
      if (opts.tipo === "venda" && item.tipo === "troca") return false;
      if (opts.tipo === "troca" && item.tipo === "venda") return false;
      if (opts.tipo === "ambos" && item.tipo !== "ambos") return false;
    }
    if (termo) {
      const texto = `${item.titulo} ${item.plataforma} ${item.cidade} ${item.jogos_interesse} ${item.descricao}`.toLowerCase();
      if (!texto.includes(termo)) return false;
    }
    return true;
  });

  const deck = montarDeckJogos(filtrados, config.frequencia_patrocinado);
  return { deck, total_aprovados: aprovados.length };
}

export function atualizarAnuncioJogo(
  id: string,
  dados: Partial<
    Omit<JogoAnuncio, "id" | "criado_em" | "likes" | "passes" | "cliques_contato">
  >
): JogoAnuncio | null {
  const atual = buscarAnuncioJogo(id);
  if (!atual) return null;

  const db = getDbJogos();
  const agora = new Date().toISOString();
  const proximo: JogoAnuncio = {
    ...atual,
    ...dados,
    vendedor_whatsapp:
      dados.vendedor_whatsapp !== undefined
        ? normalizarWhatsappJogo(dados.vendedor_whatsapp)
        : atual.vendedor_whatsapp,
    atualizado_em: agora,
  };

  db.prepare(
    `UPDATE jogos_anuncios SET
      titulo = ?, plataforma = ?, tipo = ?, preco = ?, jogos_interesse = ?, estado = ?,
      midia = ?, cidade = ?, entrega = ?, descricao = ?, imagem_url = ?,
      vendedor_nome = ?, vendedor_whatsapp = ?, status = ?, motivo_rejeicao = ?,
      patrocinado = ?, patrocinio_nivel = ?, patrocinio_ate = ?, patrocinio_valor = ?,
      patrocinio_badge = ?, solicitou_patrocinio = ?, prioridade = ?, atualizado_em = ?
    WHERE id = ?`
  ).run(
    proximo.titulo.trim(),
    proximo.plataforma.trim(),
    proximo.tipo,
    Math.max(0, Number(proximo.preco || 0)),
    (proximo.jogos_interesse || "").trim(),
    proximo.estado,
    proximo.midia,
    (proximo.cidade || "").trim(),
    proximo.entrega,
    (proximo.descricao || "").trim(),
    (proximo.imagem_url || "").trim(),
    proximo.vendedor_nome.trim(),
    proximo.vendedor_whatsapp,
    proximo.status,
    (proximo.motivo_rejeicao || "").trim(),
    proximo.patrocinado ? 1 : 0,
    proximo.patrocinado ? proximo.patrocinio_nivel || "destaque" : "",
    (proximo.patrocinio_ate || "").trim().slice(0, 10),
    Math.max(0, Number(proximo.patrocinio_valor || 0)),
    (proximo.patrocinio_badge || "").trim(),
    proximo.solicitou_patrocinio ? 1 : 0,
    Math.round(Number(proximo.prioridade || 0)),
    agora,
    id
  );

  return buscarAnuncioJogo(id);
}

export function excluirAnuncioJogo(id: string): boolean {
  const db = getDbJogos();
  db.prepare("DELETE FROM jogos_interacoes WHERE anuncio_id = ?").run(id);
  const res = db.prepare("DELETE FROM jogos_anuncios WHERE id = ?").run(id);
  return Number(res.changes || 0) > 0;
}

export function registrarInteracaoJogo(
  anuncioId: string,
  sessaoId: string,
  acao: AcaoInteracaoJogo
): { ok: boolean; anuncio?: JogoAnuncio } {
  const anuncio = buscarAnuncioJogo(anuncioId);
  if (!anuncio || anuncio.status !== "aprovado") return { ok: false };

  const db = getDbJogos();
  const agora = new Date().toISOString();
  const sessaoLimpa = (sessaoId || "anon").slice(0, 80);

  db.prepare(
    "INSERT INTO jogos_interacoes (id, anuncio_id, sessao_id, acao, criado_em) VALUES (?, ?, ?, ?, ?)"
  ).run(gerarId("ji"), anuncioId, sessaoLimpa, acao, agora);

  if (acao === "like" || acao === "superlike") {
    db.prepare("UPDATE jogos_anuncios SET likes = likes + 1 WHERE id = ?").run(anuncioId);
  } else if (acao === "pass") {
    db.prepare("UPDATE jogos_anuncios SET passes = passes + 1 WHERE id = ?").run(anuncioId);
  } else if (acao === "contato") {
    db.prepare("UPDATE jogos_anuncios SET cliques_contato = cliques_contato + 1 WHERE id = ?").run(
      anuncioId
    );
  }

  return { ok: true, anuncio: buscarAnuncioJogo(anuncioId) || undefined };
}

export function contarJogosPendentes(): number {
  const db = getDbJogos();
  const row = db
    .prepare("SELECT COUNT(*) as total FROM jogos_anuncios WHERE status = 'pendente'")
    .get() as { total: number };
  return row.total || 0;
}

export function obterResumoJogos(): JogosResumo {
  const anuncios = listarAnunciosJogos();
  const hoje = dataHojeIso();

  let pendentes = 0;
  let aprovados = 0;
  let patrocinados_ativos = 0;
  let patrocinados_solicitados = 0;
  let vendidos = 0;
  let total_likes = 0;
  let total_contatos = 0;
  let receita_patrocinios = 0;

  for (const a of anuncios) {
    if (a.status === "pendente") pendentes++;
    if (a.status === "aprovado") aprovados++;
    if (a.status === "vendido") vendidos++;
    if (a.status === "aprovado" && patrocinioEstaAtivo(a, hoje)) patrocinados_ativos++;
    if (a.solicitou_patrocinio && !patrocinioEstaAtivo(a, hoje) && a.status !== "rejeitado" && a.status !== "vendido") {
      patrocinados_solicitados++;
    }
    total_likes += a.likes || 0;
    total_contatos += a.cliques_contato || 0;
    receita_patrocinios += Number(a.patrocinio_valor || 0);
  }

  return {
    pendentes,
    aprovados,
    patrocinados_ativos,
    patrocinados_solicitados,
    vendidos,
    total_likes,
    total_contatos,
    receita_patrocinios,
  };
}
