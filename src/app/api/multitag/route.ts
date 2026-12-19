import { NextResponse, type NextRequest } from "next/server";
import { getDb, type Conexao, type Marca } from "@/lib/db";
import { converterLinkAfiliado } from "@/lib/afiliado";
import {
  listarPerfisMultitag,
  resolverMultitagParaMarca,
  salvarPerfilMultitag,
} from "@/lib/multitag-db";
import {
  ehContextoMultitag,
  METADADOS_CONTEXTOS_MULTITAG,
} from "@/lib/multitag-utils";
import { rastreioDoDestino, salvarRastreio } from "@/lib/rastreio";

export const dynamic = "force-dynamic";

interface DestinoMultitagView {
  jid: string;
  nome: string;
  tipo: "whatsapp" | "rede" | "conexao" | "bio" | "vitrine";
  rastreio: ReturnType<typeof rastreioDoDestino>;
}

function listarDestinosMultitag(): DestinoMultitagView[] {
  const db = getDb();
  const destinos: DestinoMultitagView[] = [];
  const vistos = new Set<string>();

  try {
    const grupos = db
      .prepare("SELECT jid, nome, instancia FROM grupos_auto ORDER BY nome ASC")
      .all() as Array<{ jid: string; nome: string; instancia: string }>;
    for (const g of grupos) {
      if (!g.jid || vistos.has(g.jid)) continue;
      vistos.add(g.jid);
      const tipo = g.jid.startsWith("buffer:") ? "rede" : "whatsapp";
      destinos.push({
        jid: g.jid,
        nome: g.nome || g.jid,
        tipo,
        rastreio: rastreioDoDestino(g.jid, g.nome || g.jid),
      });
    }
  } catch {
    /* tabela grupos_auto ainda nao criada */
  }

  try {
    const conexoes = db
      .prepare("SELECT * FROM conexoes WHERE ativa = 1 ORDER BY nome ASC")
      .all() as unknown as Conexao[];
    for (const c of conexoes) {
      const jid = `conexao:${c.id}`;
      if (vistos.has(jid)) continue;
      vistos.add(jid);
      destinos.push({
        jid,
        nome: `${c.nome} (${c.tipo})`,
        tipo: "conexao",
        rastreio: rastreioDoDestino(jid, c.nome),
      });
    }
  } catch {
    /* ignora */
  }

  if (!vistos.has("bio")) {
    destinos.push({
      jid: "bio",
      nome: "Link na Bio (/bio)",
      tipo: "bio",
      rastreio: rastreioDoDestino("bio", "Link na bio"),
    });
  }
  if (!vistos.has("vitrine")) {
    destinos.push({
      jid: "vitrine",
      nome: "Vitrine Pública (/vitrine)",
      tipo: "vitrine",
      rastreio: rastreioDoDestino("vitrine", "Vitrine Pública"),
    });
  }

  return destinos;
}

