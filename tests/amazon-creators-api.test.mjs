import test from "node:test";
import assert from "node:assert/strict";
import {
  extrairAsinAmazon,
  normalizarItemAmazonCreators,
} from "../src/lib/amazon-creators-utils.ts";

test("extrairAsinAmazon extrai ASIN de formatos comuns da Amazon", () => {
  assert.equal(extrairAsinAmazon("https://www.amazon.com.br/dp/B0HF59LY8L?tag=minha-20"), "B0HF59LY8L");
  assert.equal(extrairAsinAmazon("https://www.amazon.com.br/Echo-Dot/dp/b09b8vgcr8/ref=sr_1_1"), "B09B8VGCR8");
  assert.equal(extrairAsinAmazon("https://www.amazon.com.br/gp/product/B0C1234567"), "B0C1234567");
  assert.equal(extrairAsinAmazon("https://www.amazon.com.br/gp/aw/d/B0D9876543?th=1"), "B0D9876543");
  assert.equal(extrairAsinAmazon("https://www.amazon.com.br/s?k=fone"), null);
});

test("normalizarItemAmazonCreators le offersV2.listings.price e savingBasis", () => {
  const item = normalizarItemAmazonCreators({
    asin: "B0HF59LY8L",
    detailPageURL: "https://www.amazon.com.br/dp/B0HF59LY8L?tag=familiaroge04-20",
    itemInfo: {
      title: { displayValue: "Echo Dot 5a geracao" },
    },
    images: {
      primary: {
        large: { url: "https://m.media-amazon.com/images/I/test.jpg" },
      },
    },
    offersV2: {
      listings: [
        {
          price: {
            money: { amount: 249.9 },
            savingBasis: { money: { amount: 429.0 } },
            savings: { percentage: 42 },
          },
          merchantInfo: { name: "Amazon.com.br" },
        },
      ],
    },
  });

  assert.ok(item);
  assert.equal(item.asin, "B0HF59LY8L");
  assert.equal(item.titulo, "Echo Dot 5a geracao");
  assert.equal(item.imagemUrl, "https://m.media-amazon.com/images/I/test.jpg");
  assert.equal(item.precoAtual, 249.9);
  assert.equal(item.precoAntigo, 429);
  assert.equal(item.descontoPct, 42);
  assert.equal(item.lojista, "Amazon.com.br");
});
