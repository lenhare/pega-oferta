import test from "node:test";
import assert from "node:assert/strict";
import {
  extractAndMergeSetCookies,
  mergeCookieStrings,
  normalizarCookieHeader,
  normalizeMercadoLivreUrl,
  parseCookiesToPlaywright,
  unwrapMLDeviceConfigUrl,
} from "../src/lib/cookie-utils.ts";
import { getBrowserHeaders, getPlatformHeaders } from "../src/lib/browser-headers.ts";

test("normalizeMercadoLivreUrl canoniza catalogo, anuncio e desembrulha webdevice/config", () => {
  assert.equal(
    normalizeMercadoLivreUrl("https://www.mercadolivre.com.br/fone-bluetooth/p/MLB19822959?matt_word=x&matt_tool=1"),
    "https://www.mercadolivre.com.br/p/MLB19822959"
  );
  assert.equal(
    normalizeMercadoLivreUrl("https://produto.mercadolivre.com.br/MLB-1234567890-notebook-gamer?utm_source=abc"),
    "https://produto.mercadolivre.com.br/MLB-1234567890"
  );
  const wrapped =
    "https://www.mercadolivre.com.br/gz/webdevice/config?go=https%3A%2F%2Fwww.mercadolivre.com.br%2Fp%2FMLB19822959";
  assert.equal(unwrapMLDeviceConfigUrl(wrapped), "https://www.mercadolivre.com.br/p/MLB19822959");
  assert.equal(normalizeMercadoLivreUrl(wrapped), "https://www.mercadolivre.com.br/p/MLB19822959");
});

test("helpers de cookie aceitam JSON Cookie-Editor, mesclam e extraem Set-Cookie", () => {
  const jsonCookie = JSON.stringify([
    { name: "ssid", value: "abc123", domain: ".mercadolivre.com.br" },
    { name: "_csrf", value: "tok1", domain: ".mercadolivre.com.br" },
  ]);
  const pw = parseCookiesToPlaywright(jsonCookie);
  assert.equal(pw.length, 2);
  assert.equal(normalizarCookieHeader(jsonCookie), "ssid=abc123; _csrf=tok1");

  const merged = mergeCookieStrings("ssid=old; keep=1", [{ name: "ssid", value: "new" }]);
  assert.equal(merged, "ssid=new; keep=1");

  const headers = new Headers();
  headers.append("set-cookie", "ssid=fresh99; Path=/; HttpOnly");
  assert.equal(extractAndMergeSetCookies(headers, "ssid=new; keep=1"), "ssid=fresh99; keep=1");
});

test("browser-headers gera Client Hints coerentes com a versao do Chrome", () => {
  const h = getBrowserHeaders({
    cookie: "a=1",
    referer: "https://www.mercadolivre.com.br/afiliados/linkbuilder",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/135.0.0.0 Safari/537.36",
    isXHR: true,
    contentType: "application/json",
  });
  assert.match(h["sec-ch-ua"], /"Google Chrome";v="135"/);
  assert.equal(h["X-Requested-With"], "XMLHttpRequest");
  assert.equal(h.Cookie, "a=1");

  const amz = getPlatformHeaders("amazon", { amazon_user_agent: "CustomChrome/134.0.0.0" });
  assert.equal(amz["User-Agent"], "CustomChrome/134.0.0.0");
});
