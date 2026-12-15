import test from "node:test";
import assert from "node:assert/strict";
import {
  extrairCuponsPromobitPayload,
  lerFiltrosUrlColetor,
  normalizarOfertasShopeePayload,
  normalizarProdutosAliExpressPayload,
  normalizarPromocoesAwinPayload,
} from "../src/lib/coletor-parsers.ts";

test("lerFiltrosUrlColetor extrai keywords, desconto minimo, comissao minima e pagina", () => {
  const f = lerFiltrosUrlColetor(
    "https://open-api.affiliate.shopee.com.br/graphql?q=fone,ssd,mouse&min_discount=20&min_commission=5.5&page=2"
  );
  assert.deepEqual(f.keywords, ["fone", "ssd", "mouse"]);
  assert.equal(f.minDiscount, 20);
  assert.equal(f.minCommission, 5.5);
  assert.equal(f.page, 2);

  const vazio = lerFiltrosUrlColetor("https://open-api.affiliate.shopee.com.br/graphql");
  assert.deepEqual(vazio.keywords, []);
  assert.equal(vazio.minDiscount, 0);
  assert.equal(vazio.page, null);
});

test("extrairCuponsPromobitPayload aceita serverCoupons como objeto { coupons } e deduplica", () => {
  const cupons = extrairCuponsPromobitPayload({
    serverCoupons: {
      coupons: [
        {
          couponCode: "RENOVA12DO12",
          couponDiscount: "12% OFF",
          couponTitle: "Garanta 12% OFF em SSDs com cupom Kabum",
          storeName: "KaBuM!",
          storeDomain: "kabum.com.br",
        },
        {
          couponCode: "renova12do12",
          couponDiscount: "12% OFF",
          couponTitle: "Duplicado mesma loja",
          storeName: "KaBuM!",
          storeDomain: "kabum.com.br",
        },
        {
          couponCode: "AB",
          storeName: "Invalido curto",
        },
      ],
      after: "cursor",
    },
  });

  assert.equal(cupons.length, 1);
  assert.equal(cupons[0].codigo, "RENOVA12DO12");
  assert.equal(cupons[0].storeDomain, "kabum.com.br");
  assert.match(cupons[0].descricao, /KaBuM! · Garanta 12% OFF/);
});

test("extrairCuponsPromobitPayload tambem aceita arrays diretos", () => {
  const cupons = extrairCuponsPromobitPayload({
    coupons: [{ couponCode: "NAVIDAD10", couponDiscount: "10% OFF", storeName: "Asics" }],
  });
  assert.equal(cupons.length, 1);
  assert.equal(cupons[0].codigo, "NAVIDAD10");
});

test("normalizarOfertasShopeePayload calcula preco antigo, comissao e aplica filtros", () => {
  const ofertas = normalizarOfertasShopeePayload(
    [
      {
        itemId: 58217601055,
        productName: "Parafusadeira 25V Kit Completo",
        priceMin: "95.99",
        priceMax: "95.99",
        priceDiscountRate: 68,
        imageUrl: "https://cf.shopee.com.br/file/abc",
        offerLink: "https://s.shopee.com.br/6fjdC19sHC",
        productLink: "https://shopee.com.br/product/728/58217601055",
        commissionRate: "0.13",
      },
      {
        itemId: 123,
        productName: "Item desconto baixo",
        priceMin: "50",
        priceDiscountRate: 5,
        productLink: "https://shopee.com.br/product/1/123",
        commissionRate: "0.02",
      },
    ],
    { minDiscount: 15, minCommission: 5 }
  );

  assert.equal(ofertas.length, 1);
  assert.equal(ofertas[0].itemId, "58217601055");
  assert.equal(ofertas[0].preco, 95.99);
  assert.equal(ofertas[0].descontoPct, 68);
  assert.equal(ofertas[0].comissaoPct, 13);
  assert.equal(ofertas[0].urlAfiliado, "https://s.shopee.com.br/6fjdC19sHC");
  assert.ok(ofertas[0].precoAntigo && ofertas[0].precoAntigo > 290);
});

test("normalizarPromocoesAwinPayload preserva anunciante, cupom e urlTracking", () => {
  const promos = normalizarPromocoesAwinPayload([
    {
      promotionId: 4206621,
      advertiser: { id: 17729, name: "Kabum BR" },
      title: "20% OFF na campanha Casa Tech",
      description: "Use o cupom CASATECH20",
      voucher: { code: "casatech20" },
      url: "https://www.kabum.com.br/promocao/CASATECH20",
      urlTracking: "https://www.awin1.com/cread.php?awinmid=17729&awinaffid=3083755",
      startDate: "2026-12-11T03:00:00+00:00",
    },
  ]);

  assert.equal(promos.length, 1);
  assert.equal(promos[0].promotionId, "4206621");
  assert.equal(promos[0].titulo, "Kabum BR: 20% OFF na campanha Casa Tech");
  assert.equal(promos[0].cupom, "CASATECH20");
  assert.equal(promos[0].urlAfiliado, "https://www.awin1.com/cread.php?awinmid=17729&awinaffid=3083755");
});

test("normalizarProdutosAliExpressPayload converte BRL, desconto e aplica filtros", () => {
  const itens = normalizarProdutosAliExpressPayload(
    [
      {
        product_id: 100500999,
        product_title: "Fone TWS Bluetooth 5.4",
        product_detail_url: "https://pt.aliexpress.com/item/100500999.html",
        promotion_link: "https://s.click.aliexpress.com/e/_c4Test",
        product_main_image_url: "https://ae01.alicdn.com/kf/test.jpg",
        target_sale_price: "89.90",
        target_original_price: "179.80",
        discount: "50%",
        commission_rate: "7.5%",
        shop_title: "Audio Store",
      },
      {
        product_id: 100500111,
        product_title: "Produto sem desconto",
        target_sale_price: "100",
        target_original_price: "100",
        discount: "0%",
        commission_rate: "2%",
      },
    ],
    { minDiscount: 20, minCommission: 5 }
  );

  assert.equal(itens.length, 1);
  assert.equal(itens[0].productId, "100500999");
  assert.equal(itens[0].preco, 89.9);
  assert.equal(itens[0].precoAntigo, 179.8);
  assert.equal(itens[0].descontoPct, 50);
  assert.equal(itens[0].comissaoPct, 7.5);
  assert.equal(itens[0].urlAfiliado, "https://s.click.aliexpress.com/e/_c4Test");
});
