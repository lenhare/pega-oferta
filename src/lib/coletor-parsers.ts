/**
 * Parsers puros para payloads das APIs oficiais e portais coletados por coletor.ts.
 * Isolados sem dependencias de SQLite/Next para permitir testes de contrato rapidos.
 */

export interface FiltrosUrlColetor {
  keywords: string[];
  minDiscount: number;
  minCommission: number;
  page: number | null;
}

export function lerFiltrosUrlColetor(urlStr: string): FiltrosUrlColetor {
  const vazio: FiltrosUrlColetor = {
    keywords: [],
    minDiscount: 0,
    minCommission: 0,
    page: null,
  };
  if (!urlStr) return vazio;
  try {
    const u = new URL(urlStr);
    const qRaw = (u.searchParams.get("q") || u.searchParams.get("keywords") || "").trim();
    const keywords = qRaw
      ? qRaw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const minDiscount = Math.max(0, Math.min(95, Number(u.searchParams.get("min_discount") || "0") || 0));
    const minCommission = Math.max(0, Math.min(95, Number(u.searchParams.get("min_commission") || "0") || 0));
    const pageRaw = u.searchParams.get("page");
    const pageNum = pageRaw && pageRaw !== "auto" ? Number(pageRaw) : NaN;
    const page = Number.isInteger(pageNum) && pageNum >= 1 ? pageNum : null;
    return { keywords, minDiscount, minCommission, page };
  } catch {
    return vazio;
  }
}

export interface PromobitCouponRaw {
  couponCode?: string | null;
  couponDiscount?: string | null;
  couponTitle?: string | null;
  couponInstructions?: string | null;
  storeName?: string | null;
  storeDomain?: string | null;
}

export interface PromobitCouponNormalizado {
  codigo: string;
  storeName: string;
  storeDomain: string;
  descricao: string;
}

function extrairListaCupons(val: unknown): PromobitCouponRaw[] {
  if (Array.isArray(val)) return val as PromobitCouponRaw[];
  if (val && typeof val === "object" && Array.isArray((val as { coupons?: unknown }).coupons)) {
    return (val as { coupons: PromobitCouponRaw[] }).coupons;
  }
  return [];
}

/**
 * Extrai e deduplica cupons de qualquer formato do pageProps do Promobit
 * (array direto ou objeto `{ coupons: [...], after: ... }`).
 */
