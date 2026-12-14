"use client";

import { useEffect, useState } from "react";
import { Bot, Check, Cookie, Copy, ExternalLink, Globe, KeyRound, Loader2, RefreshCw, Trash2, Wifi } from "lucide-react";

interface IntegracoesStatus {
  marca_id: string | null;
  amazon: {
    configurado: boolean;
    proprio?: boolean;
    user_agent: string;
    status: { valid: boolean; error: string | null; lastChecked: number; lastRefreshed?: number };
    creators_api?: {
      configurado: boolean;
      proprio?: boolean;
      client_id: string;
    };
  };
  mercadolivre: {
    configurado: boolean;
    proprio?: boolean;
    tag: string;
    tem_csrf: boolean;
    user_agent: string;
    status: { valid: boolean; error: string | null; lastChecked: number; lastRefreshed?: number };
  };
  aliexpress: {
    configurado: boolean;
    proprio?: boolean;
    app_key: string;
    tracking_id: string;
  };
  awin: {
    configurado: boolean;
    proprio?: boolean;
    tem_token: boolean;
    advertiser_map: string;
    total_anunciantes: number;
  };
  playwright: {
    url: string;
    env_url: string;
    auto_cookie_refresh_enabled: boolean;
    browser_user_agent: string;
  };
}

