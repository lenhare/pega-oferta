// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  encontrarPalavraProibida,
  formatarMensagemModeracao,
  MSG_AVISO_PADRAO,
  MSG_BAN_PADRAO,
  normalizarBlacklist,
  numeroDoParticipante,
} from "../src/lib/moderacao-regras.ts";

test("normalizarBlacklist deduplica ignorando acentos e caixa e descarta termos curtos", () => {
  const res = normalizarBlacklist(["  Golpe  ", "golpe", "GOLPÉ", "a", "", "filho da puta", "Filho  da  puta"]);
  assert.deepEqual(res, ["Golpe", "filho da puta"]);
});

test("encontrarPalavraProibida detecta termo exato sem falso positivo em substring", () => {
  const blacklist = ["puta", "golpe", "filho da mãe"];
  assert.equal(encontrarPalavraProibida("Comprei um computador novo na Amazon!", blacklist), null);
  assert.equal(encontrarPalavraProibida("Isso parece golpe, cuidado!", blacklist), "golpe");
  assert.equal(encontrarPalavraProibida("Que FILHO DA MAE esse vendedor", blacklist), "filho da mãe");
  assert.equal(encontrarPalavraProibida("Mensagem limpa de oferta R$ 99,90", blacklist), null);
});

test("formatarMensagemModeracao substitui variaveis corretamente", () => {
  const aviso = formatarMensagemModeracao(MSG_AVISO_PADRAO, {
    usuario: "@5511999998888",
    avisos: 2,
    limite: 3,
  });
  assert.ok(aviso.includes("@5511999998888"));
  assert.ok(aviso.includes("*2/3*"));

  const ban = formatarMensagemModeracao(MSG_BAN_PADRAO, {
    usuario: "@5511999998888",
    avisos: 3,
    limite: 3,
  });
  assert.ok(ban.includes("@5511999998888"));
  assert.ok(ban.includes("*3/3*"));
});

test("numeroDoParticipante extrai digitos do JID do WhatsApp", () => {
  assert.equal(numeroDoParticipante("5511999998888:12@s.whatsapp.net"), "5511999998888");
  assert.equal(numeroDoParticipante("5511988887777@s.whatsapp.net"), "5511988887777");
});
