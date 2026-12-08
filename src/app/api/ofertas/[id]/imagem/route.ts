import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { EnderecoBloqueado, fetchSeguro } from "@/lib/rede-segura";

export const dynamic = "force-dynamic";

const MAX_BYTES = 15 * 1024 * 1024;

/**
 * Proxy same-origin da imagem da oferta salva no banco.
 * Evita erro de CORS (tainted canvas) ao desenhar a foto no Story 9:16 e exportar PNG.
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const row = getDb()
    .prepare("SELECT imagem_url FROM ofertas WHERE id = ?")
    .get(id) as { imagem_url?: string } | undefined;

  const url = (row?.imagem_url || "").trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    return NextResponse.json({ erro: "Imagem nao disponivel." }, { status: 404 });
  }

  try {
    const res = await fetchSeguro(url, {
      signal: AbortSignal.timeout(12_000),
      headers: {
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) {
      return NextResponse.json({ erro: "Falha ao baixar imagem." }, { status: 502 });
    }
    const contentType = res.headers.get("content-type") || "";
    if (!/^image\//i.test(contentType)) {
      return NextResponse.json({ erro: "Conteudo nao e uma imagem." }, { status: 415 });
    }
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_BYTES) {
      return NextResponse.json({ erro: "Imagem invalida ou grande demais." }, { status: 413 });
    }
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType.split(";")[0] || "image/jpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    if (err instanceof EnderecoBloqueado) {
      return NextResponse.json({ erro: "Endereco bloqueado." }, { status: 403 });
    }
    return NextResponse.json({ erro: "Erro ao carregar imagem." }, { status: 502 });
  }
}
