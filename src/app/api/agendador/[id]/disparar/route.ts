import { NextResponse } from "next/server";
import { dispararPostagemAgendada } from "@/lib/agendador";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const res = await dispararPostagemAgendada(id, true);
  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
