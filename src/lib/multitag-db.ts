import { getDb, type Marca } from "./db";
import {
  aplicarTagsNaMarca,
  CONTEXTOS_MULTITAG,
  resolverTagsEfetivas,
  validarDadosPerfilMultitag,
  type ContextoMultitag,
  type OverrideDestinoMultitag,
  type PerfilMultitag,
  type TagsResolvidas,
} from "./multitag-utils";

let multitagPronto = false;

export function getDbMultitag() {
  const db = getDb();
  if (multitagPronto) return db;

  db.exec(`
    CREATE TABLE IF NOT EXISTS multitag_contextos (
      contexto TEXT PRIMARY KEY,
      ativo INTEGER NOT NULL DEFAULT 1,
      amazon_tag TEXT NOT NULL DEFAULT '',
      ml_word TEXT NOT NULL DEFAULT '',
      ml_tool TEXT NOT NULL DEFAULT '',
      shopee_subid TEXT NOT NULL DEFAULT '',
      aliexpress_tracking_id TEXT NOT NULL DEFAULT '',
      awin_clickref TEXT NOT NULL DEFAULT '',
      observacoes TEXT NOT NULL DEFAULT '',
      atualizado_em TEXT NOT NULL
    );
  `);

  // Garante coluna aliexpress_tracking_id em rastreio_destinos (caso ja exista)
  try {
    db.exec("ALTER TABLE rastreio_destinos ADD COLUMN aliexpress_tracking_id TEXT NOT NULL DEFAULT ''");
  } catch {
    /* tabela ainda nao existe ou coluna ja existe */
  }

  multitagPronto = true;
  return db;
}

interface LinhaPerfilMultitag {
  contexto: string;
  ativo: number;
  amazon_tag: string;
  ml_word: string;
  ml_tool: string;
  shopee_subid: string;
  aliexpress_tracking_id: string;
  awin_clickref: string;
  observacoes: string;
  atualizado_em: string;
}

function perfilVazio(contexto: ContextoMultitag): PerfilMultitag {
  return {
    contexto,
    ativo: true,
    amazon_tag: "",
    ml_word: "",
    ml_tool: "",
    shopee_subid: "",
    aliexpress_tracking_id: "",
    awin_clickref: "",
    observacoes: "",
    atualizado_em: "",
  };
}

function mapLinha(row: LinhaPerfilMultitag): PerfilMultitag {
  return {
    contexto: row.contexto as ContextoMultitag,
    ativo: Boolean(row.ativo),
    amazon_tag: row.amazon_tag || "",
    ml_word: row.ml_word || "",
    ml_tool: row.ml_tool || "",
    shopee_subid: row.shopee_subid || "",
    aliexpress_tracking_id: row.aliexpress_tracking_id || "",
    awin_clickref: row.awin_clickref || "",
    observacoes: row.observacoes || "",
    atualizado_em: row.atualizado_em || "",
  };
}

export function listarPerfisMultitag(): PerfilMultitag[] {
  const db = getDbMultitag();
  const rows = db.prepare("SELECT * FROM multitag_contextos").all() as unknown as LinhaPerfilMultitag[];
  const porCtx = new Map(rows.map((r) => [r.contexto, mapLinha(r)]));
  return CONTEXTOS_MULTITAG.map((ctx) => porCtx.get(ctx) || perfilVazio(ctx));
}

export function obterPerfilMultitag(contexto: ContextoMultitag): PerfilMultitag {
  const db = getDbMultitag();
  const row = db
    .prepare("SELECT * FROM multitag_contextos WHERE contexto = ?")
    .get(contexto) as LinhaPerfilMultitag | undefined;
  return row ? mapLinha(row) : perfilVazio(contexto);
}

