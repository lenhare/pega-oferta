"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Gaveta } from "@/components/ui/gaveta";
import {
  calcularCotaPix,
  diasParaVencimento,
  estaEmJanelaRenovacao,
  formatarDataBr,
  formatarReaisNso,
  formatarWhatsappBr,
  MAX_MEMBROS_NSO,
  PLANO_NSO_PADRAO,
  VALOR_NSO_PADRAO,
} from "@/lib/nso-utils";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Edit3,
  ExternalLink,
  Gamepad2,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";

interface FilaItem {
  id: string;
  nome: string;
  whatsapp: string;
  email_nintendo: string;
  topa_adm: number;
  compliance_contato: number;
  compliance_regras: number;
  compliance_status: "pendente" | "aprovado" | "recusado";
  status: "aguardando" | "alocado" | "cancelado";
  observacoes: string;
  criado_em: string;
}

interface Membro {
  id: string;
  familia_id: string;
  fila_id: string | null;
  nome: string;
  whatsapp: string;
  email_nintendo: string;
  eh_adm: number;
  convite_enviado: number;
  pix_pago: number;
  renovacao_status: "pendente" | "confirmado" | "sair";
  ativo: number;
  criado_em: string;
}

interface Familia {
  id: string;
  nome: string;
  plano: string;
  valor_total: number;
  adm_pix_chave: string;
  adm_pix_nome: string;
  grupo_wa_jid: string;
  grupo_wa_nome: string;
  data_inicio: string;
  data_vencimento: string;
  status: "formando" | "aguardando_pix" | "ativa" | "renovacao" | "encerrada";
  observacoes: string;
  membros: Membro[];
}

interface LogItem {
  id: string;
  familia_id: string | null;
  tipo: string;
  destino: string;
  mensagem: string;
  ok: number;
  detalhe: string;
  criado_em: string;
}

interface WaStatus {
  instancia: string;
  estado: string;
  numero: string | null;
  grupos: Array<{ jid: string; nome: string; participantes?: number }>;
}

const LABEL_STATUS_FAMILIA: Record<Familia["status"], { texto: string; classe: string }> = {
  formando: { texto: "Formando", classe: "selo-alerta" },
  aguardando_pix: { texto: "Aguardando Pix / Convites", classe: "selo-alerta" },
  ativa: { texto: "Ativa ✓", classe: "selo-ok" },
  renovacao: { texto: "Renovação D-30", classe: "border-erro/40 bg-erro/10 text-erro" },
  encerrada: { texto: "Encerrada", classe: "" },
};

