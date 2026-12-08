import { NextResponse } from "next/server";
import { gerarId, getDb, normalizarUrlFonte, type Fonte } from "@/lib/db";
import {
  canalTelegramDaUrl,
  extrairTituloCanalDaPrevia,
  lerPostsDaPrevia,
  urlPreviaTelegram,
} from "@/lib/telegram-publico";
import { fetchSeguro } from "@/lib/rede-segura";
import { coletarFonteRss } from "@/lib/coletor";
import { getDbGrupos, triarTodos } from "@/lib/grupos";
import { classificarNichos, NICHOS_POR_ID } from "@/lib/nichos";
import {
  adicionarGrupoBotPorChatId,
  alternarGrupoBotTelegram,
  atualizarNichoGrupoBotTelegram,
  listarConexoesTelegramDisponiveis,
  listarGruposBotTelegram,
  obterStatusBotTelegram,
  removerGrupoBotTelegram,
  salvarBotTelegram,
  sincronizarBotTelegram,
} from "@/lib/telegram-espelho";

export const dynamic = "force-dynamic";

function ehUrlTelegram(url: string): boolean {
  return /^(https?:\/\/)?(www\.)?(t|telegram)\.me\//i.test((url || "").trim());
}

function normalizarNicho(valor?: string | null): string {
  const s = (valor || "").trim();
  if (!s) return "";
  return s
    .split(",")
    .map((x) => x.trim())
    .filter((x) => NICHOS_POR_ID.has(x))
    .join(",");
}

