// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  destinoEmQueryParam,
  deveTentarPlaywright,
  extrairUrlHeaderRefresh,
  pareceBloqueioOuJsChallenge,
  produtoUnicoNoHtml,
  proximoPuloNoHtml,
} from "../src/lib/encurtador-html.ts";

test("extrairUrlHeaderRefresh resolve URL relativa e absoluta do header HTTP Refresh", () => {
  assert.equal(
    extrairUrlHeaderRefresh("0; url=https://www.amazon.com.br/dp/B0H4NMV8N6", "https://descpromo.com/r/abc"),
    "https://www.amazon.com.br/dp/B0H4NMV8N6"
  );
  assert.equal(
    extrairUrlHeaderRefresh("1; URL='/ir/destino'", "https://descpromo.com/r/abc"),
    "https://descpromo.com/ir/destino"
  );
  assert.equal(extrairUrlHeaderRefresh("", "https://descpromo.com/r/abc"), null);
});

test("destinoEmQueryParam extrai link de redirecionamento embutido na query", () => {
  assert.equal(
    destinoEmQueryParam("https://descpromo.com/go?url=https%3A%2F%2Famzn.to%2F3abcDEF"),
    "https://amzn.to/3abcDEF"
  );
  assert.equal(
    destinoEmQueryParam("https://tracker.exemplo.com/click?to=https%3A%2F%2Fwww.mercadolivre.com.br%2Fp%2FMLB12345678"),
    "https://www.mercadolivre.com.br/p/MLB12345678"
  );
  assert.equal(destinoEmQueryParam("https://descpromo.com/r/abc"), null);
});

test("proximoPuloNoHtml suporta meta refresh em qualquer ordem de atributos, JS e JSON embutido", () => {
  assert.equal(
    proximoPuloNoHtml(
      `<meta content="0; url='https://www.amazon.com.br/dp/B0H4NMV8N6'" http-equiv="refresh">`,
      "https://descpromo.com/r/abc"
    ),
    "https://www.amazon.com.br/dp/B0H4NMV8N6"
  );
  assert.equal(
    proximoPuloNoHtml(
      `<script>window.top.location.replace("https://meli.la/1QjDEQR");</script>`,
      "https://bit.ly/3xyz"
    ),
    "https://meli.la/1QjDEQR"
  );
  assert.equal(
    proximoPuloNoHtml(
      `<script id="__NEXT_DATA__">{"props":{"targetUrl":"https:\\/\\/s.shopee.com.br\\/9pOAbk56t2"}}</script>`,
      "https://descpromo.com/r/abc"
    ),
    "https://s.shopee.com.br/9pOAbk56t2"
  );
  assert.equal(
    proximoPuloNoHtml(
      `<link href="https://www.amazon.com.br/dp/B0G4M1XXJB" rel="canonical">`,
      "https://descpromo.com/r/abc"
    ),
    "https://www.amazon.com.br/dp/B0G4M1XXJB"
  );
});

test("produtoUnicoNoHtml encontra produto direto ou encurtador oficial unico em pagina ponte", () => {
  assert.equal(
    produtoUnicoNoHtml(
      `<a class="btn" href="https://amzn.to/3abcDEF">Ir para a oferta</a>`
    ),
    "https://amzn.to/3abcDEF"
  );
  assert.equal(
    produtoUnicoNoHtml(
      `<a href="https://meli.la/1QjDEQR">Comprar</a><a href="https://meli.la/1QjDEQR">Mesmo link</a>`
    ),
    "https://meli.la/1QjDEQR"
  );
  assert.equal(
    produtoUnicoNoHtml(
      `<a href="https://s.shopee.com.br/9pOAbk56t2">Abrir na Shopee</a>`
    ),
    "https://s.shopee.com.br/9pOAbk56t2"
  );
  assert.equal(
    produtoUnicoNoHtml(
      `<a href="https://www.amazon.com.br/dp/B0H4NMV8N6?tag=outro-20">Oferta</a>`
    ),
    "https://www.amazon.com.br/dp/B0H4NMV8N6"
  );
  // Multiplos produtos diferentes na mesma pagina: nao chuta
  assert.equal(
    produtoUnicoNoHtml(
      `<a href="https://amzn.to/3abcDEF">A</a><a href="https://amzn.to/3xyzGHI">B</a>`
    ),
    null
  );
});

test("deveTentarPlaywright aciona apenas para encurtadores bloqueados/JS e ignora homepages e lojas nao oficiais", () => {
  assert.equal(pareceBloqueioOuJsChallenge(403, ""), true);
  assert.equal(pareceBloqueioOuJsChallenge(200, "<html><title>Just a moment...</title></html>"), true);
  assert.equal(deveTentarPlaywright("https://descpromo.com/r/abc", 403, ""), true);
  assert.equal(deveTentarPlaywright("https://bit.ly/3abcDEF", 503, ""), true);
  assert.equal(deveTentarPlaywright("https://grupos.nintendobarato.com.br/", 403, ""), false);
  assert.equal(deveTentarPlaywright("https://www.magazinevoce.com.br/loja/produto/p/123/", 403, ""), false);
  assert.equal(deveTentarPlaywright("https://descpromo.com/r/abc", 200, "<html><body>Ok</body></html>"), false);
});

test("proximoPuloNoHtml nao sequestra paginas reais de produto (ex.: KaBuM/Next.js com redirectUrl de banner)", () => {
  const htmlKabum = `
    <html>
      <head>
        <script type="application/ld+json">{"@type":"Product","name":"Console PS5"}</script>
      </head>
      <body>
        <script id="__NEXT_DATA__">{"props":{"banner":{"redirectUrl":"https://kabum.com.br/promocao/ADS_ROCKSTAR_GTA_NOV26"}}}</script>
      </body>
    </html>
  `;
  assert.equal(
    proximoPuloNoHtml(
      htmlKabum,
      "https://www.kabum.com.br/produto/989702/console-sony-playstation-5-edicao-digital"
    ),
    null
  );
  // Mesmo em uma loja generica nao listada, JSON-LD Product impede sequestro por redirectUrl
  assert.equal(
    proximoPuloNoHtml(htmlKabum, "https://www.lojadesconhecida.com.br/produto/123"),
    null
  );
});
