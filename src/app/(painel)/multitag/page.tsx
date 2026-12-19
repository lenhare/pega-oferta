"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  FlaskConical,
  GitBranch,
  Layers,
  Loader2,
  Pencil,
  Save,
  Tags,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import type {
  ContextoMultitag,
  InfoContextoMultitag,
  PerfilMultitag,
  TagsResolvidas,
} from "@/lib/multitag-utils";

interface DestinoView {
  jid: string;
  nome: string;
  tipo: "whatsapp" | "rede" | "conexao" | "bio" | "vitrine";
  rastreio: {
    jid: string;
    amazon_tag: string;
    ml_word: string;
    ml_tool: string;
    subid: string;
    aliexpress_tracking_id: string;
    subid_automatico: boolean;
  };
}

interface MarcaPadrao {
  id: string;
  nome: string;
  amazon_tag: string;
  mercadolivre_tag: string;
  shopee_id: string;
  aliexpress_id: string;
  awin_id: string;
}

type AbaMultitag = "contextos" | "destinos" | "simulador";

export default function MultitagPage() {
  const [aba, setAba] = useState<AbaMultitag>("contextos");
  const [perfis, setPerfis] = useState<PerfilMultitag[]>([]);
  const [metadados, setMetadados] = useState<Record<string, InfoContextoMultitag>>({});
  const [destinos, setDestinos] = useState<DestinoView[]>([]);
  const [marcaPadrao, setMarcaPadrao] = useState<MarcaPadrao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  // Modal de edição de contexto
  const [editCtx, setEditCtx] = useState<{
    contexto: ContextoMultitag;
    ativo: boolean;
    amazon_tag: string;
    ml_link: string;
    ml_word: string;
    ml_tool: string;
    limpar_ml: boolean;
    shopee_subid: string;
    aliexpress_tracking_id: string;
    awin_clickref: string;
    observacoes: string;
  } | null>(null);

  // Modal de edição de destino
  const [editDest, setEditDest] = useState<{
    jid: string;
    nome: string;
    amazon_tag: string;
    ml_link: string;
    ml_word: string;
    ml_tool: string;
    limpar_ml: boolean;
    subid: string;
    aliexpress_tracking_id: string;
  } | null>(null);

  // Simulador
  const [simUrl, setSimUrl] = useState("https://www.amazon.com.br/dp/B09V3KXJPB");
  const [simCtx, setSimCtx] = useState<string>("clonagem");
  const [simDest, setSimDest] = useState<string>("");
  const [simResultado, setSimResultado] = useState<{
    loja: string;
    convertido: boolean;
    url_simulada: string;
    tags: TagsResolvidas;
  } | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch("/api/multitag", { cache: "no-store" });
      const data = (await res.json()) as {
        ok?: boolean;
        perfis?: PerfilMultitag[];
        metadados?: Record<string, InfoContextoMultitag>;
        destinos?: DestinoView[];
        marca_padrao?: MarcaPadrao | null;
        erro?: string;
      };
      if (!res.ok || !data.ok) {
        setAviso({ tipo: "erro", texto: data.erro || "Erro ao carregar multitag." });
      } else {
        setPerfis(data.perfis || []);
        setMetadados(data.metadados || {});
        setDestinos(data.destinos || []);
        setMarcaPadrao(data.marca_padrao || null);
      }
    } catch {
      setAviso({ tipo: "erro", texto: "Erro de conexão." });
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function salvarContexto(e: React.FormEvent) {
    e.preventDefault();
    if (!editCtx) return;
    setSalvando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/multitag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "salvar_contexto",
          ...editCtx,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; erro?: string };
      if (!res.ok || !data.ok) {
        setAviso({ tipo: "erro", texto: data.erro || "Falha ao salvar contexto." });
      } else {
        setAviso({ tipo: "ok", texto: "Tags do contexto salvas!" });
        setEditCtx(null);
        await carregar();
      }
    } catch {
      setAviso({ tipo: "erro", texto: "Erro de conexão." });
    } finally {
      setSalvando(false);
    }
  }

  async function salvarDestino(e: React.FormEvent) {
    e.preventDefault();
    if (!editDest) return;
    setSalvando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/multitag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "salvar_destino",
          ...editDest,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; erro?: string };
      if (!res.ok || !data.ok) {
        setAviso({ tipo: "erro", texto: data.erro || "Falha ao salvar destino." });
      } else {
        setAviso({ tipo: "ok", texto: `Tags de "${editDest.nome}" atualizadas!` });
        setEditDest(null);
        await carregar();
      }
    } catch {
      setAviso({ tipo: "erro", texto: "Erro de conexão." });
    } finally {
      setSalvando(false);
    }
  }

  async function executarSimulacao(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setAviso(null);
    try {
      const res = await fetch("/api/multitag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "simular",
          url: simUrl,
          contexto: simCtx,
          destino_jid: simDest,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        erro?: string;
        loja?: string;
        convertido?: boolean;
        url_simulada?: string;
        tags?: TagsResolvidas;
      };
      if (!res.ok || !data.ok || !data.tags) {
        setAviso({ tipo: "erro", texto: data.erro || "Não foi possível simular." });
      } else {
        setSimResultado({
          loja: data.loja || "outra",
          convertido: Boolean(data.convertido),
          url_simulada: data.url_simulada || simUrl,
          tags: data.tags,
        });
      }
    } catch {
      setAviso({ tipo: "erro", texto: "Erro de conexão ao simular." });
    } finally {
      setSalvando(false);
    }
  }

  function temAlgumaTag(p: PerfilMultitag) {
    return Boolean(
      p.amazon_tag || p.ml_word || p.shopee_subid || p.aliexpress_tracking_id || p.awin_clickref
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader subtitulo="Defina tags de afiliado diferentes para cada situação (clonagem, conversão, coletor, vitrine, bio) e para cada grupo/canal. Mesmo links encurtados (amzn.to / meli.la) são reescritos com a tag certa no disparo." />

      {/* Explicação visual da precedência */}
      <div className="caixa flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
        <div className="flex flex-wrap items-center gap-2 font-semibold text-tinta">
          <span className="rounded-lg bg-ok-suave px-2.5 py-1 text-ok">
            1º Grupo / Destino
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-tinta-3" />
          <span className="rounded-lg bg-fogo-suave px-2.5 py-1 text-fogo">
            2º Situação / Fluxo
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-tinta-3" />
          <span className="rounded-lg bg-rebaixo px-2.5 py-1 text-tinta-2">
            3º Tag padrão da Marca ({marcaPadrao?.nome || "Padrão"})
          </span>
        </div>
        <p className="text-[11px] text-tinta-3">
          Campos vazios herdam automaticamente o nível seguinte (nunca perde comissão).
        </p>
      </div>

      {aviso && (
        <div
          className={`flex items-center justify-between gap-2 rounded-[12px] border px-4 py-2.5 text-xs font-semibold ${
            aviso.tipo === "ok"
              ? "border-ok/30 bg-ok-suave text-ok"
              : "border-erro/30 bg-erro-suave text-erro"
          }`}
        >
          <span>{aviso.texto}</span>
          <button type="button" onClick={() => setAviso(null)} aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Abas */}
      <div className="flex flex-wrap gap-1.5 border-b border-linha pb-3">
        {(
          [
            { id: "contextos", label: "Por Situação (Fluxo)", icon: Tags },
            { id: "destinos", label: "Por Grupo / Canal", icon: GitBranch },
            { id: "simulador", label: "Simulador de Link", icon: FlaskConical },
          ] as Array<{
            id: AbaMultitag;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map((t) => {
          const Icon = t.icon;
          const ativo = aba === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] px-3.5 text-xs font-bold transition ${
                ativo
                  ? "bg-acao text-acao-texto shadow-sm"
                  : "bg-superficie text-tinta-2 hover:bg-rebaixo hover:text-tinta"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {carregando ? (
        <div className="caixa flex items-center justify-center gap-2 py-14 text-xs text-tinta-3">
          <Loader2 className="h-5 w-5 animate-spin text-fogo" />
          <span>Carregando regras de multitag...</span>
        </div>
      ) : aba === "contextos" ? (
        <div className="grid gap-3 md:grid-cols-2">
          {perfis.map((p) => {
            const meta = metadados[p.contexto];
            const configurado = temAlgumaTag(p);
            return (
              <div
                key={p.contexto}
                className={`caixa flex flex-col justify-between gap-3 p-4 ${
                  !p.ativo ? "opacity-65" : ""
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-sm font-extrabold text-tinta">
                          {meta?.nome || p.contexto}
                        </h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            !p.ativo
                              ? "bg-rebaixo text-tinta-3"
                              : configurado
                                ? "bg-ok-suave text-ok"
                                : "bg-rebaixo text-tinta-2"
                          }`}
                        >
                          {!p.ativo ? "Desativado" : configurado ? "Customizado" : "Usando padrão"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-tinta-2">{meta?.descricao}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setEditCtx({
                          contexto: p.contexto,
                          ativo: p.ativo,
                          amazon_tag: p.amazon_tag,
                          ml_link: "",
                          ml_word: p.ml_word,
                          ml_tool: p.ml_tool,
                          limpar_ml: false,
                          shopee_subid: p.shopee_subid,
                          aliexpress_tracking_id: p.aliexpress_tracking_id,
                          awin_clickref: p.awin_clickref,
                          observacoes: p.observacoes,
                        })
                      }
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[9px] border border-linha px-2.5 text-xs font-bold text-tinta hover:bg-rebaixo"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Configurar</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl border border-linha bg-fundo p-2.5 text-[11px]">
                    <div>
                      <span className="text-tinta-3">Amazon</span>
                      <p className="truncate font-mono font-semibold text-tinta">
                        {p.amazon_tag || <span className="text-tinta-3">herda marca</span>}
                      </p>
                    </div>
                    <div>
                      <span className="text-tinta-3">Mercado Livre</span>
                      <p className="truncate font-mono font-semibold text-tinta">
                        {p.ml_word ? (
                          `${p.ml_word} (${p.ml_tool})`
                        ) : (
                          <span className="text-tinta-3">herda marca</span>
                        )}
                      </p>
                    </div>
                    <div>
                      <span className="text-tinta-3">Shopee Sub-ID</span>
                      <p className="truncate font-mono font-semibold text-tinta">
                        {p.shopee_subid || <span className="text-tinta-3">automático</span>}
                      </p>
                    </div>
                    <div>
                      <span className="text-tinta-3">AliExpress / Awin</span>
                      <p className="truncate font-mono font-semibold text-tinta">
                        {p.aliexpress_tracking_id || p.awin_clickref ? (
                          `${p.aliexpress_tracking_id || "-"} / ${p.awin_clickref || "-"}`
                        ) : (
                          <span className="text-tinta-3">herda marca</span>
                        )}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : aba === "destinos" ? (
        <div className="space-y-2.5">
          {destinos.length === 0 ? (
            <div className="caixa p-10 text-center text-xs text-tinta-3">
              Nenhum grupo ou canal configurado ainda.
            </div>
          ) : (
            destinos.map((d) => (
              <div
                key={d.jid}
                className="caixa flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-rebaixo px-2 py-0.5 text-[10px] font-bold uppercase text-tinta-2">
                      {d.tipo}
                    </span>
                    <h3 className="truncate font-display text-sm font-extrabold text-tinta">
                      {d.nome}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-tinta-2">
                    <span>
                      Amazon:{" "}
                      <strong className="font-mono text-tinta">
                        {d.rastreio.amazon_tag || "padrão"}
                      </strong>
                    </span>
                    <span>
                      ML:{" "}
                      <strong className="font-mono text-tinta">
                        {d.rastreio.ml_word ? `${d.rastreio.ml_word}` : "padrão"}
                      </strong>
                    </span>
                    <span>
                      Sub-ID (Shopee/Awin):{" "}
                      <strong className="font-mono text-tinta">
                        {d.rastreio.subid}
                        {d.rastreio.subid_automatico ? " (auto)" : ""}
                      </strong>
                    </span>
                    <span>
                      AliExpress:{" "}
                      <strong className="font-mono text-tinta">
                        {d.rastreio.aliexpress_tracking_id || "padrão"}
                      </strong>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setEditDest({
                      jid: d.jid,
                      nome: d.nome,
                      amazon_tag: d.rastreio.amazon_tag,
                      ml_link: "",
                      ml_word: d.rastreio.ml_word,
                      ml_tool: d.rastreio.ml_tool,
                      limpar_ml: false,
                      subid: d.rastreio.subid_automatico ? "" : d.rastreio.subid,
                      aliexpress_tracking_id: d.rastreio.aliexpress_tracking_id,
                    })
                  }
                  className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[9px] border border-linha px-3 text-xs font-bold text-tinta hover:bg-rebaixo"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Editar tags</span>
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        /* Simulador */
        <div className="caixa max-w-2xl space-y-4 p-6">
          <form onSubmit={executarSimulacao} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-tinta">
                URL de produto para testar
              </label>
              <input
                type="url"
                required
                value={simUrl}
                onChange={(e) => setSimUrl(e.target.value)}
                placeholder="https://www.amazon.com.br/dp/..."
                className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs text-tinta"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-tinta">Situação / Contexto</label>
                <select
                  value={simCtx}
                  onChange={(e) => setSimCtx(e.target.value)}
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs text-tinta"
                >
                  <option value="">Nenhum (só marca/destino)</option>
                  {perfis.map((p) => (
                    <option key={p.contexto} value={p.contexto}>
                      {metadados[p.contexto]?.nome || p.contexto}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-tinta">Grupo / Destino</label>
                <select
                  value={simDest}
                  onChange={(e) => setSimDest(e.target.value)}
                  className="h-10 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs text-tinta"
                >
                  <option value="">Nenhum (só contexto/marca)</option>
                  {destinos.map((d) => (
                    <option key={d.jid} value={d.jid}>
                      {d.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={salvando}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-xs font-bold text-acao-texto hover:bg-acao-forte"
            >
              {salvando ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FlaskConical className="h-4 w-4" />
              )}
              <span>Simular resolução de tags</span>
            </button>
          </form>

          {simResultado && (
            <div className="space-y-3 rounded-2xl border border-linha bg-fundo p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-tinta">
                  Loja detectada: <strong className="uppercase">{simResultado.loja}</strong>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    simResultado.convertido
                      ? "bg-ok-suave text-ok"
                      : "bg-alerta-suave text-alerta"
                  }`}
                >
                  {simResultado.convertido ? "Convertido" : "Sem tag configurada"}
                </span>
              </div>

              <div>
                <p className="mb-1 text-[11px] font-bold text-tinta-3">Link resultante:</p>
                <p className="break-all rounded-xl border border-linha bg-superficie p-2.5 font-mono text-[11px] text-tinta">
                  {simResultado.url_simulada}
                </p>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg bg-superficie p-2">
                  <span className="text-tinta-3">Amazon ({simResultado.tags.origem.amazon})</span>
                  <p className="font-mono font-bold text-tinta">
                    {simResultado.tags.amazon_tag || "-"}
                  </p>
                </div>
                <div className="rounded-lg bg-superficie p-2">
                  <span className="text-tinta-3">
                    Mercado Livre ({simResultado.tags.origem.mercadolivre})
                  </span>
                  <p className="font-mono font-bold text-tinta">
                    {simResultado.tags.mercadolivre_tag || "-"}
                  </p>
                </div>
                <div className="rounded-lg bg-superficie p-2">
                  <span className="text-tinta-3">
                    Shopee Sub-ID ({simResultado.tags.origem.shopee})
                  </span>
                  <p className="font-mono font-bold text-tinta">
                    {simResultado.tags.shopee_subid || "-"}
                  </p>
                </div>
                <div className="rounded-lg bg-superficie p-2">
                  <span className="text-tinta-3">
                    AliExpress ({simResultado.tags.origem.aliexpress}) / Awin (
                    {simResultado.tags.origem.awin})
                  </span>
                  <p className="font-mono font-bold text-tinta">
                    {simResultado.tags.aliexpress_tracking_id || "-"} /{" "}
                    {simResultado.tags.awin_clickref || "-"}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Editar Contexto */}
      {editCtx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <form onSubmit={salvarContexto} className="caixa w-full max-w-lg space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-tinta">
                <Layers className="h-5 w-5 text-fogo" />
                {metadados[editCtx.contexto]?.nome || editCtx.contexto}
              </h3>
              <button
                type="button"
                onClick={() => setEditCtx(null)}
                className="grid h-8 w-8 place-items-center rounded-full bg-rebaixo text-tinta-2"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-linha bg-fundo p-3 text-xs font-bold">
              <input
                type="checkbox"
                checked={editCtx.ativo}
                onChange={(e) => setEditCtx({ ...editCtx, ativo: e.target.checked })}
                className="h-4 w-4 accent-fogo"
              />
              <span>Perfil ativo (desmarque para pausar e usar a tag padrão da marca)</span>
            </label>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold">Tag da Amazon (termina em -20)</label>
                <input
                  type="text"
                  value={editCtx.amazon_tag}
                  onChange={(e) => setEditCtx({ ...editCtx, amazon_tag: e.target.value })}
                  placeholder={metadados[editCtx.contexto]?.exemplo || "seunome-fluxo-20"}
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">
                  Etiqueta do Mercado Livre (cole um link longo gerado com essa etiqueta)
                </label>
                <input
                  type="text"
                  value={editCtx.ml_link}
                  onChange={(e) =>
                    setEditCtx({ ...editCtx, ml_link: e.target.value, limpar_ml: false })
                  }
                  placeholder="https://www.mercadolivre.com.br/...matt_word=...&matt_tool=..."
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
                {editCtx.ml_word && !editCtx.limpar_ml && (
                  <div className="mt-1 flex items-center justify-between text-[11px] text-tinta-2">
                    <span>
                      Atual: <code className="font-mono">{editCtx.ml_word}</code> ({editCtx.ml_tool})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditCtx({ ...editCtx, limpar_ml: true, ml_word: "", ml_tool: "" })
                      }
                      className="font-bold text-erro hover:underline"
                    >
                      Remover etiqueta
                    </button>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">Sub-ID Shopee</label>
                  <input
                    type="text"
                    value={editCtx.shopee_subid}
                    onChange={(e) => setEditCtx({ ...editCtx, shopee_subid: e.target.value })}
                    placeholder="Ex: clonagem"
                    className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Tracking ID AliExpress</label>
                  <input
                    type="text"
                    value={editCtx.aliexpress_tracking_id}
                    onChange={(e) =>
                      setEditCtx({ ...editCtx, aliexpress_tracking_id: e.target.value })
                    }
                    placeholder="Ex: canal_clone"
                    className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold">Clickref Awin</label>
                <input
                  type="text"
                  value={editCtx.awin_clickref}
                  onChange={(e) => setEditCtx({ ...editCtx, awin_clickref: e.target.value })}
                  placeholder="Ex: clonagem"
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditCtx(null)}
                className="h-9 rounded-[10px] border border-linha px-4 text-xs font-semibold text-tinta-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-bold text-acao-texto"
              >
                {salvando ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>Salvar perfil</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Editar Destino */}
      {editDest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <form onSubmit={salvarDestino} className="caixa w-full max-w-lg space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-extrabold text-tinta">
                Tags de {editDest.nome}
              </h3>
              <button
                type="button"
                onClick={() => setEditDest(null)}
                className="grid h-8 w-8 place-items-center rounded-full bg-rebaixo text-tinta-2"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold">Tag da Amazon (-20)</label>
                <input
                  type="text"
                  value={editDest.amazon_tag}
                  onChange={(e) => setEditDest({ ...editDest, amazon_tag: e.target.value })}
                  placeholder="Deixe vazio para herdar do contexto/marca"
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">Link longo com etiqueta do ML</label>
                <input
                  type="text"
                  value={editDest.ml_link}
                  onChange={(e) =>
                    setEditDest({ ...editDest, ml_link: e.target.value, limpar_ml: false })
                  }
                  placeholder="https://www.mercadolivre.com.br/...matt_word=...&matt_tool=..."
                  className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                />
                {editDest.ml_word && !editDest.limpar_ml && (
                  <div className="mt-1 flex items-center justify-between text-[11px] text-tinta-2">
                    <span>
                      Atual: <code>{editDest.ml_word}</code> ({editDest.ml_tool})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditDest({ ...editDest, limpar_ml: true, ml_word: "", ml_tool: "" })
                      }
                      className="font-bold text-erro hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold">Sub-ID (Shopee / Awin)</label>
                  <input
                    type="text"
                    value={editDest.subid}
                    onChange={(e) => setEditDest({ ...editDest, subid: e.target.value })}
                    placeholder="Vazio = automático do nome"
                    className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold">Tracking ID AliExpress</label>
                  <input
                    type="text"
                    value={editDest.aliexpress_tracking_id}
                    onChange={(e) =>
                      setEditDest({ ...editDest, aliexpress_tracking_id: e.target.value })
                    }
                    placeholder="Ex: grupo_tech"
                    className="h-9 w-full rounded-[10px] border border-linha bg-fundo px-3 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDest(null)}
                className="h-9 rounded-[10px] border border-linha px-4 text-xs font-semibold text-tinta-2"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-bold text-acao-texto"
              >
                {salvando ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>Salvar destino</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
