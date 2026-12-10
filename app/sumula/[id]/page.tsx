"use client";

import { useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";

const ORDEM_POS: Record<string, number> = { G: 1, LD: 2, Z: 3, LE: 4, V: 5, MC: 6, M: 7, A: 8 };

export default function SumulaPartidaPage() {
  const params = useParams();
  const partidaId = Number(params.id);

  const [partida, setPartida] = useState<any>(null);
  const [clubeAtivoId, setClubeAtivoId] = useState<number>(0);
  const [elenco, setElenco] = useState<any[]>([]);
  const [escalacao, setEscalacao] = useState<Record<number, any>>({});
  const [lesionadosAnterior, setLesionadosAnterior] = useState<number[]>([]);
  const [suspensosComp, setSuspensosComp] = useState<Record<number, number>>({});
  const [arrastandoId, setArrastandoId] = useState<number | null>(null);
  const campoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (partidaId) carregarPartida();
  }, [partidaId]);

  useEffect(() => {
    if (partida && clubeAtivoId) carregarElenco(clubeAtivoId);
  }, [partida, clubeAtivoId]);

  async function carregarPartida() {
    const { data: p } = await supabase
      .from("partidas")
      .select("*, mandante:mandante_id(id, nome), visitante:visitante_id(id, nome), edicoes_competicao(id, ano, competicoes(nome))")
      .eq("id", partidaId)
      .single();
    if (p) {
      setPartida(p);
      setClubeAtivoId(p.mandante_id);
    }
  }

  async function carregarElenco(clubeId: number) {
    const ano = partida.edicoes_competicao?.ano || 2000;
    const sem = partida.semestre || 1;

    const { data: carr } = await supabase
      .from("carreiras_semestrais")
      .select("numero_camisa, atletas(*)")
      .eq("clube_id", clubeId)
      .eq("ano", ano)
      .eq("semestre", sem);

    const lista = (carr || [])
      .map((c: any) => ({ ...c.atletas, camisa: c.numero_camisa }))
      .sort((a: any, b: any) => (ORDEM_POS[a.posicao_principal] || 9) - (ORDEM_POS[b.posicao_principal] || 9));
    setElenco(lista);

    // Busca escalação já salva nesta partida
    const { data: esc } = await supabase
      .from("escalacoes_partida")
      .select("*")
      .eq("partida_id", partidaId)
      .eq("clube_id", clubeId);

    const mapa: Record<number, any> = {};
    (esc || []).forEach((e: any) => { mapa[e.atleta_id] = e; });
    setEscalacao(mapa);

    // Busca suspensos na competição
    const { data: disc } = await supabase
      .from("disciplina_competicao")
      .select("atleta_id, jogos_suspensao_restantes")
      .eq("edicao_id", partida.edicao_id)
      .gt("jogos_suspensao_restantes", 0);
    const mapaSusp: Record<number, number> = {};
    (disc || []).forEach((d: any) => { mapaSusp[d.atleta_id] = d.jogos_suspensao_restantes; });
    setSuspensosComp(mapaSusp);
  }

  function atualizarJogador(atletaId: number, campos: any) {
    const atual = escalacao[atletaId] || {
      atleta_id: atletaId,
      status_jogo: "NAO_RELACIONADO",
      capitao: false,
      pos_campo_x: 50,
      pos_campo_y: 50,
      cartao_amarelo: 0,
      cartao_vermelho: false,
    };
    const novo = { ...atual, ...campos };
    if (campos.capitao) {
      const limpo: Record<number, any> = {};
      Object.keys(escalacao).forEach((k) => { limpo[Number(k)] = { ...escalacao[Number(k)], capitao: false }; });
      setEscalacao({ ...limpo, [atletaId]: novo });
    } else {
      setEscalacao({ ...escalacao, [atletaId]: novo });
    }
  }

  function moverNoCampo(e: React.MouseEvent) {
    if (!arrastandoId || !campoRef.current) return;
    const rect = campoRef.current.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(5, Math.min(95, ((e.clientY - rect.top) / rect.height) * 100));
    atualizarJogador(arrastandoId, { pos_campo_x: Number(x.toFixed(1)), pos_campo_y: Number(y.toFixed(1)) });
  }

  async function salvarSumula() {
    const registros = Object.values(escalacao)
      .filter((e: any) => e.status_jogo !== "NAO_RELACIONADO")
      .map((e: any) => ({
        partida_id: partidaId,
        clube_id: clubeAtivoId,
        atleta_id: e.atleta_id,
        status_jogo: e.status_jogo,
        capitao: !!e.capitao,
        pos_campo_x: e.pos_campo_x || 50,
        pos_campo_y: e.pos_campo_y || 50,
        cartao_amarelo: e.cartao_amarelo || 0,
        cartao_vermelho: !!e.cartao_vermelho,
      }));

    const titulares = registros.filter((r) => r.status_jogo === "TITULAR");
    if (titulares.length > 11) return alert("⚠️ Máximo de 11 titulares permitido!");

    await supabase.from("escalacoes_partida").delete().eq("partida_id", partidaId).eq("clube_id", clubeAtivoId);
    if (registros.length > 0) await supabase.from("escalacoes_partida").insert(registros);

    alert("✅ Súmula e desenho tático salvos com sucesso!");
  }

  if (!partida) return <p className="text-[#ffd700] p-4">Carregando súmula...</p>;

  const titularesCampo = elenco.filter((a) => escalacao[a.id]?.status_jogo === "TITULAR");

  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-3 flex flex-wrap justify-between items-center gap-2">
        <div>
          <span className="text-[#90ee90] font-bold">{partida.edicoes_competicao?.competicoes?.nome} • {partida.rodada_fase}</span>
          <h1 className="text-lg font-bold text-[#ffd700]">
            {partida.mandante?.nome} {partida.gols_mandante ?? "-"} x {partida.gols_visitante ?? "-"} {partida.visitante?.nome}
          </h1>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setClubeAtivoId(partida.mandante_id)} className={`elifoot-btn ${clubeAtivoId === partida.mandante_id ? "ring-2 ring-[#ffd700]" : "opacity-75"}`}>
            {partida.mandante?.nome}
          </button>
          <button onClick={() => setClubeAtivoId(partida.visitante_id)} className={`elifoot-btn ${clubeAtivoId === partida.visitante_id ? "ring-2 ring-[#ffd700]" : "opacity-75"}`}>
            {partida.visitante?.nome}
          </button>
          <button onClick={salvarSumula} className="elifoot-btn">💾 Salvar Súmula</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* LISTA DO ELENCO ORDENADA POR POSIÇÃO */}
        <div className="lg:col-span-2 elifoot-box p-3">
          <h3 className="text-[#ffd700] font-bold mb-2">ELENCO (ORDENADO POR POSIÇÃO PRINCIPAL)</h3>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#001a33] text-[#ffd700]">
                <th className="p-1">Pos</th>
                <th className="p-1">#</th>
                <th className="p-1">Atleta</th>
                <th className="p-1">Situação no Jogo</th>
                <th className="p-1 text-center">Cap</th>
                <th className="p-1 text-center">CA</th>
                <th className="p-1 text-center">CV</th>
              </tr>
            </thead>
            <tbody>
              {elenco.map((a) => {
                const st = escalacao[a.id] || {};
                const susp = suspensosComp[a.id];
                return (
                  <tr key={a.id} className="border-b border-[#004488]">
                    <td className="p-1 font-bold text-[#ffd700]">{a.posicao_principal}</td>
                    <td className="p-1">{a.camisa || "-"}</td>
                    <td className="p-1 font-bold">
                      <a href={`/atletas/${a.id}`} className="underline hover:text-[#ffd700]">
                        {a.nome} {a.nacionalidade !== "BRA" ? `(${a.nacionalidade})` : ""}
                      </a>
                      {susp && <span className="ml-1 bg-red-600 text-white px-1 text-[10px]">[SUSPENSO {susp}J]</span>}
                    </td>
                    <td className="p-1">
                      <select
                        value={st.status_jogo || "NAO_RELACIONADO"}
                        onChange={(e) => atualizarJogador(a.id, { status_jogo: e.target.value })}
                        className="bg-white text-black px-1 py-0.5 text-[11px]"
                      >
                        <option value="NAO_RELACIONADO">-- Fora --</option>
                        <option value="TITULAR">✅ Titular</option>
                        <option value="RESERVA_ENTROU">🔄 Reserva (Entrou)</option>
                        <option value="RESERVA_NAO_ENTROU">🪑 Reserva (Banco)</option>
                        <option value="LESIONADO">🏥 Lesionado</option>
                        <option value="SUSPENSO">🟥 Suspenso</option>
                        <option value="AFASTADO">🚫 Afastado</option>
                        <option value="NAO_REGULARIZADO">📄 Não Regularizado</option>
                        <option value="A_SERVICO_SELECAO">🇧🇷 Seleção</option>
                      </select>
                    </td>
                    <td className="p-1 text-center">
                      <input type="checkbox" disabled={st.status_jogo !== "TITULAR"} checked={!!st.capitao} onChange={(e) => atualizarJogador(a.id, { capitao: e.target.checked })} />
                    </td>
                    <td className="p-1 text-center">
                      <select value={st.cartao_amarelo || 0} onChange={(e) => atualizarJogador(a.id, { cartao_amarelo: Number(e.target.value) })} className="bg-yellow-200 text-black">
                        <option value={0}>0</option><option value={1}>1</option><option value={2}>2</option>
                      </select>
                    </td>
                    <td className="p-1 text-center">
                      <input type="checkbox" checked={!!st.cartao_vermelho} onChange={(e) => atualizarJogador(a.id, { cartao_vermelho: e.target.checked })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* CAMPINHO TÁTICO INTERATIVO */}
        <div className="elifoot-box p-3 flex flex-col items-center">
          <h3 className="text-[#ffd700] font-bold mb-2 w-full">CAMPINHO TÁTICO (ARRASTE OS TITULARES)</h3>
          <div
            ref={campoRef}
            onMouseMove={moverNoCampo}
            onMouseUp={() => setArrastandoId(null)}
            onMouseLeave={() => setArrastandoId(null)}
            className="relative w-full h-96 bg-[#1e7e34] border-2 border-white select-none overflow-hidden"
            style={{ backgroundImage: "repeating-linear-gradient(0deg, #1e7e34, #1e7e34 24px, #19692c 24px, #19692c 48px)" }}
          >
            {/* Linhas do campo */}
            <div className="absolute inset-x-0 top-1/2 border-t border-white/70" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full border border-white/70" />
            <div className="absolute top-0 left-1/4 right-1/4 h-12 border-b border-x border-white/70" />
            <div className="absolute bottom-0 left-1/4 right-1/4 h-12 border-t border-x border-white/70" />

            {titularesCampo.map((a) => {
              const st = escalacao[a.id] || {};
              return (
                <div
                  key={a.id}
                  onMouseDown={() => setArrastandoId(a.id)}
                  style={{ left: `${st.pos_campo_x || 50}%`, top: `${st.pos_campo_y || 50}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing flex flex-col items-center"
                >
                  <div className="w-6 h-6 rounded-full bg-[#003366] border-2 border-[#ffd700] text-[#ffd700] font-bold flex items-center justify-center text-[10px]">
                    {a.camisa || a.posicao_principal}
                  </div>
                  <span className="bg-black/80 text-white px-1 rounded text-[10px] whitespace-nowrap mt-0.5">
                    {a.nome.split(" ")[0]} {st.capitao ? "[C]" : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

