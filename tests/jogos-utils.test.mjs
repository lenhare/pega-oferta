import test from "node:test";
import assert from "node:assert/strict";
import {
  diasRestantesPatrocinio,
  formatarPrecoJogo,
  montarDeckJogos,
  montarLinkWhatsappMatch,
  normalizarWhatsappJogo,
  patrocinioEstaAtivo,
} from "../src/lib/jogos-utils.ts";

test("normalizarWhatsappJogo adiciona DDI 55 para numeros BR de 10 ou 11 digitos", () => {
  assert.equal(normalizarWhatsappJogo("(11) 98765-4321"), "5511987654321");
  assert.equal(normalizarWhatsappJogo("+55 (21) 99999-1111"), "5521999991111");
  assert.equal(normalizarWhatsappJogo(""), "");
});

test("patrocinioEstaAtivo respeita data de expiracao", () => {
  assert.equal(patrocinioEstaAtivo({ patrocinado: 1, patrocinio_ate: "2026-12-20" }, "2026-12-17"), true);
  assert.equal(patrocinioEstaAtivo({ patrocinado: 1, patrocinio_ate: "2026-12-17" }, "2026-12-17"), true);
  assert.equal(patrocinioEstaAtivo({ patrocinado: 1, patrocinio_ate: "2026-12-10" }, "2026-12-17"), false);
  assert.equal(patrocinioEstaAtivo({ patrocinado: 1, patrocinio_ate: "" }, "2026-12-17"), true);
  assert.equal(patrocinioEstaAtivo({ patrocinado: 0, patrocinio_ate: "2026-12-30" }, "2026-12-17"), false);
});

test("diasRestantesPatrocinio calcula diferenca corretamente", () => {
  assert.equal(diasRestantesPatrocinio("2026-12-24", "2026-12-17"), 7);
  assert.equal(diasRestantesPatrocinio("2026-12-15", "2026-12-17"), -2);
  assert.equal(diasRestantesPatrocinio("", "2026-12-17"), null);
});

test("montarDeckJogos abre com super_destaque, intercala patrocinados e rebaixa expirados", () => {
  const hoje = "2026-12-17";
  const anuncios = [
    { id: "org1", patrocinado: 0, criado_em: "2026-12-17T10:00:00Z" },
    { id: "org2", patrocinado: 0, criado_em: "2026-12-17T11:00:00Z" },
    { id: "org3", patrocinado: 0, criado_em: "2026-12-17T12:00:00Z" },
    { id: "exp1", patrocinado: 1, patrocinio_ate: "2026-12-01", criado_em: "2026-12-17T09:00:00Z" },
    { id: "pat1", patrocinado: 1, patrocinio_nivel: "destaque", patrocinio_ate: "2026-12-30", prioridade: 1, criado_em: "2026-12-15T10:00:00Z" },
    { id: "pat2", patrocinado: 1, patrocinio_nivel: "super_destaque", patrocinio_ate: "2026-12-30", prioridade: 0, criado_em: "2026-12-14T10:00:00Z" },
  ];

  const deck = montarDeckJogos(anuncios, 2, hoje);
  const ids = deck.map((d) => d.id);

  // super_destaque abre o baralho, seguido de 2 organicos mais novos, depois o outro patrocinado, depois os organicos restantes (incluindo o expirado)
  assert.deepEqual(ids, ["pat2", "org3", "org2", "pat1", "org1", "exp1"]);
});

test("montarLinkWhatsappMatch monta URL wa.me com mensagem de interesse", () => {
  const url = montarLinkWhatsappMatch({
    titulo: "Zelda TotK",
    plataforma: "Nintendo Switch",
    tipo: "venda",
    preco: 250,
    vendedor_whatsapp: "(11) 99999-8888",
    vendedor_nome: "Lucas",
  });
  assert.ok(url.startsWith("https://wa.me/5511999998888?text="));
  assert.ok(decodeURIComponent(url).includes("Zelda TotK"));
  assert.ok(decodeURIComponent(url).includes("Nintendo Switch"));
});

test("formatarPrecoJogo formata em BRL ou retorna A combinar", () => {
  assert.equal(formatarPrecoJogo(0), "A combinar");
  assert.match(formatarPrecoJogo(199.9), /199,90/);
});
