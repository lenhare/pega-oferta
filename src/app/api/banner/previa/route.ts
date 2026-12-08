import { getDb, type Oferta } from "@/lib/db";
import { lerConfigBanner } from "@/lib/banner-config";
import { validarConfigBanner } from "@/lib/banner-tipos";
import { gerarBannerPostagem, type DadosOfertaBanner } from "@/lib/banner-postagem";

export const dynamic = "force-dynamic";

const OFERTA_EXEMPLO: DadosOfertaBanner = {
  titulo: "Fone de Ouvido Bluetooth com Cancelamento de Ruído",
  loja: "amazon",
  desconto_pct: 45,
  imagem_url: "",
  url_original: "https://www.amazon.com.br/dp/B0EXAMPLE",
  url_afiliado: "https://www.amazon.com.br/dp/B0EXAMPLE",
};

/** Previa ao vivo do banner 1080x1080 de uma marca especifica com a configuracao da tela. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    marca_id?: string;
    config?: unknown;
    oferta_id?: string;
    loja_demo?: string;
  };

  const marcaId =
    typeof body.marca_id === "string" && body.marca_id.trim()
      ? body.marca_id.trim()
      : null;

  const r =
    body.config === undefined
      ? { config: lerConfigBanner(marcaId) }
      : validarConfigBanner(body.config);
  if ("erro" in r) {
    return Response.json({ erro: r.erro }, { status: 400 });
  }

  const db = getDb();
  const ofertaBanco = (
    body.oferta_id
      ? db.prepare("SELECT * FROM ofertas WHERE id = ?").get(body.oferta_id)
      : marcaId
        ? db
            .prepare(
              "SELECT * FROM ofertas WHERE marca_id = ? AND length(imagem_url) > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 1"
            )
            .get(marcaId) ||
          db
            .prepare(
              "SELECT * FROM ofertas WHERE length(imagem_url) > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 1"
            )
            .get()
        : db
            .prepare(
              "SELECT * FROM ofertas WHERE length(imagem_url) > 0 AND status != 'descartada' ORDER BY criado_em DESC LIMIT 1"
            )
            .get()
  ) as Oferta | undefined;

  const base: DadosOfertaBanner = ofertaBanco || OFERTA_EXEMPLO;
  const ofertaFinal: DadosOfertaBanner =
    body.loja_demo && body.loja_demo !== "auto"
      ? { ...base, loja: body.loja_demo }
      : base;

  try {
    const jpeg = await gerarBannerPostagem(ofertaFinal, {
      config: r.config,
      marcaId,
      permitirSemFoto: true,
    });
    if (!jpeg) {
      return Response.json({ erro: "Não foi possível gerar a prévia do banner." }, { status: 500 });
    }
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return Response.json(
      { erro: e instanceof Error ? e.message : "Falha ao gerar o banner." },
      { status: 500 }
    );
  }
}
