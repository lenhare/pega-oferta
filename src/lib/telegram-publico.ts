/**
 * Espelho de canal PUBLICO do Telegram pela previa da web (https://t.me/s/<canal>).
 * Sem login, sem API ID e sem numero de telefone: nao ha conta para ser banida.
 * So funciona com canal publico que deixa a previa ligada (a maioria dos canais de oferta).
 * Sem dependencias para poder ser testado direto (tests/telegram-publico.test.mjs).
 */

export interface PostTelegram {
  /** Numero do post no canal (cresce a cada post). */
  id: number;
  texto: string;
  /** Foto do post, quando tem. */
  foto: string;
  /** Data do post (ISO), quando a previa informa. */
  data: string;
}

const NOME_CANAL = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;

/** "https://t.me/canal", "t.me/s/canal", "@canal" ou "canal" -> "canal". null se nao for canal publico. */
export function canalTelegramDaUrl(valor: string | null | undefined): string | null {
  const bruto = (valor || "").trim();
  if (!bruto) return null;
  if (bruto.startsWith("@")) return NOME_CANAL.test(bruto.slice(1)) ? bruto.slice(1) : null;
  if (NOME_CANAL.test(bruto)) return bruto;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(bruto) ? bruto : `https://${bruto}`);
  } catch {
    return null;
  }
  if (!/^(www\.)?(t\.me|telegram\.me)$/i.test(url.hostname)) return null;
  const partes = url.pathname.split("/").filter(Boolean);
  const nome = partes[0] === "s" ? partes[1] : partes[0];
  // t.me/+convite e t.me/joinchat/... sao grupos privados: nao tem previa publica
  if (!nome || nome === "joinchat" || !NOME_CANAL.test(nome)) return null;
  return nome;
}

export function urlPreviaTelegram(canal: string): string {
  return `https://t.me/s/${canal}`;
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodificar(texto: string): string {
  return texto.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteira, nome: string) => {
    if (nome[0] === "#") {
      const n = nome[1] === "x" || nome[1] === "X" ? parseInt(nome.slice(2), 16) : Number(nome.slice(1));
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : inteira;
    }
    return ENTIDADES[nome.toLowerCase()] ?? inteira;
  });
}

/** HTML do texto do post -> texto puro, com o endereco real de cada link. */
export function htmlParaTexto(html: string): string {
  const comLinks = html.replace(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, dentro: string) => {
    const destino = decodificar(href).trim();
    const visivel = decodificar(dentro.replace(/<[^>]+>/g, "")).trim();
    if (!/^https?:\/\//i.test(destino)) return visivel;
    // Texto do link ja e o proprio endereco (as vezes cortado com "..."): fica so o endereco
    const semProtocolo = (u: string) => u.replace(/^https?:\/\//i, "").replace(/…$|\.\.\.$/, "");
    if (!visivel || destino.replace(/^https?:\/\//i, "").startsWith(semProtocolo(visivel))) return ` ${destino} `;
    return `${visivel} ${destino} `;
  });
  const texto = comLinks
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodificar(texto)
    .split("\n")
    .map((linha) => linha.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Posts da pagina de previa, do mais antigo para o mais novo.
 * O nome do canal vem da propria pagina: o Telegram mostra o canal pelo nome atual, que pode
 * ser diferente do digitado (t.me/s/promobit abre "ofertasdecomputador").
 */
export function lerPostsDaPrevia(html: string): PostTelegram[] {
  const posts: PostTelegram[] = [];
  const blocos = html.split(/<div class="tgme_widget_message_wrap/).slice(1);
  let canalDaPagina = "";
  for (const bloco of blocos) {
    const ref = bloco.match(/data-post="([A-Za-z0-9_]+)\/(\d+)"/);
    if (!ref) continue;
    canalDaPagina ||= ref[1].toLowerCase();
    // Post de outro canal no meio da pagina (nao acontece na previa normal): fica de fora
    if (ref[1].toLowerCase() !== canalDaPagina) continue;
    const id = Number(ref[2]);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    // Texto do proprio post (a citacao de resposta usa outra classe e fica de fora)
    const htmlTexto = bloco.match(/<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/)?.[1] || "";
    let texto = htmlParaTexto(htmlTexto);
    // Links colocados em botoes inline do post (ex.: "Pegar oferta" -> https://bit.ly/... ou https://descpromo.com/...)
    const urlsBotoes: string[] = [];
    for (const m of bloco.matchAll(/<a\b[^>]*class="[^"]*tgme_widget_message_inline_button[^"]*"[^>]*href="([^"]+)"/gi)) {
      const u = decodificar(m[1]).trim();
      if (/^https?:\/\//i.test(u) && !texto.includes(u) && !urlsBotoes.includes(u)) urlsBotoes.push(u);
    }
    for (const m of bloco.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*class="[^"]*tgme_widget_message_inline_button[^"]*"/gi)) {
      const u = decodificar(m[1]).trim();
      if (/^https?:\/\//i.test(u) && !texto.includes(u) && !urlsBotoes.includes(u)) urlsBotoes.push(u);
    }
    if (urlsBotoes.length > 0) {
      texto = texto ? `${texto}\n${urlsBotoes.join("\n")}` : urlsBotoes.join("\n");
    }
    if (!texto) continue;
    const foto = decodificar(
      bloco.match(/tgme_widget_message_photo_wrap[^>]*background-image:url\('([^']+)'\)/)?.[1] || ""
    );
    const data = bloco.match(/<time[^>]*datetime="([^"]+)"/)?.[1] || "";
    posts.push({ id, texto, foto: /^https:\/\//i.test(foto) ? foto : "", data: Number.isNaN(Date.parse(data)) ? "" : data });
  }
  return posts.sort((a, b) => a.id - b.id);
}

/** Nome do canal exibido na previa (meta og:title), ou vazio se nao achar. */
export function extrairTituloCanalDaPrevia(html: string): string {
  const m =
    html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i) ||
    html.match(/<meta\s+content="([^"]+)"\s+property="og:title"/i) ||
    html.match(/<div class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/i);
  if (!m?.[1]) return "";
  const limpo = decodificar(m[1].replace(/<[^>]+>/g, ""))
    .replace(/\s*–\s*Telegram\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return limpo.slice(0, 80);
}
