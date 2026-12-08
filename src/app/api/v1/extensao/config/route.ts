import { NextResponse } from "next/server";
import { autenticarApiV1 } from "@/lib/api-tokens";
import { getConfigOperacao, getDb, type Conexao, type Marca } from "@/lib/db";
import { lerConfigBanner } from "@/lib/banner-config";
import { getDbV4 } from "@/lib/db-v4";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

/**
 * Retorna configuracoes de marcas, canais Telegram, grupos WhatsApp e identidade visual
 * para sincronizacao direta com o Painel Lateral da Extensao Chrome.
 */
export async function GET(req: Request) {
  if (!autenticarApiV1(req).ok) {
    return NextResponse.json(
      { erro: "Token de API invalido ou ausente. Envie Authorization: Bearer po_live_..." },
      { status: 401 }
    );
  }

  const db = getDbV4();
  const cfg = getConfigOperacao();

  const marcas = db
    .prepare(
      "SELECT id, nome, slug, amazon_tag, shopee_id, mercadolivre_tag, aliexpress_id, awin_id, template_mensagem, ativa FROM marcas WHERE ativa = 1 ORDER BY criado_em ASC"
    )
    .all() as unknown as Marca[];

  const conexoes = db
    .prepare("SELECT id, tipo, nome, marca_id, destino, instancia, ativa FROM conexoes WHERE ativa = 1 ORDER BY criado_em ASC")
    .all() as unknown as Conexao[];

  const telegram_canais = conexoes
    .filter((c) => c.tipo === "telegram" && c.destino)
    .map((c) => ({
      id: c.id,
      nome: c.nome || c.destino,
      marca_id: c.marca_id,
      chat_id: c.destino,
    }));

  const whatsapp_canais: Array<{ id: string; nome: string; chat_id: string; instancia?: string; origem: string }> = [];
  const vistosWa = new Set<string>();

  // 1. Grupos salvos na esteira (grupos_auto)
  try {
    const gruposAuto = db
      .prepare("SELECT jid, nome, instancia FROM grupos_auto WHERE ativo = 1 AND jid NOT LIKE 'buffer:%' AND jid NOT LIKE 'conexao:%' ORDER BY nome ASC")
      .all() as Array<{ jid: string; nome: string; instancia: string }>;
    for (const g of gruposAuto) {
      if (g.jid && !vistosWa.has(g.jid)) {
        vistosWa.add(g.jid);
        whatsapp_canais.push({
          id: g.jid,
          nome: g.nome || g.jid,
          chat_id: g.jid,
          instancia: g.instancia || "",
          origem: "esteira",
        });
      }
    }
  } catch {
    /* tabela pode nao existir em bancos antigos */
  }

  // 2. Conexoes WhatsApp cadastradas
  for (const c of conexoes) {
    if (
      (c.tipo === "whatsapp_baileys" || c.tipo === "whatsapp_evolution" || c.tipo === "whatsapp_zapi") &&
      c.destino &&
      !vistosWa.has(c.destino)
    ) {
      vistosWa.add(c.destino);
      whatsapp_canais.push({
        id: c.id,
        nome: c.nome || c.destino,
        chat_id: c.destino,
        instancia: c.instancia || "",
        origem: c.tipo,
      });
    }
  }

  // 3. Grupos ao vivo do servico Baileys (se online)
  try {
    const grRes = await fetch(`${WA_URL}/grupos?instancia=todas`, {
      cache: "no-store",
      headers: cabecalhosWhatsapp(),
      signal: AbortSignal.timeout(3000),
    });
    if (grRes.ok) {
      const grData = (await grRes.json()) as { grupos?: Array<{ jid?: string; id?: string; nome?: string; instancia?: string }> };
      for (const g of grData.grupos || []) {
        const jid = (g.jid || g.id || "").trim();
        if (jid && !vistosWa.has(jid)) {
          vistosWa.add(jid);
          whatsapp_canais.push({
            id: jid,
            nome: g.nome || jid,
            chat_id: jid,
            instancia: g.instancia || "",
            origem: "baileys",
          });
        }
      }
    }
  } catch {
    /* Baileys offline: segue com o que ha no banco */
  }

  const banners_por_marca: Record<string, ReturnType<typeof lerConfigBanner>> = {};
  for (const m of marcas) {
    banners_por_marca[m.id] = lerConfigBanner(m.id);
  }

  return NextResponse.json({
    ok: true,
    identidade: {
      nome_vitrine: cfg.nome_vitrine,
      subtitulo_vitrine: cfg.subtitulo_vitrine,
      arroba_marca: cfg.arroba_marca,
      logo_data_url: cfg.logo_data_url,
      modo_teste: cfg.modo_teste,
    },
    banner: lerConfigBanner(marcas[0]?.id),
    banners_por_marca,
    marcas,
    telegram_canais,
    whatsapp_canais,
  });
}
