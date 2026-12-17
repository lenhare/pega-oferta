import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  criarAnuncioJogo,
  getConfigJogos,
  listarDeckPublicoJogos,
} from "@/lib/jogos-db";
import { normalizarWhatsappJogo, type TipoAnuncioJogo } from "@/lib/jogos-utils";

export const dynamic = "force-dynamic";

const imagemValida = z
  .string()
  .max(450_000, "Imagem muito grande. Use uma foto menor ou um link direto.")
  .optional()
  .default("")
  .refine(
    (v) => {
      if (!v) return true;
      return (
        v.startsWith("https://") ||
        v.startsWith("http://") ||
        v.startsWith("data:image/jpeg;base64,") ||
        v.startsWith("data:image/png;base64,") ||
        v.startsWith("data:image/webp;base64,")
      );
    },
    { message: "URL ou formato de imagem inválido." }
  );

const schemaCadastroPublico = z.object({
  titulo: z.string().trim().min(2, "Informe o nome do jogo.").max(120),
  plataforma: z.string().trim().min(2, "Selecione a plataforma.").max(60),
  tipo: z.enum(["venda", "troca", "ambos"]).default("ambos"),
  preco: z.coerce.number().min(0).max(50000).optional().default(0),
  jogos_interesse: z.string().trim().max(300).optional().default(""),
  estado: z.enum(["lacrado", "seminovo", "usado_otimo", "usado_marcas"]).default("usado_otimo"),
  midia: z.enum(["fisica", "digital"]).default("fisica"),
  cidade: z.string().trim().max(80).optional().default(""),
  entrega: z.enum(["correios", "maos", "ambos", "combinar"]).default("combinar"),
  descricao: z.string().trim().max(600).optional().default(""),
  imagem_url: imagemValida,
  vendedor_nome: z.string().trim().min(2, "Informe seu nome ou apelido.").max(80),
  vendedor_whatsapp: z.string().trim().min(8, "Informe um WhatsApp válido com DDD.").max(30),
  solicitou_patrocinio: z.boolean().optional().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const plataforma = searchParams.get("plataforma") || "todas";
    const tipoRaw = searchParams.get("tipo") || "todos";
    const tipo = (["venda", "troca", "ambos"].includes(tipoRaw) ? tipoRaw : "todos") as
      | TipoAnuncioJogo
      | "todos";
    const busca = searchParams.get("busca") || "";
    const sessao_id = searchParams.get("sessao_id") || "";
    const incluir_vistos = searchParams.get("incluir_vistos") === "1";

    const config = getConfigJogos();
    const { deck, total_aprovados } = listarDeckPublicoJogos({
      plataforma,
      tipo,
      busca,
      sessao_id,
      incluir_vistos,
    });

    return NextResponse.json({
      ok: true,
      config,
      deck,
      total_aprovados,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao carregar jogos." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = schemaCadastroPublico.safeParse(body);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Verifique os campos preenchidos.";
      return NextResponse.json({ ok: false, erro: msg }, { status: 400 });
    }

    const dados = parsed.data;
    const wa = normalizarWhatsappJogo(dados.vendedor_whatsapp);
    if (wa.length < 10) {
      return NextResponse.json(
        { ok: false, erro: "Informe um número de WhatsApp válido com DDD." },
        { status: 400 }
      );
    }

    if (dados.tipo === "venda" && dados.preco <= 0) {
      return NextResponse.json(
        { ok: false, erro: "Para anúncios de venda, informe o preço do jogo." },
        { status: 400 }
      );
    }

    const anuncio = criarAnuncioJogo({
      ...dados,
      vendedor_whatsapp: wa,
      status: "pendente",
      patrocinado: false,
    });

    const config = getConfigJogos();

    return NextResponse.json({
      ok: true,
      anuncio,
      mensagem: dados.solicitou_patrocinio
        ? "Anúncio enviado para aprovação! Fale no WhatsApp abaixo para ativar seu destaque patrocinado assim que for aprovado."
        : "Anúncio enviado com sucesso! Ele entrará no Match de Jogos assim que passar pela aprovação.",
      whatsapp_comercial: config.whatsapp_comercial || null,
      pix_patrocinio: config.pix_patrocinio || null,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao enviar anúncio." },
      { status: 500 }
    );
  }
}
