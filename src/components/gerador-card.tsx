"use client";

import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";

interface OfertaCard {
  id: string;
  titulo: string;
  loja: string;
  preco: number;
  preco_antigo: number | null;
  desconto_pct: number | null;
  cupom: string;
  imagem_url?: string;
}

const NOMES_LOJAS: Record<string, string> = {
  amazon: "AMAZON",
  mercadolivre: "MERCADO LIVRE",
  shopee: "SHOPEE",
  aliexpress: "ALIEXPRESS",
  awin: "AWIN",
  outra: "OFERTA VERIFICADA",
};

function brl(v: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
}

function quebrarLinhas(ctx: CanvasRenderingContext2D, texto: string, maxWidth: number, maxLinhas = 4): string[] {
  const palavras = texto.trim().split(/\s+/).filter(Boolean);
  const linhas: string[] = [];
  let atual = "";
  let truncou = false;
  for (let i = 0; i < palavras.length; i++) {
    const p = palavras[i]!;
    const teste = atual ? `${atual} ${p}` : p;
    if (ctx.measureText(teste).width > maxWidth && atual) {
      linhas.push(atual);
      if (linhas.length >= maxLinhas) {
        truncou = true;
        break;
      }
      atual = p;
    } else {
      atual = teste;
    }
  }
  if (!truncou && atual && linhas.length < maxLinhas) linhas.push(atual);
  if (truncou && linhas.length > 0) {
    let ultima = linhas[linhas.length - 1]!;
    while (ultima.length > 3 && ctx.measureText(`${ultima}...`).width > maxWidth) {
      ultima = ultima.slice(0, -1).trimEnd();
    }
    linhas[linhas.length - 1] = `${ultima}...`;
  }
  return linhas;
}

