import test from "node:test";
import assert from "node:assert/strict";
import {
  calcularCotaPix,
  diasParaVencimento,
  estaEmJanelaRenovacao,
  formatarDataBr,
  formatarWhatsappBr,
  jidWhatsappDeNumero,
  montarMensagemCobrancaPix,
  montarMensagemEmailsParaAdm,
  montarMensagemRenovacaoD30,
  normalizarWhatsappNso,
} from "../src/lib/nso-utils.ts";

test("normalizarWhatsappNso e jidWhatsappDeNumero formatam numeros BR", () => {
  assert.equal(normalizarWhatsappNso("(11) 99999-8888"), "5511999998888");
  assert.equal(normalizarWhatsappNso("+55 41 98888-7777"), "5541988887777");
  assert.equal(jidWhatsappDeNumero("(11) 99999-8888"), "5511999998888@s.whatsapp.net");
  assert.equal(jidWhatsappDeNumero("120363000@g.us"), "120363000@g.us");
  assert.equal(formatarWhatsappBr("5511999998888"), "(11) 99999-8888");
});

test("calcularCotaPix divide valor total por 8 arredondando para cima nos centavos", () => {
  assert.equal(calcularCotaPix(421.99, 8), 52.75);
  assert.equal(calcularCotaPix(400, 8), 50);
  assert.equal(calcularCotaPix(0, 8), 0);
});

test("diasParaVencimento e estaEmJanelaRenovacao detectam janela D-30", () => {
  const agora = Date.parse("2026-12-15T12:00:00-03:00");
  assert.equal(diasParaVencimento("2027-01-10", agora), 27);
  assert.equal(estaEmJanelaRenovacao("2027-01-10", 30, agora), true);
  assert.equal(estaEmJanelaRenovacao("2027-03-01", 30, agora), false);
  assert.equal(formatarDataBr("2027-01-10"), "10/01/2027");
});

test("templates de WhatsApp da Familia NSO incluem Pix, e-mails e aviso D-30", () => {
  const pix = montarMensagemCobrancaPix({
    nomeMembro: "Lucas",
    nomeFamilia: "Família NSO #1",
    plano: "NSO + Pacote Adicional",
    valorCota: 52.75,
    admNome: "Mariana",
    admPixChave: "mariana@pix.com",
  });
  assert.match(pix, /Lucas/);
  assert.match(pix, /R\$ 52,75/);
  assert.match(pix, /mariana@pix\.com/);

  const emails = montarMensagemEmailsParaAdm({
    admNome: "Mariana",
    nomeFamilia: "Família NSO #1",
    plano: "NSO + Pacote Adicional",
    emails: [
      { nome: "Lucas", email: "lucas@nintendo.com" },
      { nome: "Ana", email: "ana@nintendo.com" },
    ],
  });
  assert.match(emails, /1\. Lucas: lucas@nintendo\.com/);
  assert.match(emails, /2\. Ana: ana@nintendo\.com/);

  const d30 = montarMensagemRenovacaoD30({
    nomeFamilia: "Família NSO #1",
    dataVencimento: "2027-01-10",
    valorCota: 52.75,
  });
  assert.match(d30, /10\/01\/2027/);
  assert.match(d30, /VOU RENOVAR/);
  assert.match(d30, /VOU SAIR/);
});
