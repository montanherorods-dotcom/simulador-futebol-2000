"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "../../lib/supabase";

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
      const validas = data.filter((l) => l && l[4] && l[5] !== undefined && !isNaN(Number(l[5])));
      setLinhas(validas);
      setStatusMsg(`${validas.length} jogos lidos da planilha.`);
    };
    reader.readAsBinaryString(file);
  }
  async function salvarNoBanco() {
    if (linhas.length === 0) return;
    setStatusMsg("Validando clubes da Série A e gravando na fila...");

    const { data: clubes } = await supabase
      .from("clubes")
      .select("id, nome, ranking_nacional");

    const mapaClubes = new Map(
      (clubes || []).map((c) => [c.nome.toLowerCase().trim(), c])
    );

    // Conta a sequência de cartas por clube para travar 1–27 (1º Sem) e 28–54 (2º Sem)
    const contadorPorClube: Record<number, number> = {};
    const registros: any[] = [];
    let ignoradosNaoSerieA = 0;

    for (const l of linhas) {
      const nomeClube = String(l[4] || "").trim();
      const clube = mapaClubes.get(nomeClube.toLowerCase());
      if (!clube || (clube.ranking_nacional ?? 999) > 20) {
        ignoradosNaoSerieA++;
        continue;
      }

      contadorPorClube[clube.id] = (contadorPorClube[clube.id] || 0) + 1;
      const ordemCarta = contadorPorClube[clube.id];
      if (ordemCarta > 54) continue;

      registros.push({
        ano_simulacao: anoDestino,
        data_origem: ordemCarta, // 1..27 = 1º Semestre | 28..54 = 2º Semestre
        rodada_fase: String(l[1] || `Jogo ${ordemCarta}`),
        competicao_nome: String(l[2] || ""),
        mando: normalizarMando(l[3]),
        clube_id: clube.id,
        gols_feitos: Number(l[5] || 0),
        autores_gols_raw: String(l[6] || ""),
        consumido: false,
      });
    }

    if (registros.length === 0) {
      setStatusMsg("⚠️ Nenhum jogo de clube da Série A encontrado na planilha.");
      return;
    }

    const { error } = await supabase.from("fila_excel_70").insert(registros);
    if (error) {
      setStatusMsg(`Erro ao salvar: ${error.message}`);
    } else {
      setStatusMsg(
        `✅ ${registros.length} cartas importadas para clubes da Série A (${anoDestino})!` +
          (ignoradosNaoSerieA > 0 ? ` (${ignoradosNaoSerieA} linhas ignoradas por não serem da Série A)` : "")
      );
    }
  }

  return (
    <div className="elifoot-box p-4 space-y-3 text-xs">
      <h2 className="text-[#ffd700] font-bold text-sm border-b border-[#5c9ead] pb-1">
        📊 LEITOR DE RESULTADOS ANOS 70/80 — EXCLUSIVO SÉRIE A
      </h2>
      <p className="text-gray-200">
        Colunas da planilha: <b>1: Nº (1-27)</b> | <b>2: Data Real</b> | <b>3: Competição</b> |{" "}
        <b>4: Mando (C/F/N)</b> | <b>5: Clube</b> | <b>6: Gols</b> | <b>7: Autores dos Gols</b>
      </p>
      <p className="text-[#90ee90]">
        Trava automática: Primeiras 27 cartas = <b>1º Semestre (Datas 1–27)</b> • Próximas 27 cartas ={" "}
        <b>2º Semestre (Datas 28–54)</b> • Apenas clubes da Série A.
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
            Gravar Fila Série A
          </button>
        )}
      </div>

      {statusMsg && <p className="text-[#90ee90] font-bold pt-2">{statusMsg}</p>}
    </div>
  );
}
