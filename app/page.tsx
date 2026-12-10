"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { buscarCartaExcel, gerarCalendarioInicial2000, resolverArtilheiros, simularGols } from "../lib/motorRodada";

export default function Home() {
  const [dataAtual, setDataAtual] = useState<number>(28);
  const [subBrasil, setSubBrasil] = useState<string>("Campeonato Brasileiro - Série A");
  const [edicaoId, setEdicaoId] = useState<number | null>(null);
  const [tabela, setTabela] = useState<any[]>([]);
  const [tabelaPrevia, setTabelaPrevia] = useState<any[] | null>(null);
  const [partidas, setPartidas] = useState<any[]>([]);
  const [cartasDisponiveis, setCartasDisponiveis] = useState<Record<number, any[]>>({});
  const [clubeFicha, setClubeFicha] = useState<any | null>(null);
  const [novaForca, setNovaForca] = useState<number>(50);
  const [processando, setProcessando] = useState(false);

  useEffect(() => {
    carregarCompeticao();
  }, [subBrasil, dataAtual]);

    async function carregarCompeticao() {
    setTabelaPrevia(null);
    const { data: comps, error: errC } = await supabase
      .from("competicoes")
      .select("id")
      .eq("nome", subBrasil)
      .limit(1);

    if (errC) return alert("Erro Supabase: " + errC.message);
    const comp = comps?.[0];
    if (!comp) return;

    const { data: eds } = await supabase
      .from("edicoes_competicao")
      .select("id")
      .eq("competicao_id", comp.id)
      .eq("ano", 2000)
      .limit(1);

    const ed = eds?.[0];
    if (!ed) {
      setEdicaoId(null);
      setTabela([]);
      setPartidas([]);
      return;
    }

    setEdicaoId(ed.id);

    const { data: classif } = await supabase
      .from("classificacoes")
      .select("*, clubes(id, nome, sigla, forca_atual, ranking_nacional, regioes(sigla))")
      .eq("edicao_id", ed.id);

    if (classif) {
      setTabela(ordenarTabela(classif));
    }

    const { data: jogos } = await supabase
      .from("partidas")
      .select("*, mandante:mandante_id(id, nome, forca_atual), visitante:visitante_id(id, nome, forca_atual)")
      .eq("edicao_id", ed.id)
      .eq("data_calendario", dataAtual)
      .order("id");

    if (jogos) {
      setPartidas(jogos.map((j) => ({ ...j, gols_m_edit: j.gols_mandante ?? "", gols_v_edit: j.gols_visitante ?? "", artilheiros: [] })));
    }
  }

  function ordenarTabela(lista: any[]) {
    return [...lista].sort((a, b) => {
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
      const sgA = a.gols_pro - a.gols_contra;
      const sgB = b.gols_pro - b.gols_contra;
      if (sgB !== sgA) return sgB - sgA;
      return b.gols_pro - a.gols_pro;
    });
  }

  async function inicializar2000() {
    setProcessando(true);
    await gerarCalendarioInicial2000();
    await carregarCompeticao();
    setProcessando(false);
    alert("✅ Calendário 2000 (Séries A e B) gerado!");
  }

  async function abrirTrocaCarta(clubeId: number) {
    const { data } = await supabase
      .from("fila_excel_70")
      .select("*")
      .eq("clube_id", clubeId)
      .eq("consumido", false)
      .order("data_origem")
      .limit(10);
    setCartasDisponiveis((prev) => ({ ...prev, [clubeId]: data || [] }));
  }

  async function aplicarCartaManual(partidaIdx: number, lado: "M" | "V", carta: any) {
    const novaLista = [...partidas];
    const p = novaLista[partidaIdx];
    const arts = await resolverArtilheiros(carta.autores_gols_raw, carta.clube_id, 2000, p.semestre);
    if (lado === "M") {
      p.gols_m_edit = carta.gols_feitos;
      p.excel_mandante_id = carta.id;
      p.arts_m = arts;
    } else {
      p.gols_v_edit = carta.gols_feitos;
      p.excel_visitante_id = carta.id;
      p.arts_v = arts;
    }
    setPartidas(novaLista);
  }
  async function calcularPreviaRodada() {
    setProcessando(true);
    const novaLista = [...partidas];

    for (const p of novaLista) {
      if (p.gols_m_edit === "") {
        const cartaM = await buscarCartaExcel(p.mandante_id, 2000, "CASA");
        if (cartaM) {
          p.gols_m_edit = cartaM.gols_feitos;
          p.excel_mandante_id = cartaM.id;
          p.arts_m = await resolverArtilheiros(cartaM.autores_gols_raw, p.mandante_id, 2000, p.semestre);
        } else {
          p.gols_m_edit = simularGols(p.mandante.forca_atual, p.visitante.forca_atual, "CASA");
        }
      }
      if (p.gols_v_edit === "") {
        const cartaV = await buscarCartaExcel(p.visitante_id, 2000, "FORA");
        if (cartaV) {
          p.gols_v_edit = cartaV.gols_feitos;
          p.excel_visitante_id = cartaV.id;
          p.arts_v = await resolverArtilheiros(cartaV.autores_gols_raw, p.visitante_id, 2000, p.semestre);
        } else {
          p.gols_v_edit = simularGols(p.visitante.forca_atual, p.mandante.forca_atual, "FORA");
        }
      }
    }
    setPartidas(novaLista);

    const copiaTabela = tabela.map((row, idx) => ({ ...row, pos_antes: idx + 1 }));
    for (const p of novaLista) {
      const gm = Number(p.gols_m_edit);
      const gv = Number(p.gols_v_edit);
      const rowM = copiaTabela.find((r) => r.clube_id === p.mandante_id);
      const rowV = copiaTabela.find((r) => r.clube_id === p.visitante_id);
      if (rowM && rowV) {
        rowM.jogos += 1; rowV.jogos += 1;
        rowM.gols_pro += gm; rowM.gols_contra += gv;
        rowV.gols_pro += gv; rowV.gols_contra += gm;
        if (gm > gv) { rowM.pontos += 3; rowM.vitorias += 1; rowV.derrotas += 1; }
        else if (gv > gm) { rowV.pontos += 3; rowV.vitorias += 1; rowM.derrotas += 1; }
        else { rowM.pontos += 1; rowV.pontos += 1; rowM.empates += 1; rowV.empates += 1; }
      }
    }
    setTabelaPrevia(ordenarTabela(copiaTabela));
    setProcessando(false);
  }

  async function confirmarRodada() {
    if (!tabelaPrevia) return alert("Clique em 'Calcular Prévia' antes de confirmar!");
    setProcessando(true);

    for (const p of partidas) {
      const gm = Number(p.gols_m_edit);
      const gv = Number(p.gols_v_edit);
      await supabase.from("partidas").update({
        gols_mandante: gm, gols_visitante: gv, status: "CONFIRMADA",
        excel_mandante_id: p.excel_mandante_id || null,
        excel_visitante_id: p.excel_visitante_id || null,
      }).eq("id", p.id);

      if (p.excel_mandante_id) await supabase.from("fila_excel_70").update({ consumido: true, partida_consumida_id: p.id }).eq("id", p.excel_mandante_id);
      if (p.excel_visitante_id) await supabase.from("fila_excel_70").update({ consumido: true, partida_consumida_id: p.id }).eq("id", p.excel_visitante_id);

      const todosGols = [
        ...(p.arts_m || []).map((a: any) => ({ partida_id: p.id, clube_id: p.mandante_id, atleta_id: a.atleta_id, nome_original_70: a.tipo === "VERMELHO" ? a.nome_exibicao : null })),
        ...(p.arts_v || []).map((a: any) => ({ partida_id: p.id, clube_id: p.visitante_id, atleta_id: a.atleta_id, nome_original_70: a.tipo === "VERMELHO" ? a.nome_exibicao : null })),
      ];
      if (todosGols.length > 0) await supabase.from("gols_partida").insert(todosGols);
    }

    for (let i = 0; i < tabelaPrevia.length; i++) {
      const r = tabelaPrevia[i];
      await supabase.from("classificacoes").update({
        pontos: r.pontos, jogos: r.jogos, vitorias: r.vitorias, empates: r.empates,
        derrotas: r.derrotas, gols_pro: r.gols_pro, gols_contra: r.gols_contra,
        posicao_anterior: r.pos_antes,
      }).eq("id", r.id);
    }

    setProcessando(false);
    alert("✅ Rodada confirmada e salva no banco!");
    if (dataAtual < 54) setDataAtual(dataAtual + 1);
    else carregarCompeticao();
  }

  async function salvarForca() {
    if (!clubeFicha) return;
    await supabase.from("clubes").update({ forca_atual: novaForca }).eq("id", clubeFicha.id);
    setClubeFicha({ ...clubeFicha, forca_atual: novaForca });
    carregarCompeticao();
  }

  const listaExibida = tabelaPrevia || tabela;
  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-2 flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setSubBrasil("Campeonato Brasileiro - Série A")} className="elifoot-btn">Série A</button>
          <button onClick={() => setSubBrasil("Campeonato Brasileiro - Série B")} className="elifoot-btn">Série B</button>
          {!edicaoId && (
            <button onClick={inicializar2000} disabled={processando} className="elifoot-btn bg-yellow-600">
              ⚡ Gerar Calendário 2000
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setDataAtual(Math.max(1, dataAtual - 1))} className="elifoot-btn">◀ Data Ant.</button>
          <span className="bg-[#001a33] border border-[#ffd700] px-3 py-1 font-bold text-[#ffd700]">
            DATA {dataAtual} / 54 ({dataAtual <= 27 ? "1º Sem" : "2º Sem"})
          </span>
          <button onClick={() => setDataAtual(Math.min(54, dataAtual + 1))} className="elifoot-btn">Próx. Data ▶</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 elifoot-box p-3 space-y-2">
          <div className="flex justify-between items-center border-b border-[#5c9ead] pb-1">
            <h2 className="text-[#ffd700] font-bold">JOGOS DA DATA {dataAtual}</h2>
            <div className="flex gap-1">
              <button onClick={calcularPreviaRodada} disabled={processando || partidas.length === 0} className="elifoot-btn">
                Calcular Prévia
              </button>
              <button onClick={confirmarRodada} disabled={processando || !tabelaPrevia} className="elifoot-btn">
                Confirmar
              </button>
            </div>
          </div>

          {partidas.length === 0 ? (
            <p className="text-gray-300 py-4">Nenhum jogo agendado nesta data (Séries A/B iniciam na Data 28).</p>
          ) : (
            <div className="space-y-2">
              {partidas.map((p, idx) => (
                <div key={p.id} className="bg-[#001a33] p-2 border border-[#004488] space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <button onClick={() => { setClubeFicha(p.mandante); setNovaForca(p.mandante.forca_atual); }} className="font-bold text-right flex-1 hover:text-[#ffd700]">
                      {p.mandante?.nome}
                    </button>
                    <input type="number" value={p.gols_m_edit} onChange={(e) => { const l = [...partidas]; l[idx].gols_m_edit = e.target.value; setPartidas(l); }} className="bg-white text-black font-bold w-10 text-center py-0.5" />
                    <span className="text-[#ffd700] font-bold">x</span>
                    <input type="number" value={p.gols_v_edit} onChange={(e) => { const l = [...partidas]; l[idx].gols_v_edit = e.target.value; setPartidas(l); }} className="bg-white text-black font-bold w-10 text-center py-0.5" />
                    <button onClick={() => { setClubeFicha(p.visitante); setNovaForca(p.visitante.forca_atual); }} className="font-bold text-left flex-1 hover:text-[#ffd700]">
                      {p.visitante?.nome}
                    </button>
                  </div>

                  {((p.arts_m && p.arts_m.length > 0) || (p.arts_v && p.arts_v.length > 0)) && (
                    <div className="text-[11px] flex justify-between px-1">
                      <div>{(p.arts_m || []).map((a: any, i: number) => <span key={i} className={a.tipo === "AZUL" ? "text-[#3399ff] font-bold mr-1" : "text-[#ff4444] font-bold mr-1"}>⚽{a.nome_exibicao}</span>)}</div>
                      <div>{(p.arts_v || []).map((a: any, i: number) => <span key={i} className={a.tipo === "AZUL" ? "text-[#3399ff] font-bold ml-1" : "text-[#ff4444] font-bold ml-1"}>⚽{a.nome_exibicao}</span>)}</div>
                    </div>
                  )}

                  <div className="flex justify-between items-center pt-1 border-t border-[#003366] text-[10px]">
                    <div className="flex gap-1">
                      <button onClick={() => abrirTrocaCarta(p.mandante_id)} className="bg-[#004d00] px-1.5 py-0.5 text-[#90ee90]">🃏 Carta {p.mandante?.nome.slice(0, 3)}</button>
                      <button onClick={() => abrirTrocaCarta(p.visitante_id)} className="bg-[#004d00] px-1.5 py-0.5 text-[#90ee90]">🃏 Carta {p.visitante?.nome.slice(0, 3)}</button>
                    </div>
                    <a href={`/sumula/${p.id}`} className="bg-[#ffd700] text-black font-bold px-2 py-0.5">📋 Súmula</a>
                  </div>

                  {cartasDisponiveis[p.mandante_id]?.length > 0 && (
                    <div className="bg-[#002b00] p-1 text-[10px]">
                      <span className="text-[#ffd700]">Banco {p.mandante?.nome}: </span>
                      {cartasDisponiveis[p.mandante_id].map((c) => <button key={c.id} onClick={() => aplicarCartaManual(idx, "M", c)} className="underline text-[#90ee90] mr-2">[{c.mando}: {c.gols_feitos}g]</button>)}
                    </div>
                  )}
                  {cartasDisponiveis[p.visitante_id]?.length > 0 && (
                    <div className="bg-[#002b00] p-1 text-[10px]">
                      <span className="text-[#ffd700]">Banco {p.visitante?.nome}: </span>
                      {cartasDisponiveis[p.visitante_id].map((c) => <button key={c.id} onClick={() => aplicarCartaManual(idx, "V", c)} className="underline text-[#90ee90] mr-2">[{c.mando}: {c.gols_feitos}g]</button>)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 elifoot-box p-3 space-y-2">
          <div className="flex justify-between items-center border-b border-[#5c9ead] pb-1">
            <h2 className="text-[#ffd700] font-bold uppercase">{subBrasil} {tabelaPrevia ? "(PRÉVIA)" : ""}</h2>
            {clubeFicha && (
              <div className="flex items-center gap-1 bg-[#001a33] px-2 py-0.5 border border-[#ffd700]">
                <span className="text-[#ffd700] font-bold">{clubeFicha.nome} (Força):</span>
                <input type="number" value={novaForca} onChange={(e) => setNovaForca(Number(e.target.value))} className="bg-white text-black w-12 text-center font-bold" />
                <button onClick={salvarForca} className="elifoot-btn py-0 px-2">OK</button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#001a33] text-[#ffd700]">
                  <th className="p-1">Pos</th>
                  <th className="p-1">Var</th>
                  <th className="p-1">Clube</th>
                  <th className="p-1 text-center">PG</th>
                  <th className="p-1 text-center">J</th>
                  <th className="p-1 text-center">V</th>
                  <th className="p-1 text-center">E</th>
                  <th className="p-1 text-center">D</th>
                  <th className="p-1 text-center">GP</th>
                  <th className="p-1 text-center">GC</th>
                  <th className="p-1 text-center">SG</th>
                </tr>
              </thead>
              <tbody>
                {listaExibida.map((r, idx) => {
                  const pos = idx + 1;
                  const diff = (r.pos_antes || r.posicao_anterior || pos) - pos;
                  const posCor = pos <= 8 ? "bg-[#0055cc] text-white font-bold" : pos >= 19 ? "bg-[#cc0000] text-white font-bold" : "bg-[#002244]";
                  return (
                    <tr key={r.id} className="border-b border-[#004488] hover:bg-[#004488]">
                      <td className={`p-1 text-center w-8 ${posCor}`}>{pos}º</td>
                      <td className="p-1 text-center font-bold">
                        {diff > 0 && <span className="text-[#90ee90]">▲+{diff}</span>}
                        {diff < 0 && <span className="text-[#ff4444]">▼{diff}</span>}
                        {diff === 0 && <span className="text-gray-400">=</span>}
                      </td>
                      <td className="p-1 font-bold">
                        <button onClick={() => { setClubeFicha(r.clubes); setNovaForca(r.clubes.forca_atual); }} className="hover:text-[#ffd700] underline">
                          {r.clubes?.nome}
                        </button>
                      </td>
                      <td className="p-1 text-center font-bold text-[#ffd700]">{r.pontos}</td>
                      <td className="p-1 text-center">{r.jogos}</td>
                      <td className="p-1 text-center">{r.vitorias}</td>
                      <td className="p-1 text-center">{r.empates}</td>
                      <td className="p-1 text-center">{r.derrotas}</td>
                      <td className="p-1 text-center">{r.gols_pro}</td>
                      <td className="p-1 text-center">{r.gols_contra}</td>
                      <td className="p-1 text-center">{r.gols_pro - r.gols_contra}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
