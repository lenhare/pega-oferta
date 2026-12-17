"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Crown,
  Flame,
  Gamepad2,
  Heart,
  Info,
  Loader2,
  MapPin,
  MessageCircle,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  Upload,
  X,
} from "lucide-react";
import type { JogoAnuncio, JogosConfig } from "@/lib/jogos-db";
import {
  corPlataforma,
  formatarPrecoJogo,
  LABEL_ENTREGA_JOGO,
  LABEL_ESTADO_JOGO,
  LABEL_MIDIA_JOGO,
  LABEL_TIPO_ANUNCIO,
  montarLinkWhatsappMatch,
  montarLinkWhatsappPatrocinio,
  patrocinioEstaAtivo,
  PLATAFORMAS_JOGOS,
  type EntregaJogo,
  type EstadoConservacaoJogo,
  type MidiaJogo,
  type TipoAnuncioJogo,
} from "@/lib/jogos-utils";

type AbaPublica = "explorar" | "matches" | "anunciar";

const STORAGE_SESSAO = "pega-oferta:jogos-sessao";
const STORAGE_MATCHES = "pega-oferta:jogos-matches";

function obterOuCriarSessao(): string {
  try {
    const atual = localStorage.getItem(STORAGE_SESSAO);
    if (atual) return atual;
    const nova = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem(STORAGE_SESSAO, nova);
    return nova;
  } catch {
    return `s_${Date.now().toString(36)}`;
  }
}

function carregarMatchesSalvos(): JogoAnuncio[] {
  try {
    const raw = localStorage.getItem(STORAGE_MATCHES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as JogoAnuncio[]) : [];
  } catch {
    return [];
  }
}

function salvarMatchesLocal(lista: JogoAnuncio[]) {
  try {
    localStorage.setItem(STORAGE_MATCHES, JSON.stringify(lista.slice(0, 80)));
  } catch {
    /* sem storage */
  }
}

