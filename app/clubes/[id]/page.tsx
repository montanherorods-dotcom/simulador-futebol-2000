"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";

const ORDEM_POS: Record<string, number> = { G: 1, LD: 2, Z: 3, LE: 4, V: 5, MC: 6, M: 7, A: 8 };

export default function FichaClubePage() {
  const params = useParams();
  const clubeId = Number(params.id);

  const [clube, setClube] = useState<any>(null);
  const [todosClubes, setTodosClubes] = useState<any[]>([]);
  const [clubeDestinoId, setClubeDestinoId] = useState<number>(0);
  const [anoCorteMigracao, setAnoCorteMigracao] = useState<number>(2000);
  const [novaForca, setNovaForca] = useState(50);
  const [anoFiltro, setAnoFiltro] = useState(2000);
  const [semFiltro, setSemFiltro] = useState(1);
    const [elenco, setElenco] = useState<any[]>([]);
  const [buscaElenco, setBuscaElenco] = useState("");
  const [posElencoFiltro, setPosElencoFiltro] = useState("TODAS");
  const [ordemElenco, setOrdemElenco] = useState<{ campo: string; asc: boolean }>({ campo: "POS", asc: true });
  const [idolos, setIdolos] = useState<any[]>([]);
  const [titulos, setTitulos] = useState<any[]>([]);

  function ordenarElencoLista(lista: any[], crit = ordemElenco) {
    return [...lista].sort((a, b) => {
      let res = 0;
      if (crit.campo === "POS") res = (ORDEM_POS[a.posicao_principal] || 9) - (ORDEM_POS[b.posicao_principal] || 9);
      else if (crit.campo === "CAMISA") res = (a.camisa || 999) - (b.camisa || 999);
      else if (crit.campo === "NOME") res = (a.nome_paralelo || a.nome || "").localeCompare(b.nome_paralelo || b.nome || "");
      else if (crit.campo === "IDADE") res = (b.ano_nascimento || 0) - (a.ano_nascimento || 0);
      else if (crit.campo === "JOGOS") res = (b.jogos_sem || 0) - (a.jogos_sem || 0);
      else if (crit.campo === "GOLS") res = (b.gols_sem || 0) - (a.gols_sem || 0);
      return crit.asc ? res : -res;
    });
  }

  function clicarOrdemElenco(campo: string) {
    const novo = { campo, asc: ordemElenco.campo === campo ? !ordemElenco.asc : campo === "POS" || campo === "NOME" || campo === "CAMISA" };
    setOrdemElenco(novo);
    setElenco(ordenarElencoLista(elenco, novo));
  }

  useEffect(() => {
    supabase.from("clubes").select("id, nome").order("nome").then(({ data }) => {
      if (data) setTodosClubes(data);
    });
  }, []);

  useEffect(() => {
    if (clubeId) carregarClube();
  }, [clubeId, anoFiltro, semFiltro]);

  async function carregarClube() {
    const { data: c } = await supabase.from("clubes").select("*, regioes(nome, sigla)").eq("id", clubeId).single();
    if (c) { setClube(c); setNovaForca(c.forca_atual); }

    const [{ data: carr }, { data: pars }] = await Promise.all([
      supabase.from("carreiras_semestrais").select("*, atletas(*)").eq("clube_id", clubeId).eq("ano", anoFiltro).eq("semestre", semFiltro),
      supabase.from("paralelos_70").select("atleta_id, nome_paralelo_70").eq("clube_id", clubeId).eq("ano", anoFiltro).eq("semestre", semFiltro),
    ]);

    const mapaPar = new Map((pars || []).map((p: any) => [p.atleta_id, p.nome_paralelo_70]));
    const lista = (carr || [])
      .map((item: any) => ({
        ...item.atletas,
        camisa: item.numero_camisa,
        jogos_sem: item.jogos,
        gols_sem: item.gols,
        nome_paralelo: mapaPar.get(item.atletas?.id) || null,
      }))
      .sort((a: any, b: any) => (ORDEM_POS[a.posicao_principal] || 9) - (ORDEM_POS[b.posicao_principal] || 9));
    setElenco(lista);

    const { data: tits } = await supabase
      .from("classificacoes")
      .select("edicoes_competicao(ano, competicoes(nome))")
      .eq("clube_id", clubeId)
      .eq("fase_alcancada", "CAMPEAO");
    if (tits) setTitulos(tits);

    const { data: esc } = await supabase
      .from("escalacoes_partida")
      .select("atleta_id, atletas(id, nome, posicao_principal)")
      .eq("clube_id", clubeId)
      .in("status_jogo", ["TITULAR", "RESERVA_ENTROU"]);

    const { data: gols } = await supabase
      .from("gols_partida")
      .select("atleta_id")
      .eq("clube_id", clubeId)
      .not("atleta_id", "is", null);

    const mapaIdolos: Record<number, any> = {};
    (esc || []).forEach((e: any) => {
      if (!mapaIdolos[e.atleta_id]) mapaIdolos[e.atleta_id] = { ...e.atletas, jogos: 0, gols: 0 };
      mapaIdolos[e.atleta_id].jogos += 1;
    });
    (gols || []).forEach((g: any) => {
      if (mapaIdolos[g.atleta_id]) mapaIdolos[g.atleta_id].gols += 1;
    });
    setIdolos(Object.values(mapaIdolos).sort((a: any, b: any) => b.jogos - a.jogos));
  }
  async function salvarForca() {
    await supabase.from("clubes").update({ forca_atual: novaForca }).eq("id", clubeId);
    alert("Força atualizada!");
    carregarClube();
  }

  async function migrarHistoricoClube() {
    if (!clubeDestinoId || clubeDestinoId === clubeId) {
      return alert("Selecione um clube de destino diferente do atual!");
    }
    const dest = todosClubes.find((c) => c.id === clubeDestinoId);
    const ok = window.confirm(
      `⚠️ Confirmar migração APENAS dos elencos históricos de "${clube.nome}" para "${dest?.nome}" a partir de ${anoCorteMigracao}? (Os jogos não são alterados)`
    );
    if (!ok) return;

    await Promise.all([
      supabase.from("carreiras_semestrais").update({ clube_id: clubeDestinoId }).eq("clube_id", clubeId).gte("ano", anoCorteMigracao),
      supabase.from("paralelos_70").update({ clube_id: clubeDestinoId }).eq("clube_id", clubeId).gte("ano", anoCorteMigracao),
    ]);

    alert(`✅ Histórico de atletas a partir de ${anoCorteMigracao} migrado para ${dest?.nome}!`);
    carregarClube();
  }

  if (!clube) return <p className="text-[#ffd700] p-4">Carregando clube...</p>;

  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-3 space-y-2">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h1 className="text-lg font-bold text-[#ffd700]">{clube.nome} ({clube.regioes?.sigla})</h1>
            <p>Ranking Nacional: <b>#{clube.ranking_nacional}</b></p>
          </div>
          <div className="flex items-center gap-2 bg-[#001a33] p-2 border border-[#5c9ead]">
            <span className="font-bold text-[#ffd700]">Força (1-100):</span>
            <input type="number" min={1} max={100} value={novaForca} onChange={(e) => setNovaForca(Number(e.target.value))} className="bg-white text-black w-14 text-center font-bold py-0.5" />
            <button onClick={salvarForca} className="elifoot-btn">Salvar</button>
          </div>
        </div>

        <div className="bg-[#001a33] p-2 border border-[#004488] flex flex-wrap items-center gap-2">
          <span className="text-[#90ee90] font-bold">🔄 Substituir / Migrar Elenco Histórico para:</span>
          <select value={clubeDestinoId} onChange={(e) => setClubeDestinoId(Number(e.target.value))} className="bg-white text-black px-2 py-0.5 font-bold">
            <option value={0}>-- Selecione Clube Destino --</option>
            {todosClubes.filter((c) => c.id !== clubeId).map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </select>
          <span>a partir de:</span>
          <input type="number" value={anoCorteMigracao} onChange={(e) => setAnoCorteMigracao(Number(e.target.value))} className="bg-white text-black w-20 px-2 py-0.5 font-bold text-center" />
          <button type="button" onClick={migrarHistoricoClube} className="elifoot-btn">Migrar Elenco</button>
        </div>
      </div>

      <div className="elifoot-box p-3 space-y-2">
        <div className="flex justify-between items-center border-b border-[#5c9ead] pb-1">
          <h2 className="text-[#ffd700] font-bold">ELENCO POR TEMPORADA (🔴 Base 70s / 🔵 Paralelo)</h2>
                    <div className="flex flex-wrap gap-2">
            <input type="text" placeholder="Filtrar atleta..." value={buscaElenco} onChange={(e) => setBuscaElenco(e.target.value)} className="bg-white text-black px-2 py-0.5" />
            <select value={posElencoFiltro} onChange={(e) => setPosElencoFiltro(e.target.value)} className="bg-white text-black px-2 py-0.5 font-bold">
              <option value="TODAS">Todas Posições</option>
              {["G", "LD", "Z", "LE", "V", "MC", "M", "A"].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input type="number" value={anoFiltro} onChange={(e) => setAnoFiltro(Number(e.target.value))} className="bg-white text-black w-20 px-2 py-0.5 font-bold" />
            <select value={semFiltro} onChange={(e) => setSemFiltro(Number(e.target.value))} className="bg-white text-black px-2 py-0.5 font-bold">
              <option value={1}>1º Semestre</option>
              <option value={2}>2º Semestre</option>
            </select>
          </div>
        </div>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#001a33] text-[#ffd700]">
              <th onClick={() => clicarOrdemElenco("POS")} className="p-1 cursor-pointer hover:underline">Pos ⇅</th>
              <th onClick={() => clicarOrdemElenco("CAMISA")} className="p-1 cursor-pointer hover:underline"># ⇅</th>
              <th onClick={() => clicarOrdemElenco("NOME")} className="p-1 cursor-pointer hover:underline">Atleta ⇅</th>
              <th onClick={() => clicarOrdemElenco("IDADE")} className="p-1 cursor-pointer hover:underline">Idade ⇅</th>
              <th onClick={() => clicarOrdemElenco("JOGOS")} className="p-1 cursor-pointer hover:underline">J (Sem) ⇅</th>
              <th onClick={() => clicarOrdemElenco("GOLS")} className="p-1 cursor-pointer hover:underline">G (Sem) ⇅</th>
            </tr>
          </thead>
          <tbody>
            {elenco
              .filter((a) => (posElencoFiltro === "TODAS" || a.posicao_principal === posElencoFiltro) && (a.nome?.toLowerCase().includes(buscaElenco.toLowerCase()) || a.nome_paralelo?.toLowerCase().includes(buscaElenco.toLowerCase())))
              .map((a) => (
              <tr key={a.id} className="border-b border-[#004488]">
                <td className="p-1 font-bold text-[#ffd700]">{a.posicao_principal}</td>
                <td className="p-1">{a.camisa || "-"}</td>
                <td className="p-1 font-bold">
                  <a href={`/atletas/${a.id}`} className={`underline hover:text-[#ffd700] ${a.nome_paralelo ? "text-[#60a5fa]" : "text-[#f87171]"}`}>
                    {a.nome_paralelo ? `${a.nome_paralelo} (${a.nome})` : a.nome} {a.nacionalidade !== "BRA" ? `(${a.nacionalidade})` : ""}
                  </a>
                </td>
                <td className="p-1">{semFiltro === 1 ? anoFiltro - a.ano_nascimento - 1 : anoFiltro - a.ano_nascimento}</td>
                <td className="p-1">{a.jogos_sem}</td>
                <td className="p-1">{a.gols_sem}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="elifoot-box p-3">
          <h3 className="text-[#ffd700] font-bold border-b border-[#5c9ead] pb-1 mb-2">🏆 SALA DE TROFÉUS</h3>
          {titulos.length === 0 ? <p className="text-gray-300">Nenhum título registrado ainda.</p> : titulos.map((t, i) => (
            <div key={i} className="py-1 border-b border-[#004488]">🏅 {t.edicoes_competicao?.ano} — <b>{t.edicoes_competicao?.competicoes?.nome}</b></div>
          ))}
        </div>
        <div className="elifoot-box p-3">
          <h3 className="text-[#ffd700] font-bold border-b border-[#5c9ead] pb-1 mb-2">⭐ COMPILADO DE ÍDOLOS (MAIS JOGOS)</h3>
          {idolos.length === 0 ? <p className="text-gray-300">Nenhuma súmula confirmada ainda.</p> : idolos.slice(0, 15).map((id, i) => (
            <div key={id.id} className="flex justify-between py-1 border-b border-[#004488]">
              <span>{i + 1}. <a href={`/atletas/${id.id}`} className="underline font-bold">{id.nome}</a> ({id.posicao_principal})</span>
              <span className="text-[#90ee90] font-bold">{id.jogos} J • {id.gols} G</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
