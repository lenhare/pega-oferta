import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import {
  getMlApiConfig,
  limparMlApiConfig,
  montarUrlAutorizacaoMl,
  salvarMlApiConfig,
  testarConexaoMlApi,
} from "@/lib/mercadolivre-api";

export const dynamic = "force-dynamic";

function origemPublica(req: Request): string {
  const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0]?.trim();
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0]?.trim();
  if (proto && host) return `${proto}://${host}`;
  return new URL(req.url).origin;
}

function statusPayload(req: Request) {
  const cfg = getMlApiConfig();
  return {
    client_id: cfg.client_id,
    tem_secret: Boolean(cfg.client_secret),
    configurado: Boolean(cfg.client_id && cfg.client_secret),
    conectado: Boolean(cfg.access_token && (cfg.expires_at === 0 || Date.now() < cfg.expires_at || cfg.refresh_token)),
    tem_refresh_token: Boolean(cfg.refresh_token),
    expires_at: cfg.expires_at,
    redirect_uri: `${origemPublica(req)}/api/afiliados/mercadolivre/callback`,
  };
}

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });

  const url = new URL(req.url);
  if (url.searchParams.get("iniciar") === "1") {
    const cfg = getMlApiConfig();
    if (!cfg.client_id || !cfg.client_secret) {
      return NextResponse.json(
        { erro: "Salve o App ID e Client Secret antes de iniciar a autorizacao." },
        { status: 400 }
      );
    }
    const state = crypto.randomBytes(16).toString("hex");
    const redirectUri = `${origemPublica(req)}/api/afiliados/mercadolivre/callback`;
    const authUrl = montarUrlAutorizacaoMl(redirectUri, state);

    const res = NextResponse.redirect(authUrl);
    res.cookies.set("ml_oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      secure: redirectUri.startsWith("https://"),
      path: "/",
      maxAge: 600,
    });
    return res;
  }

  return NextResponse.json(statusPayload(req));
}

export async function POST(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    action?: "salvar" | "testar" | "limpar";
    client_id?: string;
    client_secret?: string;
  };

  if (body.action === "limpar") {
    limparMlApiConfig();
    return NextResponse.json({ ok: true, ...statusPayload(req) });
  }

  if (body.action === "salvar") {
    const updates: { client_id?: string; client_secret?: string } = {};
    if (body.client_id !== undefined) updates.client_id = body.client_id.trim();
    if (body.client_secret !== undefined && body.client_secret.trim()) {
      updates.client_secret = body.client_secret.trim();
    }
    salvarMlApiConfig(updates);
    return NextResponse.json({ ok: true, ...statusPayload(req) });
  }

  if (body.action === "testar") {
    const teste = await testarConexaoMlApi();
    return NextResponse.json({ ...statusPayload(req), teste }, { status: teste.ok ? 200 : 400 });
  }

  return NextResponse.json({ erro: 'Acao invalida. Use "salvar", "testar" ou "limpar".' }, { status: 400 });
}
