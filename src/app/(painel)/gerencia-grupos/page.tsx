"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Link2,
  LogOut,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from "lucide-react";

interface InstanciaResumo {
  id: string;
  nome: string;
  estado: string;
  qr: string | null;
  numero: string | null;
  grupos_count: number;
  ultima_queda?: string;
}

interface GrupoWa {
  jid: string;
  nome: string;
  participantes: number;
  souAdmin: boolean;
  instancia: string;
}

interface GrupoModerado {
  jid: string;
  nome: string;
  marca_id: string;
  ativo: number;
  converter_links: number;
  filtrar_ofensas: number;
  ignorar_admins: number;
  criado_em: string;
}

interface MarcaResumo {
  id: string;
  nome: string;
  arroba: string;
}

interface ConfigModeracao {
  blacklist: string[];
  limite_avisos: number;
  msg_aviso: string;
  msg_ban: string;
}

interface AvisoParticipante {
  id: string;
  grupo_jid: string;
  grupo_nome?: string;
  participante_jid: string;
  participante_numero: string;
  participante_nome: string;
  total_avisos: number;
  ultimo_motivo: string;
  banido: number;
  atualizado_em: string;
}

interface LogModeracao {
  id: string;
  grupo_jid: string;
  grupo_nome: string;
  participante_jid: string;
  participante_nome: string;
  tipo: "link_convertido" | "aviso" | "banimento" | "erro";
  detalhe: string;
  texto_original: string;
  criado_em: string;
}

interface DadosModeracao {
  config: ConfigModeracao;
  grupos: GrupoModerado[];
  marcas: MarcaResumo[];
  avisos: AvisoParticipante[];
  logs: LogModeracao[];
  whatsapp: {
    online: boolean;
    instancia: InstanciaResumo | null;
    grupos_disponiveis: GrupoWa[];
  };
}

function formatarNumero(num?: string | null): string {
  if (!num) return "";
  const d = num.replace(/\D/g, "");
  if (d.startsWith("55") && d.length >= 12) {
    const ddd = d.slice(2, 4);
    const resto = d.slice(4);
    return `+55 (${ddd}) ${resto.slice(0, -4)}-${resto.slice(-4)}`;
  }
  return `+${d}`;
}