function carregarImagem(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function GeradorCardModal({
  oferta,
  arrobaInicial,
  logoInicial,
  onClose,
}: {
  oferta: OfertaCard;
  arrobaInicial: string;
  logoInicial: string;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [escuro, setEscuro] = useState(true);
  const [arroba, setArroba] = useState(arrobaInicial || "@pegaoferta");
  const temImagem = Boolean(oferta.imagem_url?.trim());
  const [mostrarFoto, setMostrarFoto] = useState(temImagem);

  useEffect(() => {
    setMostrarFoto(Boolean(oferta.imagem_url?.trim()));
  }, [oferta.id, oferta.imagem_url]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let cancelado = false;
    const W = 1080;
    const H = 1920;
    canvas.width = W;
    canvas.height = H;

    const desenhar = (imgLogo?: HTMLImageElement | null, imgProduto?: HTMLImageElement | null) => {
      if (cancelado) return;

      // Fundo
      ctx.fillStyle = escuro ? "#0d0f12" : "#f5f6f8";
      ctx.fillRect(0, 0, W, H);

      // Hachura diagonal sutil no topo
      ctx.save();
      ctx.strokeStyle = escuro ? "rgba(255,255,255,0.05)" : "rgba(15,20,25,0.06)";
      ctx.lineWidth = 2;
      for (let i = -H; i < W + H; i += 28) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i - 600, 600);
        ctx.stroke();
      }
      ctx.restore();

      // Card central
      const cardX = 80;
      const cardY = imgProduto ? 170 : 260;
      const cardW = W - 160;
      const cardH = imgProduto ? 1520 : 1360;
      const padX = 64;
      const innerX = cardX + padX;
      const innerW = cardW - padX * 2;

      ctx.fillStyle = escuro ? "#15181d" : "#ffffff";
      ctx.strokeStyle = escuro ? "#262b33" : "#e3e6eb";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cardX, cardY, cardW, cardH, 48);
      ctx.fill();
      ctx.stroke();

      // Logo + @ no topo do card
      const topY = cardY + (imgProduto ? 76 : 90);
      if (imgLogo) {
        const size = imgProduto ? 76 : 92;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(innerX, topY - size / 2, size, size, 20);
        ctx.clip();
        ctx.drawImage(imgLogo, innerX, topY - size / 2, size, size);
        ctx.restore();
        ctx.fillStyle = escuro ? "#eceef2" : "#0f1419";
        ctx.font = imgProduto ? "700 36px sans-serif" : "700 38px sans-serif";
        ctx.fillText(arroba, innerX + size + 22, topY + 12);
      } else {
        ctx.fillStyle = escuro ? "#eceef2" : "#0f1419";
        ctx.font = imgProduto ? "700 38px sans-serif" : "700 40px sans-serif";
        ctx.fillText(arroba, innerX, topY + 12);
      }

      // Badge da loja
      const badgeY = imgProduto ? cardY + 146 : cardY + 210;
      const badgeH = imgProduto ? 54 : 62;
      const lojaTxt = NOMES_LOJAS[oferta.loja] || "OFERTA";
      ctx.font = "700 26px monospace";
      const lojaBadgeW = Math.max(190, Math.ceil(ctx.measureText(lojaTxt).width) + 64);
      ctx.fillStyle = escuro ? "#18203a" : "#edf1fd";
      ctx.beginPath();
      ctx.roundRect(innerX, badgeY, lojaBadgeW, badgeH, badgeH / 2);
      ctx.fill();
      ctx.fillStyle = escuro ? "#8ea6ff" : "#3e63dd";
      ctx.fillText(lojaTxt, innerX + 32, badgeY + badgeH / 2 + 9);

      // Badge de desconto
      if (oferta.desconto_pct) {
        const descTxt = `-${oferta.desconto_pct}% OFF`;
        ctx.font = "700 26px monospace";
        const descBadgeW = Math.max(180, Math.ceil(ctx.measureText(descTxt).width) + 56);
        const descX = innerX + lojaBadgeW + 18;
        ctx.fillStyle = escuro ? "#13251a" : "#e7f5ec";
        ctx.beginPath();
        ctx.roundRect(descX, badgeY, descBadgeW, badgeH, badgeH / 2);
        ctx.fill();
        ctx.fillStyle = escuro ? "#4ade80" : "#15803d";
        ctx.fillText(descTxt, descX + 28, badgeY + badgeH / 2 + 9);
      }

      // Foto do produto (quando disponivel)
      let tituloY = cardY + 370;
      if (imgProduto && imgProduto.naturalWidth > 0 && imgProduto.naturalHeight > 0) {
        const imgBoxY = badgeY + badgeH + 28;
        const imgBoxH = oferta.cupom ? 450 : 510;
        const imgPad = 26;

        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = escuro ? "rgba(255,255,255,0.12)" : "#e5e7eb";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(innerX, imgBoxY, innerW, imgBoxH, 28);
        ctx.fill();
        ctx.stroke();

        const maxW = innerW - imgPad * 2;
        const maxH = imgBoxH - imgPad * 2;
        const escala = Math.min(maxW / imgProduto.naturalWidth, maxH / imgProduto.naturalHeight);
        const drawW = imgProduto.naturalWidth * escala;
        const drawH = imgProduto.naturalHeight * escala;
        const drawX = innerX + (innerW - drawW) / 2;
        const drawY = imgBoxY + (imgBoxH - drawH) / 2;

        ctx.save();
        ctx.beginPath();
        ctx.roundRect(innerX + 2, imgBoxY + 2, innerW - 4, imgBoxH - 4, 26);
        ctx.clip();
        ctx.drawImage(imgProduto, drawX, drawY, drawW, drawH);
        ctx.restore();

        tituloY = imgBoxY + imgBoxH + 64;
      }

      // Titulo do produto
      ctx.fillStyle = escuro ? "#eceef2" : "#0f1419";
      const tituloFontSize = imgProduto ? 44 : 58;
      const tituloLineHeight = imgProduto ? 58 : 78;
      ctx.font = `700 ${tituloFontSize}px sans-serif`;
      const linhas = quebrarLinhas(ctx, oferta.titulo, innerW, imgProduto ? 3 : 4);
      linhas.forEach((l, idx) => {
        ctx.fillText(l, innerX, tituloY + idx * tituloLineHeight);
      });

      // Preco antigo riscado
      const ultimaLinhaY = tituloY + Math.max(0, linhas.length - 1) * tituloLineHeight;
      const precoBaseY = imgProduto ? ultimaLinhaY + 74 : cardY + 780;
      const temAntigo = Boolean(oferta.preco_antigo && oferta.preco_antigo > oferta.preco);
      if (temAntigo && oferta.preco_antigo) {
        const antigoTxt = `De ${brl(oferta.preco_antigo)}`;
        ctx.fillStyle = escuro ? "#858c98" : "#6b7280";
        ctx.font = imgProduto ? "500 38px monospace" : "500 42px monospace";
        ctx.fillText(antigoTxt, innerX, precoBaseY);
        const wAntigo = ctx.measureText(antigoTxt).width;
        ctx.strokeStyle = escuro ? "#858c98" : "#6b7280";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(innerX, precoBaseY - 13);
        ctx.lineTo(innerX + wAntigo, precoBaseY - 13);
        ctx.stroke();
      }

      // Preco novo gigante
      const precoNovoY = imgProduto
        ? precoBaseY + (temAntigo ? 116 : 92)
        : precoBaseY + 145;
      ctx.fillStyle = escuro ? "#4ade80" : "#15803d";
      ctx.font = imgProduto ? "800 108px sans-serif" : "800 128px sans-serif";
      ctx.fillText(oferta.preco > 0 ? brl(oferta.preco) : "VER PRECO", innerX, precoNovoY);

      // Cupom em destaque
      if (oferta.cupom) {
        const cupomY = imgProduto ? precoNovoY + 46 : precoBaseY + 210;
        ctx.fillStyle = escuro ? "#1b1f25" : "#eef0f3";
        ctx.strokeStyle = escuro ? "#363c46" : "#cdd2da";
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.roundRect(innerX, cupomY, innerW, 124, 26);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = escuro ? "#858c98" : "#6b7280";
        ctx.font = "600 24px monospace";
        ctx.fillText("USE O CUPOM", innerX + 36, cupomY + 46);

        ctx.fillStyle = escuro ? "#eceef2" : "#0f1419";
        ctx.font = "700 46px monospace";
        ctx.fillText(oferta.cupom, innerX + 36, cupomY + 98);
      }

      // CTA rodape do card
      ctx.fillStyle = escuro ? "#eceef2" : "#1b1f26";
      ctx.beginPath();
      ctx.roundRect(innerX, cardY + cardH - 160, innerW, 96, 24);
      ctx.fill();
      ctx.fillStyle = escuro ? "#0d0f12" : "#ffffff";
      ctx.font = "700 34px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("LINK NO GRUPO OU NA BIO", W / 2, cardY + cardH - 100);
      ctx.textAlign = "left";

      // Rodape fora do card
      ctx.fillStyle = escuro ? "#858c98" : "#6b7280";
      ctx.font = "500 28px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`Oferta verificada · ${arroba}`, W / 2, H - 120);
      ctx.textAlign = "left";
    };

    const fotoSrc =
      mostrarFoto && oferta.imagem_url?.trim()
        ? /^data:image\//i.test(oferta.imagem_url.trim())
          ? oferta.imagem_url.trim()
          : `/api/ofertas/${encodeURIComponent(oferta.id)}/imagem`
        : "";

    Promise.all([
      logoInicial ? carregarImagem(logoInicial) : Promise.resolve(null),
      fotoSrc ? carregarImagem(fotoSrc) : Promise.resolve(null),
    ]).then(([imgLogo, imgProduto]) => {
      desenhar(imgLogo, imgProduto);
    });

    return () => {
      cancelado = true;
    };
  }, [oferta, escuro, arroba, logoInicial, mostrarFoto]);

  function baixarPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = `story-${oferta.id}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" onClick={onClose}>
      <div
        className="caixa hachura grid w-full max-w-3xl grid-cols-1 gap-6 p-6 md:grid-cols-12"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center md:col-span-6">
          <canvas
            ref={canvasRef}
            className="max-h-[460px] w-auto rounded-[16px] border border-linha shadow-[var(--sombra-alta)]"
          />
        </div>

        <div className="flex flex-col justify-between md:col-span-6">
          <div>
            <div className="flex items-center justify-between">
              <p className="sobrelinha">CARD 9:16 · STORIES & STATUS</p>
              <button
                type="button"
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-lg border border-linha text-tinta-3 hover:text-tinta"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <h2 className="mt-2 font-display text-2xl font-bold text-tinta">
              Criativo pronto sem abrir o Canva.
            </h2>
            <p className="mt-1 text-sm text-tinta-2">
              Exporta em 1080×1920px com sua logo e seu @ configurados em Marcas e Tags.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-tinta-3">
                  Seu @ no card
                </label>
                <input
                  type="text"
                  value={arroba}
                  onChange={(e) => setArroba(e.target.value)}
                  className="campo font-mono text-sm"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-tinta-3">
                  Tema do card
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEscuro(true)}
                    className={`h-10 rounded-[10px] border text-xs font-semibold ${
                      escuro
                        ? "border-acao bg-acao text-acao-texto"
                        : "border-linha bg-superficie text-tinta-2"
                    }`}
                  >
                    Escuro
                  </button>
                  <button
                    type="button"
                    onClick={() => setEscuro(false)}
                    className={`h-10 rounded-[10px] border text-xs font-semibold ${
                      !escuro
                        ? "border-acao bg-acao text-acao-texto"
                        : "border-linha bg-superficie text-tinta-2"
                    }`}
                  >
                    Claro
                  </button>
                </div>
              </div>

              {temImagem && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-[10px] border border-linha bg-superficie px-3 py-2.5 text-xs font-semibold text-tinta">
                  <input
                    type="checkbox"
                    checked={mostrarFoto}
                    onChange={(e) => setMostrarFoto(e.target.checked)}
                    className="h-4 w-4 accent-acao"
                  />
                  <span>Mostrar imagem do produto</span>
                </label>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={baixarPng}
            className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto hover:bg-acao-forte"
          >
            <Download className="h-4 w-4" />
            <span>Baixar PNG 9:16 (1080×1920)</span>
          </button>
        </div>
      </div>
    </div>
  );
}