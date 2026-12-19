/**
 * Rastreamento: venda por canal, sem link no meio.
 * Cada destino (grupo do WhatsApp ou canal das redes) tem a sua identificacao na loja.
 * Na hora do envio o link sai com ela; as vendas da Shopee e da Awin voltam pelas APIs
 * e sao ligadas ao canal pelo sub-ID.
 */
import { getConfigOperacao, getDb, type Marca, type Oferta } from "./db";
import { converterLinkAfiliado } from "./afiliado";
import {
  aliexpressApiAtiva,
  amazonCookieAtivo,
  mercadoLivreCookieAtivo,
} from "./afiliado-config";
import {
  encurtarAliExpress,
  encurtarAmazonSiteStripe,
  encurtarMercadoLivre,
} from "./afiliado-apis";
import { consultaShopee, credenciaisShopee, gerarLinkCurtoShopee } from "./shopee-api";
import { encurtarSeLigado } from "./link-proprio";
import { fetchSeguro } from "./rede-segura";
import { etiquetaDoLinkML, limparSubId, linkComRastreio, subIdDoDestino, tagAmazonValida, type RastreioCanal } from "./rastreio-link";
import { obterPerfilMultitag } from "./multitag-db";
import { limparTrackingAliExpress, resolverTagsEfetivas, type ContextoMultitag } from "./multitag-utils";

let pronto = false;
function db() {
  const d = getDb();
  if (!pronto) {
    d.exec(`
      CREATE TABLE IF NOT EXISTS rastreio_destinos (
        jid TEXT PRIMARY KEY,
        amazon_tag TEXT NOT NULL DEFAULT '',
        ml_word TEXT NOT NULL DEFAULT '',
        ml_tool TEXT NOT NULL DEFAULT '',
        subid TEXT NOT NULL DEFAULT '',
        aliexpress_tracking_id TEXT NOT NULL DEFAULT '',
        atualizado_em TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS vendas (
        id TEXT PRIMARY KEY,
        loja TEXT NOT NULL,
        subid TEXT NOT NULL DEFAULT '',
        produto TEXT NOT NULL DEFAULT '',
        valor REAL NOT NULL DEFAULT 0,
        comissao REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT '',
        comprado_em TEXT NOT NULL,
        sincronizado_em TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_vendas_data ON vendas(comprado_em);
    `);
    try {
      d.exec("ALTER TABLE rastreio_destinos ADD COLUMN aliexpress_tracking_id TEXT NOT NULL DEFAULT ''");
    } catch {
      /* coluna ja existe */
    }
    pronto = true;
  }
  return d;
}

export interface RastreioDestino extends RastreioCanal {
  jid: string;
  aliexpress_tracking_id: string;
  /** Sub-ID veio sozinho do nome (a pessoa nao trocou). */
  subid_automatico: boolean;
}

export function rastreioDoDestino(jid: string, nome: string): RastreioDestino {
  const r = db().prepare("SELECT * FROM rastreio_destinos WHERE jid = ?").get(jid) as
    | { amazon_tag: string; ml_word: string; ml_tool: string; subid: string; aliexpress_tracking_id?: string }
    | undefined;
  const auto = subIdDoDestino(jid, nome);
  return {
    jid,
    amazon_tag: r?.amazon_tag || "",
    ml_word: r?.ml_word || "",
    ml_tool: r?.ml_tool || "",
    subid: r?.subid || auto,
    aliexpress_tracking_id: r?.aliexpress_tracking_id || "",
    subid_automatico: !r?.subid,
  };
}