async function comprimirImagemParaDataUrl(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Imagem inválida."));
      img.onload = () => {
        const maxLado = 720;
        let { width, height } = img;
        if (width > maxLado || height > maxLado) {
          if (width >= height) {
            height = Math.round((height * maxLado) / width);
            width = maxLado;
          } else {
            width = Math.round((width * maxLado) / height);
            height = maxLado;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas indisponível."));
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(arquivo);
  });
}

export default function MatchJogosPublicoPage() {
  const [aba, setAba] = useState<AbaPublica>("explorar");
  const [sessaoId, setSessaoId] = useState("");
  const [config, setConfig] = useState<JogosConfig | null>(null);
  const [deck, setDeck] = useState<JogoAnuncio[]>([]);
  const [totalAprovados, setTotalAprovados] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erroDeck, setErroDeck] = useState<string | null>(null);

  // Filtros do deck
  const [plataformaFiltro, setPlataformaFiltro] = useState("todas");
  const [tipoFiltro, setTipoFiltro] = useState<"todos" | TipoAnuncioJogo>("todos");
  const [busca, setBusca] = useState("");
  const [incluirVistos, setIncluirVistos] = useState(false);

  // Swipe / histórico
  const [historico, setHistorico] = useState<JogoAnuncio[]>([]);
  const [matches, setMatches] = useState<JogoAnuncio[]>([]);
  const [matchRecente, setMatchRecente] = useState<JogoAnuncio | null>(null);
  const [detalheCard, setDetalheCard] = useState<JogoAnuncio | null>(null);

  // Estado de drag do card no topo
  const [drag, setDrag] = useState({ ativo: false, x: 0, y: 0 });
  const [saidaDir, setSaidaDir] = useState<"left" | "right" | null>(null);
  const pointerInicioRef = useRef<{ x: number; y: number; id: number } | null>(null);

  // Formulário de cadastro público
  const [titulo, setTitulo] = useState("");
  const [plataforma, setPlataforma] = useState<string>(PLATAFORMAS_JOGOS[0]);
  const [tipo, setTipo] = useState<TipoAnuncioJogo>("ambos");
  const [preco, setPreco] = useState("");
  const [jogosInteresse, setJogosInteresse] = useState("");
  const [estado, setEstado] = useState<EstadoConservacaoJogo>("seminovo");
  const [midia, setMidia] = useState<MidiaJogo>("fisica");
  const [cidade, setCidade] = useState("");
  const [entrega, setEntrega] = useState<EntregaJogo>("ambos");
  const [descricao, setDescricao] = useState("");
  const [imagemUrl, setImagemUrl] = useState("");
  const [vendedorNome, setVendedorNome] = useState("");
  const [vendedorWhatsapp, setVendedorWhatsapp] = useState("");
  const [solicitouPatrocinio, setSolicitouPatrocinio] = useState(false);
  const [enviandoCadastro, setEnviandoCadastro] = useState(false);
  const [erroCadastro, setErroCadastro] = useState<string | null>(null);
  const [sucessoCadastro, setSucessoCadastro] = useState<{
    mensagem: string;
    titulo: string;
    plataforma: string;
    solicitouPatrocinio: boolean;
    whatsappComercial: string | null;
    pixPatrocinio: string | null;
  } | null>(null);
  const [pixCopiado, setPixCopiado] = useState(false);

  useEffect(() => {
    setSessaoId(obterOuCriarSessao());
    setMatches(carregarMatchesSalvos());
  }, []);

  const carregarDeck = useCallback(
    async (opts?: { rever?: boolean }) => {
      const sid = sessaoId || obterOuCriarSessao();
      setCarregando(true);
      setErroDeck(null);
      try {
        const params = new URLSearchParams();
        if (plataformaFiltro !== "todas") params.set("plataforma", plataformaFiltro);
        if (tipoFiltro !== "todos") params.set("tipo", tipoFiltro);
        if (busca.trim()) params.set("busca", busca.trim());
        params.set("sessao_id", sid);
        if (opts?.rever || incluirVistos) params.set("incluir_vistos", "1");

        const res = await fetch(`/api/jogos/publico?${params.toString()}`, { cache: "no-store" });
        const data = (await res.json()) as {
          ok?: boolean;
          config?: JogosConfig;
          deck?: JogoAnuncio[];
          total_aprovados?: number;
          erro?: string;
        };
        if (!res.ok || !data.ok) {
          setErroDeck(data.erro || "Não foi possível carregar os jogos.");
        } else {
          setConfig(data.config || null);
          setDeck(data.deck || []);
          setTotalAprovados(data.total_aprovados || 0);
        }
      } catch {
        setErroDeck("Erro de conexão ao carregar o baralho.");
      } finally {
        setCarregando(false);
      }
    },
    [sessaoId, plataformaFiltro, tipoFiltro, busca, incluirVistos]
  );

  useEffect(() => {
    if (!sessaoId) return;
    const t = setTimeout(() => {
      void carregarDeck();
    }, 150);
    return () => clearTimeout(t);
  }, [sessaoId, carregarDeck]);

  const cardAtual = deck[0] || null;
  const proximosCards = useMemo(() => deck.slice(1, 3), [deck]);

  const registrarInteracao = useCallback(
    async (anuncioId: string, acao: "like" | "pass" | "superlike" | "contato") => {
      try {
        await fetch("/api/jogos/interacao", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            anuncio_id: anuncioId,
            sessao_id: sessaoId || obterOuCriarSessao(),
            acao,
          }),
        });
      } catch {
        /* silencioso */
      }
    },
    [sessaoId]
  );

  const executarDecisao = useCallback(
    (direcao: "left" | "right") => {
      if (!cardAtual || saidaDir) return;
      const atual = cardAtual;
      setSaidaDir(direcao);
      setDrag({ ativo: false, x: 0, y: 0 });

      void registrarInteracao(atual.id, direcao === "right" ? "like" : "pass");

      setTimeout(() => {
        setDeck((prev) => prev.slice(1));
        setHistorico((prev) => [atual, ...prev].slice(0, 15));
        setSaidaDir(null);

        if (direcao === "right") {
          setMatches((prev) => {
            const semDup = prev.filter((m) => m.id !== atual.id);
            const novaLista = [atual, ...semDup];
            salvarMatchesLocal(novaLista);
            return novaLista;
          });
          setMatchRecente(atual);
        }
      }, 220);
    },
    [cardAtual, saidaDir, registrarInteracao]
  );

  const desfazerUltimo = useCallback(() => {
    if (historico.length === 0) return;
    const [ultimo, ...resto] = historico;
    setHistorico(resto);
    setDeck((prev) => [ultimo, ...prev.filter((i) => i.id !== ultimo.id)]);
  }, [historico]);

  // Atalhos de teclado na aba explorar
  useEffect(() => {
    if (aba !== "explorar" || matchRecente || detalheCard) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        executarDecisao("left");
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        executarDecisao("right");
      } else if (e.key === "ArrowUp" && cardAtual) {
        e.preventDefault();
        setDetalheCard(cardAtual);
      } else if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        desfazerUltimo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aba, matchRecente, detalheCard, cardAtual, executarDecisao, desfazerUltimo]);

  // Pointer handlers do swipe
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (saidaDir) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, a")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerInicioRef.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    setDrag({ ativo: true, x: 0, y: 0 });
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointerInicioRef.current || pointerInicioRef.current.id !== e.pointerId) return;
    const dx = e.clientX - pointerInicioRef.current.x;
    const dy = (e.clientY - pointerInicioRef.current.y) * 0.35;
    setDrag({ ativo: true, x: dx, y: dy });
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointerInicioRef.current || pointerInicioRef.current.id !== e.pointerId) return;
    const dx = e.clientX - pointerInicioRef.current.x;
    pointerInicioRef.current = null;
    if (dx > 100) {
      executarDecisao("right");
    } else if (dx < -100) {
      executarDecisao("left");
    } else {
      setDrag({ ativo: false, x: 0, y: 0 });
    }
  }

  async function onUploadFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await comprimirImagemParaDataUrl(file);
      setImagemUrl(dataUrl);
      setErroCadastro(null);
    } catch (err) {
      setErroCadastro(err instanceof Error ? err.message : "Erro ao processar a foto.");
    }
  }

  async function enviarCadastro(e: React.FormEvent) {
    e.preventDefault();
    setEnviandoCadastro(true);
    setErroCadastro(null);
    try {
      const precoNum = Number(String(preco || "0").replace(",", "."));
      const res = await fetch("/api/jogos/publico", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titulo,
          plataforma,
          tipo,
          preco: Number.isFinite(precoNum) ? precoNum : 0,
          jogos_interesse: jogosInteresse,
          estado,
          midia,
          cidade,
          entrega,
          descricao,
          imagem_url: imagemUrl,
          vendedor_nome: vendedorNome,
          vendedor_whatsapp: vendedorWhatsapp,
          solicitou_patrocinio: solicitouPatrocinio,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        erro?: string;
        mensagem?: string;
        whatsapp_comercial?: string | null;
        pix_patrocinio?: string | null;
      };
      if (!res.ok || !data.ok) {
        setErroCadastro(data.erro || "Não foi possível enviar o anúncio.");
      } else {
        setSucessoCadastro({
          mensagem: data.mensagem || "Anúncio enviado para aprovação!",
          titulo,
          plataforma,
          solicitouPatrocinio,
          whatsappComercial: data.whatsapp_comercial || null,
          pixPatrocinio: data.pix_patrocinio || null,
        });
      }
    } catch {
      setErroCadastro("Erro de conexão ao enviar. Tente novamente.");
    } finally {
      setEnviandoCadastro(false);
    }
  }

  function limparFormularioCadastro() {
    setSucessoCadastro(null);
    setTitulo("");
    setPreco("");
    setJogosInteresse("");
    setCidade("");
    setDescricao("");
    setImagemUrl("");
    setSolicitouPatrocinio(false);
    setPixCopiado(false);
  }

  function removerMatch(id: string) {
    setMatches((prev) => {
      const nova = prev.filter((m) => m.id !== id);
      salvarMatchesLocal(nova);
      return nova;
    });
  }

  function abrirContatoWhatsapp(anuncio: JogoAnuncio) {
    void registrarInteracao(anuncio.id, "contato");
    const link = montarLinkWhatsappMatch(anuncio);
    if (link) window.open(link, "_blank", "noopener,noreferrer");
  }

  const transformCard = () => {
    if (saidaDir === "right") return "translate3d(480px, -24px, 0) rotate(22deg)";
    if (saidaDir === "left") return "translate3d(-480px, -24px, 0) rotate(-22deg)";
    return `translate3d(${drag.x}px, ${drag.y}px, 0) rotate(${drag.x * 0.045}deg)`;
  };

  const opacidadeLike = Math.min(1, Math.max(0, (drag.x - 20) / 90));
  const opacidadePass = Math.min(1, Math.max(0, (-drag.x - 20) / 90));

  return (
    <div className="min-h-[100svh] bg-fundo text-tinta">
      {/* Topo compacto */}
      <header className="sticky top-0 z-20 border-b border-linha bg-superficie/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-rose-500 via-orange-500 to-amber-500 text-white shadow-sm">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-extrabold leading-tight tracking-tight text-tinta">
                {config?.titulo_pagina || "Match de Jogos"}
              </h1>
              <p className="text-[11.5px] text-tinta-3">
                {config?.subtitulo_pagina || "Deslize para comprar ou trocar jogos com a comunidade"}
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-full border border-linha bg-fundo p-1">
            <button
              type="button"
              onClick={() => setAba("explorar")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                aba === "explorar"
                  ? "bg-acao text-acao-texto shadow-sm"
                  : "text-tinta-2 hover:text-tinta"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Explorar</span>
            </button>
            <button
              type="button"
              onClick={() => setAba("matches")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                aba === "matches"
                  ? "bg-acao text-acao-texto shadow-sm"
                  : "text-tinta-2 hover:text-tinta"
              }`}
            >
              <Heart className="h-3.5 w-3.5" />
              <span>Matches</span>
              {matches.length > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] leading-none text-white">
                  {matches.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setAba("anunciar")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                aba === "anunciar"
                  ? "bg-fogo text-white shadow-sm"
                  : "text-fogo hover:bg-fogo-suave"
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Anunciar</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-16 pt-5">
        {config && !config.ativo ? (
          <div className="caixa mx-auto max-w-md p-8 text-center">
            <Gamepad2 className="mx-auto mb-3 h-10 w-10 text-tinta-3" />
            <h2 className="font-display text-lg font-extrabold">Match de Jogos pausado</h2>
            <p className="mt-1 text-sm text-tinta-2">
              Voltamos em breve com novos jogos para venda e troca.
            </p>
          </div>
        ) : aba === "explorar" ? (
          <div className="space-y-4">
            {/* Barra de filtros */}
            <div className="caixa flex flex-wrap items-center gap-2 p-3">
              <div className="relative min-w-[160px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-tinta-3" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar jogo, cidade ou troca..."
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo pl-8 pr-3 text-xs text-tinta outline-none focus:border-fogo"
                />
              </div>
              <select
                value={plataformaFiltro}
                onChange={(e) => setPlataformaFiltro(e.target.value)}
                aria-label="Filtrar por plataforma"
                className="h-9 rounded-[10px] border border-linha bg-fundo px-2.5 text-xs font-semibold text-tinta outline-none focus:border-fogo"
              >
                <option value="todas">Todas plataformas</option>
                {PLATAFORMAS_JOGOS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={tipoFiltro}
                onChange={(e) => setTipoFiltro(e.target.value as "todos" | TipoAnuncioJogo)}
                aria-label="Filtrar por tipo"
                className="h-9 rounded-[10px] border border-linha bg-fundo px-2.5 text-xs font-semibold text-tinta outline-none focus:border-fogo"
              >
                <option value="todos">Venda e Troca</option>
                <option value="venda">Só Venda</option>
                <option value="troca">Só Troca</option>
                <option value="ambos">Venda ou Troca</option>
              </select>
            </div>

            {erroDeck && (
              <div className="rounded-[12px] border border-erro/30 bg-erro-suave px-4 py-3 text-xs font-medium text-erro">
                {erroDeck}
              </div>
            )}

            {/* Área do Tinder Deck */}
            <div className="mx-auto flex max-w-[420px] flex-col items-center">
              {carregando ? (
                <div className="caixa flex h-[520px] w-full flex-col items-center justify-center gap-3 text-tinta-3">
                  <Loader2 className="h-8 w-8 animate-spin text-fogo" />
                  <p className="text-xs font-medium">Embaralhando jogos disponíveis...</p>
                </div>
              ) : !cardAtual ? (
                <div className="caixa flex min-h-[440px] w-full flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="grid h-16 w-16 place-items-center rounded-3xl bg-rebaixo text-tinta-2">
                    <Gamepad2 className="h-8 w-8" />
                  </div>
                  <div className="space-y-1">
                    <h2 className="font-display text-xl font-extrabold text-tinta">
                      {totalAprovados === 0
                        ? "Nenhum jogo anunciado ainda"
                        : "Você chegou ao fim do baralho!"}
                    </h2>
                    <p className="text-xs leading-relaxed text-tinta-2">
                      {totalAprovados === 0
                        ? "Seja o primeiro a anunciar um jogo para venda ou troca na comunidade."
                        : "Você já passou por todos os jogos deste filtro. Pode rever os anúncios ou anunciar o seu."}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {totalAprovados > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIncluirVistos(true);
                          void carregarDeck({ rever: true });
                        }}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-4 text-xs font-bold text-tinta hover:bg-rebaixo"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Rever todos os jogos</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setAba("anunciar")}
                      className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-fogo px-4 text-xs font-bold text-white hover:bg-fogo-forte"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      <span>Anunciar meu jogo</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Pilha de cards */}
                  <div className="relative h-[535px] w-full select-none">
                    {/* Cards de fundo (profundidade) */}
                    {proximosCards
                      .slice()
                      .reverse()
                      .map((card, revIdx) => {
                        const profundidade = proximosCards.length - revIdx;
                        const escala = 1 - profundidade * 0.04;
                        const deslocY = profundidade * 12;
                        const estiloPlat = corPlataforma(card.plataforma);
                        return (
                          <div
                            key={card.id}
                            aria-hidden
                            style={{
                              transform: `translateY(${deslocY}px) scale(${escala})`,
                              opacity: 1 - profundidade * 0.18,
                            }}
                            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[24px] border border-linha bg-superficie shadow-[var(--sombra-card)] transition-transform duration-200"
                          >
                            <div
                              className="h-[290px] w-full"
                              style={{ background: estiloPlat.gradiente }}
                            >
                              {card.imagem_url && (
                                <img
                                  src={card.imagem_url}
                                  alt=""
                                  className="h-full w-full object-cover opacity-80"
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}

                    {/* Card ativo (topo) */}
                    {(() => {
                      const patrocinadoAtivo = patrocinioEstaAtivo(cardAtual);
                      const estiloPlat = corPlataforma(cardAtual.plataforma);
                      const ehSuper = cardAtual.patrocinio_nivel === "super_destaque";
                      return (
                        <div
                          key={cardAtual.id}
                          onPointerDown={onPointerDown}
                          onPointerMove={onPointerMove}
                          onPointerUp={onPointerUp}
                          onPointerCancel={onPointerUp}
                          style={{
                            transform: transformCard(),
                            transition: drag.ativo
                              ? "none"
                              : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                            touchAction: "none",
                          }}
                          className={`absolute inset-0 flex cursor-grab flex-col overflow-hidden rounded-[24px] bg-superficie shadow-[var(--sombra-alta)] active:cursor-grabbing ${
                            patrocinadoAtivo
                              ? ehSuper
                                ? "ring-[2.5px] ring-amber-400"
                                : "ring-2 ring-amber-400/80"
                              : "border border-linha"
                          }`}
                        >
                          {/* Carimbos de swipe */}
                          {opacidadeLike > 0.05 && (
                            <div
                              style={{ opacity: opacidadeLike }}
                              className="pointer-events-none absolute left-5 top-8 z-30 -rotate-12 rounded-xl border-[3px] border-emerald-400 bg-emerald-950/60 px-3.5 py-1 font-display text-2xl font-black tracking-wider text-emerald-300 backdrop-blur-xs"
                            >
                              MATCH!
                            </div>
                          )}
                          {opacidadePass > 0.05 && (
                            <div
                              style={{ opacity: opacidadePass }}
                              className="pointer-events-none absolute right-5 top-8 z-30 rotate-12 rounded-xl border-[3px] border-rose-400 bg-rose-950/60 px-3.5 py-1 font-display text-2xl font-black tracking-wider text-rose-300 backdrop-blur-xs"
                            >
                              PASSAR
                            </div>
                          )}

                          {/* Capa / Imagem */}
                          <div
                            className="relative h-[295px] w-full shrink-0 overflow-hidden"
                            style={{ background: estiloPlat.gradiente }}
                          >
                            {cardAtual.imagem_url ? (
                              <img
                                src={cardAtual.imagem_url}
                                alt={cardAtual.titulo}
                                draggable={false}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-white/95">
                                <Gamepad2 className="mb-3 h-14 w-14 opacity-90 drop-shadow" />
                                <p className="font-display text-xl font-extrabold leading-snug drop-shadow">
                                  {cardAtual.titulo}
                                </p>
                              </div>
                            )}

                            {/* Gradiente inferior para legibilidade */}
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />

                            {/* Faixa superior: Patrocinado + Plataforma */}
                            <div className="absolute left-3 right-3 top-3 flex flex-wrap items-center justify-between gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                                <Gamepad2 className="h-3 w-3" />
                                {cardAtual.plataforma}
                              </span>

                              {patrocinadoAtivo && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-wide text-stone-950 shadow">
                                  {ehSuper ? (
                                    <Crown className="h-3 w-3" />
                                  ) : (
                                    <Sparkles className="h-3 w-3" />
                                  )}
                                  {cardAtual.patrocinio_badge ||
                                    (ehSuper ? "Super Destaque" : "Patrocinado")}
                                </span>
                              )}
                            </div>

                            {/* Rodapé da imagem: Preço + Tipo */}
                            <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2 text-white">
                              <div className="min-w-0">
                                <span className="inline-block rounded-md bg-white/20 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide backdrop-blur-sm">
                                  {LABEL_TIPO_ANUNCIO[cardAtual.tipo]} ·{" "}
                                  {LABEL_MIDIA_JOGO[cardAtual.midia]}
                                </span>
                                <h2 className="mt-1 truncate font-display text-xl font-extrabold leading-tight drop-shadow">
                                  {cardAtual.titulo}
                                </h2>
                              </div>
                              <div className="shrink-0 rounded-xl bg-black/70 px-3 py-1.5 text-right backdrop-blur-md">
                                <p className="font-display text-base font-extrabold leading-none text-amber-300">
                                  {cardAtual.tipo === "troca"
                                    ? "Só Troca"
                                    : formatarPrecoJogo(cardAtual.preco)}
                                </p>
                              </div>
                            </div>
                          </div>

                          {/* Corpo informativo do card */}
                          <div className="flex flex-1 flex-col justify-between p-4">
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                                <span className="rounded-full bg-rebaixo px-2.5 py-0.5 text-tinta-2">
                                  {LABEL_ESTADO_JOGO[cardAtual.estado]}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full bg-rebaixo px-2.5 py-0.5 text-tinta-2">
                                  <Truck className="h-3 w-3" />
                                  {LABEL_ENTREGA_JOGO[cardAtual.entrega]}
                                </span>
                                {cardAtual.cidade && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rebaixo px-2.5 py-0.5 text-tinta-2">
                                    <MapPin className="h-3 w-3" />
                                    {cardAtual.cidade}
                                  </span>
                                )}
                              </div>

                              {cardAtual.jogos_interesse && (
                                <div className="rounded-xl border border-linha bg-fundo px-3 py-2 text-xs">
                                  <span className="font-bold text-tinta">Aceita na troca: </span>
                                  <span className="line-clamp-2 text-tinta-2">
                                    {cardAtual.jogos_interesse}
                                  </span>
                                </div>
                              )}

                              {cardAtual.descricao && !cardAtual.jogos_interesse && (
                                <p className="line-clamp-2 text-xs leading-relaxed text-tinta-2">
                                  {cardAtual.descricao}
                                </p>
                              )}
                            </div>

                            <div className="mt-3 flex items-center justify-between border-t border-linha pt-2.5 text-xs">
                              <span className="truncate text-tinta-3">
                                Anunciado por <strong className="text-tinta">{cardAtual.vendedor_nome}</strong>
                              </span>
                              <button
                                type="button"
                                onClick={() => setDetalheCard(cardAtual)}
                                className="inline-flex shrink-0 items-center gap-1 font-bold text-fogo hover:underline"
                              >
                                <Info className="h-3.5 w-3.5" />
                                <span>Detalhes</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Controles de ação estilo Tinder */}
                  <div className="mt-6 flex items-center justify-center gap-4">
                    <button
                      type="button"
                      onClick={desfazerUltimo}
                      disabled={historico.length === 0}
                      title="Desfazer (Z)"
                      aria-label="Desfazer último card"
                      className="grid h-12 w-12 place-items-center rounded-full border border-linha bg-superficie text-amber-600 shadow-sm transition hover:scale-105 hover:bg-amber-50 disabled:opacity-35"
                    >
                      <RotateCcw className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => executarDecisao("left")}
                      title="Passar (←)"
                      aria-label="Passar este jogo"
                      className="grid h-16 w-16 place-items-center rounded-full border border-rose-200 bg-superficie text-rose-500 shadow-md transition hover:scale-110 hover:bg-rose-500 hover:text-white"
                    >
                      <X className="h-8 w-8" strokeWidth={2.5} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetalheCard(cardAtual)}
                      title="Ver detalhes (↑)"
                      aria-label="Ver detalhes do anúncio"
                      className="grid h-12 w-12 place-items-center rounded-full border border-linha bg-superficie text-tinta-2 shadow-sm transition hover:scale-105 hover:bg-rebaixo"
                    >
                      <Info className="h-5 w-5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => executarDecisao("right")}
                      title="Match / Tenho interesse (→)"
                      aria-label="Dar Match neste jogo"
                      className="grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-green-600 text-white shadow-lg transition hover:scale-110 hover:brightness-105"
                    >
                      <Heart className="h-8 w-8 fill-current" />
                    </button>
                  </div>

                  <p className="mt-3 text-center text-[11px] text-tinta-3">
                    Arraste o card ou use as setas <kbd className="rounded bg-rebaixo px-1.5 py-0.5 font-mono">←</kbd>{" "}
                    e <kbd className="rounded bg-rebaixo px-1.5 py-0.5 font-mono">→</kbd> · {deck.length}{" "}
                    {deck.length === 1 ? "jogo restante" : "jogos restantes"}
                  </p>
                </>
              )}
            </div>
          </div>
        ) : aba === "matches" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-xl font-extrabold text-tinta">Meus Matches</h2>
                <p className="text-xs text-tinta-2">
                  Jogos que você curtiu neste dispositivo. Chame o vendedor direto no WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAba("explorar")}
                className="rounded-[10px] border border-linha bg-superficie px-3 py-1.5 text-xs font-bold text-tinta hover:bg-rebaixo"
              >
                Voltar ao baralho
              </button>
            </div>

            {matches.length === 0 ? (
              <div className="caixa p-10 text-center">
                <Heart className="mx-auto mb-3 h-10 w-10 text-tinta-3" />
                <h3 className="font-display text-base font-bold">Nenhum Match ainda</h3>
                <p className="mt-1 text-xs text-tinta-2">
                  Deslize para a direita nos jogos que você quiser comprar ou trocar.
                </p>
                <button
                  type="button"
                  onClick={() => setAba("explorar")}
                  className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-bold text-acao-texto"
                >
                  <Flame className="h-3.5 w-3.5" />
                  <span>Explorar jogos</span>
                </button>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {matches.map((m) => (
                  <div key={m.id} className="caixa flex flex-col justify-between gap-3 p-4">
                    <div className="flex gap-3">
                      <div
                        className="h-20 w-20 shrink-0 overflow-hidden rounded-xl"
                        style={{ background: corPlataforma(m.plataforma).gradiente }}
                      >
                        {m.imagem_url ? (
                          <img
                            src={m.imagem_url}
                            alt={m.titulo}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center text-white">
                            <Gamepad2 className="h-7 w-7" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-rebaixo px-1.5 py-0.5 text-[10px] font-bold text-tinta-2">
                            {m.plataforma}
                          </span>
                          <span className="rounded bg-fogo-suave px-1.5 py-0.5 text-[10px] font-bold text-fogo">
                            {LABEL_TIPO_ANUNCIO[m.tipo]}
                          </span>
                        </div>
                        <h3 className="mt-1 truncate font-display text-sm font-extrabold text-tinta">
                          {m.titulo}
                        </h3>
                        <p className="mt-0.5 text-xs font-bold text-ok">
                          {m.tipo === "troca" ? "Só Troca" : formatarPrecoJogo(m.preco)}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-tinta-3">
                          {m.vendedor_nome}
                          {m.cidade ? ` · ${m.cidade}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-linha pt-3">
                      <button
                        type="button"
                        onClick={() => abrirContatoWhatsapp(m)}
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-ok text-xs font-bold text-white hover:opacity-95"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>Chamar no WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removerMatch(m.id)}
                        title="Remover dos matches"
                        className="grid h-9 w-9 place-items-center rounded-[10px] border border-linha text-tinta-3 hover:bg-erro-suave hover:text-erro"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Aba Anunciar Jogo */
          <div className="mx-auto max-w-2xl">
            <div className="caixa p-6">
              {sucessoCadastro ? (
                <div className="space-y-4 py-4 text-center">
                  <CheckCircle2 className="mx-auto h-12 w-12 text-ok" />
                  <h2 className="font-display text-xl font-extrabold text-tinta">
                    Anúncio enviado para aprovação!
                  </h2>
                  <p className="text-sm leading-relaxed text-tinta-2">
                    {sucessoCadastro.mensagem}
                  </p>

                  {sucessoCadastro.solicitouPatrocinio && (
                    <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-amber-400/50 bg-amber-50/70 p-4 text-left dark:bg-amber-950/20">
                      <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                        <Crown className="h-4 w-4" /> Ativação do Destaque Patrocinado
                      </p>
                      {sucessoCadastro.pixPatrocinio && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-linha bg-superficie px-3 py-2 text-xs">
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase text-tinta-3">Chave Pix</p>
                            <p className="truncate font-mono font-semibold text-tinta">
                              {sucessoCadastro.pixPatrocinio}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(sucessoCadastro.pixPatrocinio || "");
                              setPixCopiado(true);
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rebaixo px-2.5 py-1.5 text-[11px] font-bold text-tinta hover:bg-linha"
                          >
                            <Copy className="h-3 w-3" />
                            <span>{pixCopiado ? "Copiado!" : "Copiar"}</span>
                          </button>
                        </div>
                      )}
                      {sucessoCadastro.whatsappComercial && (
                        <a
                          href={montarLinkWhatsappPatrocinio(
                            sucessoCadastro.whatsappComercial,
                            sucessoCadastro.titulo,
                            sucessoCadastro.plataforma
                          )}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-ok text-xs font-bold text-white hover:opacity-95"
                        >
                          <MessageCircle className="h-4 w-4" />
                          <span>Enviar comprovante / combinar destaque no WhatsApp</span>
                        </a>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setAba("explorar")}
                      className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-bold text-acao-texto"
                    >
                      <Flame className="h-3.5 w-3.5" />
                      <span>Voltar a explorar</span>
                    </button>
                    <button
                      type="button"
                      onClick={limparFormularioCadastro}
                      className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-linha px-4 text-xs font-bold text-tinta-2 hover:bg-rebaixo"
                    >
                      Anunciar outro jogo
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={enviarCadastro} className="space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-extrabold text-tinta">
                      Anunciar jogo para venda ou troca
                    </h2>
                    <p className="mt-1 text-xs text-tinta-2">
                      Preencha os dados abaixo. Todos os anúncios passam por aprovação rápida antes de aparecer no baralho.
                    </p>
                  </div>

                  {config?.regras_anuncio && (
                    <div className="rounded-[12px] border border-linha bg-fundo p-3 text-xs leading-relaxed text-tinta-2">
                      <p className="mb-1 flex items-center gap-1.5 font-bold text-tinta">
                        <ShieldCheck className="h-4 w-4 text-ok" /> Regras da moderação
                      </p>
                      <p>{config.regras_anuncio}</p>
                    </div>
                  )}

                  {erroCadastro && (
                    <div className="rounded-[10px] border border-erro/30 bg-erro-suave px-3.5 py-2.5 text-xs font-semibold text-erro">
                      {erroCadastro}
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold text-tinta">Nome do jogo *</label>
                      <input
                        type="text"
                        required
                        value={titulo}
                        onChange={(e) => setTitulo(e.target.value)}
                        placeholder="Ex: Zelda Tears of the Kingdom, Elden Ring..."
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-tinta">Plataforma *</label>
                      <select
                        value={plataforma}
                        onChange={(e) => setPlataforma(e.target.value)}
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      >
                        {PLATAFORMAS_JOGOS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-tinta">Tipo de negociação *</label>
                      <select
                        value={tipo}
                        onChange={(e) => setTipo(e.target.value as TipoAnuncioJogo)}
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      >
                        <option value="ambos">Venda ou Troca</option>
                        <option value="venda">Somente Venda</option>
                        <option value="troca">Somente Troca</option>
                      </select>
                    </div>

                    {tipo !== "troca" && (
                      <div>
                        <label className="mb-1 block text-xs font-bold text-tinta">
                          Preço (R$) {tipo === "venda" ? "*" : "(opcional)"}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required={tipo === "venda"}
                          value={preco}
                          onChange={(e) => setPreco(e.target.value)}
                          placeholder="Ex: 220"
                          className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                        />
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-bold text-tinta">Conservação</label>
                      <select
                        value={estado}
                        onChange={(e) => setEstado(e.target.value as EstadoConservacaoJogo)}
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      >
                        <option value="lacrado">Lacrado</option>
                        <option value="seminovo">Seminovo</option>
                        <option value="usado_otimo">Usado (ótimo estado)</option>
                        <option value="usado_marcas">Usado (marcas de uso)</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-tinta">Mídia</label>
                      <select
                        value={midia}
                        onChange={(e) => setMidia(e.target.value as MidiaJogo)}
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      >
                        <option value="fisica">Mídia Física</option>
                        <option value="digital">Mídia Digital (Código / Gift)</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-tinta">Forma de entrega</label>
                      <select
                        value={entrega}
                        onChange={(e) => setEntrega(e.target.value as EntregaJogo)}
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      >
                        <option value="ambos">Envio ou Retirada em mãos</option>
                        <option value="correios">Envio / Correios</option>
                        <option value="maos">Somente em mãos</option>
                        <option value="combinar">A combinar</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold text-tinta">Cidade / Estado</label>
                      <input
                        type="text"
                        value={cidade}
                        onChange={(e) => setCidade(e.target.value)}
                        placeholder="Ex: São Paulo - SP"
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      />
                    </div>

                    {tipo !== "venda" && (
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-xs font-bold text-tinta">
                          O que você aceita na troca?
                        </label>
                        <input
                          type="text"
                          value={jogosInteresse}
                          onChange={(e) => setJogosInteresse(e.target.value)}
                          placeholder="Ex: Mario Wonder, Metroid Dread ou volta em Pix"
                          className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                        />
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold text-tinta">Descrição / detalhes</label>
                      <textarea
                        rows={3}
                        value={descricao}
                        onChange={(e) => setDescricao(e.target.value)}
                        placeholder="Conte se acompanha encarte, caixa original, se tem algum detalhe..."
                        className="w-full rounded-[10px] border border-linha bg-fundo p-3 text-sm text-tinta outline-none focus:border-fogo"
                      />
                    </div>

                    {/* Foto do jogo */}
                    <div className="sm:col-span-2 space-y-2">
                      <label className="block text-xs font-bold text-tinta">
                        Foto do jogo (opcional — link ou upload)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="url"
                          value={imagemUrl.startsWith("data:") ? "" : imagemUrl}
                          onChange={(e) => setImagemUrl(e.target.value)}
                          placeholder="Cole o link de uma imagem (https://...)"
                          className="h-10 min-w-[200px] flex-1 rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                        />
                        <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3.5 text-xs font-bold text-tinta hover:bg-rebaixo">
                          <Upload className="h-3.5 w-3.5" />
                          <span>Enviar foto</span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={onUploadFoto}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {imagemUrl && (
                        <div className="flex items-center gap-3 rounded-xl border border-linha bg-fundo p-2">
                          <img
                            src={imagemUrl}
                            alt="Prévia"
                            className="h-14 w-14 rounded-lg object-cover"
                          />
                          <span className="flex-1 truncate text-xs text-tinta-2">
                            Foto pronta para envio
                          </span>
                          <button
                            type="button"
                            onClick={() => setImagemUrl("")}
                            className="rounded-lg px-2 py-1 text-xs font-bold text-erro hover:bg-erro-suave"
                          >
                            Remover
                          </button>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-tinta">Seu nome ou apelido *</label>
                      <input
                        type="text"
                        required
                        value={vendedorNome}
                        onChange={(e) => setVendedorNome(e.target.value)}
                        placeholder="Ex: Lucas"
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-tinta">WhatsApp com DDD *</label>
                      <input
                        type="tel"
                        required
                        value={vendedorWhatsapp}
                        onChange={(e) => setVendedorWhatsapp(e.target.value)}
                        placeholder="(11) 99999-9999"
                        className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-sm text-tinta outline-none focus:border-fogo"
                      />
                    </div>
                  </div>

                  {/* Opção de produto patrocinado */}
                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-400/50 bg-amber-50/70 p-4 transition hover:border-amber-500 dark:bg-amber-950/20">
                    <input
                      type="checkbox"
                      checked={solicitouPatrocinio}
                      onChange={(e) => setSolicitouPatrocinio(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-amber-600"
                    />
                    <div className="space-y-1 text-xs">
                      <p className="flex items-center gap-1.5 font-extrabold text-amber-800 dark:text-amber-300">
                        <Crown className="h-4 w-4" /> Quero patrocinar este anúncio (ficar no topo do baralho)
                      </p>
                      <p className="text-tinta-2">
                        Anúncios patrocinados aparecem primeiro com selo dourado de destaque e recebem muito mais Matches.
                        {config && (config.valor_patrocinio_7d > 0 || config.valor_patrocinio_30d > 0) && (
                          <>
                            {" "}
                            Planos a partir de{" "}
                            <strong>
                              {formatarPrecoJogo(config.valor_patrocinio_7d)} (7 dias)
                            </strong>
                            {config.valor_patrocinio_30d > 0 && (
                              <>
                                {" "}
                                ou{" "}
                                <strong>
                                  {formatarPrecoJogo(config.valor_patrocinio_30d)} (30 dias)
                                </strong>
                              </>
                            )}
                            .
                          </>
                        )}
                      </p>
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={enviandoCadastro}
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-acao text-sm font-bold text-acao-texto transition hover:bg-acao-forte disabled:opacity-60"
                  >
                    {enviandoCadastro ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Enviando para aprovação...</span>
                      </>
                    ) : (
                      <>
                        <Tag className="h-4 w-4" />
                        <span>Enviar anúncio para aprovação</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Modal de Match */}
      {matchRecente && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="caixa relative w-full max-w-sm overflow-hidden p-6 text-center">
            <button
              type="button"
              onClick={() => setMatchRecente(null)}
              aria-label="Fechar"
              className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-rebaixo text-tinta-2 hover:text-tinta"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-green-600 text-white shadow-lg">
              <Heart className="h-7 w-7 fill-current" />
            </div>

            <h2 className="font-display text-2xl font-black text-tinta">Deu Match!</h2>
            <p className="mt-1 text-xs text-tinta-2">
              Você demonstrou interesse em <strong>{matchRecente.titulo}</strong> ({matchRecente.plataforma}).
            </p>

            <div className="mt-4 rounded-2xl border border-linha bg-fundo p-3 text-left text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-tinta">{matchRecente.vendedor_nome}</span>
                <span className="font-extrabold text-ok">
                  {matchRecente.tipo === "troca"
                    ? "Só Troca"
                    : formatarPrecoJogo(matchRecente.preco)}
                </span>
              </div>
              {matchRecente.jogos_interesse && (
                <p className="mt-1 text-tinta-2">
                  <strong>Troca por:</strong> {matchRecente.jogos_interesse}
                </p>
              )}
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => {
                  abrirContatoWhatsapp(matchRecente);
                  setMatchRecente(null);
                }}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-ok text-sm font-bold text-white shadow hover:opacity-95"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Chamar no WhatsApp agora</span>
              </button>
              <button
                type="button"
                onClick={() => setMatchRecente(null)}
                className="inline-flex h-10 w-full items-center justify-center rounded-[12px] border border-linha text-xs font-bold text-tinta-2 hover:bg-rebaixo"
              >
                Continuar deslizando
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Detalhes do Card */}
      {detalheCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="caixa relative max-h-[90vh] w-full max-w-md overflow-y-auto p-6">
            <button
              type="button"
              onClick={() => setDetalheCard(null)}
              aria-label="Fechar detalhes"
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full bg-rebaixo text-tinta-2 hover:text-tinta"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="space-y-4">
              {detalheCard.imagem_url && (
                <img
                  src={detalheCard.imagem_url}
                  alt={detalheCard.titulo}
                  className="h-52 w-full rounded-2xl object-cover"
                />
              )}

              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-rebaixo px-2.5 py-0.5 text-[11px] font-bold text-tinta-2">
                    {detalheCard.plataforma}
                  </span>
                  <span className="rounded-full bg-fogo-suave px-2.5 py-0.5 text-[11px] font-bold text-fogo">
                    {LABEL_TIPO_ANUNCIO[detalheCard.tipo]}
                  </span>
                  {patrocinioEstaAtivo(detalheCard) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold text-stone-950">
                      <Crown className="h-3 w-3" /> Patrocinado
                    </span>
                  )}
                </div>
                <h2 className="mt-2 font-display text-xl font-extrabold text-tinta">
                  {detalheCard.titulo}
                </h2>
                <p className="mt-1 font-display text-lg font-extrabold text-ok">
                  {detalheCard.tipo === "troca"
                    ? "Somente Troca"
                    : formatarPrecoJogo(detalheCard.preco)}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-2xl border border-linha bg-fundo p-3 text-xs">
                <div>
                  <span className="text-tinta-3">Conservação</span>
                  <p className="font-bold text-tinta">{LABEL_ESTADO_JOGO[detalheCard.estado]}</p>
                </div>
                <div>
                  <span className="text-tinta-3">Mídia</span>
                  <p className="font-bold text-tinta">{LABEL_MIDIA_JOGO[detalheCard.midia]}</p>
                </div>
                <div>
                  <span className="text-tinta-3">Entrega</span>
                  <p className="font-bold text-tinta">{LABEL_ENTREGA_JOGO[detalheCard.entrega]}</p>
                </div>
                <div>
                  <span className="text-tinta-3">Cidade</span>
                  <p className="font-bold text-tinta">{detalheCard.cidade || "Não informada"}</p>
                </div>
              </div>

              {detalheCard.jogos_interesse && (
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-tinta">Aceita na troca</p>
                  <p className="rounded-xl bg-fundo p-3 text-tinta-2">
                    {detalheCard.jogos_interesse}
                  </p>
                </div>
              )}

              {detalheCard.descricao && (
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-tinta">Descrição do vendedor</p>
                  <p className="whitespace-pre-line rounded-xl bg-fundo p-3 leading-relaxed text-tinta-2">
                    {detalheCard.descricao}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between border-t border-linha pt-3 text-xs text-tinta-3">
                <span>Anunciante: <strong className="text-tinta">{detalheCard.vendedor_nome}</strong></span>
                <span>{detalheCard.likes} matches</span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const card = detalheCard;
                    setDetalheCard(null);
                    if (cardAtual?.id === card.id) {
                      executarDecisao("right");
                    } else {
                      abrirContatoWhatsapp(card);
                    }
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[12px] bg-ok text-sm font-bold text-white"
                >
                  <Heart className="h-4 w-4 fill-current" />
                  <span>Dar Match</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
