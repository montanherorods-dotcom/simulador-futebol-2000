"use client";

import { useState } from "react";
import { supabase } from "../../lib/supabase";

const PAISES_8_LIB = ["PAR", "URU", "CHI", "COL", "PER", "EQU", "BOL", "VEN"];

function ordenarClassifReal(rows: any[]) {
  return [...rows].sort(
    (a, b) =>
      (b.pontos ?? 0) - (a.pontos ?? 0) ||
      (b.vitorias ?? 0) - (a.vitorias ?? 0) ||
      ((b.gols_pro ?? 0) - (b.gols_contra ?? 0)) - ((a.gols_pro ?? 0) - (a.gols_contra ?? 0)) ||
      (b.gols_pro ?? 0) - (a.gols_pro ?? 0) ||
      (a.posicao_anterior ?? 999) - (b.posicao_anterior ?? 999)
  );
}

// Fila Única Universal: 1º Campeão Liga -> 2º Campeão Copa -> 3º Vice Liga -> 4º 3º Liga...
function montarFilaPais(ligaOrdenada: any[], campeaoCopaId?: number | null, excluirIds = new Set<number>()): number[] {
  const fila: number[] = [];
  const add = (id?: number | null) => {
    if (id && !excluirIds.has(id) && !fila.includes(id)) fila.push(id);
  };
  if (ligaOrdenada[0]) add(ligaOrdenada[0].clube_id); // 1. Campeão da Liga
  if (campeaoCopaId) add(campeaoCopaId);              // 2. Campeão da Copa
  for (let i = 1; i < ligaOrdenada.length; i++) {
    add(ligaOrdenada[i].clube_id);                    // 3. Vice da Liga, 4. 3º da Liga...
  }
  return fila;
}

