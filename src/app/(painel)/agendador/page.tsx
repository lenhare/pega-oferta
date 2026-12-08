"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Gaveta } from "@/components/ui/gaveta";
import {
  DIAS_SEMANA_INFO,
  TODOS_DIAS_SEMANA,
  type DestinoPostagem,
  type PostagemAgendada,
} from "@/lib/agendador-utils";
import {
  CalendarClock,
  Check,
  Clock,
  Edit3,
  ImagePlus,
  Loader2,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  Plus,
  Save,
  Send,
  Trash2,
  X,
} from "lucide-react";

type PostagemComResumo = PostagemAgendada & {
  resumo_agendamento: string;
  expirada: boolean;
};

interface GrupoWa {
  jid: string;
  nome: string;
  souAdmin?: boolean;
}

interface ConexaoItem {
  id: string;
  nome: string;
  tipo: string;
  destino: string;
  ativa: number;
}

function agoraLocalInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatarDataCurta(iso?: string | null): string {
  if (!iso) return "Nunca";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarIntervalo(min: number): string {
  if (min < 60) return `A cada ${min} min`;
  if (min % 60 === 0) {
    const h = min / 60;
    return h === 1 ? "A cada 1 hora" : `A cada ${h} horas`;
  }
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `A cada ${h}h ${m}min`;
}

/** Renderizacao segura de preview Markdown simples (negrito, italico, tachado, codigo e quebras de linha). */
function PreviewMarkdown({ texto }: { texto: string }) {
  const linhas = texto.split(/\r?\n/);
  const renderTrechos = (linha: string, idxLinha: number) => {
    const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_|~~[^~]+~~|~[^~]+~|`[^`]+`)/g;
    const partes = linha.split(regex);
    return (
      <span key={idxLinha}>
        {partes.map((p, i) => {
          if (p.startsWith("**") && p.endsWith("**") && p.length > 4) {
            return <strong key={i}>{p.slice(2, -2)}</strong>;
          }
          if (p.startsWith("*") && p.endsWith("*") && p.length > 2) {
            return <strong key={i}>{p.slice(1, -1)}</strong>;
          }
          if (p.startsWith("_") && p.endsWith("_") && p.length > 2) {
            return <em key={i}>{p.slice(1, -1)}</em>;
          }
          if (p.startsWith("~~") && p.endsWith("~~") && p.length > 4) {
            return <del key={i}>{p.slice(2, -2)}</del>;
          }
          if (p.startsWith("~") && p.endsWith("~") && p.length > 2) {
            return <del key={i}>{p.slice(1, -1)}</del>;
          }
          if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
            return (
              <code key={i} className="rounded bg-rebaixo px-1 py-0.5 font-mono text-[11px]">
                {p.slice(1, -1)}
              </code>
            );
          }
          return <span key={i}>{p}</span>;
        })}
        {idxLinha < linhas.length - 1 && <br />}
      </span>
    );
  };

  return <div className="whitespace-pre-wrap break-words text-xs leading-relaxed text-tinta">{linhas.map(renderTrechos)}</div>;
}

export default function AgendadorPage() {
  const [postagens, setPostagens] = useState<PostagemComResumo[]>([]);
  const [gruposWa, setGruposWa] = useState<GrupoWa[]>([]);
  const [conexoes, setConexoes] = useState<ConexaoItem[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  // Gaveta criar/editar
  const [gavetaAberta, setGavetaAberta] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [titulo, setTitulo] = useState("");
  const [conteudo, setConteudo] = useState("");
  const [intervaloMin, setIntervaloMin] = useState("60");
  const [duracaoDias, setDuracaoDias] = useState("");
  const [dataInicio, setDataInicio] = useState(agoraLocalInput);
  const [horaInicio, setHoraInicio] = useState("08:00");
  const [horaFim, setHoraFim] = useState("22:00");
  const [diasSemana, setDiasSemana] = useState<number[]>(TODOS_DIAS_SEMANA);
  const [destinos, setDestinos] = useState<DestinoPostagem[]>([]);
  const [buscaDestino, setBuscaDestino] = useState("");
  const [imagemUrl, setImagemUrl] = useState("");
  const [imagemBase64, setImagemBase64] = useState("");
  const [ativa, setAtiva] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [disparandoId, setDisparandoId] = useState<string | null>(null);
  const [alternandoId, setAlternandoId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const inputImgRef = useRef<HTMLInputElement | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [resAgd, resWa, resCnx] = await Promise.all([
        fetch("/api/agendador"),
        fetch("/api/whatsapp/baileys").catch(() => null),
        fetch("/api/conexoes").catch(() => null),
      ]);

      if (resAgd.ok) {
        const d = (await resAgd.json()) as { postagens?: PostagemComResumo[] };
        setPostagens(d.postagens || []);
      }

      if (resWa && resWa.ok) {
        const w = (await resWa.json()) as { grupos?: GrupoWa[] };
        const ordenados = [...(w.grupos || [])].sort(
          (a, b) => Number(Boolean(b.souAdmin)) - Number(Boolean(a.souAdmin))
        );
        setGruposWa(ordenados);
      }

      if (resCnx && resCnx.ok) {
        const c = (await resCnx.json()) as { conexoes?: ConexaoItem[] };
        setConexoes((c.conexoes || []).filter((x) => Boolean(x.ativa)));
      }
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    const id = window.setInterval(() => {
      carregar().catch(() => {});
    }, 20_000);
    return () => window.clearInterval(id);
  }, [carregar]);

  function abrirNova() {
    setEditandoId(null);
    setTitulo("");
    setConteudo("");
    setIntervaloMin("60");
    setDuracaoDias("");
    setDataInicio(agoraLocalInput());
    setHoraInicio("08:00");
    setHoraFim("22:00");
    setDiasSemana([...TODOS_DIAS_SEMANA]);
    setDestinos([]);
    setBuscaDestino("");
    setImagemUrl("");
    setImagemBase64("");
    setAtiva(true);
    setErroForm(null);
    setGavetaAberta(true);
  }

  function abrirEdicao(p: PostagemComResumo) {
    setEditandoId(p.id);
    setTitulo(p.titulo || "");
    setConteudo(p.conteudo || "");
    setIntervaloMin(String(p.intervalo_min || 60));
    setDuracaoDias(p.duracao_dias ? String(p.duracao_dias) : "");
    setDataInicio(p.data_inicio ? p.data_inicio.slice(0, 16) : agoraLocalInput());
    setHoraInicio(p.hora_inicio || "08:00");
    setHoraFim(p.hora_fim || "22:00");
    setDiasSemana(p.dias_semana.length > 0 ? p.dias_semana : [...TODOS_DIAS_SEMANA]);
    setDestinos(p.destinos || []);
    setBuscaDestino("");
    setImagemUrl(p.imagem_url || "");
    setImagemBase64(p.imagem_base64 || "");
    setAtiva(Boolean(p.ativa));
    setErroForm(null);
    setGavetaAberta(true);
  }

  function aplicarFormatacao(marcadorInicio: string, marcadorFim: string) {
    const el = textareaRef.current;
    if (!el) return;
    const ini = el.selectionStart ?? conteudo.length;
    const fim = el.selectionEnd ?? conteudo.length;
    const selecionado = conteudo.slice(ini, fim) || "texto";
    const proximo = `${conteudo.slice(0, ini)}${marcadorInicio}${selecionado}${marcadorFim}${conteudo.slice(fim)}`;
    setConteudo(proximo);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(ini + marcadorInicio.length, ini + marcadorInicio.length + selecionado.length);
    });
  }

  function handleUploadImagem(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      setErroForm("A imagem deve ter no máximo 2,5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (dataUrl) {
        setImagemBase64(dataUrl);
        setImagemUrl("");
        setErroForm(null);
      }
    };
    reader.readAsDataURL(file);
  }

  function alternarDia(dia: number) {
    setDiasSemana((prev) =>
      prev.includes(dia) ? prev.filter((d) => d !== dia) : [...prev, dia].sort((a, b) => a - b)
    );
  }

  function alternarDestino(dest: DestinoPostagem) {
    setDestinos((prev) => {
      const existe = prev.some((x) => x.tipo === dest.tipo && x.id === dest.id);
      return existe ? prev.filter((x) => !(x.tipo === dest.tipo && x.id === dest.id)) : [...prev, dest];
    });
  }

  async function salvarPostagem(e: React.FormEvent) {
    e.preventDefault();
    setErroForm(null);

    if (!conteudo.trim()) {
      setErroForm("Informe o conteúdo do post.");
      return;
    }
    if (destinos.length === 0) {
      setErroForm("Selecione pelo menos um destino.");
      return;
    }
    if (diasSemana.length === 0) {
      setErroForm("Selecione pelo menos um dia da semana ativo.");
      return;
    }

    setSalvando(true);
    try {
      const body = {
        titulo: titulo.trim(),
        conteudo: conteudo.trim(),
        intervalo_min: Math.max(1, Number(intervaloMin) || 60),
        duracao_dias: duracaoDias.trim() ? Number(duracaoDias) : null,
        data_inicio: dataInicio || agoraLocalInput(),
        hora_inicio: horaInicio || "08:00",
        hora_fim: horaFim || "22:00",
        dias_semana: diasSemana,
        destinos,
        imagem_url: imagemUrl.trim(),
        imagem_base64: imagemBase64,
        ativa,
      };

      const res = await fetch(editandoId ? `/api/agendador/${editandoId}` : "/api/agendador", {
        method: editandoId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = (await res.json().catch(() => ({}))) as { erro?: string };
      if (!res.ok) {
        setErroForm(d.erro || "Não foi possível salvar a postagem.");
        return;
      }

      setGavetaAberta(false);
      setAviso({
        ok: true,
        texto: editandoId ? "Postagem agendada atualizada." : "Postagem agendada registrada com sucesso.",
      });
      await carregar();
    } finally {
      setSalvando(false);
    }
  }

  async function alternarAtiva(p: PostagemComResumo) {
    setAlternandoId(p.id);
    setAviso(null);
    try {
      const res = await fetch(`/api/agendador/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativa: !p.ativa }),
      });
      if (res.ok) {
        setPostagens((prev) =>
          prev.map((item) => (item.id === p.id ? { ...item, ativa: !p.ativa } : item))
        );
        await carregar();
      }
    } finally {
      setAlternandoId(null);
    }
  }

  async function dispararAgora(p: PostagemComResumo) {
    setDisparandoId(p.id);
    setAviso(null);
    try {
      const res = await fetch(`/api/agendador/${p.id}/disparar`, { method: "POST" });
      const d = (await res.json().catch(() => ({}))) as { ok?: boolean; detalhe?: string };
      setAviso({
        ok: Boolean(res.ok && d.ok),
        texto: d.detalhe || (res.ok ? "Postagem disparada." : "Falha ao disparar."),
      });
      await carregar();
    } finally {
      setDisparandoId(null);
    }
  }

  async function excluirPostagem(p: PostagemComResumo) {
    if (!window.confirm("Excluir esta postagem agendada?")) return;
    const res = await fetch(`/api/agendador/${p.id}`, { method: "DELETE" });
    if (res.ok) {
      setAviso({ ok: true, texto: "Postagem agendada excluída." });
      await carregar();
    }
  }

  const destinosDisponiveis = useMemo(() => {
    const lista: Array<DestinoPostagem & { subtitulo: string; badge?: string }> = [
      ...gruposWa.map((g) => ({
        tipo: "whatsapp_grupo" as const,
        id: g.jid,
        nome: g.nome,
        subtitulo: "Grupo WhatsApp",
        badge: g.souAdmin ? "Admin" : undefined,
      })),
      ...conexoes.map((c) => ({
        tipo: "conexao" as const,
        id: c.id,
        nome: c.nome,
        subtitulo: c.tipo.replace("whatsapp_", "WhatsApp "),
      })),
    ];
    const q = buscaDestino.trim().toLowerCase();
    if (!q) return lista;
    return lista.filter(
      (d) => d.nome.toLowerCase().includes(q) || d.subtitulo.toLowerCase().includes(q)
    );
  }, [gruposWa, conexoes, buscaDestino]);

  const totais = useMemo(() => {
    const ativas = postagens.filter((p) => p.ativa && !p.expirada).length;
    const pausadas = postagens.length - ativas;
    const envios = postagens.reduce((acc, p) => acc + (p.total_envios || 0), 0);
    return { total: postagens.length, ativas, pausadas, envios };
  }, [postagens]);

  const imagemPreviewForm = imagemBase64 || imagemUrl.trim();

  return (
    <div className="space-y-6">
      <PageHeader
        sobrelinha="AUTOMACAO & RECORRENCIA"
        titulo="Agendador de Postagens."
        subtitulo="Programe avisos, chamadas, links de afiliado e campanhas recorrentes com janela de horário, dias ativos e imagem opcional."
        acoes={
          <button
            type="button"
            onClick={abrirNova}
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte"
          >
            <Plus className="h-4 w-4" />
            <span>Nova postagem</span>
          </button>
        }
      />

      {aviso && (
        <div
          className={`flex items-center justify-between gap-2 rounded-[12px] border px-4 py-3 text-sm font-medium ${
            aviso.ok
              ? "border-ok/30 bg-ok-suave text-ok"
              : "border-erro/30 bg-erro/10 text-erro"
          }`}
        >
          <span className="flex items-center gap-2">
            <Check className="h-4 w-4 shrink-0" />
            <span>{aviso.texto}</span>
          </span>
          <button type="button" onClick={() => setAviso(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Resumo */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="caixa p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-tinta-3">Cadastradas</p>
          <p className="mt-1 font-display text-2xl font-bold text-tinta">{totais.total}</p>
        </div>
        <div className="caixa p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-tinta-3">Ativas</p>
          <p className="mt-1 font-display text-2xl font-bold text-ok">{totais.ativas}</p>
        </div>
        <div className="caixa p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-tinta-3">Pausadas / Fim</p>
          <p className="mt-1 font-display text-2xl font-bold text-tinta-2">{totais.pausadas}</p>
        </div>
        <div className="caixa p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-tinta-3">Disparos feitos</p>
          <p className="mt-1 font-display text-2xl font-bold text-fogo">{totais.envios}</p>
        </div>
      </section>

      {/* Lista de postagens agendadas */}
      {carregando ? (
        <div className="caixa flex items-center justify-center gap-2 p-10 text-sm text-tinta-3">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Carregando postagens agendadas...</span>
        </div>
      ) : postagens.length === 0 ? (
        <div className="caixa flex flex-col items-center justify-center gap-3 p-10 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-fogo-suave text-fogo">
            <CalendarClock className="h-6 w-6" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-tinta">Nenhuma postagem agendada ainda</h2>
            <p className="mt-1 max-w-md text-xs text-tinta-3">
              Crie avisos recorrentes, campanhas de cupons ou chamadas para seus grupos com intervalo, janela de horário
              e dias da semana definidos.
            </p>
          </div>
          <button
            type="button"
            onClick={abrirNova}
            className="mt-1 inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto hover:bg-acao-forte"
          >
            <Plus className="h-4 w-4" />
            <span>Agendar primeira postagem</span>
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {postagens.map((p) => {
            const img = p.imagem_base64 || p.imagem_url;
            const diasTexto =
              p.dias_semana.length === 7
                ? "Todos os dias"
                : p.dias_semana
                    .map((d) => DIAS_SEMANA_INFO.find((x) => x.id === d)?.curto || "")
                    .filter(Boolean)
                    .join(", ");

            return (
              <article
                key={p.id}
                className={`caixa flex flex-col justify-between gap-4 p-5 transition ${
                  p.ativa ? "" : "opacity-75"
                }`}
              >
                <div className="space-y-3">
                  {/* Cabeçalho + Toggle Ativar/Desativar */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-display text-sm font-bold text-tinta">
                          {p.titulo || "Postagem agendada"}
                        </h3>
                        <span
                          className={`selo ${
                            p.expirada
                              ? "selo-alerta"
                              : p.ativa
                                ? "selo-ok"
                                : "selo-alerta"
                          }`}
                        >
                          {p.expirada ? "encerrada" : p.ativa ? "ativa" : "pausada"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-tinta-3">
                        {p.resumo_agendamento} · {p.total_envios}{" "}
                        {p.total_envios === 1 ? "envio" : "envios"}
                        {p.ultimo_envio_em ? ` · último: ${formatarDataCurta(p.ultimo_envio_em)}` : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={alternandoId === p.id}
                      onClick={() => alternarAtiva(p)}
                      title={p.ativa ? "Desativar postagem" : "Ativar postagem"}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
                        p.ativa
                          ? "border-ok/30 bg-ok-suave text-ok hover:bg-ok/20"
                          : "border-linha bg-fundo text-tinta-2 hover:text-tinta"
                      }`}
                    >
                      {alternandoId === p.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : p.ativa ? (
                        <PauseCircle className="h-3.5 w-3.5" />
                      ) : (
                        <PlayCircle className="h-3.5 w-3.5" />
                      )}
                      <span>{p.ativa ? "Ativa" : "Desativada"}</span>
                    </button>
                  </div>

                  {/* Conteúdo + Thumbnail opcional */}
                  <div className="flex gap-3 rounded-[10px] border border-linha bg-fundo/70 p-3">
                    {img && (
                      <img
                        src={img}
                        alt="Imagem do post"
                        className="h-16 w-16 shrink-0 rounded-[8px] border border-linha object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1 line-clamp-4">
                      <PreviewMarkdown texto={p.conteudo} />
                    </div>
                  </div>

                  {/* Metadados do agendamento */}
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-tinta-2">
                    <span className="inline-flex items-center gap-1 rounded-md border border-linha bg-fundo px-2 py-1">
                      <Clock className="h-3 w-3 text-fogo" />
                      {formatarIntervalo(p.intervalo_min)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-linha bg-fundo px-2 py-1">
                      Janela: {p.hora_inicio}–{p.hora_fim}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-linha bg-fundo px-2 py-1">
                      {diasTexto}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-linha bg-fundo px-2 py-1">
                      {p.duracao_dias ? `Duração: ${p.duracao_dias} dia(s)` : "Duração: para sempre"}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-linha bg-fundo px-2 py-1">
                      <MessageCircle className="h-3 w-3 text-ok" />
                      {p.destinos.length} {p.destinos.length === 1 ? "destino" : "destinos"}
                    </span>
                  </div>

                  {p.ultimo_erro && (
                    <p className="rounded-[8px] border border-erro/20 bg-erro/5 px-2.5 py-1.5 text-[11px] text-erro">
                      Último erro: {p.ultimo_erro}
                    </p>
                  )}
                </div>

                {/* Ações */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-linha pt-3">
                  <button
                    type="button"
                    disabled={disparandoId === p.id}
                    onClick={() => dispararAgora(p)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta transition hover:bg-rebaixo disabled:opacity-50"
                  >
                    {disparandoId === p.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5 text-fogo" />
                    )}
                    <span>{disparandoId === p.id ? "Enviando..." : "Disparar agora"}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => abrirEdicao(p)}
                      className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-fundo hover:text-tinta"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => excluirPostagem(p)}
                      className="grid h-8 w-8 place-items-center rounded-[8px] border border-linha text-tinta-3 hover:border-erro/40 hover:text-erro"
                      title="Excluir postagem"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Gaveta: Criar / Editar Postagem Agendada */}
      <Gaveta
        aberta={gavetaAberta}
        onFechar={() => setGavetaAberta(false)}
        titulo={editandoId ? "Editar postagem agendada" : "Nova postagem agendada"}
        subtitulo="Configure o conteúdo em Markdown, janela de envio, dias ativos, destinos e imagem opcional."
      >
        <form onSubmit={salvarPostagem} className="space-y-4">
          {erroForm && (
            <div className="rounded-[10px] border border-erro/30 bg-erro/10 px-3 py-2 text-xs font-semibold text-erro">
              {erroForm}
            </div>
          )}

          {/* Título interno opcional */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">
              Nome / identificação (opcional)
            </label>
            <input
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ex: Chamada Grupo VIP Manhã"
              className="campo text-xs"
            />
          </div>

          {/* Conteúdo do Post (Markdown suportado) */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-tinta-2">
                Conteúdo do Post (Markdown suportado)
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => aplicarFormatacao("**", "**")}
                  className="rounded border border-linha bg-fundo px-1.5 py-0.5 text-[11px] font-bold text-tinta hover:bg-rebaixo"
                  title="Negrito"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => aplicarFormatacao("_", "_")}
                  className="rounded border border-linha bg-fundo px-1.5 py-0.5 text-[11px] italic text-tinta hover:bg-rebaixo"
                  title="Itálico"
                >
                  I
                </button>
                <button
                  type="button"
                  onClick={() => aplicarFormatacao("~~", "~~")}
                  className="rounded border border-linha bg-fundo px-1.5 py-0.5 text-[11px] line-through text-tinta hover:bg-rebaixo"
                  title="Tachado"
                >
                  S
                </button>
                <button
                  type="button"
                  onClick={() => aplicarFormatacao("`", "`")}
                  className="rounded border border-linha bg-fundo px-1.5 py-0.5 font-mono text-[11px] text-tinta hover:bg-rebaixo"
                  title="Código"
                >
                  {"</>"}
                </button>
              </div>
            </div>
            <textarea
              ref={textareaRef}
              required
              rows={5}
              value={conteudo}
              onChange={(e) => setConteudo(e.target.value)}
              placeholder={"🔥 **Ofertas atualizadas no nosso canal!**\n\n_Clique no link abaixo para conferir:_ https://..."}
              className="campo font-mono text-xs leading-relaxed"
            />
            {conteudo.trim() && (
              <div className="mt-2 rounded-[10px] border border-linha bg-fundo/60 p-3">
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-tinta-3">
                  Prévia formatada
                </p>
                <PreviewMarkdown texto={conteudo} />
              </div>
            )}
          </div>

          {/* Imagem do Post (Opcional) */}
          <div className="rounded-[12px] border border-linha bg-fundo/50 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-tinta-2">Imagem do Post (Opcional)</label>
              {imagemPreviewForm && (
                <button
                  type="button"
                  onClick={() => {
                    setImagemUrl("");
                    setImagemBase64("");
                  }}
                  className="text-[11px] font-semibold text-erro hover:underline"
                >
                  Remover imagem
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                ref={inputImgRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadImagem}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => inputImgRef.current?.click()}
                className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[9px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span>Enviar arquivo</span>
              </button>
              <input
                value={imagemUrl}
                onChange={(e) => {
                  setImagemUrl(e.target.value);
                  if (e.target.value.trim()) setImagemBase64("");
                }}
                placeholder="Ou cole a URL da imagem (https://...)"
                className="campo h-9 flex-1 text-xs"
              />
            </div>

            {imagemPreviewForm && (
              <div className="overflow-hidden rounded-[10px] border border-linha bg-superficie">
                <img
                  src={imagemPreviewForm}
                  alt="Prévia da imagem do post"
                  className="max-h-44 w-full object-contain"
                />
              </div>
            )}
          </div>

          {/* Intervalo, Duração e Data de Início */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Intervalo (Minutos)
              </label>
              <input
                type="number"
                min={1}
                max={43200}
                required
                value={intervaloMin}
                onChange={(e) => setIntervaloMin(e.target.value)}
                className="campo text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Duração (Dias)
              </label>
              <input
                type="number"
                min={1}
                value={duracaoDias}
                onChange={(e) => setDuracaoDias(e.target.value)}
                placeholder="Vazio para sempre"
                className="campo text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Data de Início
              </label>
              <input
                type="datetime-local"
                required
                value={dataInicio}
                onChange={(e) => setDataInicio(e.target.value)}
                className="campo text-xs"
              />
            </div>
          </div>

          {/* Atalhos de intervalo */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-tinta-3">Atalhos:</span>
            {[
              { label: "30 min", val: "30" },
              { label: "1 hora", val: "60" },
              { label: "2 horas", val: "120" },
              { label: "6 horas", val: "360" },
              { label: "12 horas", val: "720" },
              { label: "1 dia", val: "1440" },
            ].map((at) => (
              <button
                key={at.val}
                type="button"
                onClick={() => setIntervaloMin(at.val)}
                className={`rounded-md border px-2 py-0.5 font-semibold transition ${
                  intervaloMin === at.val
                    ? "border-fogo bg-fogo/10 text-fogo"
                    : "border-linha bg-fundo text-tinta-2 hover:text-tinta"
                }`}
              >
                {at.label}
              </button>
            ))}
          </div>

          {/* Janela de Horário */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Hora Início Janela
              </label>
              <input
                type="time"
                required
                value={horaInicio}
                onChange={(e) => setHoraInicio(e.target.value)}
                className="campo text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Hora Fim Janela
              </label>
              <input
                type="time"
                required
                value={horaFim}
                onChange={(e) => setHoraFim(e.target.value)}
                className="campo text-xs"
              />
            </div>
          </div>

          {/* Dias da Semana Ativos */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-tinta-2">Dias da Semana Ativos</label>
              <div className="flex gap-2 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setDiasSemana([...TODOS_DIAS_SEMANA])}
                  className="text-fogo hover:underline"
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setDiasSemana([1, 2, 3, 4, 5])}
                  className="text-tinta-3 hover:text-tinta"
                >
                  Seg–Sex
                </button>
                <button
                  type="button"
                  onClick={() => setDiasSemana([0, 6])}
                  className="text-tinta-3 hover:text-tinta"
                >
                  Fim de semana
                </button>
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {DIAS_SEMANA_INFO.map((d) => {
                const marcado = diasSemana.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => alternarDia(d.id)}
                    className={`rounded-[8px] border py-2 text-xs font-semibold transition ${
                      marcado
                        ? "border-fogo bg-fogo/10 text-fogo"
                        : "border-linha bg-fundo text-tinta-3 hover:text-tinta"
                    }`}
                  >
                    {d.curto}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Destinos */}
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-tinta-2">
                Destinos ({destinos.length} selecionados)
              </label>
              {destinosDisponiveis.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setDestinos(
                      destinos.length === destinosDisponiveis.length
                        ? []
                        : destinosDisponiveis.map(({ tipo, id, nome }) => ({ tipo, id, nome }))
                    )
                  }
                  className="text-[11px] font-semibold text-fogo hover:underline"
                >
                  {destinos.length === destinosDisponiveis.length ? "Desmarcar todos" : "Selecionar todos"}
                </button>
              )}
            </div>

            {destinosDisponiveis.length > 5 && (
              <input
                value={buscaDestino}
                onChange={(e) => setBuscaDestino(e.target.value)}
                placeholder="Filtrar grupos ou conexões..."
                className="campo mb-2 h-9 text-xs"
              />
            )}

            {destinosDisponiveis.length === 0 ? (
              <p className="rounded-[10px] border border-linha bg-fundo p-3 text-xs text-tinta-3">
                Nenhum grupo ou conexão encontrado. Conecte seu WhatsApp ou Telegram em{" "}
                <Link href="/conexoes" className="font-semibold text-fogo underline">
                  Conexões
                </Link>
                .
              </p>
            ) : (
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-[10px] border border-linha p-2">
                {destinosDisponiveis.map((d) => {
                  const marcado = destinos.some((x) => x.tipo === d.tipo && x.id === d.id);
                  return (
                    <label
                      key={`${d.tipo}:${d.id}`}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-xs hover:bg-fundo"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={() =>
                            alternarDestino({ tipo: d.tipo, id: d.id, nome: d.nome })
                          }
                          className="accent-fogo"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-tinta">{d.nome}</p>
                          <p className="text-[10.5px] text-tinta-3">{d.subtitulo}</p>
                        </div>
                      </div>
                      {d.badge && (
                        <span className="rounded bg-ok-suave px-1.5 py-0.5 text-[10px] font-bold text-ok">
                          {d.badge}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Opção para ativar/desativar */}
          <label className="flex cursor-pointer items-center justify-between rounded-[10px] border border-linha bg-fundo/60 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-tinta">Postagem ativa</p>
              <p className="text-[11px] text-tinta-3">
                Desative para pausar os disparos sem perder a configuração.
              </p>
            </div>
            <input
              type="checkbox"
              checked={ativa}
              onChange={(e) => setAtiva(e.target.checked)}
              className="h-4 w-4 accent-fogo"
            />
          </label>

          <button
            type="submit"
            disabled={salvando}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-50"
          >
            {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>{salvando ? "Salvando..." : editandoId ? "Salvar alterações" : "Registrar postagem"}</span>
          </button>
        </form>
      </Gaveta>
    </div>
  );
}
