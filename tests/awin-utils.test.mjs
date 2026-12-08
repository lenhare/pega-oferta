import test from "node:test";
import assert from "node:assert/strict";
import {
  buscarAdvertiserIdAwin,
  montarDeepLinkAwin,
  parsearMapaAnunciantesAwin,
  validarMapaAnunciantesAwin,
} from "../src/lib/awin-utils.ts";

test("validarMapaAnunciantesAwin aceita formato linha a linha dominio:ID", () => {
  const res = validarMapaAnunciantesAwin(`
    # Comentario ignorado
    magazineluiza.com.br:17729
    https://www.kabum.com.br/:17729
    nike.com.br=17652
  `);
  assert.equal(res.ok, true);
  assert.deepEqual(res.mapa, {
    "magazineluiza.com.br": 17729,
    "kabum.com.br": 17729,
    "nike.com.br": 17652,
  });
});

test("validarMapaAnunciantesAwin aceita JSON objeto e JSON array", () => {
  const obj = validarMapaAnunciantesAwin('{"www.centauro.com.br": 17806, "adidas.com.br": "17999"}');
  assert.equal(obj.ok, true);
  assert.deepEqual(obj.mapa, {
    "centauro.com.br": 17806,
    "adidas.com.br": 17999,
  });

  const arr = validarMapaAnunciantesAwin('[{"domain": "fastshop.com.br", "advertiserId": 18001}]');
  assert.equal(arr.ok, true);
  assert.deepEqual(arr.mapa, { "fastshop.com.br": 18001 });
});

test("validarMapaAnunciantesAwin rejeita entradas invalidas", () => {
  const linhaRuim = validarMapaAnunciantesAwin("kabum.com.br:abc");
  assert.equal(linhaRuim.ok, false);
  assert.equal(linhaRuim.erros.length, 1);

  const jsonRuim = validarMapaAnunciantesAwin("{invalido");
  assert.equal(jsonRuim.ok, false);
  assert.equal(jsonRuim.erros.length, 1);
});

test("buscarAdvertiserIdAwin resolve por dominio exato, subdominio e link awin1.com", () => {
  const mapa = parsearMapaAnunciantesAwin("magazineluiza.com.br:17729\nkabum.com.br:17730");

  const exato = buscarAdvertiserIdAwin("https://www.kabum.com.br/produto/123", mapa);
  assert.deepEqual(exato, {
    advertiserId: 17730,
    destinationUrl: "https://www.kabum.com.br/produto/123",
  });

  const sub = buscarAdvertiserIdAwin("https://m.magazineluiza.com.br/tv/p/123", mapa);
  assert.deepEqual(sub, {
    advertiserId: 17729,
    destinationUrl: "https://m.magazineluiza.com.br/tv/p/123",
  });

  const cread = buscarAdvertiserIdAwin(
    "https://www.awin1.com/cread.php?awinmid=17652&awinaffid=999&ued=https%3A%2F%2Fwww.nike.com.br%2Ftenis",
    {}
  );
  assert.deepEqual(cread, {
    advertiserId: 17652,
    destinationUrl: "https://www.nike.com.br/tenis",
  });

  assert.equal(buscarAdvertiserIdAwin("https://www.outrosite.com.br/item", mapa), null);
});

test("montarDeepLinkAwin gera URL oficial awin1.com/cread.php", () => {
  const link = montarDeepLinkAwin("1459201", 17729, "https://www.kabum.com.br/produto/123");
  assert.equal(
    link,
    "https://www.awin1.com/cread.php?awinmid=17729&awinaffid=1459201&ued=https%3A%2F%2Fwww.kabum.com.br%2Fproduto%2F123"
  );
});
