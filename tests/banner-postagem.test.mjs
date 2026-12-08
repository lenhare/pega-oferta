import test from "node:test";
import assert from "node:assert/strict";
import {
  BANNER_CONFIG_PADRAO,
  coresGradienteBanner,
  resolverSeloLojaBanner,
  validarConfigBanner,
} from "../src/lib/banner-tipos.ts";

test("validarConfigBanner retorna padrao quando recebe objeto vazio", () => {
  const r = validarConfigBanner({});
  assert.ok("config" in r);
  assert.deepEqual(r.config, BANNER_CONFIG_PADRAO);
});

test("validarConfigBanner normaliza @, cores e opcoes personalizadas", () => {
  const r = validarConfigBanner({
    ativo: false,
    tema: "personalizado",
    cor_primaria: "#112233",
    cor_secundaria: "#AABBCC",
    cor_fundo: "#FAFAFA",
    exibir_selo: true,
    origem_selo: "loja",
    texto_marca: "  Minha Loja  ",
    exibir_arroba: true,
    arroba: "@@achados_vip",
    exibir_desconto: true,
  });
  assert.ok("config" in r);
  assert.equal(r.config.ativo, false);
  assert.equal(r.config.tema, "personalizado");
  assert.equal(r.config.cor_primaria, "#112233");
  assert.equal(r.config.cor_secundaria, "#aabbcc");
  assert.equal(r.config.cor_fundo, "#fafafa");
  assert.equal(r.config.origem_selo, "loja");
  assert.equal(r.config.texto_marca, "Minha Loja");
  assert.equal(r.config.arroba, "@achados_vip");
  assert.equal(r.config.exibir_desconto, true);
});

test("validarConfigBanner rejeita cor hex invalida e logo invalido", () => {
  const corRuim = validarConfigBanner({ cor_primaria: "vermelho" });
  assert.ok("erro" in corRuim);

  const logoRuim = validarConfigBanner({ logo_data_url: "https://evil.com/x.png" });
  assert.ok("erro" in logoRuim);

  const arrobaRuim = validarConfigBanner({ arroba: "espaco invalido!" });
  assert.ok("erro" in arrobaRuim);
});

test("coresGradienteBanner usa presets da extensao e cores personalizadas", () => {
  assert.deepEqual(
    coresGradienteBanner({
      tema: "neon-orange",
      cor_primaria: "#000000",
      cor_secundaria: "#111111",
    }),
    ["#f95c1f", "#c2410c"]
  );
  assert.deepEqual(
    coresGradienteBanner({
      tema: "radial-indigo",
      cor_primaria: "#000000",
      cor_secundaria: "#111111",
    }),
    ["#7c3aed", "#5b21b6"]
  );
  assert.deepEqual(
    coresGradienteBanner({
      tema: "personalizado",
      cor_primaria: "#10b981",
      cor_secundaria: "#047857",
    }),
    ["#10b981", "#047857"]
  );
});

test("resolverSeloLojaBanner identifica loja por nome e por URL", () => {
  assert.equal(resolverSeloLojaBanner("amazon")?.texto, "AMAZON");
  assert.equal(resolverSeloLojaBanner("mercadolivre")?.texto, "MERCADO LIVRE");
  assert.equal(resolverSeloLojaBanner("shopee")?.texto, "SHOPEE");
  assert.equal(
    resolverSeloLojaBanner("outra", "https://www.magazineluiza.com.br/produto/p/123")?.texto,
    "MAGAZINE LUIZA"
  );
  assert.equal(
    resolverSeloLojaBanner("", "https://amzn.to/abc123")?.texto,
    "AMAZON"
  );
  assert.equal(resolverSeloLojaBanner("outra", "https://exemplo.com"), null);
});
