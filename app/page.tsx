"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Clube = {
  id: number;
  nome: string;
  sigla: string;
  forca_atual: number;
  ranking_nacional: number;
  regioes?: { sigla: string };
};

export default function Home() {
  const [blocoAtivo, setBlocoAtivo] = useState<"BRASIL" | "CONTINENTAL" | "ESTRANGEIRO">("BRASIL");
  const [subBrasil, setSubBrasil] = useState<"SERIE_A" | "SERIE_B" | "SERIE_C" | "ESTADUAIS" | "COPA_BR">("SERIE_A");
  const [clubes, setClubes] = useState<Clube[]>([]);
  const [clubeSelecionado, setClubeSelecionado] = useState<Clube | null>(null);
  const [novaForca, setNovaForca] = useState<number>(50);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    carregarClubes();
  }, [subBrasil]);

  async function carregarClubes() {
    setCarregando(true);
    let minRank = 1;
    let maxRank = 20;
    if (subBrasil === "SERIE_B") { minRank = 21; maxRank = 40; }
    if (subBrasil === "SERIE_C") { minRank = 41; maxRank = 72; }

    const { data, error } = await supabase
      .from("clubes")
      .select("id, nome, sigla, forca_atual, ranking_nacional, regioes(sigla)")
      .gte("ranking_nacional", minRank)
      .lte("ranking_nacional", maxRank)
      .order("ranking_nacional", { ascending: true });

    if (!error && data) {
      setClubes(data as any);
    }
    setCarregando(false);
  }

  async function salvarForca() {
    if (!clubeSelecionado) return;
    await supabase
      .from("clubes")
      .update({ forca_atual: novaForca })
      .eq("id", clubeSelecionado.id);

    setClubeSelecionado({ ...clubeSelecionado, forca_atual: novaForca });
    carregarClubes();
    alert(`Força de ${clubeSelecionado.nome} atualizada para ${novaForca}!`);
  }

  return (
    <div className="space-y-3">
      <div className="elifoot-box p-2 flex flex-wrap gap-2 items-center">
        <span className="text-[#ffd700] font-bold mr-2">BLOCO:</span>
        <button
          onClick={() => setBlocoAtivo("BRASIL")}
          className={`elifoot-btn ${blocoAtivo === "BRASIL" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}
        >
          🇧🇷 Brasil
        </button>
        <button
          onClick={() => setBlocoAtivo("CONTINENTAL")}
          className={`elifoot-btn ${blocoAtivo === "CONTINENTAL" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}
        >
          🌎 Continentes (Liberta / Mercosul / Champions)
        </button>
        <button
          onClick={() => setBlocoAtivo("ESTRANGEIRO")}
          className={`elifoot-btn ${blocoAtivo === "ESTRANGEIRO" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}
        >
          🌐 Ligas Estrangeiras
        </button>
      </div>

      {blocoAtivo === "BRASIL" && (
        <div className="elifoot-box p-2 flex flex-wrap gap-2">
          <button onClick={() => setSubBrasil("SERIE_A")} className="elifoot-btn text-xs">Brasileiro Série A</button>
          <button onClick={() => setSubBrasil("SERIE_B")} className="elifoot-btn text-xs">Brasileiro Série B</button>
          <button onClick={() => setSubBrasil("SERIE_C")} className="elifoot-btn text-xs">Brasileiro Série C</button>
          <button onClick={() => setSubBrasil("ESTADUAIS")} className="elifoot-btn text-xs">Estaduais (27)</button>
          <button onClick={() => setSubBrasil("COPA_BR")} className="elifoot-btn text-xs">Copa do Brasil</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 elifoot-box p-3">
          <div className="flex justify-between items-center mb-2 border-b border-[#5c9ead] pb-1">
            <h2 className="text-[#ffd700] font-bold uppercase">
              Classificação — {subBrasil.replace("_", " ")} (2000)
            </h2>
            <span className="text-xs text-[#90ee90]">Data 01 / 54</span>
          </div>

          {carregando ? (
            <p className="text-[#ffd700] py-4">Carregando clubes do banco de dados...</p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#001a33] text-[#ffd700]">
                  <th className="p-1.5">Pos</th>
                  <th className="p-1.5">Var</th>
                  <th className="p-1.5">Clube (clique p/ abrir)</th>
                  <th className="p-1.5 text-center">UF</th>
                  <th className="p-1.5 text-center">Força</th>
                  <th className="p-1.5 text-center">PG</th>
                  <th className="p-1.5 text-center">J</th>
                  <th className="p-1.5 text-center">V</th>
                  <th className="p-1.5 text-center">SG</th>
                </tr>
              </thead>
              <tbody>
                {clubes.map((clube, idx) => {
                  const pos = idx + 1;
                  const isClassificado = pos <= 8;
                  const isRebaixado = (subBrasil === "SERIE_A" && pos >= 19) || (subBrasil === "SERIE_B" && pos >= 19);

                  let posCor = "bg-[#002244] text-white";
                  if (isClassificado) posCor = "bg-[#0055cc] text-white font-bold";
                  if (isRebaixado) posCor = "bg-[#cc0000] text-white font-bold";

                  return (
                    <tr
                      key={clube.id}
                      className="border-b border-[#004488] hover:bg-[#004488] transition-colors"
                    >
                      <td className={`p-1.5 text-center w-8 ${posCor}`}>{pos}º</td>
                      <td className="p-1.5 text-center text-gray-300">=</td>
                      <td className="p-1.5 font-bold">
                        <button
                          onClick={() => {
                            setClubeSelecionado(clube);
                            setNovaForca(clube.forca_atual);
                          }}
                          className="text-left hover:text-[#ffd700] underline"
                        >
                          {clube.nome}
                        </button>
                      </td>
                      <td className="p-1.5 text-center text-gray-300">{clube.regioes?.sigla}</td>
                      <td className="p-1.5 text-center text-[#90ee90] font-mono">{clube.forca_atual}</td>
                      <td className="p-1.5 text-center font-bold text-[#ffd700]">0</td>
                      <td className="p-1.5 text-center">0</td>
                      <td className="p-1.5 text-center">0</td>
                      <td className="p-1.5 text-center">0</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="elifoot-box p-3 space-y-3">
          <h3 className="text-[#ffd700] font-bold border-b border-[#5c9ead] pb-1">
            FICHA RÁPIDA DO CLUBE
          </h3>
          {clubeSelecionado ? (
            <div className="space-y-3 text-xs">
              <div>
                <p className="text-base font-bold text-[#ffd700]">{clubeSelecionado.nome}</p>
                <p className="text-gray-300">Ranking Nacional: #{clubeSelecionado.ranking_nacional}</p>
              </div>

              <div className="bg-[#001a33] p-2 border border-[#5c9ead] space-y-2">
                <label className="block text-[#ffd700] font-bold">
                  Força Atual do Clube (1 a 100):
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={novaForca}
                    onChange={(e) => setNovaForca(Number(e.target.value))}
                    className="bg-white text-black font-bold px-2 py-1 w-20"
                  />
                  <button onClick={salvarForca} className="elifoot-btn">
                    Salvar Força
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <p className="text-[#90ee90] font-bold mb-1">Elenco (2000 - 1º Semestre):</p>
                <p className="text-gray-300 italic">
                  Nenhum atleta vinculado ainda. Use o menu &quot;Banco de Atletas&quot; para cadastrar ou puxar do oGol.
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs text-gray-300">
              Clique no nome de qualquer clube na tabela ao lado para abrir a ficha, editar a força ou consultar o elenco por semestre.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
