import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { getDb, type Marca } from "@/lib/db";
import { converterLinkAfiliado, desencurtarUrl } from "@/lib/afiliado";
import { finalizarLinkAfiliado } from "@/lib/shopee-api";
import { resolverMultitagParaMarca } from "@/lib/multitag-db";
import { ehContextoMultitag } from "@/lib/multitag-utils";
import { rastreioDoDestino } from "@/lib/rastreio";

export const dynamic = "force-dynamic";

/**
 * Converte uma URL de produto em link de afiliado usando as tags, cookies e APIs
 * configuradas no painel pega-oferta, com suporte a Multitag por contexto e destino.
 */
export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json(
      { erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." },
      { status: 401 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    url?: string;
    marca_id?: string;
    contexto?: string;
    destino_jid?: string;
  };

  const urlRaw = (body.url || "").trim();
  if (!urlRaw || !/^https?:\/\//i.test(urlRaw)) {
    return NextResponse.json({ erro: "URL valida obrigatoria." }, { status: 400 });
  }

  const db = getDb();
  const marca = (
    body.marca_id
      ? db.prepare("SELECT * FROM marcas WHERE id = ?").get(body.marca_id)
      : db.prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
  ) as Marca | undefined;

  if (!marca) {
    return NextResponse.json({ erro: "Marca nao encontrada." }, { status: 404 });
  }

  const contexto = ehContextoMultitag(body.contexto) ? body.contexto : "conversao";
  const destino = body.destino_jid?.trim()
    ? rastreioDoDestino(body.destino_jid.trim(), body.destino_jid.trim())
    : null;
  const { marcaEfetiva, tags, opcoesFinalizar } = resolverMultitagParaMarca(
    marca,
    contexto,
    destino
  );

  try {
    const expandida = await desencurtarUrl(urlRaw, { marcaId: marca.id });
    const conv = await finalizarLinkAfiliado(
      converterLinkAfiliado(expandida, marcaEfetiva),
      expandida,
      marca.id,
      opcoesFinalizar
    );

    return NextResponse.json({
      ok: true,
      url_original: expandida,
      url_afiliado: conv.urlAfiliado || expandida,
      loja: conv.loja,
      convertido: conv.convertido,
      contexto,
      tags_aplicadas: tags.origem,
    });
  } catch (e) {
    return NextResponse.json(
      { erro: e instanceof Error ? e.message : "Falha ao converter link de afiliado." },
      { status: 500 }
    );
  }
}
