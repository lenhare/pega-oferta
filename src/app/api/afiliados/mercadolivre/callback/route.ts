import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { trocarCodigoOAuthMl } from "@/lib/mercadolivre-api";

export const dynamic = "force-dynamic";

function origemPublica(req: Request): string {
  const proto = (req.headers.get("x-forwarded-proto") || "").split(",")[0]?.trim();
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0]?.trim();
  if (proto && host) return `${proto}://${host}`;
  return new URL(req.url).origin;
}

export async function GET(req: Request) {
  const base = origemPublica(req);
  if (!(await usuarioAtual())) {
    return NextResponse.redirect(`${base}/entrar`);
  }

  const url = new URL(req.url);
  const code = (url.searchParams.get("code") || "").trim();
  const state = (url.searchParams.get("state") || "").trim();
  const error = (url.searchParams.get("error") || "").trim();

  const redirecionar = (status: "ok" | "erro", msg?: string) => {
    const destino = new URL("/marcas", base);
    destino.searchParams.set("ml_oauth", status);
    if (msg) destino.searchParams.set("ml_msg", msg.slice(0, 180));
    const res = NextResponse.redirect(destino.toString());
    res.cookies.delete("ml_oauth_state");
    return res;
  };

  if (error) {
    return redirecionar("erro", `Autorizacao cancelada ou recusada: ${error}`);
  }

  if (!code) {
    return redirecionar("erro", "Codigo de autorizacao ausente no retorno do Mercado Livre.");
  }

  const cookieStore = await cookies();
  const expectedState = cookieStore.get("ml_oauth_state")?.value || "";
  if (!expectedState || !state || expectedState !== state) {
    return redirecionar("erro", "Estado OAuth invalido ou expirado. Tente autorizar novamente.");
  }

  const redirectUri = `${base}/api/afiliados/mercadolivre/callback`;
  const r = await trocarCodigoOAuthMl(code, redirectUri);
  if (!r.ok) {
    return redirecionar("erro", r.erro);
  }

  return redirecionar("ok", "API oficial do Mercado Livre autorizada com sucesso!");
}
