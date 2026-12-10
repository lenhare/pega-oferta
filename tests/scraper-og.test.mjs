import test from "node:test";
import assert from "node:assert/strict";
import {
  ehTituloGenericoOuBloqueado,
  ehUrlBloqueio,
  extrairItemIdShopee,
  extrairMetadadosDeHtml,
  extrairTituloDoSlugUrl,
  parseNumeroPreco,
} from "../src/lib/scraper-html.ts";

test("extrairMetadadosDeHtml extrai foto hiRes, titulo e precos da Amazon", () => {
  const html = `
    <html>
      <head>
        <title>Amazon.com.br : Echo Dot 5a geracao</title>
      </head>
      <body>
        <span id="productTitle">   Echo Dot Smart speaker com Alexa &amp; Bluetooth   </span>
        <script>
          var data = {"hiRes":"https://m.media-amazon.com/images/I/61evEYmxBZL._AC_SL1000_.jpg"};
        </script>
        <div class="priceToPay">
          <span class="a-price-whole">579</span>
          <span class="a-price-fraction">90</span>
        </div>
        <div class="basisPrice">
          <span class="a-offscreen">R$ 649,00</span>
        </div>
      </body>
    </html>
  `;
  const m = extrairMetadadosDeHtml(html, "https://www.amazon.com.br/dp/B09B8VGCR8");
  assert.equal(m.imagemUrl, "https://m.media-amazon.com/images/I/61evEYmxBZL._AC_SL1000_.jpg");
  assert.equal(m.tituloPagina, "Echo Dot Smart speaker com Alexa & Bluetooth");
  assert.equal(m.precoAtual, 579.9);
  assert.equal(m.precoAntigo, 649);
});

test("extrairMetadadosDeHtml extrai foto, titulo e precos do Mercado Livre", () => {
  const html = `
    <html>
      <head>
        <meta property="og:image" content="https://http2.mlstatic.com/D_NQ_NP_678247-MLA99491753898_112025-O.webp" />
        <meta property="og:title" content="Celular Samsung A07 128GB Preto - R$ 799" />
        <meta itemprop="price" content="719.10" />
      </head>
      <body>
        <h1 class="ui-pdp-title">Celular Smartphone Samsung A07 4G 128GB Preto</h1>
        <s class="andes-money-amount andes-money-amount--previous">
          <span class="andes-money-amount__fraction">1.049</span>
        </s>
      </body>
    </html>
  `;
  const m = extrairMetadadosDeHtml(html, "https://www.mercadolivre.com.br/celular-samsung-a07/p/MLB55034955");
  assert.equal(m.imagemUrl, "https://http2.mlstatic.com/D_NQ_NP_678247-MLA99491753898_112025-O.webp");
  assert.equal(m.tituloPagina, "Celular Smartphone Samsung A07 4G 128GB Preto");
  assert.equal(m.precoAtual, 719.1);
  assert.equal(m.precoAntigo, 1049);
});

test("extrairMetadadosDeHtml extrai preco do og:title na previa social do Mercado Livre", () => {
  const html = `
    <html>
      <head>
        <meta property="og:image" content="https://http2.mlstatic.com/D_NQ_NP_123456-MLA99999_O.webp" />
        <meta property="og:title" content="Headset Gamer Nubwo U3 - R$ 149,90" />
      </head>
      <body></body>
    </html>
  `;
  const m = extrairMetadadosDeHtml(
    html,
    "https://www.mercadolivre.com.br/headset-gamer-nubwo-u3-fone-3d-estereo-ouvido-para-pc-ps4/up/MLBU3328876806"
  );
  assert.equal(m.imagemUrl, "https://http2.mlstatic.com/D_NQ_NP_123456-MLA99999_O.webp");
  assert.equal(m.tituloPagina, "Headset Gamer Nubwo U3");
  assert.equal(m.precoAtual, 149.9);
});

