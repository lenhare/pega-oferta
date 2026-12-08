import { NextResponse } from "next/server";
import { getConfigOperacao, getDb, type Oferta } from "@/lib/db";
import { lerConfigBanner, salvarConfigBanner } from "@/lib/banner-config";
import { validarConfigBanner } from "@/lib/banner-tipos";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const cfg = getConfigOperacao();
  const exemplos = db
    .prepare(
      "SELECT id, titulo, loja, preco, preco_antigo, desconto_pct, imagem_url FROM ofertas WHERE length(imagem_url) > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 8"
    )
    .all() as unknown as Array<
    Pick<Oferta, "id" | "titulo" | "loja" | "preco" | "preco_antigo" | "desconto_pct" | "imagem_url">
  >;

  return NextResponse.json({
    config: lerConfigBanner(),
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
  const r = validarConfigBanner(body);
  if ("erro" in r) {
    return NextResponse.json({ erro: r.erro }, { status: 400 });
  }
  const salvo = salvarConfigBanner(r.config);
  return NextResponse.json({ ok: true, config: salvo });
}
