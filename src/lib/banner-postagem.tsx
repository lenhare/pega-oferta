/**
 * Gerador server-side do Banner de Postagem (1080x1080 JPEG), seguindo o mesmo visual
 * da extensao Chrome: cabecalho de 160px com gradiente, selo/logo a esquerda, @ a direita
 * e foto do produto centralizada no corpo.
 */
import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { getConfigOperacao, type Oferta } from "./db";
import { fetchSeguro } from "./rede-segura";
import {
  buscarMarcaPorId,
  ehMarcaPrincipal,
  lerConfigBanner,
} from "./banner-config";
import {
  coresGradienteBanner,
  resolverSeloLojaBanner,
  type BannerConfig,
} from "./banner-tipos";

let fontesCache: { r: Buffer; b: Buffer } | null = null;
function carregarFontes() {
  if (!fontesCache) {
    const pasta = path.join(process.cwd(), "node_modules/@fontsource/ibm-plex-mono/files");
    fontesCache = {
      r: fs.readFileSync(path.join(pasta, "ibm-plex-mono-latin-400-normal.woff")),
      b: fs.readFileSync(path.join(pasta, "ibm-plex-mono-latin-700-normal.woff")),
    };
  }
  return fontesCache;
}

/** Baixa a foto do produto com seguranca e converte para PNG data URI (Satori nao le WebP/AVIF). */
async function fotoDoProdutoParaBanner(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url || "")) return "";
  try {
    const res = await fetchSeguro(url, {
      signal: AbortSignal.timeout(12_000),
      headers: { Accept: "image/*" },
    });
    if (!res.ok || !/^image\//i.test(res.headers.get("content-type") || "")) return "";
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 15 * 1024 * 1024) return "";
    const png = await sharp(bytes, { limitInputPixels: 40_000_000 })
      .resize(980, 860, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return "";
  }
}

const cacheLogo = new Map<string, string>();

