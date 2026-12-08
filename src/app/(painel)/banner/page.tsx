"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import {
  BANNER_CONFIG_PADRAO,
  TEMAS_BANNER,
  coresGradienteBanner,
  type BannerConfig,
  type TemaBanner,
} from "@/lib/banner-tipos";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";

interface MarcaBannerItem {
  id: string;
  nome: string;
  slug: string;
  principal: boolean;
  tem_kit_proprio: boolean;
}

interface ExemploOferta {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  imagem_url: string;
}

interface IdentidadeInfo {
  nome_vitrine: string;
  arroba_marca: string;
  logo_data_url: string;
}

const LOJAS_PREVIA = [
  { id: "auto", label: "Automático (da oferta)" },
  { id: "amazon", label: "Amazon" },
  { id: "mercadolivre", label: "Mercado Livre" },
  { id: "shopee", label: "Shopee" },
  { id: "aliexpress", label: "AliExpress" },
  { id: "shein", label: "Shein" },
  { id: "magazineluiza", label: "Magazine Luiza" },
  { id: "tiktokshop", label: "TikTok Shop" },
];

export default function BannerPage() {
  const [carregando, setCarregando] = useState(true);
  const [marcas, setMarcas] = useState<MarcaBannerItem[]>([]);
  const [marcaAtiva, setMarcaAtiva] = useState<MarcaBannerItem | null>(null);
  const [ehMarcaPrincipal, setEhMarcaPrincipal] = useState(true);

  const [config, setConfig] = useState<BannerConfig>({ ...BANNER_CONFIG_PADRAO });
  const [salvoConfig, setSalvoConfig] = useState<BannerConfig>({ ...BANNER_CONFIG_PADRAO });
  const [identidade, setIdentidade] = useState<IdentidadeInfo>({
    nome_vitrine: "Pega Oferta",
    arroba_marca: "@pegaoferta",
    logo_data_url: "",
  });
  const [exemplos, setExemplos] = useState<ExemploOferta[]>([]);
  const [indice, setIndice] = useState(0);
  const [lojaDemo, setLojaDemo] = useState("auto");

  const [previaUrl, setPreviaUrl] = useState("");
  const [gerandoPrevia, setGerandoPrevia] = useState(false);
  const urlAtualRef = useRef("");

  const [salvando, setSalvando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const exemploAtual = exemplos[indice];
  const alterado = JSON.stringify(config) !== JSON.stringify(salvoConfig);

  const carregarMarca = useCallback(async (marcaId?: string) => {
    setCarregando(true);
    setFeedback(null);
    try {
      const qs = marcaId ? `?marca_id=${encodeURIComponent(marcaId)}` : "";
      const res = await fetch(`/api/banner${qs}`);
      const d = (await res.json()) as {
        marcas?: MarcaBannerItem[];
        marca_ativa?: MarcaBannerItem | null;
        eh_marca_principal?: boolean;
        config?: BannerConfig;
        identidade?: IdentidadeInfo;
        exemplos?: ExemploOferta[];
      };
      if (Array.isArray(d.marcas)) setMarcas(d.marcas);
      setMarcaAtiva(d.marca_ativa ?? null);
      setEhMarcaPrincipal(d.eh_marca_principal !== false);
      if (d.config) {
        setConfig(d.config);
        setSalvoConfig(d.config);
      }
      if (d.identidade) setIdentidade(d.identidade);
      setExemplos(Array.isArray(d.exemplos) ? d.exemplos : []);
      setIndice(0);
    } catch {
      setFeedback({ tipo: "erro", texto: "Não foi possível carregar as configurações do banner." });
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inicial = params.get("marca_id") || undefined;
    void carregarMarca(inicial);
  }, [carregarMarca]);

  function trocarMarca(m: MarcaBannerItem) {
    if (marcaAtiva?.id === m.id) return;
    const url = new URL(window.location.href);
    url.searchParams.set("marca_id", m.id);
    window.history.replaceState(null, "", url.pathname + url.search);
    void carregarMarca(m.id);
  }

  // Previa ao vivo (debounce de 400ms apos qualquer alteracao)
  useEffect(() => {
    if (carregando) return;
    let cancelado = false;
    const t = setTimeout(async () => {
      setGerandoPrevia(true);
      try {
        const res = await fetch("/api/banner/previa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            marca_id: marcaAtiva?.id,
            config,
            oferta_id: exemploAtual?.id,
            loja_demo: lojaDemo,
          }),
        });
        if (!res.ok || cancelado) return;
        const blob = await res.blob();
        if (cancelado) return;
        const url = URL.createObjectURL(blob);
        if (urlAtualRef.current) URL.revokeObjectURL(urlAtualRef.current);
        urlAtualRef.current = url;
        setPreviaUrl(url);
      } finally {
        if (!cancelado) setGerandoPrevia(false);
      }
    }, 400);

    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [carregando, marcaAtiva?.id, config, exemploAtual?.id, lojaDemo]);

  useEffect(() => {
    return () => {
      if (urlAtualRef.current) URL.revokeObjectURL(urlAtualRef.current);
    };
  }, []);

  function mudar<K extends keyof BannerConfig>(campo: K, valor: BannerConfig[K]) {
    setConfig((atual) => ({ ...atual, [campo]: valor }));
    setFeedback(null);
  }

  function escolherLogo(arquivo: File | undefined) {
    if (!arquivo) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(arquivo.type)) {
      setFeedback({ tipo: "erro", texto: "Use uma imagem PNG, JPG, WebP ou SVG." });
      return;
    }
    if (arquivo.size > 800 * 1024) {
      setFeedback({ tipo: "erro", texto: "Logo grande demais (máximo 800 KB)." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        mudar("logo_data_url", reader.result);
      }
    };
    reader.readAsDataURL(arquivo);
  }

  async function salvar() {
    setSalvando(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/banner", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marca_id: marcaAtiva?.id,
          config,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        config?: BannerConfig;
        erro?: string;
      };
      if (!res.ok || !d.ok || !d.config) {
        setFeedback({ tipo: "erro", texto: d.erro || "Não foi possível salvar a configuração." });
        return;
      }
      setConfig(d.config);
      setSalvoConfig(d.config);
      if (marcaAtiva) {
        setMarcas((lista) =>
          lista.map((m) => (m.id === marcaAtiva.id ? { ...m, tem_kit_proprio: true } : m))
        );
        setMarcaAtiva((atual) => (atual ? { ...atual, tem_kit_proprio: true } : atual));
      }
      const nomeMarcaLabel = marcaAtiva?.nome || "sua marca";
      setFeedback({
        tipo: "ok",
        texto: d.config.ativo
          ? `Kit de banner salvo para ${nomeMarcaLabel}! As próximas postagens dessa marca sairão com esse visual.`
          : `Configuração salva para ${nomeMarcaLabel}. O banner automático está desativado nessa marca.`,
      });
    } finally {
      setSalvando(false);
    }
  }

  function restaurarPadrao() {
    setConfig({ ...BANNER_CONFIG_PADRAO });
    setFeedback(null);
  }

  function baixarPrevia() {
    if (!previaUrl) return;
    const slug = marcaAtiva?.slug || "marca";
    const a = document.createElement("a");
    a.href = previaUrl;
    a.download = `banner-${slug}-${Date.now()}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const [corInicioPreview, corFimPreview] = coresGradienteBanner(config);
  const logoHerdado = ehMarcaPrincipal ? identidade.logo_data_url : "";
  const logoEfetivo = config.logo_data_url || logoHerdado;
  const arrobaPlaceholder = ehMarcaPrincipal
    ? identidade.arroba_marca || "@pegaoferta"
    : `@${(marcaAtiva?.slug || "suamarca").replace(/[^a-z0-9._-]/gi, "")}`;
  const nomeMarcaPlaceholder = marcaAtiva?.nome || identidade.nome_vitrine || "PEGA-OFERTA";

  return (
    <div className="space-y-6">
      <PageHeader
        sobrelinha="Ajustes"
        titulo="Banner de postagem"
        subtitulo="Cada marca tem seu próprio kit de banner 1080×1080 (cores, logo, selo e @), aplicado automaticamente nas postagens de ofertas daquela marca."
        acoes={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={restaurarPadrao}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3.5 text-xs font-semibold text-tinta transition hover:bg-rebaixo"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restaurar padrão
            </button>
            <button
              type="button"
              onClick={salvar}
              disabled={salvando || !alterado}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto transition hover:bg-acao-forte disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {salvando ? "Salvando..." : "Salvar kit da marca"}
            </button>
          </div>
        }
      />

      {/* Seletor de Marca — cada marca tem seu proprio kit de banner */}
      {marcas.length > 0 && (
        <section className="caixa p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-tinta-3" />
              <span className="text-xs font-bold uppercase tracking-wider text-tinta-2">
                Kit da marca
              </span>
            </div>
            <Link
              href="/marcas"
              className="inline-flex items-center gap-1 text-xs font-semibold text-fogo hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              Gerenciar / adicionar marca
            </Link>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {marcas.map((m) => {
              const selecionada = marcaAtiva?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => trocarMarca(m)}
                  className={`inline-flex items-center gap-2 rounded-[11px] border px-3.5 py-2 text-xs font-semibold transition ${
                    selecionada
                      ? "border-tinta bg-acao text-acao-texto shadow-sm"
                      : "border-linha-forte bg-fundo text-tinta hover:bg-rebaixo"
                  }`}
                >
                  <span>{m.nome}</span>
                  {m.principal && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        selecionada
                          ? "bg-white/20 text-acao-texto"
                          : "bg-fogo-suave text-fogo"
                      }`}
                    >
                      Principal
                    </span>
                  )}
                  {m.tem_kit_proprio && (
                    <span
                      title="Kit personalizado salvo"
                      className={`h-2 w-2 rounded-full ${
                        selecionada ? "bg-ok" : "bg-ok"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-[14px] border px-4 py-3 text-sm font-medium ${
            feedback.tipo === "ok"
              ? "border-ok/30 bg-ok-suave text-ok"
              : "border-erro/30 bg-erro-suave text-erro"
          }`}
        >
          {feedback.tipo === "ok" ? (
            <Check className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.texto}</span>
        </div>
      )}

      {/* Toggle principal: ativar/desativar nas postagens desta marca */}
      <section className="caixa flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span
            className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] text-white shadow-sm"
            style={{
              background: `linear-gradient(135deg, ${corInicioPreview}, ${corFimPreview})`,
            }}
          >
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-tinta">
              Aplicar banner nas postagens de {marcaAtiva?.nome || "suas ofertas"}
            </h2>
            <p className="mt-0.5 text-xs text-tinta-3">
              Quando ativo, ofertas com foto vinculadas a esta marca são enviadas com este banner 1080×1080 no WhatsApp, Telegram, Evolution API, Webhook e redes. Se desligado, vai a foto original do produto.
            </p>
          </div>
        </div>

        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2.5 self-start sm:self-center">
          <input
            type="checkbox"
            checked={config.ativo}
            onChange={(e) => mudar("ativo", e.target.checked)}
            className="h-5 w-5 accent-[var(--fogo)]"
          />
          <span className="text-xs font-bold text-tinta">
            {config.ativo ? "Ativo nesta marca" : "Desativado"}
          </span>
        </label>
      </section>

      {carregando ? (
        <div className="caixa p-6 text-sm text-tinta-3">Carregando personalização do banner...</div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          {/* CONTROLES DE PERSONALIZAÇÃO */}
          <div className="caixa divide-y divide-linha">
            {/* 1. Tema do Cabeçalho */}
            <div className="p-5">
              <h3 className="text-[13px] font-semibold text-tinta">Tema do cabeçalho</h3>
              <p className="mt-0.5 text-xs text-tinta-3">
                Mesmos temas da extensão Chrome, mais a opção de cores personalizadas para {marcaAtiva?.nome || "esta marca"}.
              </p>
              <div
                role="radiogroup"
                aria-label="Tema do banner"
                className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3"
              >
                {TEMAS_BANNER.map((t) => {
                  const ativo = config.tema === t.id;
                  const [c1, c2] =
                    t.id === "personalizado"
                      ? [config.cor_primaria, config.cor_secundaria]
                      : t.cores;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={ativo}
                      onClick={() => mudar("tema", t.id as TemaBanner)}
                      className={`flex flex-col gap-2 rounded-[14px] border p-3 text-left transition ${
                        ativo
                          ? "border-tinta bg-rebaixo ring-1 ring-tinta"
                          : "border-linha bg-fundo/50 hover:bg-rebaixo/70"
                      }`}
                    >
                      <span
                        className="block h-7 w-full rounded-[8px] shadow-inner"
                        style={{ background: `linear-gradient(90deg, ${c1}, ${c2})` }}
                      />
                      <span>
                        <span className="block text-xs font-bold text-tinta">{t.nome}</span>
                        <span className="block text-[11px] text-tinta-3">{t.descricao}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {config.tema === "personalizado" && (
                <div className="mt-4 grid gap-4 rounded-[14px] border border-linha bg-fundo p-4 sm:grid-cols-3">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-tinta-2">Cor inicial</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={config.cor_primaria}
                        onChange={(e) => mudar("cor_primaria", e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded-[8px] border border-linha-forte bg-superficie p-0.5"
                      />
                      <span className="num text-xs text-tinta-2">{config.cor_primaria}</span>
                    </div>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-tinta-2">Cor final</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={config.cor_secundaria}
                        onChange={(e) => mudar("cor_secundaria", e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded-[8px] border border-linha-forte bg-superficie p-0.5"
                      />
                      <span className="num text-xs text-tinta-2">{config.cor_secundaria}</span>
                    </div>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-tinta-2">Fundo do produto</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={config.cor_fundo}
                        onChange={(e) => mudar("cor_fundo", e.target.value)}
                        className="h-9 w-11 cursor-pointer rounded-[8px] border border-linha-forte bg-superficie p-0.5"
                      />
                      <span className="num text-xs text-tinta-2">{config.cor_fundo}</span>
                    </div>
                  </label>
                </div>
              )}
            </div>

            {/* 2. Selo / Logo à esquerda */}
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-[13px] font-semibold text-tinta">Selo no topo do banner</h3>
                  <p className="text-xs text-tinta-3">
                    Exibe a logo/nome de {marcaAtiva?.nome || "sua marca"} ou o selo colorido da loja parceira à esquerda.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={config.exibir_selo}
                    onChange={(e) => mudar("exibir_selo", e.target.checked)}
                    className="h-4 w-4 accent-[var(--fogo)]"
                  />
                  <span className="text-xs font-semibold text-tinta">Exibir</span>
                </label>
              </div>

              {config.exibir_selo && (
                <div className="space-y-4 rounded-[14px] border border-linha bg-fundo p-4">
                  <div>
                    <span className="block text-xs font-semibold text-tinta-2">Origem do selo</span>
                    <div
                      role="radiogroup"
                      aria-label="Origem do selo"
                      className="mt-2 inline-flex gap-1 rounded-[12px] bg-rebaixo p-1"
                    >
                      {(
                        [
                          ["marca", "Logotipo / nome da marca"],
                          ["loja", "Selo da loja parceira"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          role="radio"
                          aria-checked={config.origem_selo === id}
                          onClick={() => mudar("origem_selo", id)}
                          className={`rounded-[9px] px-3 py-2 text-xs font-semibold transition ${
                            config.origem_selo === id
                              ? "bg-superficie text-tinta shadow-sm"
                              : "text-tinta-3 hover:text-tinta"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {config.origem_selo === "marca" ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {logoEfetivo ? (
                            <span className="grid h-12 w-24 place-items-center rounded-[10px] border border-linha bg-superficie p-1.5">
                              <img
                                src={logoEfetivo}
                                alt="Logo do banner"
                                className="max-h-full max-w-full object-contain"
                              />
                            </span>
                          ) : (
                            <span className="grid h-12 w-12 place-items-center rounded-[10px] border border-dashed border-linha-forte bg-rebaixo text-tinta-3">
                              <ImagePlus className="h-5 w-5" />
                            </span>
                          )}
                          <div>
                            <p className="text-xs font-semibold text-tinta">
                              {config.logo_data_url
                                ? `Logo próprio de ${marcaAtiva?.nome || "esta marca"}`
                                : logoHerdado
                                  ? "Herdando logo da identidade principal"
                                  : "Sem logo (exibirá o nome em texto)"}
                            </p>
                            <p className="text-[11px] text-tinta-3">
                              PNG, JPG, WebP ou SVG (até 800 KB). Ideal com fundo transparente.
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo">
                            <ImagePlus className="h-3.5 w-3.5" />
                            <span>{config.logo_data_url ? "Trocar logo" : "Enviar logo"}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              onChange={(e) => escolherLogo(e.target.files?.[0])}
                              className="sr-only"
                            />
                          </label>
                          {config.logo_data_url && (
                            <button
                              type="button"
                              onClick={() => mudar("logo_data_url", "")}
                              className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-linha-forte px-2.5 text-xs font-semibold text-tinta-3 hover:text-erro"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Remover
                            </button>
                          )}
                        </div>
                      </div>

                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-tinta-2">
                          Texto da marca no topo (usado se não houver logo)
                        </span>
                        <input
                          type="text"
                          value={config.texto_marca}
                          onChange={(e) => mudar("texto_marca", e.target.value)}
                          placeholder={nomeMarcaPlaceholder}
                          maxLength={32}
                          className="campo w-full text-sm"
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="block space-y-1">
                        <span className="text-xs font-semibold text-tinta-2">
                          Testar selo de loja na prévia
                        </span>
                        <select
                          value={lojaDemo}
                          onChange={(e) => setLojaDemo(e.target.value)}
                          className="campo w-full text-sm"
                        >
                          {LOJAS_PREVIA.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <p className="text-[11px] text-tinta-3">
                        No disparo real, a loja parceira é detectada automaticamente a partir de cada oferta.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. Arroba e Etiqueta de desconto */}
            <div className="grid gap-5 p-5 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-tinta">@ no cabeçalho</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={config.exibir_arroba}
                      onChange={(e) => mudar("exibir_arroba", e.target.checked)}
                      className="h-4 w-4 accent-[var(--fogo)]"
                    />
                    <span className="text-xs text-tinta-2">Exibir</span>
                  </label>
                </div>
                <input
                  type="text"
                  value={config.arroba}
                  onChange={(e) => mudar("arroba", e.target.value)}
                  disabled={!config.exibir_arroba}
                  placeholder={arrobaPlaceholder}
                  maxLength={35}
                  className="campo w-full font-mono text-sm disabled:opacity-50"
                />
                <p className="text-[11px] text-tinta-3">
                  {ehMarcaPrincipal
                    ? `Deixe vazio para usar o @ da identidade (${identidade.arroba_marca || "@pegaoferta"}).`
                    : `Informe o @ específico de ${marcaAtiva?.nome || "esta marca"} (não herda o @ da marca principal).`}
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-tinta">Selo de desconto</span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={config.exibir_desconto}
                      onChange={(e) => mudar("exibir_desconto", e.target.checked)}
                      className="h-4 w-4 accent-[var(--fogo)]"
                    />
                    <span className="text-xs text-tinta-2">Exibir</span>
                  </label>
                </div>
                <p className="text-xs leading-relaxed text-tinta-3">
                  Mostra uma etiqueta <strong className="text-tinta">-XX% OFF</strong> no canto superior direito da área do produto quando a oferta tiver desconto.
                </p>
              </div>
            </div>

            {/* Rodapé de salvar */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <span className="text-xs text-tinta-3">
                {alterado
                  ? `Você tem alterações não salvas em ${marcaAtiva?.nome || "esta marca"}.`
                  : `Tudo salvo para ${marcaAtiva?.nome || "esta marca"}.`}
              </span>
              <div className="flex items-center gap-2">
                {alterado && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfig(salvoConfig);
                      setFeedback(null);
                    }}
                    className="inline-flex h-9 items-center rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo"
                  >
                    Desfazer
                  </button>
                )}
                <button
                  type="button"
                  onClick={salvar}
                  disabled={salvando || !alterado}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {salvando ? "Salvando..." : "Salvar kit da marca"}
                </button>
              </div>
            </div>
          </div>

          {/* PRÉVIA AO VIVO 1080×1080 */}
          <aside className="space-y-3 lg:sticky lg:top-6 lg:self-start">
            <div className="caixa overflow-hidden p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-tinta-2">
                    Prévia · {marcaAtiva?.nome || "Banner"} (1080×1080)
                  </h3>
                  {exemploAtual && (
                    <p className="mt-0.5 max-w-[240px] truncate text-[11px] text-tinta-3">
                      {exemploAtual.titulo}
                    </p>
                  )}
                </div>
                {exemplos.length > 1 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Oferta anterior"
                      onClick={() =>
                        setIndice((i) => (i - 1 + exemplos.length) % exemplos.length)
                      }
                      className="grid h-7 w-7 place-items-center rounded-[8px] border border-linha bg-fundo text-tinta-2 hover:text-tinta"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Próxima oferta"
                      onClick={() => setIndice((i) => (i + 1) % exemplos.length)}
                      className="grid h-7 w-7 place-items-center rounded-[8px] border border-linha bg-fundo text-tinta-2 hover:text-tinta"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="relative aspect-square w-full overflow-hidden rounded-[14px] border border-linha bg-rebaixo">
                {previaUrl ? (
                  <img
                    src={previaUrl}
                    alt="Prévia do banner de postagem 1080×1080"
                    className={`h-full w-full object-contain transition-opacity ${
                      gerandoPrevia ? "opacity-60" : "opacity-100"
                    }`}
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center text-xs text-tinta-3">
                    Gerando prévia...
                  </div>
                )}
                {gerandoPrevia && (
                  <span className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-tinta/85 px-2.5 py-1 text-[11px] font-semibold text-white">
                    <RefreshCw className="h-3 w-3 animate-spin" />
                    Atualizando
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-[11px] text-tinta-3">
                  Formato JPEG · 1080×1080 px
                </span>
                <button
                  type="button"
                  onClick={baixarPrevia}
                  disabled={!previaUrl}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar prévia
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
