import { NextResponse, type NextRequest } from "next/server";
import {
  atualizarAnuncioJogo,
  buscarAnuncioJogo,
  criarAnuncioJogo,
  excluirAnuncioJogo,
  getConfigJogos,
  listarAnunciosJogos,
  obterResumoJogos,
  salvarConfigJogos,
} from "@/lib/jogos-db";
import {
  normalizarWhatsappJogo,
  somarDiasIso,
  type EntregaJogo,
  type EstadoConservacaoJogo,
  type MidiaJogo,
  type NivelPatrocinioJogo,
  type StatusAnuncioJogo,
  type TipoAnuncioJogo,
} from "@/lib/jogos-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const status = (searchParams.get("status") || "todos") as StatusAnuncioJogo | "todos";
    const plataforma = searchParams.get("plataforma") || "todas";
    const tipo = (searchParams.get("tipo") || "todos") as TipoAnuncioJogo | "todos";
    const patrocinado = (searchParams.get("patrocinado") || "todos") as
      | "todos"
      | "ativos"
      | "solicitados";
    const busca = searchParams.get("busca") || "";

    const anuncios = listarAnunciosJogos({ status, plataforma, tipo, patrocinado, busca });
    const resumo = obterResumoJogos();
    const config = getConfigJogos();

    return NextResponse.json({ ok: true, anuncios, resumo, config });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao listar anúncios." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Record<string, unknown>;
    const acao = String(body.acao || "");

    if (acao === "criar") {
      const titulo = String(body.titulo || "").trim();
      const plataforma = String(body.plataforma || "").trim();
      const vendedorNome = String(body.vendedor_nome || "").trim();
      const vendedorWhatsapp = normalizarWhatsappJogo(String(body.vendedor_whatsapp || ""));

      if (!titulo || !plataforma || !vendedorNome || vendedorWhatsapp.length < 10) {
        return NextResponse.json(
          { ok: false, erro: "Preencha título, plataforma, nome e WhatsApp válido." },
          { status: 400 }
        );
      }

      const patrocinado = Boolean(body.patrocinado);
      const diasPatrocinio = Number(body.patrocinio_dias || 0);
      const patrocinioAte =
        String(body.patrocinio_ate || "").trim() ||
        (patrocinado && diasPatrocinio > 0 ? somarDiasIso(diasPatrocinio) : "");

      const anuncio = criarAnuncioJogo({
        titulo,
        plataforma,
        tipo: (String(body.tipo || "ambos") as TipoAnuncioJogo),
        preco: Number(body.preco || 0),
        jogos_interesse: String(body.jogos_interesse || ""),
        estado: (String(body.estado || "usado_otimo") as EstadoConservacaoJogo),
        midia: (String(body.midia || "fisica") as MidiaJogo),
        cidade: String(body.cidade || ""),
        entrega: (String(body.entrega || "combinar") as EntregaJogo),
        descricao: String(body.descricao || ""),
        imagem_url: String(body.imagem_url || ""),
        vendedor_nome: vendedorNome,
        vendedor_whatsapp: vendedorWhatsapp,
        status: (String(body.status || "aprovado") as StatusAnuncioJogo),
        patrocinado,
        patrocinio_nivel: (String(body.patrocinio_nivel || (patrocinado ? "destaque" : "")) as NivelPatrocinioJogo),
        patrocinio_ate: patrocinioAte,
        patrocinio_valor: Number(body.patrocinio_valor || 0),
        patrocinio_badge: String(body.patrocinio_badge || ""),
        prioridade: Number(body.prioridade || 0),
      });

      return NextResponse.json({ ok: true, anuncio });
    }

    if (acao === "aprovar") {
      const id = String(body.id || "");
      const atual = buscarAnuncioJogo(id);
      if (!atual) {
        return NextResponse.json({ ok: false, erro: "Anúncio não encontrado." }, { status: 404 });
      }
      const patrocinar = Boolean(body.patrocinado);
      const dias = Number(body.patrocinio_dias || 0);
      const atualizado = atualizarAnuncioJogo(id, {
        status: "aprovado",
        motivo_rejeicao: "",
        ...(patrocinar
          ? {
              patrocinado: 1,
              patrocinio_nivel: (String(body.patrocinio_nivel || "destaque") as NivelPatrocinioJogo),
              patrocinio_ate:
                String(body.patrocinio_ate || "").trim() ||
                (dias > 0 ? somarDiasIso(dias) : atual.patrocinio_ate),
              patrocinio_valor: Number(body.patrocinio_valor ?? atual.patrocinio_valor ?? 0),
              patrocinio_badge: String(body.patrocinio_badge ?? atual.patrocinio_badge ?? ""),
              prioridade: Number(body.prioridade ?? atual.prioridade ?? 0),
            }
          : {}),
      });
      return NextResponse.json({ ok: true, anuncio: atualizado });
    }

    if (acao === "rejeitar") {
      const id = String(body.id || "");
      const atualizado = atualizarAnuncioJogo(id, {
        status: "rejeitado",
        patrocinado: 0,
        motivo_rejeicao: String(body.motivo_rejeicao || "").trim(),
      });
      if (!atualizado) {
        return NextResponse.json({ ok: false, erro: "Anúncio não encontrado." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, anuncio: atualizado });
    }

    if (acao === "alterar_status") {
      const id = String(body.id || "");
      const status = String(body.status || "") as StatusAnuncioJogo;
      if (!["pendente", "aprovado", "rejeitado", "vendido", "pausado"].includes(status)) {
        return NextResponse.json({ ok: false, erro: "Status inválido." }, { status: 400 });
      }
      const atualizado = atualizarAnuncioJogo(id, { status });
      if (!atualizado) {
        return NextResponse.json({ ok: false, erro: "Anúncio não encontrado." }, { status: 404 });
      }
      return NextResponse.json({ ok: true, anuncio: atualizado });
    }

    if (acao === "patrocinar") {
      const id = String(body.id || "");
      const atual = buscarAnuncioJogo(id);
      if (!atual) {
        return NextResponse.json({ ok: false, erro: "Anúncio não encontrado." }, { status: 404 });
      }
      const ativo = Boolean(body.patrocinado);
      const dias = Number(body.patrocinio_dias || 0);
      const ate = ativo
        ? String(body.patrocinio_ate || "").trim() || (dias > 0 ? somarDiasIso(dias) : "")
        : "";
      const atualizado = atualizarAnuncioJogo(id, {
        patrocinado: ativo ? 1 : 0,
        patrocinio_nivel: ativo
          ? (String(body.patrocinio_nivel || "destaque") as NivelPatrocinioJogo)
          : "",
        patrocinio_ate: ate,
        patrocinio_valor:
          body.patrocinio_valor !== undefined
            ? Number(body.patrocinio_valor || 0)
            : atual.patrocinio_valor,
        patrocinio_badge:
          body.patrocinio_badge !== undefined
            ? String(body.patrocinio_badge || "")
            : atual.patrocinio_badge,
        prioridade:
          body.prioridade !== undefined ? Number(body.prioridade || 0) : atual.prioridade,
        ...(ativo && atual.status === "pendente" ? { status: "aprovado" as const } : {}),
      });
      return NextResponse.json({ ok: true, anuncio: atualizado });
    }

    if (acao === "editar") {
      const id = String(body.id || "");
      const atual = buscarAnuncioJogo(id);
      if (!atual) {
        return NextResponse.json({ ok: false, erro: "Anúncio não encontrado." }, { status: 404 });
      }
      const atualizado = atualizarAnuncioJogo(id, {
        titulo: body.titulo !== undefined ? String(body.titulo) : atual.titulo,
        plataforma: body.plataforma !== undefined ? String(body.plataforma) : atual.plataforma,
        tipo: body.tipo !== undefined ? (String(body.tipo) as TipoAnuncioJogo) : atual.tipo,
        preco: body.preco !== undefined ? Number(body.preco || 0) : atual.preco,
        jogos_interesse:
          body.jogos_interesse !== undefined ? String(body.jogos_interesse) : atual.jogos_interesse,
        estado:
          body.estado !== undefined
            ? (String(body.estado) as EstadoConservacaoJogo)
            : atual.estado,
        midia: body.midia !== undefined ? (String(body.midia) as MidiaJogo) : atual.midia,
        cidade: body.cidade !== undefined ? String(body.cidade) : atual.cidade,
        entrega:
          body.entrega !== undefined ? (String(body.entrega) as EntregaJogo) : atual.entrega,
        descricao: body.descricao !== undefined ? String(body.descricao) : atual.descricao,
        imagem_url: body.imagem_url !== undefined ? String(body.imagem_url) : atual.imagem_url,
        vendedor_nome:
          body.vendedor_nome !== undefined ? String(body.vendedor_nome) : atual.vendedor_nome,
        vendedor_whatsapp:
          body.vendedor_whatsapp !== undefined
            ? String(body.vendedor_whatsapp)
            : atual.vendedor_whatsapp,
        status:
          body.status !== undefined ? (String(body.status) as StatusAnuncioJogo) : atual.status,
      });
      return NextResponse.json({ ok: true, anuncio: atualizado });
    }

    if (acao === "excluir") {
      const id = String(body.id || "");
      const ok = excluirAnuncioJogo(id);
      if (!ok) {
        return NextResponse.json({ ok: false, erro: "Anúncio não encontrado." }, { status: 404 });
      }
      return NextResponse.json({ ok: true });
    }

    if (acao === "salvar_config") {
      const config = salvarConfigJogos({
        ativo: body.ativo !== undefined ? Boolean(body.ativo) : undefined,
        titulo_pagina:
          body.titulo_pagina !== undefined ? String(body.titulo_pagina) : undefined,
        subtitulo_pagina:
          body.subtitulo_pagina !== undefined ? String(body.subtitulo_pagina) : undefined,
        valor_patrocinio_7d:
          body.valor_patrocinio_7d !== undefined ? Number(body.valor_patrocinio_7d) : undefined,
        valor_patrocinio_30d:
          body.valor_patrocinio_30d !== undefined ? Number(body.valor_patrocinio_30d) : undefined,
        pix_patrocinio:
          body.pix_patrocinio !== undefined ? String(body.pix_patrocinio) : undefined,
        whatsapp_comercial:
          body.whatsapp_comercial !== undefined ? String(body.whatsapp_comercial) : undefined,
        frequencia_patrocinado:
          body.frequencia_patrocinado !== undefined
            ? Number(body.frequencia_patrocinado)
            : undefined,
        regras_anuncio:
          body.regras_anuncio !== undefined ? String(body.regras_anuncio) : undefined,
      });
      return NextResponse.json({ ok: true, config });
    }

    return NextResponse.json({ ok: false, erro: "Ação desconhecida." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, erro: err instanceof Error ? err.message : "Erro ao processar ação." },
      { status: 500 }
    );
  }
}