/** Converte logo (incluindo SVG/WebP) para PNG data URI nitido, pronto para o Satori. */
async function logoProntoParaBanner(logo: string): Promise<string> {
  if (!logo) return "";
  if (logo.startsWith("data:image/png") || logo.startsWith("data:image/jpeg")) return logo;
  const salvo = cacheLogo.get(logo);
  if (salvo) return salvo;
  try {
    const base64 = logo.slice(logo.indexOf(",") + 1);
    const raw = Buffer.from(base64, "base64");
    const png = await sharp(raw, { density: 300, limitInputPixels: 40_000_000 })
      .resize(640, 180, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    const pronto = `data:image/png;base64,${png.toString("base64")}`;
    if (cacheLogo.size > 20) cacheLogo.clear();
    cacheLogo.set(logo, pronto);
    return pronto;
  } catch {
    return "";
  }
}

export type DadosOfertaBanner = Pick<
  Oferta,
  "titulo" | "loja" | "desconto_pct" | "imagem_url" | "url_original" | "url_afiliado"
> & {
  marca_id?: string | null;
};

export interface OpcoesGerarBanner {
  /** Override da configuracao (ex.: previa ao vivo antes de salvar). */
  config?: BannerConfig;
  /** Marca usada para resolver o kit de banner, nome e heranca de identidade. */
  marcaId?: string | null;
  /** Se true, permite gerar mesmo sem foto do produto (usado na previa). */
  permitirSemFoto?: boolean;
}

/**
 * Gera o banner 1080x1080 em JPEG.
 * Se `permitirSemFoto` for false e nao houver foto valida, retorna null.
 */
export async function gerarBannerPostagem(
  oferta: DadosOfertaBanner,
  opcoes: OpcoesGerarBanner = {}
): Promise<Buffer | null> {
  const marcaId = (opcoes.marcaId ?? oferta.marca_id ?? "").trim() || null;
  const principal = ehMarcaPrincipal(marcaId);
  const marca = marcaId ? buscarMarcaPorId(marcaId) : null;

  const bannerCfg = opcoes.config ?? lerConfigBanner(marcaId);
  const opCfg = getConfigOperacao();

  // Marcas secundarias nao herdam a logo nem o @ globais da marca principal
  const logoBruto =
    bannerCfg.logo_data_url || (principal ? opCfg.logo_data_url : "") || "";
  const [foto, logo] = await Promise.all([
    fotoDoProdutoParaBanner(oferta.imagem_url || ""),
    bannerCfg.exibir_selo && bannerCfg.origem_selo === "marca" && logoBruto
      ? logoProntoParaBanner(logoBruto)
      : Promise.resolve(""),
  ]);

  if (!foto && !opcoes.permitirSemFoto) {
    return null;
  }

  const [corInicio, corFim] = coresGradienteBanner(bannerCfg);
  const corFundo = bannerCfg.cor_fundo || "#ffffff";
  const nomeMarca = (
    bannerCfg.texto_marca ||
    marca?.nome ||
    (principal ? opCfg.nome_vitrine : "") ||
    "PEGA-OFERTA"
  )
    .trim()
    .toUpperCase();
  const arrobaFinal = (
    bannerCfg.arroba ||
    (principal ? opCfg.arroba_marca : "") ||
    ""
  ).trim();
  const seloLoja =
    bannerCfg.exibir_selo && bannerCfg.origem_selo === "loja"
      ? resolverSeloLojaBanner(oferta.loja, oferta.url_original || oferta.url_afiliado)
      : null;
  const desconto =
    bannerCfg.exibir_desconto && oferta.desconto_pct && oferta.desconto_pct > 0
      ? Math.round(oferta.desconto_pct)
      : 0;

  const elemento = (
    <div
      style={{
        width: 1080,
        height: 1080,
        display: "flex",
        flexDirection: "column",
        background: corFundo,
        fontFamily: "Plex",
      }}
    >
      {/* Cabecalho 160px com gradiente (igual a extensao) */}
      <div
        style={{
          width: 1080,
          height: 160,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 50px",
          background: `linear-gradient(90deg, ${corInicio} 0%, ${corFim} 100%)`,
          flexShrink: 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", maxWidth: 640 }}>
          {bannerCfg.exibir_selo ? (
            logo ? (
              <img
                src={logo}
                alt=""
                style={{
                  maxWidth: 320,
                  maxHeight: 90,
                  objectFit: "contain",
                }}
              />
            ) : seloLoja ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  height: 56,
                  padding: "0 24px",
                  borderRadius: 12,
                  background: seloLoja.bg,
                  color: seloLoja.fg,
                  fontSize: 30,
                  fontWeight: 700,
                  letterSpacing: 0.5,
                }}
              >
                {seloLoja.texto}
              </div>
            ) : (
              <div
                style={{
                  color: "#ffffff",
                  fontSize: 38,
                  fontWeight: 700,
                  letterSpacing: 1,
                }}
              >
                {nomeMarca}
              </div>
            )
          ) : null}
        </div>

        {bannerCfg.exibir_arroba && arrobaFinal ? (
          <div
            style={{
              color: "rgba(255,255,255,0.92)",
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            {arrobaFinal}
          </div>
        ) : null}
      </div>

      {/* Corpo com foto do produto centralizada */}
      <div
        style={{
          position: "relative",
          width: 1080,
          height: 920,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: corFundo,
          padding: "30px 50px",
        }}
      >
        {foto ? (
          <img
            src={foto}
            alt=""
            style={{
              maxWidth: 980,
              maxHeight: 860,
              objectFit: "contain",
            }}
          />
        ) : (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              width: 560,
              height: 560,
              borderRadius: 36,
              background: "#f3f4f6",
              border: "3px dashed #d1d5db",
              color: "#6b7280",
              padding: 40,
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: 34, fontWeight: 700, color: "#374151" }}>
              FOTO DO PRODUTO
            </div>
            <div style={{ marginTop: 14, fontSize: 22, color: "#6b7280" }}>
              {oferta.titulo ? oferta.titulo.slice(0, 60) : "Prévia do banner 1080×1080"}
            </div>
          </div>
        )}

        {desconto > 0 ? (
          <div
            style={{
              position: "absolute",
              top: 32,
              right: 36,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: corInicio,
              color: "#ffffff",
              fontSize: 36,
              fontWeight: 700,
              padding: "12px 24px",
              borderRadius: 16,
            }}
          >
            {`-${desconto}% OFF`}
          </div>
        ) : null}
      </div>
    </div>
  );

  const { r, b } = carregarFontes();
  const png = Buffer.from(
    await new ImageResponse(elemento, {
      width: 1080,
      height: 1080,
      fonts: [
        { name: "Plex", data: r, weight: 400 },
        { name: "Plex", data: b, weight: 700 },
      ],
    }).arrayBuffer()
  );

  return sharp(png)
    .flatten({ background: corFundo })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

export interface BannerPronto {
  buffer: Buffer;
  dataUrl: string;
}

/**
 * Gera o banner pronto para envio quando a funcionalidade esta ativa e a oferta tem imagem.
 * Nunca lanca excecao: em caso de falha, retorna null para o disparo seguir com a imagem original.
 */
export async function gerarBannerSeAtivo(
  oferta: DadosOfertaBanner
): Promise<BannerPronto | null> {
  try {
    const marcaId = (oferta.marca_id || "").trim() || null;
    const cfg = lerConfigBanner(marcaId);
    if (!cfg.ativo || !oferta.imagem_url) return null;
    const buffer = await gerarBannerPostagem(oferta, {
      config: cfg,
      marcaId,
      permitirSemFoto: false,
    });
    if (!buffer) return null;
    return {
      buffer,
      dataUrl: `data:image/jpeg;base64,${buffer.toString("base64")}`,
    };
  } catch (err) {
    console.warn(
      "[banner-postagem] Falha ao gerar banner, usando imagem original:",
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}
