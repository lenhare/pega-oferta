"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { Gaveta } from "@/components/ui/gaveta";
import { FONTES_GERAIS, NICHOS } from "@/lib/nichos";

const COR_NICHO: Record<string, string> = {
  tech: "#1E293B", celulares: "#0284C7", games: "#4F46E5", casa: "#B45309", beleza: "#DB2777",
  moda: "#7C3AED", fitness: "#15803D", bebes: "#0EA5E9", pet: "#A16207", mercado: "#DC2626",
  ferramentas: "#475569", auto: "#334155", livros: "#9333EA", viagem: "#0F766E",
};

interface FonteCatalogo {
  sigla: string;
  cor: string;
  nome: string;
  url: string;
  categoria: string;
  nicho: string;
  descricao: string;
}

// Catalogo gratuito BR: apenas fontes testadas e funcionais (ofertas + cupons)
const FONTES_GRATUITAS_BR: FonteCatalogo[] = [
  {
    sigla: "%",
    cor: "#B45309",
    nome: "Promobit · Central de Cupons",
    url: "https://www.promobit.com.br/cupons/",
    categoria: "Radar de Cupons",
    nicho: "geral",
    descricao: "Alimenta o Radar de Cupons com códigos ativos do dia prontos pra gerar arte com a logo oficial.",
  },
  ...FONTES_GERAIS.map((f) => ({
    sigla: "PC",
    cor: "#E11D48",
    nome: f.nome,
    url: f.url,
    categoria: "Ofertas gerais",
    nicho: "geral",
    descricao: "Ofertas de todos os nichos com link direto da loja (Amazon, Shopee, AliExpress), trocado pela sua tag.",
  })),
  ...NICHOS.flatMap((n) =>
    n.fontes.map((f) => ({
      sigla: n.nome.slice(0, 2).toUpperCase(),
      cor: COR_NICHO[n.id] || "#334155",
      nome: f.nome,
      url: f.url,
      categoria: n.nome,
      nicho: n.id,
      descricao: `Ofertas de ${f.nome} com link oficial da loja e a sua tag de afiliado.`,
    }))
  ),
];
function normalizarUrl(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

function ehUrlTelegram(url: string): boolean {
  return /^(https?:\/\/)?(www\.)?(t|telegram)\.me\//i.test((url || "").trim());
}

function ehUrlAwin(url: string): boolean {
  return /api\.awin\.com\/publisher\//i.test((url || "").trim());
}

function ehUrlShopeeApi(url: string): boolean {
  return /open-api\.affiliate\.shopee\.com\.br\/graphql/i.test((url || "").trim());
}

function ehUrlAmazonCreators(url: string): boolean {
  return /creatorsapi\.amazon\/catalog\//i.test((url || "").trim());
}

function ehUrlAliExpressApi(url: string): boolean {
  return /api-sg\.aliexpress\.com\/sync/i.test((url || "").trim());
}

const URLS_CATALOGO = new Set(FONTES_GRATUITAS_BR.map((f) => normalizarUrl(f.url)));
import {
  AlertTriangle,
  Bot,
  Check,
  Chrome,
  Download,
  ExternalLink,
  KeyRound,
  Plus,
  PowerOff,
  Radio,
  RefreshCw,
  Rss,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  TrendingDown,
  Users,
} from "lucide-react";

interface Fonte {
  id: string;
  nome: string;
  tipo: string;
  url: string;
  ativa: number;
  total_coletadas: number;
  ultima_coleta: string | null;
  ultima_tentativa?: string | null;
  ultimo_erro?: string;
}

interface GrupoWa {
  jid: string;
  nome: string;
  participantes: number;
  espelhando: boolean;
  souAdmin?: boolean;
}

interface CanalWa {
  jid: string;
  nome: string;
  seguidores: number;
  invite: string;
  espelhando: boolean;
}

interface CanalTelegramPublico {
  id: string;
  nome: string;
  canal: string;
  url: string;
  nicho?: string;
  ativa: boolean;
  total_coletadas: number;
  ultima_coleta: string | null;
}

interface StatusBotTelegram {
  configurado: boolean;
  username: string | null;
  nome: string | null;
  fonte_token: "dedicado" | "conexao" | null;
  erro: string | null;
}

interface GrupoBotTelegram {
  chat_id: string;
  titulo: string;
  tipo: "group" | "supergroup" | "channel";
  username: string;
  nicho?: string;
  espelhando: number;
  total_coletadas: number;
  ultimo_visto: string;
}

interface ConexaoTelegramDisponivel {
  id: string;
  nome: string;
  ultimo_status: string;
}

function IlustracaoRato() {
  return (
    <svg viewBox="0 0 96 96" className="h-20 w-20 shrink-0" fill="none" aria-hidden="true">
      <circle cx="28" cy="28" r="14" fill="#F06526" opacity="0.22" />
      <circle cx="28" cy="28" r="9" fill="#F06526" />
      <circle cx="68" cy="28" r="14" fill="#F06526" opacity="0.22" />
      <circle cx="68" cy="28" r="9" fill="#F06526" />
      <path d="M22 48C22 33 34 24 48 24C62 24 74 33 74 48C74 64 60 76 48 76C36 76 22 64 22 48Z" fill="#181B22" />
      <circle cx="38" cy="47" r="4.5" fill="#FFFFFF" />
      <circle cx="58" cy="47" r="4.5" fill="#FFFFFF" />
      <circle cx="39" cy="47" r="2" fill="#111318" />
      <circle cx="59" cy="47" r="2" fill="#111318" />
      <ellipse cx="48" cy="61" rx="6" ry="4.5" fill="#F06526" />
      <path d="M16 56L32 58M15 63L32 62M80 56L64 58M81 63L64 62" stroke="#9CA3AF" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function IlustracaoGuerreiro() {
  return (
    <svg viewBox="0 0 96 96" className="h-20 w-20 shrink-0" fill="none" aria-hidden="true">
      <path d="M48 12L78 24V48C78 66 64 79 48 85C32 79 18 66 18 48V24L48 12Z" fill="#16A34A" opacity="0.16" stroke="#16A34A" strokeWidth="3.5" />
      <path d="M36 42C36 33 41 28 48 28C55 28 60 33 60 42V55L48 63L36 55V42Z" fill="#181B22" />
      <path d="M48 20V34" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" />
      <path d="M39 45H57" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
      <path d="M48 45V56" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export default function FontesPage() {
  const [modoOperacao, setModoOperacao] = useState<"rataria" | "oficial">("rataria");
  const [fontes, setFontes] = useState<Fonte[]>([]);
  const [waEstado, setWaEstado] = useState<string>("desconectado");
  const [waNumero, setWaNumero] = useState<string | null>(null);
  const [grupos, setGrupos] = useState<GrupoWa[]>([]);
  const [canaisWa, setCanaisWa] = useState<CanalWa[]>([]);
  const [abaWa, setAbaWa] = useState<"grupos" | "canais">("grupos");
  const [waCanalInput, setWaCanalInput] = useState("");
  const [waCanalNomeInput, setWaCanalNomeInput] = useState("");
  const [waCanalErro, setWaCanalErro] = useState<string | null>(null);
  const [salvandoCanalWa, setSalvandoCanalWa] = useState(false);
  const [espelhados, setEspelhados] = useState<string[]>([]);
  const [buscaGrupo, setBuscaGrupo] = useState("");
  const [salvandoEspelho, setSalvandoEspelho] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  // Gavetas
  const [gavetaGrupos, setGavetaGrupos] = useState(false);
  const [gavetaTelegram, setGavetaTelegram] = useState(false);
  const [abaTelegram, setAbaTelegram] = useState<"publicos" | "bot">("publicos");
  const [gavetaAwin, setGavetaAwin] = useState(false);
  const [gavetaRss, setGavetaRss] = useState(false);
  const [gavetaExtensao, setGavetaExtensao] = useState(false);

  // Espelhamento Telegram (canais publicos + Bot API)
  const [tgCanaisPublicos, setTgCanaisPublicos] = useState<CanalTelegramPublico[]>([]);
  const [tgBot, setTgBot] = useState<StatusBotTelegram>({
    configurado: false,
    username: null,
    nome: null,
    fonte_token: null,
    erro: null,
  });
  const [tgGruposBot, setTgGruposBot] = useState<GrupoBotTelegram[]>([]);
  const [tgConexoesDisponiveis, setTgConexoesDisponiveis] = useState<ConexaoTelegramDisponivel[]>([]);
  const [tgCanalInput, setTgCanalInput] = useState("");
  const [tgCanalNomeInput, setTgCanalNomeInput] = useState("");
  const [tgCanalNichoInput, setTgCanalNichoInput] = useState("");
  const [tgBotTokenInput, setTgBotTokenInput] = useState("");
  const [tgEditandoBot, setTgEditandoBot] = useState(false);
  const [tgChatIdInput, setTgChatIdInput] = useState("");
  const [tgBotNichoInput, setTgBotNichoInput] = useState("");
  const [tgBuscaBot, setTgBuscaBot] = useState("");
  const [tgCarregando, setTgCarregando] = useState(false);
  const [tgErro, setTgErro] = useState<string | null>(null);
  const [abaBiblioteca, setAbaBiblioteca] = useState<"gratuitas" | "apis" | "ferramentas">("gratuitas");
  const [ativandoLote, setAtivandoLote] = useState(false);
  const [desativandoLote, setDesativandoLote] = useState(false);
  const [alternandoFonte, setAlternandoFonte] = useState<string | null>(null);
  const [terceirosLiberadas, setTerceirosLiberadas] = useState<boolean | null>(null);
  const [cienteTerceiros, setCienteTerceiros] = useState(false);
  const [salvandoTerceiros, setSalvandoTerceiros] = useState(false);
  const [nichoCatalogo, setNichoCatalogo] = useState<string>("todos");

  // Config Awin direto na interface (zero .env!)
  const [awinPublisherId, setAwinPublisherId] = useState("");
  const [awinToken, setAwinToken] = useState("");
  const [awinConectada, setAwinConectada] = useState(false);
  const [salvandoAwin, setSalvandoAwin] = useState(false);
  const [shopeeApiConectada, setShopeeApiConectada] = useState(false);
  const [amazonCreatorsConectada, setAmazonCreatorsConectada] = useState(false);
  const [aliexpressApiConectada, setAliexpressApiConectada] = useState(false);

  // Gaveta de filtros das APIs oficiais (palavras-chave, desconto min, comissao min)
  const [gavetaFiltrosApi, setGavetaFiltrosApi] = useState<{
    id: string;
    nome: string;
    baseUrl: string;
    fonteNome: string;
    fonteId?: string;
    suportaComissao: boolean;
  } | null>(null);
  const [filtroKeywords, setFiltroKeywords] = useState("");
  const [filtroMinDiscount, setFiltroMinDiscount] = useState("15");
  const [filtroMinCommission, setFiltroMinCommission] = useState("");
  const [salvandoFiltrosApi, setSalvandoFiltrosApi] = useState(false);

  // Novo feed RSS
  const [rssNome, setRssNome] = useState("");
  const [rssUrl, setRssUrl] = useState("");

  const fonteAwin = fontes.find((f) => ehUrlAwin(f.url));
  const awinAtiva = awinConectada && Boolean(fonteAwin && fonteAwin.ativa === 1);
  const fonteShopeeApi = fontes.find((f) => ehUrlShopeeApi(f.url));
  const shopeeApiAtiva = shopeeApiConectada && Boolean(fonteShopeeApi && fonteShopeeApi.ativa === 1);
  const fonteAmazonCreators = fontes.find((f) => ehUrlAmazonCreators(f.url));
  const amazonCreatorsAtiva =
    amazonCreatorsConectada && Boolean(fonteAmazonCreators && fonteAmazonCreators.ativa === 1);
  const fonteAliExpressApi = fontes.find((f) => ehUrlAliExpressApi(f.url));
  const aliexpressApiAtiva =
    aliexpressApiConectada && Boolean(fonteAliExpressApi && fonteAliExpressApi.ativa === 1);

  const APIS_OFICIAIS = [
    {
      id: "awin",
      nome: "Awin Promotions API",
      logo: "/logos/magalu.png",
      lojas: "Magalu, KaBuM, Nike, Netshoes, Casas Bahia",
      status: awinAtiva ? "Coletando ✓" : awinConectada ? "Pronta p/ ativar" : "Configura aqui",
      conectada: awinAtiva,
      endpoint: "https://api.awin.com/publisher/{publisherId}/promotions",
      docUrl: "https://wiki.awin.com/index.php/API_get_promotions",
      docLabel: "Documentação Awin API",
      descricao:
        "Puxa ofertas e cupons oficiais direto da Awin (programas aprovados) com OAuth2 Bearer Token.",
      acao: "awin" as const,
      fonteExistente: fonteAwin,
      fonteNome: "Awin · Promoções & Cupons Oficiais",
      fonteUrl: awinPublisherId ? `https://api.awin.com/publisher/${awinPublisherId}/promotions` : "",
      credencialOk: awinConectada,
    },
    {
      id: "shopee",
      nome: "Shopee Affiliate Open API",
      logo: "/logos/shopee.svg",
      lojas: "Shopee Brasil (Ofertas + Comissões Extra)",
      status: shopeeApiAtiva
        ? "Coletando ✓"
        : shopeeApiConectada
          ? "Pronta p/ ativar"
          : "Configurar em Marcas",
      conectada: shopeeApiAtiva,
      endpoint: "https://open-api.affiliate.shopee.com.br/graphql",
      docUrl: "https://affiliate.shopee.com.br/",
      docLabel: "Portal Shopee Open API",
      descricao:
        "GraphQL oficial (productOfferV2) com AppID e Secret. Coleta ofertas com link curto s.shopee.com.br.",
      acao: "coletor" as const,
      fonteExistente: fonteShopeeApi,
      fonteNome: "Shopee · Affiliate Open API",
      fonteUrl: "https://open-api.affiliate.shopee.com.br/graphql",
      credencialOk: shopeeApiConectada,
    },
    {
      id: "amazon",
      nome: "Amazon Creators API (Associados)",
      logo: "/logos/amazon.svg",
      lojas: "Amazon Brasil (Preços, Ofertas e ASINs)",
      status: amazonCreatorsAtiva
        ? "Coletando ✓"
        : amazonCreatorsConectada
          ? "Pronta p/ ativar"
          : "Configurar em Marcas",
      conectada: amazonCreatorsAtiva,
      endpoint: "https://creatorsapi.amazon/catalog/v1/getItems",
      docUrl: "https://associados.amazon.com.br/creatorsapi/docs/en-us/get-started/using-curl",
      docLabel: "Documentação Creators API",
      descricao:
        "Sucessora oficial da PA-API 5.0 com OAuth 2.0 (LwA, scope creatorsapi::default) e Catalog API (offersV2.listings.price).",
      acao: "coletor" as const,
      fonteExistente: fonteAmazonCreators,
      fonteNome: "Amazon · Creators API (Ofertas)",
      fonteUrl: "https://creatorsapi.amazon/catalog/v1/searchItems?q=oferta",
      credencialOk: amazonCreatorsConectada,
    },
    {
      id: "mercadolivre",
      nome: "Mercado Livre Afiliados & API",
      logo: "/logos/mercadolivre-oficial.png",
      lojas: "Mercado Livre Brasil (Metadados & Catálogo)",
      status: "Metadados / Docs",
      conectada: false,
      endpoint: "https://api.mercadolibre.com/items/{itemId}",
      docUrl: "https://developers.mercadolivre.com.br/pt_br/api-docs-pt-br",
      docLabel: "Docs Mercado Livre Developers",
      descricao:
        "Enriquece título, preço e foto de links do MLB com OAuth2 (a busca pública /search retorna 403 para apps padrão).",
      acao: "link" as const,
      fonteExistente: undefined,
      fonteNome: "",
      fonteUrl: "",
      credencialOk: false,
    },
    {
      id: "aliexpress",
      nome: "AliExpress Affiliate API",
      logo: "/logos/aliexpress.svg",
      lojas: "AliExpress Brasil (Produtos Quentes em BRL)",
      status: aliexpressApiAtiva
        ? "Coletando ✓"
        : aliexpressApiConectada
          ? "Pronta p/ ativar"
          : "Configurar em Marcas",
      conectada: aliexpressApiAtiva,
      endpoint: "https://api-sg.aliexpress.com/sync?method=aliexpress.affiliate.product.query",
      docUrl: "https://openservice.aliexpress.com/",
      docLabel: "Portal AliExpress Open Platform",
      descricao:
        "Coleta produtos em alta em BRL via product.query com link oficial s.click.aliexpress.com, filtro de desconto e comissão.",
      acao: "coletor" as const,
      fonteExistente: fonteAliExpressApi,
      fonteNome: "AliExpress · Affiliate Open API",
      fonteUrl: "https://api-sg.aliexpress.com/sync?q=fone+bluetooth,ssd,smartwatch,carregador&min_discount=15",
      credencialOk: aliexpressApiConectada,
    },
  ];

  const carregar = useCallback(async () => {
    const [resF, resWa, resTg, resCfg, resTermos, resIntegracoes, resShopee, resMarcas] = await Promise.all([
      fetch("/api/fontes"),
      fetch("/api/whatsapp/baileys").catch(() => null),
      fetch("/api/telegram/espelho").catch(() => null),
      fetch("/api/config").catch(() => null),
      fetch("/api/termos").catch(() => null),
      fetch("/api/afiliados/integracoes").catch(() => null),
      fetch("/api/afiliados/shopee").catch(() => null),
      fetch("/api/marcas").catch(() => null),
    ]);
    if (resTermos && resTermos.ok) {
      const dt = (await resTermos.json()) as { fontes_terceiros?: boolean };
      setTerceirosLiberadas(Boolean(dt.fontes_terceiros));
    }
    const df = (await resF.json()) as { fontes: Fonte[] };
    setFontes(df.fontes || []);

    let marcaPrincipalId: string | undefined;
    if (resMarcas && resMarcas.ok) {
      const dm = (await resMarcas.json()) as { marcas?: Array<{ id: string; awin_id?: string }> };
      const primeira = dm.marcas?.[0];
      marcaPrincipalId = primeira?.id;
      if (primeira?.awin_id) {
        setAwinPublisherId((prev) => prev || primeira.awin_id || "");
      }
    }

    const resIntMarca =
      marcaPrincipalId
        ? await fetch(`/api/afiliados/integracoes?marca_id=${encodeURIComponent(marcaPrincipalId)}`).catch(() => null)
        : resIntegracoes;
    if (resIntMarca && resIntMarca.ok) {
      const di = (await resIntMarca.json()) as {
        awin?: { configurado?: boolean };
        amazon?: { creators_api?: { configurado?: boolean } };
        aliexpress?: { configurado?: boolean };
      };
      if (di.awin?.configurado) setAwinConectada(true);
      setAmazonCreatorsConectada(Boolean(di.amazon?.creators_api?.configurado));
      setAliexpressApiConectada(Boolean(di.aliexpress?.configurado));
    }

    const resShpMarca =
      marcaPrincipalId
        ? await fetch(`/api/afiliados/shopee?marca_id=${encodeURIComponent(marcaPrincipalId)}`).catch(() => null)
        : resShopee;
    if (resShpMarca && resShpMarca.ok) {
      const ds = (await resShpMarca.json()) as { configurado?: boolean };
      setShopeeApiConectada(Boolean(ds.configurado));
    }

    if (resWa && resWa.ok) {
      const dw = (await resWa.json()) as {
        estado?: string;
        numero?: string | null;
        grupos?: GrupoWa[];
        canais?: CanalWa[];
        grupos_espelhados?: string[];
      };
      setWaEstado(dw.estado || "desconectado");
      setWaNumero(dw.numero || null);
      setGrupos(dw.grupos || []);
      setCanaisWa(dw.canais || []);
      setEspelhados(dw.grupos_espelhados || []);
    }

    if (resTg && resTg.ok) {
      const dtg = (await resTg.json()) as {
        canais_publicos?: CanalTelegramPublico[];
        bot?: StatusBotTelegram;
        grupos_bot?: GrupoBotTelegram[];
        conexoes_telegram?: ConexaoTelegramDisponivel[];
      };
      setTgCanaisPublicos(dtg.canais_publicos || []);
      if (dtg.bot) setTgBot(dtg.bot);
      setTgGruposBot(dtg.grupos_bot || []);
      setTgConexoesDisponiveis(dtg.conexoes_telegram || []);
    }

    if (resCfg && resCfg.ok) {
      const dc = (await resCfg.json()) as {
        config?: { awin_api_token?: string; modo_operacao?: "rataria" | "oficial" };
      };
      if (dc.config?.awin_api_token) {
        setAwinToken(dc.config.awin_api_token);
        setAwinConectada(true);
      }
      if (dc.config?.modo_operacao === "oficial" || dc.config?.modo_operacao === "rataria") {
        setModoOperacao(dc.config.modo_operacao);
      }
    }
  }, []);

  async function alternarModoOperacao(modo: "rataria" | "oficial") {
    setModoOperacao(modo);
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ modo_operacao: modo }),
      });
    } catch {
      /* mantem selecao na tela mesmo se houver falha momentanea */
    }
  }

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function definirTerceiros(liberar: boolean) {
    setSalvandoTerceiros(true);
    try {
      const res = await fetch("/api/termos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "fontes_terceiros", liberar, ciente: liberar ? cienteTerceiros : undefined }),
      });
      const d = (await res.json().catch(() => ({}))) as { fontes_terceiros?: boolean; erro?: string };
      if (res.ok) {
        setTerceirosLiberadas(Boolean(d.fontes_terceiros));
        setCienteTerceiros(false);
        setAviso(liberar ? "Fontes de sites de terceiros ligadas." : "Fontes de sites de terceiros desligadas.");
      } else {
        setAviso(d.erro || "Não foi possível salvar.");
      }
    } finally {
      setSalvandoTerceiros(false);
    }
  }

  async function alternarGrupoEspelho(jid: string) {
    const proximo = espelhados.includes(jid)
      ? espelhados.filter((x) => x !== jid)
      : [...espelhados, jid];
    setEspelhados(proximo);
    setSalvandoEspelho(true);
    try {
      const res = await fetch("/api/whatsapp/baileys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "espelho", grupos: proximo }),
      });
      const d = (await res.json().catch(() => ({}))) as { importadas_historico?: number };
      setAviso(
        proximo.includes(jid)
          ? `Grupo espelhado ativado${
              d.importadas_historico ? ` (${d.importadas_historico} msg(s) recentes importadas)` : ""
            }!`
          : "Espelhamento removido do grupo."
      );
    } finally {
      setSalvandoEspelho(false);
    }
  }

  async function ativarFonteCatalogo(nome: string, url: string) {
    const chave = normalizarUrl(url);
    const existente = fontes.find((f) => normalizarUrl(f.url) === chave);
    setAlternandoFonte(chave);
    try {
      if (!existente) {
        await fetch("/api/fontes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nome, tipo: "rss", url, intervalo_min: 5 }),
        });
      } else if (existente.ativa !== 1) {
        await fetch(`/api/fontes/${existente.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ativa: true }),
        });
      }
      setAviso(`Fonte "${nome}" ativa! As ofertas dela chegam em Ofertas em até 20s.`);
      await carregar();
    } finally {
      setAlternandoFonte(null);
    }
  }

  async function alternarFonte(id: string, ativa: boolean, nome: string, chaveControle?: string) {
    setAlternandoFonte(chaveControle || id);
    try {
      await fetch(`/api/fontes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativa }),
      });
      setAviso(
        ativa
          ? `Fonte "${nome}" reativada! As ofertas dela voltam a chegar em Ofertas.`
          : `Fonte "${nome}" desativada. Ela não vai mais coletar ofertas até ser reativada.`
      );
      await carregar();
    } finally {
      setAlternandoFonte(null);
    }
  }

  async function removerFonte(id: string, nome: string) {
    setAlternandoFonte(id);
    try {
      await fetch(`/api/fontes/${id}`, { method: "DELETE" });
      setAviso(`Fonte "${nome}" removida da biblioteca.`);
      await carregar();
    } finally {
      setAlternandoFonte(null);
    }
  }

  async function ativarTodasGratuitas() {
    setAtivandoLote(true);
    try {
      let ativadas = 0;
      for (const item of FONTES_GRATUITAS_BR) {
        const chave = normalizarUrl(item.url);
        const existente = fontes.find((f) => normalizarUrl(f.url) === chave);
        if (!existente) {
          await fetch("/api/fontes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome: item.nome, tipo: "rss", url: item.url, intervalo_min: 5 }),
          });
          ativadas++;
        } else if (existente.ativa !== 1) {
          await fetch(`/api/fontes/${existente.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ativa: true }),
          });
          ativadas++;
        }
      }
      setAviso(
        ativadas > 0
          ? `${ativadas} fonte(s) gratuita(s) ativada(s)! As ofertas chegam em Ofertas em até 20s.`
          : "Todas as fontes gratuitas do catálogo já estão ativas."
      );
      await carregar();
    } finally {
      setAtivandoLote(false);
    }
  }

  async function desativarTodasGratuitas() {
    const ativasCatalogo = fontes.filter(
      (f) => f.ativa === 1 && URLS_CATALOGO.has(normalizarUrl(f.url))
    );
    if (ativasCatalogo.length === 0) return;
    setDesativandoLote(true);
    try {
      await Promise.all(
        ativasCatalogo.map((f) =>
          fetch(`/api/fontes/${f.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ativa: false }),
          })
        )
      );
      setAviso(`${ativasCatalogo.length} fonte(s) gratuita(s) desativada(s).`);
      await carregar();
    } finally {
      setDesativandoLote(false);
    }
  }

  function abrirFiltrosApi(api: (typeof APIS_OFICIAIS)[number]) {
    const urlAtual = api.fonteExistente?.url || api.fonteUrl;
    let baseUrl = api.fonteUrl.split("?")[0];
    let q = "";
    let minDisc = "";
    let minComm = "";
    try {
      const u = new URL(urlAtual);
      baseUrl = `${u.origin}${u.pathname}`;
      q = u.searchParams.get("q") || u.searchParams.get("keywords") || "";
      minDisc = u.searchParams.get("min_discount") || "";
      minComm = u.searchParams.get("min_commission") || "";
    } catch {
      /* usa padrao */
    }
    setFiltroKeywords(q);
    setFiltroMinDiscount(minDisc);
    setFiltroMinCommission(minComm);
    setGavetaFiltrosApi({
      id: api.id,
      nome: api.nome,
      baseUrl,
      fonteNome: api.fonteNome,
      fonteId: api.fonteExistente?.id,
      suportaComissao: api.id === "shopee" || api.id === "aliexpress",
    });
  }

  async function salvarFiltrosApi(e: React.FormEvent) {
    e.preventDefault();
    if (!gavetaFiltrosApi) return;
    setSalvandoFiltrosApi(true);
    try {
      const u = new URL(gavetaFiltrosApi.baseUrl);
      if (filtroKeywords.trim()) u.searchParams.set("q", filtroKeywords.trim());
      if (filtroMinDiscount.trim() && Number(filtroMinDiscount) > 0) {
        u.searchParams.set("min_discount", String(Math.round(Number(filtroMinDiscount))));
      }
      if (gavetaFiltrosApi.suportaComissao && filtroMinCommission.trim() && Number(filtroMinCommission) > 0) {
        u.searchParams.set("min_commission", String(Number(filtroMinCommission)));
      }
      const novaUrl = u.toString();
      if (gavetaFiltrosApi.fonteId) {
        await fetch(`/api/fontes/${gavetaFiltrosApi.fonteId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: novaUrl, ativa: true }),
        });
      } else {
        await fetch("/api/fontes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nome: gavetaFiltrosApi.fonteNome,
            tipo: "rss",
            url: novaUrl,
            intervalo_min: 15,
          }),
        });
      }
      setGavetaFiltrosApi(null);
      setAviso(`Filtros de ${gavetaFiltrosApi.nome} salvos e coleta ativada!`);
      await carregar();
    } finally {
      setSalvandoFiltrosApi(false);
    }
  }

  async function salvarAwin(e: React.FormEvent) {
    e.preventDefault();
    if (!awinPublisherId.trim() || !awinToken.trim()) return;
    setSalvandoAwin(true);
    try {
      await fetch("/api/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ awin_api_token: awinToken.trim() }),
      });
      const url = `https://api.awin.com/publisher/${awinPublisherId.trim()}/promotions`;
      const existente = fontes.find((f) => ehUrlAwin(f.url));
      if (!existente) {
        await fetch("/api/fontes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            nome: "Awin · Promoções & Cupons Oficiais",
            tipo: "rss",
            url,
            intervalo_min: 15,
          }),
        });
      } else {
        await fetch(`/api/fontes/${existente.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, ativa: true }),
        });
      }
      setAwinConectada(true);
      setGavetaAwin(false);
      setAviso("Awin API conectada direto no painel — clique em Importar agora!");
      await carregar();
    } finally {
      setSalvandoAwin(false);
    }
  }

  /** "@canal" vira o link do canal; o resto vai como foi digitado (com https:// se faltar). */
  function urlDaFonte(valor: string) {
    const v = valor.trim();
    if (/^@[A-Za-z][A-Za-z0-9_]{3,31}$/.test(v)) return `https://t.me/${v.slice(1)}`;
    return /^https?:\/\//i.test(v) ? v : `https://${v}`;
  }

  async function adicionarRss(e: React.FormEvent) {
    e.preventDefault();
    if (!rssNome.trim() || !rssUrl.trim()) return;
    await fetch("/api/fontes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: rssNome.trim(), tipo: "rss", url: urlDaFonte(rssUrl), intervalo_min: 15 }),
    });
    setRssNome("");
    setRssUrl("");
    setGavetaRss(false);
    setAviso("Feed adicionado à biblioteca.");
    await carregar();
  }

  async function adicionarCanalTelegramPublico(e: React.FormEvent) {
    e.preventDefault();
    if (!tgCanalInput.trim()) return;
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "adicionar_publico",
          canal: tgCanalInput.trim(),
          nome: tgCanalNomeInput.trim() || undefined,
          nicho: tgCanalNichoInput || undefined,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        erro?: string;
        novas?: number;
        canais_publicos?: CanalTelegramPublico[];
      };
      if (!res.ok || !d.ok) {
        setTgErro(d.erro || "Não foi possível adicionar o canal.");
        return;
      }
      if (d.canais_publicos) setTgCanaisPublicos(d.canais_publicos);
      setTgCanalInput("");
      setTgCanalNomeInput("");
      setTgCanalNichoInput("");
      setAviso(
        `Canal público do Telegram espelhado${d.novas ? ` (${d.novas} oferta(s) recente(s) importada(s))` : ""}!`
      );
      await carregar();
    } finally {
      setTgCarregando(false);
    }
  }

  async function alternarCanalTelegramPublico(id: string, ativa: boolean) {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "alternar_publico", id, ativa }),
      });
      const d = (await res.json().catch(() => ({}))) as { canais_publicos?: CanalTelegramPublico[] };
      if (d.canais_publicos) setTgCanaisPublicos(d.canais_publicos);
      setAviso(ativa ? "Espelhamento do canal do Telegram ativado!" : "Espelhamento do canal pausado.");
    } finally {
      setTgCarregando(false);
    }
  }

  async function atualizarNichoCanalPublico(id: string, nicho: string) {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "atualizar_nicho_publico", id, nicho }),
      });
      const d = (await res.json().catch(() => ({}))) as { canais_publicos?: CanalTelegramPublico[] };
      if (d.canais_publicos) setTgCanaisPublicos(d.canais_publicos);
      const nomeNicho = NICHOS.find((n) => n.id === nicho)?.nome;
      setAviso(
        nomeNicho
          ? `Categoria "${nomeNicho}" aplicada ao canal (e às ofertas já coletadas).`
          : "Categoria do canal voltou para detecção automática."
      );
    } finally {
      setTgCarregando(false);
    }
  }

  async function atualizarNichoGrupoBot(chatId: string, nicho: string) {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "atualizar_nicho_grupo_bot", chat_id: chatId, nicho }),
      });
      const d = (await res.json().catch(() => ({}))) as { grupos_bot?: GrupoBotTelegram[] };
      if (d.grupos_bot) setTgGruposBot(d.grupos_bot);
      const nomeNicho = NICHOS.find((n) => n.id === nicho)?.nome;
      setAviso(
        nomeNicho
          ? `Categoria "${nomeNicho}" aplicada ao grupo/canal do Telegram.`
          : "Categoria do grupo/canal voltou para detecção automática."
      );
    } finally {
      setTgCarregando(false);
    }
  }

  async function adicionarCanalWa(e: React.FormEvent) {
    e.preventDefault();
    if (!waCanalInput.trim()) return;
    setSalvandoCanalWa(true);
    setWaCanalErro(null);
    try {
      const res = await fetch("/api/whatsapp/baileys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "adicionar_canal",
          canal: waCanalInput.trim(),
          nome: waCanalNomeInput.trim() || undefined,
          espelhar: true,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        erro?: string;
        canais?: CanalWa[];
        grupos_espelhados?: string[];
      };
      if (!res.ok || !d.ok) {
        setWaCanalErro(d.erro || "Não foi possível adicionar o canal do WhatsApp.");
        return;
      }
      if (d.canais) setCanaisWa(d.canais);
      if (d.grupos_espelhados) setEspelhados(d.grupos_espelhados);
      setWaCanalInput("");
      setWaCanalNomeInput("");
      setAviso("Canal do WhatsApp adicionado e espelhando em tempo real!");
    } finally {
      setSalvandoCanalWa(false);
    }
  }

  async function removerCanalWa(jid: string) {
    setSalvandoCanalWa(true);
    setWaCanalErro(null);
    try {
      const res = await fetch("/api/whatsapp/baileys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "remover_canal", jid }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        canais?: CanalWa[];
        grupos_espelhados?: string[];
      };
      if (d.canais) setCanaisWa(d.canais);
      if (d.grupos_espelhados) setEspelhados(d.grupos_espelhados);
      setAviso("Canal do WhatsApp removido do espelhamento.");
    } finally {
      setSalvandoCanalWa(false);
    }
  }

  async function removerCanalTelegramPublico(id: string) {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "remover_publico", id }),
      });
      const d = (await res.json().catch(() => ({}))) as { canais_publicos?: CanalTelegramPublico[] };
      if (d.canais_publicos) setTgCanaisPublicos(d.canais_publicos);
      setAviso("Canal do Telegram removido.");
    } finally {
      setTgCarregando(false);
    }
  }

  async function conectarBotTelegram(opcoes: { token?: string; usar_conexao_id?: string; limpar?: boolean }) {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "salvar_bot", ...opcoes }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        erro?: string;
        bot?: StatusBotTelegram;
        grupos_bot?: GrupoBotTelegram[];
      };
      if (!res.ok || !d.ok) {
        setTgErro(d.erro || "Não foi possível conectar o Bot.");
        return;
      }
      if (d.bot) setTgBot(d.bot);
      if (d.grupos_bot) setTgGruposBot(d.grupos_bot);
      setTgBotTokenInput("");
      setTgEditandoBot(false);
      setAviso(
        opcoes.limpar
          ? "Bot desconectado do espelhamento."
          : `Bot @${d.bot?.username || "Telegram"} conectado ao espelhamento!`
      );
    } finally {
      setTgCarregando(false);
    }
  }

  async function sincronizarGruposBotTelegram() {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "sincronizar_bot" }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        erro?: string;
        novas?: number;
        grupos_descobertos?: number;
        bot?: StatusBotTelegram;
        grupos_bot?: GrupoBotTelegram[];
      };
      if (d.bot) setTgBot(d.bot);
      if (d.grupos_bot) setTgGruposBot(d.grupos_bot);
      if (!d.ok && d.erro) {
        setTgErro(d.erro);
      } else {
        setAviso(
          `Bot sincronizado${d.grupos_descobertos ? ` · ${d.grupos_descobertos} grupo(s) descoberto(s)` : ""}${
            d.novas ? ` · ${d.novas} oferta(s) nova(s)` : ""
          }.`
        );
      }
    } finally {
      setTgCarregando(false);
    }
  }

  async function adicionarGrupoBotManual(e: React.FormEvent) {
    e.preventDefault();
    if (!tgChatIdInput.trim()) return;
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          acao: "adicionar_grupo_bot",
          chat_id: tgChatIdInput.trim(),
          nicho: tgBotNichoInput || undefined,
        }),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        erro?: string;
        grupos_bot?: GrupoBotTelegram[];
      };
      if (!res.ok || !d.ok) {
        setTgErro(d.erro || "Não foi possível adicionar esse grupo.");
        return;
      }
      if (d.grupos_bot) setTgGruposBot(d.grupos_bot);
      setTgChatIdInput("");
      setAviso("Grupo do Telegram adicionado e espelhando!");
    } finally {
      setTgCarregando(false);
    }
  }

  async function alternarGrupoBot(chatId: string, espelhando: boolean) {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "alternar_grupo_bot", chat_id: chatId, espelhando }),
      });
      const d = (await res.json().catch(() => ({}))) as { grupos_bot?: GrupoBotTelegram[] };
      if (d.grupos_bot) setTgGruposBot(d.grupos_bot);
      setAviso(espelhando ? "Grupo do Telegram espelhado ativado!" : "Espelhamento removido do grupo.");
    } finally {
      setTgCarregando(false);
    }
  }

  async function removerGrupoBot(chatId: string) {
    setTgCarregando(true);
    setTgErro(null);
    try {
      const res = await fetch("/api/telegram/espelho", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acao: "remover_grupo_bot", chat_id: chatId }),
      });
      const d = (await res.json().catch(() => ({}))) as { grupos_bot?: GrupoBotTelegram[] };
      if (d.grupos_bot) setTgGruposBot(d.grupos_bot);
      setAviso("Grupo removido da lista do Bot.");
    } finally {
      setTgCarregando(false);
    }
  }

  const gruposFiltrados = grupos.filter((g) =>
    g.nome.toLowerCase().includes(buscaGrupo.trim().toLowerCase())
  );
  const tgCanaisAtivos = tgCanaisPublicos.filter((c) => c.ativa);
  const tgGruposBotAtivos = tgGruposBot.filter((g) => g.espelhando === 1);
  const totalTgEspelhados = tgCanaisAtivos.length + tgGruposBotAtivos.length;
  const tgGruposBotFiltrados = tgGruposBot.filter((g) =>
    `${g.titulo} ${g.username} ${g.chat_id}`.toLowerCase().includes(tgBuscaBot.trim().toLowerCase())
  );
  const totalGratuitasAtivas = FONTES_GRATUITAS_BR.filter((item) =>
    fontes.some((f) => normalizarUrl(f.url) === normalizarUrl(item.url) && f.ativa === 1)
  ).length;
  const fontesCustom = fontes.filter(
    (f) =>
      f.tipo === "rss" &&
      !URLS_CATALOGO.has(normalizarUrl(f.url)) &&
      !ehUrlAwin(f.url) &&
      !ehUrlTelegram(f.url)
  );
  const fontesCustomAtivas = fontesCustom.filter((f) => f.ativa === 1);

  return (
    <div className="space-y-6">
      <PageHeader
        sobrelinha="PASSO 1 · CAPTAÇÃO AUTOMÁTICA"
        titulo="Fontes & Espelho."
        subtitulo="Escolha como quer abastecer seus grupos: espelhando grupos no WhatsApp e Telegram (Modo Rataria) ou puxando direto de sites e APIs oficiais (Modo Oficial)."
        acoes={
          <a
            href="/ofertas"
            className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto transition hover:bg-acao-forte"
          >
            <Tag className="h-4 w-4" />
            <span>Ver ofertas</span>
          </a>
        }
      />

      {aviso && (
        <div className="flex items-center gap-2 rounded-[12px] border border-ok/30 bg-ok-suave px-4 py-3 text-sm font-medium text-ok">
          <Check className="h-4 w-4 shrink-0" />
          <span>{aviso}</span>
        </div>
      )}

      {/* FONTES DE SITES DE TERCEIROS: liga so com a confirmacao de responsabilidade (TERMOS.md, item 3) */}
      {terceirosLiberadas !== null && (
        <section className="caixa p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 max-w-[620px] items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rebaixo text-tinta">
                <Shield className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-lg font-extrabold text-tinta">
                  Fontes de sites de terceiros {terceirosLiberadas ? "· ligadas" : "· desligadas"}
                </h2>
                <p className="mt-1 text-sm text-tinta-2">
                  As fontes por nicho e as fontes gerais leem ofertas públicas de agregadores, que não têm parceria com o pega-oferta.{" "}
                  {terceirosLiberadas
                    ? "Você confirmou que respeita os termos de uso desses sites. Se algum deles não permitir, desligue aqui."
                    : "Enquanto estiverem desligadas, essas fontes não coletam nada, mesmo marcadas como ativas."}
                </p>
                {!terceirosLiberadas && (
                  <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm text-tinta-2">
                    <input
                      type="checkbox"
                      checked={cienteTerceiros}
                      onChange={(e) => setCienteTerceiros(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <span>
                      Sou responsável por respeitar os termos de uso desses sites e não reproduzir conteúdo protegido deles (
                      <Link href="/termos" className="font-semibold text-tinta underline">Termos, item 3</Link>
                      ).
                    </span>
                  </label>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => definirTerceiros(!terceirosLiberadas)}
              disabled={salvandoTerceiros || (!terceirosLiberadas && !cienteTerceiros)}
              className={`${terceirosLiberadas ? "btn-secundario" : "btn-primario"} shrink-0 disabled:opacity-50`}
            >
              {salvandoTerceiros ? "Salvando..." : terceirosLiberadas ? "Desligar" : "Ligar"}
            </button>
          </div>
        </section>
      )}

      {/* GUIA VISUAL: COMO AS GRANDES OPERAÇÕES FAZEM (RATARIA vs OFICIAL) */}
      <section className="caixa p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-fogo">
              COMO AS GRANDES OPERAÇÕES FAZEM
            </p>
            <h2 className="mt-0.5 font-display text-lg font-extrabold text-tinta">
              Escolha seu estilo de captação (você pode usar os dois juntos)
            </h2>
          </div>
          <span className="selo selo-ok">Tudo entra ao vivo na Esteira</span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* MODO RATARIA */}
          <button
            type="button"
            onClick={() => alternarModoOperacao("rataria")}
            className={`group flex items-start gap-4 rounded-[18px] p-6 text-left transition ${
              modoOperacao === "rataria"
                ? "border-[3px] border-fogo bg-fogo/[0.06] shadow-[var(--sombra-card)]"
                : "border border-linha bg-fundo/55 hover:border-linha-forte"
            }`}
          >
            <IlustracaoRato />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-extrabold text-tinta">
                  Modo Rataria
                </span>
                <span className="rounded-full bg-fogo/15 px-2 py-0.5 text-[10px] font-bold uppercase text-fogo">
                  Espelho WA &amp; Telegram
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-tinta-2">
                Você espelha grandes grupos de ofertas no WhatsApp ou Telegram. Caiu oferta lá, o robô
                <strong> arranca o link do concorrente</strong>, coloca a <strong>sua tag de afiliado</strong> e
                joga na sua Esteira em tempo real.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-tinta">
                <span>• {espelhados.length} WA · {totalTgEspelhados} Telegram</span>
                <span>• Detecta cupons &amp; &ldquo;esgotou&rdquo;</span>
              </div>
            </div>
          </button>

          {/* MODO OFICIAL */}
          <button
            type="button"
            onClick={() => alternarModoOperacao("oficial")}
            className={`group flex items-start gap-4 rounded-[18px] p-6 text-left transition ${
              modoOperacao === "oficial"
                ? "border-[3px] border-fogo bg-fogo/[0.06] shadow-[var(--sombra-card)]"
                : "border border-linha bg-fundo/55 hover:border-linha-forte"
            }`}
          >
            <IlustracaoGuerreiro />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-extrabold text-tinta">
                  Modo Oficial
                </span>
                <span className="rounded-full bg-ok-suave px-2 py-0.5 text-[10px] font-bold uppercase text-ok">
                  APIs &amp; Sites
                </span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-tinta-2">
                Captação limpa direto de <strong>portais de promoções</strong> e{" "}
                <strong>APIs oficiais de afiliados</strong> (Pechinchou, Shopee, Awin, Amazon Creators API, feeds RSS). Zero
                dependência de grupos de terceiros e escalável pra dezenas de nichos.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-tinta">
                <span>• {fontes.filter((f) => f.ativa === 1 && f.tipo === "rss").length} fonte(s) de site ativa(s)</span>
                <span>• Zero .env — configura aqui</span>
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* PAINEL DE ESPELHAMENTO WHATSAPP (COMPACTO — GRUPOS RECOLHIDOS EM GAVETA) */}
      <section className="caixa p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-11 w-11 place-items-center rounded-[12px] bg-[#25D366]/15 text-[#15803d]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-bold text-tinta">
                  Espelhamento de Grupos e Canais do WhatsApp
                </h3>
                <span className={`selo ${waEstado === "conectado" ? "selo-ok" : "selo-alerta"}`}>
                  {waEstado === "conectado" ? `Conectado (${waNumero || "ativo"})` : "Desconectado"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-tinta-3">
                {espelhados.length > 0
                  ? `${espelhados.length} grupo(s)/canal(is) sendo monitorados em tempo real (${grupos.length} grupos · ${canaisWa.length} canais).`
                  : "Clique ao lado para escolher grupos ou adicionar canais do WhatsApp para copiar ofertas em tempo real."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {waEstado !== "conectado" ? (
              <Link
                href="/conexoes"
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte"
              >
                <Radio className="h-4 w-4" />
                <span>Conectar WhatsApp</span>
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setGavetaGrupos(true)}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte"
              >
                <SlidersHorizontal className="h-4 w-4" />
                <span>Selecionar grupos ({espelhados.length}/{grupos.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Chips apenas dos grupos ja espelhados */}
        {espelhados.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-linha pt-3.5">
            {espelhados.map((jid) => {
              const g = grupos.find((x) => x.jid === jid);
              return (
                <span
                  key={jid}
                  className="inline-flex items-center gap-2 rounded-full border border-ok/30 bg-ok-suave px-3 py-1 text-xs font-semibold text-ok"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                  <span>{g?.nome || jid}</span>
                  <button
                    type="button"
                    onClick={() => alternarGrupoEspelho(jid)}
                    className="ml-1 text-ok/70 hover:text-erro"
                    title="Parar de espelhar"
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* PAINEL DE ESPELHAMENTO TELEGRAM (CANAIS PUBLICOS + GRUPOS VIA BOT API) */}
      <section className="caixa p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="grid h-11 w-11 place-items-center rounded-[12px] bg-[#229ED9]/15 text-[#0284c7]">
              <Send className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-tinta">
                  Espelhamento de Grupos do Telegram
                </h3>
                <span
                  className={`selo ${
                    tgBot.configurado || tgCanaisAtivos.length > 0 ? "selo-ok" : "selo-alerta"
                  }`}
                >
                  {tgBot.configurado
                    ? `Bot @${tgBot.username || "ativo"}`
                    : tgCanaisAtivos.length > 0
                    ? `${tgCanaisAtivos.length} canal(is) público(s)`
                    : "Não configurado"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-tinta-3">
                {totalTgEspelhados > 0
                  ? `${totalTgEspelhados} canal(is)/grupo(s) do Telegram sendo monitorados (${tgCanaisAtivos.length} público(s) · ${tgGruposBotAtivos.length} via Bot).`
                  : "Espelhe canais públicos (@canal, sem login) ou grupos onde você pode adicionar um Bot do Telegram."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTgErro(null);
                setGavetaTelegram(true);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>Gerenciar Telegram ({totalTgEspelhados})</span>
            </button>
          </div>
        </div>

        {/* Chips dos canais publicos e grupos via Bot ja espelhados */}
        {totalTgEspelhados > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-linha pt-3.5">
            {tgCanaisAtivos.map((c) => (
              <span
                key={`pub_${c.id}`}
                className="inline-flex items-center gap-2 rounded-full border border-[#229ED9]/30 bg-[#229ED9]/10 px-3 py-1 text-xs font-semibold text-[#0284c7]"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#229ED9]" />
                <span>{c.nome}</span>
                <span className="rounded bg-[#229ED9]/15 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                  Público
                </span>
                <button
                  type="button"
                  onClick={() => alternarCanalTelegramPublico(c.id, false)}
                  className="ml-0.5 text-[#0284c7]/70 hover:text-erro"
                  title="Parar de espelhar"
                >
                  ×
                </button>
              </span>
            ))}
            {tgGruposBotAtivos.map((g) => (
              <span
                key={`bot_${g.chat_id}`}
                className="inline-flex items-center gap-2 rounded-full border border-ok/30 bg-ok-suave px-3 py-1 text-xs font-semibold text-ok"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                <span>{g.titulo}</span>
                <span className="rounded bg-ok/15 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                  Bot
                </span>
                <button
                  type="button"
                  onClick={() => alternarGrupoBot(g.chat_id, false)}
                  className="ml-0.5 text-ok/70 hover:text-erro"
                  title="Parar de espelhar"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* BIBLIOTECA DE FONTES (SEM .ENV — GRATUITAS BR + APIS OFICIAIS COM DOCS) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-extrabold text-tinta">
              Biblioteca de Fontes &amp; APIs
            </h2>
            <p className="text-xs text-tinta-3">
              {FONTES_GRATUITAS_BR.length} fontes gratuitas testadas do Brasil + {APIS_OFICIAIS.length} APIs oficiais de afiliados com documentação.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {abaBiblioteca === "gratuitas" && totalGratuitasAtivas > 0 && (
              <button
                type="button"
                disabled={desativandoLote || ativandoLote}
                onClick={desativarTodasGratuitas}
                className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-linha-forte bg-superficie px-3.5 text-xs font-semibold text-tinta-2 hover:border-erro/40 hover:text-erro disabled:opacity-50"
              >
                <PowerOff className="h-3.5 w-3.5" />
                <span>{desativandoLote ? "Desativando..." : `Desativar todas (${totalGratuitasAtivas})`}</span>
              </button>
            )}
            {abaBiblioteca === "gratuitas" && totalGratuitasAtivas < FONTES_GRATUITAS_BR.length && (
              <button
                type="button"
                disabled={ativandoLote || desativandoLote}
                onClick={ativarTodasGratuitas}
                className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-acao px-3.5 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{ativandoLote ? "Ativando..." : "Ativar todas gratuitas"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setGavetaRss(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] border border-linha-forte bg-superficie px-3.5 text-xs font-semibold text-tinta hover:bg-rebaixo"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Adicionar RSS / URL</span>
            </button>
          </div>
        </div>

        {/* Abas da biblioteca */}
        <div className="flex flex-wrap gap-2 border-b border-linha pb-3">
          <button
            type="button"
            onClick={() => setAbaBiblioteca("gratuitas")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              abaBiblioteca === "gratuitas"
                ? "bg-acao text-acao-texto"
                : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
            }`}
          >
            Gratuitas BR ({totalGratuitasAtivas}/{FONTES_GRATUITAS_BR.length})
          </button>
          <button
            type="button"
            onClick={() => setAbaBiblioteca("apis")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              abaBiblioteca === "apis"
                ? "bg-acao text-acao-texto"
                : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
            }`}
          >
            APIs Oficiais com Docs ({APIS_OFICIAIS.length})
          </button>
          <button
            type="button"
            onClick={() => setAbaBiblioteca("ferramentas")}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              abaBiblioteca === "ferramentas"
                ? "bg-acao text-acao-texto"
                : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
            }`}
          >
            Extensão, Monitor &amp; RSS ({fontesCustomAtivas.length}/{fontesCustom.length} custom)
          </button>
        </div>

        {/* ABA 1: FONTES GRATUITAS BR */}
        {abaBiblioteca === "gratuitas" && FONTES_GRATUITAS_BR.some((f) => f.nicho !== "geral") && (
          <div
            role="group"
            aria-label="Filtrar fontes por nicho"
            className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1"
          >
            {[{ id: "todos", nome: "Todos" }, { id: "geral", nome: "Gerais" }, ...NICHOS.filter((n) => n.fontes.length > 0)].map((n) => {
              const ativo = nichoCatalogo === n.id;
              const qtd =
                n.id === "todos"
                  ? FONTES_GRATUITAS_BR.length
                  : FONTES_GRATUITAS_BR.filter((f) => f.nicho === n.id).length;
              return (
                <button
                  key={n.id}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => setNichoCatalogo(n.id)}
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition ${
                    ativo
                      ? "bg-acao text-acao-texto"
                      : "border border-linha bg-fundo text-tinta-2 hover:border-linha-forte hover:text-tinta"
                  }`}
                >
                  {n.nome} <span className="num opacity-70">{qtd}</span>
                </button>
              );
            })}
          </div>
        )}
        {abaBiblioteca === "gratuitas" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FONTES_GRATUITAS_BR.filter((f) => nichoCatalogo === "todos" || f.nicho === nichoCatalogo).map((item) => {
              const chave = normalizarUrl(item.url);
              const existente = fontes.find((f) => normalizarUrl(f.url) === chave);
              const ativa = existente?.ativa === 1;
              const ocupada = alternandoFonte === chave || ativandoLote || desativandoLote;
              return (
                <article key={item.url} className="caixa flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex min-w-0 items-center gap-2 font-display text-sm font-extrabold text-tinta">
                        <span
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] text-xs font-black text-white"
                          style={{ backgroundColor: item.cor }}
                        >
                          {item.sigla}
                        </span>
                        <span className="truncate">{item.nome}</span>
                      </span>
                      <span className={`selo shrink-0 ${ativa ? "selo-ok" : ""}`}>
                        {ativa ? "Ativa ✓" : existente ? "Desativada" : "Grátis"}
                      </span>
                    </div>
                    <p className="mt-3 text-xs leading-relaxed text-tinta-2">{item.descricao}</p>
                    {existente?.ultimo_erro && (
                      <p className="mt-2 flex items-start gap-1.5 rounded-[8px] border border-erro/30 bg-erro/10 px-2.5 py-1.5 text-[11px] font-medium text-erro">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{existente.ultimo_erro}</span>
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-linha pt-3">
                    <span className="text-[11px] font-medium text-tinta-3">{item.categoria}</span>
                    {ativa && existente ? (
                      <button
                        type="button"
                        disabled={ocupada}
                        onClick={() => alternarFonte(existente.id, false, item.nome, chave)}
                        className="text-xs font-semibold text-tinta-2 hover:text-erro hover:underline disabled:opacity-50"
                      >
                        {alternandoFonte === chave ? "Desativando..." : "Desativar"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={ocupada}
                        onClick={() => ativarFonteCatalogo(item.nome, item.url)}
                        className="text-xs font-semibold text-fogo hover:underline disabled:opacity-50"
                      >
                        {alternandoFonte === chave
                          ? "Ativando..."
                          : existente
                          ? "Reativar"
                          : "Ativar em 1 clique"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* ABA 2: APIS OFICIAIS DE AFILIADOS COM DOCUMENTAÇÃO */}
        {abaBiblioteca === "apis" && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {APIS_OFICIAIS.map((api) => (
              <article key={api.id} className="caixa flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2 font-display text-sm font-extrabold text-tinta">
                      <img
                        src={api.logo}
                        alt={api.nome}
                        className="h-6 w-auto max-w-[84px] rounded-[5px] object-contain"
                      />
                      <span className="truncate">{api.nome}</span>
                    </span>
                    <span className={`selo shrink-0 ${api.conectada ? "selo-ok" : "selo-alerta"}`}>
                      {api.status}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] font-semibold text-tinta-3">{api.lojas}</p>
                  <p className="mt-2 text-xs leading-relaxed text-tinta-2">{api.descricao}</p>
                  <div className="mt-3 rounded-[8px] border border-linha bg-fundo px-2.5 py-1.5 font-mono text-[10px] text-tinta-3 break-all">
                    {api.fonteExistente?.url || api.endpoint}
                  </div>
                  {api.fonteExistente?.ultimo_erro && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-[8px] border border-erro/30 bg-erro/10 px-2.5 py-1.5 text-[11px] font-medium text-erro">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{api.fonteExistente.ultimo_erro}</span>
                    </p>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-linha pt-3">
                  <a
                    href={api.docUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-tinta-2 hover:text-tinta"
                  >
                    <span>{api.docLabel}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  {api.acao === "awin" ? (
                    <div className="flex items-center gap-3">
                      {awinConectada && !fonteAwin && awinPublisherId && (
                        <button
                          type="button"
                          disabled={alternandoFonte === normalizarUrl(api.fonteUrl)}
                          onClick={() => ativarFonteCatalogo(api.fonteNome, api.fonteUrl)}
                          className="text-xs font-semibold text-ok hover:underline disabled:opacity-50"
                        >
                          {alternandoFonte === normalizarUrl(api.fonteUrl) ? "Ativando..." : "Ativar coleta"}
                        </button>
                      )}
                      {awinConectada && fonteAwin && (
                        <button
                          type="button"
                          disabled={alternandoFonte === fonteAwin.id}
                          onClick={() =>
                            alternarFonte(
                              fonteAwin.id,
                              fonteAwin.ativa !== 1,
                              "Awin Promotions API"
                            )
                          }
                          className={`text-xs font-semibold hover:underline disabled:opacity-50 ${
                            fonteAwin.ativa === 1
                              ? "text-tinta-2 hover:text-erro"
                              : "text-ok"
                          }`}
                        >
                          {alternandoFonte === fonteAwin.id
                            ? "Salvando..."
                            : fonteAwin.ativa === 1
                            ? "Desativar"
                            : "Reativar"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (!awinPublisherId && fonteAwin) {
                            const match = fonteAwin.url.match(/\/publisher\/([^/]+)\//i);
                            if (match?.[1]) setAwinPublisherId(match[1]);
                          }
                          setGavetaAwin(true);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-fogo hover:underline"
                      >
                        <KeyRound className="h-3 w-3" />
                        <span>{awinConectada ? "Editar chave" : "Conectar chave"}</span>
                      </button>
                    </div>
                  ) : api.acao === "coletor" ? (
                    api.credencialOk ? (
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => abrirFiltrosApi(api)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-tinta-2 hover:text-tinta"
                          title="Configurar palavras-chave, desconto e comissão mínimos"
                        >
                          <SlidersHorizontal className="h-3 w-3" />
                          <span>Filtros</span>
                        </button>
                        {api.fonteExistente && api.fonteExistente.ativa === 1 ? (
                          <button
                            type="button"
                            disabled={alternandoFonte === api.fonteExistente.id}
                            onClick={() =>
                              alternarFonte(api.fonteExistente!.id, false, api.nome)
                            }
                            className="text-xs font-semibold text-tinta-2 hover:text-erro hover:underline disabled:opacity-50"
                          >
                            {alternandoFonte === api.fonteExistente.id ? "Salvando..." : "Desativar"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={alternandoFonte === normalizarUrl(api.fonteUrl)}
                            onClick={() => ativarFonteCatalogo(api.fonteNome, api.fonteUrl)}
                            className="text-xs font-semibold text-fogo hover:underline disabled:opacity-50"
                          >
                            {alternandoFonte === normalizarUrl(api.fonteUrl)
                              ? "Ativando..."
                              : api.fonteExistente
                                ? "Reativar"
                                : "Ativar coleta"}
                          </button>
                        )}
                      </div>
                    ) : (
                      <Link
                        href="/marcas"
                        className="text-xs font-semibold text-fogo hover:underline"
                      >
                        Configurar API
                      </Link>
                    )
                  ) : (
                    <Link
                      href="/marcas"
                      className="text-xs font-semibold text-fogo hover:underline"
                    >
                      Configurar tag
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {/* ABA 3: EXTENSÃO CHROME, MONITOR E RSS CUSTOM */}
        {abaBiblioteca === "ferramentas" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {/* Extensao Chrome */}
              <article className="caixa flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-extrabold text-tinta">
                      <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[#181B22] text-white">
                        <Chrome className="h-4 w-4" />
                      </span>
                      <span>Extensão Chrome</span>
                    </span>
                    <span className="selo">1 clique</span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-tinta-2">
                    Achou um achado navegando na Amazon, ML ou Shopee? Clica no ícone da extensão e já cai na Esteira com foto e sua tag.
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-linha pt-3">
                  <button
                    type="button"
                    onClick={() => setGavetaExtensao(true)}
                    className="text-xs font-medium text-tinta-2 hover:text-tinta"
                  >
                    Como instalar
                  </button>
                  <a
                    href="/api/extensao/download"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-fogo hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Baixar .zip</span>
                  </a>
                </div>
              </article>

              {/* Monitor de Preco */}
              <article className="caixa flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-extrabold text-tinta">
                      <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-ok-suave text-ok">
                        <TrendingDown className="h-4 w-4" />
                      </span>
                      <span>Monitor de Preço</span>
                    </span>
                    <span className="selo">Automático</span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-tinta-2">
                    Cadastre produtos campeões + preço-alvo. Quando o preço cair na loja, o robô cria a oferta sozinho e avisa você.
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-linha pt-3">
                  <span className="text-[11px] text-tinta-3">Vigia 24h</span>
                  <Link href="/monitor" className="inline-flex items-center gap-1 text-xs font-semibold text-fogo hover:underline">
                    <span>Abrir Monitor</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </article>

              {/* Feeds RSS extras cadastrados */}
              <article className="caixa flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 font-display text-sm font-extrabold text-tinta">
                      <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-rebaixo text-tinta">
                        <Rss className="h-4 w-4" />
                      </span>
                      <span>Feeds RSS Custom</span>
                    </span>
                    <span className="selo">{fontesCustomAtivas.length} ativos</span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-tinta-2">
                    Adicione qualquer blog de achados, portal de hardware ou feed XML. O coletor lê automaticamente no ciclo do Piloto.
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-linha pt-3">
                  <span className="text-[11px] text-tinta-3">XML / Atom / JSON</span>
                  <button
                    type="button"
                    onClick={() => setGavetaRss(true)}
                    className="text-xs font-semibold text-fogo hover:underline"
                  >
                    + Adicionar feed
                  </button>
                </div>
              </article>
            </div>

            {fontesCustom.length > 0 && (
              <div className="caixa p-5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-extrabold text-tinta">
                    Suas fontes RSS / URL ({fontesCustomAtivas.length}/{fontesCustom.length} ativas)
                  </h3>
                </div>
                <div className="space-y-2">
                  {fontesCustom.map((f) => {
                    const ativa = f.ativa === 1;
                    const ocupada = alternandoFonte === f.id;
                    return (
                      <div
                        key={f.id}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-[10px] border p-3 transition ${
                          ativa ? "border-ok/35 bg-ok-suave/30" : "border-linha bg-fundo/50"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-xs font-semibold text-tinta">{f.nome}</p>
                            <span className={`selo shrink-0 ${ativa ? "selo-ok" : ""}`}>
                              {ativa ? "Ativa ✓" : "Desativada"}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[11px] text-tinta-3">
                            {f.url} · {f.total_coletadas || 0} coletada(s)
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={ocupada}
                            onClick={() => alternarFonte(f.id, !ativa, f.nome)}
                            className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                              ativa
                                ? "border border-linha-forte bg-superficie text-tinta-2 hover:border-erro/40 hover:text-erro"
                                : "bg-acao text-acao-texto hover:bg-acao-forte"
                            }`}
                          >
                            {ocupada ? "Salvando..." : ativa ? "Desativar" : "Reativar"}
                          </button>
                          <button
                            type="button"
                            disabled={ocupada}
                            onClick={() => removerFonte(f.id, f.nome)}
                            className="grid h-8 w-8 place-items-center rounded-[8px] border border-linha text-tinta-3 hover:border-erro/40 hover:text-erro disabled:opacity-50"
                            title="Remover fonte"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* GAVETA: ESPELHAMENTO DE GRUPOS DO TELEGRAM (CANAIS PUBLICOS + BOT API) */}
      <Gaveta
        aberta={gavetaTelegram}
        onFechar={() => setGavetaTelegram(false)}
        titulo="Espelhamento de Grupos do Telegram"
        subtitulo="Espelhe canais públicos sem login ou conecte um Bot do Telegram para monitorar grupos onde ele participa."
      >
        <div className="space-y-4 pb-6">
          {/* Abas da gaveta do Telegram */}
          <div className="flex gap-2 border-b border-linha pb-3">
            <button
              type="button"
              onClick={() => {
                setAbaTelegram("publicos");
                setTgErro(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                abaTelegram === "publicos"
                  ? "bg-acao text-acao-texto"
                  : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
              }`}
            >
              Canais públicos ({tgCanaisPublicos.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setAbaTelegram("bot");
                setTgErro(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                abaTelegram === "bot"
                  ? "bg-acao text-acao-texto"
                  : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              <span>Grupos via Bot API ({tgGruposBotAtivos.length}/{tgGruposBot.length})</span>
            </button>
          </div>

          {tgErro && (
            <div className="flex items-start gap-2 rounded-[10px] border border-erro/30 bg-erro/10 px-3.5 py-2.5 text-xs font-medium text-erro">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{tgErro}</span>
            </div>
          )}

          {/* ABA 1: CANAIS PUBLICOS (SEM LOGIN) */}
          {abaTelegram === "publicos" && (
            <div className="space-y-4">
              <form onSubmit={adicionarCanalTelegramPublico} className="space-y-3 rounded-[12px] border border-linha bg-fundo/60 p-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">
                    Canal público do Telegram (@nome ou link)
                  </label>
                  <input
                    required
                    value={tgCanalInput}
                    onChange={(e) => setTgCanalInput(e.target.value)}
                    placeholder="Ex: @ofertas_br ou https://t.me/ofertas_br"
                    className="campo font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">
                    Nome no painel <span className="font-normal text-tinta-3">(opcional — detectado automaticamente)</span>
                  </label>
                  <input
                    value={tgCanalNomeInput}
                    onChange={(e) => setTgCanalNomeInput(e.target.value)}
                    placeholder="Ex: Ofertas Tech Telegram"
                    className="campo text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">
                    Categoria / Nicho <span className="font-normal text-tinta-3">(para filtrar ofertas)</span>
                  </label>
                  <select
                    value={tgCanalNichoInput}
                    onChange={(e) => setTgCanalNichoInput(e.target.value)}
                    className="campo text-xs"
                  >
                    <option value="">Automático (pelo título da oferta)</option>
                    {NICHOS.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={tgCarregando}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{tgCarregando ? "Verificando canal..." : "Adicionar e espelhar canal"}</span>
                </button>
                <p className="text-[11px] leading-relaxed text-tinta-3">
                  Lê a prévia pública da web (<code>t.me/s/nome</code>), sem login e sem risco à conta.
                  Para grupos privados onde você pode adicionar um bot, use a aba <strong>Grupos via Bot API</strong>.
                </p>
              </form>

              <div className="space-y-2">
                {tgCanaisPublicos.length === 0 ? (
                  <p className="rounded-[10px] border border-dashed border-linha p-4 text-center text-xs text-tinta-3">
                    Nenhum canal público do Telegram adicionado ainda.
                  </p>
                ) : (
                  tgCanaisPublicos.map((c) => (
                    <div
                      key={c.id}
                      className={`space-y-2 rounded-[10px] border p-3 transition ${
                        c.ativa ? "border-[#229ED9]/40 bg-[#229ED9]/[0.06]" : "border-linha bg-fundo/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-tinta">{c.nome}</p>
                          <p className="truncate text-[11px] text-tinta-3">
                            @{c.canal} · {c.total_coletadas} coletada(s)
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={tgCarregando}
                            onClick={() => alternarCanalTelegramPublico(c.id, !c.ativa)}
                            className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                              c.ativa
                                ? "bg-ok text-white"
                                : "border border-linha-forte bg-superficie text-tinta hover:border-fogo hover:text-fogo"
                            }`}
                          >
                            {c.ativa ? "Espelhando ✓" : "Espelhar"}
                          </button>
                          <button
                            type="button"
                            disabled={tgCarregando}
                            onClick={() => removerCanalTelegramPublico(c.id)}
                            className="grid h-8 w-8 place-items-center rounded-[8px] border border-linha text-tinta-3 hover:border-erro/40 hover:text-erro"
                            title="Remover canal"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 border-t border-linha/60 pt-2">
                        <span className="shrink-0 text-[11px] font-medium text-tinta-3">Categoria:</span>
                        <select
                          value={c.nicho || ""}
                          disabled={tgCarregando}
                          onChange={(e) => atualizarNichoCanalPublico(c.id, e.target.value)}
                          className="campo !h-8 !min-h-0 flex-1 !py-0.5 text-[11.5px]"
                        >
                          <option value="">Automático (pelo título)</option>
                          {NICHOS.map((n) => (
                            <option key={n.id} value={n.id}>
                              {n.nome}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ABA 2: GRUPOS VIA BOT API */}
          {abaTelegram === "bot" && (
            <div className="space-y-4">
              {!tgBot.configurado || tgEditandoBot ? (
                <div className="space-y-3 rounded-[12px] border border-linha bg-fundo/60 p-3.5">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      conectarBotTelegram({ token: tgBotTokenInput });
                    }}
                    className="space-y-3"
                  >
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-tinta-2">
                        Token do Bot (@BotFather)
                      </label>
                      <input
                        required
                        type="password"
                        value={tgBotTokenInput}
                        onChange={(e) => setTgBotTokenInput(e.target.value)}
                        placeholder="Ex: 7123456789:AAH..."
                        className="campo font-mono text-xs"
                      />
                      <p className="mt-1 text-[11px] text-tinta-3">
                        Crie um bot no <strong>@BotFather</strong> com <code>/newbot</code>. Em grupos, rode{" "}
                        <code>/setprivacy → Disable</code> ou coloque o bot como Admin para ele ler todas as mensagens.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={tgCarregando}
                        className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[10px] bg-acao text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                      >
                        <Bot className="h-4 w-4" />
                        <span>{tgCarregando ? "Validando..." : "Conectar Bot"}</span>
                      </button>
                      {tgEditandoBot && (
                        <button
                          type="button"
                          onClick={() => setTgEditandoBot(false)}
                          className="h-10 rounded-[10px] border border-linha px-3 text-xs font-semibold text-tinta-2 hover:text-tinta"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </form>

                  {tgConexoesDisponiveis.length > 0 && (
                    <div className="border-t border-linha pt-3">
                      <p className="mb-2 text-[11px] font-semibold text-tinta-2">
                        Ou reutilize um Bot já salvo em Conexões:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {tgConexoesDisponiveis.map((cnx) => (
                          <button
                            key={cnx.id}
                            type="button"
                            disabled={tgCarregando}
                            onClick={() => conectarBotTelegram({ usar_conexao_id: cnx.id })}
                            className="inline-flex items-center gap-1.5 rounded-[8px] border border-linha-forte bg-superficie px-3 py-1.5 text-xs font-semibold text-tinta hover:border-fogo hover:text-fogo"
                          >
                            <Bot className="h-3.5 w-3.5" />
                            <span>Usar &ldquo;{cnx.nome}&rdquo;</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Status do Bot conectado */}
                  <div className="space-y-2.5 rounded-[12px] border border-ok/30 bg-ok-suave/40 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-tinta">
                          Bot conectado: @{tgBot.username || "telegram"}
                        </p>
                        <p className="text-[11px] text-tinta-3">
                          {tgBot.fonte_token === "conexao" ? "Reutilizando token de Conexões" : "Token dedicado salvo localmente"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={tgCarregando}
                          onClick={sincronizarGruposBotTelegram}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${tgCarregando ? "animate-spin" : ""}`} />
                          <span>Buscar grupos</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTgEditandoBot(true)}
                          className="h-8 rounded-[8px] border border-linha bg-superficie px-2.5 text-[11px] font-semibold text-tinta-2 hover:text-tinta"
                        >
                          Trocar
                        </button>
                        <button
                          type="button"
                          disabled={tgCarregando}
                          onClick={() => conectarBotTelegram({ limpar: true })}
                          className="h-8 rounded-[8px] border border-linha bg-superficie px-2.5 text-[11px] font-semibold text-tinta-2 hover:text-erro"
                        >
                          Desconectar
                        </button>
                      </div>
                    </div>

                    {tgBot.erro && (
                      <div className="flex items-start gap-2 rounded-[8px] border border-erro/30 bg-erro/10 px-2.5 py-2 text-[11px] text-erro">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{tgBot.erro}</span>
                      </div>
                    )}

                    <p className="text-[11px] leading-relaxed text-tinta-2">
                      <strong>Como descobrir grupos:</strong> adicione <code>@{tgBot.username}</code> no grupo ou canal
                      (como admin ou com <em>Group Privacy</em> desativado), envie uma mensagem lá e clique em{" "}
                      <strong>Buscar grupos</strong>.
                    </p>
                  </div>

                  {/* Lista de grupos descobertos */}
                  {tgGruposBot.length > 3 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-3" />
                      <input
                        value={tgBuscaBot}
                        onChange={(e) => setTgBuscaBot(e.target.value)}
                        placeholder={`Buscar entre ${tgGruposBot.length} grupos...`}
                        className="campo !pl-9 text-xs"
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    {tgGruposBotFiltrados.length === 0 ? (
                      <p className="rounded-[10px] border border-dashed border-linha p-4 text-center text-xs text-tinta-3">
                        Nenhum grupo descoberto ainda. Adicione o bot ao grupo, mande uma mensagem lá e clique em{" "}
                        <strong>Buscar grupos</strong> (ou informe o Chat ID abaixo).
                      </p>
                    ) : (
                      tgGruposBotFiltrados.map((g) => {
                        const ativo = g.espelhando === 1;
                        const labelTipo =
                          g.tipo === "channel" ? "Canal" : g.tipo === "supergroup" ? "Supergrupo" : "Grupo";
                        return (
                          <div
                            key={g.chat_id}
                            className={`space-y-2 rounded-[10px] border p-3 transition ${
                              ativo ? "border-ok/40 bg-ok-suave/50" : "border-linha bg-fundo/50"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-tinta">{g.titulo}</p>
                                <p className="truncate text-[11px] text-tinta-3">
                                  {labelTipo} · {g.username ? `@${g.username}` : g.chat_id} · {g.total_coletadas} coletada(s)
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={tgCarregando}
                                  onClick={() => alternarGrupoBot(g.chat_id, !ativo)}
                                  className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                                    ativo
                                      ? "bg-ok text-white"
                                      : "border border-linha-forte bg-superficie text-tinta hover:border-fogo hover:text-fogo"
                                  }`}
                                >
                                  {ativo ? "Espelhando ✓" : "Espelhar"}
                                </button>
                                <button
                                  type="button"
                                  disabled={tgCarregando}
                                  onClick={() => removerGrupoBot(g.chat_id)}
                                  className="grid h-8 w-8 place-items-center rounded-[8px] border border-linha text-tinta-3 hover:border-erro/40 hover:text-erro"
                                  title="Remover grupo"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 border-t border-linha/60 pt-2">
                              <span className="shrink-0 text-[11px] font-medium text-tinta-3">Categoria:</span>
                              <select
                                value={g.nicho || ""}
                                disabled={tgCarregando}
                                onChange={(e) => atualizarNichoGrupoBot(g.chat_id, e.target.value)}
                                className="campo !h-8 !min-h-0 flex-1 !py-0.5 text-[11.5px]"
                              >
                                <option value="">Automático (pelo título)</option>
                                {NICHOS.map((n) => (
                                  <option key={n.id} value={n.id}>
                                    {n.nome}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Adicionar grupo manualmente por Chat ID */}
                  <form onSubmit={adicionarGrupoBotManual} className="space-y-2 rounded-[12px] border border-linha bg-fundo/50 p-3">
                    <label className="block text-[11px] font-semibold text-tinta-2">
                      Adicionar grupo/canal manualmente por Chat ID ou @
                    </label>
                    <div className="flex gap-2">
                      <input
                        value={tgChatIdInput}
                        onChange={(e) => setTgChatIdInput(e.target.value)}
                        placeholder="Ex: -1001234567890 ou @grupo"
                        className="campo flex-1 font-mono text-xs"
                      />
                      <button
                        type="submit"
                        disabled={tgCarregando || !tgChatIdInput.trim()}
                        className="shrink-0 rounded-[9px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:border-fogo hover:text-fogo disabled:opacity-50"
                      >
                        Adicionar
                      </button>
                    </div>
                    <select
                      value={tgBotNichoInput}
                      onChange={(e) => setTgBotNichoInput(e.target.value)}
                      className="campo !h-9 !min-h-0 text-xs"
                    >
                      <option value="">Categoria: Automático (pelo título)</option>
                      {NICHOS.map((n) => (
                        <option key={n.id} value={n.id}>
                          Categoria: {n.nome}
                        </option>
                      ))}
                    </select>
                  </form>
                </>
              )}
            </div>
          )}
        </div>
      </Gaveta>

      {/* GAVETA: SELECIONAR GRUPOS E CANAIS DO WHATSAPP (BUSCA + CONTADOR) */}
      <Gaveta
        aberta={gavetaGrupos}
        onFechar={() => setGavetaGrupos(false)}
        titulo="Espelhar grupos e canais do WhatsApp"
        subtitulo={`WhatsApp conectado (${waNumero || "ativo"}) · Marque grupos ou adicione canais do WhatsApp para copiar ofertas e cupons em tempo real.`}
      >
        <div className="space-y-3">
          <div className="flex gap-2 border-b border-linha pb-3">
            <button
              type="button"
              onClick={() => {
                setAbaWa("grupos");
                setWaCanalErro(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                abaWa === "grupos"
                  ? "bg-acao text-acao-texto"
                  : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
              }`}
            >
              Grupos ({grupos.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setAbaWa("canais");
                setWaCanalErro(null);
              }}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                abaWa === "canais"
                  ? "bg-acao text-acao-texto"
                  : "border border-linha bg-superficie text-tinta-2 hover:text-tinta"
              }`}
            >
              Canais ({canaisWa.length})
            </button>
          </div>

          {abaWa === "grupos" ? (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-3" />
                <input
                  value={buscaGrupo}
                  onChange={(e) => setBuscaGrupo(e.target.value)}
                  placeholder={`Buscar entre ${grupos.length} grupos...`}
                  className="campo !pl-9 text-xs"
                />
              </div>

              <div className="space-y-1.5 pb-4">
                {gruposFiltrados.map((g) => {
                  const ativo = espelhados.includes(g.jid);
                  return (
                    <div
                      key={g.jid}
                      className={`flex items-center justify-between gap-2 rounded-[10px] border p-3 transition ${
                        ativo ? "border-ok/40 bg-ok-suave/50" : "border-linha bg-fundo/50"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-tinta">{g.nome}</p>
                        <p className="text-[11px] text-tinta-3">
                          {g.participantes} membros {g.souAdmin ? "· Você é Admin" : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={salvandoEspelho}
                        onClick={() => alternarGrupoEspelho(g.jid)}
                        className={`shrink-0 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                          ativo
                            ? "bg-ok text-white"
                            : "border border-linha-forte bg-superficie text-tinta hover:border-fogo hover:text-fogo"
                        }`}
                      >
                        {ativo ? "Espelhando ✓" : "Espelhar"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-4 pb-4">
              {waCanalErro && (
                <div className="flex items-start gap-2 rounded-[10px] border border-erro/30 bg-erro/10 px-3.5 py-2.5 text-xs font-medium text-erro">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{waCanalErro}</span>
                </div>
              )}

              <form onSubmit={adicionarCanalWa} className="space-y-3 rounded-[12px] border border-linha bg-fundo/60 p-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">
                    Link do Canal do WhatsApp ou JID (@newsletter)
                  </label>
                  <input
                    required
                    value={waCanalInput}
                    onChange={(e) => setWaCanalInput(e.target.value)}
                    placeholder="Ex: https://whatsapp.com/channel/0029Va..."
                    className="campo font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-tinta-2">
                    Nome no painel <span className="font-normal text-tinta-3">(opcional — detectado automaticamente)</span>
                  </label>
                  <input
                    value={waCanalNomeInput}
                    onChange={(e) => setWaCanalNomeInput(e.target.value)}
                    placeholder="Ex: Canal Ofertas Tech"
                    className="campo text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={salvandoCanalWa}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{salvandoCanalWa ? "Conectando canal..." : "Seguir e espelhar canal"}</span>
                </button>
                <p className="text-[11px] leading-relaxed text-tinta-3">
                  Cole o link de convite do canal (<code>whatsapp.com/channel/...</code>). O WhatsApp segue o canal e
                  passa a espelhar as postagens em tempo real automaticamente.
                </p>
              </form>

              <div className="space-y-1.5">
                {canaisWa.length === 0 ? (
                  <p className="rounded-[10px] border border-dashed border-linha p-4 text-center text-xs text-tinta-3">
                    Nenhum canal do WhatsApp adicionado ainda. Cole o link de um canal acima para começar.
                  </p>
                ) : (
                  canaisWa.map((c) => {
                    const ativo = espelhados.includes(c.jid);
                    return (
                      <div
                        key={c.jid}
                        className={`flex items-center justify-between gap-2 rounded-[10px] border p-3 transition ${
                          ativo ? "border-ok/40 bg-ok-suave/50" : "border-linha bg-fundo/50"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-tinta">{c.nome}</p>
                          <p className="truncate text-[11px] text-tinta-3">
                            Canal WhatsApp{c.seguidores > 0 ? ` · ${c.seguidores.toLocaleString("pt-BR")} seguidores` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={salvandoEspelho || salvandoCanalWa}
                            onClick={() => alternarGrupoEspelho(c.jid)}
                            className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition ${
                              ativo
                                ? "bg-ok text-white"
                                : "border border-linha-forte bg-superficie text-tinta hover:border-fogo hover:text-fogo"
                            }`}
                          >
                            {ativo ? "Espelhando ✓" : "Espelhar"}
                          </button>
                          <button
                            type="button"
                            disabled={salvandoCanalWa}
                            onClick={() => removerCanalWa(c.jid)}
                            className="grid h-8 w-8 place-items-center rounded-[8px] border border-linha text-tinta-3 hover:border-erro/40 hover:text-erro"
                            title="Remover canal"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </Gaveta>

      {/* GAVETA: CONECTAR AWIN API DIRETO NO PAINEL */}
      <Gaveta
        aberta={gavetaAwin}
        onFechar={() => setGavetaAwin(false)}
        titulo="Conectar Awin API Oficial"
        subtitulo="Salva seu Publisher ID e Token direto no banco local — sem precisar editar .env."
      >
        <form onSubmit={salvarAwin} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">
              Awin Publisher ID
            </label>
            <input
              required
              value={awinPublisherId}
              onChange={(e) => setAwinPublisherId(e.target.value)}
              placeholder="Ex: 1459201"
              className="campo font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">
              Awin OAuth2 API Token
            </label>
            <input
              required
              type="password"
              value={awinToken}
              onChange={(e) => setAwinToken(e.target.value)}
              placeholder="Cole seu token do painel Awin"
              className="campo font-mono"
            />
            <p className="mt-1 text-[11px] text-tinta-3">
              Pegue em <strong>ui.awin.com → API Credentials</strong>. Fica salvo só no seu computador.
            </p>
          </div>
          <button
            type="submit"
            disabled={salvandoAwin}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
          >
            <Shield className="h-4 w-4" />
            <span>{salvandoAwin ? "Salvando..." : "Salvar e ativar Awin"}</span>
          </button>
        </form>
      </Gaveta>

      {/* GAVETA: FILTROS DAS APIS OFICIAIS */}
      <Gaveta
        aberta={Boolean(gavetaFiltrosApi)}
        onFechar={() => setGavetaFiltrosApi(null)}
        titulo={`Filtros · ${gavetaFiltrosApi?.nome || ""}`}
        subtitulo="Refine o que entra na fila (palavras-chave rotacionam a cada ciclo automaticamente)."
      >
        <form onSubmit={salvarFiltrosApi} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">
              Palavras-chave (separadas por vírgula, opcional)
            </label>
            <input
              value={filtroKeywords}
              onChange={(e) => setFiltroKeywords(e.target.value)}
              placeholder="Ex: fone bluetooth, ssd, airfryer, smartwatch"
              className="campo"
            />
            <p className="mt-1 text-[11px] text-tinta-3">
              Deixe vazio para puxar os mais vendidos/em alta gerais (com rotação automática de páginas).
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Desconto mínimo (%)
              </label>
              <input
                type="number"
                min={0}
                max={95}
                value={filtroMinDiscount}
                onChange={(e) => setFiltroMinDiscount(e.target.value)}
                placeholder="Ex: 15"
                className="campo font-mono"
              />
            </div>
            {gavetaFiltrosApi?.suportaComissao && (
              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">
                  Comissão mínima (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={95}
                  step="0.5"
                  value={filtroMinCommission}
                  onChange={(e) => setFiltroMinCommission(e.target.value)}
                  placeholder="Ex: 5"
                  className="campo font-mono"
                />
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={salvandoFiltrosApi}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>{salvandoFiltrosApi ? "Salvando..." : "Salvar filtros e ativar"}</span>
          </button>
        </form>
      </Gaveta>

      {/* GAVETA: ADICIONAR FEED RSS */}
      <Gaveta
        aberta={gavetaRss}
        onFechar={() => setGavetaRss(false)}
        titulo="Adicionar fonte RSS, Site ou Telegram"
        subtitulo="Cole a URL do feed XML/Atom ou o link de um canal público do Telegram (t.me/nome)."
      >
        <form onSubmit={adicionarRss} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">Nome da fonte</label>
            <input
              required
              value={rssNome}
              onChange={(e) => setRssNome(e.target.value)}
              placeholder="Ex: Adrenaline Hardware"
              className="campo"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-tinta-2">URL do feed ou canal do Telegram</label>
            <input
              required
              value={rssUrl}
              onChange={(e) => setRssUrl(e.target.value)}
              placeholder="https://... ou https://t.me/nome-do-canal"
              className="campo font-mono text-xs"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-tinta-3">
              Telegram: só canal público, lido pela prévia da web, sem login e sem número. Grupo e canal
              privado não funcionam. Reaproveitar ofertas de canal de outra pessoa é responsabilidade sua (Termos de uso).
            </p>
          </div>
          <button
            type="submit"
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto hover:bg-acao-forte"
          >
            <Sparkles className="h-4 w-4" />
            <span>Salvar fonte</span>
          </button>
        </form>
      </Gaveta>

      {/* GAVETA: COMO INSTALAR EXTENSÃO CHROME */}
      <Gaveta
        aberta={gavetaExtensao}
        onFechar={() => setGavetaExtensao(false)}
        titulo="Instalar Extensão no Chrome"
        subtitulo="3 passos rápidos (menos de 30 segundos)."
      >
        <ol className="space-y-3 text-xs leading-relaxed text-tinta-2">
          <li className="rounded-[10px] border border-linha bg-fundo p-3">
            <strong>1. Baixe e extraia o .zip</strong> clicando no botão <em>Baixar .zip</em>.
          </li>
          <li className="rounded-[10px] border border-linha bg-fundo p-3">
            <strong>2. Abra <code>chrome://extensions</code></strong> e ative o <strong>Modo do desenvolvedor</strong> no canto superior direito.
          </li>
          <li className="rounded-[10px] border border-linha bg-fundo p-3">
            <strong>3. Clique em &ldquo;Carregar sem compactação&rdquo;</strong> e selecione a pasta extraída. Pronto!
          </li>
        </ol>
      </Gaveta>
    </div>
  );
}
