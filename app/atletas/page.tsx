"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

interface PassagemEdit {
  ano: number;
  semestre: 1 | 2;
  clube_id: number;
  clube_nome: string;
  numero_camisa: number | "";
  is_emprestimo?: boolean;
  origem_id?: number | null;
}

export default function BancoAtletasPage() {
  const [atletas, setAtletas] = useState<any[]>([]);
  const [clubes, setClubes] = useState<any[]>([]);
    const [busca, setBusca] = useState("");
  const [filtroPos, setFiltroPos] = useState("TODAS");
  const [filtroStatus, setFiltroStatus] = useState("TODOS");
  const [anoFiltro, setAnoFiltro] = useState(2000);
  const [semestreFiltro, setSemestreFiltro] = useState<1 | 2>(1);
  const [ordemLista, setOrdemLista] = useState<{ campo: string; asc: boolean }>({ campo: "NOME", asc: true });

  function clicarOrdemLista(campo: string) {
    setOrdemLista((prev) => ({
      campo,
      asc: prev.campo === campo ? !prev.asc : true,
    }));
  }

  const [nome, setNome] = useState("");
  const [anoNasc, setAnoNasc] = useState(1978);
  const [nacionalidade, setNacionalidade] = useState("BRA");
  const [posPrincipal, setPosPrincipal] = useState("MC");
  const [posDetalhada, setPosDetalhada] = useState("M C");
  const [carreiraEdit, setCarreiraEdit] = useState<PassagemEdit[]>([]);
  const [avisosOgol, setAvisosOgol] = useState<string[]>([]);

  const [urlOgol, setUrlOgol] = useState("");
  const [textoColadoOgol, setTextoColadoOgol] = useState("");
  const [carregandoOgol, setCarregandoOgol] = useState(false);
  const [loteElenco, setLoteElenco] = useState<any[]>([]);
  const [clubeLoteId, setClubeLoteId] = useState<number>(0);
  const [anoLote, setAnoLote] = useState<number>(2000);

  const [editandoAtleta, setEditandoAtleta] = useState<any | null>(null);
  const [deParaClubes, setDeParaClubes] = useState<Record<string, number>>({});
  const [deOrigemNome, setDeOrigemNome] = useState("");
  const [paraDestinoId, setParaDestinoId] = useState<number>(0);

  useEffect(() => {
    const salvo = localStorage.getItem("de_para_clubes_ogol");
    if (salvo) setDeParaClubes(JSON.parse(salvo));
    supabase.from("clubes").select("id, nome").order("nome").then(({ data }) => {
      if (data) setClubes(data);
    });
  }, []);

  useEffect(() => {
    carregarAtletas();
  }, [anoFiltro, semestreFiltro]);

  async function carregarAtletas() {
    const [{ data: ats }, { data: carrs }, { data: pars }] = await Promise.all([
      supabase.from("atletas").select("*").order("nome", { ascending: true }),
      supabase.from("carreiras_semestrais").select("*, clubes:clube_id(nome), origem:clube_origem_emprestimo_id(nome)"),
      supabase.from("paralelos_70").select("atleta_id, nome_paralelo_70, ano, semestre"),
    ]);

    const carrPorAtleta: Record<number, any[]> = {};
    (carrs || []).forEach((c: any) => {
      if (!carrPorAtleta[c.atleta_id]) carrPorAtleta[c.atleta_id] = [];
      carrPorAtleta[c.atleta_id].push(c);
    });

    const parPorAtleta: Record<number, any[]> = {};
    (pars || []).forEach((p: any) => {
      if (!parPorAtleta[p.atleta_id]) parPorAtleta[p.atleta_id] = [];
      parPorAtleta[p.atleta_id].push(p);
    });

    setAtletas(
      (ats || []).map((a: any) => ({
        ...a,
        carreiras_semestrais: carrPorAtleta[a.id] || [],
        paralelos_70: parPorAtleta[a.id] || [],
      }))
    );
  }

    function normTxt(s: string) {
    return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }

  function resolverClubeId(nomeRaw: string): { id: number; nome: string } {
    const limpo = normTxt(nomeRaw);
    if (!limpo) return { id: 0, nome: "" };
    for (const [orig, destId] of Object.entries(deParaClubes)) {
      if (normTxt(orig) === limpo) {
        const alvo = clubes.find((c) => c.id === destId);
        if (alvo) return { id: alvo.id, nome: alvo.nome };
      }
    }
    const aliasesOgol: Record<string, string> = {
      "america-rj": "américa-rj",
      "america-mg": "américa mineiro",
      "america-sp": "américa-sp",
      "atletico-mg": "atlético mineiro",
      "atletico-pr": "athletico paranaense",
      "athletico-pr": "athletico paranaense",
      "botafogo-rj": "botafogo",
      "vasco": "vasco da gama",
      "sport": "sport recife",
      "operario-ms": "operário-ms",
    };
    const alvoAlias = aliasesOgol[limpo] || limpo;
    const exato = clubes.find((c) => normTxt(c.nome) === alvoAlias);
    if (exato) return { id: exato.id, nome: exato.nome };

    const temUf = /-(rj|sp|mg|rs|pr|sc|ba|pe|ce|go|pa|ms|mt|al|rn|pb|se|pi|ma|am|es|df)$/.test(alvoAlias);
    if (!temUf) {
      const parcial = clubes.find((c) => normTxt(c.nome).startsWith(alvoAlias));
      if (parcial) return { id: parcial.id, nome: parcial.nome };
    }
    return { id: 0, nome: nomeRaw };
  }


  function salvarRegraDePara() {
    if (!deOrigemNome.trim() || !paraDestinoId) return;
    const atualizado = { ...deParaClubes, [deOrigemNome.toLowerCase().trim()]: paraDestinoId };
    setDeParaClubes(atualizado);
    localStorage.setItem("de_para_clubes_ogol", JSON.stringify(atualizado));
    setDeOrigemNome("");
  }
  async function importarDaUrlOgol(urlCustom?: string) {
    const alvo = (urlCustom || urlOgol).trim();
    if (!alvo && !textoColadoOgol.trim()) return;
    setCarregandoOgol(true);
    setAvisosOgol([]);

    try {
      const res = await fetch("/api/ogol", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: alvo, textoColado: textoColadoOgol }),
      });
      const json = await res.json();
      if (!res.ok) {
        alert(json.error || "Erro ao ler página do oGol.");
        setCarregandoOgol(false);
        return;
      }

      if (json.tipo === "JOGADOR") {
        const at = json.atleta;
        setLoteElenco([]);
        setNome(at.nome);
        setAnoNasc(at.ano_nascimento);
        setNacionalidade(at.nacionalidade);
        setPosPrincipal(at.posicao_principal);
        setPosDetalhada(at.posicoes_detalhadas?.texto || "M C");

        const porAno: Record<number, { clube: string; origem: string; jogos: number; obs: string }[]> = {};
        for (const h of at.historicoBruto || []) {
          const anoSim = h.anoReal + 30;
          if (!porAno[anoSim]) porAno[anoSim] = [];
          porAno[anoSim].push({ clube: h.clube, origem: h.origem || "", jogos: h.jogos, obs: h.obs });
        }

        const novosAvisos: string[] = [];
        const passagens: PassagemEdit[] = [];

        Object.keys(porAno)
          .map(Number)
          .sort((a, b) => a - b)
          .forEach((anoSim) => {
            const lista = porAno[anoSim];
            const montarItem = (item: any, sem: 1 | 2): PassagemEdit => {
              const c = resolverClubeId(item.clube);
              const orig = item.origem ? resolverClubeId(item.origem) : null;
              return {
                ano: anoSim,
                semestre: sem,
                clube_id: c.id,
                clube_nome: c.nome,
                numero_camisa: "",
                is_emprestimo: item.obs === "Empréstimo" || Boolean(item.origem),
                origem_id: orig && orig.id > 0 ? orig.id : null,
              };
            };

            if (lista.length === 1) {
              passagens.push(montarItem(lista[0], 1), montarItem(lista[0], 2));
            } else if (lista.length === 2) {
              passagens.push(montarItem(lista[1], 1), montarItem(lista[0], 2));
            } else if (lista.length >= 3) {
              novosAvisos.push(
                `⚠️ Ano ${anoSim} (${anoSim - 30} real): ${lista.length} clubes encontrados (${lista.map((x) => `${x.clube} [${x.jogos}j]`).join(", ")}). Selecionados os 2 com mais jogos — ajuste livremente abaixo!`
              );
              const top2 = [...lista].sort((a, b) => b.jogos - a.jogos).slice(0, 2);
              passagens.push(montarItem(top2[1], 1), montarItem(top2[0], 2));
            }
          });

        setAvisosOgol(novosAvisos);
        setCarreiraEdit(passagens);
      } else if (json.tipo === "ELENCO") {
        setLoteElenco(json.elenco || []);
        setAnoLote(json.anoSimulacao || 2000);
        const cMatch = resolverClubeId(json.clubeNome || "");
        setClubeLoteId(cMatch.id);
      }
    } finally {
      setCarregandoOgol(false);
    }
  }

  function inverterSemestresAno(lista: PassagemEdit[], anoAlvo: number): PassagemEdit[] {
    const s1 = lista.find((p) => p.ano === anoAlvo && p.semestre === 1);
    const s2 = lista.find((p) => p.ano === anoAlvo && p.semestre === 2);
    if (!s1 || !s2) return lista;
    return lista.map((p) => {
      if (p.ano !== anoAlvo) return p;
      if (p.semestre === 1) return { ...s2, semestre: 1 };
      return { ...s1, semestre: 2 };
    });
  }

  async function gravarPassagensAtleta(atletaIdAlvo: number, listaPassagens: PassagemEdit[]) {
    await supabase.from("carreiras_semestrais").delete().eq("atleta_id", atletaIdAlvo);
    const rowsCarreira = listaPassagens
      .filter((p) => p.clube_id > 0)
      .map((p) => ({
        atleta_id: atletaIdAlvo,
        clube_id: p.clube_id,
        ano: p.ano,
        semestre: p.semestre,
        numero_camisa: p.numero_camisa === "" ? null : Number(p.numero_camisa),
        tipo_vinculo: p.is_emprestimo ? "EMPRESTIMO" : "DEFINITIVO",
        clube_origem_emprestimo_id: p.is_emprestimo && p.origem_id ? p.origem_id : null,
      }));
    if (rowsCarreira.length > 0) {
      await supabase.from("carreiras_semestrais").insert(rowsCarreira);
    }
  }

  async function cadastrarAtleta(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;

    const { data: existentes } = await supabase
      .from("atletas")
      .select("id, nome, ano_nascimento")
      .ilike("nome", nome.trim());

    let atletaIdFinal: number | null = null;

    if (existentes && existentes.length > 0) {
      const sobrescrever = window.confirm(
        `⚠️ "${existentes[0].nome}" já existe no banco!\n\n• Clique em OK para SOBRESCREVER / ATUALIZAR a ficha e carreira dele (sem duplicar).\n• Clique em CANCELAR para criar um novo registro duplicado.`
      );
      if (sobrescrever) {
        atletaIdFinal = existentes[0].id;
        await supabase
          .from("atletas")
          .update({
            ano_nascimento: anoNasc,
            nacionalidade: nacionalidade.toUpperCase(),
            posicao_principal: posPrincipal,
            posicoes_detalhadas: { texto: posDetalhada },
          })
          .eq("id", atletaIdFinal);
      }
    }

    if (!atletaIdFinal) {
      const { data: novoAtleta, error } = await supabase
        .from("atletas")
        .insert({
          nome: nome.trim(),
          ano_nascimento: anoNasc,
          nacionalidade: nacionalidade.toUpperCase(),
          posicao_principal: posPrincipal,
          posicoes_detalhadas: { texto: posDetalhada },
        })
        .select()
        .single();
      if (error || !novoAtleta) return alert(`Erro ao salvar atleta: ${error?.message}`);
      atletaIdFinal = novoAtleta.id;
    }

    await gravarPassagensAtleta(atletaIdFinal, carreiraEdit);
    setNome("");
    setTextoColadoOgol("");
    setCarreiraEdit([]);
    setAvisosOgol([]);
    carregarAtletas();
    alert("✅ Atleta e carreira semestral salvos com sucesso!");
  }

  async function salvarLoteElenco() {
    const selecionados = loteElenco.filter((j) => j.selecionado);
    if (selecionados.length === 0 || !clubeLoteId) return alert("Selecione o clube e ao menos 1 jogador!");

    for (const j of selecionados) {
      const { data: jaExiste } = await supabase.from("atletas").select("id").ilike("nome", j.nome.trim()).limit(1);
      let idAt = jaExiste?.[0]?.id;

      if (idAt) {
        await supabase
          .from("atletas")
          .update({
            ano_nascimento: j.ano_nascimento,
            posicao_principal: j.posicao_principal,
            posicoes_detalhadas: j.posicoes_detalhadas,
          })
          .eq("id", idAt);
      } else {
        const { data: novoAt } = await supabase
          .from("atletas")
          .insert({
            nome: j.nome.trim(),
            ano_nascimento: j.ano_nascimento,
            nacionalidade: j.nacionalidade,
            posicao_principal: j.posicao_principal,
            posicoes_detalhadas: j.posicoes_detalhadas,
          })
          .select()
          .single();
        idAt = novoAt?.id;
      }

      if (idAt) {
        await supabase.from("carreiras_semestrais").upsert(
          [
            { atleta_id: idAt, clube_id: clubeLoteId, ano: anoLote, semestre: 1, numero_camisa: j.numero_camisa || null },
            { atleta_id: idAt, clube_id: clubeLoteId, ano: anoLote, semestre: 2, numero_camisa: j.numero_camisa || null },
          ],
          { onConflict: "atleta_id,ano,semestre" }
        );
      }
    }

    setLoteElenco([]);
    setTextoColadoOgol("");
    carregarAtletas();
    alert(`✅ ${selecionados.length} atletas do elenco gravados/atualizados!`);
  }

  async function excluirAtleta(id: number, nomeAt: string) {
    if (!window.confirm(`🗑️ Excluir permanentemente "${nomeAt}" do banco?`)) return;
    await supabase.from("carreiras_semestrais").delete().eq("atleta_id", id);
    await supabase.from("paralelos_70").delete().eq("atleta_id", id);
    await supabase.from("atletas").delete().eq("id", id);
    carregarAtletas();
  }

  async function salvarEdicaoAtletaExistente() {
    if (!editandoAtleta) return;
    await supabase
      .from("atletas")
      .update({
        nome: editandoAtleta.nome.trim(),
        ano_nascimento: editandoAtleta.ano_nascimento,
        nacionalidade: editandoAtleta.nacionalidade.toUpperCase(),
        posicao_principal: editandoAtleta.posicao_principal,
        posicoes_detalhadas: { texto: editandoAtleta.pos_texto },
      })
      .eq("id", editandoAtleta.id);

    await gravarPassagensAtleta(editandoAtleta.id, editandoAtleta.passagens);
    setEditandoAtleta(null);
    carregarAtletas();
    alert("✅ Ficha e carreira semestral atualizadas!");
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

    const ORDEM_POS_MAP: Record<string, number> = { G: 1, LD: 2, Z: 3, LE: 4, V: 5, MC: 6, M: 7, A: 8 };

  const filtrados = atletas
    .filter((a) => {
      const q = busca.toLowerCase().trim();
      const matchOrig = a.nome.toLowerCase().includes(q);
      const matchPar = a.paralelos_70?.some((p: any) => p.nome_paralelo_70.toLowerCase().includes(q));
      const matchPos = filtroPos === "TODAS" || a.posicao_principal === filtroPos;
      const passagemAtual = a.carreiras_semestrais?.find((c: any) => c.ano === anoFiltro && c.semestre === semestreFiltro);
      const matchStatus =
        filtroStatus === "TODOS" ||
        (filtroStatus === "SEM_CLUBE" && !passagemAtual) ||
        (filtroStatus === "COM_CLUBE" && Boolean(passagemAtual));
      return (matchOrig || matchPar) && matchPos && matchStatus;
    })
    .sort((a, b) => {
      let res = 0;
      if (ordemLista.campo === "POS") res = (ORDEM_POS_MAP[a.posicao_principal] || 9) - (ORDEM_POS_MAP[b.posicao_principal] || 9);
      else if (ordemLista.campo === "IDADE") res = (b.ano_nascimento || 0) - (a.ano_nascimento || 0);
      else if (ordemLista.campo === "CLUBE") {
        const cA = a.carreiras_semestrais?.find((c: any) => c.ano === anoFiltro && c.semestre === semestreFiltro)?.clubes?.nome || "zzz";
        const cB = b.carreiras_semestrais?.find((c: any) => c.ano === anoFiltro && c.semestre === semestreFiltro)?.clubes?.nome || "zzz";
        res = cA.localeCompare(cB);
      } else {
        res = (a.nome || "").localeCompare(b.nome || "");
      }
      return ordemLista.asc ? res : -res;
    });


  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-3 space-y-2">
        <h2 className="text-[#ffd700] font-bold border-b border-[#5c9ead] pb-1">
          🌐 IMPORTAR DO OGOL (ATLETA INDIVIDUAL OU ELENCO EM BLOCO • CONVERSÃO +30 ANOS)
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="URL opcional (ex: .../jogador/joel-mendes/119687 ou .../equipe/santos?epoca_id=99)"
            value={urlOgol}
            onChange={(e) => setUrlOgol(e.target.value)}
            className="bg-white text-black px-2 py-1 flex-1 min-w-[260px]"
          />
          <button type="button" onClick={() => importarDaUrlOgol()} disabled={carregandoOgol} className="elifoot-btn">
            {carregandoOgol ? "Lendo oGol..." : "📥 Extrair Dados do oGol"}
          </button>
        </div>
        <textarea
          rows={2}
          placeholder="Cole aqui o Ctrl+A / Ctrl+C da página do jogador ou elenco no oGol..."
          value={textoColadoOgol}
          onChange={(e) => setTextoColadoOgol(e.target.value)}
          className="bg-white text-black px-2 py-1 w-full text-[11px]"
        />

        <div className="bg-[#001a33] p-2 border border-[#004488] flex flex-wrap items-center gap-2">
          <span className="text-[#90ee90] font-bold">🔀 De-Para Automático:</span>
          <input type="text" placeholder="Nome no oGol (ex: América-RJ)" value={deOrigemNome} onChange={(e) => setDeOrigemNome(e.target.value)} className="bg-white text-black px-2 py-0.5" />
          <span>→</span>
          <select value={paraDestinoId} onChange={(e) => setParaDestinoId(Number(e.target.value))} className="bg-white text-black px-2 py-0.5 font-bold">
            <option value={0}>-- Clube no Jogo --</option>
            {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <button type="button" onClick={salvarRegraDePara} className="bg-[#004d00] text-[#90ee90] px-2 py-0.5 font-bold">+ Salvar Regra</button>
          {Object.entries(deParaClubes).map(([orig, destId]) => {
            const dest = clubes.find((c) => c.id === destId);
            return (
              <span key={orig} className="bg-[#003366] text-[#ffd700] px-2 py-0.5 flex items-center gap-1">
                {orig} → {dest?.nome}
                <button type="button" onClick={() => { const copia = { ...deParaClubes }; delete copia[orig]; setDeParaClubes(copia); localStorage.setItem("de_para_clubes_ogol", JSON.stringify(copia)); }} className="text-[#ff8080] font-bold ml-1">✕</button>
              </span>
            );
          })}
        </div>
        {loteElenco.length > 0 && (
          <div className="bg-[#001a33] p-2 border border-[#ffd700] space-y-2 mt-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <span className="text-[#ffd700] font-bold">ELENCO DETECTADO ({loteElenco.length} ATLETAS):</span>
              <div className="flex flex-wrap gap-2 items-center">
                <select value={clubeLoteId} onChange={(e) => setClubeLoteId(Number(e.target.value))} className="bg-white text-black px-2 py-1 font-bold">
                  <option value={0}>-- Selecione o Clube --</option>
                  {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                <input type="number" value={anoLote} onChange={(e) => setAnoLote(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-20 font-bold" />
                <button type="button" onClick={salvarLoteElenco} className="elifoot-btn">💾 Salvar / Atualizar em Bloco</button>
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1">
              {loteElenco.map((j, idx) => (
                <div key={idx} className="flex items-center justify-between bg-[#002244] px-2 py-1 border border-[#004488]">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={j.selecionado} onChange={(e) => { const l = [...loteElenco]; l[idx].selecionado = e.target.checked; setLoteElenco(l); }} />
                    <span className="text-[#ffd700] font-bold w-8">{j.posicao_principal}</span>
                    <span className="font-bold">{j.nome}</span>
                    <span className="text-gray-300">(Nasc. conv: {j.ano_nascimento})</span>
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <form onSubmit={cadastrarAtleta} className="elifoot-box p-3 space-y-2">
        <h2 className="text-[#ffd700] font-bold border-b border-[#5c9ead] pb-1">
          ➕ FICHA DO ATLETA (BASE ANOS 70 = VERMELHO ATÉ CONVERSÃO)
        </h2>

        {avisosOgol.map((av, i) => (
          <div key={i} className="bg-[#78350f] border border-[#ffd700] text-[#fef08a] p-2 font-bold">{av}</div>
        ))}

        <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
          <input type="text" placeholder="Nome do Atleta" value={nome} onChange={(e) => setNome(e.target.value)} className="bg-white text-black px-2 py-1 font-bold md:col-span-2" required />
          <input type="number" placeholder="Ano Nasc. (+30y)" value={anoNasc} onChange={(e) => setAnoNasc(Number(e.target.value))} className="bg-white text-black px-2 py-1" required />
          <input type="text" placeholder="País" value={nacionalidade} onChange={(e) => setNacionalidade(e.target.value)} className="bg-white text-black px-2 py-1 uppercase" maxLength={3} />
          <select value={posPrincipal} onChange={(e) => { const p = e.target.value; setPosPrincipal(p); if (p === "G") setPosDetalhada("GK (C)"); if (p === "A") setPosDetalhada("PL (C)"); }} className="bg-white text-black px-2 py-1 font-bold">
            {["G", "LD", "Z", "LE", "V", "MC", "M", "A"].map((pos) => <option key={pos} value={pos}>{pos}</option>)}
          </select>
          <input type="text" placeholder="Detalhada" value={posDetalhada} onChange={(e) => setPosDetalhada(e.target.value)} className="bg-white text-black px-2 py-1" />
        </div>

        <div className="bg-[#001a33] p-2 border border-[#004488] space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-[#90ee90] font-bold">LINHA DO TEMPO SEMESTRAL (EDITÁVEL):</span>
            <button type="button" onClick={() => setCarreiraEdit([...carreiraEdit, { ano: 2000, semestre: 1, clube_id: 0, clube_nome: "", numero_camisa: "", is_emprestimo: false, origem_id: null }])} className="bg-[#004d00] text-[#90ee90] px-2 py-0.5 font-bold">+ Adicionar Semestre</button>
          </div>
          {carreiraEdit.map((p, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2 pt-1">
              <input type="number" value={p.ano} onChange={(e) => { const l = [...carreiraEdit]; l[idx].ano = Number(e.target.value); setCarreiraEdit(l); }} className="bg-white text-black px-2 py-0.5 w-20 font-bold" />
              <select value={p.semestre} onChange={(e) => { const l = [...carreiraEdit]; l[idx].semestre = Number(e.target.value) as 1 | 2; setCarreiraEdit(l); }} className="bg-white text-black px-2 py-0.5 font-bold">
                <option value={1}>1º Sem</option>
                <option value={2}>2º Sem</option>
              </select>
              <select value={p.clube_id} onChange={(e) => { const l = [...carreiraEdit]; l[idx].clube_id = Number(e.target.value); setCarreiraEdit(l); }} className={`px-2 py-0.5 font-bold flex-1 ${p.clube_id === 0 ? "bg-[#fef08a] text-black" : "bg-white text-black"}`}>
                <option value={0}>[Sem Clube]{p.clube_nome ? ` (oGol: ${p.clube_nome})` : ""}</option>
                {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <label className="flex items-center gap-1 text-[#ffd700]">
                <input type="checkbox" checked={!!p.is_emprestimo} onChange={(e) => { const l = [...carreiraEdit]; l[idx].is_emprestimo = e.target.checked; setCarreiraEdit(l); }} />
                emp
              </label>
              {p.is_emprestimo && (
                <select value={p.origem_id || 0} onChange={(e) => { const l = [...carreiraEdit]; l[idx].origem_id = Number(e.target.value) || null; setCarreiraEdit(l); }} className="bg-white text-black px-2 py-0.5">
                  <option value={0}>-- Clube Origem --</option>
                  {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              )}
              <button type="button" onClick={() => setCarreiraEdit(inverterSemestresAno(carreiraEdit, p.ano))} className="bg-[#003366] text-[#ffd700] px-2 py-0.5">⇄ Inverter</button>
              <button type="button" onClick={() => setCarreiraEdit(carreiraEdit.filter((_, i) => i !== idx))} className="bg-[#7f1d1d] text-white px-2 py-0.5">✕</button>
            </div>
          ))}
        </div>

        <button type="submit" className="elifoot-btn">💾 Salvar Atleta e Carreira</button>
      </form>
      {editandoAtleta && (
        <div className="elifoot-box p-3 border-2 border-[#ffd700] space-y-2">
          <div className="flex justify-between items-center">
            <h3 className="text-[#ffd700] font-bold">✏️ EDITANDO CARREIRA: {editandoAtleta.nome}</h3>
            <button onClick={() => setEditandoAtleta(null)} className="bg-[#7f1d1d] text-white px-2 py-0.5">Fechar</button>
          </div>
          <div className="flex flex-wrap gap-2">
            <input type="text" value={editandoAtleta.nome} onChange={(e) => setEditandoAtleta({ ...editandoAtleta, nome: e.target.value })} className="bg-white text-black px-2 py-1 font-bold" />
            <input type="number" value={editandoAtleta.ano_nascimento} onChange={(e) => setEditandoAtleta({ ...editandoAtleta, ano_nascimento: Number(e.target.value) })} className="bg-white text-black px-2 py-1 w-24" />
            <select value={editandoAtleta.posicao_principal} onChange={(e) => setEditandoAtleta({ ...editandoAtleta, posicao_principal: e.target.value })} className="bg-white text-black px-2 py-1 font-bold">
              {["G", "LD", "Z", "LE", "V", "MC", "M", "A"].map((pos) => <option key={pos} value={pos}>{pos}</option>)}
            </select>
            <button type="button" onClick={() => setEditandoAtleta({ ...editandoAtleta, passagens: [...editandoAtleta.passagens, { ano: anoFiltro, semestre: semestreFiltro, clube_id: 0, clube_nome: "", numero_camisa: "", is_emprestimo: false, origem_id: null }] })} className="bg-[#004d00] text-[#90ee90] px-2 py-1 font-bold">+ Novo Semestre</button>
          </div>

          {editandoAtleta.passagens.map((p: PassagemEdit, idx: number) => (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <input type="number" value={p.ano} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].ano = Number(e.target.value); setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} className="bg-white text-black px-2 py-0.5 w-20 font-bold" />
              <select value={p.semestre} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].semestre = Number(e.target.value) as 1 | 2; setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} className="bg-white text-black px-2 py-0.5 font-bold">
                <option value={1}>1º Sem</option>
                <option value={2}>2º Sem</option>
              </select>
              <select value={p.clube_id} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].clube_id = Number(e.target.value); setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} className={`px-2 py-0.5 font-bold flex-1 ${p.clube_id === 0 ? "bg-[#fef08a] text-black" : "bg-white text-black"}`}>
                <option value={0}>[Sem Clube]</option>
                {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <label className="flex items-center gap-1 text-[#ffd700]">
                <input type="checkbox" checked={!!p.is_emprestimo} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].is_emprestimo = e.target.checked; setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} />
                emp
              </label>
              {p.is_emprestimo && (
                <select value={p.origem_id || 0} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].origem_id = Number(e.target.value) || null; setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} className="bg-white text-black px-2 py-0.5">
                  <option value={0}>-- Clube Origem --</option>
                  {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
              )}
              <button type="button" onClick={() => setEditandoAtleta({ ...editandoAtleta, passagens: inverterSemestresAno(editandoAtleta.passagens, p.ano) })} className="bg-[#003366] text-[#ffd700] px-2 py-0.5">⇄ Inverter</button>
              <button type="button" onClick={() => setEditandoAtleta({ ...editandoAtleta, passagens: editandoAtleta.passagens.filter((_: any, i: number) => i !== idx) })} className="bg-[#7f1d1d] text-white px-2 py-0.5">✕</button>
            </div>
          ))}
          <button type="button" onClick={salvarEdicaoAtletaExistente} className="elifoot-btn">💾 Salvar Alterações</button>
        </div>
      )}
      <div className="elifoot-box p-3 space-y-2">
        <div className="flex flex-wrap justify-between items-center gap-2 border-b border-[#5c9ead] pb-2">
          <h2 className="text-[#ffd700] font-bold">📋 BANCO GERAL DE ATLETAS ({filtrados.length})</h2>
          <div className="flex flex-wrap gap-2">
            <input type="number" value={anoFiltro} onChange={(e) => setAnoFiltro(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-20 font-bold" />
            <select value={semestreFiltro} onChange={(e) => setSemestreFiltro(Number(e.target.value) as 1 | 2)} className="bg-white text-black px-2 py-1 font-bold">
              <option value={1}>1º Semestre</option>
              <option value={2}>2º Semestre</option>
            </select>
            <input type="text" placeholder="Buscar original 70s ou paralelo 2000..." value={busca} onChange={(e) => setBusca(e.target.value)} className="bg-white text-black px-2 py-1 w-56" />
            <select value={filtroPos} onChange={(e) => setFiltroPos(e.target.value)} className="bg-white text-black px-2 py-1">
              <option value="TODAS">Todas Posições</option>
              {["G", "LD", "Z", "LE", "V", "MC", "M", "A"].map((pos) => <option key={pos} value={pos}>{pos}</option>)}
            </select>
            <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value)} className="bg-white text-black px-2 py-1">
              <option value="TODOS">Todos Elencos</option>
              <option value="SEM_CLUBE">[Sem Clube]</option>
              <option value="COM_CLUBE">Com Clube</option>
            </select>
          </div>
        </div>

        <table className="w-full text-left border-collapse">
                    <thead>
            <tr className="bg-[#001a33] text-[#ffd700]">
              <th onClick={() => clicarOrdemLista("POS")} className="p-1.5 cursor-pointer hover:underline">Pos ⇅</th>
              <th onClick={() => clicarOrdemLista("NOME")} className="p-1.5 cursor-pointer hover:underline">Atleta (🔴 Base 70s / 🔵 Paralelo) ⇅</th>
              <th onClick={() => clicarOrdemLista("IDADE")} className="p-1.5 text-center cursor-pointer hover:underline">Idade ({anoFiltro}-S{semestreFiltro}) ⇅</th>
              <th onClick={() => clicarOrdemLista("CLUBE")} className="p-1.5 cursor-pointer hover:underline">Clube ({anoFiltro}-S{semestreFiltro}) ⇅</th>
              <th className="p-1.5 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtrados.map((a) => {
              const idade = semestreFiltro === 1 ? anoFiltro - a.ano_nascimento - 1 : anoFiltro - a.ano_nascimento;
              const passagem = a.carreiras_semestrais?.find((c: any) => c.ano === anoFiltro && c.semestre === semestreFiltro);
              const paralelo = a.paralelos_70?.find((p: any) => p.ano === anoFiltro && p.semestre === semestreFiltro);

              return (
                <tr key={a.id} className="border-b border-[#004488] hover:bg-[#004488]">
                  <td className="p-1.5 font-bold text-[#ffd700]">{a.posicao_principal}</td>
                  <td className="p-1.5 font-bold">
                    <a href={`/atletas/${a.id}`} className="underline hover:text-[#ffd700]">
                      {paralelo ? (
                        <span className="text-[#60a5fa]">{paralelo.nome_paralelo_70} <span className="text-gray-400 text-[10px]">({a.nome})</span></span>
                      ) : (
                        <span className="text-[#f87171]">{a.nome}</span>
                      )}
                    </a>
                    {bandeira(a.nacionalidade)}
                  </td>
                  <td className="p-1.5 text-center">{idade} anos</td>
                  <td className="p-1.5">
                    {passagem?.clubes?.nome ? (
                      <>
                        <a href={`/clubes/${passagem.clube_id}`} className="underline hover:text-[#ffd700]">{passagem.clubes.nome}</a>
                        {passagem.tipo_vinculo === "EMPRESTIMO" && (
                          <span className="text-[#ffd700] text-[10px] ml-1">(emp){passagem.origem?.nome ? ` ${passagem.origem.nome}` : ""}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-gray-400 italic">[Sem Clube]</span>
                    )}
                  </td>
                  <td className="p-1.5 text-right space-x-1">
                    <button
                      type="button"
                      onClick={() =>
                        setEditandoAtleta({
                          ...a,
                          pos_texto: a.posicoes_detalhadas?.texto || "M C",
                          passagens: (a.carreiras_semestrais || [])
                            .sort((x: any, y: any) => x.ano - y.ano || x.semestre - y.semestre)
                            .map((c: any) => ({
                              ano: c.ano,
                              semestre: c.semestre,
                              clube_id: c.clube_id,
                              clube_nome: c.clubes?.nome || "",
                              numero_camisa: c.numero_camisa ?? "",
                              is_emprestimo: c.tipo_vinculo === "EMPRESTIMO",
                              origem_id: c.clube_origem_emprestimo_id || null,
                            })),
                        })
                      }
                      className="bg-[#003366] text-[#ffd700] px-2 py-0.5 font-bold"
                    >
                      ✏️ Editar
                    </button>
                    <button type="button" onClick={() => excluirAtleta(a.id, a.nome)} className="bg-[#7f1d1d] text-white px-2 py-0.5 font-bold">🗑️</button>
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