/** Guarda a identificacao do canal. Devolve o erro em vez de salvar algo que a loja nao aceita. */
export function salvarRastreio(
  jid: string,
  dados: {
    amazon_tag?: string;
    ml_link?: string;
    limpar_ml?: boolean;
    subid?: string;
    aliexpress_tracking_id?: string;
  }
): string | null {
  const atual = db().prepare("SELECT * FROM rastreio_destinos WHERE jid = ?").get(jid) as
    | { amazon_tag: string; ml_word: string; ml_tool: string; subid: string; aliexpress_tracking_id?: string }
    | undefined;
  const amazon = dados.amazon_tag !== undefined ? dados.amazon_tag.trim() : atual?.amazon_tag || "";
  if (amazon && !tagAmazonValida(amazon)) return "Tag da Amazon inválida. Ela termina em -20 (ex.: seunome-ig-20).";
  let ml = { word: atual?.ml_word || "", tool: atual?.ml_tool || "" };
  if (dados.limpar_ml) ml = { word: "", tool: "" };
  else if (dados.ml_link?.trim()) {
    const lido = etiquetaDoLinkML(dados.ml_link);
    if (!lido) return "Cole o link longo gerado no ML com a etiqueta do canal (com matt_word= e matt_tool=).";
    ml = lido;
  }
  const subid = dados.subid !== undefined ? limparSubId(dados.subid) : atual?.subid || "";
  const ali =
    dados.aliexpress_tracking_id !== undefined
      ? limparTrackingAliExpress(dados.aliexpress_tracking_id)
      : atual?.aliexpress_tracking_id || "";
  db()
    .prepare(
      `INSERT INTO rastreio_destinos (jid, amazon_tag, ml_word, ml_tool, subid, aliexpress_tracking_id, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(jid) DO UPDATE SET amazon_tag = excluded.amazon_tag, ml_word = excluded.ml_word, ml_tool = excluded.ml_tool,
         subid = excluded.subid, aliexpress_tracking_id = excluded.aliexpress_tracking_id, atualizado_em = excluded.atualizado_em`
    )
    .run(jid, amazon, ml.word, ml.tool, subid, ali, new Date().toISOString());
  return null;
}

// ---------- Link de cada canal na hora do envio ----------

const longoShopee = new Map<string, string>();

/** O link curto da Shopee leva ao produto; abre uma vez para gerar outro com o sub-ID do canal. */
async function produtoShopee(link: string): Promise<string> {
  const salvo = longoShopee.get(link);
  if (salvo) return salvo;
  const res = await fetchSeguro(link, { signal: AbortSignal.timeout(8000), headers: { "User-Agent": "Mozilla/5.0" } });
  const u = new URL(res.url);
  if (!/(^|\.)shopee\.com\.br$/i.test(u.hostname)) throw new Error("Link da Shopee não abriu o produto.");
  for (const p of Array.from(u.searchParams.keys())) {
    if (/^(utm_|af_|sp_atk|xptdk|mmp_pid|uls_trackid|gads_)/i.test(p)) u.searchParams.delete(p);
  }
  const limpo = u.toString();
  if (longoShopee.size > 2000) longoShopee.clear();
  longoShopee.set(link, limpo);
  return limpo;
}

const cacheLinkMultitag = new Map<string, string>();

function salvarCacheMultitag(chave: string, valor: string) {
  if (cacheLinkMultitag.size > 3000) cacheLinkMultitag.clear();
  cacheLinkMultitag.set(chave, valor);
}

/**
 * Link da oferta para um destino (com suporte completo a Multitag: Destino > Contexto > Marca).
 * Quando o destino ou contexto tem tag propria e o link salvo ja estava encurtado (amzn.to / meli.la /
 * s.click.aliexpress.com), reaplica a tag sobre url_original e reencurta com cache em memoria.
 * Qualquer falha devolve o link de sempre, que continua creditando a conta padrao.
 */
