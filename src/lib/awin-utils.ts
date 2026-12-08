/**
 * Utilitarios puros da Awin: parser do Mapeamento de Anunciantes (`dominio:ID` ou JSON),
 * resolucao de advertiserId a partir de URLs de produtos e montagem de deep link fallback.
 */

export function normalizarDominioAwin(raw: string): string {
  let s = (raw || "").trim().toLowerCase();
  if (!s) return "";
  s = s.replace(/^https?:\/\//i, "");
  s = s.split(/[/?#]/)[0] || "";
  s = s.replace(/^www\./i, "").replace(/\.+$/, "");
  if (!s || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s)) return "";
  return s;
}

function parseAdvertiserId(valor: unknown): number | null {
  if (typeof valor === "number" && Number.isInteger(valor) && valor > 0) return valor;
  if (typeof valor === "string") {
    const limpo = valor.trim();
    if (/^\d+$/.test(limpo)) {
      const n = Number(limpo);
      if (Number.isSafeInteger(n) && n > 0) return n;
    }
  }
  return null;
}

export interface ResultadoValidacaoMapaAwin {
  ok: boolean;
  mapa: Record<string, number>;
  erros: string[];
}

/**
 * Aceita:
 * 1) Um por linha no formato `dominio:ID` (ex.: `magazineluiza.com.br:17729`)
 *    Tambem tolera `https://www.magazineluiza.com.br:17729` e `dominio=ID`.
 * 2) JSON objeto (`{"magazineluiza.com.br": 17729, "kabum.com.br": "17729"}`)
 *    ou JSON array (`[{"domain": "kabum.com.br", "advertiserId": 17729}]`).
 */
export function validarMapaAnunciantesAwin(raw: string | null | undefined): ResultadoValidacaoMapaAwin {
  const texto = (raw || "").trim();
  const mapa: Record<string, number> = {};
  const erros: string[] = [];

  if (!texto) {
    return { ok: true, mapa, erros };
  }

  // Formato JSON
  if (texto.startsWith("{") || texto.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(texto);
    } catch {
      return {
        ok: false,
        mapa: {},
        erros: ["JSON invalido no Mapeamento de Anunciantes. Use {\"dominio.com.br\": 12345} ou um por linha no formato dominio:ID."],
      };
    }

    if (Array.isArray(parsed)) {
      parsed.forEach((item, idx) => {
        if (!item || typeof item !== "object") {
          erros.push(`Item ${idx + 1} do JSON nao e um objeto valido.`);
          return;
        }
        const obj = item as Record<string, unknown>;
        const domBruto = String(obj.domain ?? obj.dominio ?? obj.host ?? "");
        const idBruto = obj.advertiserId ?? obj.advertiser_id ?? obj.id;
        const dom = normalizarDominioAwin(domBruto);
        const id = parseAdvertiserId(idBruto);
        if (!dom || !id) {
          erros.push(`Item ${idx + 1} invalido (informe domain/dominio e advertiserId/id numerico).`);
          return;
        }
        mapa[dom] = id;
      });
      return { ok: erros.length === 0, mapa, erros };
    }

    if (parsed && typeof parsed === "object") {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        const dom = normalizarDominioAwin(k);
        const id = parseAdvertiserId(v);
        if (!dom || !id) {
          erros.push(`Entrada invalida no JSON: "${k}" -> "${String(v)}". Use dominio valido e ID numerico.`);
          continue;
        }
        mapa[dom] = id;
      }
      return { ok: erros.length === 0, mapa, erros };
    }

    return {
      ok: false,
      mapa: {},
      erros: ["JSON do Mapeamento de Anunciantes deve ser um objeto {\"dominio\": ID} ou lista."],
    };
  }

  // Formato um por linha: dominio:ID
  const linhas = texto.split(/\r?\n/);
  linhas.forEach((linhaBruta, idx) => {
    const linha = linhaBruta.trim();
    if (!linha || linha.startsWith("#") || linha.startsWith("//")) return;

    // Remove protocolo antes de procurar o separador ":"
    const semProto = linha.replace(/^https?:\/\//i, "");
    const ultimoDoisPontos = semProto.lastIndexOf(":");
    const ultimoIgual = semProto.lastIndexOf("=");
    const sep = ultimoDoisPontos > 0 ? ultimoDoisPontos : ultimoIgual;

    if (sep <= 0) {
      erros.push(`Linha ${idx + 1} invalida ("${linha}"). Use o formato dominio:ID (ex: kabum.com.br:17729).`);
      return;
    }

    const domBruto = semProto.slice(0, sep).trim();
    const idBruto = semProto.slice(sep + 1).trim();
    const dom = normalizarDominioAwin(domBruto);
    const id = parseAdvertiserId(idBruto);

    if (!dom || !id) {
      erros.push(`Linha ${idx + 1} invalida ("${linha}"). Informe um dominio valido e um ID numerico.`);
      return;
    }

    mapa[dom] = id;
  });

  return { ok: erros.length === 0, mapa, erros };
}

export function parsearMapaAnunciantesAwin(raw: string | null | undefined): Record<string, number> {
  return validarMapaAnunciantesAwin(raw).mapa;
}

/**
 * Resolve `advertiserId` e `destinationUrl` a partir de:
 * - um link awin1.com/cread.php?awinmid=...&ued=...
 * - ou uma URL de produto cujo dominio esta no Mapeamento de Anunciantes.
 */
export function buscarAdvertiserIdAwin(
  urlStr: string,
  mapa: Record<string, number>
): { advertiserId: number; destinationUrl: string } | null {
  const bruto = (urlStr || "").trim();
  if (!bruto) return null;

  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
  } catch {
    return null;
  }

  const host = u.hostname.toLowerCase().replace(/^www\./, "").replace(/\.+$/, "");

  // Link ja e awin1.com/cread.php -> extrai awinmid e ued/p
  if (host === "awin1.com" || host.endsWith(".awin1.com")) {
    const mid = parseAdvertiserId(u.searchParams.get("awinmid") || u.searchParams.get("mid"));
    const ued = (u.searchParams.get("ued") || u.searchParams.get("p") || "").trim();
    if (mid && ued && /^https?:\/\//i.test(ued)) {
      return { advertiserId: mid, destinationUrl: ued };
    }
    return null;
  }

  if (!mapa || Object.keys(mapa).length === 0) return null;

  // Match exato primeiro
  if (mapa[host]) {
    return { advertiserId: mapa[host], destinationUrl: u.toString() };
  }

  // Match por subdominio (escolhe o dominio mais especifico/longo)
  let melhorDominio = "";
  let melhorId = 0;
  for (const [dom, id] of Object.entries(mapa)) {
    if (host.endsWith(`.${dom}`) && dom.length > melhorDominio.length) {
      melhorDominio = dom;
      melhorId = id;
    }
  }

  if (melhorId > 0) {
    return { advertiserId: melhorId, destinationUrl: u.toString() };
  }

  return null;
}

export function montarDeepLinkAwin(
  publisherId: string,
  advertiserId: number,
  destinationUrl: string
): string {
  const pub = (publisherId || "").replace(/\D/g, "");
  return `https://www.awin1.com/cread.php?awinmid=${encodeURIComponent(
    String(advertiserId)
  )}&awinaffid=${encodeURIComponent(pub)}&ued=${encodeURIComponent(destinationUrl)}`;
}
