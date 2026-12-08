import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { getDb, type Marca } from "@/lib/db";
import { converterLinkAfiliado, desencurtarUrl } from "@/lib/afiliado";
import { finalizarLinkAfiliado } from "@/lib/shopee-api";

export const dynamic = "force-dynamic";

/**
 * Converte uma URL de produto em link de afiliado usando as tags, cookies e APIs
 * configuradas no painel pega-oferta.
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

  try {
    const expandida = await desencurtarUrl(urlRaw, { marcaId: marca.id });
    const conv = await finalizarLinkAfiliado(converterLinkAfiliado(expandida, marca), expandida, marca.id);

    return NextResponse.json({
      ok: true,
      url_original: expandida,
      url_afiliado: conv.urlAfiliado || expandida,
      loja: conv.loja,
      convertido: conv.convertido,
    });
  } catch (e) {
    return NextResponse.json(
      { erro: e instanceof Error ? e.message : "Falha ao converter link de afiliado." },
      { status: 500 }
    );
  }
}
