import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import { INSTANCIA_MODERADOR } from "@/lib/moderacao-db";
import { cabecalhosWhatsapp } from "@/lib/segredo-interno";
import { emModoTeste } from "@/lib/disparador";
import {
  adicionarFilaNso,
  adicionarMembroNso,
  atualizarFamiliaNso,
  atualizarFilaNso,
  atualizarMembroNso,
  contarRenovacoesUrgentesNso,
  criarFamiliaNso,
  formarFamiliaDaFilaNso,
  listarFamiliasNso,
  listarFilaNso,
  listarLogsNso,
  registrarLogNso,
  removerFamiliaNso,
  removerFilaNso,
  removerMembroNso,
  renovarCicloFamiliaNso,
  substituirMembroDaFilaNso,
  type ComplianceStatusNso,
  type FamiliaStatusNso,
  type FilaStatusNso,
  type RenovacaoMembroStatus,
} from "@/lib/nso-db";
import {
  calcularCotaPix,
  jidWhatsappDeNumero,
  montarMensagemCobrancaPix,
  montarMensagemEmailsParaAdm,
  montarMensagemRenovacaoD30,
} from "@/lib/nso-utils";

export const dynamic = "force-dynamic";

const WA_URL = (process.env.WHATSAPP_URL || "http://127.0.0.1:4320").replace(/\/+$/, "");

async function lerStatusWaModerador() {
  try {
    const [resSt, resGrp] = await Promise.all([
      fetch(`${WA_URL}/status?instancia=${encodeURIComponent(INSTANCIA_MODERADOR)}`, {
        headers: cabecalhosWhatsapp(),
        signal: AbortSignal.timeout(3_000),
        cache: "no-store",
      }).catch(() => null),
      fetch(`${WA_URL}/grupos?instancia=${encodeURIComponent(INSTANCIA_MODERADOR)}`, {
        headers: cabecalhosWhatsapp(),
        signal: AbortSignal.timeout(4_000),
        cache: "no-store",
      }).catch(() => null),
    ]);

    const st = resSt && resSt.ok ? ((await resSt.json().catch(() => ({}))) as { estado?: string; numero?: string | null }) : {};
    const grp =
      resGrp && resGrp.ok
        ? ((await resGrp.json().catch(() => ({}))) as { grupos?: Array<{ jid: string; nome: string; participantes?: number }> })
        : {};

    return {
      instancia: INSTANCIA_MODERADOR,
      estado: st.estado || "desconectado",
      numero: st.numero || null,
      grupos: grp.grupos || [],
    };
  } catch {
    return {
      instancia: INSTANCIA_MODERADOR,
      estado: "offline",
      numero: null,
      grupos: [],
    };
  }
}

function pausaEntreDms(): Promise<void> {
  if (emModoTeste()) return Promise.resolve();
  const ms = Math.floor(Math.random() * 4001) + 4000; // 4s a 8s
  return new Promise((r) => setTimeout(r, ms));
}

async function enviarMensagemWaModerador(
  destino: string,
  texto: string
): Promise<{ ok: boolean; erro?: string }> {
  if (emModoTeste()) {
    return { ok: true };
  }
  try {
    const res = await fetch(`${WA_URL}/enviar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cabecalhosWhatsapp() },
      body: JSON.stringify({
        instancia: INSTANCIA_MODERADOR,
        destino,
        texto,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
    if (!res.ok || data.ok === false) {
      return { ok: false, erro: data.erro || `WhatsApp Moderador retornou HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, erro: err instanceof Error ? err.message : "WhatsApp Moderador offline." };
  }
}

export async function GET() {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Faça login no painel." }, { status: 401 });

  const [fila, familias, logs, whatsapp] = await Promise.all([
    Promise.resolve(listarFilaNso()),
    Promise.resolve(listarFamiliasNso()),
    Promise.resolve(listarLogsNso(30)),
    lerStatusWaModerador(),
  ]);

  return NextResponse.json({
    fila,
    familias,
    logs,
    whatsapp,
    renovacoes_urgentes: contarRenovacoesUrgentesNso(30),
    modo_teste: emModoTeste(),
  });
}

