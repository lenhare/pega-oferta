import { NextResponse } from "next/server";
import { getDb, type Marca } from "@/lib/db";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";
import {
  getConfigModeracao,
  INSTANCIA_MODERADOR,
  limparAvisoParticipante,
  limparLogsModeracao,
  listarAvisosModeracao,
  listarGruposModerados,
  listarLogsModeracao,
  removerGrupoModerado,
  salvarConfigModeracao,
  salvarGrupoModerado,
} from "@/lib/moderacao-db";
import { sincronizarGruposModeracaoNoBaileys } from "@/lib/moderacao-motor";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

function waHeaders() {
  return { "Content-Type": "application/json", ...cabecalhosWhatsapp() };
}

interface InstanciaResumo {
  id: string;
  nome: string;
  estado: string;
  qr: string | null;
  numero: string | null;
  grupos_count: number;
  ultima_queda?: string;
}

interface GrupoWa {
  jid: string;
  nome: string;
  participantes: number;
  souAdmin: boolean;
  instancia: string;
}

async function consultarWhatsappModerador(forcar = false): Promise<{
  online: boolean;
  instancia: InstanciaResumo | null;
  grupos_disponiveis: GrupoWa[];
  grupos_sincronizados: string[];
}> {
  try {
    const qs = new URLSearchParams({ instancia: INSTANCIA_MODERADOR });
    if (forcar) qs.set("forcar", "1");
    const [stRes, grRes] = await Promise.all([
      fetch(`${WA_URL}/status`, { headers: waHeaders(), signal: AbortSignal.timeout(6000), cache: "no-store" }),
      fetch(`${WA_URL}/grupos?${qs.toString()}`, {
        headers: waHeaders(),
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      }).catch(() => null),
    ]);
    if (!stRes.ok) {
      return { online: false, instancia: null, grupos_disponiveis: [], grupos_sincronizados: [] };
    }
    const status = (await stRes.json()) as {
      instancias?: InstanciaResumo[];
      grupos_moderados?: string[];
    };
    const inst = (status.instancias || []).find((i) => i.id === INSTANCIA_MODERADOR) || null;
    const grData =
      grRes && grRes.ok ? ((await grRes.json()) as { grupos?: GrupoWa[] }) : { grupos: [] };
    return {
      online: true,
      instancia: inst,
      grupos_disponiveis: grData.grupos || [],
      grupos_sincronizados: status.grupos_moderados || [],
    };
  } catch {
    return { online: false, instancia: null, grupos_disponiveis: [], grupos_sincronizados: [] };
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const forcar = searchParams.get("forcar") === "1";

  const db = getDb();
  const marcas = db
    .prepare("SELECT id, nome, template_mensagem FROM marcas ORDER BY criado_em ASC")
    .all() as unknown as Array<Pick<Marca, "id" | "nome" | "template_mensagem">>;

  const grupos = listarGruposModerados();
  const config = getConfigModeracao();
  const avisos = listarAvisosModeracao(100);
  const logs = listarLogsModeracao(80);
  const whatsapp = await consultarWhatsappModerador(forcar);

  // Mantem o Baileys sempre sincronizado com os grupos ativos no banco
  if (whatsapp.online) {
    const ativosBanco = grupos.filter((g) => g.ativo === 1).map((g) => g.jid).sort();
    const ativosWa = [...whatsapp.grupos_sincronizados].sort();
    if (JSON.stringify(ativosBanco) !== JSON.stringify(ativosWa)) {
      void sincronizarGruposModeracaoNoBaileys();
    }
  }

  return NextResponse.json({
    config,
    grupos,
    marcas,
    avisos,
    logs,
    whatsapp,
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const acao = String(body.acao || "").trim();

  if (acao === "conectar_moderador") {
    try {
      const res = await fetch(`${WA_URL}/conectar`, {
        method: "POST",
        headers: waHeaders(),
        body: JSON.stringify({ instancia: INSTANCIA_MODERADOR, nome: "WhatsApp Moderador" }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = await res.json().catch(() => ({}));
      return NextResponse.json(data, { status: res.status });
    } catch {
      return NextResponse.json({ erro: "Serviço local do WhatsApp offline." }, { status: 503 });
    }
  }

  if (acao === "desconectar_moderador") {
    try {
      const res = await fetch(`${WA_URL}/desconectar`, {
        method: "POST",
        headers: waHeaders(),
        body: JSON.stringify({ instancia: INSTANCIA_MODERADOR }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = await res.json().catch(() => ({}));
      return NextResponse.json(data, { status: res.status });
    } catch {
      return NextResponse.json({ erro: "Serviço local do WhatsApp offline." }, { status: 503 });
    }
  }

  if (acao === "salvar_config") {
    const blacklist = Array.isArray(body.blacklist)
      ? body.blacklist.map((x) => String(x || ""))
      : undefined;
    const limite_avisos = body.limite_avisos !== undefined ? Number(body.limite_avisos) : undefined;
    const msg_aviso = body.msg_aviso !== undefined ? String(body.msg_aviso) : undefined;
    const msg_ban = body.msg_ban !== undefined ? String(body.msg_ban) : undefined;
    const config = salvarConfigModeracao({ blacklist, limite_avisos, msg_aviso, msg_ban });
    return NextResponse.json({ ok: true, config });
  }

  if (acao === "adicionar_grupo" || acao === "atualizar_grupo") {
    const jid = String(body.jid || "").trim();
    if (!jid) return NextResponse.json({ erro: "Informe o JID do grupo." }, { status: 400 });
    const grupo = salvarGrupoModerado({
      jid,
      nome: body.nome !== undefined ? String(body.nome) : undefined,
      marca_id: body.marca_id !== undefined ? String(body.marca_id) : undefined,
      ativo: body.ativo !== undefined ? Boolean(body.ativo) : undefined,
      converter_links: body.converter_links !== undefined ? Boolean(body.converter_links) : undefined,
      filtrar_ofensas: body.filtrar_ofensas !== undefined ? Boolean(body.filtrar_ofensas) : undefined,
      ignorar_admins: body.ignorar_admins !== undefined ? Boolean(body.ignorar_admins) : undefined,
    });
    const sincronizado = await sincronizarGruposModeracaoNoBaileys();
    return NextResponse.json({ ok: true, grupo, sincronizado });
  }

  if (acao === "remover_grupo") {
    const jid = String(body.jid || "").trim();
    if (!jid) return NextResponse.json({ erro: "Informe o JID do grupo." }, { status: 400 });
    removerGrupoModerado(jid);
    const sincronizado = await sincronizarGruposModeracaoNoBaileys();
    return NextResponse.json({ ok: true, sincronizado });
  }

  if (acao === "limpar_aviso") {
    const id = String(body.id || "").trim();
    if (!id) return NextResponse.json({ erro: "Informe o ID do aviso." }, { status: 400 });
    limparAvisoParticipante(id);
    return NextResponse.json({ ok: true });
  }

  if (acao === "limpar_logs") {
    limparLogsModeracao();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
}
