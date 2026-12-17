"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Flame,
  Gamepad2,
  Heart,
  Loader2,
  MessageCircle,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type { JogoAnuncio, JogosConfig, JogosResumo } from "@/lib/jogos-db";
import {
  corPlataforma,
  diasRestantesPatrocinio,
  formatarPrecoJogo,
  formatarWhatsappJogo,
  LABEL_ENTREGA_JOGO,
  LABEL_ESTADO_JOGO,
  LABEL_MIDIA_JOGO,
  LABEL_STATUS_ANUNCIO,
  LABEL_TIPO_ANUNCIO,
  patrocinioEstaAtivo,
  PLATAFORMAS_JOGOS,
  somarDiasIso,
  type EntregaJogo,
  type EstadoConservacaoJogo,
  type MidiaJogo,
  type NivelPatrocinioJogo,
  type StatusAnuncioJogo,
  type TipoAnuncioJogo,
} from "@/lib/jogos-utils";

type AbaAdmin = "aprovacao" | "todos" | "patrocinados" | "config";

interface FormAnuncioState {
  id?: string;
  titulo: string;
  plataforma: string;
  tipo: TipoAnuncioJogo;
  preco: string;
  jogos_interesse: string;
  estado: EstadoConservacaoJogo;
  midia: MidiaJogo;
  cidade: string;
  entrega: EntregaJogo;
  descricao: string;
  imagem_url: string;
  vendedor_nome: string;
  vendedor_whatsapp: string;
  status: StatusAnuncioJogo;
  patrocinado: boolean;
  patrocinio_nivel: NivelPatrocinioJogo;
  patrocinio_ate: string;
  patrocinio_valor: string;
  patrocinio_badge: string;
  prioridade: string;
}

const FORM_VAZIO: FormAnuncioState = {
  titulo: "",
  plataforma: PLATAFORMAS_JOGOS[0],
  tipo: "ambos",
  preco: "",
  jogos_interesse: "",
  estado: "seminovo",
  midia: "fisica",
  cidade: "",
  entrega: "ambos",
  descricao: "",
  imagem_url: "",
  vendedor_nome: "",
  vendedor_whatsapp: "",
  status: "aprovado",
  patrocinado: false,
  patrocinio_nivel: "destaque",
  patrocinio_ate: somarDiasIso(7),
  patrocinio_valor: "",
  patrocinio_badge: "",
  prioridade: "0",
};

