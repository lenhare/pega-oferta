/**
 * Helpers puros para o espelhamento de grupos/canais do Telegram via Bot API.
 * Sem dependencias externas para facilitar testes unitarios diretos.
 */

export interface TelegramMessageEntity {
  type?: string;
  offset?: number;
  length?: number;
  url?: string;
}

export interface TelegramInlineKeyboardButton {
  text?: string;
  url?: string;
}

export interface TelegramBotMessageLike {
  text?: string;
  caption?: string;
  entities?: TelegramMessageEntity[];
  caption_entities?: TelegramMessageEntity[];
  reply_markup?: {
    inline_keyboard?: TelegramInlineKeyboardButton[][];
  };
  date?: number;
}

/**
 * Extrai o texto completo de uma mensagem do Telegram (text ou caption)
 * e acrescenta URLs escondidas em links clicaveis (entidades `text_link`)
 * e botoes inline (`reply_markup.inline_keyboard`), evitando duplicar links.
 */
export function extrairTextoDeMensagemTelegram(msg: TelegramBotMessageLike | null | undefined): string {
  if (!msg) return "";
  const texto = typeof msg.text === "string" ? msg.text.trim() : "";
  const usandoTexto = texto.length > 0;
  const base = usandoTexto ? texto : (msg.caption || "").trim();
  const entities = usandoTexto ? msg.entities : msg.caption_entities;
  const keyboard = msg.reply_markup?.inline_keyboard;

  if (!base && (!entities || entities.length === 0) && (!keyboard || keyboard.length === 0)) return "";

  const extras: string[] = [];
  if (Array.isArray(entities)) {
    for (const ent of entities) {
      if (ent?.type !== "text_link" || typeof ent.url !== "string") continue;
      const url = ent.url.trim();
      if (!/^https?:\/\//i.test(url)) continue;
      if (!base.includes(url) && !extras.includes(url)) {
        extras.push(url);
      }
    }
  }
  if (Array.isArray(keyboard)) {
    for (const linha of keyboard) {
      if (!Array.isArray(linha)) continue;
      for (const btn of linha) {
        if (typeof btn?.url !== "string") continue;
        const url = btn.url.trim();
        if (!/^https?:\/\//i.test(url)) continue;
        if (!base.includes(url) && !extras.includes(url)) {
          extras.push(url);
        }
      }
    }
  }

  if (extras.length === 0) return base;
  return base ? `${base}\n${extras.join("\n")}` : extras.join("\n");
}

const USERNAME_TG = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;

/**
 * Aceita chat_id numerico (ex: -1001234567890), @username ou link t.me/username.
 * Retorna o identificador pronto para a Bot API ou null se invalido.
 */
export function normalizarChatIdTelegram(valor: string | null | undefined): string | null {
  const bruto = (valor || "").trim();
  if (!bruto) return null;
  if (/^-?\d{5,20}$/.test(bruto)) return bruto;
  if (bruto.startsWith("@")) {
    const u = bruto.slice(1);
    return USERNAME_TG.test(u) ? `@${u}` : null;
  }
  if (USERNAME_TG.test(bruto)) return `@${bruto}`;
  try {
    const url = new URL(/^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
    if (!/^(www\.)?(t\.me|telegram\.me)$/i.test(url.hostname)) return null;
    const partes = url.pathname.split("/").filter(Boolean);
    const nome = partes[0] === "s" ? partes[1] : partes[0];
    if (!nome || nome === "joinchat" || !USERNAME_TG.test(nome)) return null;
    return `@${nome}`;
  } catch {
    return null;
  }
}
