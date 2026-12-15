"use client";

import { useState } from "react";
import { CheckCircle2, Gamepad2, Loader2, MessageCircle, ShieldCheck } from "lucide-react";

export default function InscricaoNsoPage() {
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [topaAdm, setTopaAdm] = useState(false);
  const [aceitouRegras, setAceitouRegras] = useState(false);
  const [observacoes, setObservacoes] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [waModerador, setWaModerador] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const res = await fetch("/api/nso/inscricao", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome,
          whatsapp,
          email_nintendo: email,
          topa_adm: topaAdm,
          aceitou_regras: aceitouRegras,
          observacoes,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        mensagem?: string;
        erro?: string;
        whatsapp_moderador?: string | null;
      };
      if (!res.ok || !data.ok) {
        setErro(data.erro || "Não foi possível enviar sua inscrição.");
      } else {
        setSucesso(data.mensagem || "Inscrição realizada com sucesso!");
        setWaModerador(data.whatsapp_moderador || null);
      }
    } catch {
      setErro("Erro de conexão ao enviar. Tente novamente.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="min-h-[100svh] bg-fundo px-4 py-10 text-tinta">
      <div className="mx-auto max-w-lg space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-fogo/15 text-fogo">
            <Gamepad2 className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-tinta">
            Família Nintendo Switch Online
          </h1>
          <p className="mt-1.5 text-sm text-tinta-2">
            Entre na fila de espera para dividir o plano anual <strong>NSO + Pacote Adicional</strong> em até 8 pessoas.
          </p>
        </div>

        <div className="caixa p-6">
          {sucesso ? (
            <div className="space-y-4 py-4 text-center">
              <CheckCircle2 className="mx-auto h-12 w-12 text-ok" />
              <h2 className="font-display text-lg font-extrabold text-tinta">Você está na fila!</h2>
              <p className="text-sm leading-relaxed text-tinta-2">{sucesso}</p>
              {waModerador && (
                <div className="pt-1">
                  <a
                    href={`https://wa.me/${waModerador}?text=${encodeURIComponent(
                      `Olá! Acabei de me inscrever na fila da Família Nintendo Switch Online (${nome} · ${email}). Pode confirmar meu contato?`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-ok text-sm font-semibold text-white hover:opacity-95"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Confirmar minha inscrição no WhatsApp</span>
                  </a>
                  <p className="mt-1.5 text-[11px] text-tinta-3">
                    Enviar esse oi agiliza a verificação do seu contato e garante que você receba os avisos da família.
                  </p>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setSucesso(null);
                  setWaModerador(null);
                  setNome("");
                  setWhatsapp("");
                  setEmail("");
                  setTopaAdm(false);
                  setAceitouRegras(false);
                  setObservacoes("");
                }}
                className="inline-flex h-10 items-center justify-center rounded-[10px] border border-linha px-4 text-xs font-semibold text-tinta-2 hover:bg-rebaixo"
              >
                Cadastrar outra pessoa
              </button>
            </div>
          ) : (
            <form onSubmit={enviar} className="space-y-4">
              <div className="rounded-[10px] border border-linha bg-fundo p-3 text-xs leading-relaxed text-tinta-2">
                <p className="mb-1 flex items-center gap-1.5 font-bold text-tinta">
                  <ShieldCheck className="h-4 w-4 text-ok" /> Como funciona
                </p>
                <p>
                  Juntamos 8 pessoas verificadas, definimos 1 ADM para assinar o pacote anual, o ADM envia os convites
                  pela conta Nintendo e os demais 7 enviam o Pix (valor dividido por 8) direto para o ADM.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">Nome completo *</label>
                <input
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: João Silva"
                  className="campo"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">WhatsApp (com DDD) *</label>
                <input
                  required
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="Ex: (11) 99999-8888"
                  className="campo font-mono"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">
                  E-mail da sua conta Nintendo *
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="campo"
                />
                <p className="mt-1 text-[11px] text-tinta-3">
                  É o e-mail que o ADM vai usar para enviar o convite do grupo família.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-tinta-2">
                  Observações (opcional)
                </label>
                <input
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Ex: já participei antes, tenho 2 contas, etc."
                  className="campo"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-[10px] border border-linha bg-fundo p-3 text-xs text-tinta-2">
                <input
                  type="checkbox"
                  checked={topaAdm}
                  onChange={(e) => setTopaAdm(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-fogo"
                />
                <span>
                  <strong className="text-tinta">Topo ser ADM do grupo família</strong> (assinar o pacote na conta
                  Nintendo, adicionar os outros 7 e-mails e receber o Pix deles).
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-tinta-2">
                <input
                  type="checkbox"
                  required
                  checked={aceitouRegras}
                  onChange={(e) => setAceitouRegras(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-fogo"
                />
                <span>
                  Concordo em passar pela verificação de contato pelo WhatsApp e manter o compromisso anual (avisando 30
                  dias antes do vencimento caso não queira renovar).
                </span>
              </label>

              {erro && (
                <p className="rounded-[10px] border border-erro/30 bg-erro/10 px-3 py-2 text-xs font-semibold text-erro">
                  {erro}
                </p>
              )}

              <button
                type="submit"
                disabled={enviando}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-acao text-sm font-semibold text-acao-texto hover:bg-acao-forte disabled:opacity-60"
              >
                {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gamepad2 className="h-4 w-4" />}
                <span>{enviando ? "Enviando..." : "Entrar na fila de espera"}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
