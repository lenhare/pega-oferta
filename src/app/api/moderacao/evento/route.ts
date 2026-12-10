import { NextResponse } from "next/server";
import { ehChamadaInterna } from "@/lib/segredo-interno";
import { processarEventoModeracao, type EventoMensagemModeracao } from "@/lib/moderacao-motor";

export const dynamic = "force-dynamic";

/** Endpoint interno chamado pelo servico local do WhatsApp quando chega mensagem em grupo moderado. */
export async function POST(req: Request) {
  if (!ehChamadaInterna(req.headers)) {
    return NextResponse.json({ erro: "Acesso interno restrito." }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as EventoMensagemModeracao | null;
  if (!body?.jid || !body?.msg_key?.id || typeof body.texto !== "string") {
    return NextResponse.json({ erro: "Evento de moderacao invalido." }, { status: 400 });
  }

  const resultado = await processarEventoModeracao(body);
  return NextResponse.json({ ok: true, ...resultado });
}