function listarCanaisPublicos() {
  const db = getDbGrupos();
  const fontes = db
    .prepare("SELECT * FROM fontes ORDER BY criado_em DESC")
    .all() as unknown as Array<Fonte & { nicho?: string }>;
  return fontes
    .filter((f) => ehUrlTelegram(f.url))
    .map((f) => {
      const canal = canalTelegramDaUrl(f.url);
      if (!canal) return null;
      return {
        id: f.id,
        nome: f.nome,
        canal,
        url: f.url,
        nicho: f.nicho || "",
        ativa: f.ativa === 1,
        total_coletadas: f.total_coletadas || 0,
        ultima_coleta: f.ultima_coleta,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

export async function GET() {
  return NextResponse.json({
    canais_publicos: listarCanaisPublicos(),
    bot: obterStatusBotTelegram(),
    grupos_bot: listarGruposBotTelegram(),
    conexoes_telegram: listarConexoesTelegramDisponiveis(),
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    acao?: string;
    canal?: string;
    nome?: string;
    nicho?: string;
    id?: string;
    ativa?: boolean;
    token?: string;
    usar_conexao_id?: string;
    limpar?: boolean;
    chat_id?: string;
    espelhando?: boolean;
  };

  const acao = body.acao || "";

  if (acao === "adicionar_publico") {
    const slug = canalTelegramDaUrl(body.canal);
    if (!slug) {
      return NextResponse.json(
        {
          erro: "Informe um canal público válido (ex: @canal ou https://t.me/canal). Para grupos privados, use a aba Bot API.",
        },
        { status: 400 }
      );
    }

    let nomeDetectado = "";
    try {
      const resp = await fetchSeguro(urlPreviaTelegram(slug), {
        signal: AbortSignal.timeout(10_000),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; pega-oferta)", Accept: "text/html" },
      });
      if (!resp.ok) {
        return NextResponse.json(
          { erro: `Não foi possível abrir o canal @${slug} (HTTP ${resp.status}).` },
          { status: 400 }
        );
      }
      const html = await resp.text();
      const posts = lerPostsDaPrevia(html);
      if (posts.length === 0) {
        return NextResponse.json(
          {
            erro: `O canal @${slug} não tem prévia pública ativa na web. Se for grupo ou canal privado, use a aba "Grupos via Bot API".`,
          },
          { status: 400 }
        );
      }
      nomeDetectado = extrairTituloCanalDaPrevia(html);
    } catch (err) {
      return NextResponse.json(
        { erro: err instanceof Error ? err.message : "Erro ao verificar a prévia pública do canal." },
        { status: 502 }
      );
    }

    const db = getDbGrupos();
    const urlFinal = `https://t.me/${slug}`;
    const nomeFinal = (body.nome || "").trim() || nomeDetectado || `@${slug}`;
    const nichoFinal = normalizarNicho(body.nicho);
    const chave = normalizarUrlFonte(urlFinal);
    const existente = (
      db.prepare("SELECT * FROM fontes WHERE url != ''").all() as unknown as Fonte[]
    ).find((f) => normalizarUrlFonte(f.url) === chave);

    let fonte: Fonte;
    if (existente) {
      db.prepare("UPDATE fontes SET ativa = 1, nome = ?, nicho = COALESCE(NULLIF(?, ''), nicho) WHERE id = ?").run(
        (body.nome || "").trim() || existente.nome || nomeFinal,
        nichoFinal,
        existente.id
      );
      fonte = db.prepare("SELECT * FROM fontes WHERE id = ?").get(existente.id) as unknown as Fonte;
    } else {
      const marcaPadrao = db
        .prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1")
        .get() as { id: string } | undefined;
      const id = gerarId("fnt");
      db.prepare(`
        INSERT INTO fontes (id, nome, tipo, url, loja_padrao, marca_id, ativa, intervalo_min, ultima_coleta, total_coletadas, criado_em, nicho)
        VALUES (?, ?, 'rss', ?, 'outra', ?, 1, 5, NULL, 0, ?, ?)
      `).run(id, nomeFinal, urlFinal, marcaPadrao?.id || "mrc_principal", new Date().toISOString(), nichoFinal);
      fonte = db.prepare("SELECT * FROM fontes WHERE id = ?").get(id) as unknown as Fonte;
    }

    const coleta = await coletarFonteRss(fonte);
    if (coleta.novas > 0) {
      try {
        triarTodos();
      } catch {
        /* proximo ciclo */
      }
    }

    return NextResponse.json({
      ok: true,
      fonte,
      novas: coleta.novas,
      canais_publicos: listarCanaisPublicos(),
    });
  }

  if (acao === "alternar_publico") {
    if (!body.id) return NextResponse.json({ erro: "ID obrigatório." }, { status: 400 });
    const db = getDb();
    db.prepare("UPDATE fontes SET ativa = ? WHERE id = ?").run(body.ativa ? 1 : 0, body.id);
    return NextResponse.json({ ok: true, canais_publicos: listarCanaisPublicos() });
  }

  if (acao === "atualizar_nicho_publico") {
    if (!body.id) return NextResponse.json({ erro: "ID obrigatório." }, { status: 400 });
    const db = getDbGrupos();
    const nichoFinal = normalizarNicho(body.nicho);
    db.prepare("UPDATE fontes SET nicho = ? WHERE id = ?").run(nichoFinal, body.id);

    // Atualiza retroativamente ofertas ja coletadas desse canal publico
    const ofertasCanal = db
      .prepare("SELECT id, titulo, nichos FROM ofertas WHERE fonte_id = ? LIMIT 1000")
      .all(body.id) as Array<{ id: string; titulo: string; nichos: string | null }>;
    const upd = db.prepare("UPDATE ofertas SET nichos = ? WHERE id = ?");
    for (const o of ofertasCanal) {
      const conjunto = new Set(classificarNichos(o.titulo));
      if (nichoFinal) {
        for (const n of nichoFinal.split(",").filter(Boolean)) conjunto.add(n);
      }
      upd.run(Array.from(conjunto).join(","), o.id);
    }
    try {
      triarTodos();
    } catch {
      /* proximo ciclo */
    }
    return NextResponse.json({ ok: true, canais_publicos: listarCanaisPublicos() });
  }

  if (acao === "remover_publico") {
    if (!body.id) return NextResponse.json({ erro: "ID obrigatório." }, { status: 400 });
    const db = getDb();
    db.prepare("DELETE FROM fontes WHERE id = ?").run(body.id);
    try {
      db.prepare("DELETE FROM telegram_publico WHERE fonte_id = ?").run(body.id);
    } catch {
      /* tabela ainda nao criada */
    }
    return NextResponse.json({ ok: true, canais_publicos: listarCanaisPublicos() });
  }

  if (acao === "salvar_bot") {
    const salvo = await salvarBotTelegram({
      token: body.token,
      usarConexaoId: body.usar_conexao_id,
      limpar: body.limpar,
    });
    if (!salvo.ok) {
      return NextResponse.json({ ok: false, erro: salvo.erro, bot: salvo.status }, { status: 400 });
    }
    let sync = null;
    if (!body.limpar) {
      sync = await sincronizarBotTelegram({ forcar: true });
    }
    return NextResponse.json({
      ok: true,
      bot: obterStatusBotTelegram(),
      grupos_bot: listarGruposBotTelegram(),
      sync,
    });
  }

  if (acao === "sincronizar_bot") {
    const sync = await sincronizarBotTelegram({ forcar: true });
    return NextResponse.json({
      ok: sync.ok,
      erro: sync.erro,
      novas: sync.novas,
      grupos_descobertos: sync.grupos_descobertos,
      bot: obterStatusBotTelegram(),
      grupos_bot: listarGruposBotTelegram(),
    });
  }

  if (acao === "adicionar_grupo_bot") {
    if (!body.chat_id?.trim()) {
      return NextResponse.json({ erro: "Informe o Chat ID ou @ do grupo." }, { status: 400 });
    }
    const r = await adicionarGrupoBotPorChatId(body.chat_id, body.nicho);
    if (!r.ok) {
      return NextResponse.json({ ok: false, erro: r.erro }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      grupo: r.grupo,
      grupos_bot: listarGruposBotTelegram(),
    });
  }

  if (acao === "atualizar_nicho_grupo_bot") {
    if (!body.chat_id) return NextResponse.json({ erro: "chat_id obrigatório." }, { status: 400 });
    atualizarNichoGrupoBotTelegram(body.chat_id, body.nicho || "");
    return NextResponse.json({ ok: true, grupos_bot: listarGruposBotTelegram() });
  }

  if (acao === "alternar_grupo_bot") {
    if (!body.chat_id) return NextResponse.json({ erro: "chat_id obrigatório." }, { status: 400 });
    alternarGrupoBotTelegram(body.chat_id, Boolean(body.espelhando));
    return NextResponse.json({ ok: true, grupos_bot: listarGruposBotTelegram() });
  }

  if (acao === "remover_grupo_bot") {
    if (!body.chat_id) return NextResponse.json({ erro: "chat_id obrigatório." }, { status: 400 });
    removerGrupoBotTelegram(body.chat_id);
    return NextResponse.json({ ok: true, grupos_bot: listarGruposBotTelegram() });
  }

  return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
}