export default function GerenciaTinderJogosPage() {
  const [aba, setAba] = useState<AbaAdmin>("aprovacao");
  const [anuncios, setAnuncios] = useState<JogoAnuncio[]>([]);
  const [resumo, setResumo] = useState<JogosResumo | null>(null);
  const [config, setConfig] = useState<JogosConfig | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [linkCopiado, setLinkCopiado] = useState(false);

  // Filtros da aba "todos"
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState<StatusAnuncioJogo | "todos">("todos");
  const [plataformaFiltro, setPlataformaFiltro] = useState("todas");

  // Modal Criar / Editar
  const [modalFormAberto, setModalFormAberto] = useState(false);
  const [form, setForm] = useState<FormAnuncioState>(FORM_VAZIO);

  // Modal Patrocínio
  const [modalPatrocinio, setModalPatrocinio] = useState<{
    anuncio: JogoAnuncio;
    ativo: boolean;
    nivel: NivelPatrocinioJogo;
    ate: string;
    valor: string;
    badge: string;
    prioridade: string;
  } | null>(null);

  // Modal Rejeição
  const [modalRejeitar, setModalRejeitar] = useState<{
    anuncio: JogoAnuncio;
    motivo: string;
  } | null>(null);

  // Form Config
  const [cfgForm, setCfgForm] = useState<JogosConfig | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch("/api/jogos", { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        anuncios?: JogoAnuncio[];
        resumo?: JogosResumo;
        config?: JogosConfig;
        erro?: string;
      };
      if (!res.ok || !data.ok) {
        setAviso({ tipo: "erro", texto: data.erro || "Erro ao carregar dados." });
      } else {
        setAnuncios(data.anuncios || []);
        setResumo(data.resumo || null);
        setConfig(data.config || null);
        setCfgForm(data.config || null);
      }
    } catch {
      setAviso({ tipo: "erro", texto: "Erro de conexão ao carregar anúncios." });
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function executarAcao(payload: Record<string, unknown>, msgSucesso: string) {
    setSalvando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/jogos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; erro?: string };
      if (!res.ok || !data.ok) {
        setAviso({ tipo: "erro", texto: data.erro || "Não foi possível completar a ação." });
        return false;
      }
      setAviso({ tipo: "ok", texto: msgSucesso });
      await carregar();
      return true;
    } catch {
      setAviso({ tipo: "erro", texto: "Erro de conexão." });
      return false;
    } finally {
      setSalvando(false);
    }
  }

  const pendentes = useMemo(
    () => anuncios.filter((a) => a.status === "pendente"),
    [anuncios]
  );

  const listaPatrocinados = useMemo(
    () =>
      anuncios.filter(
        (a) =>
          a.patrocinado === 1 ||
          (a.solicitou_patrocinio === 1 && a.status !== "rejeitado" && a.status !== "vendido")
      ),
    [anuncios]
  );

  const listaFiltrada = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return anuncios.filter((a) => {
      if (statusFiltro !== "todos" && a.status !== statusFiltro) return false;
      if (plataformaFiltro !== "todas" && a.plataforma !== plataformaFiltro) return false;
      if (t) {
        const texto = `${a.titulo} ${a.plataforma} ${a.vendedor_nome} ${a.cidade} ${a.vendedor_whatsapp}`.toLowerCase();
        if (!texto.includes(t)) return false;
      }
      return true;
    });
  }, [anuncios, busca, statusFiltro, plataformaFiltro]);

  function abrirModalNovo() {
    setForm({
      ...FORM_VAZIO,
      patrocinio_ate: somarDiasIso(7),
      patrocinio_valor: config ? String(config.valor_patrocinio_7d) : "",
    });
    setModalFormAberto(true);
  }

  function abrirModalEditar(a: JogoAnuncio) {
    setForm({
      id: a.id,
      titulo: a.titulo,
      plataforma: a.plataforma,
      tipo: a.tipo,
      preco: a.preco > 0 ? String(a.preco) : "",
      jogos_interesse: a.jogos_interesse,
      estado: a.estado,
      midia: a.midia,
      cidade: a.cidade,
      entrega: a.entrega,
      descricao: a.descricao,
      imagem_url: a.imagem_url,
      vendedor_nome: a.vendedor_nome,
      vendedor_whatsapp: a.vendedor_whatsapp,
      status: a.status,
      patrocinado: Boolean(a.patrocinado),
      patrocinio_nivel: a.patrocinio_nivel || "destaque",
      patrocinio_ate: a.patrocinio_ate || somarDiasIso(7),
      patrocinio_valor: a.patrocinio_valor > 0 ? String(a.patrocinio_valor) : "",
      patrocinio_badge: a.patrocinio_badge,
      prioridade: String(a.prioridade || 0),
    });
    setModalFormAberto(true);
  }

  function abrirModalPatrocinio(a: JogoAnuncio) {
    setModalPatrocinio({
      anuncio: a,
      ativo: true,
      nivel: a.patrocinio_nivel || "destaque",
      ate: a.patrocinio_ate || somarDiasIso(7),
      valor:
        a.patrocinio_valor > 0
          ? String(a.patrocinio_valor)
          : config
            ? String(config.valor_patrocinio_7d)
            : "",
      badge: a.patrocinio_badge || "",
      prioridade: String(a.prioridade || 0),
    });
  }

  async function salvarFormularioAnuncio(e: React.FormEvent) {
    e.preventDefault();
    const precoNum = Number(String(form.preco || "0").replace(",", "."));
    const patValorNum = Number(String(form.patrocinio_valor || "0").replace(",", "."));
    const ok = await executarAcao(
      {
        acao: form.id ? "editar" : "criar",
        id: form.id,
        titulo: form.titulo,
        plataforma: form.plataforma,
        tipo: form.tipo,
        preco: Number.isFinite(precoNum) ? precoNum : 0,
        jogos_interesse: form.jogos_interesse,
        estado: form.estado,
        midia: form.midia,
        cidade: form.cidade,
        entrega: form.entrega,
        descricao: form.descricao,
        imagem_url: form.imagem_url,
        vendedor_nome: form.vendedor_nome,
        vendedor_whatsapp: form.vendedor_whatsapp,
        status: form.status,
        patrocinado: form.patrocinado,
        patrocinio_nivel: form.patrocinio_nivel,
        patrocinio_ate: form.patrocinio_ate,
        patrocinio_valor: Number.isFinite(patValorNum) ? patValorNum : 0,
        patrocinio_badge: form.patrocinio_badge,
        prioridade: Number(form.prioridade || 0),
      },
      form.id ? "Anúncio atualizado!" : "Anúncio criado com sucesso!"
    );
    if (ok) setModalFormAberto(false);
  }

  async function salvarPatrocinio(e: React.FormEvent) {
    e.preventDefault();
    if (!modalPatrocinio) return;
    const val = Number(String(modalPatrocinio.valor || "0").replace(",", "."));
    const ok = await executarAcao(
      {
        acao: "patrocinar",
        id: modalPatrocinio.anuncio.id,
        patrocinado: modalPatrocinio.ativo,
        patrocinio_nivel: modalPatrocinio.nivel,
        patrocinio_ate: modalPatrocinio.ate,
        patrocinio_valor: Number.isFinite(val) ? val : 0,
        patrocinio_badge: modalPatrocinio.badge,
        prioridade: Number(modalPatrocinio.prioridade || 0),
      },
      modalPatrocinio.ativo ? "Patrocínio salvo e ativo!" : "Patrocínio removido."
    );
    if (ok) setModalPatrocinio(null);
  }

  async function confirmarRejeicao(e: React.FormEvent) {
    e.preventDefault();
    if (!modalRejeitar) return;
    const ok = await executarAcao(
      {
        acao: "rejeitar",
        id: modalRejeitar.anuncio.id,
        motivo_rejeicao: modalRejeitar.motivo,
      },
      "Anúncio rejeitado."
    );
    if (ok) setModalRejeitar(null);
  }

  async function salvarConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!cfgForm) return;
    await executarAcao(
      {
        acao: "salvar_config",
        ...cfgForm,
      },
      "Configurações salvas!"
    );
  }

  function copiarLinkPublico() {
    const url = `${window.location.origin}/jogos`;
    void navigator.clipboard.writeText(url);
    setLinkCopiado(true);
    setTimeout(() => setLinkCopiado(false), 2000);
  }

  function badgeStatus(status: StatusAnuncioJogo) {
    if (status === "aprovado") return "bg-ok-suave text-ok";
    if (status === "pendente") return "bg-alerta-suave text-alerta";
    if (status === "rejeitado") return "bg-erro-suave text-erro";
    if (status === "vendido") return "bg-rebaixo text-tinta-2";
    return "bg-rebaixo text-tinta-3";
  }

  return (
    <div className="space-y-6">
      <PageHeader
        subtitulo="Modere anúncios de venda e troca de jogos, aprove cadastros da comunidade e gerencie destaques patrocinados do Tinder de Jogos."
        acoes={
          <>
            <button
              type="button"
              onClick={copiarLinkPublico}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{linkCopiado ? "Link copiado!" : "Copiar link /jogos"}</span>
            </button>
            <a
              href="/jogos"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Abrir página</span>
            </a>
            <button
              type="button"
              onClick={abrirModalNovo}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3.5 text-xs font-bold text-acao-texto hover:bg-acao-forte"
            >
              <Plus className="h-4 w-4" />
              <span>Novo anúncio</span>
            </button>
          </>
        }
      />

      {aviso && (
        <div
          className={`flex items-center justify-between gap-2 rounded-[12px] border px-4 py-2.5 text-xs font-semibold ${
            aviso.tipo === "ok"
              ? "border-ok/30 bg-ok-suave text-ok"
              : "border-erro/30 bg-erro-suave text-erro"
          }`}
        >
          <span>{aviso.texto}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Fechar aviso">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setAba("aprovacao")}
          className="caixa p-4 text-left transition hover:ring-1 hover:ring-fogo/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-tinta-3">
              Aguardando aprovação
            </span>
            <Clock className="h-4 w-4 text-alerta" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-tinta">
            {resumo?.pendentes ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-tinta-3">
            Cadastros enviados pela página pública
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFiltro("aprovado");
            setAba("todos");
          }}
          className="caixa p-4 text-left transition hover:ring-1 hover:ring-ok/40"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-tinta-3">
              Ativos no baralho
            </span>
            <Flame className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-tinta">
            {resumo?.aprovados ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-tinta-3">
            {resumo?.vendidos ?? 0} já marcados como vendidos
          </p>
        </button>

        <button
          type="button"
          onClick={() => setAba("patrocinados")}
          className="caixa p-4 text-left transition hover:ring-1 hover:ring-amber-400"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-tinta-3">
              Patrocinados ativos
            </span>
            <Crown className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-tinta">
            {resumo?.patrocinados_ativos ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
            {(resumo?.patrocinados_solicitados ?? 0) > 0
              ? `${resumo?.patrocinados_solicitados} pedindo destaque`
              : "Nenhuma solicitação pendente"}
          </p>
        </button>

        <div className="caixa p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-tinta-3">
              Matches & Receita
            </span>
            <Heart className="h-4 w-4 text-ok" />
          </div>
          <p className="mt-2 font-display text-2xl font-extrabold text-tinta">
            {resumo?.total_likes ?? 0}{" "}
            <span className="text-xs font-semibold text-tinta-3">
              ({resumo?.total_contatos ?? 0} WhatsApp)
            </span>
          </p>
          <p className="mt-0.5 text-[11px] font-semibold text-ok">
            Patrocínios: {formatarPrecoJogo(resumo?.receita_patrocinios ?? 0)}
          </p>
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-linha pb-3">
        {(
          [
            {
              id: "aprovacao",
              label: "Fila de aprovação",
              conta: resumo?.pendentes ?? 0,
              icon: Clock,
            },
            {
              id: "todos",
              label: "Todos os anúncios",
              conta: anuncios.length,
              icon: Gamepad2,
            },
            {
              id: "patrocinados",
              label: "Patrocinados",
              conta: listaPatrocinados.length,
              icon: Crown,
            },
            {
              id: "config",
              label: "Configurações",
              icon: Settings,
            },
          ] as Array<{
            id: AbaAdmin;
            label: string;
            conta?: number;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const ativo = aba === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAba(tab.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-xs font-bold transition ${
                ativo
                  ? "bg-acao text-acao-texto shadow-sm"
                  : "bg-superficie text-tinta-2 hover:bg-rebaixo hover:text-tinta"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.conta !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                    ativo ? "bg-white/20 text-white" : "bg-rebaixo text-tinta-2"
                  }`}
                >
                  {tab.conta}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Conteúdo das abas */}
      {carregando ? (
        <div className="caixa flex items-center justify-center gap-2 py-16 text-xs text-tinta-3">
          <Loader2 className="h-5 w-5 animate-spin text-fogo" />
          <span>Carregando anúncios...</span>
        </div>
      ) : aba === "aprovacao" ? (
        pendentes.length === 0 ? (
          <div className="caixa p-10 text-center">
            <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-ok" />
            <h3 className="font-display text-base font-extrabold text-tinta">
              Fila de aprovação zerada!
            </h3>
            <p className="mt-1 text-xs text-tinta-2">
              Novos anúncios enviados pela página pública <code>/jogos</code> aparecerão aqui para sua aprovação.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {pendentes.map((a) => (
              <div key={a.id} className="caixa flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <div
                  className="h-24 w-24 shrink-0 overflow-hidden rounded-2xl"
                  style={{ background: corPlataforma(a.plataforma).gradiente }}
                >
                  {a.imagem_url ? (
                    <img src={a.imagem_url} alt={a.titulo} className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-white">
                      <Gamepad2 className="h-8 w-8" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-rebaixo px-2 py-0.5 text-[10.5px] font-bold text-tinta-2">
                      {a.plataforma}
                    </span>
                    <span className="rounded-md bg-fogo-suave px-2 py-0.5 text-[10.5px] font-bold text-fogo">
                      {LABEL_TIPO_ANUNCIO[a.tipo]}
                    </span>
                    <span className="rounded-md bg-rebaixo px-2 py-0.5 text-[10.5px] font-semibold text-tinta-3">
                      {LABEL_ESTADO_JOGO[a.estado]} · {LABEL_MIDIA_JOGO[a.midia]}
                    </span>
                    {a.solicitou_patrocinio === 1 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-0.5 text-[10.5px] font-extrabold text-stone-950">
                        <Crown className="h-3 w-3" /> Quer patrocinar!
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="font-display text-base font-extrabold text-tinta">{a.titulo}</h3>
                    <span className="text-sm font-extrabold text-ok">
                      {a.tipo === "troca" ? "Só Troca" : formatarPrecoJogo(a.preco)}
                    </span>
                  </div>

                  {a.jogos_interesse && (
                    <p className="text-xs text-tinta-2">
                      <strong>Aceita na troca:</strong> {a.jogos_interesse}
                    </p>
                  )}
                  {a.descricao && <p className="text-xs text-tinta-2">{a.descricao}</p>}

                  <p className="text-[11px] text-tinta-3">
                    Vendedor: <strong className="text-tinta">{a.vendedor_nome}</strong> ·{" "}
                    {formatarWhatsappJogo(a.vendedor_whatsapp)}
                    {a.cidade ? ` · ${a.cidade}` : ""} · {LABEL_ENTREGA_JOGO[a.entrega]}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() =>
                      void executarAcao({ acao: "aprovar", id: a.id }, `"${a.titulo}" aprovado e publicado!`)
                    }
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-ok px-3.5 text-xs font-bold text-white hover:opacity-95"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Aprovar</span>
                  </button>
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() => abrirModalPatrocinio(a)}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] bg-amber-400 px-3.5 text-xs font-extrabold text-stone-950 hover:bg-amber-300"
                  >
                    <Crown className="h-3.5 w-3.5" />
                    <span>Aprovar + Patrocinar</span>
                  </button>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => abrirModalEditar(a)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-[9px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalRejeitar({ anuncio: a, motivo: "" })}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-[9px] border border-erro/30 px-2.5 text-xs font-semibold text-erro hover:bg-erro-suave"
                    >
                      <XCircle className="h-3 w-3" />
                      <span>Rejeitar</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : aba === "todos" ? (
        <div className="space-y-4">
          <div className="caixa flex flex-wrap items-center gap-2 p-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-tinta-3" />
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar jogo, vendedor, cidade..."
                className="h-9 w-full rounded-[10px] border border-linha bg-fundo pl-8 pr-3 text-xs text-tinta outline-none focus:border-fogo"
              />
            </div>
            <select
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value as StatusAnuncioJogo | "todos")}
              className="h-9 rounded-[10px] border border-linha bg-fundo px-2.5 text-xs font-semibold text-tinta"
            >
              <option value="todos">Todos os status</option>
              <option value="aprovado">Aprovados</option>
              <option value="pendente">Pendentes</option>
              <option value="pausado">Pausados</option>
              <option value="vendido">Vendidos / Trocados</option>
              <option value="rejeitado">Rejeitados</option>
            </select>
            <select
              value={plataformaFiltro}
              onChange={(e) => setPlataformaFiltro(e.target.value)}
              className="h-9 rounded-[10px] border border-linha bg-fundo px-2.5 text-xs font-semibold text-tinta"
            >
              <option value="todas">Todas plataformas</option>
              {PLATAFORMAS_JOGOS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {listaFiltrada.length === 0 ? (
            <div className="caixa p-10 text-center text-xs text-tinta-3">
              Nenhum anúncio encontrado com esses filtros.
            </div>
          ) : (
            <div className="space-y-2.5">
              {listaFiltrada.map((a) => {
                const patAtivo = patrocinioEstaAtivo(a);
                const diasPat = diasRestantesPatrocinio(a.patrocinio_ate);
                return (
                  <div
                    key={a.id}
                    className={`caixa flex flex-col gap-3 p-4 lg:flex-row lg:items-center ${
                      patAtivo ? "ring-1 ring-amber-400/70" : ""
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div
                        className="h-16 w-16 shrink-0 overflow-hidden rounded-xl"
                        style={{ background: corPlataforma(a.plataforma).gradiente }}
                      >
                        {a.imagem_url ? (
                          <img src={a.imagem_url} alt={a.titulo} className="h-full w-full object-cover" />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-white">
                            <Gamepad2 className="h-6 w-6" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${badgeStatus(
                              a.status
                            )}`}
                          >
                            {LABEL_STATUS_ANUNCIO[a.status]}
                          </span>
                          <span className="rounded bg-rebaixo px-1.5 py-0.5 text-[10px] font-bold text-tinta-2">
                            {a.plataforma}
                          </span>
                          <span className="rounded bg-fogo-suave px-1.5 py-0.5 text-[10px] font-bold text-fogo">
                            {LABEL_TIPO_ANUNCIO[a.tipo]}
                          </span>
                          {patAtivo && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-extrabold text-stone-950">
                              <Crown className="h-3 w-3" />
                              {a.patrocinio_nivel === "super_destaque" ? "Super" : "Patrocinado"}
                              {diasPat !== null ? ` (${diasPat}d)` : ""}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-baseline gap-2">
                          <h3 className="truncate font-display text-sm font-extrabold text-tinta">
                            {a.titulo}
                          </h3>
                          <span className="text-xs font-extrabold text-ok">
                            {a.tipo === "troca" ? "Só Troca" : formatarPrecoJogo(a.preco)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-tinta-3">
                          {a.vendedor_nome} ({formatarWhatsappJogo(a.vendedor_whatsapp)})
                          {a.cidade ? ` · ${a.cidade}` : ""} ·{" "}
                          <strong className="text-tinta-2">{a.likes}</strong> matches ·{" "}
                          <strong className="text-tinta-2">{a.cliques_contato}</strong> WhatsApp ·{" "}
                          {a.passes} passes
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => abrirModalPatrocinio(a)}
                        className={`inline-flex h-8 items-center gap-1 rounded-[9px] px-2.5 text-xs font-bold ${
                          patAtivo
                            ? "bg-amber-300 text-stone-950"
                            : "border border-amber-400/60 bg-amber-50/50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/30 dark:text-amber-300"
                        }`}
                      >
                        <Crown className="h-3.5 w-3.5" />
                        <span>{patAtivo ? "Destaque" : "Patrocinar"}</span>
                      </button>

                      {a.status === "aprovado" ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void executarAcao(
                                { acao: "alterar_status", id: a.id, status: "vendido" },
                                "Marcado como vendido/trocado!"
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-[9px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                          >
                            <ShoppingBag className="h-3.5 w-3.5" />
                            <span>Vendido</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void executarAcao(
                                { acao: "alterar_status", id: a.id, status: "pausado" },
                                "Anúncio pausado."
                              )
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-[9px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                          >
                            <PauseCircle className="h-3.5 w-3.5" />
                            <span>Pausar</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            void executarAcao(
                              { acao: "alterar_status", id: a.id, status: "aprovado" },
                              "Anúncio ativado no baralho!"
                            )
                          }
                          className="inline-flex h-8 items-center gap-1 rounded-[9px] bg-ok-suave px-2.5 text-xs font-bold text-ok hover:opacity-90"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Ativar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => abrirModalEditar(a)}
                        title="Editar"
                        className="grid h-8 w-8 place-items-center rounded-[9px] border border-linha text-tinta-2 hover:bg-rebaixo"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Excluir permanentemente "${a.titulo}"?`)) {
                            void executarAcao({ acao: "excluir", id: a.id }, "Anúncio excluído.");
                          }
                        }}
                        title="Excluir"
                        className="grid h-8 w-8 place-items-center rounded-[9px] border border-linha text-tinta-3 hover:bg-erro-suave hover:text-erro"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : aba === "patrocinados" ? (
        <div className="space-y-4">
          <div className="caixa flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="space-y-0.5">
              <h3 className="flex items-center gap-1.5 font-display text-base font-extrabold text-tinta">
                <Sparkles className="h-4 w-4 text-amber-500" /> Gestão de Produtos Patrocinados
              </h3>
              <p className="text-xs text-tinta-2">
                Anúncios patrocinados abrem o baralho e aparecem intercalados a cada{" "}
                <strong>{config?.frequencia_patrocinado ?? 3}</strong> cards orgânicos.
              </p>
            </div>
            <div className="rounded-xl bg-ok-suave px-3.5 py-2 text-right">
              <p className="text-[10px] font-bold uppercase text-ok">Receita acumulada</p>
              <p className="font-display text-lg font-extrabold text-ok">
                {formatarPrecoJogo(resumo?.receita_patrocinios ?? 0)}
              </p>
            </div>
          </div>

          {listaPatrocinados.length === 0 ? (
            <div className="caixa p-10 text-center">
              <Crown className="mx-auto mb-2 h-10 w-10 text-amber-400" />
              <h3 className="font-display text-base font-bold text-tinta">
                Nenhum patrocinado ou solicitação no momento
              </h3>
              <p className="mt-1 text-xs text-tinta-2">
                Você pode patrocinar qualquer anúncio na aba &quot;Todos os anúncios&quot; ou aguardar solicitações da página pública.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {listaPatrocinados.map((a) => {
                const ativo = patrocinioEstaAtivo(a);
                const dias = diasRestantesPatrocinio(a.patrocinio_ate);
                return (
                  <div
                    key={a.id}
                    className={`caixa flex flex-col gap-3 p-4 sm:flex-row sm:items-center ${
                      ativo ? "ring-1 ring-amber-400" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ativo ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-0.5 text-[10.5px] font-extrabold text-stone-950">
                            <Crown className="h-3 w-3" />
                            {a.patrocinio_nivel === "super_destaque" ? "Super Destaque" : "Destaque"}
                          </span>
                        ) : a.patrocinado === 1 ? (
                          <span className="rounded-full bg-erro-suave px-2.5 py-0.5 text-[10.5px] font-bold text-erro">
                            Patrocínio expirado
                          </span>
                        ) : (
                          <span className="rounded-full bg-alerta-suave px-2.5 py-0.5 text-[10.5px] font-bold text-alerta">
                            Solicitou patrocínio
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${badgeStatus(
                            a.status
                          )}`}
                        >
                          {LABEL_STATUS_ANUNCIO[a.status]}
                        </span>
                        <span className="text-[11px] font-semibold text-tinta-3">
                          {a.plataforma}
                        </span>
                      </div>
                      <h4 className="font-display text-sm font-extrabold text-tinta">{a.titulo}</h4>
                      <p className="text-xs text-tinta-2">
                        Vendedor: <strong>{a.vendedor_nome}</strong> ({formatarWhatsappJogo(a.vendedor_whatsapp)})
                        {a.patrocinio_ate && (
                          <>
                            {" "}
                            · Válido até <strong>{a.patrocinio_ate}</strong>
                            {dias !== null && (
                              <span> ({dias >= 0 ? `${dias}d restantes` : `venceu há ${Math.abs(dias)}d`})</span>
                            )}
                          </>
                        )}
                        {a.patrocinio_valor > 0 && (
                          <> · Pago: <strong className="text-ok">{formatarPrecoJogo(a.patrocinio_valor)}</strong></>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={`https://wa.me/${a.vendedor_whatsapp}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-[9px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-ok" />
                        <span>WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => abrirModalPatrocinio(a)}
                        className="inline-flex h-8 items-center gap-1 rounded-[9px] bg-amber-400 px-3 text-xs font-extrabold text-stone-950 hover:bg-amber-300"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        <span>{ativo ? "Gerenciar" : "Ativar destaque"}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Aba Configurações */
        cfgForm && (
          <form onSubmit={salvarConfig} className="caixa max-w-2xl space-y-4 p-6">
            <div className="flex items-center justify-between border-b border-linha pb-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-tinta">
                  Configurações do Match de Jogos
                </h3>
                <p className="text-xs text-tinta-2">
                  Personalize a página pública, preços de patrocínio e regras de exibição.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-tinta">
                <input
                  type="checkbox"
                  checked={cfgForm.ativo}
                  onChange={(e) => setCfgForm({ ...cfgForm, ativo: e.target.checked })}
                  className="h-4 w-4 accent-fogo"
                />
                <span>Página ativa</span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-tinta">Título da página pública</label>
                <input
                  type="text"
                  value={cfgForm.titulo_pagina}
                  onChange={(e) => setCfgForm({ ...cfgForm, titulo_pagina: e.target.value })}
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-tinta">Subtítulo</label>
                <input
                  type="text"
                  value={cfgForm.subtitulo_pagina}
                  onChange={(e) => setCfgForm({ ...cfgForm, subtitulo_pagina: e.target.value })}
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-tinta">Preço Patrocínio 7 dias (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cfgForm.valor_patrocinio_7d}
                  onChange={(e) =>
                    setCfgForm({ ...cfgForm, valor_patrocinio_7d: Number(e.target.value || 0) })
                  }
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-tinta">Preço Patrocínio 30 dias (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cfgForm.valor_patrocinio_30d}
                  onChange={(e) =>
                    setCfgForm({ ...cfgForm, valor_patrocinio_30d: Number(e.target.value || 0) })
                  }
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-tinta">Chave Pix para patrocínios</label>
                <input
                  type="text"
                  value={cfgForm.pix_patrocinio}
                  onChange={(e) => setCfgForm({ ...cfgForm, pix_patrocinio: e.target.value })}
                  placeholder="E-mail, CPF/CNPJ ou chave aleatória"
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-tinta">WhatsApp comercial (com DDD)</label>
                <input
                  type="text"
                  value={cfgForm.whatsapp_comercial}
                  onChange={(e) => setCfgForm({ ...cfgForm, whatsapp_comercial: e.target.value })}
                  placeholder="5511999999999"
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-tinta">
                  Intercalar 1 patrocinado a cada quantos cards orgânicos?
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={cfgForm.frequencia_patrocinado}
                  onChange={(e) =>
                    setCfgForm({
                      ...cfgForm,
                      frequencia_patrocinado: Math.max(1, Number(e.target.value || 3)),
                    })
                  }
                  className="h-10 w-32 rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-tinta">
                  Regras exibidas no formulário de cadastro
                </label>
                <textarea
                  rows={3}
                  value={cfgForm.regras_anuncio}
                  onChange={(e) => setCfgForm({ ...cfgForm, regras_anuncio: e.target.value })}
                  className="w-full rounded-[10px] border border-linha bg-fundo p-3 text-sm text-tinta"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={salvando}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-5 text-xs font-bold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
            >
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span>Salvar configurações</span>
            </button>
          </form>
        )
      )}

      {/* Modal Criar / Editar Anúncio */}
      {modalFormAberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={salvarFormularioAnuncio}
            className="caixa max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto p-6"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-tinta">
                {form.id ? "Editar anúncio" : "Novo anúncio de jogo"}
              </h3>
              <button
                type="button"
                onClick={() => setModalFormAberto(false)}
                className="grid h-8 w-8 place-items-center rounded-full bg-rebaixo text-tinta-2"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">Título do jogo *</label>
                <input
                  type="text"
                  required
                  value={form.titulo}
                  onChange={(e) => setForm({ ...form, titulo: e.target.value })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Plataforma *</label>
                <select
                  value={form.plataforma}
                  onChange={(e) => setForm({ ...form, plataforma: e.target.value })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-2.5 text-xs"
                >
                  {PLATAFORMAS_JOGOS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Tipo</label>
                <select
                  value={form.tipo}
                  onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoAnuncioJogo })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-2.5 text-xs"
                >
                  <option value="ambos">Venda ou Troca</option>
                  <option value="venda">Somente Venda</option>
                  <option value="troca">Somente Troca</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Preço (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.preco}
                  onChange={(e) => setForm({ ...form, preco: e.target.value })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as StatusAnuncioJogo })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-2.5 text-xs"
                >
                  <option value="aprovado">Aprovado (no ar)</option>
                  <option value="pendente">Pendente</option>
                  <option value="pausado">Pausado</option>
                  <option value="vendido">Vendido / Trocado</option>
                  <option value="rejeitado">Rejeitado</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Conservação</label>
                <select
                  value={form.estado}
                  onChange={(e) =>
                    setForm({ ...form, estado: e.target.value as EstadoConservacaoJogo })
                  }
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-2.5 text-xs"
                >
                  <option value="lacrado">Lacrado</option>
                  <option value="seminovo">Seminovo</option>
                  <option value="usado_otimo">Usado (ótimo)</option>
                  <option value="usado_marcas">Usado (marcas)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Mídia</label>
                <select
                  value={form.midia}
                  onChange={(e) => setForm({ ...form, midia: e.target.value as MidiaJogo })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-2.5 text-xs"
                >
                  <option value="fisica">Mídia Física</option>
                  <option value="digital">Mídia Digital</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Cidade</label>
                <input
                  type="text"
                  value={form.cidade}
                  onChange={(e) => setForm({ ...form, cidade: e.target.value })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Entrega</label>
                <select
                  value={form.entrega}
                  onChange={(e) => setForm({ ...form, entrega: e.target.value as EntregaJogo })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-2.5 text-xs"
                >
                  <option value="ambos">Envio ou em mãos</option>
                  <option value="correios">Envio / Correios</option>
                  <option value="maos">Retirada em mãos</option>
                  <option value="combinar">A combinar</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">Aceita na troca</label>
                <input
                  type="text"
                  value={form.jogos_interesse}
                  onChange={(e) => setForm({ ...form, jogos_interesse: e.target.value })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">URL da imagem</label>
                <input
                  type="text"
                  value={form.imagem_url}
                  onChange={(e) => setForm({ ...form, imagem_url: e.target.value })}
                  placeholder="https://..."
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold">Descrição</label>
                <textarea
                  rows={2}
                  value={form.descricao}
                  onChange={(e) => setForm({ ...form, descricao: e.target.value })}
                  className="w-full rounded-[10px] border border-linha bg-fundo p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Nome do vendedor *</label>
                <input
                  type="text"
                  required
                  value={form.vendedor_nome}
                  onChange={(e) => setForm({ ...form, vendedor_nome: e.target.value })}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">WhatsApp *</label>
                <input
                  type="text"
                  required
                  value={form.vendedor_whatsapp}
                  onChange={(e) => setForm({ ...form, vendedor_whatsapp: e.target.value })}
                  placeholder="11999999999"
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
            </div>

            {!form.id && (
              <div className="space-y-2 rounded-xl border border-amber-400/50 bg-amber-50/50 p-3 dark:bg-amber-950/20">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                  <input
                    type="checkbox"
                    checked={form.patrocinado}
                    onChange={(e) => setForm({ ...form, patrocinado: e.target.checked })}
                    className="h-4 w-4 accent-amber-600"
                  />
                  <span>Já publicar como Patrocinado (destaque no topo)</span>
                </label>
                {form.patrocinado && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-3">
                    <select
                      value={form.patrocinio_nivel}
                      onChange={(e) =>
                        setForm({ ...form, patrocinio_nivel: e.target.value as NivelPatrocinioJogo })
                      }
                      className="h-8 rounded-lg border border-linha bg-superficie px-2 text-xs"
                    >
                      <option value="destaque">Destaque</option>
                      <option value="super_destaque">Super Destaque</option>
                    </select>
                    <input
                      type="date"
                      value={form.patrocinio_ate}
                      onChange={(e) => setForm({ ...form, patrocinio_ate: e.target.value })}
                      className="h-8 rounded-lg border border-linha bg-superficie px-2 text-xs"
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Valor pago (R$)"
                      value={form.patrocinio_valor}
                      onChange={(e) => setForm({ ...form, patrocinio_valor: e.target.value })}
                      className="h-8 rounded-lg border border-linha bg-superficie px-2 text-xs"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalFormAberto(false)}
                className="h-9 rounded-[10px] border border-linha px-4 text-xs font-semibold text-tinta-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-bold text-acao-texto"
              >
                {salvando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{form.id ? "Salvar alterações" : "Criar anúncio"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Gerenciar Patrocínio */}
      {modalPatrocinio && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <form onSubmit={salvarPatrocinio} className="caixa w-full max-w-md space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-lg font-extrabold text-tinta">
                <Crown className="h-5 w-5 text-amber-500" /> Patrocínio do Anúncio
              </h3>
              <button
                type="button"
                onClick={() => setModalPatrocinio(null)}
                className="grid h-8 w-8 place-items-center rounded-full bg-rebaixo text-tinta-2"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-tinta-2">
              <strong>{modalPatrocinio.anuncio.titulo}</strong> ({modalPatrocinio.anuncio.plataforma})
              {modalPatrocinio.anuncio.status === "pendente" && (
                <span className="ml-1 font-semibold text-ok">· será aprovado automaticamente</span>
              )}
            </p>

            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-linha bg-fundo p-3 text-xs font-bold">
              <input
                type="checkbox"
                checked={modalPatrocinio.ativo}
                onChange={(e) => setModalPatrocinio({ ...modalPatrocinio, ativo: e.target.checked })}
                className="h-4 w-4 accent-amber-600"
              />
              <span>Manter este produto como Patrocinado (em destaque)</span>
            </label>

            {modalPatrocinio.ativo && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold">Nível</label>
                    <select
                      value={modalPatrocinio.nivel}
                      onChange={(e) =>
                        setModalPatrocinio({
                          ...modalPatrocinio,
                          nivel: e.target.value as NivelPatrocinioJogo,
                        })
                      }
                      className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-2.5 text-xs"
                    >
                      <option value="destaque">Destaque</option>
                      <option value="super_destaque">Super Destaque (Topo)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold">Valor pago (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={modalPatrocinio.valor}
                      onChange={(e) =>
                        setModalPatrocinio({ ...modalPatrocinio, valor: e.target.value })
                      }
                      className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold">Validade do destaque</label>
                  <div className="mb-1.5 flex flex-wrap gap-1.5">
                    {[7, 15, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() =>
                          setModalPatrocinio({ ...modalPatrocinio, ate: somarDiasIso(d) })
                        }
                        className="rounded-lg bg-rebaixo px-2.5 py-1 text-[11px] font-bold text-tinta hover:bg-linha"
                      >
                        +{d} dias
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setModalPatrocinio({ ...modalPatrocinio, ate: "" })}
                      className="rounded-lg bg-rebaixo px-2.5 py-1 text-[11px] font-bold text-tinta-2 hover:bg-linha"
                    >
                      Sem prazo
                    </button>
                  </div>
                  <input
                    type="date"
                    value={modalPatrocinio.ate}
                    onChange={(e) => setModalPatrocinio({ ...modalPatrocinio, ate: e.target.value })}
                    className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold">Selo customizado</label>
                    <input
                      type="text"
                      value={modalPatrocinio.badge}
                      onChange={(e) =>
                        setModalPatrocinio({ ...modalPatrocinio, badge: e.target.value })
                      }
                      placeholder="Ex: Loja Parceira"
                      className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold">Prioridade (maior = antes)</label>
                    <input
                      type="number"
                      value={modalPatrocinio.prioridade}
                      onChange={(e) =>
                        setModalPatrocinio({ ...modalPatrocinio, prioridade: e.target.value })
                      }
                      className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalPatrocinio(null)}
                className="h-9 rounded-[10px] border border-linha px-4 text-xs font-semibold text-tinta-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-amber-400 px-4 text-xs font-extrabold text-stone-950 hover:bg-amber-300"
              >
                {salvando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Salvar patrocínio</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Rejeitar */}
      {modalRejeitar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <form onSubmit={confirmarRejeicao} className="caixa w-full max-w-sm space-y-4 p-6">
            <h3 className="font-display text-base font-extrabold text-tinta">
              Rejeitar anúncio?
            </h3>
            <p className="text-xs text-tinta-2">
              <strong>{modalRejeitar.anuncio.titulo}</strong> não aparecerá na página pública.
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold">Motivo (opcional, interno)</label>
              <input
                type="text"
                value={modalRejeitar.motivo}
                onChange={(e) => setModalRejeitar({ ...modalRejeitar, motivo: e.target.value })}
                placeholder="Ex: Foto inválida, anúncio duplicado..."
                className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalRejeitar(null)}
                className="h-9 rounded-[10px] border border-linha px-3.5 text-xs font-semibold text-tinta-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="h-9 rounded-[10px] bg-erro px-4 text-xs font-bold text-white"
              >
                Confirmar rejeição
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