test("extrairMetadadosDeHtml ignora titulos genericos de bloqueio/verificacao", () => {
  const htmlML = `<html><head><title>Mercado Libre</title></head><body></body></html>`;
  const mML = extrairMetadadosDeHtml(htmlML, "https://www.mercadolivre.com.br/gz/account-verification");
  assert.equal(mML.tituloPagina, "");
  assert.equal(mML.imagemUrl, "");
  assert.equal(mML.precoAtual, 0);

  assert.equal(ehTituloGenericoOuBloqueado("Mercado Libre"), true);
  assert.equal(ehTituloGenericoOuBloqueado("Segurança — Mercado Livre"), true);
  assert.equal(ehTituloGenericoOuBloqueado("Shopee Brasil | Ofertas incríveis. Melhores preços do mercado"), true);
  assert.equal(ehTituloGenericoOuBloqueado("ERROR: The request could not be satisfied"), true);
  assert.equal(ehTituloGenericoOuBloqueado("Fone JBL Tune 520BT"), false);

  assert.equal(ehUrlBloqueio("https://www.mercadolivre.com.br/gz/account-verification?go=abc"), true);
  assert.equal(ehUrlBloqueio("https://www.mercadolivre.com.br/p/MLB55034955"), false);
});

test("extrairMetadadosDeHtml suporta JSON-LD e Open Graph em lojas genericas", () => {
  const html = `
    <html>
      <head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Product",
            "name": "Air Fryer Mondial 4L Preta",
            "image": ["https://cdn.loja.com.br/airfryer.jpg"],
            "offers": { "@type": "Offer", "price": "249.90", "highPrice": "399.90" }
          }
        </script>
      </head>
      <body></body>
    </html>
  `;
  const m = extrairMetadadosDeHtml(html, "https://www.loja.com.br/air-fryer");
  assert.equal(m.tituloPagina, "Air Fryer Mondial 4L Preta");
  assert.equal(m.imagemUrl, "https://cdn.loja.com.br/airfryer.jpg");
  assert.equal(m.precoAtual, 249.9);
  assert.equal(m.precoAntigo, 399.9);
});

test("extrairItemIdShopee reconhece todos os formatos de URL da Shopee", () => {
  assert.deepEqual(
    extrairItemIdShopee("https://shopee.com.br/Parafusadeira-i.728389176.58217601055"),
    { shopId: "728389176", itemId: "58217601055" }
  );
  assert.deepEqual(
    extrairItemIdShopee("https://shopee.com.br/product/728389176/58217601055"),
    { shopId: "728389176", itemId: "58217601055" }
  );
  assert.deepEqual(
    extrairItemIdShopee("https://shopee.com.br/opaanlp/728389176/58217601055?utm_source=an_123"),
    { shopId: "728389176", itemId: "58217601055" }
  );
});

test("extrairTituloDoSlugUrl e parseNumeroPreco funcionam corretamente", () => {
  assert.equal(
    extrairTituloDoSlugUrl(
      "https://www.mercadolivre.com.br/celular-smartphone-samsung-a07-4g/p/MLB55034955"
    ),
    "Celular smartphone samsung a07 4g"
  );
  assert.equal(
    extrairTituloDoSlugUrl(
      "https://www.mercadolivre.com.br/headset-gamer-nubwo-u3-fone-3d-estereo-ouvido-para-pc-ps4/up/MLBU3328876806"
    ),
    "Headset gamer nubwo u3 fone 3d estereo ouvido para pc ps4"
  );
  assert.equal(
    extrairTituloDoSlugUrl(
      "https://www.kabum.com.br/produto/989702/console-sony-playstation-5-ssd-825gb"
    ),
    "Console sony playstation 5 ssd 825gb"
  );
  assert.equal(parseNumeroPreco("1.299,90"), 1299.9);
  assert.equal(parseNumeroPreco("1.049"), 1049);
  assert.equal(parseNumeroPreco("719.10"), 719.1);
});

