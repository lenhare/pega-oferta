import { NextResponse } from "next/server";
import { usuarioAtual } from "@/lib/auth";
import {
  getConfigAfiliadoApis,
  salvarConfigAfiliadoApis,
  statusIntegracoesAfiliados,
} from "@/lib/afiliado-config";
import {
  encurtarAliExpress,
  encurtarAmazonSiteStripe,
  encurtarAwin,
  encurtarMercadoLivre,
  limparCachesAfiliadoApis,
} from "@/lib/afiliado-apis";
import {
  buscarItensAmazonCreators,
  extrairAsinAmazon,
  limparCacheAmazonCreators,
} from "@/lib/amazon-creators-api";
import { lerTagMercadoLivre, tagValida } from "@/lib/afiliado";
import { parsearMapaAnunciantesAwin, validarMapaAnunciantesAwin } from "@/lib/awin-utils";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });
  const marcaId = new URL(req.url).searchParams.get("marca_id") || undefined;
  return NextResponse.json(statusIntegracoesAfiliados(marcaId));
}

export async function PATCH(req: Request) {
  if (!(await usuarioAtual())) return NextResponse.json({ erro: "Entre no painel." }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as {
    marca_id?: string;
    plataforma?: "amazon" | "amazon_creators" | "mercadolivre" | "aliexpress" | "awin" | "playwright";
    cookie?: string;
    csrf?: string;
    tag?: string;
    user_agent?: string;
    client_id?: string;
    client_secret?: string;
    app_key?: string;
    app_secret?: string;
    tracking_id?: string;
    api_token?: string;
    advertiser_map?: string;
    publisher_id?: string;
    playwright_url?: string;
    auto_cookie_refresh_enabled?: boolean;
    browser_user_agent?: string;
    limpar?: boolean;
    testar?: boolean;
    url_teste?: string;
  };

  const plataforma = body.plataforma;
  if (!plataforma) {
    return NextResponse.json({ erro: "Informe a plataforma." }, { status: 400 });
  }
  const marcaId = body.marca_id?.trim() || undefined;

  let teste: { ok: boolean; link?: string; erro?: string } | null = null;

  if (plataforma === "amazon") {
    if (body.limpar) {
      salvarConfigAfiliadoApis({ amazon_cookie: "", amazon_user_agent: "" }, marcaId);
    } else {
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.cookie !== undefined && body.cookie.trim()) updates.amazon_cookie = body.cookie.trim();
      if (body.user_agent !== undefined) updates.amazon_user_agent = body.user_agent.trim();
      salvarConfigAfiliadoApis(updates, marcaId);
    }
    limparCachesAfiliadoApis();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.amazon_cookie) {
      const tagTeste = (body.tag || "").trim() || "pegaoferta-20";
      const urlTeste =
        (body.url_teste || "").trim() || `https://www.amazon.com.br/dp/B09B8VGCR8?tag=${encodeURIComponent(tagTeste)}`;
      teste = await encurtarAmazonSiteStripe(urlTeste, marcaId);
    }
  } else if (plataforma === "amazon_creators") {
    if (body.limpar) {
      salvarConfigAfiliadoApis(
        { amazon_creators_client_id: "", amazon_creators_client_secret: "" },
        marcaId
      );
    } else {
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.client_id !== undefined) updates.amazon_creators_client_id = body.client_id.trim();
      if (body.client_secret !== undefined && body.client_secret.trim()) {
        updates.amazon_creators_client_secret = body.client_secret.trim();
      }
      if (body.client_id !== undefined && !body.client_id.trim()) {
        updates.amazon_creators_client_secret = "";
      }
      salvarConfigAfiliadoApis(updates, marcaId);
    }
    limparCacheAmazonCreators();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.amazon_creators_client_id && cfg.amazon_creators_client_secret) {
      let asinTeste = extrairAsinAmazon(body.url_teste || "") || "";
      if (!asinTeste) {
        try {
          const recente = getDb()
            .prepare("SELECT url_original FROM ofertas WHERE loja = 'amazon' ORDER BY criado_em DESC LIMIT 1")
            .get() as { url_original?: string } | undefined;
          if (recente?.url_original) asinTeste = extrairAsinAmazon(recente.url_original) || "";
        } catch {
          /* ignora se tabela nao existir */
        }
      }
      const r = await buscarItensAmazonCreators([asinTeste || "B09B8VGCR8"], marcaId, {
        partnerTag: (body.tag || "").trim() || undefined,
      });
      if (r.ok && r.itens[0]) {
        const it = r.itens[0];
        const precoFmt = it.precoAtual > 0 ? ` — R$ ${it.precoAtual.toFixed(2).replace(".", ",")}` : "";
        teste = { ok: true, link: `${it.titulo.slice(0, 60)}${precoFmt}` };
      } else if (r.ok) {
        teste = { ok: true, link: "Autenticacao OAuth2 (LwA) validada na Amazon Creators API." };
      } else {
        teste = { ok: false, erro: r.erro };
      }
    }
  } else if (plataforma === "mercadolivre") {
    if (body.limpar) {
      salvarConfigAfiliadoApis(
        {
          mercado_livre_cookie: "",
          mercado_livre_csrf: "",
          mercado_livre_tag: "",
          mercado_livre_user_agent: "",
        },
        marcaId
      );
    } else {
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.cookie !== undefined && body.cookie.trim()) updates.mercado_livre_cookie = body.cookie.trim();
      if (body.csrf !== undefined) updates.mercado_livre_csrf = body.csrf.trim();
      if (body.tag !== undefined) updates.mercado_livre_tag = lerTagMercadoLivre(body.tag).word;
      if (body.user_agent !== undefined) updates.mercado_livre_user_agent = body.user_agent.trim();
      salvarConfigAfiliadoApis(updates, marcaId);
    }
    limparCachesAfiliadoApis();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.mercado_livre_cookie) {
      const tagExtraida = lerTagMercadoLivre(body.tag).word || lerTagMercadoLivre(cfg.mercado_livre_tag).word;
      const candidatas: string[] = [];
      if ((body.url_teste || "").trim()) {
        candidatas.push((body.url_teste || "").trim());
      } else {
        try {
          const recente = getDb()
            .prepare(
              "SELECT url_original FROM ofertas WHERE loja = 'mercadolivre' AND url_original LIKE '%MLB%' ORDER BY criado_em DESC LIMIT 1"
            )
            .get() as { url_original?: string } | undefined;
          if (recente?.url_original) candidatas.push(recente.url_original);
        } catch {
          /* ignora se tabela nao existir */
        }
        candidatas.push(
          "https://www.mercadolivre.com.br/p/MLB55034955",
          "https://www.mercadolivre.com.br/p/MLB22699234",
          "https://www.mercadolivre.com.br/p/MLB19822959"
        );
      }

      for (const urlTeste of candidatas) {
        teste = await encurtarMercadoLivre(urlTeste, tagExtraida, marcaId);
        if (teste.ok) break;
      }
    }
  } else if (plataforma === "aliexpress") {
    if (body.limpar) {
      salvarConfigAfiliadoApis(
        {
          aliexpress_app_key: "",
          aliexpress_app_secret: "",
          aliexpress_tracking_id: "",
        },
        marcaId
      );
    } else {
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.app_key !== undefined) updates.aliexpress_app_key = body.app_key.trim();
      if (body.app_secret !== undefined && body.app_secret.trim()) updates.aliexpress_app_secret = body.app_secret.trim();
      if (body.tracking_id !== undefined) updates.aliexpress_tracking_id = body.tracking_id.trim();
      if (body.app_key !== undefined && !body.app_key.trim()) updates.aliexpress_app_secret = "";
      salvarConfigAfiliadoApis(updates, marcaId);
    }
    limparCachesAfiliadoApis();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.aliexpress_app_key && cfg.aliexpress_app_secret && cfg.aliexpress_tracking_id) {
      let urlTeste = (body.url_teste || "").trim();
      if (!urlTeste) {
        try {
          const recente = getDb()
            .prepare("SELECT url_original FROM ofertas WHERE loja = 'aliexpress' ORDER BY criado_em DESC LIMIT 1")
            .get() as { url_original?: string } | undefined;
          if (recente?.url_original) urlTeste = recente.url_original;
        } catch {
          /* ignora se tabela nao existir */
        }
      }
      teste = await encurtarAliExpress(urlTeste || "https://pt.aliexpress.com/", marcaId);
      if (!teste.ok && urlTeste) {
        teste = await encurtarAliExpress("https://pt.aliexpress.com/", marcaId);
      }
    }
  } else if (plataforma === "awin") {
    if (body.limpar) {
      salvarConfigAfiliadoApis(
        {
          awin_api_token: "",
          awin_advertiser_map: "",
        },
        marcaId
      );
    } else {
      if (body.advertiser_map !== undefined) {
        const validacao = validarMapaAnunciantesAwin(body.advertiser_map);
        if (!validacao.ok) {
          return NextResponse.json(
            { erro: validacao.erros[0] || "Mapeamento de Anunciantes invalido." },
            { status: 400 }
          );
        }
      }
      const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
      if (body.api_token !== undefined && body.api_token.trim()) {
        updates.awin_api_token = body.api_token.trim();
      }
      if (body.advertiser_map !== undefined) {
        updates.awin_advertiser_map = body.advertiser_map.trim();
      }
      salvarConfigAfiliadoApis(updates, marcaId);

      // Persiste tambem o Publisher ID na tabela marcas para que "Salvar e testar" ja deixe tudo salvo
      const pubLimpo = tagValida(body.publisher_id);
      if (pubLimpo) {
        if (marcaId) {
          getDb().prepare("UPDATE marcas SET awin_id = ? WHERE id = ?").run(pubLimpo, marcaId);
        } else {
          const primeira = getDb().prepare("SELECT id FROM marcas ORDER BY criado_em ASC LIMIT 1").get() as
            | { id: string }
            | undefined;
          if (primeira?.id) {
            getDb().prepare("UPDATE marcas SET awin_id = ? WHERE id = ?").run(pubLimpo, primeira.id);
          }
        }
      }
    }
    limparCachesAfiliadoApis();

    const cfg = getConfigAfiliadoApis(marcaId);
    if (body.testar && cfg.awin_api_token) {
      let publisherId = tagValida(body.publisher_id);
      if (!publisherId) {
        const row = (
          marcaId
            ? getDb().prepare("SELECT awin_id FROM marcas WHERE id = ?").get(marcaId)
            : getDb().prepare("SELECT awin_id FROM marcas ORDER BY criado_em ASC LIMIT 1").get()
        ) as { awin_id?: string } | undefined;
        publisherId = tagValida(row?.awin_id);
      }
      const mapa = parsearMapaAnunciantesAwin(cfg.awin_advertiser_map);
      const primeiro = Object.entries(mapa)[0];
      if (!publisherId) {
        teste = { ok: false, erro: "Informe e salve seu Publisher ID da Awin acima para testar o deep link tidd.ly." };
      } else if (!primeiro && !(body.url_teste || "").trim()) {
        teste = {
          ok: false,
          erro: "Token salvo! Adicione ao menos um anunciante no Mapeamento (ex: magazineluiza.com.br:17729) para testar o tidd.ly.",
        };
      } else {
        const urlTeste = (body.url_teste || "").trim() || `https://${primeiro[0]}/`;
        teste = await encurtarAwin(urlTeste, publisherId, marcaId);
      }
    }
  } else if (plataforma === "playwright") {
    const updates: Parameters<typeof salvarConfigAfiliadoApis>[0] = {};
    if (body.playwright_url !== undefined) updates.playwright_url = body.playwright_url.trim();
    if (body.auto_cookie_refresh_enabled !== undefined) {
      updates.auto_cookie_refresh_enabled = Boolean(body.auto_cookie_refresh_enabled);
    }
    if (body.browser_user_agent !== undefined) updates.browser_user_agent = body.browser_user_agent.trim();
    salvarConfigAfiliadoApis(updates);
  }

  return NextResponse.json({
    ...statusIntegracoesAfiliados(marcaId),
    teste,
  });
}
