import { NextResponse } from "next/server";
import { getConfigOperacao, getDb, type Marca, type Oferta } from "@/lib/db";
import {
  ehMarcaPrincipal,
  lerConfigBanner,
  salvarConfigBanner,
  temConfigBannerPropria,
} from "@/lib/banner-config";
import { validarConfigBanner } from "@/lib/banner-tipos";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const db = getDb();
  const cfg = getConfigOperacao();
  const url = new URL(req.url);
  const marcaIdParam = (url.searchParams.get("marca_id") || "").trim();

  const marcasRaw = db
    .prepare("SELECT id, nome, slug FROM marcas WHERE ativa = 1 ORDER BY criado_em ASC")
    .all() as unknown as Array<Pick<Marca, "id" | "nome" | "slug">>;

  const marcas = marcasRaw.map((m, idx) => ({
    ...m,
    principal: idx === 0,
    tem_kit_proprio: temConfigBannerPropria(m.id),
  }));

  const marcaAtiva =
    marcas.find((m) => m.id === marcaIdParam) || marcas[0] || null;

  const marcaId = marcaAtiva?.id || null;
  const principal = ehMarcaPrincipal(marcaId);

  let exemplos = (
    marcaId
      ? db
          .prepare(
            "SELECT id, titulo, loja, preco, preco_antigo, desconto_pct, imagem_url FROM ofertas WHERE marca_id = ? AND length(imagem_url) > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 8"
          )
          .all(marcaId)
      : []
  ) as unknown as Array<
    Pick<Oferta, "id" | "titulo" | "loja" | "preco" | "preco_antigo" | "desconto_pct" | "imagem_url">
  >;

  if (exemplos.length === 0) {
    exemplos = db
      .prepare(
        "SELECT id, titulo, loja, preco, preco_antigo, desconto_pct, imagem_url FROM ofertas WHERE length(imagem_url) > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 8"
      )
      .all() as unknown as Array<
      Pick<Oferta, "id" | "titulo" | "loja" | "preco" | "preco_antigo" | "desconto_pct" | "imagem_url">
    >;
  }

  return NextResponse.json({
    marcas,
    marca_ativa: marcaAtiva,
    eh_marca_principal: principal,
    config: lerConfigBanner(marcaId),
    identidade: {
      nome_vitrine: cfg.nome_vitrine,
      arroba_marca: cfg.arroba_marca,
      logo_data_url: cfg.logo_data_url,
    },
    exemplos,
  });
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const marcaId =
    typeof body.marca_id === "string" && body.marca_id.trim()
      ? body.marca_id.trim()
      : null;

  const payloadConfig =
    body.config && typeof body.config === "object" ? body.config : body;

  const r = validarConfigBanner(payloadConfig);
  if ("erro" in r) {
    return NextResponse.json({ erro: r.erro }, { status: 400 });
  }
  const salvo = salvarConfigBanner(r.config, marcaId);
  return NextResponse.json({ ok: true, marca_id: marcaId, config: salvo });
}