test("extrairMetadadosDeHtml calcula preco com cupom percentual e valor fixo na Amazon", () => {
  const htmlPct = `
    <html>
      <body>
        <span id="productTitle">Teclado Mecanico Gamer</span>
        <div class="priceToPay">
          <span class="a-price-whole">200</span>
          <span class="a-price-fraction">00</span>
        </div>
        <span class="couponBadge">Aplicar cupom de 15%</span>
      </body>
    </html>
  `;
  const mPct = extrairMetadadosDeHtml(htmlPct, "https://www.amazon.com.br/dp/B09TEST123");
  assert.equal(mPct.precoAtual, 170);
  assert.equal(mPct.precoAntigo, 200);
  assert.equal(mPct.descontoCupomLabel, "Cupom 15% OFF");

  const htmlVal = `
    <html>
      <body>
        <span id="productTitle">Mouse Sem Fio</span>
        <div class="priceToPay">
          <span class="a-price-whole">150</span>
          <span class="a-price-fraction">00</span>
        </div>
        <div id="applicable_coupon_message">Aplicar cupom de R$ 25,00 no carrinho</div>
      </body>
    </html>
  `;
  const mVal = extrairMetadadosDeHtml(htmlVal, "https://www.amazon.com.br/dp/B09TEST456");
  assert.equal(mVal.precoAtual, 125);
  assert.equal(mVal.precoAntigo, 150);
});

test("extrairMetadadosDeHtml pega valor com cupom no Mercado Livre", () => {
  const htmlDireto = `
    <html>
      <head>
        <meta itemprop="price" content="799.00" />
      </head>
      <body>
        <h1 class="ui-pdp-title">Smart TV 43 Polegadas</h1>
        <div class="ui-vpp-coupons__pills-container">R$ 695,99 com Cupom</div>
      </body>
    </html>
  `;
  const mDireto = extrairMetadadosDeHtml(htmlDireto, "https://www.mercadolivre.com.br/p/MLB123456");
  assert.equal(mDireto.precoAtual, 695.99);
  assert.equal(mDireto.precoAntigo, 799);

  const htmlOff = `
    <html>
      <head>
        <meta itemprop="price" content="500.00" />
      </head>
      <body>
        <h1 class="ui-pdp-title">Cafeteira Expresso</h1>
        <span class="ui-vpp-coupons-badge">R$ 50 OFF</span>
      </body>
    </html>
  `;
  const mOff = extrairMetadadosDeHtml(htmlOff, "https://www.mercadolivre.com.br/p/MLB654321");
  assert.equal(mOff.precoAtual, 450);
  assert.equal(mOff.precoAntigo, 500);
});

test("extrairMetadadosDeHtml extrai titulo, foto e precos da vitrine /social/ (_n.ctx.r=) do Mercado Livre", () => {
  const state = {
    appProps: {
      pageProps: {
        melidataSocial: { event_data: { item_id: "MLB55034955" } },
        polycards: [
          {
            metadata: { product_id: "MLB55034955" },
            components: [
              { type: "title", title: { text: "Celular Smartphone Samsung A07 4G 128GB Preto" } },
              { type: "price", price: { current_price: { value: 649.9 }, previous_price: { value: 899 } } },
            ],
            pictures: { pictures: [{ id: "987654-MLB123456" }] },
          },
        ],
      },
    },
  };
  const html = `<html><head><meta property="og:image" content="https://example.com/avatar.jpg" /></head><body><script>window._n={};_n.ctx={};_n.ctx.r=${JSON.stringify(state)};</script></body></html>`;
  const m = extrairMetadadosDeHtml(html, "https://www.mercadolivre.com.br/social/descontoverso");
  assert.equal(m.tituloPagina, "Celular Smartphone Samsung A07 4G 128GB Preto");
  assert.equal(m.precoAtual, 649.9);
  assert.equal(m.precoAntigo, 899);
  assert.equal(m.imagemUrl, "https://http2.mlstatic.com/D_NQ_NP_987654-MLB123456-O.webp");
});
