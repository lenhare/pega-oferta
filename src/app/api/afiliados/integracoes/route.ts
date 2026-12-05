import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import {
  getConfigAfiliadoApis,
  salvarConfigAfiliadoApis,
  statusIntegracoesAfiliados,
} from "@/lib/afiliado-config";
import {
  encurtarAliExpress,
  encurtarAmazonSiteStripe,
  encurtarMercadoLivre,
  limparCachesAfiliadoApis,
} from "@/lib/afiliado-apis";
import { lerTagMercadoLivre } from "@/lib/afiliado";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const marcaId = new URL(req.url).searchParams.get("marca_id") || undefined;
  return NextResponse.json(statusIntegracoesAfiliados(marcaId));
}

export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    marca_id?: string;
    plataforma?: "amazon" | "mercadolivre" | "aliexpress" | "playwright";
    cookie?: string;
    csrf?: string;
    tag?: string;
    user_agent?: string;
    app_key?: string;
    app_secret?: string;
    tracking_id?: string;
    playwright_url?: string;
    auto_cookie_refresh_enabled?: boolean;
    browser_user_agent?: string;
    limpar?: boolean;
    testar?: boolean;
    url_teste?: string;
  };

  const plataforma = body.plataforma;
  if (!plataforma) {
    return NextResponse.json({ erro: "Informe a plataforma." }, { status: 400 });
  }
  const marcaId = body.marca_id?.trim() || undefined;

  let teste: { ok: boolean; link?: string; erro?: string } | null = null;

  if (plataforma === "amazon") {
    if (body.limpar) {
      salvarConfigAfiliadoApis({ amazon_cookie: "", amazon_user_agent: "" }, marcaId);
    } else {
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.cookie !== undefined && body.cookie.trim()) updates.amazon_cookie = body.cookie.trim();
      if (body.user_agent !== undefined) updates.amazon_user_agent = body.user_agent.trim();
      salvarConfigAfiliadoApis(updates, marcaId);
    }
    limparCachesAfiliadoApis();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.amazon_cookie) {
      const tagTeste = (body.tag || "").trim() || "pegaoferta-20";
      const urlTeste =
        (body.url_teste || "").trim() || `https://www.amazon.com.br/dp/B09B8VGCR8?tag=${encodeURIComponent(tagTeste)}`;
      teste = await encurtarAmazonSiteStripe(urlTeste, marcaId);
    }
  } else if (plataforma === "mercadolivre") {
    if (body.limpar) {
      salvarConfigAfiliadoApis(
        {
          mercado_livre_cookie: "",
          mercado_livre_csrf: "",
          mercado_livre_tag: "",
          mercado_livre_user_agent: "",
        },
        marcaId
      );
    } else {
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.cookie !== undefined && body.cookie.trim()) updates.mercado_livre_cookie = body.cookie.trim();
      if (body.csrf !== undefined) updates.mercado_livre_csrf = body.csrf.trim();
      if (body.tag !== undefined) updates.mercado_livre_tag = body.tag.trim();
      if (body.user_agent !== undefined) updates.mercado_livre_user_agent = body.user_agent.trim();
      salvarConfigAfiliadoApis(updates, marcaId);
    }
    limparCachesAfiliadoApis();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.mercado_livre_cookie) {
      const tagExtraida = lerTagMercadoLivre(body.tag).word || cfg.mercado_livre_tag;
      const urlTeste = (body.url_teste || "").trim() || "https://www.mercadolivre.com.br/p/MLB19822959";
      teste = await encurtarMercadoLivre(urlTeste, tagExtraida, marcaId);
    }
  } else if (plataforma === "aliexpress") {
    if (body.limpar) {
      salvarConfigAfiliadoApis(
        {
          aliexpress_app_key: "",
          aliexpress_app_secret: "",
          aliexpress_tracking_id: "",
        },
        marcaId
      );
    } else {
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.app_key !== undefined) updates.aliexpress_app_key = body.app_key.trim();
      if (body.app_secret !== undefined && body.app_secret.trim()) updates.aliexpress_app_secret = body.app_secret.trim();
      if (body.tracking_id !== undefined) updates.aliexpress_tracking_id = body.tracking_id.trim();
      if (body.app_key !== undefined && !body.app_key.trim()) updates.aliexpress_app_secret = "";
      salvarConfigAfiliadoApis(updates, marcaId);
    }
    limparCachesAfiliadoApis();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.aliexpress_app_key && cfg.aliexpress_app_secret && cfg.aliexpress_tracking_id) {
      const urlTeste = (body.url_teste || "").trim() || "https://pt.aliexpress.com/item/1005006000000000.html";
      teste = await encurtarAliExpress(urlTeste, marcaId);
    }
  } else if (plataforma === "playwright") {
    const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
    if (body.playwright_url !== undefined) updates.playwright_url = body.playwright_url.trim();
    if (body.auto_cookie_refresh_enabled !== undefined) {
      updates.auto_cookie_refresh_enabled = Boolean(body.auto_cookie_refresh_enabled);
    }
    if (body.browser_user_agent !== undefined) updates.browser_user_agent = body.browser_user_agent.trim();
    salvarConfigAfiliadoApis(updates);
  }

  return NextResponse.json({
    ...statusIntegracoesAfiliados(marcaId),
    teste,
  });
}
