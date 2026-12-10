"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

export default function BancoAtletasPage() {
  const [atletas, setAtletas] = useState<any[]>([]);
  const [busca, setBusca] = useState("");
  const [filtroPos, setFiltroPos] = useState("TODAS");
  const [anoAtual] = useState(2000);
  const [semestreAtual] = useState(1);

  const [nome, setNome] = useState("");
  const [anoNasc, setAnoNasc] = useState(1980);
  const [nacionalidade, setNacionalidade] = useState("BRA");
  const [posPrincipal, setPosPrincipal] = useState("MC");
  const [posDetalhada, setPosDetalhada] = useState("M C");

  useEffect(() => {
    carregarAtletas();
  }, [anoAtual, semestreAtual]);

  async function carregarAtletas() {
    const { data } = await supabase
      .from("atletas")
      .select(`
        *,
        carreiras_semestrais (ano, semestre, numero_camisa, clubes (nome)),
        paralelos_70 (nome_paralelo_70, ano, semestre)
      `)
      .order("nome", { ascending: true });

    if (data) setAtletas(data);
  }

  async function cadastrarAtleta(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;

    const { data: existentes } = await supabase
      .from("atletas")
      .select("id, nome, ano_nascimento")
      .ilike("nome", nome.trim())
      .eq("ano_nascimento", anoNasc);

    if (existentes && existentes.length > 0) {
      const confirmar = window.confirm(
        `⚠️ ALERTA DE DUPLICIDADE: Já existe "${existentes[0].nome}" (Nasc: ${existentes[0].ano_nascimento}) cadastrado. Deseja cadastrar mesmo assim?`
      );
      if (!confirmar) return;
    }

    const { error } = await supabase.from("atletas").insert({
      nome: nome.trim(),
      ano_nascimento: anoNasc,
      nacionalidade: nacionalidade.toUpperCase(),
      posicao_principal: posPrincipal,
      posicoes_detalhadas: { texto: posDetalhada },
    });

    if (!error) {
      setNome("");
      carregarAtletas();
      alert("Atleta cadastrado com sucesso!");
    }
  }

  function bandeira(sigla: string) {
    if (!sigla || sigla === "BRA") return "";
    const mapa: Record<string, string> = {
      ARG: "🇦🇷", PAR: "🇵🇾", URU: "🇺🇾", COL: "🇨🇴", CHI: "🇨🇱",
      POR: "🇵🇹", ESP: "🇪🇸", ITA: "🇮🇹", FRA: "🇫🇷", GER: "🇩🇪",
      ENG: "🏴󠁧󠁢󠁥󠁮󠁧󠁿", NED: "🇳🇱", JPN: "🇯🇵",
    };
    return ` ${mapa[sigla] || `(${sigla})`}`;
  }

  const filtrados = atletas.filter((a) => {
    const matchNome = a.nome.toLowerCase().includes(busca.toLowerCase());
    const matchPos = filtroPos === "TODAS" || a.posicao_principal === filtroPos;
    return matchNome && matchPos;
  });

  return (
    <div className="space-y-3">
      <form onSubmit={cadastrarAtleta} className="elifoot-box p-3 space-y-2">
        <h2 className="text-[#ffd700] font-bold border-b border-[#5c9ead] pb-1">
          ➕ CADASTRAR NOVO ATLETA
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-6 gap-2 text-xs">
          <input
            type="text"
            placeholder="Nome do Atleta"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            className="bg-white text-black px-2 py-1 font-bold md:col-span-2"
            required
          />
          <input
            type="number"
            placeholder="Ano Nasc."
            value={anoNasc}
            onChange={(e) => setAnoNasc(Number(e.target.value))}
            className="bg-white text-black px-2 py-1"
            required
          />
          <input
            type="text"
            placeholder="País (BRA, ARG...)"
            value={nacionalidade}
            onChange={(e) => setNacionalidade(e.target.value)}
            className="bg-white text-black px-2 py-1 uppercase"
            maxLength={3}
          />
          <select
            value={posPrincipal}
            onChange={(e) => {
              const p = e.target.value;
              setPosPrincipal(p);
              if (p === "G") setPosDetalhada("GK (C)");
              if (p === "A") setPosDetalhada("PL (C)");
            }}
            className="bg-white text-black px-2 py-1 font-bold"
          >
            <option value="G">G - Goleiro</option>
            <option value="LD">LD - Lat. Direito</option>
            <option value="Z">Z - Zagueiro</option>
            <option value="LE">LE - Lat. Esquerdo</option>
            <option value="V">V - Volante</option>
            <option value="MC">MC - Meia Central</option>
            <option value="M">M - Meia</option>
            <option value="A">A - Atacante</option>
          </select>
          <input
            type="text"
            placeholder="Detalhada (ex: D/M D)"
            value={posDetalhada}
            disabled={posPrincipal === "G" || posPrincipal === "A"}
            onChange={(e) => setPosDetalhada(e.target.value)}
            className="bg-white text-black px-2 py-1 disabled:bg-gray-300"
          />
        </div>
        <button type="submit" className="elifoot-btn text-xs">
          Salvar Atleta
        </button>
      </form>

      <div className="elifoot-box p-3 space-y-2">
        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#5c9ead] pb-2">
          <h2 className="text-[#ffd700] font-bold">
            📋 BANCO GERAL DE ATLETAS ({filtrados.length})
          </h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <input
              type="text"
              placeholder="Buscar atleta..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="bg-white text-black px-2 py-1"
            />
            <select
              value={filtroPos}
              onChange={(e) => setFiltroPos(e.target.value)}
              className="bg-white text-black px-2 py-1"
            >
              <option value="TODAS">Todas Posições</option>
              <option value="G">G</option>
              <option value="LD">LD</option>
              <option value="Z">Z</option>
              <option value="LE">LE</option>
              <option value="V">V</option>
              <option value="MC">MC</option>
              <option value="M">M</option>
              <option value="A">A</option>
            </select>
          </div>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#001a33] text-[#ffd700]">
              <th className="p-1.5">Pos</th>
              <th className="p-1.5">Atleta</th>
              <th className="p-1.5 text-center">Idade ({anoAtual}-S{semestreAtual})</th>
              <th className="p-1.5">Clube Atual</th>
              <th className="p-1.5">Paralelo (70s)</th>
              <th className="p-1.5">Detalhada</th>
              <th className="p-1.5 text-center">País</th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((a) => {
              const idade = semestreAtual === 1 ? anoAtual - a.ano_nascimento - 1 : anoAtual - a.ano_nascimento;
              const passagem = a.carreiras_semestrais?.find(
                (c: any) => c.ano === anoAtual && c.semestre === semestreAtual
              );
              const paralelo = a.paralelos_70?.find(
                (p: any) => p.ano === anoAtual && p.semestre === semestreAtual
              );

              return (
                <tr key={a.id} className="border-b border-[#004488] hover:bg-[#004488]">
                  <td className="p-1.5 font-bold text-[#ffd700]">{a.posicao_principal}</td>
                  <td className="p-1.5 font-bold">
                    {a.nome}{bandeira(a.nacionalidade)}
                  </td>
                  <td className="p-1.5 text-center">{idade} anos</td>
                  <td className="p-1.5">
                    {passagem?.clubes?.nome || <span className="text-gray-400 italic">[Sem Clube]</span>}
                  </td>
                  <td className="p-1.5 text-[#3399ff] font-bold">
                    {paralelo?.nome_paralelo_70 || "-"}
                  </td>
                  <td className="p-1.5 text-gray-300">{a.posicoes_detalhadas?.texto || "-"}</td>
                  <td className="p-1.5 text-center">{a.nacionalidade}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
