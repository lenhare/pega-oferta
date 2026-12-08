import { NextResponse } from "next/server";
import {
  criarPostagemAgendada,
  listarPostagensAgendadas,
  type InputPostagemAgendada,
} from "@/lib/agendador";

export const dynamic = "force-dynamic";

export async function GET() {
  const postagens = listarPostagensAgendadas();
  return NextResponse.json({ postagens });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as InputPostagemAgendada;
    const postagem = criarPostagemAgendada(body);
    return NextResponse.json({ postagem }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { erro: e instanceof Error ? e.message : "Não foi possível criar a postagem agendada." },
      { status: 400 }
    );
  }
}