export async function POST(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Faça login no painel." }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const acao = String(body.acao || "").trim();

  if (acao === "criar_fila") {
    const nome = String(body.nome || "").trim();
    const whatsapp = String(body.whatsapp || "").trim();
    if (!nome || !whatsapp) {
      return NextResponse.json({ erro: "Informe nome e WhatsApp." }, { status: 400 });
    }
    const item = adicionarFilaNso({
      nome,
      whatsapp,
      email_nintendo: String(body.email_nintendo || ""),
      topa_adm: Boolean(body.topa_adm),
      compliance_regras: Boolean(body.compliance_regras),
      observacoes: String(body.observacoes || ""),
    });
    return NextResponse.json({ ok: true, item }, { status: 201 });
  }

  if (acao === "atualizar_fila") {
    const id = String(body.id || "");
    const atualizado = atualizarFilaNso(id, {
      nome: body.nome !== undefined ? String(body.nome) : undefined,
      whatsapp: body.whatsapp !== undefined ? String(body.whatsapp) : undefined,
      email_nintendo: body.email_nintendo !== undefined ? String(body.email_nintendo) : undefined,
      topa_adm: body.topa_adm !== undefined ? Boolean(body.topa_adm) : undefined,
      compliance_contato: body.compliance_contato !== undefined ? Boolean(body.compliance_contato) : undefined,
      compliance_regras: body.compliance_regras !== undefined ? Boolean(body.compliance_regras) : undefined,
      compliance_status: body.compliance_status as ComplianceStatusNso | undefined,
      status: body.status as FilaStatusNso | undefined,
      observacoes: body.observacoes !== undefined ? String(body.observacoes) : undefined,
    });
    if (!atualizado) return NextResponse.json({ erro: "Registro não encontrado." }, { status: 404 });
    return NextResponse.json({ ok: true, item: atualizado });
  }

  if (acao === "remover_fila") {
    removerFilaNso(String(body.id || ""));
    return NextResponse.json({ ok: true });
  }

  if (acao === "formar_familia") {
    const r = formarFamiliaDaFilaNso({
      nome: body.nome ? String(body.nome) : undefined,
      plano: body.plano ? String(body.plano) : undefined,
      valor_total: body.valor_total ? Number(body.valor_total) : undefined,
      fila_ids: Array.isArray(body.fila_ids) ? body.fila_ids.map(String) : undefined,
    });
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });
    return NextResponse.json({ ok: true, familia: r.familia, total_alocados: r.total_alocados }, { status: 201 });
  }

  if (acao === "criar_familia") {
    const nome = String(body.nome || "").trim();
    if (!nome) return NextResponse.json({ erro: "Informe o nome da família." }, { status: 400 });
    const familia = criarFamiliaNso({
      nome,
      plano: body.plano ? String(body.plano) : undefined,
      valor_total: body.valor_total ? Number(body.valor_total) : undefined,
      adm_pix_chave: body.adm_pix_chave ? String(body.adm_pix_chave) : undefined,
      adm_pix_nome: body.adm_pix_nome ? String(body.adm_pix_nome) : undefined,
      grupo_wa_jid: body.grupo_wa_jid ? String(body.grupo_wa_jid) : undefined,
      grupo_wa_nome: body.grupo_wa_nome ? String(body.grupo_wa_nome) : undefined,
      data_inicio: body.data_inicio ? String(body.data_inicio) : undefined,
      data_vencimento: body.data_vencimento ? String(body.data_vencimento) : undefined,
      observacoes: body.observacoes ? String(body.observacoes) : undefined,
    });
    return NextResponse.json({ ok: true, familia }, { status: 201 });
  }

  if (acao === "atualizar_familia") {
    const familia = atualizarFamiliaNso(String(body.id || ""), {
      nome: body.nome !== undefined ? String(body.nome) : undefined,
      plano: body.plano !== undefined ? String(body.plano) : undefined,
      valor_total: body.valor_total !== undefined ? Number(body.valor_total) : undefined,
      adm_pix_chave: body.adm_pix_chave !== undefined ? String(body.adm_pix_chave) : undefined,
      adm_pix_nome: body.adm_pix_nome !== undefined ? String(body.adm_pix_nome) : undefined,
      grupo_wa_jid: body.grupo_wa_jid !== undefined ? String(body.grupo_wa_jid) : undefined,
      grupo_wa_nome: body.grupo_wa_nome !== undefined ? String(body.grupo_wa_nome) : undefined,
      data_inicio: body.data_inicio !== undefined ? String(body.data_inicio) : undefined,
      data_vencimento: body.data_vencimento !== undefined ? String(body.data_vencimento) : undefined,
      status: body.status as FamiliaStatusNso | undefined,
      observacoes: body.observacoes !== undefined ? String(body.observacoes) : undefined,
    });
    if (!familia) return NextResponse.json({ erro: "Família não encontrada." }, { status: 404 });
    return NextResponse.json({ ok: true, familia });
  }

  if (acao === "remover_familia") {
    removerFamiliaNso(String(body.id || ""));
    return NextResponse.json({ ok: true });
  }

  if (acao === "adicionar_membro") {
    const r = adicionarMembroNso({
      familia_id: String(body.familia_id || ""),
      fila_id: body.fila_id ? String(body.fila_id) : null,
      nome: String(body.nome || ""),
      whatsapp: String(body.whatsapp || ""),
      email_nintendo: String(body.email_nintendo || ""),
      eh_adm: Boolean(body.eh_adm),
    });
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });
    return NextResponse.json({ ok: true, membro: r.membro }, { status: 201 });
  }

  if (acao === "atualizar_membro") {
    const m = atualizarMembroNso(String(body.id || ""), {
      nome: body.nome !== undefined ? String(body.nome) : undefined,
      whatsapp: body.whatsapp !== undefined ? String(body.whatsapp) : undefined,
      email_nintendo: body.email_nintendo !== undefined ? String(body.email_nintendo) : undefined,
      eh_adm: body.eh_adm !== undefined ? Boolean(body.eh_adm) : undefined,
      convite_enviado: body.convite_enviado !== undefined ? Boolean(body.convite_enviado) : undefined,
      pix_pago: body.pix_pago !== undefined ? Boolean(body.pix_pago) : undefined,
      renovacao_status: body.renovacao_status as RenovacaoMembroStatus | undefined,
    });
    if (!m) return NextResponse.json({ erro: "Membro não encontrado." }, { status: 404 });
    return NextResponse.json({ ok: true, membro: m });
  }

  if (acao === "remover_membro") {
    removerMembroNso(String(body.id || ""));
    return NextResponse.json({ ok: true });
  }

  if (acao === "substituir_membro") {
    const r = substituirMembroDaFilaNso(
      String(body.familia_id || ""),
      String(body.membro_saindo_id || ""),
      String(body.novo_fila_id || "")
    );
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: 400 });
    return NextResponse.json({ ok: true, membro: r.membro });
  }

  if (acao === "renovar_familia") {
    const familiaId = String(body.familia_id || "");
    const novaData = String(body.nova_data_vencimento || "").trim();
    if (!familiaId || !novaData) {
      return NextResponse.json({ erro: "Informe a família e a nova data de vencimento." }, { status: 400 });
    }
    const f = renovarCicloFamiliaNso(familiaId, novaData);
    if (!f) return NextResponse.json({ erro: "Família não encontrada." }, { status: 404 });
    return NextResponse.json({ ok: true, familia: f });
  }

  if (acao === "disparar_whatsapp") {
    const familiaId = String(body.familia_id || "");
    const tipo = String(body.tipo || ""); // cobranca_pix | emails_adm | renovacao_d30 | mensagem_livre
    const canal = String(body.canal || "dm"); // dm | grupo | ambos
    const familia = listarFamiliasNso().find((f) => f.id === familiaId);
    if (!familia) return NextResponse.json({ erro: "Família não encontrada." }, { status: 404 });

    const membros = familia.membros || [];
    const adm = membros.find((m) => m.eh_adm === 1) || null;
    const valorCota = calcularCotaPix(familia.valor_total, 8);
    let enviados = 0;
    let falhas = 0;
    let totalTentativas = 0;
    const erros: string[] = [];

    const enviarEGravar = async (destino: string, label: string, texto: string) => {
      if (totalTentativas > 0) {
        await pausaEntreDms();
      }
      totalTentativas++;
      const r = await enviarMensagemWaModerador(destino, texto);
      registrarLogNso({
        familia_id: familia.id,
        tipo,
        destino: label,
        mensagem: texto,
        ok: r.ok,
        detalhe: r.ok ? (emModoTeste() ? "Simulado (modo teste)" : "Enviado via WhatsApp Moderador") : r.erro,
      });
      if (r.ok) enviados++;
      else {
        falhas++;
        if (r.erro) erros.push(`${label}: ${r.erro}`);
      }
    };

    if (tipo === "emails_adm") {
      if (!adm) return NextResponse.json({ erro: "Defina primeiro quem é o ADM desta família." }, { status: 400 });
      const jidAdm = jidWhatsappDeNumero(adm.whatsapp);
      if (!jidAdm) return NextResponse.json({ erro: "ADM sem número de WhatsApp válido." }, { status: 400 });
      const msg = montarMensagemEmailsParaAdm({
        admNome: adm.nome,
        nomeFamilia: familia.nome,
        plano: familia.plano,
        emails: membros.filter((m) => m.eh_adm !== 1).map((m) => ({ nome: m.nome, email: m.email_nintendo })),
      });
      await enviarEGravar(jidAdm, `ADM ${adm.nome}`, msg);
    } else if (tipo === "cobranca_pix") {
      if (!familia.adm_pix_chave.trim()) {
        return NextResponse.json({ erro: "Informe a chave Pix do ADM antes de enviar a cobrança." }, { status: 400 });
      }
      const pendentes = membros.filter((m) => m.eh_adm !== 1 && m.pix_pago !== 1);
      if ((canal === "dm" || canal === "ambos") && pendentes.length > 0) {
        for (const m of pendentes) {
          const jid = jidWhatsappDeNumero(m.whatsapp);
          if (!jid) continue;
          const msg = montarMensagemCobrancaPix({
            nomeMembro: m.nome,
            nomeFamilia: familia.nome,
            plano: familia.plano,
            valorCota,
            admNome: adm?.nome || "ADM",
            admPixChave: familia.adm_pix_chave,
            admPixNome: familia.adm_pix_nome,
          });
          await enviarEGravar(jid, m.nome, msg);
        }
      }
      if ((canal === "grupo" || canal === "ambos") && familia.grupo_wa_jid) {
        const msg = montarMensagemCobrancaPix({
          nomeFamilia: familia.nome,
          plano: familia.plano,
          valorCota,
          admNome: adm?.nome || "ADM",
          admPixChave: familia.adm_pix_chave,
          admPixNome: familia.adm_pix_nome,
        });
        await enviarEGravar(familia.grupo_wa_jid, `Grupo ${familia.grupo_wa_nome || familia.nome}`, msg);
      }
    } else if (tipo === "renovacao_d30") {
      if (canal === "dm" || canal === "ambos") {
        const alvos = membros.filter((m) => m.renovacao_status === "pendente");
        for (const m of alvos) {
          const jid = jidWhatsappDeNumero(m.whatsapp);
          if (!jid) continue;
          const msg = montarMensagemRenovacaoD30({
            nomeMembro: m.nome,
            nomeFamilia: familia.nome,
            dataVencimento: familia.data_vencimento,
            valorCota,
          });
          await enviarEGravar(jid, m.nome, msg);
        }
      }
      if ((canal === "grupo" || canal === "ambos") && familia.grupo_wa_jid) {
        const msg = montarMensagemRenovacaoD30({
          nomeFamilia: familia.nome,
          dataVencimento: familia.data_vencimento,
          valorCota,
        });
        await enviarEGravar(familia.grupo_wa_jid, `Grupo ${familia.grupo_wa_nome || familia.nome}`, msg);
      }
      atualizarFamiliaNso(familia.id, { status: "renovacao" });
    } else if (tipo === "mensagem_livre") {
      const texto = String(body.texto || "").trim();
      if (!texto) return NextResponse.json({ erro: "Digite a mensagem." }, { status: 400 });
      if ((canal === "grupo" || canal === "ambos") && familia.grupo_wa_jid) {
        await enviarEGravar(familia.grupo_wa_jid, `Grupo ${familia.grupo_wa_nome || familia.nome}`, texto);
      }
      if (canal === "dm" || canal === "ambos") {
        for (const m of membros) {
          const jid = jidWhatsappDeNumero(m.whatsapp);
          if (jid) await enviarEGravar(jid, m.nome, texto);
        }
      }
    } else {
      return NextResponse.json({ erro: "Tipo de disparo inválido." }, { status: 400 });
    }

    if (enviados === 0 && falhas === 0) {
      return NextResponse.json({
        ok: true,
        enviados: 0,
        falhas: 0,
        aviso: "Nenhum destinatário pendente para este canal (verifique se há membros pendentes ou grupo vinculado).",
      });
    }

    return NextResponse.json({
      ok: falhas === 0,
      enviados,
      falhas,
      erro: erros[0] || undefined,
    });
  }

  return NextResponse.json({ erro: "Ação inválida." }, { status: 400 });
}