export async function linkDoDestino(
  oferta: Pick<Oferta, "id" | "url_afiliado" | "loja"> & {
    url_original?: string | null;
    marca_id?: string | null;
  },
  jid: string,
  nome: string,
  rede = "",
  contexto?: ContextoMultitag | null
): Promise<string> {
  const url = oferta.url_afiliado;
  let daLoja = url;
  try {
    const r = rastreioDoDestino(jid, nome);
    const perfil = contexto ? obterPerfilMultitag(contexto) : null;
    const tags = resolverTagsEfetivas({ contexto: perfil, destino: r });
    const hostUrl = new URL(url).hostname.toLowerCase();
    const urlBase = (oferta.url_original || "").trim();
    const marcaId = oferta.marca_id || null;

    // 1. Shopee: gera link curto com sub-ID resolvido (destino > contexto > auto)
    if (/(^|\.)shopee\.com\.br$/i.test(hostUrl) && credenciaisShopee(marcaId) && tags.shopee_subid) {
      const chave = `shp:${oferta.id}:${tags.shopee_subid}`;
      const cached = cacheLinkMultitag.get(chave);
      if (cached) {
        daLoja = cached;
      } else {
        const produto = urlBase && /(^|\.)shopee\.com\.br$/i.test(new URL(urlBase).hostname)
          ? urlBase
          : await produtoShopee(url);
        const novo = await gerarLinkCurtoShopee(produto, credenciaisShopee(marcaId), [
          "pegaoferta",
          tags.shopee_subid,
        ]);
        daLoja = novo.ok ? novo.link : url;
        if (novo.ok) salvarCacheMultitag(chave, daLoja);
      }
    }
    // 2. Amazon: troca em URL longa ou reconstroi a partir de url_original quando veio amzn.to
    else if (
      (oferta.loja === "amazon" || /(^|\.)(amazon\.[a-z.]+|amzn\.to)$/.test(hostUrl)) &&
      tags.amazon_tag &&
      (tags.origem.amazon === "destino" || tags.origem.amazon === "contexto")
    ) {
      if (/(^|\.)amazon\.[a-z.]+$/.test(hostUrl)) {
        daLoja = linkComRastreio(url, { amazon_tag: tags.amazon_tag });
      } else if (urlBase) {
        const chave = `amz:${oferta.id}:${tags.amazon_tag}`;
        const cached = cacheLinkMultitag.get(chave);
        if (cached) {
          daLoja = cached;
        } else {
          const convAmz = converterLinkAfiliado(urlBase, {
            amazon_tag: tags.amazon_tag,
            shopee_id: "",
            mercadolivre_tag: "",
            aliexpress_id: "",
            awin_id: "",
          });
          if (convAmz.convertido) {
            daLoja = convAmz.urlAfiliado;
            if (amazonCookieAtivo(marcaId)) {
              const curto = await encurtarAmazonSiteStripe(convAmz.urlAfiliado, marcaId);
              if (curto.ok && curto.link) daLoja = curto.link;
            }
            salvarCacheMultitag(chave, daLoja);
          }
        }
      }
    }
    // 3. Mercado Livre: troca em URL longa ou reconstroi a partir de url_original quando veio meli.la
    else if (
      (oferta.loja === "mercadolivre" || /(^|\.)(mercadoli[vb]re\.[a-z.]+|meli\.la)$/.test(hostUrl)) &&
      tags.ml_word &&
      tags.ml_tool &&
      (tags.origem.mercadolivre === "destino" || tags.origem.mercadolivre === "contexto")
    ) {
      if (/(^|\.)mercadoli[vb]re\.[a-z.]+$/.test(hostUrl) && !/\/sec\//i.test(url)) {
        daLoja = linkComRastreio(url, { ml_word: tags.ml_word, ml_tool: tags.ml_tool });
      } else if (urlBase) {
        const chave = `ml:${oferta.id}:${tags.ml_word}:${tags.ml_tool}`;
        const cached = cacheLinkMultitag.get(chave);
        if (cached) {
          daLoja = cached;
        } else {
          const convMl = converterLinkAfiliado(urlBase, {
            amazon_tag: "",
            shopee_id: "",
            mercadolivre_tag: `${tags.ml_word}|${tags.ml_tool}`,
            aliexpress_id: "",
            awin_id: "",
          });
          if (convMl.convertido) {
            daLoja = convMl.urlAfiliado;
            if (mercadoLivreCookieAtivo(marcaId)) {
              const curto = await encurtarMercadoLivre(urlBase, tags.ml_word, marcaId);
              if (curto.ok && curto.link && curto.link !== urlBase) daLoja = curto.link;
            }
            salvarCacheMultitag(chave, daLoja);
          }
        }
      }
    }
    // 4. AliExpress: gera link com tracking_id especifico do destino/contexto
    else if (
      (oferta.loja === "aliexpress" || /(^|\.)aliexpress\.(com|us)$/.test(hostUrl)) &&
      tags.aliexpress_tracking_id &&
      (tags.origem.aliexpress === "destino" || tags.origem.aliexpress === "contexto") &&
      urlBase &&
      aliexpressApiAtiva(marcaId)
    ) {
      const chave = `ali:${oferta.id}:${tags.aliexpress_tracking_id}`;
      const cached = cacheLinkMultitag.get(chave);
      if (cached) {
        daLoja = cached;
      } else {
        const rAli = await encurtarAliExpress(urlBase, marcaId, {
          aliexpress_tracking_id: tags.aliexpress_tracking_id,
        });
        if (rAli.ok && rAli.link && rAli.link !== urlBase) {
          daLoja = rAli.link;
          salvarCacheMultitag(chave, daLoja);
        }
      }
    }
    // 5. Fallback / Awin clickref
    else {
      daLoja = linkComRastreio(url, {
        amazon_tag: tags.amazon_tag,
        ml_word: tags.ml_word,
        ml_tool: tags.ml_tool,
        subid: tags.awin_clickref || tags.shopee_subid,
      });
    }
  } catch {
    daLoja = url;
  }
  // Story do Instagram nao tem link clicavel: quem clica vem pelo link na bio
  if (rede === "instagram" || rede === "vitrine") return daLoja;
  return encurtarSeLigado(oferta.id, jid, daLoja);
}

