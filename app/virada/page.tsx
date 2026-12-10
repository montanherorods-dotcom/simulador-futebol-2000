"use client";

import { useState } from "react";
import { supabase } from "../../lib/supabase";

export default function ViradaTemporadaPage() {
  const [anoAtual, setAnoAtual] = useState(2000);
  const [arquivoPrompt, setArquivoPrompt] = useState("");
  const [jsonRetorno, setJsonRetorno] = useState("");
  const [status, setStatus] = useState("");

  async function gerarArquivoParaIA() {
    setStatus("Compilando clubes, classificações e vagas continentais...");
    const { data: clubes } = await supabase
      .from("clubes")
      .select("id, nome, sigla, forca_atual, ranking_nacional, regioes(sigla)")
      .order("ranking_nacional");

    const promptCabecalho = `ATUE COMO ANALISTA HISTÓRICO DE FUTEBOL.
Abaixo está a lista de clubes do meu simulador para a temporada ${anoAtual + 1}.
Pesquise o desempenho e a força real dos elencos de cada clube no ano de ${anoAtual + 1} e devolva APENAS o bloco JSON atualizado preenchendo a nota "nova_forca" (de 1 a 100) para cada clube, mantendo os IDs intactos:

`;

    const listaLimpa = (clubes || []).map((c: any) => ({
      id: c.id,
      clube: c.nome,
      uf_pais: c.regioes?.sigla,
      forca_anterior: c.forca_atual,
      nova_forca: c.forca_atual,
    }));

    setArquivoPrompt(promptCabecalho + JSON.stringify(listaLimpa, null, 2));
    setStatus("✅ Arquivo gerado! Copie o texto abaixo, cole no chat do Gemini e depois cole a resposta no quadro da direita.");
  }

  async function aplicarForcasEAvancarAno() {
    try {
      const limpo = jsonRetorno.replace(/```json/g, "").replace(/```/g, "").trim();
      const lista = JSON.parse(limpo);
      setStatus(`Atualizando forças de ${lista.length} clubes...`);

      for (const item of lista) {
        if (item.id && item.nova_forca) {
          await supabase.from("clubes").update({ forca_atual: Number(item.nova_forca) }).eq("id", item.id);
        }
      }

      setAnoAtual(anoAtual + 1);
      setStatus(`🎉 Temporada ${anoAtual + 1} iniciada com as novas forças calibradas!`);
    } catch {
      alert("Erro ao ler o JSON. Certifique-se de colar apenas o bloco JSON devolvido pela IA.");
    }
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-3 flex justify-between items-center">
        <div>
          <h1 className="text-lg font-bold text-[#ffd700]">🔄 CENTRAL DE VIRADA DE TEMPORADA (IA CALIBRADORA)</h1>
          <p>Encerramento da Temporada <b>{anoAtual}</b> → Abertura de <b>{anoAtual + 1}</b></p>
        </div>
        <button onClick={gerarArquivoParaIA} className="elifoot-btn">
          1. Gerar Arquivo + Prompt para IA
        </button>
      </div>

      {status && <div className="elifoot-box p-2 text-[#90ee90] font-bold">{status}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="elifoot-box p-3 space-y-2">
          <h3 className="text-[#ffd700] font-bold">2. COPIE ESTE CONTEÚDO E COLE NO GEMINI</h3>
          <textarea rows={16} readOnly value={arquivoPrompt} className="w-full bg-white text-black p-2 font-mono text-[11px]" />
        </div>

        <div className="elifoot-box p-3 space-y-2">
          <h3 className="text-[#ffd700] font-bold">3. COLE AQUI O JSON DEVOLVIDO PELA IA</h3>
          <textarea rows={14} value={jsonRetorno} onChange={(e) => setJsonRetorno(e.target.value)} placeholder='Cole aqui o JSON com "nova_forca"...' className="w-full bg-white text-black p-2 font-mono text-[11px]" />
          <button onClick={aplicarForcasEAvancarAno} className="elifoot-btn w-full">
            4. Aplicar Novas Forças e Virar para {anoAtual + 1}
          </button>
        </div>
      </div>
    </div>
  );
}