function formatarData(iso: string): string {
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function GerenciaGruposPage() {
  const [dados, setDados] = useState<DadosModeracao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizandoGrupos, setAtualizandoGrupos] = useState(false);
  const [conectando, setConectando] = useState(false);
  const [avisoUi, setAvisoUi] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  // Adicionar grupo
  const [grupoSelecionado, setGrupoSelecionado] = useState("");
  const [marcaNovoGrupo, setMarcaNovoGrupo] = useState("");
  const [adicionandoGrupo, setAdicionandoGrupo] = useState(false);

  // Config blacklist & mensagens
  const [blacklist, setBlacklist] = useState<string[]>([]);
  const [novaPalavra, setNovaPalavra] = useState("");
  const [limiteAvisos, setLimiteAvisos] = useState(3);
  const [msgAviso, setMsgAviso] = useState("");
  const [msgBan, setMsgBan] = useState("");
  const [salvandoConfig, setSalvandoConfig] = useState(false);

  // Abas do rodape
  const [aba, setAba] = useState<"logs" | "avisos">("logs");

  const carregar = useCallback(async (forcarGrupos = false, sincronizarForm = false) => {
    try {
      const res = await fetch(`/api/moderacao${forcarGrupos ? "?forcar=1" : ""}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = (await res.json()) as DadosModeracao;
      setDados(json);
      if (sincronizarForm) {
        setBlacklist(json.config.blacklist || []);
        setLimiteAvisos(json.config.limite_avisos || 3);
        setMsgAviso(json.config.msg_aviso || "");
        setMsgBan(json.config.msg_ban || "");
        if (json.marcas.length > 0) {
          setMarcaNovoGrupo((atual) => atual || json.marcas[0].id);
        }
      }
    } finally {
      setCarregando(false);
      setAtualizandoGrupos(false);
    }
  }, []);

  useEffect(() => {
    void carregar(false, true);
  }, [carregar]);

  // Polling rapido enquanto aguarda leitura do QR Code ou reconexao
  const estadoWa = dados?.whatsapp?.instancia?.estado || "desconectado";
  useEffect(() => {
    if (estadoWa !== "aguardando_qr" && estadoWa !== "reconectando") return;
    const t = window.setInterval(() => {
      void carregar(false, false);
    }, 3000);
    return () => window.clearInterval(t);
  }, [estadoWa, carregar]);

  async function acaoApi(payload: Record<string, unknown>, mensagemOk?: string) {
    setAvisoUi(null);
    const res = await fetch("/api/moderacao", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await res.json().catch(() => ({}))) as { erro?: string };
    if (!res.ok) {
      setAvisoUi({ tipo: "erro", texto: json.erro || "Não foi possível concluir a ação." });
      return false;
    }
    if (mensagemOk) setAvisoUi({ tipo: "ok", texto: mensagemOk });
    await carregar(false, false);
    return true;
  }

  async function conectarModerador() {
    setConectando(true);
    try {
      await acaoApi({ acao: "conectar_moderador" });
    } finally {
      setConectando(false);
    }
  }

  async function desconectarModerador() {
    if (!window.confirm("Desconectar o WhatsApp Moderador? Os grupos deixarão de ser moderados até reconectar.")) {
      return;
    }
    await acaoApi({ acao: "desconectar_moderador" }, "WhatsApp Moderador desconectado.");
  }

  async function adicionarGrupo(e: React.FormEvent) {
    e.preventDefault();
    if (!grupoSelecionado || !dados) return;
    const info = dados.whatsapp.grupos_disponiveis.find((g) => g.jid === grupoSelecionado);
    setAdicionandoGrupo(true);
    try {
      const ok = await acaoApi(
        {
          acao: "adicionar_grupo",
          jid: grupoSelecionado,
          nome: info?.nome || grupoSelecionado,
          marca_id: marcaNovoGrupo || dados.marcas[0]?.id || "",
          ativo: true,
          converter_links: true,
          filtrar_ofensas: true,
          ignorar_admins: true,
        },
        "Grupo adicionado à moderação!"
      );
      if (ok) setGrupoSelecionado("");
    } finally {
      setAdicionandoGrupo(false);
    }
  }

  function adicionarPalavrasBlacklist() {
    const partes = novaPalavra
      .split(/[,;\n]+/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2);
    if (partes.length === 0) return;
    const atual = new Set(blacklist.map((b) => b.toLowerCase()));
    const novaLista = [...blacklist];
    for (const p of partes) {
      if (!atual.has(p.toLowerCase())) {
        atual.add(p.toLowerCase());
        novaLista.push(p);
      }
    }
    setBlacklist(novaLista);
    setNovaPalavra("");
  }

  function removerPalavraBlacklist(palavra: string) {
    setBlacklist((prev) => prev.filter((p) => p !== palavra));
  }

  async function salvarConfig(e: React.FormEvent) {
    e.preventDefault();
    setSalvandoConfig(true);
    try {
      await acaoApi(
        {
          acao: "salvar_config",
          blacklist,
          limite_avisos: limiteAvisos,
          msg_aviso: msgAviso,
          msg_ban: msgBan,
        },
        "Regras de moderação e blacklist salvas!"
      );
    } finally {
      setSalvandoConfig(false);
    }
  }

  const inst = dados?.whatsapp?.instancia || null;
  const waOnline = Boolean(dados?.whatsapp?.online);
  const conectado = inst?.estado === "conectado";
  const jidsJaModerados = new Set((dados?.grupos || []).map((g) => g.jid));
  const gruposParaAdicionar = (dados?.whatsapp?.grupos_disponiveis || []).filter(
    (g) => !jidsJaModerados.has(g.jid)
  );
  const mapaWaPorJid = new Map(
    (dados?.whatsapp?.grupos_disponiveis || []).map((g) => [g.jid, g])
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        sobrelinha="Moderação & Segurança"
        titulo="Gerência de Grupos"
        subtitulo="Conecte um número de WhatsApp exclusivo (separado do WhatsApp de ofertas) para moderar grupos como admin: converte links de lojas parceiras para o seu afiliado e pune mensagens ofensivas com avisos e banimento automático."
      />

      {avisoUi && (
        <div
          className={`flex items-center justify-between rounded-[12px] border px-4 py-3 text-sm font-medium ${
            avisoUi.tipo === "ok"
              ? "border-ok/30 bg-ok/10 text-ok"
              : "border-fogo/30 bg-fogo-suave text-fogo"
          }`}
        >
          <span>{avisoUi.texto}</span>
          <button type="button" onClick={() => setAvisoUi(null)} className="opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1. Conexao exclusiva do WhatsApp Moderador */}
      <section className="caixa p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] bg-ok/15 text-ok">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-bold text-tinta">
                  WhatsApp Moderador (número exclusivo)
                </h2>
                <span
                  className={`selo ${
                    !waOnline
                      ? "selo-alerta"
                      : conectado
                        ? "selo-ok"
                        : inst?.estado === "aguardando_qr" || inst?.estado === "reconectando"
                          ? "selo-alerta"
                          : ""
                  }`}
                >
                  {!waOnline
                    ? "Serviço offline"
                    : conectado
                      ? `Conectado · ${formatarNumero(inst?.numero)}`
                      : inst?.estado === "aguardando_qr"
                        ? "Aguardando QR Code"
                        : inst?.estado === "reconectando"
                          ? "Reconectando..."
                          : "Desconectado"}
                </span>
              </div>
              <p className="mt-1 text-xs text-tinta-3">
                Sessão isolada (<code className="font-mono">.sessao-moderador</code>) que nunca se mistura com os disparos de ofertas. Coloque este número como <strong>admin</strong> nos grupos que deseja moderar.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {conectado ? (
              <>
                <button
                  type="button"
                  disabled={atualizandoGrupos}
                  onClick={() => {
                    setAtualizandoGrupos(true);
                    void carregar(true, false);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3 text-xs font-semibold text-tinta hover:bg-rebaixo disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${atualizandoGrupos ? "animate-spin" : ""}`} />
                  <span>Atualizar grupos</span>
                </button>
                <button
                  type="button"
                  onClick={() => void desconectarModerador()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-fogo/30 bg-fogo-suave px-3 text-xs font-semibold text-fogo hover:opacity-90"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Desconectar</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!waOnline || conectando}
                onClick={() => void conectarModerador()}
                className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-4 text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
              >
                <QrCode className="h-4 w-4" />
                <span>{conectando ? "Gerando QR..." : "Conectar número moderador"}</span>
              </button>
            )}
          </div>
        </div>

        {!waOnline && !carregando && (
          <p className="mt-3 rounded-[10px] border border-alerta/30 bg-alerta/10 px-3.5 py-2.5 text-xs text-tinta-2">
            O serviço local do WhatsApp não está respondendo. Rode <code className="font-mono">npm run tudo</code> e recarregue esta página.
          </p>
        )}

        {inst?.estado === "aguardando_qr" && inst.qr && (
          <div className="mt-4 flex flex-col items-center gap-3 rounded-[12px] border border-linha bg-fundo p-5 text-center sm:flex-row sm:text-left">
            <img
              src={inst.qr}
              alt="QR Code do WhatsApp Moderador"
              className="h-52 w-52 rounded-[10px] border border-linha bg-white p-2"
            />
            <div className="space-y-1.5 text-xs text-tinta-2">
              <p className="text-sm font-bold text-tinta">Escaneie com o número que será o Moderador</p>
              <p>1. Abra o WhatsApp no celular do número de moderação (diferente do número de promos).</p>
              <p>2. Toque em <strong>Dispositivos conectados → Conectar dispositivo</strong>.</p>
              <p>3. Aponte a câmera para o QR Code ao lado. A tela atualiza sozinha assim que conectar.</p>
            </div>
          </div>
        )}
      </section>

      {/* 2. Grupos Gerenciados */}
      <section className="caixa p-5 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-tinta">
            Grupos sob moderação ({dados?.grupos.length || 0})
          </h2>
          <p className="mt-0.5 text-xs text-tinta-3">
            Adicione grupos independentes da lista de Meus Grupos. O número moderador precisa ser <strong>admin</strong> do grupo para apagar mensagens e remover membros.
          </p>
        </div>

        {conectado && (
          <form onSubmit={adicionarGrupo} className="grid gap-2.5 sm:grid-cols-[1fr_220px_auto]">
            <select
              value={grupoSelecionado}
              onChange={(e) => setGrupoSelecionado(e.target.value)}
              className="campo text-xs"
              required
            >
              <option value="">
                {gruposParaAdicionar.length > 0
                  ? "Escolha um grupo do WhatsApp Moderador..."
                  : "Todos os grupos deste número já foram adicionados"}
              </option>
              {gruposParaAdicionar.map((g) => (
                <option key={g.jid} value={g.jid}>
                  {g.souAdmin ? "★ [Admin] " : "⚠ [Não admin] "}
                  {g.nome} ({g.participantes} membros)
                </option>
              ))}
            </select>

            <select
              value={marcaNovoGrupo}
              onChange={(e) => setMarcaNovoGrupo(e.target.value)}
              className="campo text-xs"
              title="Marca usada para tags de afiliado e template da oferta"
            >
              {(dados?.marcas || []).map((m) => (
                <option key={m.id} value={m.id}>
                  Marca: {m.nome}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={!grupoSelecionado || adicionandoGrupo}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-acao px-4 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Adicionar grupo</span>
            </button>
          </form>
        )}

        {(dados?.grupos.length || 0) === 0 ? (
          <div className="rounded-[12px] border border-dashed border-linha-forte bg-fundo/60 p-6 text-center text-xs text-tinta-3">
            Nenhum grupo em moderação ainda. Conecte o WhatsApp Moderador acima e selecione os grupos onde ele é administrador.
          </div>
        ) : (
          <div className="space-y-3">
            {(dados?.grupos || []).map((g) => {
              const waInfo = mapaWaPorJid.get(g.jid);
              const ehAdmin = waInfo ? waInfo.souAdmin : null;
              return (
                <div
                  key={g.jid}
                  className="rounded-[12px] border border-linha bg-fundo/70 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-tinta truncate">{g.nome}</span>
                        {ehAdmin === true && (
                          <span className="selo selo-ok">Admin verificado</span>
                        )}
                        {ehAdmin === false && (
                          <span className="selo selo-alerta">Não é admin (promova no WhatsApp)</span>
                        )}
                        <span className={`selo ${g.ativo ? "selo-ok" : ""}`}>
                          {g.ativo ? "Ativo" : "Pausado"}
                        </span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-tinta-3">{g.jid}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={g.marca_id}
                        onChange={(e) =>
                          void acaoApi({
                            acao: "atualizar_grupo",
                            jid: g.jid,
                            marca_id: e.target.value,
                          })
                        }
                        className="campo h-8 py-1 text-xs"
                        title="Marca usada ao converter links e formatar a oferta"
                      >
                        {(dados?.marcas || []).map((m) => (
                          <option key={m.id} value={m.id}>
                            Template: {m.nome}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remover "${g.nome}" da moderação?`)) {
                            void acaoApi(
                              { acao: "remover_grupo", jid: g.jid },
                              "Grupo removido da moderação."
                            );
                          }
                        }}
                        className="grid h-8 w-8 place-items-center rounded-[8px] border border-linha text-tinta-3 hover:border-fogo/40 hover:text-fogo"
                        title="Remover grupo"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        void acaoApi({
                          acao: "atualizar_grupo",
                          jid: g.jid,
                          ativo: !g.ativo,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        g.ativo
                          ? "border-ok/30 bg-ok/10 text-ok"
                          : "border-linha bg-superficie text-tinta-3"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{g.ativo ? "Moderação ativa" : "Moderação pausada"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void acaoApi({
                          acao: "atualizar_grupo",
                          jid: g.jid,
                          converter_links: !g.converter_links,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        g.converter_links
                          ? "border-acao/30 bg-acao/10 text-tinta"
                          : "border-linha bg-superficie text-tinta-3"
                      }`}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Converter links parceiros</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void acaoApi({
                          acao: "atualizar_grupo",
                          jid: g.jid,
                          filtrar_ofensas: !g.filtrar_ofensas,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        g.filtrar_ofensas
                          ? "border-fogo/30 bg-fogo-suave text-fogo"
                          : "border-linha bg-superficie text-tinta-3"
                      }`}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Filtro de palavras ofensivas</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void acaoApi({
                          acao: "atualizar_grupo",
                          jid: g.jid,
                          ignorar_admins: !g.ignorar_admins,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        g.ignorar_admins
                          ? "border-linha-forte bg-superficie text-tinta"
                          : "border-linha bg-superficie text-tinta-3"
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>{g.ignorar_admins ? "Ignorando admins" : "Moderando admins também"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Blacklist de Palavras e Mensagens de Warning / Ban */}
      <section className="caixa p-5">
        <form onSubmit={salvarConfig} className="space-y-5">
          <div>
            <h2 className="font-display text-base font-bold text-tinta">
              Blacklist de palavras ofensivas &amp; Avisos
            </h2>
            <p className="mt-0.5 text-xs text-tinta-3">
              Quando uma mensagem contiver qualquer termo abaixo, ela é apagada na hora e o participante recebe um aviso. Ao atingir o limite (padrão: 3 avisos), é removido do grupo automaticamente.
            </p>
          </div>

          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-tinta-2">
              Adicionar palavras ou expressões proibidas (separe por vírgula ou Enter)
            </label>
            <div className="flex gap-2">
              <input
                value={novaPalavra}
                onChange={(e) => setNovaPalavra(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    adicionarPalavrasBlacklist();
                  }
                }}
                placeholder="Ex: golpe, fraude, palavrao1, palavrao2"
                className="campo flex-1 text-xs"
              />
              <button
                type="button"
                onClick={adicionarPalavrasBlacklist}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] border border-linha-forte bg-superficie px-3.5 text-xs font-semibold text-tinta hover:bg-rebaixo"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Incluir</span>
              </button>
            </div>

            {blacklist.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {blacklist.map((palavra) => (
                  <span
                    key={palavra}
                    className="inline-flex items-center gap-1.5 rounded-full border border-fogo/30 bg-fogo-suave px-2.5 py-1 text-xs font-medium text-fogo"
                  >
                    <span>{palavra}</span>
                    <button
                      type="button"
                      onClick={() => removerPalavraBlacklist(palavra)}
                      aria-label={`Remover ${palavra}`}
                      className="hover:opacity-70"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-tinta-3">Nenhuma palavra na blacklist ainda.</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Avisos até banir do grupo
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={limiteAvisos}
                onChange={(e) => setLimiteAvisos(Math.max(1, Math.min(10, Number(e.target.value) || 3)))}
                className="campo text-xs"
              />
              <p className="mt-1 text-[11px] text-tinta-3">Padrão: 3 (no 3º aviso o usuário é removido).</p>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Variáveis disponíveis nas mensagens
              </label>
              <p className="rounded-[10px] border border-linha bg-fundo px-3 py-2 text-xs text-tinta-2">
                <code className="font-mono">{"{{usuario}}"}</code> (marca @pessoa),{" "}
                <code className="font-mono">{"{{avisos}}"}</code> (contagem atual),{" "}
                <code className="font-mono">{"{{limite}}"}</code> (limite para ban).
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Mensagem de aviso (warning)
              </label>
              <textarea
                rows={3}
                value={msgAviso}
                onChange={(e) => setMsgAviso(e.target.value)}
                className="campo text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-tinta-2">
                Mensagem ao banir (último aviso)
              </label>
              <textarea
                rows={3}
                value={msgBan}
                onChange={(e) => setMsgBan(e.target.value)}
                className="campo text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={salvandoConfig}
              className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-acao px-5 text-xs font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{salvandoConfig ? "Salvando..." : "Salvar regras de moderação"}</span>
            </button>
          </div>
        </form>
      </section>

      {/* 4. Historico de acoes & Avisos ativos */}
      <section className="caixa p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAba("logs")}
              className={`rounded-[10px] px-3.5 py-1.5 text-xs font-semibold transition ${
                aba === "logs"
                  ? "bg-acao text-acao-texto"
                  : "bg-rebaixo text-tinta-2 hover:text-tinta"
              }`}
            >
              Histórico de ações ({dados?.logs.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setAba("avisos")}
              className={`rounded-[10px] px-3.5 py-1.5 text-xs font-semibold transition ${
                aba === "avisos"
                  ? "bg-acao text-acao-texto"
                  : "bg-rebaixo text-tinta-2 hover:text-tinta"
              }`}
            >
              Avisos por pessoa ({dados?.avisos.length || 0})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void carregar(false, false)}
              className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-linha px-2.5 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Atualizar</span>
            </button>
            {aba === "logs" && (dados?.logs.length || 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Limpar todo o histórico de moderação?")) {
                    void acaoApi({ acao: "limpar_logs" }, "Histórico limpo.");
                  }
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-linha px-2.5 text-xs font-semibold text-tinta-3 hover:text-fogo"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Limpar</span>
              </button>
            )}
          </div>
        </div>

        {aba === "logs" ? (
          (dados?.logs.length || 0) === 0 ? (
            <p className="py-6 text-center text-xs text-tinta-3">
              Nenhuma ação de moderação registrada ainda.
            </p>
          ) : (
            <div className="divide-y divide-linha">
              {(dados?.logs || []).map((l) => (
                <div key={l.id} className="flex flex-col gap-1 py-3 text-xs sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {l.tipo === "link_convertido" && (
                        <span className="selo selo-ok inline-flex items-center gap-1">
                          <Link2 className="h-3 w-3" /> Link convertido
                        </span>
                      )}
                      {l.tipo === "aviso" && (
                        <span className="selo selo-alerta inline-flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3" /> Aviso
                        </span>
                      )}
                      {l.tipo === "banimento" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-fogo-suave px-2 py-0.5 text-[11px] font-bold text-fogo">
                          <Ban className="h-3 w-3" /> Banido
                        </span>
                      )}
                      {l.tipo === "erro" && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rebaixo px-2 py-0.5 text-[11px] font-semibold text-tinta-3">
                          Erro
                        </span>
                      )}
                      <span className="font-semibold text-tinta">{l.grupo_nome}</span>
                      {l.participante_nome && (
                        <span className="text-tinta-3">· {l.participante_nome}</span>
                      )}
                    </div>
                    <p className="text-tinta-2">{l.detalhe}</p>
                    {l.texto_original && (
                      <p className="truncate text-[11px] text-tinta-3">
                        Mensagem: &ldquo;{l.texto_original}&rdquo;
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-tinta-3">
                    {formatarData(l.criado_em)}
                  </span>
                </div>
              ))}
            </div>
          )
        ) : (dados?.avisos.length || 0) === 0 ? (
          <p className="py-6 text-center text-xs text-tinta-3">
            Nenhum participante advertido até o momento.
          </p>
        ) : (
          <div className="divide-y divide-linha">
            {(dados?.avisos || []).map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-tinta">
                      {a.participante_nome || formatarNumero(a.participante_numero) || a.participante_jid}
                    </span>
                    {a.participante_numero && (
                      <span className="font-mono text-[11px] text-tinta-3">
                        {formatarNumero(a.participante_numero)}
                      </span>
                    )}
                    <span className={a.banido ? "selo bg-fogo-suave text-fogo" : "selo selo-alerta"}>
                      {a.total_avisos}/{limiteAvisos} avisos {a.banido ? "· Banido" : ""}
                    </span>
                  </div>
                  <p className="text-tinta-3">
                    Grupo: <strong className="text-tinta-2">{a.grupo_nome || a.grupo_jid}</strong> · {a.ultimo_motivo}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-tinta-3">
                    {formatarData(a.atualizado_em)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void acaoApi({ acao: "limpar_aviso", id: a.id }, "Avisos zerados para este participante.")
                    }
                    className="rounded-lg border border-linha px-2.5 py-1 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
                  >
                    Zerar avisos
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
