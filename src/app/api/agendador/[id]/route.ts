import { NextResponse } from "next/server";
import {
  atualizarPostagemAgendada,
  excluirPostagemAgendada,
  type InputPostagemAgendada,
} from "@/lib/agendador";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const body = (await req.json().catch(() => ({}))) as InputPostagemAgendada;
    const postagem = atualizarPostagemAgendada(id, body);
    if (!postagem) {
      return NextResponse.json({ erro: "Postagem agendada não encontrada." }, { status: 404 });
    }
    return NextResponse.json({ postagem });
  } catch (e) {
    return NextResponse.json(
      { erro: e instanceof Error ? e.message : "Não foi possível atualizar a postagem agendada." },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ok = excluirPostagemAgendada(id);
  if (!ok) {
    return NextResponse.json({ erro: "Postagem agendada não encontrada." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
