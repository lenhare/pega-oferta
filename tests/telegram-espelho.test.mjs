// Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extrairTextoDeMensagemTelegram,
  normalizarChatIdTelegram,
} from "../src/lib/telegram-bot-parser.ts";
import { extrairTituloCanalDaPrevia } from "../src/lib/telegram-publico.ts";

test("extrai texto simples e legenda de foto com text_link escondido", () => {
  const msg = {
    caption: "Fone Bluetooth XYZ por R$ 89,90 — Pegar oferta",
    caption_entities: [
      { type: "text_link", offset: 34, length: 12, url: "https://amzn.to/3abcDEF" },
      { type: "bold", offset: 0, length: 18 },
    ],
  };
  assert.equal(
    extrairTextoDeMensagemTelegram(msg),
    "Fone Bluetooth XYZ por R$ 89,90 — Pegar oferta\nhttps://amzn.to/3abcDEF"
  );
});

test("nao duplica URL que ja aparece no texto da mensagem", () => {
  const msg = {
    text: "Oferta R$ 199,90 https://amzn.to/3abcDEF",
    entities: [{ type: "text_link", offset: 17, length: 23, url: "https://amzn.to/3abcDEF" }],
  };
  assert.equal(
    extrairTextoDeMensagemTelegram(msg),
    "Oferta R$ 199,90 https://amzn.to/3abcDEF"
  );
});

test("ignora links nao-http em text_link e retorna vazio para mensagem sem texto", () => {
  assert.equal(extrairTextoDeMensagemTelegram({}), "");
  assert.equal(
    extrairTextoDeMensagemTelegram({
      text: "Fale no suporte",
      entities: [{ type: "text_link", offset: 0, length: 4, url: "tg://resolve?domain=suporte" }],
    }),
    "Fale no suporte"
  );
});

test("normaliza chat_id numerico, @username e link t.me", () => {
  assert.equal(normalizarChatIdTelegram("-1001234567890"), "-1001234567890");
  assert.equal(normalizarChatIdTelegram("@grupo_ofertas"), "@grupo_ofertas");
  assert.equal(normalizarChatIdTelegram("grupo_ofertas"), "@grupo_ofertas");
  assert.equal(normalizarChatIdTelegram("https://t.me/grupo_ofertas"), "@grupo_ofertas");
  assert.equal(normalizarChatIdTelegram("t.me/s/grupo_ofertas"), "@grupo_ofertas");
  assert.equal(normalizarChatIdTelegram("https://t.me/+convitePrivado"), null);
  assert.equal(normalizarChatIdTelegram("https://evil.com/grupo_ofertas"), null);
  assert.equal(normalizarChatIdTelegram(""), null);
});

test("extrai titulo do canal da previa publica (og:title)", () => {
  const html = `<html><head><meta property="og:title" content="Ofertas Tech &amp; Games – Telegram" /></head></html>`;
  assert.equal(extrairTituloCanalDaPrevia(html), "Ofertas Tech & Games");
});

test("extrai links de botoes inline (reply_markup.inline_keyboard)", () => {
  const msg = {
    text: "Nintendo Switch 2 por R$ 2.999",
    reply_markup: {
      inline_keyboard: [[{ text: "Pegar oferta", url: "https://descpromo.com/r/xpmKYk" }]],
    },
  };
  assert.equal(
    extrairTextoDeMensagemTelegram(msg),
    "Nintendo Switch 2 por R$ 2.999\nhttps://descpromo.com/r/xpmKYk"
  );
});