// ---------- Vendas que voltam das lojas ----------

function gravarVenda(v: { id: string; loja: string; subid: string; produto: string; valor: number; comissao: number; status: string; comprado_em: string }) {
  db()
    .prepare(
      `INSERT INTO vendas (id, loja, subid, produto, valor, comissao, status, comprado_em, sincronizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET subid = excluded.subid, produto = excluded.produto, valor = excluded.valor,
         comissao = excluded.comissao, status = excluded.status, sincronizado_em = excluded.sincronizado_em`
    )
    .run(v.id, v.loja, v.subid, v.produto.slice(0, 200), v.valor, v.comissao, v.status, v.comprado_em, new Date().toISOString());
}

type ResultadoSync = { ok: boolean; vendas: number; erro?: string; pulado?: string };

/** Awin: transacoes dos ultimos 30 dias (limite da API: 31 dias por consulta). */
async function sincronizarAwin(): Promise<ResultadoSync> {
  const token = (getConfigOperacao().awin_api_token || process.env.AWIN_API_TOKEN || "").trim();
  const marca = db().prepare("SELECT awin_id FROM marcas WHERE length(awin_id) > 0 ORDER BY criado_em ASC LIMIT 1").get() as
    | Pick<Marca, "awin_id">
    | undefined;
  const publisher = (marca?.awin_id || "").replace(/\D/g, "");
  if (!token || !publisher) return { ok: false, vendas: 0, pulado: "Sem token ou ID de publisher da Awin." };
  const data = (d: Date) => d.toISOString().slice(0, 19);
  const fim = new Date();
  const ini = new Date(fim.getTime() - 30 * 86_400_000);
  try {
    const res = await fetch(
      `https://api.awin.com/publishers/${publisher}/transactions/?startDate=${data(ini)}&endDate=${data(fim)}&timezone=UTC`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) }
    );
    if (res.status === 401 || res.status === 403) return { ok: false, vendas: 0, erro: "A Awin recusou o token." };
    if (!res.ok) return { ok: false, vendas: 0, erro: `Awin respondeu ${res.status}.` };
    const lista = (await res.json()) as Array<{
      id: number;
      transactionDate: string;
      commissionStatus?: string;
      advertiserId?: number;
      commissionAmount?: { amount?: number };
      saleAmount?: { amount?: number };
      clickRefs?: { clickRef?: string };
    }>;
    for (const t of lista) {
      gravarVenda({
        id: `awin:${t.id}`,
        loja: "awin",
        subid: limparSubId(t.clickRefs?.clickRef || ""),
        produto: t.advertiserId ? `Anunciante ${t.advertiserId}` : "Awin",
        valor: Number(t.saleAmount?.amount) || 0,
        comissao: Number(t.commissionAmount?.amount) || 0,
        status: t.commissionStatus || "",
        comprado_em: new Date(t.transactionDate).toISOString(),
      });
    }
    return { ok: true, vendas: lista.length };
  } catch (e) {
    return { ok: false, vendas: 0, erro: e instanceof Error ? e.message : "Falha ao falar com a Awin." };
  }
}

