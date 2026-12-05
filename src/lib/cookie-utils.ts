/**
 * Utilitarios puros de manipulacao de cookies e normalizacao de URLs do Mercado Livre.
 * Sem dependencias de banco/Playwright para facilitar testes unitarios diretos com Node.
 */

export interface PwCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: "Strict" | "Lax" | "None";
}

export function parseCookiesToPlaywright(cookieInput: string, defaultDomain = ".mercadolivre.com.br"): PwCookie[] {
  if (!cookieInput) return [];

  const trimmedInput = cookieInput.trim();
  if (trimmedInput.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmedInput);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((c) => c && typeof c.name === "string" && c.name && c.value !== undefined)
          .map((c) => {
            const rawSameSite = String(c.sameSite || "");
            const sameSite: "Strict" | "Lax" | "None" =
              rawSameSite === "Strict" || rawSameSite === "Lax" || rawSameSite === "None" ? rawSameSite : "Lax";
            return {
              name: String(c.name),
              value: String(c.value),
              domain: String(c.domain || defaultDomain),
              path: String(c.path || "/"),
              secure: c.secure !== undefined ? Boolean(c.secure) : true,
              httpOnly: c.httpOnly !== undefined ? Boolean(c.httpOnly) : false,
              sameSite,
            };
          });
      }
    } catch {
      // continua para o parser de string
    }
  }

  const cookies: PwCookie[] = [];
  for (const part of trimmedInput.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const name = trimmed.substring(0, eqIdx).trim();
    const value = trimmed.substring(eqIdx + 1).trim();
    if (name) {
      cookies.push({
        name,
        value,
        domain: defaultDomain,
        path: "/",
        secure: true,
        sameSite: "Lax",
      });
    }
  }
  return cookies;
}

export function formatPlaywrightCookiesToString(cookies: Array<{ name: string; value: string }>): string {
  if (!Array.isArray(cookies)) return "";
  const map = new Map<string, string>();
  for (const c of cookies) {
    if (c && c.name && c.value !== undefined) {
      map.set(c.name, c.value);
    }
  }
  return Array.from(map.entries())
    .map(([name, val]) => `${name}=${val}`)
    .join("; ");
}

export function normalizarCookieHeader(cookieInput: string): string {
  const trimmed = (cookieInput || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("[")) {
    const parsed = parseCookiesToPlaywright(trimmed);
    if (parsed.length > 0) return formatPlaywrightCookiesToString(parsed);
  }
  return trimmed;
}

export function mergeCookieStrings(
  baseCookieStr: string,
  newCookieData: string | Array<{ name: string; value: string }>
): string {
  const cookieMap = new Map<string, string>();

  const baseNorm = normalizarCookieHeader(baseCookieStr);
  if (baseNorm) {
    for (const part of baseNorm.split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const name = trimmed.substring(0, eqIdx).trim();
      const value = trimmed.substring(eqIdx + 1).trim();
      if (name) cookieMap.set(name, value);
    }
  }

  if (Array.isArray(newCookieData)) {
    for (const c of newCookieData) {
      if (c && c.name && c.value !== undefined) {
        cookieMap.set(c.name, c.value);
      }
    }
  } else if (typeof newCookieData === "string") {
    const newNorm = normalizarCookieHeader(newCookieData);
    for (const part of newNorm.split(";")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const name = trimmed.substring(0, eqIdx).trim();
      const value = trimmed.substring(eqIdx + 1).trim();
      if (name) cookieMap.set(name, value);
    }
  }

  return Array.from(cookieMap.entries())
    .map(([name, val]) => `${name}=${val}`)
    .join("; ");
}

export function extractAndMergeSetCookies(headers: Headers | null | undefined, existingCookieStr: string): string {
  if (!headers) return existingCookieStr;

  let setCookieHeaders: string[] = [];
  if (typeof headers.getSetCookie === "function") {
    setCookieHeaders = headers.getSetCookie();
  } else {
    const raw = headers.get("set-cookie");
    if (raw) setCookieHeaders = [raw];
  }

  if (!setCookieHeaders.length) return existingCookieStr;

  const cookieMap = new Map<string, string>();
  const baseNorm = normalizarCookieHeader(existingCookieStr);
  if (baseNorm) {
    for (const part of baseNorm.split(";")) {
      const trimmed = part.trim();
      const eq = trimmed.indexOf("=");
      if (eq > 0) {
        cookieMap.set(trimmed.substring(0, eq).trim(), trimmed.substring(eq + 1).trim());
      }
    }
  }

  let changed = false;
  for (const sc of setCookieHeaders) {
    const firstPart = sc.split(";")[0].trim();
    const eq = firstPart.indexOf("=");
    if (eq > 0) {
      const name = firstPart.substring(0, eq).trim();
      const val = firstPart.substring(eq + 1).trim();
      if (name && cookieMap.get(name) !== val) {
        cookieMap.set(name, val);
        changed = true;
      }
    }
  }

  if (!changed) return existingCookieStr;
  return Array.from(cookieMap.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}

export function unwrapMLDeviceConfigUrl(url: string): string {
  if (
    url &&
    (url.includes("webdevice/config") ||
      url.includes("account-verification") ||
      url.includes("captcha/wall") ||
      url.includes("/gz/")) &&
    (url.includes("go=") || url.includes("go_url="))
  ) {
    try {
      const cleanUrl = url.replace(/&amp;/g, "&");
      const urlObj = new URL(cleanUrl);
      const goParam = urlObj.searchParams.get("go") || urlObj.searchParams.get("go_url");
      if (goParam) return decodeURIComponent(goParam);
    } catch {
      /* ignore */
    }
  }
  return url;
}

export function normalizeMercadoLivreUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== "string") return rawUrl;
  const url = unwrapMLDeviceConfigUrl(rawUrl.trim());

  const catalogMatch = url.match(/\/p\/(MLB\d+)/i);
  if (catalogMatch?.[1]) {
    const cleanId = catalogMatch[1].replace(/^MLB/i, "");
    if (cleanId.length >= 9) return `https://produto.mercadolivre.com.br/MLB-${cleanId}`;
    return `https://www.mercadolivre.com.br/p/MLB${cleanId}`;
  }

  const itemMatch = url.match(/(?:produto\.mercadolivre\.com\.br|mercadolivre\.com\.br)[^?#]*\/(MLB[-_]?\d+)/i);
  if (itemMatch?.[1]) {
    const cleanId = itemMatch[1].replace(/[-_]/g, "").replace(/^MLB/i, "");
    if (cleanId.length >= 9) return `https://produto.mercadolivre.com.br/MLB-${cleanId}`;
    return `https://www.mercadolivre.com.br/p/MLB${cleanId}`;
  }

  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes("mercadolivre.com")) {
      parsed.search = "";
      parsed.hash = "";
      return parsed.toString();
    }
  } catch {
    /* ignore */
  }
  return url;
}
