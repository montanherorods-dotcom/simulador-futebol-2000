"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "../../lib/supabase";

const GRANDES_70 = [
  "Santos", "Corinthians", "Fluminense", "Vasco da Gama",
  "Flamengo", "Botafogo", "Palmeiras", "São Paulo", "Portuguesa",
  "Grêmio", "Internacional", "Cruzeiro", "Atlético Mineiro"
];

const ALIASES_PLANILHA: Record<string, string> = {
  "atlético mg": "atlético mineiro",
  "atletico mg": "atlético mineiro",
  "atlético-mg": "atlético mineiro",
  "atlético pr": "athletico paranaense",
  "atletico pr": "athletico paranaense",
  "atlético-pr": "athletico paranaense",
  "athletico-pr": "athletico paranaense",
  "vasco": "vasco da gama",
  "sport recife": "sport",
};

function normalizarMando(raw: string): "CASA" | "FORA" | "NEUTRO" {
  const v = String(raw || "").trim().toUpperCase();
  if (v === "C" || v === "CASA") return "CASA";
  if (v === "F" || v === "FORA") return "FORA";
  return "NEUTRO";
}

export default function ImportarExcelPage() {
  const [linhas, setLinhas] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [anoDestino, setAnoDestino] = useState<number>(2000);

  function lerArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: "binary" });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];
      const data: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1 });

      // Formato da planilha: [0]=Nº (1..54), [1]=Semestre, [2]=Mando (C/F/N), [3]=Clube, [4]=Gols, [5]="x", [6]=Autores
      const validas = data.filter((l) => {
        if (!l || l.length < 5) return false;
        const num = Number(l[0]);
        return !isNaN(num) && num >= 1 && num <= 54 && Boolean(String(l[3] || "").trim()) && !isNaN(Number(l[4]));
      });

      setLinhas(validas);
      setStatusMsg(`${validas.length} cartas lidas da planilha (Datas 1 a 54).`);
    };
    reader.readAsBinaryString(file);
  }

  async function salvarNoBanco() {
    if (linhas.length === 0) return;
    setStatusMsg("Validando clubes (Série A + 13 Grandes) e gravando na fila...");

    const { data: clubes } = await supabase.from("clubes").select("id, nome, ranking_nacional");
    const mapaClubes = new Map((clubes || []).map((c) => [c.nome.toLowerCase().trim(), c]));

    const registros: any[] = [];
    const clubesIgnorados = new Set<string>();
    const clubesImportados = new Set<string>();

    for (const l of linhas) {
      const nomeRaw = String(l[3] || "").trim();
      const chaveBusca = ALIASES_PLANILHA[nomeRaw.toLowerCase()] || nomeRaw.toLowerCase();
      const clube = mapaClubes.get(chaveBusca);

      const elegivel = clube && ((clube.ranking_nacional ?? 999) <= 20 || GRANDES_70.includes(clube.nome));
      if (!elegivel) {
        clubesIgnorados.add(nomeRaw);
        continue;
      }

      const ordemCarta = Number(l[0]); // 1..27 = 1º Semestre | 28..54 = 2º Semestre
      clubesImportados.add(clube.nome);

      registros.push({
        ano_simulacao: anoDestino,
        data_origem: ordemCarta,
        rodada_fase: String(l[1] || (ordemCarta <= 27 ? "1º Semestre" : "2º Semestre")),
        competicao_nome: "Planilha 70s",
        mando: normalizarMando(l[2]),
        clube_id: clube.id,
        gols_feitos: Number(l[4] || 0),
        autores_gols_raw: String(l[6] || "").trim(),
        consumido: false,
      });
    }

    if (registros.length === 0) {
      setStatusMsg("⚠️ Nenhuma carta elegível encontrada na planilha.");
      return;
    }

    // Limpa fila anterior não consumida deste ano para evitar duplicar ao reimportar
    await supabase.from("fila_excel_70").delete().eq("ano_simulacao", anoDestino).eq("consumido", false);

    const { error } = await supabase.from("fila_excel_70").insert(registros);
    if (error) {
      setStatusMsg(`Erro ao salvar: ${error.message}`);
    } else {
      setStatusMsg(
        `✅ ${registros.length} cartas importadas para ${clubesImportados.size} clubes (${anoDestino})!` +
          (clubesIgnorados.size > 0 ? ` | Ignorados (fora da Série A / 13 Grandes): ${Array.from(clubesIgnorados).join(", ")}` : "")
      );
    }
  }

  return (
    <div className="elifoot-box p-4 space-y-3 text-xs">
      <h2 className="text-[#ffd700] font-bold text-sm border-b border-[#5c9ead] pb-1">
        📊 LEITOR DE RESULTADOS ANOS 70/80 — SÉRIE A + 13 GRANDES HISTÓRICOS
      </h2>
      <p className="text-gray-200">
        Colunas lidas: <b>1: Nº (1-54)</b> | <b>2: Semestre</b> | <b>3: Mando (C/F/N)</b> |{" "}
        <b>4: Clube</b> | <b>5: Gols</b> | <b>6: x</b> | <b>7: Autores dos Gols</b>
      </p>
      <p className="text-[#90ee90]">
        Trava automática: <b>1–27 = 1º Semestre</b> • <b>28–54 = 2º Semestre</b> • Aceita clubes da Série A + os 13 Grandes (incluindo Fluminense na Série B).
      </p>

      <div className="flex flex-wrap gap-3 items-center pt-2">
        <label className="flex items-center gap-1 font-bold text-[#ffd700]">
          Ano Simulação:
          <input
            type="number"
            value={anoDestino}
            onChange={(e) => setAnoDestino(Number(e.target.value))}
            className="bg-white text-black px-2 py-1 w-20"
          />
        </label>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={lerArquivo} className="bg-white text-black p-1" />
        {linhas.length > 0 && (
          <button onClick={salvarNoBanco} className="elifoot-btn">
            Gravar Fila ({linhas.length} cartas)
          </button>
        )}
      </div>

      {statusMsg && <p className="text-[#90ee90] font-bold pt-2">{statusMsg}</p>}
    </div>
  );
}
