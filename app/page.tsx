"use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { gerarCalendarioInicial2000, simularGols } from "../lib/motorRodada";
import { avancarFasesEstaduais } from "../lib/motorFases";

const PAISES_DETALHADOS = [
  "Argentina", "Japão", "Espanha", "Itália", "Inglaterra",
  "Alemanha", "França", "Holanda", "Portugal", "Rússia"
];

export default function Home() {
  const [dataAtual, setDataAtual] = useState<number>(1);
  const [blocoAtivo, setBlocoAtivo] = useState<"BRASIL" | "CONTINENTE" | "ESTRANGEIRO">("BRASIL");
  const [paisSelecionado, setPaisSelecionado] = useState<string>("Argentina");
  const [compSelecionada, setCompSelecionada] = useState<string>("Campeonato São Paulo");
  const [estaduaisLista, setEstaduaisLista] = useState<string[]>([]);
  const [edicaoId, setEdicaoId] = useState<number | null>(null);
  const [tabela, setTabela] = useState<any[]>([]);
  const [tabelaPrevia, setTabelaPrevia] = useState<any[] | null>(null);
  const [todasPartidasDataPrevia, setTodasPartidasDataPrevia] = useState<any[] | null>(null);
  const [partidas, setPartidas] = useState<any[]>([]);
  const [todosJogosEdicao, setTodosJogosEdicao] = useState<any[]>([]);
  const [cartasDisponiveis, setCartasDisponiveis] = useState<Record<number, any[]>>({});
  const [ordemColuna, setOrdemColuna] = useState<{ campo: string; asc: boolean }>({ campo: "PADRAO", asc: false });
  const [processando, setProcessando] = useState(false);

  useEffect(() => {
    supabase.from("competicoes").select("nome").eq("bloco", "BR_ESTADUAL").order("nome").then(({ data }) => {
      if (data) setEstaduaisLista(Array.from(new Set(data.map((d) => d.nome))));
    });
  }, []);

  useEffect(() => {
    setOrdemColuna({ campo: "PADRAO", asc: false });
    carregarCompeticao();
  }, [compSelecionada, dataAtual]);

  async function carregarCompeticao() {
    setTabelaPrevia(null);
    const { data: comps } = await supabase.from("competicoes").select("id").eq("nome", compSelecionada).limit(1);
    const comp = comps?.[0];
    if (!comp) {
      setEdicaoId(null);
      setTabela([]);
      setPartidas([]);
      setTodosJogosEdicao([]);
      return;
    }

    const { data: eds } = await supabase.from("edicoes_competicao").select("id").eq("competicao_id", comp.id).eq("ano", 2000).order("id", { ascending: false }).limit(1);
    const ed = eds?.[0];
    if (!ed) {
      setEdicaoId(null);
      setTabela([]);
      setPartidas([]);
      setTodosJogosEdicao([]);
      return;
    }

    setEdicaoId(ed.id);
    setPartidas([]);
    setTabelaPrevia(null);
    const [resClassif, resJogos] = await Promise.all([
      supabase.from("classificacoes").select("*, clubes(id, nome, sigla, forca_atual, ranking_nacional)").eq("edicao_id", ed.id),
      supabase.from("partidas").select("*, mandante:mandante_id(id, nome, forca_atual), visitante:visitante_id(id, nome, forca_atual)").eq("edicao_id", ed.id).order("data_calendario").order("id"),
    ]);

    const tabBase = resClassif.data ? ordenarTabela(resClassif.data) : [];
    setTabela(tabBase);

    if (resJogos.data) {
      setTodosJogosEdicao(resJogos.data);
      const daData = resJogos.data.filter((j) => j.data_calendario === dataAtual);
      const mapaPreviaDia = new Map(
        (todasPartidasDataPrevia || [])
          .filter((p: any) => p.data_calendario === dataAtual)
          .map((p: any) => [p.id, p])
      );

      const idsCartasUsadas = daData.flatMap((j) => [j.excel_mandante_id, j.excel_visitante_id]).filter(Boolean);
      let mapaCartas = new Map<number, string>();
      if (idsCartasUsadas.length > 0) {
        const { data: cartasData } = await supabase.from("fila_excel_70").select("id, autores_gols_raw").in("id", idsCartasUsadas);
        (cartasData || []).forEach((c: any) => mapaCartas.set(c.id, c.autores_gols_raw || ""));
      }
      const parseRaw = (raw: string) =>
        !raw ? [] : raw.replace(/\s+e\s+/gi, ",").split(",").map((n) => n.trim()).filter(Boolean).map((nome) => ({
          nome_exibicao: nome,
          tipo: /\(contra\)/i.test(nome) ? "AMARELO" : "VERMELHO",
        }));

      const listaFinal = daData.map((j) => {
        const prev = mapaPreviaDia.get(j.id);
        if (prev) return { ...j, gols_m_edit: prev.gols_m_edit, gols_v_edit: prev.gols_v_edit, excel_mandante_id: prev.excel_mandante_id, excel_visitante_id: prev.excel_visitante_id, arts_m: prev.arts_m || [], arts_v: prev.arts_v || [] };
        return {
          ...j,
          gols_m_edit: j.gols_mandante ?? "",
          gols_v_edit: j.gols_visitante ?? "",
          arts_m: j.excel_mandante_id ? parseRaw(mapaCartas.get(j.excel_mandante_id) || "") : [],
          arts_v: j.excel_visitante_id ? parseRaw(mapaCartas.get(j.excel_visitante_id) || "") : [],
        };
      });

      setPartidas(listaFinal);

      if (mapaPreviaDia.size > 0 && tabBase.length > 0) {
        const copiaTab = tabBase.map((row: any, idx: number) => ({ ...row, pos_antes: idx + 1 }));
        for (const p of listaFinal) {
          if (p.gols_m_edit === "" || p.gols_v_edit === "") continue;
          const gm = Number(p.gols_m_edit), gv = Number(p.gols_v_edit);
          const rowM = copiaTab.find((r: any) => r.clube_id === p.mandante_id);
          const rowV = copiaTab.find((r: any) => r.clube_id === p.visitante_id);
          if (rowM && rowV) {
            rowM.jogos += 1; rowV.jogos += 1; rowM.gols_pro += gm; rowM.gols_contra += gv; rowV.gols_pro += gv; rowV.gols_contra += gm;
            if (gm > gv) { rowM.pontos += 3; rowM.vitorias += 1; rowV.derrotas += 1; }
            else if (gv > gm) { rowV.pontos += 3; rowV.vitorias += 1; rowM.derrotas += 1; }
            else { rowM.pontos += 1; rowV.pontos += 1; rowM.empates += 1; rowV.empates += 1; }
          }
        }
        setTabelaPrevia(ordenarTabela(copiaTab));
      }
    }
  }

  function ordenarTabela(lista: any[], criterio = ordemColuna) {
    return [...lista].sort((a, b) => {
      if (a.grupo !== b.grupo) return a.grupo.localeCompare(b.grupo);
      if (criterio.campo !== "PADRAO") {
        let valA = 0, valB = 0;
        if (criterio.campo === "SG") { valA = a.gols_pro - a.gols_contra; valB = b.gols_pro - b.gols_contra; }
        else if (criterio.campo === "NOME") { return criterio.asc ? (a.clubes?.nome || "").localeCompare(b.clubes?.nome || "") : (b.clubes?.nome || "").localeCompare(a.clubes?.nome || ""); }
        else { valA = Number(a[criterio.campo] || 0); valB = Number(b[criterio.campo] || 0); }
        return criterio.asc ? valA - valB : valB - valA;
      }
      if (b.pontos !== a.pontos) return b.pontos - a.pontos;
      if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
      const sgA = a.gols_pro - a.gols_contra;
      const sgB = b.gols_pro - b.gols_contra;
      if (sgB !== sgA) return sgB - sgA;
      return b.gols_pro - a.gols_pro;
    });
  }

  function clicarOrdenar(campo: string) {
    const novo = { campo, asc: ordemColuna.campo === campo ? !ordemColuna.asc : false };
    setOrdemColuna(novo);
    if (tabelaPrevia) setTabelaPrevia(ordenarTabela(tabelaPrevia, novo));
    else setTabela(ordenarTabela(tabela, novo));
  }

  async function inicializar2000() {
    setProcessando(true);
    await gerarCalendarioInicial2000();
    await carregarCompeticao();
    setProcessando(false);
    alert("✅ Calendário 2000 limpo e gerado!");
  }

  async function executarAvancarFases() {
    setProcessando(true);
    const logs = await avancarFasesEstaduais();
    await carregarCompeticao();
    setProcessando(false);
    alert(
      logs.length > 0
        ? "✅ Fases atualizadas:\n• " + logs.join("\n• ")
        : "ℹ️ Nenhuma nova fase para gerar nesta data."
    );
  }

  async function abrirTrocaCarta(clubeId: number) {
    const { data } = await supabase.from("fila_excel_70").select("*").eq("clube_id", clubeId).eq("consumido", false).order("data_origem").limit(10);
    setCartasDisponiveis((prev) => ({ ...prev, [clubeId]: data || [] }));
  }

  function aplicarCartaManual(partidaIdx: number, lado: "M" | "V", carta: any) {
    const novaLista = [...partidas];
    const p = novaLista[partidaIdx];
    const nomes = (carta.autores_gols_raw || "").split(",").map((n: string) => n.trim()).filter(Boolean);
    if (lado === "M") { p.gols_m_edit = carta.gols_feitos; p.excel_mandante_id = carta.id; p.arts_m = nomes.map((n: string) => ({ nome_exibicao: n, tipo: "VERMELHO" })); }
    else { p.gols_v_edit = carta.gols_feitos; p.excel_visitante_id = carta.id; p.arts_v = nomes.map((n: string) => ({ nome_exibicao: n, tipo: "VERMELHO" })); }
    setPartidas(novaLista);
  }
  async function calcularPreviaRodada() {
    setProcessando(true);
    const semestre = dataAtual <= 27 ? 1 : 2;
    const minDataSem = semestre === 1 ? 1 : 28;
    const maxDataSem = semestre === 1 ? 27 : 54;

    const GRANDES_70 = [
      "Santos", "Corinthians", "Fluminense", "Vasco da Gama", "Vasco",
      "Flamengo", "Botafogo", "Palmeiras", "São Paulo", "Portuguesa",
      "Grêmio", "Internacional", "Cruzeiro", "Atlético Mineiro"
    ];

    // Busca TODAS as partidas desta data em todas as competições (limit(2000) evita corte do Supabase em 1000 linhas)
    const [resJogosDia, resFila, resParalelos, resClubesElegiveis] = await Promise.all([
      supabase.from("partidas").select("*, mandante:mandante_id(id, nome, forca_atual), visitante:visitante_id(id, nome, forca_atual)").eq("data_calendario", dataAtual).order("id").limit(2000),
      supabase.from("fila_excel_70").select("*").eq("ano_simulacao", 2000).eq("consumido", false).gte("data_origem", minDataSem).lte("data_origem", maxDataSem).order("data_origem", { ascending: true }).limit(2000),
      supabase.from("paralelos_70").select("clube_id, nome_paralelo_70, atleta_id, atletas(nome)").eq("ano", 2000).eq("semestre", semestre).limit(2000),
      supabase.from("clubes").select("id, nome, ranking_nacional").limit(1000),
    ]);

    const idsElegiveisExcel = new Set(
      (resClubesElegiveis.data || [])
        .filter((c: any) => (c.ranking_nacional && c.ranking_nacional <= 20) || GRANDES_70.includes(c.nome))
        .map((c: any) => c.id)
    );

    const filaPorClube: Record<number, any[]> = {};
    (resFila.data || []).forEach((item) => {
      if (!idsElegiveisExcel.has(item.clube_id)) return;
      if (!filaPorClube[item.clube_id]) filaPorClube[item.clube_id] = [];
      filaPorClube[item.clube_id].push(item);
    });

    const puxarCartaJanela = (clubeId: number, mandoDesejado: "CASA" | "FORA") => {
      if (!idsElegiveisExcel.has(clubeId)) return null;
      const fila = filaPorClube[clubeId] || [];
      if (fila.length === 0) return null;
      const idx = fila.slice(0, 3).findIndex((c) => c.mando === mandoDesejado || c.mando === "NEUTRO");
      return idx >= 0 ? fila.splice(idx, 1)[0] : fila.shift();
    };

    const resolver = (raw: string, clubeId: number) => {
      if (!raw) return [];
      const partes = raw.replace(/\s+e\s+/gi, ",").split(",").map((n) => n.trim()).filter(Boolean);
      const saida: any[] = [];
      for (const item of partes) {
        if (/\(contra\)/i.test(item)) {
          saida.push({ atleta_id: null, nome_exibicao: "(contra)", tipo: "AMARELO" });
          continue;
        }
        const matchQtd = item.match(/^(.*?)\s*\((\d+)\)$/);
        const nomeBase = matchQtd ? matchQtd[1].trim() : item;
        const qtd = matchQtd ? Number(matchQtd[2]) : 1;
        const m = (resParalelos.data || []).find((pr: any) => pr.clube_id === clubeId && pr.nome_paralelo_70.toLowerCase() === nomeBase.toLowerCase());
        const obj = m && m.atletas
          ? { atleta_id: m.atleta_id, nome_exibicao: (m.atletas as any).nome, tipo: "AZUL" }
          : { atleta_id: null, nome_exibicao: nomeBase, tipo: "VERMELHO" };
        for (let k = 0; k < qtd; k++) saida.push(obj);
      }
      return saida;
    };

    const mapaEditadosTela = new Map(partidas.map((p) => [p.id, p]));
    const todosDia = (resJogosDia.data || []).map((j: any) => {
      const edit = mapaEditadosTela.get(j.id);
      const gmIni = edit && edit.gols_m_edit !== "" ? edit.gols_m_edit : (j.gols_mandante ?? "");
      const gvIni = edit && edit.gols_v_edit !== "" ? edit.gols_v_edit : (j.gols_visitante ?? "");
      return { ...j, gols_m_edit: gmIni, gols_v_edit: gvIni, arts_m: edit?.arts_m || [], arts_v: edit?.arts_v || [] };
    });

    for (const p of todosDia) {
      if (p.gols_m_edit === "") {
        const cartaM = puxarCartaJanela(p.mandante_id, "CASA");
        if (cartaM) { p.gols_m_edit = cartaM.gols_feitos; p.excel_mandante_id = cartaM.id; p.arts_m = resolver(cartaM.autores_gols_raw, p.mandante_id); }
        else { p.gols_m_edit = simularGols(p.mandante.forca_atual, p.visitante.forca_atual, p.rodada_fase?.includes("Neutro") ? "NEUTRO" : "CASA"); }
      }
      if (p.gols_v_edit === "") {
        const cartaV = puxarCartaJanela(p.visitante_id, "FORA");
        if (cartaV) { p.gols_v_edit = cartaV.gols_feitos; p.excel_visitante_id = cartaV.id; p.arts_v = resolver(cartaV.autores_gols_raw, p.visitante_id); }
        else { p.gols_v_edit = simularGols(p.visitante.forca_atual, p.mandante.forca_atual, p.rodada_fase?.includes("Neutro") ? "NEUTRO" : "FORA"); }
      }
    }

    setTodasPartidasDataPrevia(todosDia);
    const daCompAtual = todosDia.filter((p: any) => p.edicao_id === edicaoId);
    setPartidas(daCompAtual);

    const gruposMataMata = [
      "Final", "Semifinal", "Final Taça Rio", "Final Taça Guanabara", "Final Carioca",
      "Semifinal Acesso", "Playoff Descenso C", "Final Série C",
      "16-avos", "Oitavas", "Quartas", "Playoff Acesso D", "Playoff Final C x D",
      "Playoff Série A x B"
    ];
    const copiaTabela = tabela.map((row, idx) => ({ ...row, pos_antes: idx + 1 }));
    for (const p of daCompAtual) {
      if (gruposMataMata.includes(p.grupo)) continue;
      const gm = Number(p.gols_m_edit), gv = Number(p.gols_v_edit);
      const rowM = copiaTabela.find((r) => r.clube_id === p.mandante_id);
      const rowV = copiaTabela.find((r) => r.clube_id === p.visitante_id);
      if (rowM && rowV) {
        rowM.jogos += 1; rowV.jogos += 1; rowM.gols_pro += gm; rowM.gols_contra += gv; rowV.gols_pro += gv; rowV.gols_contra += gm;
        if (gm > gv) { rowM.pontos += 3; rowM.vitorias += 1; rowV.derrotas += 1; }
        else if (gv > gm) { rowV.pontos += 3; rowV.vitorias += 1; rowM.derrotas += 1; }
        else { rowM.pontos += 1; rowV.pontos += 1; rowM.empates += 1; rowV.empates += 1; }
      }
    }
    setTabelaPrevia(ordenarTabela(copiaTabela));
    setProcessando(false);
  }

  async function confirmarRodada() {
    if (!todasPartidasDataPrevia || todasPartidasDataPrevia.length === 0) {
      return alert("Clique em 'Calcular Prévia' antes de confirmar a Data!");
    }
    setProcessando(true);
    const mapaEditadosTela = new Map(partidas.map((p) => [p.id, p]));
    const partidasSalvas = todasPartidasDataPrevia.map((p) => mapaEditadosTela.get(p.id) || p);
    const edicoesAfetadas = Array.from(new Set(partidasSalvas.map((p) => p.edicao_id)));

    const { data: todasClassifAfetadas } = await supabase
      .from("classificacoes")
      .select("*")
      .in("edicao_id", edicoesAfetadas);

    const gruposMataMata = [
      "Final", "Semifinal", "Final Taça Rio", "Final Taça Guanabara", "Final Carioca",
      "Semifinal Acesso", "Playoff Descenso C", "Final Série C",
      "16-avos", "Oitavas", "Quartas", "Playoff Acesso D", "Playoff Final C x D",
      "Playoff Série A x B"
    ];

    const classifAtualizadas = (todasClassifAfetadas || []).map((r: any) => ({ ...r }));
    for (const p of partidasSalvas) {
      if (gruposMataMata.includes(p.grupo) || p.status === "CONFIRMADA") continue;
      const gm = Number(p.gols_m_edit), gv = Number(p.gols_v_edit);
      const rowM = classifAtualizadas.find((r) => r.edicao_id === p.edicao_id && r.clube_id === p.mandante_id);
      const rowV = classifAtualizadas.find((r) => r.edicao_id === p.edicao_id && r.clube_id === p.visitante_id);
      if (rowM && rowV) {
        rowM.jogos += 1; rowV.jogos += 1; rowM.gols_pro += gm; rowM.gols_contra += gv; rowV.gols_pro += gv; rowV.gols_contra += gm;
        if (gm > gv) { rowM.pontos += 3; rowM.vitorias += 1; rowV.derrotas += 1; }
        else if (gv > gm) { rowV.pontos += 3; rowV.vitorias += 1; rowM.derrotas += 1; }
        else { rowM.pontos += 1; rowV.pontos += 1; rowM.empates += 1; rowV.empates += 1; }
      }
    }

    const updatesPartidas = partidasSalvas.map((p) => ({
      id: p.id, edicao_id: p.edicao_id, data_calendario: p.data_calendario, semestre: p.semestre,
      rodada_fase: p.rodada_fase, mandante_id: p.mandante_id, visitante_id: p.visitante_id,
      gols_mandante: Number(p.gols_m_edit), gols_visitante: Number(p.gols_v_edit), status: "CONFIRMADA",
      excel_mandante_id: p.excel_mandante_id || null, excel_visitante_id: p.excel_visitante_id || null,
    }));

    const cartasConsumidas = partidasSalvas
      .flatMap((p) => [p.excel_mandante_id, p.excel_visitante_id])
      .filter(Boolean);

    await Promise.all([
      supabase.from("partidas").upsert(updatesPartidas),
      classifAtualizadas.length > 0 ? supabase.from("classificacoes").upsert(classifAtualizadas) : Promise.resolve(),
      cartasConsumidas.length > 0
        ? supabase.from("fila_excel_70").update({ consumido: true }).in("id", cartasConsumidas)
        : Promise.resolve(),
    ]);

    setTabelaPrevia(null);
    setTodasPartidasDataPrevia(null);
    setProcessando(false);
    if (dataAtual < 54) setDataAtual(dataAtual + 1);
    else await carregarCompeticao();
  }

  function corPosicao(pos: number, total: number, grupo: string) {
    if (compSelecionada.includes("Série A") || compSelecionada.includes("Série B")) {
      if (pos <= 8) return "bg-[#0055cc] text-white font-bold";
      if (pos === 18) return "bg-[#d97706] text-white font-bold";
      if (pos >= 19) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Campeonato Brasileiro - Série C") return pos <= 4 ? "bg-[#0055cc] text-white font-bold" : "bg-[#d97706] text-white font-bold";
    if (compSelecionada === "Campeonato Brasileiro - Série D") return pos <= 2 ? "bg-[#0055cc] text-white font-bold" : "bg-[#002244]";
    if (compSelecionada.startsWith("Liga Nacional - ")) {
      if (pos === 1) return "bg-[#0055cc] text-white font-bold";
      if (pos >= 15) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada.startsWith("2ª Divisão - ")) return pos <= 2 ? "bg-[#0055cc] text-white font-bold" : "bg-[#002244]";
    if (compSelecionada === "Campeonato São Paulo") {
      if (pos === 1) return "bg-[#0055cc] text-white font-bold";
      if (pos >= 15) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Campeonato Rio de Janeiro") {
      if (grupo !== "Classificação Geral (11j)" && pos === 1) return "bg-[#0055cc] text-white font-bold";
      if (grupo === "Classificação Geral (11j)" && pos === 12) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Campeonato Minas Gerais") {
      if (pos <= 4) return "bg-[#0055cc] text-white font-bold";
      if (pos >= 11) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada.startsWith("Campeonato ")) {
      const rebaixaDois = ["Acre", "Tocantins", "Amapá"].some((uf) => compSelecionada.includes(uf));
      if (pos <= 2) return "bg-[#0055cc] text-white font-bold";
      if (rebaixaDois ? pos >= 7 : pos === 8) return "bg-[#cc0000] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Copa Libertadores") {
      if (pos <= 2) return "bg-[#0055cc] text-white font-bold";
      if (pos === 3) return "bg-[#0d9488] text-white font-bold";
      return "bg-[#002244]";
    }
    if (compSelecionada === "Copa Mercosul") return pos === 1 ? "bg-[#0055cc] text-white font-bold" : "bg-[#002244]";
    return pos <= 2 ? "bg-[#0055cc] text-white font-bold" : "bg-[#002244]";
  }

  const listaExibida = tabelaPrevia || tabela;
  const gruposUnicos = Array.from(new Set(listaExibida.map((r) => r.grupo)));
  const isMataMata = compSelecionada.startsWith("Copa Nacional") || compSelecionada === "Copa do Brasil";


  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-2 flex flex-wrap justify-between items-center gap-2">
        <div className="flex flex-wrap gap-2 items-center">
          <button onClick={() => { setBlocoAtivo("BRASIL"); setCompSelecionada("Campeonato São Paulo"); }} className={`elifoot-btn ${blocoAtivo === "BRASIL" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}>🇧🇷 Brasil</button>
          <button onClick={() => { setBlocoAtivo("CONTINENTE"); setCompSelecionada("Copa Libertadores"); }} className={`elifoot-btn ${blocoAtivo === "CONTINENTE" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}>🌎 Continentes</button>
          <button onClick={() => { setBlocoAtivo("ESTRANGEIRO"); setCompSelecionada(`Liga Nacional - ${paisSelecionado}`); }} className={`elifoot-btn ${blocoAtivo === "ESTRANGEIRO" ? "ring-2 ring-[#ffd700]" : "opacity-80"}`}>🌐 Ligas Estrangeiras</button>
          <button onClick={inicializar2000} disabled={processando} className="elifoot-btn">{processando ? "Gerando..." : "⚡ Recriar Calendário 2000"}</button>
          <button onClick={executarAvancarFases} disabled={processando} className="elifoot-btn">{processando ? "Processando..." : "⚡ Avançar Fases"}</button>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => setDataAtual(Math.max(1, dataAtual - 1))} className="elifoot-btn">◀ Data Ant.</button>
          <span className="bg-[#001a33] border border-[#ffd700] px-3 py-1 font-bold text-[#ffd700]">DATA {dataAtual} / 54 ({dataAtual <= 27 ? "1º Sem" : "2º Sem"})</span>
          <button onClick={() => setDataAtual(Math.min(54, dataAtual + 1))} className="elifoot-btn">Próx. Data ▶</button>
        </div>
      </div>

      <div className="elifoot-box p-2 flex flex-wrap gap-2 items-center">
        {blocoAtivo === "BRASIL" && (
          <>
            <select value={compSelecionada.startsWith("Campeonato ") && !compSelecionada.includes("Brasileiro") ? compSelecionada : ""} onChange={(e) => e.target.value && setCompSelecionada(e.target.value)} className="bg-white text-black font-bold px-2 py-1">
              <option value="">-- Estaduais (27) --</option>
              {estaduaisLista.map((est) => <option key={est} value={est}>{est}</option>)}
            </select>
            <button onClick={() => setCompSelecionada("Copa do Brasil")} className="elifoot-btn">Copa do Brasil</button>
            <button onClick={() => setCompSelecionada("Campeonato Brasileiro - Série A")} className="elifoot-btn">Série A</button>
            <button onClick={() => setCompSelecionada("Campeonato Brasileiro - Série B")} className="elifoot-btn">Série B</button>
            <button onClick={() => setCompSelecionada("Campeonato Brasileiro - Série C")} className="elifoot-btn">Série C</button>
            <button onClick={() => setCompSelecionada("Campeonato Brasileiro - Série D")} className="elifoot-btn">Série D</button>
          </>
        )}
        {blocoAtivo === "CONTINENTE" && (
          <>
            <button onClick={() => setCompSelecionada("Copa Libertadores")} className="elifoot-btn">🏆 Libertadores</button>
            <button onClick={() => setCompSelecionada("Copa Mercosul")} className="elifoot-btn">🏆 Mercosul</button>
            <button onClick={() => setCompSelecionada("Liga dos Campeões da Europa")} className="elifoot-btn">🏆 Liga dos Campeões</button>
            <button onClick={() => setCompSelecionada("Copa da UEFA")} className="elifoot-btn">🏆 Copa da UEFA</button>
            <button onClick={() => setCompSelecionada("Copa Intertoto")} className="elifoot-btn">🏆 Copa Intertoto</button>
            <button onClick={() => setCompSelecionada("Mundial de Clubes")} className="elifoot-btn">🌍 Mundial</button>
          </>
        )}
        {blocoAtivo === "ESTRANGEIRO" && (
          <>
            <select value={paisSelecionado} onChange={(e) => { setPaisSelecionado(e.target.value); setCompSelecionada(`Liga Nacional - ${e.target.value}`); }} className="bg-white text-black font-bold px-2 py-1">
              {PAISES_DETALHADOS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <button onClick={() => setCompSelecionada(`Liga Nacional - ${paisSelecionado}`)} className="elifoot-btn">1ª Divisão</button>
            <button onClick={() => setCompSelecionada(`2ª Divisão - ${paisSelecionado}`)} className="elifoot-btn">2ª Divisão</button>
            <button onClick={() => setCompSelecionada(`Copa Nacional - ${paisSelecionado}`)} className="elifoot-btn">Copa Nacional</button>
          </>
        )}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-5 elifoot-box p-3 space-y-2">
          <div className="flex justify-between items-center border-b border-[#5c9ead] pb-1">
            <h2 className="text-[#ffd700] font-bold">JOGOS — DATA {dataAtual}</h2>
            <div className="flex gap-1">
              <button onClick={calcularPreviaRodada} disabled={processando || partidas.length === 0} className="elifoot-btn">Calcular Prévia</button>
              <button onClick={confirmarRodada} disabled={!tabelaPrevia} className="elifoot-btn">Confirmar</button>
            </div>
          </div>

          {partidas.length === 0 ? (
            <p className="text-gray-300 py-4">Nenhum jogo desta competição nesta data.</p>
          ) : (
            <div className="space-y-2">
              {partidas.map((p, idx) => (
                <div key={p.id} className="bg-[#001a33] p-2 border border-[#004488] space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <a href={`/clubes/${p.mandante_id}`} className="font-bold text-right flex-1 hover:text-[#ffd700] underline">{p.mandante?.nome}</a>
                    <input type="number" value={p.gols_m_edit} onChange={(e) => { const l = [...partidas]; l[idx].gols_m_edit = e.target.value; setPartidas(l); }} className="bg-white text-black font-bold w-10 text-center py-0.5" />
                    <span className="text-[#ffd700] font-bold">x</span>
                    <input type="number" value={p.gols_v_edit} onChange={(e) => { const l = [...partidas]; l[idx].gols_v_edit = e.target.value; setPartidas(l); }} className="bg-white text-black font-bold w-10 text-center py-0.5" />
                    <a href={`/clubes/${p.visitante_id}`} className="font-bold text-left flex-1 hover:text-[#ffd700] underline">{p.visitante?.nome}</a>
                  </div>
                  {(p.arts_m?.length > 0 || p.arts_v?.length > 0) && (
                    <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-[#003366]">
                      <div className="text-right space-x-1">
                        {(p.arts_m || []).map((a: any, k: number) => (
                          <span key={k} className={a.tipo === "AMARELO" ? "text-[#ffd700] font-bold" : a.tipo === "AZUL" ? "text-[#60a5fa]" : "text-[#f87171]"}>
                            ⚽ {a.nome_exibicao}
                          </span>
                        ))}
                      </div>
                      <div className="text-left space-x-1">
                        {(p.arts_v || []).map((a: any, k: number) => (
                          <span key={k} className={a.tipo === "AMARELO" ? "text-[#ffd700] font-bold" : a.tipo === "AZUL" ? "text-[#60a5fa]" : "text-[#f87171]"}>
                            ⚽ {a.nome_exibicao}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex justify-between items-center pt-1 border-t border-[#003366] text-[10px]">
                    <div className="flex gap-1">
                      <button onClick={() => abrirTrocaCarta(p.mandante_id)} className="bg-[#004d00] px-1.5 py-0.5 text-[#90ee90]">🃏 Carta {p.mandante?.nome.slice(0, 3)}</button>
                      <button onClick={() => abrirTrocaCarta(p.visitante_id)} className="bg-[#004d00] px-1.5 py-0.5 text-[#90ee90]">🃏 Carta {p.visitante?.nome.slice(0, 3)}</button>
                    </div>
                    <a href={`/sumula/${p.id}`} className="bg-[#ffd700] text-black font-bold px-2 py-0.5">📋 Súmula</a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 elifoot-box p-3 space-y-3">
          <div className="flex justify-between items-center border-b border-[#5c9ead] pb-1">
            <h2 className="text-[#ffd700] font-bold uppercase">{compSelecionada} {tabelaPrevia ? "(PRÉVIA)" : ""}</h2>
            {ordemColuna.campo !== "PADRAO" && (
              <button onClick={() => clicarOrdenar("PADRAO")} className="bg-[#004d00] text-[#90ee90] px-2 py-0.5 text-[10px]">↺ Ordem Oficial</button>
            )}
          </div>

          {isMataMata ? (
            <div className="space-y-2">
              <p className="text-[#90ee90] font-bold">CONFRONTOS DA FASE ATUAL (MATA-MATA):</p>
              {todosJogosEdicao.filter((j) => j.rodada_fase.includes("Ida")).map((j) => (
                <div key={j.id} className="bg-[#001a33] p-2 border border-[#004488] flex justify-between items-center">
                  <span><b>{j.visitante?.nome}</b> (Melhor Ranking) × <b>{j.mandante?.nome}</b></span>
                  <span className="text-[#ffd700] text-[10px]">Datas {j.data_calendario} e {j.data_calendario + 2}</span>
                </div>
              ))}
            </div>
          ) : (
            gruposUnicos.map((nomeGrupo) => {
              const rowsGrupo = listaExibida.filter((r) => r.grupo === nomeGrupo);
              if (["Diretos Grupos", "Classificados Diretos"].includes(nomeGrupo)) {
                return (
                  <div key={nomeGrupo} className="space-y-1">
                    <h3 className="text-[#90ee90] font-bold">{nomeGrupo} (Aguardando Preliminar)</h3>
                    <div className="grid grid-cols-2 gap-1">
                      {rowsGrupo.map((r) => (
                        <div key={r.id} className="bg-[#001a33] px-2 py-1 border border-[#004488] font-bold">{r.clubes?.nome}</div>
                      ))}
                    </div>
                  </div>
                );
              }
              return (
                <div key={nomeGrupo} className="space-y-1">
                  {nomeGrupo !== "UNICO" && <h3 className="text-[#90ee90] font-bold">{nomeGrupo}</h3>}
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#003366] text-[#ffd700]">
                        <th className="p-1">#</th>
                        <th onClick={() => clicarOrdenar("NOME")} className="p-1 cursor-pointer">Clube</th>
                        <th onClick={() => clicarOrdenar("pontos")} className="p-1 cursor-pointer text-center">P</th>
                        <th onClick={() => clicarOrdenar("jogos")} className="p-1 cursor-pointer text-center">J</th>
                        <th onClick={() => clicarOrdenar("vitorias")} className="p-1 cursor-pointer text-center">V</th>
                        <th onClick={() => clicarOrdenar("empates")} className="p-1 cursor-pointer text-center">E</th>
                        <th onClick={() => clicarOrdenar("derrotas")} className="p-1 cursor-pointer text-center">D</th>
                        <th onClick={() => clicarOrdenar("gols_pro")} className="p-1 cursor-pointer text-center">GP</th>
                        <th onClick={() => clicarOrdenar("gols_contra")} className="p-1 cursor-pointer text-center">GC</th>
                        <th onClick={() => clicarOrdenar("SG")} className="p-1 cursor-pointer text-center">SG</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rowsGrupo.map((r, i) => {
                        const pos = i + 1;
                        const diff = r.pos_antes ? r.pos_antes - pos : 0;
                        return (
                          <tr key={r.id} className={`${corPosicao(pos, rowsGrupo.length, nomeGrupo)} border-b border-[#004488]`}>
                            <td className="p-1">{pos}º{diff > 0 && <span className="text-[#90ee90] ml-1">▲</span>}{diff < 0 && <span className="text-[#ff8080] ml-1">▼</span>}</td>
                            <td className="p-1"><a href={`/clubes/${r.clube_id}`} className="hover:underline">{r.clubes?.nome}</a></td>
                            <td className="p-1 text-center font-bold">{r.pontos}</td>
                            <td className="p-1 text-center">{r.jogos}</td>
                            <td className="p-1 text-center">{r.vitorias}</td>
                            <td className="p-1 text-center">{r.empates}</td>
                            <td className="p-1 text-center">{r.derrotas}</td>
                            <td className="p-1 text-center">{r.gols_pro}</td>
                            <td className="p-1 text-center">{r.gols_contra}</td>
                            <td className="p-1 text-center">{r.gols_pro - r.gols_contra}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