export default function FamiliaNsoPage() {
  const [aba, setAba] = useState<"fila" | "familias" | "renovacao">("familias");
  const [fila, setFila] = useState<FilaItem[]>([]);
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [logs, setLogs] = useState<LogItem[]>([]);
  const [whatsapp, setWhatsapp] = useState<WaStatus>({
    instancia: "moderador",
    estado: "desconectado",
    numero: null,
    grupos: [],
  });
  const [modoTeste, setModoTeste] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [canalDisparo, setCanalDisparo] = useState<"dm" | "grupo" | "ambos">("dm");

  // Gaveta novo interessado na fila
  const [gavetaFila, setGavetaFila] = useState(false);
  const [fNome, setFNome] = useState("");
  const [fWa, setFWa] = useState("");
  const [fEmail, setFEmail] = useState("");
  const [fTopaAdm, setFTopaAdm] = useState(false);
  const [fObs, setFObs] = useState("");

  // Gaveta criar/editar familia
  const [gavetaFamilia, setGavetaFamilia] = useState(false);
  const [editFamiliaId, setEditFamiliaId] = useState<string | null>(null);
  const [famNome, setFamNome] = useState("");
  const [famPlano, setFamPlano] = useState(PLANO_NSO_PADRAO);
  const [famValor, setFamValor] = useState(String(VALOR_NSO_PADRAO));
  const [famPixChave, setFamPixChave] = useState("");
  const [famPixNome, setFamPixNome] = useState("");
  const [famGrupoJid, setFamGrupoJid] = useState("");
  const [famInicio, setFamInicio] = useState("");
  const [famVencimento, setFamVencimento] = useState("");
  const [famStatus, setFamStatus] = useState<Familia["status"]>("formando");
  const [famObs, setFamObs] = useState("");

  // Gaveta substituir / adicionar membro
  const [gavetaMembro, setGavetaMembro] = useState<{
    modo: "adicionar" | "substituir";
    familiaId: string;
    familiaNome: string;
    membroSaindo?: Membro;
  } | null>(null);
  const [membroFilaId, setMembroFilaId] = useState("");
  const [mNome, setMNome] = useState("");
  const [mWa, setMWa] = useState("");
  const [mEmail, setMEmail] = useState("");

  const carregar = useCallback(async () => {
    try {
      const res = await fetch("/api/nso", { cache: "no-store" });
      if (!res.ok) return;
      const d = (await res.json()) as {
        fila: FilaItem[];
        familias: Familia[];
        logs: LogItem[];
        whatsapp: WaStatus;
        modo_teste?: boolean;
      };
      setFila(d.fila || []);
      setFamilias(d.familias || []);
      setLogs(d.logs || []);
      if (d.whatsapp) setWhatsapp(d.whatsapp);
      setModoTeste(Boolean(d.modo_teste));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function acaoApi(payload: Record<string, unknown>, chaveOcupado: string, msgSucesso?: string) {
    setOcupado(chaveOcupado);
    setAviso(null);
    try {
      const res = await fetch("/api/nso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = (await res.json()) as { ok?: boolean; erro?: string; aviso?: string; enviados?: number; falhas?: number; total_alocados?: number };
      if (!res.ok || d.ok === false) {
        setAviso({ ok: false, texto: d.erro || "Não foi possível concluir a ação." });
      } else if (d.aviso) {
        setAviso({ ok: true, texto: d.aviso });
      } else if (msgSucesso) {
        setAviso({ ok: true, texto: msgSucesso });
      } else if (d.enviados !== undefined) {
        setAviso({
          ok: true,
          texto: `Disparo concluído pelo WhatsApp Moderador: ${d.enviados} enviada(s)${d.falhas ? `, ${d.falhas} falha(s)` : ""}.`,
        });
      }
      await carregar();
      return d;
    } finally {
      setOcupado(null);
    }
  }

  const filaAguardando = useMemo(() => fila.filter((i) => i.status === "aguardando"), [fila]);
  const filaAprovados = useMemo(
    () => filaAguardando.filter((i) => i.compliance_status === "aprovado"),
    [filaAguardando]
  );
  const familiasRenovacao = useMemo(
    () =>
      familias.filter(
        (f) => f.status === "renovacao" || (f.status === "ativa" && estaEmJanelaRenovacao(f.data_vencimento, 45))
      ),
    [familias]
  );

  function copiarLinkPublico() {
    const url = `${window.location.origin}/nso`;
    navigator.clipboard?.writeText(url);
    setAviso({ ok: true, texto: `Link de inscrição copiado: ${url}` });
  }

  function copiarEmailsFamilia(fam: Familia) {
    const emails = fam.membros
      .filter((m) => m.eh_adm !== 1)
      .map((m) => m.email_nintendo)
      .filter(Boolean);
    if (emails.length === 0) {
      setAviso({ ok: false, texto: "Nenhum e-mail cadastrado nos membros desta família." });
      return;
    }
    navigator.clipboard?.writeText(emails.join("\n"));
    setAviso({ ok: true, texto: `${emails.length} e-mail(s) copiado(s) para enviar ao ADM!` });
  }

  function abrirEditarFamilia(fam?: Familia) {
    if (fam) {
      setEditFamiliaId(fam.id);
      setFamNome(fam.nome);
      setFamPlano(fam.plano);
      setFamValor(String(fam.valor_total));
      setFamPixChave(fam.adm_pix_chave);
      setFamPixNome(fam.adm_pix_nome);
      setFamGrupoJid(fam.grupo_wa_jid);
      setFamInicio(fam.data_inicio);
      setFamVencimento(fam.data_vencimento);
      setFamStatus(fam.status);
      setFamObs(fam.observacoes);
    } else {
      const hoje = new Date().toISOString().slice(0, 10);
      const proxAno = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`;
      setEditFamiliaId(null);
      setFamNome(`Família NSO #${familias.length + 1}`);
      setFamPlano(PLANO_NSO_PADRAO);
      setFamValor(String(VALOR_NSO_PADRAO));
      setFamPixChave("");
      setFamPixNome("");
      setFamGrupoJid("");
      setFamInicio(hoje);
      setFamVencimento(proxAno);
      setFamStatus("formando");
      setFamObs("");
    }
    setGavetaFamilia(true);
  }

  async function salvarFamilia(e: React.FormEvent) {
    e.preventDefault();
    const grupoSel = whatsapp.grupos.find((g) => g.jid === famGrupoJid);
    await acaoApi(
      {
        acao: editFamiliaId ? "atualizar_familia" : "criar_familia",
        id: editFamiliaId || undefined,
        nome: famNome,
        plano: famPlano,
        valor_total: Number(famValor) || VALOR_NSO_PADRAO,
        adm_pix_chave: famPixChave,
        adm_pix_nome: famPixNome,
        grupo_wa_jid: famGrupoJid,
        grupo_wa_nome: grupoSel?.nome || "",
        data_inicio: famInicio,
        data_vencimento: famVencimento,
        status: famStatus,
        observacoes: famObs,
      },
      "salvar_familia",
      editFamiliaId ? "Família atualizada!" : "Nova família criada!"
    );
    setGavetaFamilia(false);
  }

  async function salvarNovoFila(e: React.FormEvent) {
    e.preventDefault();
    await acaoApi(
      {
        acao: "criar_fila",
        nome: fNome,
        whatsapp: fWa,
        email_nintendo: fEmail,
        topa_adm: fTopaAdm,
        observacoes: fObs,
      },
      "criar_fila",
      "Interessado adicionado à fila de espera!"
    );
    setFNome("");
    setFWa("");
    setFEmail("");
    setFTopaAdm(false);
    setFObs("");
    setGavetaFila(false);
  }

  async function confirmarGavetaMembro(e: React.FormEvent) {
    e.preventDefault();
    if (!gavetaMembro) return;
    if (gavetaMembro.modo === "substituir" && gavetaMembro.membroSaindo) {
      if (!membroFilaId) {
        setAviso({ ok: false, texto: "Selecione alguém aprovado na fila de espera." });
        return;
      }
      await acaoApi(
        {
          acao: "substituir_membro",
          familia_id: gavetaMembro.familiaId,
          membro_saindo_id: gavetaMembro.membroSaindo.id,
          novo_fila_id: membroFilaId,
        },
        "substituir_membro",
        "Membro substituído pela fila de espera!"
      );
    } else if (membroFilaId) {
      const pessoa = filaAguardando.find((x) => x.id === membroFilaId);
      if (!pessoa) return;
      await acaoApi(
        {
          acao: "adicionar_membro",
          familia_id: gavetaMembro.familiaId,
          fila_id: pessoa.id,
          nome: pessoa.nome,
          whatsapp: pessoa.whatsapp,
          email_nintendo: pessoa.email_nintendo,
        },
        "adicionar_membro",
        `${pessoa.nome} adicionado à família!`
      );
    } else {
      await acaoApi(
        {
          acao: "adicionar_membro",
          familia_id: gavetaMembro.familiaId,
          nome: mNome,
          whatsapp: mWa,
          email_nintendo: mEmail,
        },
        "adicionar_membro",
        `${mNome} adicionado à família!`
      );
    }
    setGavetaMembro(null);
    setMembroFilaId("");
    setMNome("");
    setMWa("");
    setMEmail("");
  }

  const waConectado = whatsapp.estado === "conectado";

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="Família Nintendo Switch Online"
        subtitulo="Organize fila de espera, compliance, grupos de 8 vagas, divisão do Pix para o ADM e avisos de renovação D-30 pelo WhatsApp Moderador."
        acoes={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copiarLinkPublico}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copiar link /nso</span>
            </button>
            <button
              type="button"
              onClick={() => setGavetaFila(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>+ Interessado</span>
            </button>
            <button
              type="button"
              onClick={() => abrirEditarFamilia()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3.5 text-xs font-semibold text-acao-texto hover:bg-acao-forte"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nova família</span>
            </button>
          </div>
        }
      />

      {/* Status WhatsApp Moderador + Resumo */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="caixa p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-tinta-3">WhatsApp Moderador</span>
            <span className={`selo ${waConectado ? "selo-ok" : "selo-alerta"}`}>
              {waConectado ? "Conectado" : whatsapp.estado}
            </span>
          </div>
          <p className="mt-1.5 text-sm font-bold text-tinta">
            {waConectado ? formatarWhatsappBr(whatsapp.numero || "") : "Instância moderador"}
          </p>
          <div className="mt-1 flex items-center justify-between text-[11px] text-tinta-3">
            <span>{modoTeste ? "Modo teste (simula envios)" : "Disparo real ativo"}</span>
            {!waConectado && (
              <Link href="/gerencia-grupos" className="font-semibold text-fogo hover:underline">
                Conectar →
              </Link>
            )}
          </div>
        </div>

        <div className="caixa p-4">
          <span className="text-xs font-semibold text-tinta-3">Fila de Espera</span>
          <p className="num mt-1.5 font-display text-2xl font-extrabold text-tinta">
            {filaAguardando.length}
            <span className="ml-1.5 text-xs font-semibold text-ok">({filaAprovados.length} aprovados)</span>
          </p>
          <p className="mt-1 text-[11px] text-tinta-3">
            {filaAprovados.length >= MAX_MEMBROS_NSO
              ? "Já dá para fechar uma família completa!"
              : `Faltam ${Math.max(0, MAX_MEMBROS_NSO - filaAprovados.length)} aprovados para 8/8`}
          </p>
        </div>

        <div className="caixa p-4">
          <span className="text-xs font-semibold text-tinta-3">Famílias Cadastradas</span>
          <p className="num mt-1.5 font-display text-2xl font-extrabold text-tinta">{familias.length}</p>
          <p className="mt-1 text-[11px] text-tinta-3">
            {familias.filter((f) => f.status === "ativa").length} ativa(s) ·{" "}
            {familias.reduce((acc, f) => acc + f.membros.length, 0)} membros no total
          </p>
        </div>

        <div className="caixa p-4">
          <span className="text-xs font-semibold text-tinta-3">Radar de Renovação (D-30)</span>
          <p className={`num mt-1.5 font-display text-2xl font-extrabold ${familiasRenovacao.length > 0 ? "text-erro" : "text-tinta"}`}>
            {familiasRenovacao.length}
          </p>
          <p className="mt-1 text-[11px] text-tinta-3">
            {familiasRenovacao.length > 0 ? "Famílias vencendo em até 45 dias" : "Nenhuma renovação urgente"}
          </p>
        </div>
      </section>

      {aviso && (
        <div
          className={`flex items-center justify-between gap-3 rounded-[12px] border px-4 py-2.5 text-xs font-semibold ${
            aviso.ok
              ? "border-ok/30 bg-ok-suave text-ok"
              : "border-erro/30 bg-erro/10 text-erro"
          }`}
        >
          <span>{aviso.texto}</span>
          <button type="button" onClick={() => setAviso(null)} className="opacity-70 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      {/* Abas + seletor de canal de disparo */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linha pb-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setAba("familias")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              aba === "familias" ? "bg-acao text-acao-texto" : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
            }`}
          >
            Famílias ({familias.length})
          </button>
          <button
            type="button"
            onClick={() => setAba("fila")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              aba === "fila" ? "bg-acao text-acao-texto" : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
            }`}
          >
            Fila &amp; Compliance ({filaAguardando.length})
          </button>
          <button
            type="button"
            onClick={() => setAba("renovacao")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              aba === "renovacao" ? "bg-acao text-acao-texto" : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            <span>Radar D-30 ({familiasRenovacao.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-tinta-3">Disparo WhatsApp:</span>
          <select
            value={canalDisparo}
            onChange={(e) => setCanalDisparo(e.target.value as "dm" | "grupo" | "ambos")}
            className="campo !h-8 !w-auto !py-0 text-xs"
          >
            <option value="dm">Privado (DM de cada membro)</option>
            <option value="grupo">Grupo WhatsApp da família</option>
            <option value="ambos">Ambos (DM + Grupo)</option>
          </select>
        </div>
      </div>

      {carregando ? (
        <div className="caixa flex items-center justify-center gap-2 p-10 text-xs text-tinta-3">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Carregando módulo Família NSO...</span>
        </div>
      ) : (
        <>
          {/* ABA 1: FILA DE ESPERA & COMPLIANCE */}
          {aba === "fila" && (
            <section className="space-y-4">
              <div className="caixa flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <h2 className="font-display text-sm font-extrabold text-tinta">
                    Montagem automática de família (8 vagas)
                  </h2>
                  <p className="text-xs text-tinta-3">
                    Agrupa automaticamente até 8 pessoas com compliance aprovado (priorizando 1 candidato que topa ser ADM).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href="/nso"
                    target="_blank"
                    className="inline-flex h-9 items-center gap-1 rounded-[9px] border border-linha px-3 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                  >
                    <span>Abrir /nso</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                  <button
                    type="button"
                    disabled={filaAprovados.length === 0 || ocupado === "formar_familia"}
                    onClick={() =>
                      acaoApi(
                        { acao: "formar_familia" },
                        "formar_familia",
                        "Família criada com os aprovados da fila! Confira na aba Famílias."
                      ).then(() => setAba("familias"))
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-acao px-3.5 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                  >
                    <Gamepad2 className="h-3.5 w-3.5" />
                    <span>
                      Formar Família ({Math.min(MAX_MEMBROS_NSO, filaAprovados.length)}/{MAX_MEMBROS_NSO} aprovados)
                    </span>
                  </button>
                </div>
              </div>

              {filaAguardando.length === 0 ? (
                <div className="caixa p-8 text-center text-xs text-tinta-3">
                  Ninguém na fila de espera ainda. Compartilhe o link <strong>/nso</strong> ou clique em{" "}
                  <strong>+ Interessado</strong>.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filaAguardando.map((item) => (
                    <article key={item.id} className="caixa space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="font-display text-sm font-extrabold text-tinta">{item.nome}</h3>
                            {item.topa_adm === 1 && (
                              <span className="selo selo-ok inline-flex items-center gap-1">
                                <Crown className="h-3 w-3" /> Topa ADM
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-tinta-2">{formatarWhatsappBr(item.whatsapp)}</p>
                          <p className="truncate text-xs text-tinta-3">{item.email_nintendo || "Sem e-mail Nintendo"}</p>
                          {item.observacoes && <p className="mt-1 text-[11px] text-tinta-3">{item.observacoes}</p>}
                        </div>
                        <span
                          className={`selo shrink-0 ${
                            item.compliance_status === "aprovado"
                              ? "selo-ok"
                              : item.compliance_status === "recusado"
                                ? "border-erro/40 bg-erro/10 text-erro"
                                : "selo-alerta"
                          }`}
                        >
                          {item.compliance_status === "aprovado"
                            ? "Aprovado ✓"
                            : item.compliance_status === "recusado"
                              ? "Recusado"
                              : "Compliance pendente"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linha pt-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-tinta-2">
                            <input
                              type="checkbox"
                              checked={item.compliance_contato === 1}
                              onChange={(e) =>
                                acaoApi(
                                  { acao: "atualizar_fila", id: item.id, compliance_contato: e.target.checked },
                                  `comp_${item.id}`
                                )
                              }
                              className="h-3.5 w-3.5 accent-ok"
                            />
                            <span>Contato OK</span>
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-tinta-2">
                            <input
                              type="checkbox"
                              checked={item.compliance_regras === 1}
                              onChange={(e) =>
                                acaoApi(
                                  { acao: "atualizar_fila", id: item.id, compliance_regras: e.target.checked },
                                  `regras_${item.id}`
                                )
                              }
                              className="h-3.5 w-3.5 accent-ok"
                            />
                            <span>Regras OK</span>
                          </label>
                        </div>

                        <div className="flex items-center gap-2">
                          {item.compliance_status !== "aprovado" && (
                            <button
                              type="button"
                              onClick={() =>
                                acaoApi(
                                  {
                                    acao: "atualizar_fila",
                                    id: item.id,
                                    compliance_contato: true,
                                    compliance_regras: true,
                                    compliance_status: "aprovado",
                                  },
                                  `aprovar_${item.id}`,
                                  `${item.nome} aprovado no compliance!`
                                )
                              }
                              className="inline-flex items-center gap-1 font-semibold text-ok hover:underline"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>Aprovar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => acaoApi({ acao: "remover_fila", id: item.id }, `del_${item.id}`)}
                            className="text-tinta-3 hover:text-erro"
                            title="Remover da fila"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ABA 2: FAMÍLIAS (GRUPOS DE 8 VAGAS) */}
          {aba === "familias" && (
            <section className="space-y-4">
              {familias.length === 0 ? (
                <div className="caixa space-y-3 p-8 text-center">
                  <Gamepad2 className="mx-auto h-10 w-10 text-tinta-3" />
                  <p className="text-sm font-bold text-tinta">Nenhuma família NSO criada ainda</p>
                  <p className="text-xs text-tinta-3">
                    Crie manualmente ou aprove interessados na aba <strong>Fila &amp; Compliance</strong> para formar
                    uma família de 8 vagas em 1 clique.
                  </p>
                </div>
              ) : (
                familias.map((fam) => {
                  const adm = fam.membros.find((m) => m.eh_adm === 1) || null;
                  const naoAdms = fam.membros.filter((m) => m.eh_adm !== 1);
                  const pagos = naoAdms.filter((m) => m.pix_pago === 1).length;
                  const convites = naoAdms.filter((m) => m.convite_enviado === 1).length;
                  const cota = calcularCotaPix(fam.valor_total, MAX_MEMBROS_NSO);
                  const dias = diasParaVencimento(fam.data_vencimento);
                  const alertaVenc = dias !== null && dias <= 30;
                  const stInfo = LABEL_STATUS_FAMILIA[fam.status] || LABEL_STATUS_FAMILIA.formando;

                  return (
                    <article key={fam.id} className="caixa space-y-4 p-5">
                      {/* Cabecalho da Familia */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-base font-extrabold text-tinta">{fam.nome}</h2>
                            <span className={`selo ${stInfo.classe}`}>{stInfo.texto}</span>
                            <span className="selo">
                              {fam.membros.length}/{MAX_MEMBROS_NSO} vagas
                            </span>
                            {alertaVenc && (
                              <span className="selo border-erro/40 bg-erro/10 text-erro">
                                <AlertTriangle className="mr-1 inline h-3 w-3" />
                                {dias! < 0 ? `Vencida há ${Math.abs(dias!)}d` : `Vence em ${dias}d`}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-tinta-2">
                            {fam.plano} · Total <strong>{formatarReaisNso(fam.valor_total)}</strong> → Cota{" "}
                            <strong className="text-ok">{formatarReaisNso(cota)}</strong>/pessoa · Vencimento:{" "}
                            <strong>{formatarDataBr(fam.data_vencimento)}</strong>
                          </p>
                          <p className="mt-0.5 text-xs text-tinta-3">
                            ADM: <strong className="text-tinta">{adm ? adm.nome : "Não definido"}</strong> · Pix ADM:{" "}
                            <code className="rounded bg-fundo px-1.5 py-0.5 font-mono text-[11px] text-tinta">
                              {fam.adm_pix_chave || "não informada"}
                            </code>
                            {fam.grupo_wa_nome ? ` · Grupo WA: ${fam.grupo_wa_nome}` : ""}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => abrirEditarFamilia(fam)}
                            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Editar</span>
                          </button>
                          {fam.membros.length < MAX_MEMBROS_NSO && (
                            <button
                              type="button"
                              onClick={() =>
                                setGavetaMembro({
                                  modo: "adicionar",
                                  familiaId: fam.id,
                                  familiaNome: fam.nome,
                                })
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              <span>+ Membro</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Excluir a família "${fam.nome}"?`)) {
                                acaoApi({ acao: "remover_familia", id: fam.id }, `del_fam_${fam.id}`, "Família removida.");
                              }
                            }}
                            className="inline-flex h-8 items-center rounded-[8px] border border-linha px-2 text-tinta-3 hover:text-erro"
                            title="Excluir família"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Barra de Acoes Rapidas WhatsApp Moderador */}
                      <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-linha bg-fundo p-2.5">
                        <span className="text-[11px] font-bold text-tinta-3">
                          Convites: {convites}/{naoAdms.length} · Pix: {pagos}/{naoAdms.length}
                        </span>
                        <div className="ml-auto flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => copiarEmailsFamilia(fam)}
                            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha bg-superficie px-2.5 text-xs font-semibold text-tinta hover:bg-rebaixo"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copiar e-mails</span>
                          </button>
                          <button
                            type="button"
                            disabled={ocupado === `emails_${fam.id}`}
                            onClick={() =>
                              acaoApi(
                                { acao: "disparar_whatsapp", familia_id: fam.id, tipo: "emails_adm", canal: "dm" },
                                `emails_${fam.id}`
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha bg-superficie px-2.5 text-xs font-semibold text-tinta hover:bg-rebaixo disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5 text-fogo" />
                            <span>Enviar e-mails p/ ADM</span>
                          </button>
                          <button
                            type="button"
                            disabled={ocupado === `pix_${fam.id}`}
                            onClick={() =>
                              acaoApi(
                                {
                                  acao: "disparar_whatsapp",
                                  familia_id: fam.id,
                                  tipo: "cobranca_pix",
                                  canal: canalDisparo,
                                },
                                `pix_${fam.id}`
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-ok px-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>Cobrar Pix pendentes</span>
                          </button>
                          <button
                            type="button"
                            disabled={ocupado === `d30_${fam.id}`}
                            onClick={() =>
                              acaoApi(
                                {
                                  acao: "disparar_whatsapp",
                                  familia_id: fam.id,
                                  tipo: "renovacao_d30",
                                  canal: canalDisparo,
                                },
                                `d30_${fam.id}`
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-acao px-2.5 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                          >
                            <Bell className="h-3.5 w-3.5" />
                            <span>Aviso D-30</span>
                          </button>
                        </div>
                      </div>

                      {/* Tabela de Membros */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-linha text-[11px] font-semibold text-tinta-3">
                              <th className="py-2 pr-3">Membro</th>
                              <th className="py-2 pr-3">E-mail Nintendo</th>
                              <th className="py-2 pr-3 text-center">Convite</th>
                              <th className="py-2 pr-3 text-center">Pix ADM</th>
                              <th className="py-2 pr-3">Renovação</th>
                              <th className="py-2 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-linha/60">
                            {fam.membros.map((m) => (
                              <tr key={m.id}>
                                <td className="py-2 pr-3">
                                  <div className="flex items-center gap-1.5 font-semibold text-tinta">
                                    {m.eh_adm === 1 && <Crown className="h-3.5 w-3.5 text-fogo" />}
                                    <span>{m.nome}</span>
                                  </div>
                                  <div className="font-mono text-[11px] text-tinta-3">
                                    {formatarWhatsappBr(m.whatsapp)}
                                  </div>
                                </td>
                                <td className="py-2 pr-3 font-mono text-[11px] text-tinta-2">
                                  {m.email_nintendo || "—"}
                                </td>
                                <td className="py-2 pr-3 text-center">
                                  {m.eh_adm === 1 ? (
                                    <span className="selo selo-ok">ADM</span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        acaoApi(
                                          { acao: "atualizar_membro", id: m.id, convite_enviado: m.convite_enviado !== 1 },
                                          `conv_${m.id}`
                                        )
                                      }
                                      className={`selo ${m.convite_enviado === 1 ? "selo-ok" : ""}`}
                                    >
                                      {m.convite_enviado === 1 ? "Enviado ✓" : "Pendente"}
                                    </button>
                                  )}
                                </td>
                                <td className="py-2 pr-3 text-center">
                                  {m.eh_adm === 1 ? (
                                    <span className="text-[11px] text-tinta-3">Titular</span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        acaoApi(
                                          { acao: "atualizar_membro", id: m.id, pix_pago: m.pix_pago !== 1 },
                                          `pixm_${m.id}`
                                        )
                                      }
                                      className={`selo ${m.pix_pago === 1 ? "selo-ok" : "selo-alerta"}`}
                                    >
                                      {m.pix_pago === 1 ? "Pago ✓" : "Pendente"}
                                    </button>
                                  )}
                                </td>
                                <td className="py-2 pr-3">
                                  <select
                                    value={m.renovacao_status}
                                    onChange={(e) =>
                                      acaoApi(
                                        { acao: "atualizar_membro", id: m.id, renovacao_status: e.target.value },
                                        `ren_${m.id}`
                                      )
                                    }
                                    className="campo !h-7 !w-auto !py-0 text-[11px]"
                                  >
                                    <option value="pendente">Aguardando</option>
                                    <option value="confirmado">✅ Renova</option>
                                    <option value="sair">❌ Vai sair</option>
                                  </select>
                                </td>
                                <td className="py-2 text-right">
                                  <div className="inline-flex items-center gap-2">
                                    {m.eh_adm !== 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          acaoApi(
                                            { acao: "atualizar_membro", id: m.id, eh_adm: true },
                                            `adm_${m.id}`,
                                            `${m.nome} definido como ADM da família!`
                                          )
                                        }
                                        className="text-[11px] font-semibold text-tinta-3 hover:text-fogo"
                                        title="Definir como ADM"
                                      >
                                        Tornar ADM
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setGavetaMembro({
                                          modo: "substituir",
                                          familiaId: fam.id,
                                          familiaNome: fam.nome,
                                          membroSaindo: m,
                                        })
                                      }
                                      className="text-[11px] font-semibold text-fogo hover:underline"
                                    >
                                      Trocar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => acaoApi({ acao: "remover_membro", id: m.id }, `rm_${m.id}`)}
                                      className="text-tinta-3 hover:text-erro"
                                      title="Remover membro"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </article>
                  );
                })
              )}
            </section>
          )}

          {/* ABA 3: RADAR D-30 + LOGS */}
          {aba === "renovacao" && (
            <section className="space-y-4">
              {familiasRenovacao.length === 0 ? (
                <div className="caixa p-8 text-center text-xs text-tinta-3">
                  Nenhuma família vencendo nos próximos 45 dias.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {familiasRenovacao.map((fam) => {
                    const dias = diasParaVencimento(fam.data_vencimento);
                    const confirmados = fam.membros.filter((m) => m.renovacao_status === "confirmado").length;
                    const saindo = fam.membros.filter((m) => m.renovacao_status === "sair").length;
                    const pendentes = fam.membros.filter((m) => m.renovacao_status === "pendente").length;
                    const proxAno = fam.data_vencimento
                      ? `${Number(fam.data_vencimento.slice(0, 4)) + 1}${fam.data_vencimento.slice(4)}`
                      : "";

                    return (
                      <article key={fam.id} className="caixa space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-display text-sm font-extrabold text-tinta">{fam.nome}</h3>
                            <p className="text-xs text-tinta-2">
                              Vence em <strong>{formatarDataBr(fam.data_vencimento)}</strong>
                            </p>
                          </div>
                          <span className="selo border-erro/40 bg-erro/10 text-erro">
                            {dias !== null && dias < 0 ? `Vencida (${Math.abs(dias)}d)` : `${dias} dias`}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-2 text-xs">
                          <span className="selo selo-ok">✅ {confirmados} renovam</span>
                          <span className="selo border-erro/30 bg-erro/10 text-erro">❌ {saindo} saem</span>
                          <span className="selo selo-alerta">⏳ {pendentes} sem resposta</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-linha pt-2.5">
                          <button
                            type="button"
                            disabled={ocupado === `rad_d30_${fam.id}`}
                            onClick={() =>
                              acaoApi(
                                {
                                  acao: "disparar_whatsapp",
                                  familia_id: fam.id,
                                  tipo: "renovacao_d30",
                                  canal: canalDisparo,
                                },
                                `rad_d30_${fam.id}`
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-[8px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                          >
                            <Bell className="h-3.5 w-3.5" />
                            <span>Cobrar resposta D-30</span>
                          </button>
                          {proxAno && (
                            <button
                              type="button"
                              disabled={ocupado === `ciclo_${fam.id}`}
                              onClick={() =>
                                acaoApi(
                                  {
                                    acao: "renovar_familia",
                                    familia_id: fam.id,
                                    nova_data_vencimento: proxAno,
                                  },
                                  `ciclo_${fam.id}`,
                                  `Ciclo renovado até ${formatarDataBr(proxAno)}! Pix dos membros resetado.`
                                )
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha px-3 text-xs font-semibold text-ok hover:bg-ok-suave disabled:opacity-50"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Fechar renovação (+1 ano)</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {/* Logs recentes */}
              <div className="caixa p-4">
                <h3 className="mb-3 font-display text-sm font-extrabold text-tinta">
                  Histórico de disparos (WhatsApp Moderador)
                </h3>
                {logs.length === 0 ? (
                  <p className="text-xs text-tinta-3">Nenhum disparo registrado ainda.</p>
                ) : (
                  <div className="space-y-2">
                    {logs.slice(0, 15).map((l) => (
                      <div
                        key={l.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-linha bg-fundo px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          {l.ok === 1 ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-ok" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-erro" />
                          )}
                          <span className="font-semibold text-tinta">{l.destino}</span>
                          <span className="selo text-[10px]">{l.tipo}</span>
                          <span className="text-tinta-3">{l.detalhe}</span>
                        </div>
                        <span className="font-mono text-[11px] text-tinta-3">
                          {new Date(l.criado_em).toLocaleString("pt-BR")}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      )}

      {/* GAVETA: CADASTRAR INTERESSADO NA FILA */}
      <Gaveta
        aberta={gavetaFila}
        onFechar={() => setGavetaFila(false)}
        titulo="Adicionar à Fila de Espera"
        subtitulo="Ou compartilhe o link público /nso para o interessado preencher sozinho."
      >
        <form onSubmit={salvarNovoFila} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Nome *</label>
            <input required value={fNome} onChange={(e) => setFNome(e.target.value)} className="campo" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">WhatsApp (com DDD) *</label>
            <input
              required
              value={fWa}
              onChange={(e) => setFWa(e.target.value)}
              placeholder="(11) 99999-8888"
              className="campo font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">E-mail conta Nintendo</label>
            <input type="email" value={fEmail} onChange={(e) => setFEmail(e.target.value)} className="campo" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Observações</label>
            <input value={fObs} onChange={(e) => setFObs(e.target.value)} className="campo" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-tinta-2">
            <input
              type="checkbox"
              checked={fTopaAdm}
              onChange={(e) => setFTopaAdm(e.target.checked)}
              className="h-4 w-4 accent-fogo"
            />
            <span>Topa ser ADM do grupo família</span>
          </label>
          <button
            type="submit"
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-xs font-semibold text-acao-texto hover:bg-acao-forte"
          >
            <Check className="h-4 w-4" />
            <span>Salvar na fila</span>
          </button>
        </form>
      </Gaveta>

      {/* GAVETA: CRIAR / EDITAR FAMÍLIA */}
      <Gaveta
        aberta={gavetaFamilia}
        onFechar={() => setGavetaFamilia(false)}
        titulo={editFamiliaId ? "Editar Família NSO" : "Nova Família NSO"}
        subtitulo="Configure plano, valor total (dividido por 8), chave Pix do ADM, vencimento e grupo WhatsApp."
      >
        <form onSubmit={salvarFamilia} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Nome da família *</label>
            <input required value={famNome} onChange={(e) => setFamNome(e.target.value)} className="campo" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Plano</label>
              <input value={famPlano} onChange={(e) => setFamPlano(e.target.value)} className="campo" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Valor total (R$)</label>
              <input
                type="number"
                step="0.01"
                value={famValor}
                onChange={(e) => setFamValor(e.target.value)}
                className="campo font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Chave Pix do ADM</label>
              <input
                value={famPixChave}
                onChange={(e) => setFamPixChave(e.target.value)}
                placeholder="CPF, e-mail, celular ou aleatória"
                className="campo font-mono text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Titular Pix (opcional)</label>
              <input value={famPixNome} onChange={(e) => setFamPixNome(e.target.value)} className="campo" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Início da assinatura</label>
              <input type="date" value={famInicio} onChange={(e) => setFamInicio(e.target.value)} className="campo" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Vencimento</label>
              <input
                type="date"
                value={famVencimento}
                onChange={(e) => setFamVencimento(e.target.value)}
                className="campo"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Status</label>
              <select
                value={famStatus}
                onChange={(e) => setFamStatus(e.target.value as Familia["status"])}
                className="campo"
              >
                <option value="formando">Formando</option>
                <option value="aguardando_pix">Aguardando Pix / Convites</option>
                <option value="ativa">Ativa</option>
                <option value="renovacao">Renovação D-30</option>
                <option value="encerrada">Encerrada</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">Grupo WhatsApp (opcional)</label>
              <select value={famGrupoJid} onChange={(e) => setFamGrupoJid(e.target.value)} className="campo">
                <option value="">Sem grupo vinculado</option>
                {whatsapp.grupos.map((g) => (
                  <option key={g.jid} value={g.jid}>
                    {g.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Observações</label>
            <input value={famObs} onChange={(e) => setFamObs(e.target.value)} className="campo" />
          </div>
          <button
            type="submit"
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-xs font-semibold text-acao-texto hover:bg-acao-forte"
          >
            <Check className="h-4 w-4" />
            <span>Salvar família</span>
          </button>
        </form>
      </Gaveta>

      {/* GAVETA: ADICIONAR OU SUBSTITUIR MEMBRO */}
      <Gaveta
        aberta={Boolean(gavetaMembro)}
        onFechar={() => setGavetaMembro(null)}
        titulo={
          gavetaMembro?.modo === "substituir"
            ? `Substituir ${gavetaMembro.membroSaindo?.nome || "membro"}`
            : `Adicionar membro · ${gavetaMembro?.familiaNome || ""}`
        }
        subtitulo="Puxe um aprovado da fila de espera (ou cadastre manualmente)."
      >
        <form onSubmit={confirmarGavetaMembro} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">
              Escolher da fila de espera ({filaAguardando.length} aguardando)
            </label>
            <select
              value={membroFilaId}
              onChange={(e) => setMembroFilaId(e.target.value)}
              className="campo"
            >
              <option value="">
                {gavetaMembro?.modo === "substituir"
                  ? "Selecione quem entra no lugar..."
                  : "— Ou preencher manualmente abaixo —"}
              </option>
              {filaAguardando.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.compliance_status === "aprovado" ? "✅ " : "⏳ "}
                  {f.nome} ({formatarWhatsappBr(f.whatsapp)})
                </option>
              ))}
            </select>
          </div>

          {gavetaMembro?.modo === "adicionar" && !membroFilaId && (
            <div className="space-y-3 border-t border-linha pt-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Nome *</label>
                <input required value={mNome} onChange={(e) => setMNome(e.target.value)} className="campo" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">WhatsApp *</label>
                <input required value={mWa} onChange={(e) => setMWa(e.target.value)} className="campo font-mono" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">E-mail Nintendo</label>
                <input type="email" value={mEmail} onChange={(e) => setMEmail(e.target.value)} className="campo" />
              </div>
            </div>
          )}

          <button
            type="submit"
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-xs font-semibold text-acao-texto hover:bg-acao-forte"
          >
            <Users className="h-4 w-4" />
            <span>{gavetaMembro?.modo === "substituir" ? "Confirmar substituição" : "Adicionar à família"}</span>
          </button>
        </form>
      </Gaveta>
    </div>
  );
}
