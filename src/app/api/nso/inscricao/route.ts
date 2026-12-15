import { NextResponse } from "next/server";
import { adicionarFilaNso, listarFilaNso } from "@/lib/nso-db";
import { normalizarWhatsappNso } from "@/lib/nso-utils";
import { INSTANCIA_MODERADOR } from "@/lib/moderacao-db";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

async function obterNumeroWaModerador(): Promise<string> {
  try {
    const res = await fetch(`${WA_URL}/status?instancia=${encodeURIComponent(INSTANCIA_MODERADOR)}`, {
      headers: cabecalhosWhatsapp(),
      signal: AbortSignal.timeout(1_500),
      cache: "no-store",
    });
    if (!res.ok) return "";
    const st = (await res.json().catch(() => ({}))) as { estado?: string; numero?: string | null };
    return st.estado === "conectado" && st.numero ? normalizarWhatsappNso(st.numero) : "";
  } catch {
    return "";
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    nome?: string;
    whatsapp?: string;
    email_nintendo?: string;
    topa_adm?: boolean;
    aceitou_regras?: boolean;
    observacoes?: string;
  };

  const nome = (body.nome || "").trim();
  const wa = normalizarWhatsappNso(body.whatsapp || "");
  const email = (body.email_nintendo || "").trim().toLowerCase();

  if (nome.length < 2) {
    return NextResponse.json({ erro: "Informe seu nome completo." }, { status: 400 });
  }
  if (wa.length < 10) {
    return NextResponse.json({ erro: "Informe um número de WhatsApp válido com DDD." }, { status: 400 });
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ erro: "Informe um e-mail válido da sua conta Nintendo." }, { status: 400 });
  }
  if (!body.aceitou_regras) {
    return NextResponse.json({ erro: "Aceite as regras do grupo família para continuar." }, { status: 400 });
  }

  const jaNaFila = listarFilaNso().find(
    (item) => item.status === "aguardando" && normalizarWhatsappNso(item.whatsapp) === wa
  );
  if (jaNaFila) {
    return NextResponse.json(
      { erro: "Este WhatsApp já está na fila de espera! Aguarde o contato do gestor." },
      { status: 409 }
    );
  }

  const criado = adicionarFilaNso({
    nome,
    whatsapp: wa,
    email_nintendo: email,
    topa_adm: Boolean(body.topa_adm),
    compliance_regras: true,
    observacoes: body.observacoes || "",
  });

  const waModerador = await obterNumeroWaModerador();

  return NextResponse.json(
    {
      ok: true,
      id: criado.id,
      whatsapp_moderador: waModerador || null,
      mensagem: "Inscrição recebida! Você entrou na fila de espera e será chamado no WhatsApp assim que fechar a próxima família.",
    },
    { status: 201 }
  );
}
