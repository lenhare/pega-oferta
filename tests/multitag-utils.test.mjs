import test from "node:test";
import assert from "node:assert/strict";
import {
  aplicarTagsNaMarca,
  resolverTagsEfetivas,
  validarDadosPerfilMultitag,
} from "../src/lib/multitag-utils.ts";

const MARCA_BASE = {
  amazon_tag: "padrao-20",
  mercadolivre_tag: "padraoml|12345",
  shopee_id: "183123456",
  aliexpress_id: "ali_padrao",
  awin_id: "99999",
};

test("precedencia: destino ganha de contexto, que ganha de marca", () => {
  const tags = resolverTagsEfetivas({
    marca: MARCA_BASE,
    contexto: {
      contexto: "clonagem",
      ativo: true,
      amazon_tag: "clone-20",
      ml_word: "cloneml",
      ml_tool: "22222",
      shopee_subid: "subclone",
      aliexpress_tracking_id: "ali_clone",
      awin_clickref: "awinclone",
    },
    destino: {
      amazon_tag: "grupotech-20",
      ml_word: "",
      ml_tool: "",
      subid: "waGrupoTech",
      subid_automatico: false,
      aliexpress_tracking_id: "",
    },
  });

  assert.equal(tags.amazon_tag, "grupotech-20");
  assert.equal(tags.origem.amazon, "destino");

  assert.equal(tags.ml_word, "cloneml");
  assert.equal(tags.ml_tool, "22222");
  assert.equal(tags.origem.mercadolivre, "contexto");

  assert.equal(tags.shopee_subid, "waGrupoTech");
  assert.equal(tags.origem.shopee, "destino");

  assert.equal(tags.aliexpress_tracking_id, "ali_clone");
  assert.equal(tags.origem.aliexpress, "contexto");
});

test("quando contexto esta desativado, herda direto da marca (ou destino)", () => {
  const tags = resolverTagsEfetivas({
    marca: MARCA_BASE,
    contexto: {
      contexto: "conversao",
      ativo: false,
      amazon_tag: "conv-20",
      shopee_subid: "convsub",
    },
    destino: {
      subid: "wagrupoauto",
      subid_automatico: true,
    },
  });

  assert.equal(tags.amazon_tag, "padrao-20");
  assert.equal(tags.origem.amazon, "marca");
  assert.equal(tags.shopee_subid, "wagrupoauto");
  assert.equal(tags.origem.shopee, "auto");
});

test("subid do contexto ganha de subid automatico do destino, mas perde para subid manual do destino", () => {
  const comAuto = resolverTagsEfetivas({
    marca: MARCA_BASE,
    contexto: { ativo: true, shopee_subid: "clonagem" },
    destino: { subid: "wagrupo1", subid_automatico: true },
  });
  assert.equal(comAuto.shopee_subid, "clonagem");
  assert.equal(comAuto.origem.shopee, "contexto");

  const comManual = resolverTagsEfetivas({
    marca: MARCA_BASE,
    contexto: { ativo: true, shopee_subid: "clonagem" },
    destino: { subid: "vipmanual", subid_automatico: false },
  });
  assert.equal(comManual.shopee_subid, "vipmanual");
  assert.equal(comManual.origem.shopee, "destino");
});

test("validarDadosPerfilMultitag valida tag Amazon e extrai etiqueta de link longo ML", () => {
  const invalida = validarDadosPerfilMultitag({ amazon_tag: "sem-sufixo" });
  assert.ok(invalida.erro);

  const valida = validarDadosPerfilMultitag({
    amazon_tag: "minhatag-clone-20",
    ml_link: "https://www.mercadolivre.com.br/produto?matt_word=etiqueta_clone&matt_tool=987654",
    shopee_subid: "Clonagem #1!",
    aliexpress_tracking_id: "ali_clone_01",
  });
  assert.equal(valida.erro, null);
  assert.equal(valida.amazon_tag, "minhatag-clone-20");
  assert.equal(valida.ml_word, "etiqueta_clone");
  assert.equal(valida.ml_tool, "987654");
  assert.equal(valida.shopee_subid, "Clonagem1");
  assert.equal(valida.aliexpress_tracking_id, "ali_clone_01");
});

test("aplicarTagsNaMarca sobrescreve apenas amazon_tag e mercadolivre_tag preservando resto", () => {
  const tags = resolverTagsEfetivas({
    marca: MARCA_BASE,
    contexto: { ativo: true, amazon_tag: "vitrine-20" },
  });
  const efetiva = aplicarTagsNaMarca(MARCA_BASE, tags);
  assert.equal(efetiva.amazon_tag, "vitrine-20");
  assert.equal(efetiva.mercadolivre_tag, MARCA_BASE.mercadolivre_tag);
  assert.equal(efetiva.shopee_id, MARCA_BASE.shopee_id);
});