export function extrairCuponsPromobitPayload(pageProps: {
  serverCoupons?: unknown;
  coupons?: unknown;
  initialCoupons?: unknown;
}): PromobitCouponNormalizado[] {
  const brutos = [
    ...extrairListaCupons(pageProps.serverCoupons),
    ...extrairListaCupons(pageProps.coupons),
    ...extrairListaCupons(pageProps.initialCoupons),
  ];

  const vistos = new Set<string>();
  const saida: PromobitCouponNormalizado[] = [];
  for (const c of brutos) {
    const codigo = (c.couponCode || "").trim().toUpperCase();
    if (!codigo || codigo.length < 4) continue;
    const storeName = (c.storeName || "").trim();
    const storeDomain = (c.storeDomain || "").trim();
    const chave = `${storeDomain.toLowerCase() || storeName.toLowerCase()}:${codigo}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const descBase =
      (c.couponTitle || "").trim() ||
      (c.couponDiscount || "").trim() ||
      (c.couponInstructions || "").trim() ||
      `Cupom ${storeName}`;
    saida.push({
      codigo,
      storeName,
      storeDomain,
      descricao: `${storeName ? `${storeName} · ` : ""}${descBase}`.trim(),
    });
  }
  return saida;
}

export interface ShopeeNodeRaw {
  itemId?: number | string;
  productName?: string;
  priceMin?: string | number;
  priceMax?: string | number;
  priceDiscountRate?: number;
  imageUrl?: string;
  offerLink?: string;
  productLink?: string;
  commissionRate?: string | number;
}

export interface ShopeeOfertaNormalizada {
  itemId: string;
  titulo: string;
  preco: number;
  precoAntigo: number | null;
  descontoPct: number | null;
  comissaoPct: number;
  urlOriginal: string;
  urlAfiliado: string;
  imagemUrl: string;
}

export function normalizarOfertasShopeePayload(
  nodes: ShopeeNodeRaw[],
  filtros?: { minDiscount?: number; minCommission?: number }
): ShopeeOfertaNormalizada[] {
  const minDiscount = filtros?.minDiscount || 0;
  const minCommission = filtros?.minCommission || 0;
  const saida: ShopeeOfertaNormalizada[] = [];

  for (const n of nodes) {
    const titulo = (n.productName || "").trim();
    const preco = Number(n.priceMin) || 0;
    const urlOriginal = (n.productLink || "").trim();
    const urlAfiliado = (n.offerLink || urlOriginal).trim();
    if (!titulo || !urlOriginal || preco <= 0) continue;

    const descRate = Number(n.priceDiscountRate || 0);
    let precoAntigo: number | null = null;
    if (descRate > 0 && descRate < 95) {
      precoAntigo = Math.round((preco / (1 - descRate / 100)) * 100) / 100;
    } else if (Number(n.priceMax) > preco) {
      precoAntigo = Number(n.priceMax);
    }
    const descontoPct =
      descRate > 0
        ? Math.round(descRate)
        : precoAntigo && precoAntigo > preco
          ? Math.round(((precoAntigo - preco) / precoAntigo) * 100)
          : null;

    const rawComm = Number(n.commissionRate || 0);
    const comissaoPct = Number.isFinite(rawComm) ? (rawComm <= 1 ? rawComm * 100 : rawComm) : 0;

    if (minDiscount > 0 && (descontoPct || 0) < minDiscount) continue;
    if (minCommission > 0 && comissaoPct < minCommission) continue;

    saida.push({
      itemId: n.itemId !== undefined && n.itemId !== null ? String(n.itemId) : "",
      titulo,
      preco,
      precoAntigo,
      descontoPct,
      comissaoPct: Math.round(comissaoPct * 100) / 100,
      urlOriginal,
      urlAfiliado,
      imagemUrl: (n.imageUrl || "").trim(),
    });
  }
  return saida;
}

export interface AwinPromotionRaw {
  promotionId?: number | string;
  type?: string;
  title?: string;
  description?: string;
  voucher?: { code?: string };
  advertiser?: { id?: number; name?: string };
  url?: string;
  urlTracking?: string;
  startDate?: string;
}

export interface AwinPromotionNormalizada {
  promotionId: string;
  anunciante: string;
  titulo: string;
  descricao: string;
  cupom: string;
  urlOriginal: string;
  urlAfiliado: string;
  criadoEm: string;
}

export function normalizarPromocoesAwinPayload(itens: AwinPromotionRaw[]): AwinPromotionNormalizada[] {
  const saida: AwinPromotionNormalizada[] = [];
  for (const it of itens) {
    const anunciante = (it.advertiser?.name || "").trim();
    const tituloBruto = (it.title || it.description || "").trim();
    const titulo = (
      anunciante && tituloBruto && !tituloBruto.toLowerCase().includes(anunciante.toLowerCase())
        ? `${anunciante}: ${tituloBruto}`
        : tituloBruto
    ).trim();
    const urlTracking = (it.urlTracking || "").trim();
    const urlOriginal = (it.url || urlTracking).trim();
    const cupom = (it.voucher?.code || "").trim().toUpperCase();
    if (!titulo && !cupom) continue;

    const criadoEm =
      it.startDate && !Number.isNaN(Date.parse(it.startDate))
        ? new Date(it.startDate).toISOString()
        : new Date().toISOString();

    saida.push({
      promotionId: it.promotionId !== undefined && it.promotionId !== null ? String(it.promotionId) : "",
      anunciante,
      titulo,
      descricao: (it.description || "").trim(),
      cupom,
      urlOriginal,
      urlAfiliado: urlTracking || urlOriginal,
      criadoEm,
    });
  }
  return saida;
}

export interface AliExpressHotProductRaw {
  product_id?: number | string;
  product_title?: string;
  product_detail_url?: string;
  promotion_link?: string;
  product_main_image_url?: string;
  target_sale_price?: string | number;
  sale_price?: string | number;
  target_original_price?: string | number;
  original_price?: string | number;
  discount?: string | number;
  commission_rate?: string | number;
  shop_title?: string;
}

export interface AliExpressOfertaNormalizada {
  productId: string;
  titulo: string;
  preco: number;
  precoAntigo: number | null;
  descontoPct: number | null;
  comissaoPct: number;
  urlOriginal: string;
  urlAfiliado: string;
  imagemUrl: string;
  lojaNome: string;
}

function parseNumAli(v: string | number | undefined): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(String(v || "").replace(",", ".").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function normalizarProdutosAliExpressPayload(
  produtos: AliExpressHotProductRaw[],
  filtros?: { minDiscount?: number; minCommission?: number }
): AliExpressOfertaNormalizada[] {
  const minDiscount = filtros?.minDiscount || 0;
  const minCommission = filtros?.minCommission || 0;
  const saida: AliExpressOfertaNormalizada[] = [];

  for (const p of produtos) {
    const productId = p.product_id !== undefined && p.product_id !== null ? String(p.product_id).trim() : "";
    const titulo = (p.product_title || "").trim();
    const preco = parseNumAli(p.target_sale_price ?? p.sale_price);
    const urlOriginal =
      (p.product_detail_url || "").trim() ||
      (productId ? `https://pt.aliexpress.com/item/${productId}.html` : "");
    const urlAfiliado = (p.promotion_link || urlOriginal).trim();
    if (!titulo || !urlOriginal || preco <= 0) continue;

    const origRaw = parseNumAli(p.target_original_price ?? p.original_price);
    const precoAntigo = origRaw > preco ? origRaw : null;
    const discRaw = parseNumAli(p.discount);
    const descontoPct =
      discRaw > 0
        ? Math.round(discRaw)
        : precoAntigo && precoAntigo > preco
          ? Math.round(((precoAntigo - preco) / precoAntigo) * 100)
          : null;

    const comissaoPct = parseNumAli(p.commission_rate);
    if (minDiscount > 0 && (descontoPct || 0) < minDiscount) continue;
    if (minCommission > 0 && comissaoPct < minCommission) continue;

    saida.push({
      productId,
      titulo,
      preco,
      precoAntigo,
      descontoPct,
      comissaoPct,
      urlOriginal,
      urlAfiliado,
      imagemUrl: (p.product_main_image_url || "").trim(),
      lojaNome: (p.shop_title || "").trim(),
    });
  }
  return saida;
}
