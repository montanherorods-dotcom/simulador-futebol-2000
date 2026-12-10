"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

export default function TecnicosPage() {
  const [tecnicos, setTecnicos] = useState<any[]>([]);
  const [nome, setNome] = useState("");
  const [anoNasc, setAnoNasc] = useState(1955);
  const [paralelo, setParalelo] = useState("");

  useEffect(() => {
    carregar();
  }, []);

  async function carregar() {
    const { data } = await supabase
      .from("tecnicos")
      .select("*, passagens_tecnicos(motivo_saida, pontos_moral, clubes(nome))")
      .order("nome");
    if (data) setTecnicos(data);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    await supabase.from("tecnicos").insert({
      nome: nome.trim(),
      ano_nascimento: anoNasc,
      nome_paralelo_70: paralelo.trim() || null,
    });
    setNome("");
    setParalelo("");
    carregar();
  }

  return (
    <div className="space-y-3 text-xs">
      <form onSubmit={salvar} className="elifoot-box p-3 space-y-2">
        <h2 className="text-[#ffd700] font-bold border-b border-[#5c9ead] pb-1">
          👔 CADASTRAR TREINADOR
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <input
            type="text"
            placeholder="Nome do Técnico"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            className="bg-white text-black px-2 py-1 font-bold"
            required
          />
          <input
            type="number"
            placeholder="Ano Nasc."
            value={anoNasc}
            onChange={(e) => setAnoNasc(Number(e.target.value))}
            className="bg-white text-black px-2 py-1"
          />
          <input
            type="text"
            placeholder="Paralelo Anos 70 (opcional)"
            value={paralelo}
            onChange={(e) => setParalelo(e.target.value)}
            className="bg-white text-black px-2 py-1"
          />
          <button type="submit" className="elifoot-btn">
            Salvar Técnico
          </button>
        </div>
      </form>

      <div className="elifoot-box p-3">
        <h2 className="text-[#ffd700] font-bold mb-2">BANCO DE TREINADORES</h2>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#001a33] text-[#ffd700]">
              <th className="p-1.5">Treinador</th>
              <th className="p-1.5">Paralelo 70s</th>
              <th className="p-1.5">Status Atual</th>
            </tr>
          </thead>
          <tbody>
            {tecnicos.map((t) => {
              const ativa = t.passagens_tecnicos?.find((p: any) => p.motivo_saida === "ATIVO");
              return (
                <tr key={t.id} className="border-b border-[#004488]">
                  <td className="p-1.5 font-bold">{t.nome}</td>
                  <td className="p-1.5 text-[#3399ff]">{t.nome_paralelo_70 || "-"}</td>
                  <td className="p-1.5">
                    {ativa ? (
                      <span className="text-[#ffd700] font-bold">
                        🟡 [EMPREGADO - {ativa.clubes?.nome}]
                      </span>
                    ) : (
                      <span className="text-[#90ee90] font-bold">🟢 [LIVRE NO MERCADO]</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
