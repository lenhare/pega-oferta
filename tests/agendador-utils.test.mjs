import test from "node:test";
import assert from "node:assert/strict";
import {
  deveDispararPostagem,
  estaDentroDaJanelaHorario,
  formatarMarkdownParaWhatsApp,
  parsearDestinos,
  parsearDiasSemana,
} from "../src/lib/agendador-utils.ts";

const BASE_POST = {
  ativa: true,
  destinos: [{ tipo: "whatsapp_grupo", id: "123@g.us", nome: "Grupo VIP" }],
  data_inicio: "2026-12-08T08:00",
  duracao_dias: null,
  dias_semana: [0, 1, 2, 3, 4, 5, 6],
  hora_inicio: "08:00",
  hora_fim: "22:00",
  intervalo_min: 60,
  ultimo_envio_em: null,
};

test("parsearDiasSemana filtra, deduplica e ordena dias validos", () => {
  assert.deepEqual(parsearDiasSemana("5, 1, 3, 1, 9, -1"), [1, 3, 5]);
  assert.deepEqual(parsearDiasSemana([6, 0, 6]), [0, 6]);
});

test("parsearDestinos deduplica e valida destinos", () => {
  const res = parsearDestinos([
    { tipo: "whatsapp_grupo", id: "111@g.us", nome: "Ofertas" },
    { tipo: "whatsapp_grupo", id: "111@g.us", nome: "Duplicado" },
    { tipo: "conexao", id: "cnx_1", nome: "Telegram" },
    { tipo: "invalido", id: "x", nome: "Ignorar" },
  ]);
  assert.equal(res.length, 2);
  assert.equal(res[0].id, "111@g.us");
  assert.equal(res[1].tipo, "conexao");
});

test("estaDentroDaJanelaHorario suporta janela normal e virada de meia-noite", () => {
  assert.equal(estaDentroDaJanelaHorario("08:00", "22:00", 10, 30), true);
  assert.equal(estaDentroDaJanelaHorario("08:00", "22:00", 23, 0), false);
  assert.equal(estaDentroDaJanelaHorario("20:00", "02:00", 23, 30), true);
  assert.equal(estaDentroDaJanelaHorario("20:00", "02:00", 1, 15), true);
  assert.equal(estaDentroDaJanelaHorario("20:00", "02:00", 12, 0), false);
});

test("deveDispararPostagem respeita ativa, data_inicio, duracao_dias, dias_semana, janela e intervalo", () => {
  // 2026-12-08 e terca-feira (diaSemana = 2). 14:00 BRT = 17:00 UTC.
  const agora = new Date("2026-12-08T17:00:00Z");

  assert.equal(deveDispararPostagem(BASE_POST, agora, "America/Sao_Paulo").pode, true);

  // Pausada
  assert.equal(deveDispararPostagem({ ...BASE_POST, ativa: false }, agora, "America/Sao_Paulo").pode, false);

  // Antes da data de inicio
  const antes = deveDispararPostagem(
    { ...BASE_POST, data_inicio: "2026-12-09T08:00" },
    agora,
    "America/Sao_Paulo"
  );
  assert.equal(antes.pode, false);
  assert.equal(antes.expirada, false);

  // Duracao expirada
  const expirada = deveDispararPostagem(
    { ...BASE_POST, data_inicio: "2026-12-01T08:00", duracao_dias: 5 },
    agora,
    "America/Sao_Paulo"
  );
  assert.equal(expirada.pode, false);
  assert.equal(expirada.expirada, true);

  // Fora do dia da semana (terca = 2 fora de [1, 3, 5])
  assert.equal(
    deveDispararPostagem({ ...BASE_POST, dias_semana: [1, 3, 5] }, agora, "America/Sao_Paulo").pode,
    false
  );

  // Fora da janela (14:00 fora de 18:00-22:00)
  assert.equal(
    deveDispararPostagem({ ...BASE_POST, hora_inicio: "18:00", hora_fim: "22:00" }, agora, "America/Sao_Paulo").pode,
    false
  );

  // Intervalo nao atingido (ultimo envio ha 30 min, intervalo 60 min)
  const recente = new Date(agora.getTime() - 30 * 60_000).toISOString();
  assert.equal(
    deveDispararPostagem({ ...BASE_POST, ultimo_envio_em: recente }, agora, "America/Sao_Paulo").pode,
    false
  );

  // Intervalo atingido (ultimo envio ha 65 min, intervalo 60 min)
  const antigo = new Date(agora.getTime() - 65 * 60_000).toISOString();
  assert.equal(
    deveDispararPostagem({ ...BASE_POST, ultimo_envio_em: antigo }, agora, "America/Sao_Paulo").pode,
    true
  );
});

test("formatarMarkdownParaWhatsApp converte **negrito** e ~~tachado~~ mantendo _italico_ e `codigo`", () => {
  assert.equal(
    formatarMarkdownParaWhatsApp("**Oferta** _relampago_ ~~R$ 100~~ `CUPOM10`"),
    "*Oferta* _relampago_ ~R$ 100~ `CUPOM10`"
  );
});
