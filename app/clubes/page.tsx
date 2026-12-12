"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

export default function ListaClubesPage() {
  const [clubes, setClubes] = useState<any[]>([]);
  const [busca, setBusca] = useState("");
  const [paisFiltro, setPaisFiltro] = useState("TODOS");

  useEffect(() => {
    supabase
      .from("clubes")
      .select("id, nome, sigla, forca_atual, ranking_nacional, regioes(nome, sigla)")
      .order("ranking_nacional", { ascending: true, nullsFirst: false })
      .order("nome")
      .then(({ data }) => {
        if (data) setClubes(data);
      });
  }, []);

  const paises = Array.from(new Set(clubes.map((c) => c.regioes?.nome).filter(Boolean))).sort();

  const filtrados = clubes.filter((c) => {
    const matchNome = c.nome.toLowerCase().includes(busca.toLowerCase());
    const matchPais = paisFiltro === "TODOS" || c.regioes?.nome === paisFiltro;
    return matchNome && matchPais;
  });

  return (
    <div className="elifoot-box p-3 space-y-3 text-xs">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#5c9ead] pb-2">
        <h1 className="text-sm font-bold text-[#ffd700]">🏟️ CLUBES ({filtrados.length})</h1>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Buscar clube (ex: Santos, São Caetano...)"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="bg-white text-black px-2 py-1 font-bold w-56"
          />
          <select value={paisFiltro} onChange={(e) => setPaisFiltro(e.target.value)} className="bg-white text-black px-2 py-1 font-bold">
            <option value="TODOS">Todos os Países/Estados</option>
            {paises.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
        {filtrados.map((c) => (
          <a
            key={c.id}
            href={`/clubes/${c.id}`}
            className="bg-[#001a33] hover:bg-[#003366] border border-[#004488] p-2 flex justify-between items-center"
          >
            <div>
              <div className="font-bold text-[#ffd700]">{c.nome}</div>
              <div className="text-[10px] text-gray-300">{c.regioes?.nome} • Rank #{c.ranking_nacional || "-"}</div>
            </div>
            <span className="bg-[#004d00] text-[#90ee90] px-1.5 py-0.5 font-bold">F:{c.forca_atual}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
