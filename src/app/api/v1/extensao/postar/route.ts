import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { getDb, type Conexao } from "@/lib/db";
import { emModoTeste, MSG_MODO_TESTE } from "@/lib/disparador";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

function markdownParaHtmlTelegram(md: string): string {
  let html = (md || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*([^*]+)\*/g, "<b>$1</b>");
  html = html.replace(/~([^~]+)~/g, "<s>$1</s>");
  html = html.replace(/(^|\s)_([^_]+)_(\s|$)/g, "$1<i>$2</i>$3");
  return html;
}

/**
 * Posta diretamente do Painel Lateral da Extensao para Telegram (com banner base64 ou imagem_url)
 * ou WhatsApp (com banner base64 ou imagem_url).
 */
export async function POST(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json(
      { erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." },
      { status: 401 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    canal?: "telegram" | "whatsapp";
    destino?: string;
    conexao_id?: string;
    instancia?: string;
    texto?: string;
    imagem_base64?: string;
    imagem_url?: string;
  };

  const canal = body.canal;
  const texto = (body.texto || "").trim();
  if (!canal || (canal !== "telegram" && canal !== "whatsapp")) {
    return NextResponse.json({ erro: "Canal invalido. Use 'telegram' ou 'whatsapp'." }, { status: 400 });
  }
  if (!texto) {
    return NextResponse.json({ erro: "Texto obrigatorio." }, { status: 400 });
  }

  if (emModoTeste()) {
    return NextResponse.json({
      ok: true,
      simulado: true,
      mensagem: `${MSG_MODO_TESTE} (${canal})`,
    });
  }

  const db = getDb();

  if (canal === "telegram") {
    let conexao: Conexao | undefined;
    if (body.conexao_id) {
      conexao = db
        .prepare("SELECT * FROM conexoes WHERE id = ? AND tipo = 'telegram' AND ativa = 1")
        .get(body.conexao_id) as Conexao | undefined;
    }
    if (!conexao && body.destino) {
      conexao = db
        .prepare("SELECT * FROM conexoes WHERE destino = ? AND tipo = 'telegram' AND ativa = 1 LIMIT 1")
        .get(body.destino) as Conexao | undefined;
    }
    if (!conexao) {
      conexao = db
        .prepare("SELECT * FROM conexoes WHERE tipo = 'telegram' AND ativa = 1 ORDER BY criado_em ASC LIMIT 1")
        .get() as Conexao | undefined;
    }

    if (!conexao?.token) {
      return NextResponse.json(
        { erro: "Nenhuma conexao Telegram ativa com token configurada no painel." },
        { status: 400 }
      );
    }

    const chatId = (body.destino || conexao.destino || "").trim();
    if (!chatId) {
      return NextResponse.json({ erro: "Chat ID do Telegram nao informado." }, { status: 400 });
    }

    const captionHtml = markdownParaHtmlTelegram(texto);
    const podeMandarFoto = captionHtml.length <= 1024;
    const base64Limpo = (body.imagem_base64 || "").replace(/^data:image\/\w+;base64,/, "").trim();

    try {
      let res: Response;
      if (base64Limpo && podeMandarFoto) {
        const buf = Buffer.from(base64Limpo, "base64");
        const form = new FormData();
        form.append("chat_id", chatId);
        form.append("photo", new Blob([buf], { type: "image/jpeg" }), "banner.jpg");
        form.append("caption", captionHtml);
        form.append("parse_mode", "HTML");
        res = await fetch(`https://api.telegram.org/bot${conexao.token}/sendPhoto`, {
          method: "POST",
          body: form,
        });
      } else if (body.imagem_url && podeMandarFoto) {
        res = await fetch(`https://api.telegram.org/bot${conexao.token}/sendPhoto`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            photo: body.imagem_url,
            caption: captionHtml,
            parse_mode: "HTML",
          }),
        });
      } else {
        res = await fetch(`https://api.telegram.org/bot${conexao.token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: captionHtml,
            parse_mode: "HTML",
          }),
        });
      }

      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      if (!res.ok || !data.ok) {
        return NextResponse.json(
          { erro: data.description || `Telegram retornou HTTP ${res.status}` },
          { status: 502 }
        );
      }

      return NextResponse.json({ ok: true, mensagem: "Promoção postada no Telegram!" });
    } catch (e) {
      return NextResponse.json(
        { erro: e instanceof Error ? e.message : "Falha ao enviar para o Telegram." },
        { status: 502 }
      );
    }
  }

  // WhatsApp (via Baileys)
  let destinoWa = (body.destino || "").trim();
  let instanciaWa = (body.instancia || "").trim();

  if (!destinoWa) {
    const cnxWa = db
      .prepare("SELECT destino, instancia FROM conexoes WHERE tipo = 'whatsapp_baileys' AND ativa = 1 ORDER BY criado_em ASC LIMIT 1")
      .get() as { destino?: string; instancia?: string } | undefined;
    destinoWa = (cnxWa?.destino || "").trim();
    if (!instanciaWa) instanciaWa = (cnxWa?.instancia || "").trim();
  }

  if (!destinoWa) {
    return NextResponse.json(
      { erro: "Selecione um grupo/canal do WhatsApp ou configure uma conexao padrao no painel." },
      { status: 400 }
    );
  }

  try {
    const res = await fetch(`${WA_URL}/enviar`, {
      method: "POST",
      signal: AbortSignal.timeout(100_000),
      headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
      body: JSON.stringify({
        destino: destinoWa,
        texto,
        ...(instanciaWa ? { instancia: instanciaWa } : {}),
        ...(body.imagem_base64 ? { imagem_base64: body.imagem_base64 } : {}),
        ...(!body.imagem_base64 && body.imagem_url ? { imagem_url: body.imagem_url } : {}),
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
    if (!res.ok || !data.ok) {
      return NextResponse.json(
        { erro: data.erro || `WhatsApp retornou HTTP ${res.status}` },
        { status: 502 }
      );
    }

    return NextResponse.json({ ok: true, mensagem: "Promoção enviada para o WhatsApp!" });
  } catch (e) {
    return NextResponse.json(
      { erro: e instanceof Error ? e.message : "Servico WhatsApp offline." },
      { status: 503 }
    );
  }
}
