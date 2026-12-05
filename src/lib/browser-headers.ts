/**
 * Headers consistentes de navegador Chrome + Client Hints (sec-ch-ua / sec-fetch-*)
 * para evitar bloqueios anti-bot e invalidacao de sessao na Amazon e Mercado Livre.
 */

export const DEFAULT_CHROME_VERSION = "133.0.0.0";
export const DEFAULT_CHROME_MAJOR = "133";
export const DEFAULT_USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${DEFAULT_CHROME_VERSION} Safari/537.36`;

export interface BrowserHeaderOptions {
  cookie?: string;
  referer?: string;
  origin?: string;
  userAgent?: string;
  isXHR?: boolean;
  contentType?: string;
  accept?: string;
}

export function getBrowserHeaders(options: BrowserHeaderOptions = {}): Record<string, string> {
  const {
    cookie = "",
    referer = "",
    origin = "",
    userAgent = "",
    isXHR = false,
    contentType = "",
    accept = "",
  } = options;

  const ua = userAgent || DEFAULT_USER_AGENT;
  const majorMatch = ua.match(/Chrome\/(\d+)/i);
  const major = majorMatch ? majorMatch[1] : DEFAULT_CHROME_MAJOR;

  const defaultAccept = isXHR
    ? "application/json, text/javascript, */*; q=0.01"
    : "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7";

  const headers: Record<string, string> = {
    "User-Agent": ua,
    Accept: accept || defaultAccept,
    "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    "Accept-Encoding": "gzip, deflate, br",
    "sec-ch-ua": `"Not(A:Brand";v="99", "Google Chrome";v="${major}", "Chromium";v="${major}"`,
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": isXHR ? "empty" : "document",
    "sec-fetch-mode": isXHR ? "cors" : "navigate",
    "sec-fetch-site": referer ? "same-origin" : "none",
  };

  if (!isXHR) headers["Upgrade-Insecure-Requests"] = "1";
  if (cookie) headers.Cookie = cookie;
  if (referer) headers.Referer = referer;
  if (origin) headers.Origin = origin;
  if (contentType) headers["Content-Type"] = contentType;
  if (isXHR) headers["X-Requested-With"] = "XMLHttpRequest";

  return headers;
}

export function getPlatformHeaders(
  platform: "amazon" | "mercadolivre" | "geral",
  uaConfig: { amazon_user_agent?: string; mercado_livre_user_agent?: string; browser_user_agent?: string } = {},
  extraOptions: BrowserHeaderOptions = {}
): Record<string, string> {
  let userAgent = "";
  if (platform === "amazon") {
    userAgent = uaConfig.amazon_user_agent || uaConfig.browser_user_agent || "";
  } else if (platform === "mercadolivre") {
    userAgent = uaConfig.mercado_livre_user_agent || uaConfig.browser_user_agent || "";
  } else {
    userAgent = uaConfig.browser_user_agent || "";
  }

  return getBrowserHeaders({
    ...extraOptions,
    userAgent: userAgent || extraOptions.userAgent || DEFAULT_USER_AGENT,
  });
}