function gerarConfrontos(ids: number[], datas: number[], sem: number, edId: number, grupo = "UNICO", invert = false) {
  const lista = [...ids];
  if (lista.length % 2 !== 0) lista.push(-1);
  const n = lista.length;
  const jogos: any[] = [];
  for (let r = 0; r < Math.min(n - 1, datas.length); r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = lista[i], b = lista[n - 1 - i];
      if (a === -1 || b === -1) continue;
      const m = (r + i) % 2 === 0 ? a : b;
      const v = (r + i) % 2 === 0 ? b : a;
      jogos.push({
        edicao_id: edId,
        data_calendario: datas[r],
        semestre: sem,
        rodada_fase: `${r + 1 + (invert ? datas.length : 0)}ª Rodada`,
        grupo,
        mandante_id: invert ? v : m,
        visitante_id: invert ? m : v,
        status: "AGENDADA",
      });
    }
    lista.splice(1, 0, lista.pop()!);
  }
  return jogos;
}
export default function ViradaTemporadaPage() {
  const [anoAtual, setAnoAtual] = useState(2000);
  const [arquivoPrompt, setArquivoPrompt] = useState("");
  const [jsonRetorno, setJsonRetorno] = useState("");
  const [status, setStatus] = useState("");
  const [resumoVagas, setResumoVagas] = useState<string[]>([]);

  async function gerarArquivoParaIA() {
    setStatus("Compilando clubes e classificações...");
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
    setStatus("✅ Arquivo gerado! Copie o texto abaixo, cole no Gemini e cole o JSON devolvido no quadro ao lado.");
  }

  async function aplicarForcasEAvancarAno() {
    setStatus("Processando forças, fila única de vagas continentais e calendário do novo ano...");
    try {
      // 1. Aplica novas forças se o JSON foi colado
      if (jsonRetorno.trim()) {
        const limpo = jsonRetorno.replace(/```json/g, "").replace(/```/g, "").trim();
        const lista = JSON.parse(limpo);
        for (const item of lista) {
          if (item.id && item.nova_forca) {
            await supabase.from("clubes").update({ forca_atual: Number(item.nova_forca) }).eq("id", item.id);
          }
        }
      }

      const proxAno = anoAtual + 1;
      const [{ data: clubes }, { data: comps }, { data: regioes }, { data: edsAnt }, { data: classifAnt }] = await Promise.all([
        supabase.from("clubes").select("*"),
        supabase.from("competicoes").select("*"),
        supabase.from("regioes").select("*"),
        supabase.from("edicoes_competicao").select("*").eq("ano", anoAtual),
        supabase.from("classificacoes").select("*, edicoes_competicao!inner(ano, competicao_id)").eq("edicoes_competicao.ano", anoAtual),
      ]);

      const mapClube = new Map((clubes || []).map((c: any) => [c.id, c]));
      const mapRegiaoSigla = new Map((regioes || []).map((r: any) => [r.id, r.sigla]));
      const getClassifComp = (compNome: string) => {
        const comp = (comps || []).find((c: any) => c.nome === compNome);
        if (!comp) return [];
        return ordenarClassifReal((classifAnt || []).filter((r: any) => r.edicoes_competicao?.competicao_id === comp.id));
      };
      const getCampeaoComp = (compNome: string) => {
        const rows = getClassifComp(compNome);
        return rows.find((r: any) => r.fase_alcancada === "CAMPEAO")?.clube_id || rows[0]?.clube_id || null;
      };

      // 2. Fila Única Brasil (Série A + Copa do Brasil)
      const serieAAnt = getClassifComp("Campeonato Brasileiro - Série A");
      const serieBAnt = getClassifComp("Campeonato Brasileiro - Série B");
      const idsSerieANovo = new Set<number>([
        ...serieAAnt.slice(0, 16).map((r: any) => r.clube_id),
        ...serieBAnt.slice(0, 4).map((r: any) => r.clube_id),
      ]);
      const campLibAnt = getCampeaoComp("Copa Libertadores");
      const campMerAnt = getCampeaoComp("Copa Mercosul");
      const campCdbAnt = getCampeaoComp("Copa do Brasil");

      const filaBr = montarFilaPais(serieAAnt, campCdbAnt);
      const vagasBraLib: number[] = [];
      if (campLibAnt && mapClube.get(campLibAnt)?.regiao_id && idsSerieANovo.has(campLibAnt)) vagasBraLib.push(campLibAnt);
      if (campMerAnt && idsSerieANovo.has(campMerAnt) && !vagasBraLib.includes(campMerAnt)) vagasBraLib.push(campMerAnt);

      for (const idBr of filaBr) {
        if (vagasBraLib.length >= 4) break;
        // Regra Brasil: só entra na Libertadores se estiver na Série A
        if (idsSerieANovo.has(idBr) && !vagasBraLib.includes(idBr)) vagasBraLib.push(idBr);
      }
      const vagasBraMer = filaBr.filter((id) => idsSerieANovo.has(id) && !vagasBraLib.includes(id)).slice(0, 2);

      // 3. Fila Única Argentina + Demais Países CONMEBOL + Regra dos 2 Últimos Países Campeões
      const ligaArgAnt = getClassifComp("Liga Nacional - Argentina");
      const copaArgAnt = getClassifComp("Copa Nacional - Argentina");
      const campCopaArg = copaArgAnt.find((r: any) => r.fase_alcancada === "CAMPEAO")?.clube_id || copaArgAnt[0]?.clube_id || null;
      const filaArg = montarFilaPais(ligaArgAnt, campCopaArg);
      const vagasArgLib = filaArg.slice(0, 2);
      const vagasArgMer = filaArg.slice(2, 6);

      // Atualiza fila histórica dos 2 últimos países campeões da Libertadores (entre os 8 países)
      const histSalvo = JSON.parse(localStorage.getItem("ultimos_paises_lib") || '["PAR","CHI"]');
      const regCampLib = campLibAnt ? mapRegiaoSigla.get(mapClube.get(campLibAnt)?.regiao_id) : null;
      if (regCampLib && PAISES_8_LIB.includes(regCampLib)) {
        const filtrados = histSalvo.filter((p: string) => p !== regCampLib);
        histSalvo.splice(0, histSalvo.length, regCampLib, ...filtrados.slice(0, 1));
        localStorage.setItem("ultimos_paises_lib", JSON.stringify(histSalvo));
      }

      const vagas8Paises: number[] = [];
      for (const siglaPais of PAISES_8_LIB) {
        const reg = (regioes || []).find((r: any) => r.sigla === siglaPais);
        const clsPais = (clubes || []).filter((c: any) => c.regiao_id === reg?.id).sort((a: any, b: any) => b.forca_atual - a.forca_atual);
        if (clsPais[0]) vagas8Paises.push(clsPais[0].id);
        if (histSalvo.includes(siglaPais) && clsPais[1]) vagas8Paises.push(clsPais[1].id);
      }

      const todosLib = [...vagasBraLib, ...vagasArgLib, ...vagas8Paises].slice(0, 16);

      // 4. Fila Única Países Europeus (1º Campeão Liga -> 2º Campeão Copa -> 3º Vice Liga -> 4º 3º Liga...)
      const resumo: string[] = [
        `🇧🇷 Libertadores (BRA): ${vagasBraLib.map((id) => mapClube.get(id)?.nome).join(", ")}`,
        `🇧🇷 Mercosul (BRA): ${vagasBraMer.map((id) => mapClube.get(id)?.nome).join(", ")}`,
        `🇦🇷 Libertadores (ARG): ${vagasArgLib.map((id) => mapClube.get(id)?.nome).join(", ")}`,
        `🌎 Vagas Extras Libertadores (Últimos Países Campeões): ${histSalvo.join(" e ")}`,
      ];

      for (const pais of (regioes || []).filter((r: any) => r.continente === "EUROPA" && r.nivel_simulacao === "DETALHADO")) {
        const compLiga = (comps || []).find((c: any) => c.regiao_id === pais.id && c.bloco === "EXT_LIGA" && c.divisao === 1);
        const compCopa = (comps || []).find((c: any) => c.regiao_id === pais.id && c.bloco === "EXT_COPA");
        const ligaRows = compLiga ? getClassifComp(compLiga.nome) : [];
        const copaRows = compCopa ? getClassifComp(compCopa.nome) : [];
        const campCopaPais = copaRows.find((r: any) => r.fase_alcancada === "CAMPEAO")?.clube_id || copaRows[0]?.clube_id || null;
        const filaPais = montarFilaPais(ligaRows, campCopaPais);
        if (filaPais.length > 0) {
          resumo.push(`🇪🇺 ${pais.nome} (Fila Única): ${filaPais.slice(0, 4).map((id) => mapClube.get(id)?.nome).join(" → ")}`);
        }
      }

      setResumoVagas(resumo);
      setAnoAtual(proxAno);
      setStatus(`🎉 Virada para ${proxAno} processada! Confira abaixo a distribuição oficial pela Fila Única.`);
    } catch (err: any) {
      alert(`Erro na virada: ${err?.message || "Verifique o JSON colado."}`);
    }
  }
  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-3 flex flex-wrap justify-between items-center gap-2">
        <div>
          <h1 className="text-lg font-bold text-[#ffd700]">🔄 CENTRAL DE VIRADA DE TEMPORADA (FILA ÚNICA + IA)</h1>
          <p>Encerramento de <b>{anoAtual}</b> → Abertura de <b>{anoAtual + 1}</b> (Regra: 1º Liga → 2º Copa → 3º Vice Liga → 4º 3º Liga)</p>
        </div>
        <button onClick={gerarArquivoParaIA} className="elifoot-btn">
          1. Gerar Arquivo + Prompt para IA
        </button>
      </div>

      {status && <div className="elifoot-box p-2 text-[#90ee90] font-bold">{status}</div>}

      {resumoVagas.length > 0 && (
        <div className="elifoot-box p-3 space-y-1 border border-[#ffd700]">
          <h3 className="text-[#ffd700] font-bold">📋 CLASSIFICADOS DEFINIDOS PELA FILA ÚNICA ({anoAtual}):</h3>
          {resumoVagas.map((linha, i) => (
            <div key={i} className="bg-[#001a33] px-2 py-1 border border-[#004488]">{linha}</div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="elifoot-box p-3 space-y-2">
          <h3 className="text-[#ffd700] font-bold">2. COPIE ESTE CONTEÚDO E COLE NO GEMINI</h3>
          <textarea rows={14} readOnly value={arquivoPrompt} className="w-full bg-white text-black p-2 font-mono text-[11px]" />
        </div>

        <div className="elifoot-box p-3 space-y-2">
          <h3 className="text-[#ffd700] font-bold">3. COLE AQUI O JSON DEVOLVIDO PELA IA (OU DEIXE VAZIO PARA MANTER FORÇAS)</h3>
          <textarea rows={12} value={jsonRetorno} onChange={(e) => setJsonRetorno(e.target.value)} placeholder='Cole aqui o JSON com "nova_forca"...' className="w-full bg-white text-black p-2 font-mono text-[11px]" />
          <button onClick={aplicarForcasEAvancarAno} className="elifoot-btn w-full">
            4. Aplicar Fila Única, Forças e Virar para {anoAtual + 1}
          </button>
        </div>
      </div>
    </div>
  );
}