type NoShopee = {
  conversionId?: string | number;
  purchaseTime?: number;
  totalCommission?: string | number;
  utmContent?: string;
  orders?: Array<{ orderId?: string; orderStatus?: string; items?: Array<{ itemName?: string; itemPrice?: string | number; qty?: number }> }>;
};

/** Shopee: relatorio de conversoes dos ultimos 30 dias pela Open API. O sub-ID volta no utmContent. */
async function sincronizarShopee(subidsConhecidos: Set<string>): Promise<ResultadoSync> {
  if (!credenciaisShopee()) return { ok: false, vendas: 0, pulado: "Sem AppID e Secret da Shopee." };
  const fim = Math.floor(Date.now() / 1000);
  const ini = fim - 30 * 86_400;
  let scroll = "";
  let total = 0;
  for (let pagina = 0; pagina < 20; pagina++) {
    const r = await consultaShopee<{ conversionReport: { nodes: NoShopee[]; pageInfo: { hasNextPage: boolean; scrollId?: string } } }>(
      `{conversionReport(purchaseTimeStart:${ini},purchaseTimeEnd:${fim},limit:500${scroll ? `,scrollId:${JSON.stringify(scroll)}` : ""}){nodes{conversionId purchaseTime totalCommission utmContent orders{orderId orderStatus items{itemName itemPrice qty}}} pageInfo{hasNextPage scrollId}}}`
    );
    if (!r.ok) return { ok: false, vendas: total, erro: `Relatório da Shopee: ${r.erro}` };
    const { nodes, pageInfo } = r.data.conversionReport;
    for (const n of nodes) {
      // utmContent traz os sub-IDs juntos (ex.: "pegaoferta-igappkorely---"): fica o que for de um canal
      const partes = String(n.utmContent || "").split(/[-,|]/).map(limparSubId).filter(Boolean);
      const subid = partes.find((p) => subidsConhecidos.has(p)) || partes.find((p) => p !== "pegaoferta") || "";
      const itens = (n.orders || []).flatMap((o) => o.items || []);
      gravarVenda({
        id: `shopee:${n.conversionId}`,
        loja: "shopee",
        subid,
        produto: itens[0]?.itemName || "Pedido Shopee",
        valor: itens.reduce((t, i) => t + (Number(i.itemPrice) || 0) * (Number(i.qty) || 1), 0),
        comissao: Number(n.totalCommission) || 0,
        status: n.orders?.[0]?.orderStatus || "",
        comprado_em: new Date((Number(n.purchaseTime) || fim) * 1000).toISOString(),
      });
      total++;
    }
    if (!pageInfo?.hasNextPage || !pageInfo.scrollId) break;
    scroll = pageInfo.scrollId;
  }
  return { ok: true, vendas: total };
}

export async function sincronizarVendas(subidsConhecidos: Set<string>) {
  const [awin, shopee] = await Promise.all([sincronizarAwin(), sincronizarShopee(subidsConhecidos)]);
  db()
    .prepare("INSERT INTO configuracoes (chave, valor) VALUES ('rastreio_ultima_sync', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor")
    .run(new Date().toISOString());
  return { awin, shopee };
}

export function ultimaSincronizacao(): string {
  return (db().prepare("SELECT valor FROM configuracoes WHERE chave = 'rastreio_ultima_sync'").get() as { valor: string } | undefined)?.valor || "";
}

export function vendasDesde(desde: string) {
  return db()
    .prepare("SELECT * FROM vendas WHERE comprado_em >= ? ORDER BY comprado_em DESC")
    .all(desde) as Array<{ id: string; loja: string; subid: string; produto: string; valor: number; comissao: number; status: string; comprado_em: string }>;
}
