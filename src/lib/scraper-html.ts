/**
 * Extracao pura de metadados de produto (foto, titulo, preco atual e antigo) a partir de HTML e URL.
 * Sem dependencias externas para poder ser testado direto com `npm test`.
 */

export interface MetadadosProduto {
  imagemUrl: string;
  tituloPagina: string;
  precoAtual: number;
  precoAntigo: number;
  descontoCupomLabel?: string;
}

export function decodificarEntidadesHtml(str: string): string {
  return (str || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, dec) => {
      const n = Number(dec);
      return Number.isFinite(n) ? String.fromCodePoint(n) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : "";
    });
}

export function parseNumeroPreco(raw: string): number {
  const limpo = String(raw || "")
    .trim()
    .replace(/[^\d.,]/g, "");
  if (!limpo) return 0;
  // Formato BR com centavos: 1.299,90 ou 579,00
  if (/,\d{1,2}$/.test(limpo)) {
    const n = Number(limpo.replace(/\./g, "").replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }
  // Formato BR milhar sem centavos: 1.049 ou 12.999
  if (/^\d{1,3}(?:\.\d{3})+$/.test(limpo)) {
    const n = Number(limpo.replace(/\./g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  // Formato US/JSON: 719.10 ou 1,299.90
  const n = Number(limpo.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** Detecta URLs de bloqueio, verificacao de conta, login ou erro das lojas. */
export function ehUrlBloqueio(url: string): boolean {
  if (!url) return false;
  return /\/(gz\/account-verification|captcha|errors\/validateCaptcha|ap\/signin|login|signin|identification|unsupported|verify|web-risk-verification|security-check)(\.|\/|\?|$)/i.test(
    url
  );
}

/** Detecta titulos genericos de home, bloqueio ou erro que nunca devem virar titulo de oferta. */
export function ehTituloGenericoOuBloqueado(titulo: string): boolean {
  const t = (titulo || "").trim().toLowerCase();
  if (!t || t.length < 3) return true;
  const genericos = [
    /^mercado\s*li[vb]re(?:\s+brasil)?$/i,
    /^seguran[çc]a\s*[—–\-|]\s*mercado\s*li[vb]re/i,
    /^amazon\.com(?:\.br)?(?:\s*[:|\-–—]\s*.*)?$/i,
    /^shopee(?:\s+brasil)?(?:\s*[|:\-–—]\s*ofertas\s+incr[ií]veis.*)?$/i,
    /^aliexpress(?:\s*[|:\-–—].*)?$/i,
    /^robot\s+check$/i,
    /^access\s+denied$/i,
    /^error:\s*the\s+request\s+could\s+not\s+be\s+satisfied/i,
    /^403\s+(?:forbidden|error)/i,
    /^50[0234]\s+/i,
    /^bad\s+gateway$/i,
    /^service\s+unavailable$/i,
    /^just\s+a\s+moment/i,
    /^attention\s+required/i,
    /^sorry!\s*something\s+went\s+wrong/i,
    /^n[ãa]o\s+foi\s+poss[íi]vel\s+encontrar\s+esta\s+p[áa]gina/i,
    /^page\s+not\s+found$/i,
    /^404\b/i,
    /^verifique\s+sua\s+conta/i,
    /^fa[çc]a\s+login/i,
  ];
  return genericos.some((r) => r.test(t));
}

/** Extrai shopId e itemId de qualquer formato de URL de produto da Shopee. */
export function extrairItemIdShopee(url: string): { shopId: string; itemId: string } | null {
  if (!url) return null;
  const padroes = [
    /-i\.(\d+)\.(\d+)/,
    /\/product\/(\d+)\/(\d+)/i,
    /\/opaanlp\/(\d+)\/(\d+)/i,
    /\/universal-link\/product\/(\d+)\/(\d+)/i,
  ];
  for (const r of padroes) {
    const m = url.match(r);
    if (m && m[1] && m[2]) {
      return { shopId: m[1], itemId: m[2] };
    }
  }
  return null;
}

/**
 * Fallback de ultimo recurso: transforma o slug da URL em titulo legivel
 * quando a loja bloqueia a leitura da pagina (ex.: /celular-samsung-a07/p/MLB123).
 */
export function extrairTituloDoSlugUrl(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    let slug = "";

    if (/mercadoli[vb]re/.test(host)) {
      const mCat = u.pathname.match(/^\/([^/]+)\/(?:p|up)\/MLBU?\d+/i);
      const mItem = u.pathname.match(/^\/MLB-\d+-([^/]+?)(?:-[_-]JM)?$/i);
      slug = mCat?.[1] || mItem?.[1] || "";
    } else if (/amazon\./.test(host)) {
      const m = u.pathname.match(/^\/([^/]+)\/(?:dp|gp\/product)\/[A-Z0-9]{10}/i);
      slug = m?.[1] || "";
    } else if (/shopee\./.test(host)) {
      const m = u.pathname.match(/^\/([^/]+)-i\.\d+\.\d+/i);
      slug = m?.[1] || "";
    } else if (/kabum\.com\.br/.test(host)) {
      const m = u.pathname.match(/^\/produto\/\d+\/([^/?#]+)/i);
      slug = m?.[1] || "";
    }

    if (!slug) return "";
    const limpo = decodeURIComponent(slug)
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (limpo.length < 6) return "";
    return limpo.charAt(0).toUpperCase() + limpo.slice(1);
  } catch {
    return "";
  }
}

function limparTituloPagina(raw: string): string {
  const limpo = decodificarEntidadesHtml(raw)
    .replace(/\s+/g, " ")
    .replace(/\s*\|\s*Amazon(?:\.com(?:\.br)?)?.*$/i, "")
    .replace(/\s*:\s*Amazon\.com(?:\.br)?.*$/i, "")
    .replace(/^Amazon\.com(?:\.br)?\s*[:\-–—]\s*/i, "")
    .replace(/\s*\|\s*Mercado\s*Li[vb]re.*$/i, "")
    .replace(/\s*\|\s*Parcelamento\s+sem\s+juros.*$/i, "")
    .replace(/\s*\|\s*Frete\s+gr[áa]tis.*$/i, "")
    .replace(/\s*-\s*R\$\s*[\d.,]+$/i, "")
    .replace(/\s*\|\s*Shopee.*$/i, "")
    .replace(/\s*[-–—|]\s*AliExpress.*$/i, "")
    .replace(/\s*\|\s*KaBuM!?.*$/i, "")
    .trim();
  return ehTituloGenericoOuBloqueado(limpo) ? "" : limpo;
}

function imagemValida(url: string): string {
  let u = decodificarEntidadesHtml((url || "").trim()).replace(/\\\//g, "/");
  if (u.startsWith("//")) u = `https:${u}`;
  if (!/^https?:\/\//i.test(u)) return "";
  if (/^(?:data:|javascript:)/i.test(u)) return "";
  // Ignora sprites, icones minusculos, placeholders e logos de erro
  if (/(transparent-pixel|spacer\.gif|favicon|sprite|grey-pixel|1x1|amazon_logo|mercadolibre_logo)/i.test(u)) {
    return "";
  }
  return u;
}

function extrairMetaConteudo(html: string, attrName: string, attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const r1 = new RegExp(
    `<meta\\b[^>]*\\b${attrName}=["']${escaped}["'][^>]*\\bcontent=["']([^"']+)["']`,
    "i"
  );
  const r2 = new RegExp(
    `<meta\\b[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b${attrName}=["']${escaped}["']`,
    "i"
  );
  const m = html.match(r1) || html.match(r2);
  return m?.[1] ? decodificarEntidadesHtml(m[1]).trim() : "";
}

function extrairDeJsonLd(html: string): Partial<MetadadosProduto> {
  const out: Partial<MetadadosProduto> = {};
  const scripts = html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);

  const visitar = (obj: unknown) => {
    if (!obj || typeof obj !== "object") return;
    if (Array.isArray(obj)) {
      for (const item of obj) visitar(item);
      return;
    }
    const rec = obj as Record<string, unknown>;
    if (rec["@graph"]) visitar(rec["@graph"]);

    const tipo = String(rec["@type"] || "").toLowerCase();
    const ehProduto = tipo === "product" || tipo === "productgroup" || tipo.includes("product");
    if (ehProduto) {
      if (!out.tituloPagina && typeof rec.name === "string") {
        const t = limparTituloPagina(rec.name);
        if (t) out.tituloPagina = t;
      }
      if (!out.imagemUrl && rec.image) {
        const candidatos: string[] = [];
        if (typeof rec.image === "string") candidatos.push(rec.image);
        else if (Array.isArray(rec.image)) {
          for (const it of rec.image) {
            if (typeof it === "string") candidatos.push(it);
            else if (it && typeof it === "object" && typeof (it as { url?: unknown }).url === "string") {
              candidatos.push((it as { url: string }).url);
            }
          }
        } else if (typeof rec.image === "object" && typeof (rec.image as { url?: unknown }).url === "string") {
          candidatos.push((rec.image as { url: string }).url);
        }
        for (const c of candidatos) {
          const ok = imagemValida(c);
          if (ok) {
            out.imagemUrl = ok;
            break;
          }
        }
      }
      if (rec.offers) {
        const offers = Array.isArray(rec.offers) ? rec.offers : [rec.offers];
        for (const ofr of offers) {
          if (!ofr || typeof ofr !== "object") continue;
          const o = ofr as Record<string, unknown>;
          if (!out.precoAtual) {
            const p = parseNumeroPreco(String(o.price ?? o.lowPrice ?? ""));
            if (p >= 1 && p <= 200_000) out.precoAtual = p;
          }
          if (!out.precoAntigo && o.highPrice !== undefined) {
            const h = parseNumeroPreco(String(o.highPrice));
            if (h > (out.precoAtual || 0) && h <= 250_000) out.precoAntigo = h;
          }
        }
      }
    }
  };

  for (const m of scripts) {
    const raw = (m[1] || "").trim();
    if (!raw) continue;
    try {
      visitar(JSON.parse(raw));
    } catch {
      /* JSON-LD malformado */
    }
  }
  return out;
}

function extrairAmazonDeHtml(html: string): Partial<MetadadosProduto> {
  const out: Partial<MetadadosProduto> = {};

  // Imagem: prioriza hiRes / data-old-hires / landingImage / large (imagens limpas do produto)
  const imgCandidatos = [
    html.match(/"hiRes"\s*:\s*"(https?:\/\/[^"]+)"/i)?.[1],
    html.match(/data-old-hires=["'](https?:\/\/[^"']+)["']/i)?.[1],
    html.match(/id=["']landingImage["'][^>]+src=["'](https?:\/\/[^"']+)["']/i)?.[1],
    html.match(/"large"\s*:\s*"(https?:\/\/m\.media-amazon\.com\/images\/I\/[^"]+)"/i)?.[1],
    html.match(/data-a-dynamic-image=["']\{&quot;(https?:\/\/[^&]+)&quot;/i)?.[1],
  ];
  for (const c of imgCandidatos) {
    const ok = c ? imagemValida(c) : "";
    if (ok) {
      out.imagemUrl = ok;
      break;
    }
  }

  // Titulo: #productTitle > meta[name="title"] > og:title
  const titleSpan = html.match(/<span[^>]+id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i)?.[1];
  if (titleSpan) {
    const t = limparTituloPagina(titleSpan.replace(/<[^>]+>/g, " "));
    if (t) out.tituloPagina = t;
  }
  if (!out.tituloPagina) {
    const metaTitle = extrairMetaConteudo(html, "name", "title");
    const t = limparTituloPagina(metaTitle);
    if (t) out.tituloPagina = t;
  }

  // Preco atual: .priceToPay (bloco oficial do preco a pagar na Amazon)
  const priceToPay = html.match(
    /priceToPay[\s\S]{0,600}?a-price-whole[^>]*>([\d.]+)[\s\S]{0,160}?a-price-fraction[^>]*>(\d{2})/i
  );
  if (priceToPay) {
    const p = parseNumeroPreco(`${priceToPay[1]},${priceToPay[2]}`);
    if (p >= 1 && p <= 200_000) out.precoAtual = p;
  }
  if (!out.precoAtual) {
    const coreOffscreen = html.match(
      /corePrice(?:Display_desktop)?_feature_div[\s\S]{0,1200}?a-offscreen[^>]*>\s*R\$\s*([\d.]+,\d{2})/i
    );
    if (coreOffscreen) {
      const p = parseNumeroPreco(coreOffscreen[1]);
      if (p >= 1 && p <= 200_000) out.precoAtual = p;
    }
  }
  if (!out.precoAtual) {
    const priceAmount = html.match(/"priceAmount"\s*:\s*(\d+(?:\.\d{1,2})?)/i);
    if (priceAmount) {
      const p = parseNumeroPreco(priceAmount[1]);
      if (p >= 1 && p <= 200_000) out.precoAtual = p;
    }
  }

  // Preco antigo: .basisPrice
  const basisPrice = html.match(/basisPrice[\s\S]{0,600}?a-offscreen[^>]*>\s*R\$\s*([\d.]+,\d{2})/i);
  if (basisPrice) {
    const old = parseNumeroPreco(basisPrice[1]);
    if (old > (out.precoAtual || 0) && old <= 250_000) out.precoAntigo = old;
  }

  // Cupom aplicavel na pagina da Amazon (ex.: "Aplicar cupom de 15%" ou "Cupom de R$ 50,00")
  if (out.precoAtual && out.precoAtual > 0) {
    const couponMatch = html.match(
      /(?:class|id)=["'][^"']*(?:couponBadge|applicable_coupon_message|applicable-coupon-label|promoPriceBlockMessage|coupon-badge-container|couponText)[^"']*["'][^>]*>([\s\S]{0,400}?)<\/(?:span|div|label)>/i
    );
    const couponText = couponMatch
      ? decodificarEntidadesHtml(couponMatch[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
      : "";
    if (couponText) {
      const pctMatch = couponText.match(/(\d{1,2})\s*%/);
      const valMatch = couponText.match(/R\$\s*([\d.]+(?:,\d{2})?)/i);
      if (pctMatch) {
        const pct = Number(pctMatch[1]);
        if (pct > 0 && pct < 95) {
          const comCupom = Number((out.precoAtual * (1 - pct / 100)).toFixed(2));
          if (comCupom >= 1 && comCupom < out.precoAtual) {
            if (!out.precoAntigo || out.precoAtual > out.precoAntigo) out.precoAntigo = out.precoAtual;
            out.precoAtual = comCupom;
            out.descontoCupomLabel = `Cupom ${pct}% OFF`;
          }
        }
      } else if (valMatch) {
        const val = parseNumeroPreco(valMatch[1]);
        if (val > 0 && val < out.precoAtual) {
          const comCupom = Number((out.precoAtual - val).toFixed(2));
          if (comCupom >= 1) {
            if (!out.precoAntigo || out.precoAtual > out.precoAntigo) out.precoAntigo = out.precoAtual;
            out.precoAtual = comCupom;
            out.descontoCupomLabel = `Cupom R$ ${val.toFixed(2).replace(".", ",")} OFF`;
          }
        }
      }
    }
  }

  return out;
}

function extrairStorefrontSocialML(html: string): Partial<MetadadosProduto> {
  const out: Partial<MetadadosProduto> = {};
  const idx = html.indexOf("_n.ctx.r=");
  if (idx === -1) return out;

  const startOfJson = html.slice(idx + 9);
  let openBraces = 0;
  let endIdx = -1;
  let inString = false;
  let escapeNext = false;
  for (let i = 0; i < startOfJson.length; i++) {
    const ch = startOfJson[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === "\\") {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === "{") openBraces++;
      else if (ch === "}") {
        openBraces--;
        if (openBraces === 0) {
          endIdx = i;
          break;
        }
      }
    }
  }

  if (endIdx === -1) return out;

  let parsedState: Record<string, unknown> | null = null;
  try {
    parsedState = JSON.parse(startOfJson.slice(0, endIdx + 1)) as Record<string, unknown>;
  } catch {
    return out;
  }

  // Descobre o item_id/product_id compartilhado na vitrine /social/
  const appProps = parsedState?.appProps as Record<string, unknown> | undefined;
  const pageProps = appProps?.pageProps as Record<string, unknown> | undefined;
  const melidataSocial = pageProps?.melidataSocial as { event_data?: { item_id?: string } } | undefined;
  const dataTrack = pageProps?.data as
    | { track?: { page_view?: { affiliates_event?: { event_data?: { item_id?: string } } } } }
    | undefined;

  let targetId =
    melidataSocial?.event_data?.item_id ||
    dataTrack?.track?.page_view?.affiliates_event?.event_data?.item_id ||
    "";

  if (!targetId) {
    const itemIdMatch = html.match(/"item_id"\s*:\s*["'](MLB\d+)["']/i);
    const prodIdMatch = html.match(/"product_id"\s*:\s*["'](MLB\d+)["']/i);
    targetId = itemIdMatch?.[1] || prodIdMatch?.[1] || "";
  }

  type Polycard = {
    metadata?: { id?: string; product_id?: string; pid?: string; user_product_id?: string };
    components?: Array<{
      type?: string;
      title?: { text?: string };
      price?: {
        current_price?: { value?: number | string };
        previous_price?: { value?: number | string };
      };
    }>;
    pictures?: { pictures?: Array<{ id?: string; unique_id?: string; url?: string }> };
  };

  const cleanTarget = targetId.replace(/^ML[A-Z]P?U?/i, "");
  let primeiroPolycard: Polycard | null = null;

  const findProductInState = (obj: unknown): Polycard | null => {
    if (!obj || typeof obj !== "object") return null;
    if (Array.isArray(obj)) {
      for (const el of obj) {
        const hit = findProductInState(el);
        if (hit) return hit;
      }
      return null;
    }
    const rec = obj as Record<string, unknown>;
    if (rec.metadata && typeof rec.metadata === "object" && Array.isArray(rec.components)) {
      const poly = rec as unknown as Polycard;
      if (!primeiroPolycard) primeiroPolycard = poly;
      if (cleanTarget) {
        const md = poly.metadata || {};
        const candidatos = [md.id, md.product_id, md.pid, md.user_product_id]
          .filter(Boolean)
          .map((x) => String(x).replace(/^ML[A-Z]P?U?/i, ""));
        if (candidatos.includes(cleanTarget)) return poly;
      }
    }
    for (const key of Object.keys(rec)) {
      const hit = findProductInState(rec[key]);
      if (hit) return hit;
    }
    return null;
  };

  const polycard = findProductInState(parsedState) || primeiroPolycard;
  if (!polycard) return out;

  if (Array.isArray(polycard.components)) {
    const titleComp = polycard.components.find((c) => c.type === "title");
    if (titleComp?.title?.text) {
      const t = limparTituloPagina(titleComp.title.text);
      if (t) out.tituloPagina = t;
    }
    const priceComp = polycard.components.find((c) => c.type === "price");
    if (priceComp?.price?.current_price?.value !== undefined) {
      const p = parseNumeroPreco(String(priceComp.price.current_price.value));
      if (p >= 1 && p <= 200_000) out.precoAtual = p;
    }
    if (priceComp?.price?.previous_price?.value !== undefined) {
      const old = parseNumeroPreco(String(priceComp.price.previous_price.value));
      if (old > (out.precoAtual || 0) && old <= 250_000) out.precoAntigo = old;
    }
  }

  const pic = polycard.pictures?.pictures?.[0];
  if (pic) {
    const picId = pic.id || pic.unique_id;
    const rawImg = picId ? `https://http2.mlstatic.com/D_NQ_NP_${picId}-O.webp` : pic.url || "";
    const ok = imagemValida(rawImg);
    if (ok) out.imagemUrl = ok;
  }

  return out;
}

function extrairMercadoLivreDeHtml(html: string): Partial<MetadadosProduto> {
  const out: Partial<MetadadosProduto> = html.includes("_n.ctx.r=") ? extrairStorefrontSocialML(html) : {};

  // Titulo: h1.ui-pdp-title
  if (!out.tituloPagina) {
    const h1 = html.match(/<h1[^>]*class=["'][^"']*ui-pdp-title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1];
    if (h1) {
      const t = limparTituloPagina(h1.replace(/<[^>]+>/g, " "));
      if (t) out.tituloPagina = t;
    }
  }

  // Imagem: og:image ou galeria mlstatic
  if (!out.imagemUrl) {
    const ogImg = extrairMetaConteudo(html, "property", "og:image");
    if (ogImg) {
      const ok = imagemValida(ogImg);
      if (ok) out.imagemUrl = ok;
    }
  }
  if (!out.imagemUrl) {
    const mlImg = html.match(/https:\/\/http2\.mlstatic\.com\/D_(?:NQ_NP|Q_NP)_[^"'\s<>]+?\.(?:webp|jpg|jpeg)/i)?.[0];
    if (mlImg) out.imagemUrl = imagemValida(mlImg);
  }

  // Preco atual: meta itemprop="price" ou .ui-pdp-price__second-line
  if (!out.precoAtual) {
    const metaPrice = extrairMetaConteudo(html, "itemprop", "price");
    if (metaPrice) {
      const p = parseNumeroPreco(metaPrice);
      if (p >= 1 && p <= 200_000) out.precoAtual = p;
    }
  }
  if (!out.precoAtual) {
    const secondLine = html.match(
      /ui-pdp-price__second-line[\s\S]{0,800}?andes-money-amount__fraction[^>]*>([\d.]+)<(?:[\s\S]{0,200}?andes-money-amount__cents[^>]*>(\d{2})<)?/i
    );
    if (secondLine) {
      const p = parseNumeroPreco(secondLine[2] ? `${secondLine[1]},${secondLine[2]}` : secondLine[1]);
      if (p >= 1 && p <= 200_000) out.precoAtual = p;
    }
  }
  if (!out.precoAtual) {
    // Paginas /up/MLBU ou mobile podem trazer o preco no bloco principal sem __second-line ou em meta og:title / og:description
    const mainPrice = html.match(
      /ui-pdp-price__main-container[\s\S]{0,1200}?andes-money-amount(?!\s*andes-money-amount--previous)[^>]*>[\s\S]{0,400}?andes-money-amount__fraction[^>]*>([\d.]+)<(?:[\s\S]{0,200}?andes-money-amount__cents[^>]*>(\d{2})<)?/i
    );
    if (mainPrice) {
      const p = parseNumeroPreco(mainPrice[2] ? `${mainPrice[1]},${mainPrice[2]}` : mainPrice[1]);
      if (p >= 1 && p <= 200_000) out.precoAtual = p;
    }
  }
  if (!out.precoAtual) {
    const metasTexto = [
      extrairMetaConteudo(html, "property", "og:title"),
      extrairMetaConteudo(html, "name", "twitter:title"),
      extrairMetaConteudo(html, "property", "og:description"),
      extrairMetaConteudo(html, "name", "description"),
    ];
    for (const txt of metasTexto) {
      const m = txt.match(/R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)/i);
      if (m?.[1]) {
        const p = parseNumeroPreco(m[1]);
        if (p >= 1 && p <= 200_000) {
          out.precoAtual = p;
          break;
        }
      }
    }
  }

  // Preco antigo: prioriza o bloco principal do produto (.ui-pdp-price) para nao pegar de carrossel/relacionados
  const prev =
    html.match(
      /ui-pdp-price[\s\S]{0,1200}?andes-money-amount--previous[\s\S]{0,400}?andes-money-amount__fraction[^>]*>([\d.]+)<(?:[\s\S]{0,160}?andes-money-amount__cents[^>]*>(\d{2})<)?/i
    ) ||
    html.match(
      /andes-money-amount--previous[\s\S]{0,400}?andes-money-amount__fraction[^>]*>([\d.]+)<(?:[\s\S]{0,160}?andes-money-amount__cents[^>]*>(\d{2})<)?/i
    );
  if (prev) {
    const old = parseNumeroPreco(prev[2] ? `${prev[1]},${prev[2]}` : prev[1]);
    if (old > (out.precoAtual || 0) && old <= 250_000) out.precoAntigo = old;
  }
  if (!out.precoAntigo) {
    const orig = html.match(/"original_price"\s*:\s*(\d+(?:\.\d{1,2})?)/i);
    if (orig) {
      const old = parseNumeroPreco(orig[1]);
      if (old > (out.precoAtual || 0) && old <= 250_000) out.precoAntigo = old;
    }
  }

  // Cupom no Mercado Livre (ex.: "R$ 695,99 com Cupom", "R$ 50 OFF", "10% OFF")
  const mlCouponMatch = html.match(
    /class=["'][^"']*(?:ui-vpp-coupons__pills-container|ui-vpp-coupons__pill|ui-pdp-promotions-pill-label|ui-vpp-coupons-badge|coupons__pills-container|coupons-badge)[^"']*["'][^>]*>([\s\S]{0,600}?)<\/(?:div|span|p|button)>/i
  );
  const mlCouponText = mlCouponMatch
    ? decodificarEntidadesHtml(mlCouponMatch[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
    : "";
  if (mlCouponText) {
    const finalPriceMatch = mlCouponText.match(/R\$\s*([\d.,]+)\s*com\s*cupo/i);
    if (finalPriceMatch) {
      const parsed = parseNumeroPreco(finalPriceMatch[1]);
      if (parsed >= 1 && parsed <= 200_000 && (!out.precoAtual || parsed < out.precoAtual)) {
        if (out.precoAtual && (!out.precoAntigo || out.precoAtual > out.precoAntigo)) {
          out.precoAntigo = out.precoAtual;
        }
        out.precoAtual = parsed;
        out.descontoCupomLabel = "Preco com cupom";
      }
    } else if (out.precoAtual && out.precoAtual > 0) {
      const valMatch = mlCouponText.match(/R\$\s*([\d.,]+)\s*OFF/i);
      const pctMatch = mlCouponText.match(/(\d{1,2})\s*%\s*(?:OFF|com\s*cupo|de\s*desconto)/i);
      if (valMatch) {
        const val = parseNumeroPreco(valMatch[1]);
        if (val > 0 && val < out.precoAtual) {
          const comCupom = Number((out.precoAtual - val).toFixed(2));
          if (comCupom >= 1) {
            if (!out.precoAntigo || out.precoAtual > out.precoAntigo) out.precoAntigo = out.precoAtual;
            out.precoAtual = comCupom;
            out.descontoCupomLabel = `Cupom R$ ${val.toFixed(2).replace(".", ",")} OFF`;
          }
        }
      } else if (pctMatch) {
        const pct = Number(pctMatch[1]);
        if (pct > 0 && pct < 95) {
          const comCupom = Number((out.precoAtual * (1 - pct / 100)).toFixed(2));
          if (comCupom >= 1 && comCupom < out.precoAtual) {
            if (!out.precoAntigo || out.precoAtual > out.precoAntigo) out.precoAntigo = out.precoAtual;
            out.precoAtual = comCupom;
            out.descontoCupomLabel = `Cupom ${pct}% OFF`;
          }
        }
      }
    }
  }

  return out;
}

function extrairAliExpressDeHtml(html: string): Partial<MetadadosProduto> {
  const out: Partial<MetadadosProduto> = {};
  const imgList = html.match(/"imagePathList"\s*:\s*\[\s*"(https?:\/\/[^"]+)"/i)?.[1];
  if (imgList) out.imagemUrl = imagemValida(imgList);
  const subject = html.match(/"subject"\s*:\s*"([^"]{6,200})"/i)?.[1];
  if (subject) {
    const t = limparTituloPagina(subject);
    if (t) out.tituloPagina = t;
  }
  const actPrice =
    html.match(/"formatedActivityPrice"\s*:\s*"[^"]*?([\d.,]+)"/i)?.[1] ||
    html.match(/"discountPrice"\s*:\s*"[^"]*?([\d.,]+)"/i)?.[1] ||
    html.match(/"minActivityAmount"\s*:\s*\{[^}]*"value"\s*:\s*([\d.]+)/i)?.[1] ||
    html.match(/"actMinPrice"\s*:\s*([\d.]+)/i)?.[1] ||
    html.match(/"minAmount"\s*:\s*\{[^}]*"value"\s*:\s*([\d.]+)/i)?.[1];
  if (actPrice) {
    const p = parseNumeroPreco(actPrice);
    if (p >= 1 && p <= 200_000) out.precoAtual = p;
  }
  const origPrice =
    html.match(/"formatedPrice"\s*:\s*"[^"]*?([\d.,]+)"/i)?.[1] ||
    html.match(/"origMinPrice"\s*:\s*([\d.]+)/i)?.[1] ||
    html.match(/"maxAmount"\s*:\s*\{[^}]*"value"\s*:\s*([\d.]+)/i)?.[1];
  if (origPrice) {
    const old = parseNumeroPreco(origPrice);
    if (old > (out.precoAtual || 0) && old <= 250_000) out.precoAntigo = old;
  }
  return out;
}

/**
 * Extrai imagem, titulo, preco atual e preco antigo de um HTML de pagina de produto.
 * Combina extratores especificos da loja + JSON-LD + Open Graph / Twitter / meta tags genericas.
 */
export function extrairMetadadosDeHtml(html: string, url = ""): MetadadosProduto {
  if (!html) return { imagemUrl: "", tituloPagina: "", precoAtual: 0, precoAntigo: 0 };

  const uLower = url.toLowerCase();
  const ehAmazon = /amazon\./.test(uLower) || /id=["']landingImage["']|m\.media-amazon\.com/i.test(html);
  const ehML = /mercadoli[vb]re/.test(uLower) || /ui-pdp-title|mlstatic\.com/i.test(html);
  const ehAli = /aliexpress\./.test(uLower) || /"imagePathList"\s*:/.test(html);

  const especifico: Partial<MetadadosProduto> = ehAmazon
    ? extrairAmazonDeHtml(html)
    : ehML
      ? extrairMercadoLivreDeHtml(html)
      : ehAli
        ? extrairAliExpressDeHtml(html)
        : {};

  const ld = extrairDeJsonLd(html);

  // 1. Imagem
  let imagemUrl = especifico.imagemUrl || ld.imagemUrl || "";
  if (!imagemUrl) {
    const candidatos = [
      extrairMetaConteudo(html, "property", "og:image:secure_url"),
      extrairMetaConteudo(html, "property", "og:image"),
      extrairMetaConteudo(html, "name", "twitter:image"),
      extrairMetaConteudo(html, "name", "twitter:image:src"),
      html.match(/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i)?.[1] || "",
      html.match(/"image"\s*:\s*"(https?:\/\/[^"]+\.(?:jpg|jpeg|png|webp)[^"]*)"/i)?.[1] || "",
    ];
    for (const c of candidatos) {
      const ok = imagemValida(c);
      if (ok) {
        imagemUrl = ok;
        break;
      }
    }
  }

  // 2. Titulo
  let tituloPagina = especifico.tituloPagina || ld.tituloPagina || "";
  if (!tituloPagina) {
    const candidatos = [
      extrairMetaConteudo(html, "property", "og:title"),
      extrairMetaConteudo(html, "name", "twitter:title"),
      html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "",
    ];
    for (const c of candidatos) {
      const t = limparTituloPagina(c);
      if (t) {
        tituloPagina = t;
        break;
      }
    }
  }

  // 3. Preco atual
  let precoAtual = especifico.precoAtual || ld.precoAtual || 0;
  if (!precoAtual) {
    const ogTitulo = extrairMetaConteudo(html, "property", "og:title");
    const ogDesc = extrairMetaConteudo(html, "property", "og:description");
    const candidatos = [
      extrairMetaConteudo(html, "property", "product:price:amount"),
      extrairMetaConteudo(html, "property", "og:price:amount"),
      extrairMetaConteudo(html, "itemprop", "price"),
      ogTitulo.match(/R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)/i)?.[1] || "",
      ogDesc.match(/R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2})?|\d+(?:,\d{2})?)/i)?.[1] || "",
      html.match(/"(?:lowPrice|price)"\s*:\s*"?(\d+(?:[.,]\d{1,2})?)"?/i)?.[1] || "",
      html.match(/R\$\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i)?.[1] || "",
    ];
    for (const c of candidatos) {
      if (!c) continue;
      const val = parseNumeroPreco(c);
      if (val >= 1 && val <= 200_000) {
        precoAtual = val;
        break;
      }
    }
  }

  // 4. Preco antigo
  let precoAntigo = especifico.precoAntigo || ld.precoAntigo || 0;
  if (!precoAntigo) {
    const oldMatch = html.match(/"(?:highPrice|originalPrice|listPrice|original_price)"\s*:\s*"?(\d+(?:[.,]\d{1,2})?)"?/i);
    if (oldMatch?.[1]) {
      const val = parseNumeroPreco(oldMatch[1]);
      if (val > precoAtual && val <= 250_000) precoAntigo = val;
    }
  }
  if (precoAntigo <= precoAtual) precoAntigo = 0;

  return {
    imagemUrl,
    tituloPagina,
    precoAtual,
    precoAntigo,
    ...(especifico.descontoCupomLabel ? { descontoCupomLabel: especifico.descontoCupomLabel } : {}),
  };
}
