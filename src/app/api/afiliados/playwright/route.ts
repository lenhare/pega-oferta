import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { getConfigAfiliadoApis, getCookieStatus } from "@/lib/afiliado-config";
import {
  getChromiumExecutablePath,
  getPlaywrightWsUrl,
  refreshAmazonSession,
  refreshMercadoLivreSession,
  syncCookiesViaLocalBrowser,
  testPlaywrightConnection,
  type RefreshResult,
} from "@/lib/playwright-service";
import { limparCachesAfiliadoApis } from "@/lib/afiliado-apis";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });

  const marcaId = new URL(req.url).searchParams.get("marca_id") || undefined;
  const config = getConfigAfiliadoApis(marcaId);
  const wsUrl = getPlaywrightWsUrl(config);
  const cookieStatus = getCookieStatus(marcaId);
  const testResult = await testPlaywrightConnection(config);

  return NextResponse.json({
    ...testResult,
    marca_id: marcaId || null,
    wsUrl,
    cookieStatus,
    autoRefreshEnabled: config.auto_cookie_refresh_enabled,
    hasMLCookie: Boolean(config.mercado_livre_cookie),
    hasAmazonCookie: Boolean(config.amazon_cookie),
  });
}

export async function POST(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    action?: "test" | "refresh_cookies" | "refresh" | "sync_browser";
    platform?: "mercadolivre" | "amazon" | "all";
    marca_id?: string;
  };

  const marcaId = body.marca_id?.trim() || undefined;
  const config = getConfigAfiliadoApis(marcaId);
  const action = body.action || "test";
  const platform = body.platform || "all";

  if (action === "test") {
    const result = await testPlaywrightConnection(config);
    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  }

  if (action === "sync_browser") {
    const alvo = platform === "amazon" ? "amazon" : "mercadolivre";
    const temLocal = Boolean(getChromiumExecutablePath());
    const wsUrl = getPlaywrightWsUrl(config);

    // Em servidor/Docker sem Chrome local, mas com Playwright remoto conectado:
    // se ja existem cookies salvos (ex.: via Extensao Chrome), renova e valida a sessao pelo Playwright remoto.
    if (!temLocal && wsUrl) {
      const temCookie = alvo === "amazon" ? Boolean(config.amazon_cookie) : Boolean(config.mercado_livre_cookie);
      if (temCookie) {
        const result =
          alvo === "amazon"
            ? await refreshAmazonSession(config, marcaId)
            : await refreshMercadoLivreSession(config, marcaId);
        if (result.success) limparCachesAfiliadoApis();
        return NextResponse.json(result, { status: result.success ? 200 : 400 });
      }
      return NextResponse.json(
        {
          success: false,
          reason: "no_cookie_remote",
          message:
            "Playwright remoto conectado, mas esta marca ainda não tem cookie salvo. Use primeiro 'Sincronizar cookies' na Extensão Chrome (ou cole o cookie) para o Playwright remoto poder validar e renovar a sessão.",
        },
        { status: 400 }
      );
    }

    const result = await syncCookiesViaLocalBrowser(alvo, marcaId);
    if (result.success) limparCachesAfiliadoApis();
    return NextResponse.json(result, { status: result.success ? 200 : 400 });
  }

  if (action === "refresh_cookies" || action === "refresh") {
    const results: { mercadolivre?: RefreshResult; amazon?: RefreshResult } = {};

    if (platform === "mercadolivre" || platform === "all") {
      results.mercadolivre = config.mercado_livre_cookie
        ? await refreshMercadoLivreSession(config, marcaId)
        : { success: false, reason: "no_cookie", message: "Nenhum cookie do Mercado Livre cadastrado." };
    }

    if (platform === "amazon" || platform === "all") {
      results.amazon = config.amazon_cookie
        ? await refreshAmazonSession(config, marcaId)
        : { success: false, reason: "no_cookie", message: "Nenhum cookie da Amazon cadastrado." };
    }

    const mlOk = Boolean(results.mercadolivre?.success);
    const amzOk = Boolean(results.amazon?.success);
    const ok = platform === "amazon" ? amzOk : platform === "mercadolivre" ? mlOk : mlOk || amzOk;

    let message = "";
    if (platform === "amazon") {
      message = results.amazon?.message || "Falha na renovacao dos cookies da Amazon.";
    } else if (platform === "mercadolivre") {
      message = results.mercadolivre?.message || "Falha na renovacao dos cookies do Mercado Livre.";
    } else {
      const parts: string[] = [];
      if (mlOk) parts.push(`Mercado Livre (${results.mercadolivre?.cookieCount || 0} cookies)`);
      if (amzOk) parts.push(`Amazon (${results.amazon?.cookieCount || 0} cookies)`);
      message =
        parts.length > 0
          ? `Cookies renovados: ${parts.join(", ")}.`
          : results.mercadolivre?.message || results.amazon?.message || "Falha na renovacao dos cookies.";
    }

    return NextResponse.json({ success: ok, results, message }, { status: ok ? 200 : 400 });
  }

  return NextResponse.json({ erro: 'Acao nao reconhecida. Use "test", "sync_browser" ou "refresh_cookies".' }, { status: 400 });
}