export async function GET() {
  try {
    const db = getDb();
    const marca = db
      .prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1")
      .get() as unknown as Marca | undefined;

    const perfis = listarPerfisMultitag();
    const destinos = listarDestinosMultitag();

    return NextResponse.json({
      ok: true,
      perfis,
      metadados: METADADOS_CONTEXTOS_MULTITAG,
      destinos,
      marca_padrao: marca
        ? {
            id: marca.id,
            nome: marca.nome,
            amazon_tag: marca.amazon_tag,
            mercadolivre_tag: marca.mercadolivre_tag,
            shopee_id: marca.shopee_id,
            aliexpress_id: marca.aliexpress_id,
            awin_id: marca.awin_id,
          }
        : null,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao carregar multitag." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const acao = String(body.acao || "");

    if (acao === "salvar_contexto") {
      const contextoRaw = String(body.contexto || "");
      if (!ehContextoMultitag(contextoRaw)) {
        return NextResponse.json({ ok: false, erro: "Contexto inválido." }, { status: 400 });
      }
      const res = salvarPerfilMultitag(contextoRaw, {
        ativo: body.ativo !== undefined ? Boolean(body.ativo) : undefined,
        amazon_tag: body.amazon_tag !== undefined ? String(body.amazon_tag) : undefined,
        ml_link: body.ml_link !== undefined ? String(body.ml_link) : undefined,
        ml_word: body.ml_word !== undefined ? String(body.ml_word) : undefined,
        ml_tool: body.ml_tool !== undefined ? String(body.ml_tool) : undefined,
        limpar_ml: Boolean(body.limpar_ml),
        shopee_subid: body.shopee_subid !== undefined ? String(body.shopee_subid) : undefined,
        aliexpress_tracking_id:
          body.aliexpress_tracking_id !== undefined
            ? String(body.aliexpress_tracking_id)
            : undefined,
        awin_clickref: body.awin_clickref !== undefined ? String(body.awin_clickref) : undefined,
        observacoes: body.observacoes !== undefined ? String(body.observacoes) : undefined,
      });
      if (res.erro) {
        return NextResponse.json({ ok: false, erro: res.erro }, { status: 400 });
      }
      return NextResponse.json({ ok: true, perfil: res.perfil });
    }

    if (acao === "salvar_destino") {
      const jid = String(body.jid || "").trim();
      if (!jid) {
        return NextResponse.json({ ok: false, erro: "Destino inválido." }, { status: 400 });
      }
      const erro = salvarRastreio(jid, {
        amazon_tag: body.amazon_tag !== undefined ? String(body.amazon_tag) : undefined,
        ml_link: body.ml_link !== undefined ? String(body.ml_link) : undefined,
        limpar_ml: Boolean(body.limpar_ml),
        subid: body.subid !== undefined ? String(body.subid) : undefined,
        aliexpress_tracking_id:
          body.aliexpress_tracking_id !== undefined
            ? String(body.aliexpress_tracking_id)
            : undefined,
      });
      if (erro) {
        return NextResponse.json({ ok: false, erro }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    if (acao === "simular") {
      const url = String(body.url || "").trim();
      if (!url || !/^https?:\/\//i.test(url)) {
        return NextResponse.json(
          { ok: false, erro: "Informe uma URL completa (https://...) para simular." },
          { status: 400 }
        );
      }
      const db = getDb();
      const marca = db
        .prepare("SELECT * FROM marcas ORDER BY criado_em ASC LIMIT 1")
        .get() as unknown as Marca | undefined;
      if (!marca) {
        return NextResponse.json({ ok: false, erro: "Nenhuma marca cadastrada." }, { status: 404 });
      }

      const contextoRaw = String(body.contexto || "");
      const contexto = ehContextoMultitag(contextoRaw) ? contextoRaw : null;
      const destinoJid = String(body.destino_jid || "").trim();
      const destino = destinoJid ? rastreioDoDestino(destinoJid, destinoJid) : null;

      const { marcaEfetiva, tags, opcoesFinalizar } = resolverMultitagParaMarca(
        marca,
        contexto,
        destino
      );
      const conv = converterLinkAfiliado(url, marcaEfetiva);
      let urlSimulada = conv.urlAfiliado;
      if (conv.loja === "awin" && opcoesFinalizar.awinClickref) {
        try {
          const u = new URL(urlSimulada);
          u.searchParams.set("clickref", opcoesFinalizar.awinClickref);
          urlSimulada = u.toString();
        } catch {
          /* mantem */
        }
      }

      return NextResponse.json({
        ok: true,
        loja: conv.loja,
        convertido: conv.convertido,
        url_simulada: urlSimulada,
        tags,
        opcoes_finalizar: opcoesFinalizar,
      });
    }

    return NextResponse.json({ ok: false, erro: "Ação desconhecida." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao processar multitag." },
      { status: 500 }
    );
  }
}
