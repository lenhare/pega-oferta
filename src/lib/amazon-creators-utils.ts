export interface AmazonCreatorsItem {
  asin: string;
  titulo: string;
  imagemUrl: string;
  precoAtual: number;
  precoAntigo: number;
  descontoPct: number | null;
  detailPageURL: string;
  lojista: string;
}

export interface RawCreatorsItem {
  asin?: string;
  detailPageURL?: string;
  itemInfo?: {
    title?: { displayValue?: string };
  };
  images?: {
    primary?: {
      large?: { url?: string };
      medium?: { url?: string };
    };
  };
  offersV2?: {
    listings?: Array<{
      price?: {
        money?: { amount?: number };
        amount?: number;
        savingBasis?: { money?: { amount?: number }; amount?: number };
        savings?: { percentage?: number; money?: { amount?: number }; amount?: number };
      };
      merchantInfo?: { name?: string };
    }>;
  };
}

/**
 * Extrai o ASIN (10 caracteres alfanumericos) de qualquer URL de produto da Amazon.
 */
export function extrairAsinAmazon(urlStr: string): string | null {
  if (!urlStr) return null;
  const patterns = [
    /\/dp\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/aw\/d\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/exec\/obidos\/ASIN\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /[?&]asin=([A-Z0-9]{10})(?:[&#]|$)/i,
  ];
  for (const re of patterns) {
    const m = urlStr.match(re);
    if (m?.[1]) return m[1].toUpperCase();
  }
  return null;
}

export function normalizarItemAmazonCreators(raw: RawCreatorsItem): AmazonCreatorsItem | null {
  const asin = (raw.asin || "").trim().toUpperCase();
  const titulo = (raw.itemInfo?.title?.displayValue || "").trim();
  const imagemUrl = (raw.images?.primary?.large?.url || raw.images?.primary?.medium?.url || "").trim();
  const listing = raw.offersV2?.listings?.[0];
  const precoAtual = Number(listing?.price?.money?.amount ?? listing?.price?.amount ?? 0) || 0;
  let precoAntigo =
    Number(listing?.price?.savingBasis?.money?.amount ?? listing?.price?.savingBasis?.amount ?? 0) || 0;
  const savingsPct = Number(listing?.price?.savings?.percentage ?? 0) || 0;

  if (precoAntigo <= precoAtual && precoAtual > 0 && savingsPct > 0 && savingsPct < 95) {
    precoAntigo = Math.round((precoAtual / (1 - savingsPct / 100)) * 100) / 100;
  }
  if (precoAntigo <= precoAtual) precoAntigo = 0;

  const descontoPct =
    savingsPct > 0
      ? Math.round(savingsPct)
      : precoAntigo > precoAtual && precoAtual > 0
        ? Math.round(((precoAntigo - precoAtual) / precoAntigo) * 100)
        : null;

  if (!asin && !titulo) return null;

  return {
    asin,
    titulo,
    imagemUrl,
    precoAtual,
    precoAntigo,
    descontoPct,
    detailPageURL: (raw.detailPageURL || "").trim(),
    lojista: (listing?.merchantInfo?.name || "").trim(),
  };
}
