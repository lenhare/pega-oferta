import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import {
  credenciaisShopee,
  gerarLinkCurtoShopee,
  salvarCredenciaisShopee,
  statusShopeeApi,
} from "@/lib/shopee-api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const marcaId = new URL(req.url).searchParams.get("marca_id") || undefined;
  return NextResponse.json(statusShopeeApi(marcaId));
}

/** Salva AppID e Secret da marca (ou global) e ja testa gerando um link curto de verdade. */
export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { app_id?: string; secret?: string; marca_id?: string };
  const marcaId = body.marca_id?.trim() || undefined;
  salvarCredenciaisShopee(body.app_id || "", body.secret, marcaId);
  const status = statusShopeeApi(marcaId);
  if (!status.configurado) return NextResponse.json({ ...status, teste: null });
  const teste = await gerarLinkCurtoShopee("https://shopee.com.br/", credenciaisShopee(marcaId));
  return NextResponse.json({ ...status, teste });
}
