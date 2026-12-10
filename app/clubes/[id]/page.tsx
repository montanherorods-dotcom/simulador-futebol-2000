"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";

const ORDEM_POS: Record<string, number> = { G: 1, LD: 2, Z: 3, LE: 4, V: 5, MC: 6, M: 7, A: 8 };

export default function FichaClubePage() {
  const params = useParams();
  const clubeId = Number(params.id);

  const [clube, setClube] = useState<any>(null);
  const [novaForca, setNovaForca] = useState(50);
  const [anoFiltro, setAnoFiltro] = useState(2000);
  const [semFiltro, setSemFiltro] = useState(1);
  const [elenco, setElenco] = useState<any[]>([]);
  const [idolos, setIdolos] = useState<any[]>([]);
  const [titulos, setTitulos] = useState<any[]>([]);

  useEffect(() => {
    if (clubeId) carregarClube();
  }, [clubeId, anoFiltro, semFiltro]);

  async function carregarClube() {
    const { data: c } = await supabase.from("clubes").select("*, regioes(nome, sigla)").eq("id", clubeId).single();
    if (c) { setClube(c); setNovaForca(c.forca_atual); }

    // Elenco do Ano/Semestre selecionado
    const { data: carr } = await supabase
      .from("carreiras_semestrais")
      .select("*, atletas(*)")
      .eq("clube_id", clubeId)
      .eq("ano", anoFiltro)
      .eq("semestre", semFiltro);

    const lista = (carr || [])
      .map((item: any) => ({ ...item.atletas, camisa: item.numero_camisa, jogos_sem: item.jogos, gols_sem: item.gols }))
      .sort((a: any, b: any) => (ORDEM_POS[a.posicao_principal] || 9) - (ORDEM_POS[b.posicao_principal] || 9));
    setElenco(lista);

    // Títulos conquistados
    const { data: tits } = await supabase
      .from("classificacoes")
      .select("edicoes_competicao(ano, competicoes(nome))")
      .eq("clube_id", clubeId)
      .eq("fase_alcancada", "CAMPEAO");
    if (tits) setTitulos(tits);

    // Compilado histórico de jogos/gols no clube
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

  if (!clube) return <p className="text-[#ffd700] p-4">Carregando clube...</p>;

  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-3 flex flex-wrap justify-between items-center gap-2">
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

      {/* NAVEGADOR DE ELENCOS POR ANO/SEMESTRE */}
      <div className="elifoot-box p-3 space-y-2">
        <div className="flex justify-between items-center border-b border-[#5c9ead] pb-1">
          <h2 className="text-[#ffd700] font-bold">ELENCO POR TEMPORADA</h2>
          <div className="flex gap-2">
            <input type="number" value={anoFiltro} onChange={(e) => setAnoFiltro(Number(e.target.value))} className="bg-white text-black w-20 px-2 py-0.5 font-bold" />
            <select value={semFiltro} onChange={(e) => setSemFiltro(Number(e.target.value))} className="bg-white text-black px-2 py-0.5 font-bold">
              <option value={1}>1º Semestre</option>
              <option value={2}>2º Semestre</option>
            </select>
          </div>
        </div>
        <table className="w-full text-left border-collapse">
          <thead><tr className="bg-[#001a33] text-[#ffd700]"><th className="p-1">Pos</th><th className="p-1">#</th><th className="p-1">Atleta</th><th className="p-1">Idade</th><th className="p-1">J (Sem)</th><th className="p-1">G (Sem)</th></tr></thead>
          <tbody>
            {elenco.map((a) => (
              <tr key={a.id} className="border-b border-[#004488]">
                <td className="p-1 font-bold text-[#ffd700]">{a.posicao_principal}</td>
                <td className="p-1">{a.camisa || "-"}</td>
                <td className="p-1 font-bold"><a href={`/atletas/${a.id}`} className="underline hover:text-[#ffd700]">{a.nome} {a.nacionalidade !== "BRA" ? `(${a.nacionalidade})` : ""}</a></td>
                <td className="p-1">{semFiltro === 1 ? anoFiltro - a.ano_nascimento - 1 : anoFiltro - a.ano_nascimento}</td>
                <td className="p-1">{a.jogos_sem}</td>
                <td className="p-1">{a.gols_sem}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* GALERIA DE TÍTULOS E ÍDOLOS */}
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
