import { erroTagMercadoLivre, normalizarTagMercadoLivre } from "@/lib/afiliado";
import { NextResponse } from "next/server";
import { getDb, type Marca } from "@/lib/db";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();
  const body = (await req.json()) as Partial<Marca>;

  const atual = db.prepare("SELECT * FROM marcas WHERE id = ?").get(id) as Marca | undefined;
  if (!atual) {
    return NextResponse.json({ erro: "Marca nao encontrada." }, { status: 404 });
  }
  if (body.nome !== undefined && !body.nome.trim()) {
    return NextResponse.json({ erro: "Nome da marca obrigatorio." }, { status: 400 });
  }
  const erroMl = erroTagMercadoLivre(body.mercadolivre_tag);
  if (body.mercadolivre_tag !== undefined && erroMl) {
    return NextResponse.json({ erro: erroMl }, { status: 400 });
  }

  db.prepare(`
    UPDATE marcas SET
      nome = ?,
      nichos = ?,
      palavras_bloqueadas = ?,
      preco_min = ?,
      preco_max = ?,
      amazon_tag = ?,
      shopee_id = ?,
      mercadolivre_tag = ?,
      aliexpress_id = ?,
      awin_id = ?,
      template_mensagem = ?
    WHERE id = ?
  `).run(
    body.nome !== undefined ? body.nome.trim() : atual.nome,
    body.nichos ?? atual.nichos,
    body.palavras_bloqueadas ?? atual.palavras_bloqueadas,
    body.preco_min !== undefined ? Number(body.preco_min) : atual.preco_min,
    body.preco_max !== undefined ? Number(body.preco_max) : atual.preco_max,
    body.amazon_tag ?? atual.amazon_tag,
    body.shopee_id ?? atual.shopee_id,
    body.mercadolivre_tag !== undefined ? normalizarTagMercadoLivre(body.mercadolivre_tag) : atual.mercadolivre_tag,
    body.aliexpress_id ?? atual.aliexpress_id,
    body.awin_id ?? atual.awin_id,
    body.template_mensagem ?? atual.template_mensagem,
    id
  );

  const marca = db.prepare("SELECT * FROM marcas WHERE id = ?").get(id);
  return NextResponse.json({ marca });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const db = getDb();

  const atual = db.prepare("SELECT * FROM marcas WHERE id = ?").get(id) as Marca | undefined;
  if (!atual) {
    return NextResponse.json({ erro: "Marca não encontrada." }, { status: 404 });
  }

  const { total } = db.prepare("SELECT COUNT(*) as total FROM marcas").get() as { total: number };
  if (total <= 1) {
    return NextResponse.json(
      { erro: "Você precisa manter pelo menos uma marca cadastrada." },
      { status: 400 }
    );
  }

  const substituta = db
    .prepare("SELECT id FROM marcas WHERE id != ? ORDER BY criado_em ASC LIMIT 1")
    .get(id) as { id: string } | undefined;

  if (!substituta) {
    return NextResponse.json(
      { erro: "Não foi possível encontrar outra marca para assumir os registros." },
      { status: 400 }
    );
  }

  db.prepare("UPDATE fontes SET marca_id = ? WHERE marca_id = ?").run(substituta.id, id);
  db.prepare("UPDATE ofertas SET marca_id = ? WHERE marca_id = ?").run(substituta.id, id);
  db.prepare("UPDATE conexoes SET marca_id = ? WHERE marca_id = ?").run(substituta.id, id);
  db.prepare("DELETE FROM configuracoes WHERE chave LIKE ?").run(`marca:${id}:%`);
  db.prepare("DELETE FROM marcas WHERE id = ?").run(id);

  return NextResponse.json({ ok: true, id, substituta_id: substituta.id });
}