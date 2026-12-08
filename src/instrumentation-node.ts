import { rodarAgendadorPostagens } from "./lib/agendador";
import { tickPilotoAutomatico } from "./lib/automacao";
import { getDbGrupos, rodadaDeEnvios } from "./lib/grupos";
import { autoRefreshCookiesRoutine } from "./lib/playwright-service";
import { religarLinksSemLoja } from "./lib/religar-links";
import { sincronizarBotTelegram, temGrupoBotEspelhadoAtivo } from "./lib/telegram-espelho";

// Prepara grupos/nichos e liga as fontes por nicho na primeira vez
try {
  getDbGrupos();
} catch {
  /* banco ainda nao pronto: tenta no proximo uso */
}

const g = globalThis as typeof globalThis & {
  __pilotoTimer?: ReturnType<typeof setInterval>;
  __enviosTimer?: ReturnType<typeof setInterval>;
  __linksTimer?: ReturnType<typeof setInterval>;
  __cookiesKeepAliveTimer?: ReturnType<typeof setInterval>;
  __telegramBotEspelhoTimer?: ReturnType<typeof setInterval>;
  __agendadorPostagensTimer?: ReturnType<typeof setInterval>;
};

// Busca de ofertas: no ritmo que a pessoa configurou
if (!g.__pilotoTimer) {
  g.__pilotoTimer = setInterval(() => {
    tickPilotoAutomatico().catch(() => {});
  }, 30_000);
}

// Envio: relogio proprio, cada grupo no ritmo dele (nao espera a busca terminar)
if (!g.__enviosTimer) {
  g.__enviosTimer = setInterval(() => {
    rodadaDeEnvios()
      .then((r) => {
        if (r.postadas) console.log(`[envios] ${r.notas.join(" | ")}`);
      })
      .catch(() => {});
  }, 20_000);
}

// Ofertas que cairam por link (encurtador novo, vitrine do ML): tenta de novo e devolve pra esteira
if (!g.__linksTimer) {
  g.__linksTimer = setInterval(() => {
    religarLinksSemLoja().catch(() => {});
  }, 60_000);
}

// Keep-alive preventivo de cookies (Mercado Livre e Amazon) via Playwright (executa a cada ~25 min)
if (!g.__cookiesKeepAliveTimer) {
  g.__cookiesKeepAliveTimer = setInterval(() => {
    autoRefreshCookiesRoutine().catch(() => {});
  }, 5 * 60_000);
}

// Espelhamento de grupos do Telegram via Bot API em tempo quase real (so consulta se houver grupo ativo)
if (!g.__telegramBotEspelhoTimer) {
  g.__telegramBotEspelhoTimer = setInterval(() => {
    if (temGrupoBotEspelhadoAtivo()) {
      sincronizarBotTelegram().catch(() => {});
    }
  }, 20_000);
}

// Agendador de postagens recorrentes (verifica a cada 30s)
if (!g.__agendadorPostagensTimer) {
  g.__agendadorPostagensTimer = setInterval(() => {
    rodarAgendadorPostagens()
      .then((r) => {
        if (r.disparadas || r.expiradas) {
          console.log(`[agendador] ${r.disparadas} postagem(ns) disparada(s), ${r.expiradas} encerrada(s)`);
        }
      })
      .catch(() => {});
  }, 30_000);
}
