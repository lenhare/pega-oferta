import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { markCookieStatus, salvarConfigAfiliadoApis } from "@/lib/afiliado-config";
import { limparCachesAfiliadoApis } from "@/lib/afiliado-apis";

export const dynamic = "force-dynamic";

/**
 * Endpoint chamado pela Extensao Chrome para sincronizar cookies da Amazon e do Mercado Livre
 * direto do navegador do usuario em 1 clique (funciona tanto local quanto em VPS/Docker remoto).
 */
export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json(
      { erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." },
      { status: 401 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    marca_id?: string;
    amazon_cookie?: string;
    mercado_livre_cookie?: string;
    mercado_livre_csrf?: string;
    user_agent?: string;
  };

  const marcaId = body.marca_id?.trim() || undefined;
  const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
  const sincronizados: string[] = [];

  if (body.amazon_cookie && body.amazon_cookie.trim()) {
    updates.amazon_cookie = body.amazon_cookie.trim();
    if (body.user_agent?.trim()) updates.amazon_user_agent = body.user_agent.trim();
    markCookieStatus("amazon", true, null, true, marcaId);
    sincronizados.push("Amazon");
  }

  if (body.mercado_livre_cookie && body.mercado_livre_cookie.trim()) {
    updates.mercado_livre_cookie = body.mercado_livre_cookie.trim();
    if (body.mercado_livre_csrf?.trim()) {
      updates.mercado_livre_csrf = body.mercado_livre_csrf.trim();
    }
    if (body.user_agent?.trim()) updates.mercado_livre_user_agent = body.user_agent.trim();
    markCookieStatus("mercadolivre", true, null, true, marcaId);
    sincronizados.push("Mercado Livre");
  }

  if (body.user_agent?.trim()) {
    updates.browser_user_agent = body.user_agent.trim();
  }

  if (sincronizados.length === 0) {
    return NextResponse.json(
      { erro: "Nenhum cookie encontrado. Faca login na Amazon ou no Mercado Livre neste navegador antes de sincronizar." },
      { status: 400 }
    );
  }

  salvarConfigAfiliadoApis(updates, marcaId);
  limparCachesAfiliadoApis();

  return NextResponse.json({
    ok: true,
    sincronizados,
    mensagem: `Cookies sincronizados: ${sincronizados.join(" e ")}!`,
  });
}
