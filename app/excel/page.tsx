"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "../../lib/supabase";

export default function ImportarExcelPage() {
  const [linhas, setLinhas] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState("");

  function lerArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: "binary" });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1 });
      setLinhas(data.slice(1));
      setStatusMsg(`${data.length - 1} jogos lidos da planilha.`);
    };
    reader.readAsBinaryString(file);
  }

  async function salvarNoBanco() {
    if (linhas.length === 0) return;
    setStatusMsg("Importando placares para a fila de 2000...");

    const { data: clubes } = await supabase.from("clubes").select("id, nome");
    const mapaClubes = new Map(clubes?.map((c) => [c.nome.toLowerCase().trim(), c.id]));

    const registros = linhas
      .filter((l) => l[0] && l[4] !== undefined)
      .map((l) => ({
        ano_simulacao: 2000,
        data_origem: Number(l[0]),
        rodada_fase: String(l[1] || ""),
        competicao_nome: String(l[2] || ""),
        mando: String(l[3] || "CASA").toUpperCase(),
        clube_id: mapaClubes.get(String(l[4]).toLowerCase().trim()) || null,
        gols_feitos: Number(l[5] || 0),
        autores_gols_raw: String(l[6] || ""),
      }));

    const { error } = await supabase.from("fila_excel_70").insert(registros);
    if (error) {
      setStatusMsg(`Erro ao salvar: ${error.message}`);
    } else {
      setStatusMsg(`✅ ${registros.length} placares importados com sucesso para a fila!`);
    }
  }

  return (
    <div className="elifoot-box p-4 space-y-3 text-xs">
      <h2 className="text-[#ffd700] font-bold text-sm border-b border-[#5c9ead] pb-1">
        📊 IMPORTADOR DE PLACARES (BASE ANOS 70 — PADRÃO FUTEBOL80)
      </h2>
      <p className="text-gray-200">
        Colunas esperadas: <b>1: Data (1-54)</b> | <b>2: Rodada/Fase</b> | <b>3: Competição</b> |{" "}
        <b>4: Mando (CASA/FORA/NEUTRO)</b> | <b>5: Clube</b> | <b>6: Gols Feitos</b> |{" "}
        <b>7: Autores dos Gols</b>
      </p>

      <div className="flex gap-3 items-center pt-2">
        <input type="file" accept=".xlsx,.xls,.csv" onChange={lerArquivo} className="bg-white text-black p-1" />
        {linhas.length > 0 && (
          <button onClick={salvarNoBanco} className="elifoot-btn">
            Gravar na Fila do Jogo
          </button>
        )}
      </div>

      {statusMsg && <p className="text-[#90ee90] font-bold pt-2">{statusMsg}</p>}
    </div>
  );
}