export function salvarPerfilMultitag(
  contexto: ContextoMultitag,
  dados: {
    ativo?: boolean;
    amazon_tag?: string;
    ml_link?: string;
    ml_word?: string;
    ml_tool?: string;
    limpar_ml?: boolean;
    shopee_subid?: string;
    aliexpress_tracking_id?: string;
    awin_clickref?: string;
    observacoes?: string;
  }
): { erro: string | null; perfil?: PerfilMultitag } {
  const validado = validarDadosPerfilMultitag(dados);
  if (validado.erro) return { erro: validado.erro };

  const atual = obterPerfilMultitag(contexto);
  const proximo: PerfilMultitag = {
    contexto,
    ativo: dados.ativo !== undefined ? Boolean(dados.ativo) : atual.ativo,
    amazon_tag: validado.amazon_tag !== undefined ? validado.amazon_tag : atual.amazon_tag,
    ml_word: validado.ml_word !== undefined ? validado.ml_word : atual.ml_word,
    ml_tool: validado.ml_tool !== undefined ? validado.ml_tool : atual.ml_tool,
    shopee_subid: validado.shopee_subid !== undefined ? validado.shopee_subid : atual.shopee_subid,
    aliexpress_tracking_id:
      validado.aliexpress_tracking_id !== undefined
        ? validado.aliexpress_tracking_id
        : atual.aliexpress_tracking_id,
    awin_clickref:
      validado.awin_clickref !== undefined ? validado.awin_clickref : atual.awin_clickref,
    observacoes:
      dados.observacoes !== undefined ? dados.observacoes.trim().slice(0, 240) : atual.observacoes,
    atualizado_em: new Date().toISOString(),
  };

  const db = getDbMultitag();
  db.prepare(
    `INSERT INTO multitag_contextos (
      contexto, ativo, amazon_tag, ml_word, ml_tool, shopee_subid,
      aliexpress_tracking_id, awin_clickref, observacoes, atualizado_em
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(contexto) DO UPDATE SET
      ativo = excluded.ativo,
      amazon_tag = excluded.amazon_tag,
      ml_word = excluded.ml_word,
      ml_tool = excluded.ml_tool,
      shopee_subid = excluded.shopee_subid,
      aliexpress_tracking_id = excluded.aliexpress_tracking_id,
      awin_clickref = excluded.awin_clickref,
      observacoes = excluded.observacoes,
      atualizado_em = excluded.atualizado_em`
  ).run(
    proximo.contexto,
    proximo.ativo ? 1 : 0,
    proximo.amazon_tag,
    proximo.ml_word,
    proximo.ml_tool,
    proximo.shopee_subid,
    proximo.aliexpress_tracking_id,
    proximo.awin_clickref,
    proximo.observacoes,
    proximo.atualizado_em
  );

  return { erro: null, perfil: obterPerfilMultitag(contexto) };
}

export interface OpcoesFinalizarMultitag {
  shopeeSubIds?: string[];
  aliexpressTrackingId?: string;
  awinClickref?: string;
}

/**
 * Resolve as tags para um fluxo (ex.: clonagem, conversao, coletor, vitrine)
 * e devolve a marca ajustada + opcoes prontas para finalizarLinkAfiliado().
 */
export function resolverMultitagParaMarca<T extends Pick<Marca, "amazon_tag" | "shopee_id" | "mercadolivre_tag" | "aliexpress_id" | "awin_id">>(
  marca: T,
  contexto?: ContextoMultitag | null,
  destino?: OverrideDestinoMultitag | null
): {
  marcaEfetiva: T;
  tags: TagsResolvidas;
  opcoesFinalizar: OpcoesFinalizarMultitag;
} {
  const perfil = contexto ? obterPerfilMultitag(contexto) : null;
  const tags = resolverTagsEfetivas({ marca, contexto: perfil, destino });
  const marcaEfetiva = aplicarTagsNaMarca(marca, tags);

  const opcoesFinalizar: OpcoesFinalizarMultitag = {
    shopeeSubIds: tags.shopee_subid ? ["pegaoferta", tags.shopee_subid] : undefined,
    aliexpressTrackingId:
      tags.origem.aliexpress === "destino" || tags.origem.aliexpress === "contexto"
        ? tags.aliexpress_tracking_id
        : undefined,
    awinClickref: tags.awin_clickref || undefined,
  };

  return { marcaEfetiva, tags, opcoesFinalizar };
}
