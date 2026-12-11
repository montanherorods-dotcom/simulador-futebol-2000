"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { gerarCalendarioInicial2000, simularGols } from "../lib/motorRodada";

const PAISES_DETALHADOS = [
  "Argentina", "Japão", "Espanha", "Itália", "Inglaterra",
  "Alemanha", "França", "Holanda", "Portugal", "Rússia"
];

export default function Home() {
  const [dataAtual, setDataAtual] = useState<number>(1);
  const [blocoAtivo, setBlocoAtivo] = useState<"BRASIL" | "CONTINENTE" | "ESTRANGEIRO">("BRASIL");
  const [paisSelecionado, setPaisSelecionado] = useState<string>("Argentina");
  const [compSelecionada, setCompSelecionada] = useState<string>("Campeonato São Paulo");
  const [estaduaisLista, setEstaduaisLista] = useState<string[]>([]);
  const [edicaoId, setEdicaoId] = useState<number | null>(null);
  const [tabela, setTabela] = useState<any[]>([]);
  const [tabelaPrevia, setTabelaPrevia] = useState<any[] | null>(null);
  const [partidas, setPartidas] = useState<any[]>([]);
  const [cartasDisponiveis, setCartasDisponiveis] = useState<Record<number, any[]>>({});
  const [processando, setProcessando] = useState(false);

  useEffect(() => {
    supabase.from("competicoes").select("nome").eq("bloco", "BR_ESTADUAL").order("nome").then(({ data }) => {
      if (data) setEstaduaisLista(Array.from(new Set(data.map((d) => d.nome))));
    });
  }, []);

  useEffect(() => {
    carregarCompeticao();
  }, [compSelecionada, dataAtual]);

  async function carregarCompeticao() {
    setTabelaPrevia(null);
    const { data: comps } = await supabase.from("competicoes").select("id").eq("nome", compSelecionada).limit(1);
    const comp = comps?.[0];
    if (!comp) return;

    const { data: eds } = await supabase.from("edicoes_competicao").select("id").eq("competicao_id", comp.id).eq("ano", 2000).limit(1);
    const ed = eds?.[0];
    if (!ed) {
      setEdicaoId(null);
      setTabela([]);
      setPartidas([]);
      return;
    }

    setEdicaoId(ed.id);
    const [resClassif, resJogos] = await Promise.all([
      supabase.from("classificacoes").select("*, clubes(id, nome, sigla, forca_atual, ranking_nacional)").eq("edicao_id", ed.id),
      supabase.from("partidas").select("*, mandante:mandante_id(id, nome, forca_atual), visitante:visitante_id(id, nome, forca_atual)").eq("edicao_id", ed.id).eq("data_calendario", dataAtual).order("id"),
    ]);

    if (resClassif.data) setTabela(ordenarTabela(resClassif.data));
    if (resJogos.data) {
      setPartidas(resJogos.data.map((j) => ({ ...j, gols_m_edit: j.gols_mandante ?? "", gols_v_edit: j.gols_visitante ?? "" })));
    }
  }

  function ordenarTabela(lista: any[]) {
    return [...lista].sort((a, b) => {
      if (a.grupo !== b.grupo) return a.grupo.localeCompare(b.grupo);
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
    alert("✅ Calendário 2000 Completo (Brasil, Continentes e Ligas Estrangeiras) gerado!");
  }

  async function abrirTrocaCarta(clubeId: number) {
    const { data } = await supabase.from("fila_excel_70").select("*").eq("clube_id", clubeId).eq("consumido", false).order("data_origem").limit(10);
    setCartasDisponiveis((prev) => ({ ...prev, [clubeId]: data || [] }));
  }

  function aplicarCartaManual(partidaIdx: number, lado: "M" | "V", carta: any) {
    const novaLista = [...partidas];
    const p = novaLista[partidaIdx];
    const nomes = (carta.autores_gols_raw || "").split(",").map((n: string) => n.trim()).filter(Boolean);
    if (lado === "M") {
      p.gols_m_edit = carta.gols_feitos;
      p.excel_mandante_id = carta.id;
      p.arts_m = nomes.map((n: string) => ({ nome_exibicao: n, tipo: "VERMELHO" }));
    } else {
      p.gols_v_edit = carta.gols_feitos;
      p.excel_visitante_id = carta.id;
      p.arts_v = nomes.map((n: string) => ({ nome_exibicao: n, tipo: "VERMELHO" }));
    }
    setPartidas(novaLista);
  }
  async function calcularPreviaRodada() {
    setProcessando(true);
    const idsClubes = partidas.flatMap((p) => [p.mandante_id, p.visitante_id]);
    const semestre = dataAtual <= 27 ? 1 : 2;

    const [resFila, resParalelos] = await Promise.all([
      supabase.from("fila_excel_70").select("*").in("clube_id", idsClubes).eq("ano_simulacao", 2000).eq("consumido", false).order("data_origem"),
      supabase.from("paralelos_70").select("clube_id, nome_paralelo_70, atleta_id, atletas(nome)").in("clube_id", idsClubes).eq("ano", 2000).eq("semestre", semestre),
    ]);

    const filaPorClube: Record<number, any[]> = {};
    (resFila.data || []).forEach((item) => {
      if (!filaPorClube[item.clube_id]) filaPorClube[item.clube_id] = [];
      filaPorClube[item.clube_id].push(item);
    });

    const resolver = (raw: string, clubeId: number) => {
      if (!raw) return [];
      return raw.split(",").map((n) => n.trim()).filter(Boolean).map((nome70) => {
        const m = (resParalelos.data || []).find((pr: any) => pr.clube_id === clubeId && pr.nome_paralelo_70.toLowerCase() === nome70.toLowerCase());
        return m && m.atletas ? { atleta_id: m.atleta_id, nome_exibicao: (m.atletas as any).nome, tipo: "AZUL" } : { atleta_id: null, nome_exibicao: nome70, tipo: "VERMELHO" };
      });
    };

    const novaLista = [...partidas];
    for (const p of novaLista) {
      if (p.gols_m_edit === "") {
        const fM = filaPorClube[p.mandante_id] || [];
        const idxM = fM.slice(0, 3).findIndex((c) => c.mando === "CASA");
        const cartaM = idxM >= 0 ? fM.splice(idxM, 1)[0] : fM.shift();
        if (cartaM) { p.gols_m_edit = cartaM.gols_feitos; p.excel_mandante_id = cartaM.id; p.arts_m = resolver(cartaM.autores_gols_raw, p.mandante_id); }
        else { p.gols_m_edit = simularGols(p.mandante.forca_atual, p.visitante.forca_atual, "CASA"); }
      }
      if (p.gols_v_edit === "") {
        const fV = filaPorClube[p.visitante_id] || [];
        const idxV = fV.slice(0, 3).findIndex((c) => c.mando === "FORA");
        const cartaV = idxV >= 0 ? fV.splice(idxV, 1)[0] : fV.shift();
        if (cartaV) { p.gols_v_edit = cartaV.gols_feitos; p.excel_visitante_id = cartaV.id; p.arts_v = resolver(cartaV.autores_gols_raw, p.visitante_id); }
        else { p.gols_v_edit = simularGols(p.visitante.forca_atual, p.mandante.forca_atual, "FORA"); }
      }
    }
    setPartidas(novaLista);

    const copiaTabela = tabela.map((row, idx) => ({ ...row, pos_antes: idx + 1 }));
    for (const p of novaLista) {
      const gm = Number(p.gols_m_edit), gv = Number(p.gols_v_edit);
      const rowM = copiaTabela.find((r) => r.clube_id === p.mandante_id);
      const rowV = copiaTabela.find((r) => r.clube_id === p.visitante_id);
      if (rowM && rowV) {
        rowM.jogos += 1; rowV.jogos += 1; rowM.gols_pro += gm; rowM.gols_contra += gv; rowV.gols_pro += gv; rowV.gols_contra += gm;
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
    const novaTabela = [...tabelaPrevia];
    const proximaData = dataAtual < 54 ? dataAtual + 1 : dataAtual;
    const partidasSalvas = [...partidas];

    setTabela(novaTabela);
    setTabelaPrevia(null);
    if (dataAtual < 54) setDataAtual(proximaData);

    const updatesPartidas = partidasSalvas.map((p) => ({
      id: p.id, edicao_id: p.edicao_id, data_calendario: p.data_calendario, semestre: p.semestre,
      rodada_fase: p.rodada_fase, mandante_id: p.mandante_id, visitante_id: p.visitante_id,
      gols_mandante: Number(p.gols_m_edit), gols_visitante: Number(p.gols_v_edit), status: "CONFIRMADA",
      excel_mandante_id: p.excel_mandante_id || null, excel_visitante_id: p.excel_visitante_id || null,
    }));
    const updatesClassif = novaTabela.map((r) => ({
      id: r.id, edicao_id: r.edicao_id, clube_id: r.clube_id, grupo: r.grupo,
      pontos: r.pontos, jogos: r.jogos, vitorias: r.vitorias, empates: r.empates,
      derrotas: r.derrotas, gols_pro: r.gols_pro, gols_contra: r.gols_contra, posicao_anterior: r.pos_antes,
    }));

    Promise.all([supabase.from("partidas").upsert(updatesPartidas), supabase.from("classificacoes").upsert(updatesClassif)]);
  }

  function corPosicao(pos: number, total: number, grupo: string) {
    if (compSelecionada.includes("Série A") || compSelecionada.includes("Série B")) {
      if (pos <= 8) return "bg-[#0055cc] text-white font-bold";
      if (pos === 18) return "bg-[#d97706] text-white font-bold";
      if (pos >= 19) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Campeonato Brasileiro - Série C") {
      return pos <= 4 ? "bg-[#0055cc] text-white font-bold" : "bg-[#d97706] text-white font-bold";
    }
        if (compSelecionada.startsWith("Liga Nacional - ")) {
      if (pos === 1) return "bg-[#0055cc] text-white font-bold"; // Apenas o Campeão vai direto à Champions
      if (pos >= 15) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
 {
      if (pos === 1) return "bg-[#0055cc] text-white font-bold";
      if (pos === 2) return "bg-[#0d9488] text-white font-bold";
      if (pos >= 15) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada.startsWith("2ª Divisão - ")) {
      return pos <= 2 ? "bg-[#0055cc] text-white font-bold" : "bg-[#002244]";
    }
    if (compSelecionada === "Campeonato São Paulo") {
      if (pos === 1) return "bg-[#0055cc] text-white font-bold";
      if (pos >= 15) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Campeonato Rio de Janeiro") {
      if (grupo !== "Classificação Geral (11j)" && pos === 1) return "bg-[#0055cc] text-white font-bold";
      if (grupo === "Classificação Geral (11j)" && pos === 12) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Campeonato Minas Gerais") {
      if (pos <= 4) return "bg-[#0055cc] text-white font-bold";
      if (pos >= 11) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada.startsWith("Campeonato ")) {
      const rebaixaDois = ["Acre", "Tocantins", "Amapá"].some((uf) => compSelecionada.includes(uf));
      if (pos <= 2) return "bg-[#0055cc] text-white font-bold";
      if (rebaixaDois ? pos >= 7 : pos === 8) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Copa Libertadores") {
      if (pos <= 2) return "bg-[#0055cc] text-white font-bold";
      if (pos === 3) return "bg-[#0d9488] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Copa Mercosul") return pos === 1 ? "bg-[#0055cc] text-white font-bold" : "bg-[#002244]";
    return pos <= 2 ? "bg-[#0055cc] text-white font-bold" : "bg-[#002244]";
  }

  const listaExibida = tabelaPrevia || tabela;
  const gruposUnicos = Array.from(new Set(listaExibida.map((r) => r.grupo)));
  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-2 flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap gap-2 items-center">
          <button onClick={() => { setBlocoAtivo("BRASIL"); setCompSelecionada("Campeonato São Paulo"); }} className={`elifoot-btn ${blocoAtivo === "BRASIL" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}>🇧🇷 Brasil</button>
          <button onClick={() => { setBlocoAtivo("CONTINENTE"); setCompSelecionada("Copa Libertadores"); }} className={`elifoot-btn ${blocoAtivo === "CONTINENTE" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}>🌎 Continentes</button>
          <button onClick={() => { setBlocoAtivo("ESTRANGEIRO"); setCompSelecionada(`Liga Nacional - ${paisSelecionado}`); }} className={`elifoot-btn ${blocoAtivo === "ESTRANGEIRO" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}>🌐 Ligas Estrangeiras</button>
          <button onClick={inicializar2000} disabled={processando} className="elifoot-btn">
            {processando ? "Gerando..." : "⚡ Recriar Calendário 2000"}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => setDataAtual(Math.max(1, dataAtual - 1))} className="elifoot-btn">◀ Data Ant.</button>
          <span className="bg-[#001a33] border border-[#ffd700] px-3 py-1 font-bold text-[#ffd700]">
            DATA {dataAtual} / 54 ({dataAtual <= 27 ? "1º Sem" : "2º Sem"})
          </span>
          <button onClick={() => setDataAtual(Math.min(54, dataAtual + 1))} className="elifoot-btn">Próx. Data ▶</button>
        </div>
      </div>

      <div className="elifoot-box p-2 flex flex-wrap gap-2 items-center">
        {blocoAtivo === "BRASIL" && (
          <>
            <select value={compSelecionada.startsWith("Campeonato ") && !compSelecionada.includes("Brasileiro") ? compSelecionada : ""} onChange={(e) => e.target.value && setCompSelecionada(e.target.value)} className="bg-white text-black font-bold px-2 py-1">
              <option value="">-- Estaduais (27) --</option>
              {estaduaisLista.map((est) => <option key={est} value={est}>{est}</option>)}
            </select>
            <button onClick={() => setCompSelecionada("Copa do Brasil")} className="elifoot-btn">Copa do Brasil</button>
            <button onClick={() => setCompSelecionada("Campeonato Brasileiro - Série A")} className="elifoot-btn">Série A</button>
            <button onClick={() => setCompSelecionada("Campeonato Brasileiro - Série B")} className="elifoot-btn">Série B</button>
            <button onClick={() => setCompSelecionada("Campeonato Brasileiro - Série C")} className="elifoot-btn">Série C</button>
          </>
        )}
        {blocoAtivo === "CONTINENTE" && (
          <>
            <button onClick={() => setCompSelecionada("Copa Libertadores")} className="elifoot-btn">🏆 Libertadores</button>
            <button onClick={() => setCompSelecionada("Copa Mercosul")} className="elifoot-btn">🏆 Mercosul</button>
            <button onClick={() => setCompSelecionada("Liga dos Campeões da Europa")} className="elifoot-btn">🏆 Liga dos Campeões</button>
            <button onClick={() => setCompSelecionada("Copa da UEFA")} className="elifoot-btn">🏆 Copa da UEFA</button>
            <button onClick={() => setCompSelecionada("Copa Intertoto")} className="elifoot-btn">🏆 Copa Intertoto</button>
          </>
        )}
        {blocoAtivo === "ESTRANGEIRO" && (
          <>
            <select value={paisSelecionado} onChange={(e) => { setPaisSelecionado(e.target.value); setCompSelecionada(`Liga Nacional - ${e.target.value}`); }} className="bg-white text-black font-bold px-2 py-1">
              {PAISES_DETALHADOS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <button onClick={() => setCompSelecionada(`Liga Nacional - ${paisSelecionado}`)} className="elifoot-btn">1ª Divisão</button>
            <button onClick={() => setCompSelecionada(`2ª Divisão - ${paisSelecionado}`)} className="elifoot-btn">2ª Divisão</button>
            <button onClick={() => setCompSelecionada(`Copa Nacional - ${paisSelecionado}`)} className="elifoot-btn">Copa Nacional</button>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 elifoot-box p-3 space-y-2">
          <div className="flex justify-between items-center border-b border-[#5c9ead] pb-1">
            <h2 className="text-[#ffd700] font-bold">JOGOS — DATA {dataAtual}</h2>
            <div className="flex gap-1">
              <button onClick={calcularPreviaRodada} disabled={processando || partidas.length === 0} className="elifoot-btn">Calcular Prévia</button>
              <button onClick={confirmarRodada} disabled={!tabelaPrevia} className="elifoot-btn">Confirmar</button>
            </div>
          </div>

          {partidas.length === 0 ? (
            <p className="text-gray-300 py-4">Nenhum jogo desta competição nesta data.</p>
          ) : (
            <div className="space-y-2">
              {partidas.map((p, idx) => (
                <div key={p.id} className="bg-[#001a33] p-2 border border-[#004488] space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <a href={`/clubes/${p.mandante_id}`} className="font-bold text-right flex-1 hover:text-[#ffd700] underline">{p.mandante?.nome}</a>
                    <input type="number" value={p.gols_m_edit} onChange={(e) => { const l = [...partidas]; l[idx].gols_m_edit = e.target.value; setPartidas(l); }} className="bg-white text-black font-bold w-10 text-center py-0.5" />
                    <span className="text-[#ffd700] font-bold">x</span>
                    <input type="number" value={p.gols_v_edit} onChange={(e) => { const l = [...partidas]; l[idx].gols_v_edit = e.target.value; setPartidas(l); }} className="bg-white text-black font-bold w-10 text-center py-0.5" />
                    <a href={`/clubes/${p.visitante_id}`} className="font-bold text-left flex-1 hover:text-[#ffd700] underline">{p.visitante?.nome}</a>
                  </div>
                  <div className="flex justify-between items-center pt-1 border-t border-[#003366] text-[10px]">
                    <div className="flex gap-1">
                      <button onClick={() => abrirTrocaCarta(p.mandante_id)} className="bg-[#004d00] px-1.5 py-0.5 text-[#90ee90]">🃏 Carta {p.mandante?.nome.slice(0, 3)}</button>
                      <button onClick={() => abrirTrocaCarta(p.visitante_id)} className="bg-[#004d00] px-1.5 py-0.5 text-[#90ee90]">🃏 Carta {p.visitante?.nome.slice(0, 3)}</button>
                    </div>
                    <a href={`/sumula/${p.id}`} className="bg-[#ffd700] text-black font-bold px-2 py-0.5">📋 Súmula</a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="lg:col-span-7 elifoot-box p-3 space-y-3">
          <h2 className="text-[#ffd700] font-bold uppercase border-b border-[#5c9ead] pb-1">
            {compSelecionada} {tabelaPrevia ? "(PRÉVIA)" : ""}
          </h2>

          {gruposUnicos.map((nomeGrupo) => {
            const rowsGrupo = listaExibida.filter((r) => r.grupo === nomeGrupo);
            return (
              <div key={nomeGrupo} className="space-y-1">
                {nomeGrupo !== "UNICO" && <h3 className="text-[#90ee90] font-bold">{nomeGrupo}</h3>}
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
                    {rowsGrupo.map((r, idx) => {
                      const pos = idx + 1;
                      const diff = (r.pos_antes || r.posicao_anterior || pos) - pos;
                      return (
                        <tr key={r.id} className="border-b border-[#004488] hover:bg-[#004488]">
                          <td className={`p-1 text-center w-8 ${corPosicao(pos, rowsGrupo.length, nomeGrupo)}`}>{pos}º</td>
                          <td className="p-1 text-center font-bold">
                            {diff > 0 && <span className="text-[#90ee90]">▲+{diff}</span>}
                            {diff < 0 && <span className="text-[#ff4444]">▼{diff}</span>}
                            {diff === 0 && <span className="text-gray-400">=</span>}
                          </td>
                          <td className="p-1 font-bold">
                            <a href={`/clubes/${r.clube_id}`} className="hover:text-[#ffd700] underline">{r.clubes?.nome}</a>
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
            );
          })}
        </div>
      </div>
    </div>
  );
}