/** Cookie do Amazon SiteStripe (por marca): gera links curtos oficiais amzn.to */
export function AmazonCookieCard({ marcaId, amazonTag }: { marcaId?: string; amazonTag?: string }) {
  const [cookie, setCookie] = useState("");
  const [userAgent, setUserAgent] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [valido, setValido] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    setMsg(null);
    setCookie("");
    const qs = marcaId ? `?marca_id=${encodeURIComponent(marcaId)}` : "";
    fetch(`/api/afiliados/integracoes${qs}`)
      .then((r) => r.json())
      .then((d: IntegracoesStatus) => {
        if (d.amazon) {
          setConfigurado(Boolean(d.amazon.configurado));
          setValido(d.amazon.status?.valid !== false);
          setUserAgent(d.amazon.user_agent || "");
        }
      })
      .catch(() => {});
  }, [marcaId]);

  async function salvar(limpar = false) {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/integracoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marca_id: marcaId,
          plataforma: "amazon",
          cookie: limpar ? "" : cookie,
          user_agent: limpar ? "" : userAgent,
          tag: amazonTag || "",
          limpar,
          testar: !limpar,
        }),
      });
      const d = (await r.json()) as IntegracoesStatus & {
        teste?: { ok: boolean; link?: string; erro?: string } | null;
      };
      setConfigurado(Boolean(d.amazon?.configurado));
      setValido(d.amazon?.status?.valid !== false);
      setCookie("");
      if (limpar) setMsg({ ok: true, texto: "Cookie removido desta marca. Os links voltam a usar ?tag= direto." });
      else if (d.teste?.ok) setMsg({ ok: true, texto: `Funcionando! Link curto de teste: ${d.teste.link}` });
      else if (d.teste) setMsg({ ok: false, texto: `Salvo, mas o SiteStripe recusou: ${d.teste.erro}` });
      else setMsg({ ok: true, texto: "Configuracao salva." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <Cookie className="h-3.5 w-3.5" /> Encurtador Amazon SiteStripe (amzn.to)
        </p>
        <span className={`selo ${configurado ? (valido ? "selo-ok" : "selo-alerta") : "selo-alerta"}`}>
          {configurado ? (valido ? "ativo" : "cookie expirado") : "desligado"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        Cookie exclusivo desta marca (perfil isolado no Playwright). Cole string <code>a=1; b=2</code>, JSON do
        Cookie-Editor ou clique em <strong>Sincronizar com navegador</strong>.
      </p>
      <div className="space-y-2">
        <textarea
          rows={2}
          value={cookie}
          onChange={(e) => setCookie(e.target.value)}
          placeholder={configurado ? "Cookie salvo (cole novo para atualizar)" : "Cookie da sessao amazon.com.br..."}
          className="campo font-mono text-[11px]"
        />
        <input
          value={userAgent}
          onChange={(e) => setUserAgent(e.target.value)}
          placeholder="User-Agent do navegador (opcional)"
          className="campo font-mono text-[11px]"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => salvar(false)}
          disabled={salvando || sincronizando}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
        >
          {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          <span>{salvando ? "Testando..." : "Salvar e testar"}</span>
        </button>
        <button
          type="button"
          onClick={async () => {
            setSincronizando(true);
            setMsg({ ok: true, texto: "Abrindo Chrome/Edge isolado desta marca... faca login na Amazon." });
            try {
              const r = await fetch("/api/afiliados/playwright", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "sync_browser", platform: "amazon", marca_id: marcaId }),
              });
              const d = (await r.json()) as { success?: boolean; message?: string };
              if (d.success) {
                setConfigurado(true);
                setValido(true);
              }
              setMsg({ ok: Boolean(d.success), texto: d.message || "Falha ao sincronizar." });
            } finally {
              setSincronizando(false);
            }
          }}
          disabled={salvando || sincronizando}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3 text-xs font-semibold text-tinta hover:bg-fundo/80 disabled:opacity-60"
        >
          {sincronizando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
          <span>{sincronizando ? "Aguardando login..." : "Sincronizar com navegador"}</span>
        </button>
        {configurado && (
          <button
            type="button"
            onClick={() => salvar(true)}
            disabled={salvando || sincronizando}
            className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-linha px-2.5 text-xs font-medium text-tinta-2 hover:bg-fundo"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Limpar</span>
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-2 break-all text-[11.5px] font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
    </div>
  );
}

/** Amazon Creators API (OAuth2 LwA — sucessora da PA-API 5.0): busca precos, fotos e ofertas oficiais */
export function AmazonCreatorsApiCard({ marcaId, amazonTag }: { marcaId?: string; amazonTag?: string }) {
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    setMsg(null);
    setClientSecret("");
    const qs = marcaId ? `?marca_id=${encodeURIComponent(marcaId)}` : "";
    fetch(`/api/afiliados/integracoes${qs}`)
      .then((r) => r.json())
      .then((d: IntegracoesStatus) => {
        if (d.amazon?.creators_api) {
          setConfigurado(Boolean(d.amazon.creators_api.configurado));
          setClientId(d.amazon.creators_api.client_id || "");
        }
      })
      .catch(() => {});
  }, [marcaId]);

  async function salvar(limpar = false) {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/integracoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marca_id: marcaId,
          plataforma: "amazon_creators",
          client_id: limpar ? "" : clientId,
          client_secret: limpar ? "" : clientSecret,
          tag: amazonTag || "",
          limpar,
          testar: !limpar,
        }),
      });
      const d = (await r.json()) as IntegracoesStatus & {
        teste?: { ok: boolean; link?: string; erro?: string } | null;
      };
      setConfigurado(Boolean(d.amazon?.creators_api?.configurado));
      setClientSecret("");
      if (limpar) {
        setClientId("");
        setMsg({ ok: true, texto: "Credenciais da Amazon Creators API removidas desta marca." });
      } else if (d.teste?.ok) {
        setMsg({ ok: true, texto: `Creators API conectada! Teste: ${d.teste.link}` });
      } else if (d.teste) {
        setMsg({ ok: false, texto: `Salvo, mas a Creators API retornou: ${d.teste.erro}` });
      } else {
        setMsg({ ok: true, texto: "Credenciais da Amazon Creators API salvas." });
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <KeyRound className="h-3.5 w-3.5" /> Amazon Creators API (OAuth2 · sucessora da PA-API 5.0)
        </p>
        <span className={`selo ${configurado ? "selo-ok" : "selo-alerta"}`}>
          {configurado ? "ativa" : "opcional"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        Autenticação OAuth 2.0 (LwA, scope <code>creatorsapi::default</code>) para consultar preços, imagens e ofertas
        via <code>catalog/v1/getItems</code> e <code>searchItems</code>. Gere em Associados Amazon &rarr; Creators API.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          placeholder="Client ID (LwA / Creators API)"
          className="campo font-mono text-xs"
        />
        <input
          type="password"
          value={clientSecret}
          onChange={(e) => setClientSecret(e.target.value)}
          placeholder={configurado ? "Client Secret salvo (deixe vazio p/ manter)" : "Client Secret"}
          className="campo font-mono text-xs"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => salvar(false)}
          disabled={salvando}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
        >
          {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          <span>{salvando ? "Testando..." : "Salvar e testar"}</span>
        </button>
        {configurado && (
          <button
            type="button"
            onClick={() => salvar(true)}
            disabled={salvando}
            className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-linha px-2.5 text-xs font-medium text-tinta-2 hover:bg-fundo"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Limpar</span>
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-2 break-all text-[11.5px] font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
    </div>
  );
}

/** Cookie + CSRF + Auto-cura Playwright do Mercado Livre (por marca): gera meli.la / /sec/ */
export function MercadoLivreCookieCard({ marcaId, mlTag }: { marcaId?: string; mlTag?: string }) {
  const [cookie, setCookie] = useState("");
  const [csrf, setCsrf] = useState("");
  const [tag, setTag] = useState("");
  const [userAgent, setUserAgent] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [valido, setValido] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    setMsg(null);
    setCookie("");
    setCsrf("");
    const qs = marcaId ? `?marca_id=${encodeURIComponent(marcaId)}` : "";
    fetch(`/api/afiliados/integracoes${qs}`)
      .then((r) => r.json())
      .then((d: IntegracoesStatus) => {
        if (d.mercadolivre) {
          setConfigurado(Boolean(d.mercadolivre.configurado));
          setValido(d.mercadolivre.status?.valid !== false);
          setTag(d.mercadolivre.tag || "");
          setUserAgent(d.mercadolivre.user_agent || "");
        }
      })
      .catch(() => {});
  }, [marcaId]);

  async function salvar(limpar = false) {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/integracoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marca_id: marcaId,
          plataforma: "mercadolivre",
          cookie: limpar ? "" : cookie,
          csrf: limpar ? "" : csrf,
          tag: limpar ? "" : tag || mlTag || "",
          user_agent: limpar ? "" : userAgent,
          limpar,
          testar: !limpar,
        }),
      });
      const d = (await r.json()) as IntegracoesStatus & {
        teste?: { ok: boolean; link?: string; erro?: string } | null;
      };
      setConfigurado(Boolean(d.mercadolivre?.configurado));
      setValido(d.mercadolivre?.status?.valid !== false);
      setCookie("");
      if (limpar) setMsg({ ok: true, texto: "Cookie removido desta marca. Os links voltam a usar matt_word/matt_tool." });
      else if (d.teste?.ok) setMsg({ ok: true, texto: `Funcionando! Link curto de teste: ${d.teste.link}` });
      else if (d.teste) setMsg({ ok: false, texto: `Salvo, mas o ML recusou: ${d.teste.erro}` });
      else setMsg({ ok: true, texto: "Configuracao salva." });
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <Cookie className="h-3.5 w-3.5" /> Encurtador Mercado Livre (Link Builder + Playwright)
        </p>
        <span className={`selo ${configurado ? (valido ? "selo-ok" : "selo-alerta") : "selo-alerta"}`}>
          {configurado ? (valido ? "ativo" : "cookie expirado") : "desligado"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        Sessao isolada desta marca (cada marca tem seu proprio perfil no Playwright). Gera <code>meli.la</code> /{" "}
        <code>mercadolivre.com/sec/</code> com CSRF automatico e auto-cura.
      </p>
      <div className="space-y-2">
        <textarea
          rows={2}
          value={cookie}
          onChange={(e) => setCookie(e.target.value)}
          placeholder={
            configurado
              ? "Cookie salvo (cole novo para atualizar)"
              : "Cookie da sessao mercadolivre.com.br (string ou JSON Cookie-Editor)..."
          }
          className="campo font-mono text-[11px]"
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <input
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            placeholder="Tag do Link Builder (ex: descontoverso)"
            className="campo font-mono text-xs"
          />
          <input
            value={csrf}
            onChange={(e) => setCsrf(e.target.value)}
            placeholder="x-csrf-token (opcional, auto)"
            className="campo font-mono text-xs"
          />
        </div>
        <input
          value={userAgent}
          onChange={(e) => setUserAgent(e.target.value)}
          placeholder="User-Agent do navegador (opcional)"
          className="campo font-mono text-[11px]"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => salvar(false)}
          disabled={salvando || sincronizando}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
        >
          {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          <span>{salvando ? "Testando..." : "Salvar e testar"}</span>
        </button>
        <button
          type="button"
          onClick={async () => {
            setSincronizando(true);
            setMsg({ ok: true, texto: "Abrindo Chrome/Edge isolado desta marca... faca login no Mercado Livre." });
            try {
              const r = await fetch("/api/afiliados/playwright", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "sync_browser", platform: "mercadolivre", marca_id: marcaId }),
              });
              const d = (await r.json()) as { success?: boolean; message?: string };
              if (d.success) {
                setConfigurado(true);
                setValido(true);
              }
              setMsg({ ok: Boolean(d.success), texto: d.message || "Falha ao sincronizar." });
            } finally {
              setSincronizando(false);
            }
          }}
          disabled={salvando || sincronizando}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3 text-xs font-semibold text-tinta hover:bg-fundo/80 disabled:opacity-60"
        >
          {sincronizando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
          <span>{sincronizando ? "Aguardando login..." : "Sincronizar com navegador"}</span>
        </button>
        {configurado && (
          <button
            type="button"
            onClick={() => salvar(true)}
            disabled={salvando || sincronizando}
            className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-linha px-2.5 text-xs font-medium text-tinta-2 hover:bg-fundo"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Limpar</span>
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-2 break-all text-[11.5px] font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
      <MercadoLivreApiOAuthCard />
    </div>
  );
}

/** API Oficial OAuth2 do Mercado Livre (global): busca titulo, foto e preco por MLB_ID sem CAPTCHA */
function MercadoLivreApiOAuthCard() {
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [temSecret, setTemSecret] = useState(false);
  const [configurado, setConfigurado] = useState(false);
  const [conectado, setConectado] = useState(false);
  const [redirectUri, setRedirectUri] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    fetch("/api/afiliados/mercadolivre/oauth")
      .then((r) => r.json())
      .then((d: {
        client_id?: string;
        tem_secret?: boolean;
        configurado?: boolean;
        conectado?: boolean;
        redirect_uri?: string;
      }) => {
        setClientId(d.client_id || "");
        setTemSecret(Boolean(d.tem_secret));
        setConfigurado(Boolean(d.configurado));
        setConectado(Boolean(d.conectado));
        setRedirectUri(d.redirect_uri || `${window.location.origin}/api/afiliados/mercadolivre/callback`);
      })
      .catch(() => {});

    try {
      const qs = new URLSearchParams(window.location.search);
      const status = qs.get("ml_oauth");
      const texto = qs.get("ml_msg");
      if (status === "ok" || status === "erro") {
        setMsg({
          ok: status === "ok",
          texto: texto || (status === "ok" ? "API oficial do Mercado Livre autorizada!" : "Falha na autorizacao OAuth."),
        });
      }
    } catch {
      /* ignore */
    }
  }, []);

  async function acao(action: "salvar" | "testar" | "limpar") {
    setOcupado(action);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/mercadolivre/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          client_id: clientId,
          client_secret: clientSecret,
        }),
      });
      const d = (await r.json()) as {
        client_id?: string;
        tem_secret?: boolean;
        configurado?: boolean;
        conectado?: boolean;
        redirect_uri?: string;
        erro?: string;
        teste?: { ok: boolean; mensagem?: string; erro?: string };
      };
      if (d.client_id !== undefined) setClientId(d.client_id);
      if (d.tem_secret !== undefined) setTemSecret(Boolean(d.tem_secret));
      if (d.configurado !== undefined) setConfigurado(Boolean(d.configurado));
      if (d.conectado !== undefined) setConectado(Boolean(d.conectado));
      if (d.redirect_uri) setRedirectUri(d.redirect_uri);
      setClientSecret("");

      if (action === "limpar") {
        setMsg({ ok: true, texto: "Credenciais da API oficial do Mercado Livre removidas." });
      } else if (action === "salvar") {
        setMsg({
          ok: r.ok,
          texto: r.ok
            ? "Credenciais salvas! Agora clique em 'Autorizar no ML (OAuth)' para conectar."
            : d.erro || "Falha ao salvar.",
        });
      } else if (d.teste) {
        setMsg({ ok: d.teste.ok, texto: d.teste.ok ? d.teste.mensagem || "API funcionando!" : d.teste.erro || "Falha no teste." });
      }
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className="mt-3 border-t border-linha pt-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <KeyRound className="h-3.5 w-3.5" /> API Oficial Mercado Livre (Foto e Preco sem CAPTCHA)
        </p>
        <span className={`selo ${conectado ? "selo-ok" : "selo-alerta"}`}>
          {conectado ? "conectada" : configurado ? "autorizar" : "desligada"}
        </span>
      </div>
      <p className="mb-2 text-[11.5px] leading-snug text-tinta-3">
        Crie um app gratuito em <code>developers.mercadolivre.com.br</code>, cadastre a Redirect URI abaixo e autorize via
        OAuth2 para buscar titulo, foto e preco direto pela API oficial (com renovacao automatica de token).
      </p>
      {redirectUri && (
        <div className="mb-2 flex items-center gap-1.5 rounded-[8px] border border-linha bg-fundo px-2 py-1.5">
          <span className="truncate font-mono text-[10.5px] text-tinta-2" title={redirectUri}>
            Redirect URI: {redirectUri}
          </span>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(redirectUri).catch(() => {});
              setCopiado(true);
              setTimeout(() => setCopiado(false), 1800);
            }}
            className="ml-auto inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-tinta hover:bg-linha/40"
          >
            {copiado ? <Check className="h-3 w-3 text-ok" /> : <Copy className="h-3 w-3" />}
            <span>{copiado ? "Copiado" : "Copiar"}</span>
          </button>
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          placeholder="App ID (client_id)"
          className="campo font-mono text-xs"
        />
        <input
          type="password"
          value={clientSecret}
          onChange={(e) => setClientSecret(e.target.value)}
          placeholder={temSecret ? "Client Secret salvo (cole novo para trocar)" : "Client Secret"}
          className="campo font-mono text-xs"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => acao("salvar")}
          disabled={Boolean(ocupado)}
          className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
        >
          {ocupado === "salvar" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          <span>Salvar API</span>
        </button>
        {configurado && (
          <a
            href="/api/afiliados/mercadolivre/oauth?iniciar=1"
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3 text-xs font-semibold text-tinta hover:bg-fundo/80"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Autorizar no ML (OAuth)</span>
          </a>
        )}
        {configurado && (
          <button
            type="button"
            onClick={() => acao("testar")}
            disabled={Boolean(ocupado)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3 text-xs font-semibold text-tinta hover:bg-fundo/80 disabled:opacity-60"
          >
            {ocupado === "testar" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
            <span>Testar API</span>
          </button>
        )}
        {(configurado || conectado) && (
          <button
            type="button"
            onClick={() => acao("limpar")}
            disabled={Boolean(ocupado)}
            className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-linha px-2.5 text-xs font-medium text-tinta-2 hover:bg-fundo"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Limpar</span>
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-2 break-all text-[11.5px] font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
    </div>
  );
}

/** AliExpress TOP API (por marca): gera links curtos oficiais s.click.aliexpress.com/e/... */
export function AliExpressApiCard({ marcaId }: { marcaId?: string }) {
  const [appKey, setAppKey] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [trackingId, setTrackingId] = useState("");
  const [configurado, setConfigurado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    setMsg(null);
    setAppSecret("");
    const qs = marcaId ? `?marca_id=${encodeURIComponent(marcaId)}` : "";
    fetch(`/api/afiliados/integracoes${qs}`)
      .then((r) => r.json())
      .then((d: IntegracoesStatus) => {
        if (d.aliexpress) {
          setConfigurado(Boolean(d.aliexpress.configurado));
          setAppKey(d.aliexpress.app_key || "");
          setTrackingId(d.aliexpress.tracking_id || "");
        }
      })
      .catch(() => {});
  }, [marcaId]);

  async function salvar(limpar = false) {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/integracoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marca_id: marcaId,
          plataforma: "aliexpress",
          app_key: limpar ? "" : appKey,
          app_secret: limpar ? "" : appSecret,
          tracking_id: limpar ? "" : trackingId,
          limpar,
          testar: !limpar,
        }),
      });
      const d = (await r.json()) as IntegracoesStatus & {
        teste?: { ok: boolean; link?: string; erro?: string } | null;
      };
      setConfigurado(Boolean(d.aliexpress?.configurado));
      setAppSecret("");
      if (limpar) {
        setAppKey("");
        setTrackingId("");
        setMsg({ ok: true, texto: "API desligada nesta marca. Os links voltam a usar deep_link.htm." });
      } else if (d.teste?.ok) {
        setMsg({ ok: true, texto: `Funcionando! Link curto de teste: ${d.teste.link}` });
      } else if (d.teste) {
        setMsg({ ok: false, texto: `Salvo, mas o AliExpress recusou: ${d.teste.erro}` });
      } else {
        setMsg({ ok: true, texto: "Configuracao salva." });
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <KeyRound className="h-3.5 w-3.5" /> API oficial AliExpress (TOP API)
        </p>
        <span className={`selo ${configurado ? "selo-ok" : "selo-alerta"}`}>
          {configurado ? "ligada" : "desligada"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        Credenciais isoladas desta marca. Gera links curtos <code>s.click.aliexpress.com/e/...</code> via API oficial.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        <input
          value={appKey}
          onChange={(e) => setAppKey(e.target.value)}
          placeholder="App Key"
          className="campo font-mono text-xs"
        />
        <input
          type="password"
          value={appSecret}
          onChange={(e) => setAppSecret(e.target.value)}
          placeholder={configurado ? "Secret salva (vazio mantem)" : "App Secret"}
          className="campo font-mono text-xs"
          autoComplete="off"
        />
        <input
          value={trackingId}
          onChange={(e) => setTrackingId(e.target.value)}
          placeholder="Tracking ID"
          className="campo font-mono text-xs"
        />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => salvar(false)}
          disabled={salvando}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
        >
          {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          <span>{salvando ? "Testando..." : "Salvar e testar"}</span>
        </button>
        {configurado && (
          <button
            type="button"
            onClick={() => salvar(true)}
            disabled={salvando}
            className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-linha px-2.5 text-xs font-medium text-tinta-2 hover:bg-fundo"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Limpar</span>
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-2 break-all text-[11.5px] font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
    </div>
  );
}

/** Awin Link Builder API (por marca): gera deep links curtos https://tidd.ly/... */
export function AwinApiCard({ marcaId, publisherId }: { marcaId?: string; publisherId?: string }) {
  const [apiToken, setApiToken] = useState("");
  const [advertiserMap, setAdvertiserMap] = useState("");
  const [totalAnunciantes, setTotalAnunciantes] = useState(0);
  const [configurado, setConfigurado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    setMsg(null);
    setApiToken("");
    const qs = marcaId ? `?marca_id=${encodeURIComponent(marcaId)}` : "";
    fetch(`/api/afiliados/integracoes${qs}`)
      .then((r) => r.json())
      .then((d: IntegracoesStatus) => {
        if (d.awin) {
          setConfigurado(Boolean(d.awin.configurado));
          setAdvertiserMap(d.awin.advertiser_map || "");
          setTotalAnunciantes(Number(d.awin.total_anunciantes) || 0);
        }
      })
      .catch(() => {});
  }, [marcaId]);

  async function salvar(limpar = false) {
    setSalvando(true);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/integracoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marca_id: marcaId,
          plataforma: "awin",
          api_token: limpar ? "" : apiToken,
          advertiser_map: limpar ? "" : advertiserMap,
          publisher_id: publisherId || "",
          limpar,
          testar: !limpar,
        }),
      });
      const d = (await r.json()) as IntegracoesStatus & {
        erro?: string;
        teste?: { ok: boolean; link?: string; erro?: string } | null;
      };
      if (!r.ok) {
        setMsg({ ok: false, texto: d.erro || "Não foi possível salvar a configuração da Awin." });
        return;
      }
      setConfigurado(Boolean(d.awin?.configurado));
      setTotalAnunciantes(Number(d.awin?.total_anunciantes) || 0);
      setApiToken("");
      if (limpar) {
        setAdvertiserMap("");
        setMsg({ ok: true, texto: "Token e mapeamento removidos desta marca." });
      } else if (d.teste?.ok) {
        setMsg({ ok: true, texto: `Funcionando! Deep link de teste: ${d.teste.link}` });
      } else if (d.teste) {
        setMsg({ ok: false, texto: `Salvo, mas o teste falhou: ${d.teste.erro}` });
      } else {
        setMsg({ ok: true, texto: "Configuração da Awin salva." });
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="mt-3 rounded-[12px] border border-linha bg-fundo/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold text-tinta">
          <KeyRound className="h-3.5 w-3.5" /> API oficial Awin (Deep Link tidd.ly)
        </p>
        <span className={`selo ${configurado ? "selo-ok" : "selo-alerta"}`}>
          {configurado ? "ligada" : "desligada"}
        </span>
      </div>
      <p className="mb-2.5 text-[11.5px] leading-snug text-tinta-3">
        Credenciais isoladas desta marca. Gera deep links curtos <code>https://tidd.ly/...</code> pela API Link Builder
        da Awin usando seu Token OAuth2 e o mapeamento de anunciantes.
      </p>
      <div className="space-y-2.5">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-tinta-2">
            Token de API (OAuth2 Bearer Token)
          </label>
          <input
            type="password"
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
            placeholder={
              configurado ? "Token salvo (deixe vazio para manter)" : "Cole seu OAuth2 Bearer Token da Awin"
            }
            className="campo font-mono text-xs"
            autoComplete="off"
          />
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label className="block text-[11px] font-semibold text-tinta-2">
              Mapeamento de Anunciantes
            </label>
            {totalAnunciantes > 0 && (
              <span className="text-[10.5px] font-semibold text-tinta-3">
                {totalAnunciantes} {totalAnunciantes === 1 ? "anunciante" : "anunciantes"}
              </span>
            )}
          </div>
          <p className="mb-1.5 text-[11px] text-tinta-3">
            Um por linha. Formato: <code>dominio:ID</code> ou JSON (ex.: <code>{`{"magazineluiza.com.br": 17729}`}</code>).
          </p>
          <textarea
            rows={4}
            value={advertiserMap}
            onChange={(e) => setAdvertiserMap(e.target.value)}
            placeholder={"magazineluiza.com.br:17729\nkabum.com.br:17729\nnike.com.br:17652"}
            className="campo font-mono text-[11.5px]"
          />
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => salvar(false)}
          disabled={salvando}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
        >
          {salvando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          <span>{salvando ? "Testando..." : "Salvar e testar"}</span>
        </button>
        {(configurado || advertiserMap.trim().length > 0) && (
          <button
            type="button"
            onClick={() => salvar(true)}
            disabled={salvando}
            className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-linha px-2.5 text-xs font-medium text-tinta-2 hover:bg-fundo"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Limpar</span>
          </button>
        )}
      </div>
      {msg && (
        <p className={`mt-2 break-all text-[11.5px] font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
    </div>
  );
}

/** Card de gerenciamento do Playwright e sincronizacao da marca selecionada */
export function PlaywrightCard({ marcaId, marcaNome }: { marcaId?: string; marcaNome?: string }) {
  const [wsUrl, setWsUrl] = useState("");
  const [envUrl, setEnvUrl] = useState("");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [browserUA, setBrowserUA] = useState("");
  const [hasML, setHasML] = useState(false);
  const [hasAmz, setHasAmz] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    setMsg(null);
    const qs = marcaId ? `?marca_id=${encodeURIComponent(marcaId)}` : "";
    fetch(`/api/afiliados/integracoes${qs}`)
      .then((r) => r.json())
      .then((d: IntegracoesStatus) => {
        if (d.playwright) {
          setWsUrl(d.playwright.url || "");
          setEnvUrl(d.playwright.env_url || "");
          setAutoRefresh(d.playwright.auto_cookie_refresh_enabled !== false);
          setBrowserUA(d.playwright.browser_user_agent || "");
        }
        setHasML(Boolean(d.mercadolivre?.configurado));
        setHasAmz(Boolean(d.amazon?.configurado));
      })
      .catch(() => {});
  }, [marcaId]);

  async function salvarConfig() {
    setOcupado("salvar");
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/integracoes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plataforma: "playwright",
          playwright_url: wsUrl,
          auto_cookie_refresh_enabled: autoRefresh,
          browser_user_agent: browserUA,
        }),
      });
      if (r.ok) setMsg({ ok: true, texto: "Configuracoes do Playwright salvas." });
      else setMsg({ ok: false, texto: "Falha ao salvar configuracoes do Playwright." });
    } finally {
      setOcupado(null);
    }
  }

  async function testarConexao() {
    setOcupado("testar");
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/playwright", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", marca_id: marcaId }),
      });
      const d = (await r.json()) as { success?: boolean; message?: string; error?: string };
      setMsg({ ok: Boolean(d.success), texto: d.message || d.error || "Sem resposta." });
    } finally {
      setOcupado(null);
    }
  }

  async function renovarCookies(platform: "all" | "mercadolivre" | "amazon") {
    setOcupado(`refresh_${platform}`);
    setMsg(null);
    try {
      const r = await fetch("/api/afiliados/playwright", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh_cookies", platform, marca_id: marcaId }),
      });
      const d = (await r.json()) as { success?: boolean; message?: string; error?: string };
      setMsg({ ok: Boolean(d.success), texto: d.message || d.error || "Sem resposta." });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <section className="caixa p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-tinta">
            <Bot className="h-4 w-4 text-acao" />
            Playwright &amp; Auto-cura de Cookies {marcaNome ? `— ${marcaNome}` : ""}
          </h2>
          <p className="mt-0.5 text-xs text-tinta-3">
            Cada marca usa seu proprio perfil isolado no Playwright. O keep-alive renova todas as marcas cadastradas a
            cada 25 min automaticamente.
          </p>
        </div>
        <span className={`selo ${autoRefresh ? "selo-ok" : "selo-alerta"}`}>
          {autoRefresh ? "keep-alive ativo" : "keep-alive pausado"}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-tinta-2">
            URL WebSocket do Playwright (opcional se tiver Chrome/Edge local)
          </label>
          <input
            value={wsUrl}
            onChange={(e) => setWsUrl(e.target.value)}
            placeholder={envUrl ? `Via env: ${envUrl}` : "ex: ws://playwright:3000"}
            className="campo font-mono text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-tinta-2">
            User-Agent padrao do navegador (opcional)
          </label>
          <input
            value={browserUA}
            onChange={(e) => setBrowserUA(e.target.value)}
            placeholder="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/133..."
            className="campo font-mono text-xs"
          />
        </div>
      </div>

      <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-tinta-2">
        <input
          type="checkbox"
          checked={autoRefresh}
          onChange={(e) => setAutoRefresh(e.target.checked)}
          className="h-4 w-4 rounded border-linha"
        />
        <span>Manter cookies de todas as marcas renovados automaticamente em segundo plano (keep-alive a cada 25 min)</span>
      </label>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={salvarConfig}
          disabled={Boolean(ocupado)}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-acao px-3.5 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
        >
          {ocupado === "salvar" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          <span>Salvar</span>
        </button>

        <button
          type="button"
          onClick={testarConexao}
          disabled={Boolean(ocupado)}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3.5 text-xs font-semibold text-tinta hover:bg-fundo/80 disabled:opacity-60"
        >
          {ocupado === "testar" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
          <span>Testar conexao Playwright</span>
        </button>

        <button
          type="button"
          onClick={() => renovarCookies("all")}
          disabled={Boolean(ocupado) || (!hasML && !hasAmz)}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3.5 text-xs font-semibold text-tinta hover:bg-fundo/80 disabled:opacity-50"
          title={!hasML && !hasAmz ? "Configure ao menos um cookie (Amazon ou ML) nesta marca primeiro" : ""}
        >
          {ocupado === "refresh_all" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>Renovar cookies desta marca</span>
        </button>

        <button
          type="button"
          onClick={async () => {
            setOcupado("sync_ml");
            setMsg({
              ok: true,
              texto: `Abrindo navegador isolado (${marcaNome || "marca"})... faca login no Mercado Livre.`,
            });
            try {
              const r = await fetch("/api/afiliados/playwright", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "sync_browser", platform: "mercadolivre", marca_id: marcaId }),
              });
              const d = (await r.json()) as { success?: boolean; message?: string };
              if (d.success) setHasML(true);
              setMsg({ ok: Boolean(d.success), texto: d.message || "Falha ao sincronizar ML." });
            } finally {
              setOcupado(null);
            }
          }}
          disabled={Boolean(ocupado)}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3.5 text-xs font-semibold text-tinta hover:bg-fundo/80 disabled:opacity-50"
        >
          {ocupado === "sync_ml" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
          <span>Sincronizar ML (navegador)</span>
        </button>

        <button
          type="button"
          onClick={async () => {
            setOcupado("sync_amz");
            setMsg({
              ok: true,
              texto: `Abrindo navegador isolado (${marcaNome || "marca"})... faca login na Amazon.`,
            });
            try {
              const r = await fetch("/api/afiliados/playwright", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "sync_browser", platform: "amazon", marca_id: marcaId }),
              });
              const d = (await r.json()) as { success?: boolean; message?: string };
              if (d.success) setHasAmz(true);
              setMsg({ ok: Boolean(d.success), texto: d.message || "Falha ao sincronizar Amazon." });
            } finally {
              setOcupado(null);
            }
          }}
          disabled={Boolean(ocupado)}
          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha bg-fundo px-3.5 text-xs font-semibold text-tinta hover:bg-fundo/80 disabled:opacity-50"
        >
          {ocupado === "sync_amz" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
          <span>Sincronizar Amazon (navegador)</span>
        </button>
      </div>

      {msg && (
        <p className={`mt-3 break-all text-xs font-semibold ${msg.ok ? "text-ok" : "text-erro"}`}>{msg.texto}</p>
      )}
    </section>
  );
}
