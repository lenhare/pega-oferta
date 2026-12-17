import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { registrarInteracaoJogo } from "@/lib/jogos-db";

export const dynamic = "force-dynamic";

const schemaInteracao = z.object({
  anuncio_id: z.string().trim().min(1),
  sessao_id: z.string().trim().min(1).max(80),
  acao: z.enum(["like", "pass", "superlike", "contato"]),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schemaInteracao.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ ok: false, erro: "Dados de interação inválidos." }, { status: 400 });
    }

    const res = registrarInteracaoJogo(
      parsed.data.anuncio_id,
      parsed.data.sessao_id,
      parsed.data.acao
    );

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, erro: "Anúncio não encontrado ou indisponível." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      likes: res.anuncio?.likes ?? 0,
      passes: res.anuncio?.passes ?? 0,
      cliques_contato: res.anuncio?.cliques_contato ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao registrar interação." },
      { status: 500 }
    );
  }
}
