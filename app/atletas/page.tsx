"use client";

import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

interface PassagemEdit {
  ano: number;
  semestre: 1 | 2;
  clube_id: number;
  clube_nome: string;
  numero_camisa: number | "";
  obs?: string;
}

export default function BancoAtletasPage() {
  const [atletas, setAtletas] = useState<any[]>([]);
  const [clubes, setClubes] = useState<any[]>([]);
  const [busca, setBusca] = useState("");
  const [filtroPos, setFiltroPos] = useState("TODAS");
  const [anoFiltro, setAnoFiltro] = useState(2000);
  const [semestreFiltro, setSemestreFiltro] = useState<1 | 2>(1);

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
    const { data } = await supabase
      .from("atletas")
      .select(`
        *,
        carreiras_semestrais (id, clube_id, ano, semestre, numero_camisa, clubes (nome)),
        paralelos_70 (nome_paralelo_70, ano, semestre)
      `)
      .order("nome", { ascending: true });

    if (data) setAtletas(data);
  }

  function resolverClubeId(nomeRaw: string): { id: number; nome: string } {
    const limpo = nomeRaw.toLowerCase().trim();
    if (deParaClubes[limpo]) {
      const alvo = clubes.find((c) => c.id === deParaClubes[limpo]);
      if (alvo) return { id: alvo.id, nome: alvo.nome };
    }
    const exato = clubes.find((c) => c.nome.toLowerCase().trim() === limpo);
    if (exato) return { id: exato.id, nome: exato.nome };
    const parcial = clubes.find((c) => c.nome.toLowerCase().includes(limpo) || limpo.includes(c.nome.toLowerCase()));
    if (parcial) return { id: parcial.id, nome: parcial.nome };
    return { id: clubes[0]?.id || 0, nome: nomeRaw };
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

        const porAno: Record<number, { clube: string; jogos: number; obs: string }[]> = {};
        for (const h of at.historicoBruto || []) {
          const anoSim = h.anoReal + 30;
          if (!porAno[anoSim]) porAno[anoSim] = [];
          porAno[anoSim].push({ clube: h.clube, jogos: h.jogos, obs: h.obs });
        }

        const novosAvisos: string[] = [];
        const passagens: PassagemEdit[] = [];

        Object.keys(porAno)
          .map(Number)
          .sort((a, b) => a - b)
          .forEach((anoSim) => {
            const lista = porAno[anoSim];
            if (lista.length === 1) {
              const c = resolverClubeId(lista[0].clube);
              passagens.push(
                { ano: anoSim, semestre: 1, clube_id: c.id, clube_nome: c.nome, numero_camisa: "", obs: lista[0].obs },
                { ano: anoSim, semestre: 2, clube_id: c.id, clube_nome: c.nome, numero_camisa: "", obs: lista[0].obs }
              );
            } else if (lista.length === 2) {
              // No oGol, o clube de baixo dentro do mesmo ano é o 1º semestre e o de cima é o 2º semestre
              const c1 = resolverClubeId(lista[1].clube);
              const c2 = resolverClubeId(lista[0].clube);
              passagens.push(
                { ano: anoSim, semestre: 1, clube_id: c1.id, clube_nome: c1.nome, numero_camisa: "", obs: lista[1].obs },
                { ano: anoSim, semestre: 2, clube_id: c2.id, clube_nome: c2.nome, numero_camisa: "", obs: lista[0].obs }
              );
            } else if (lista.length >= 3) {
              novosAvisos.push(
                `⚠️ Ano ${anoSim} (${anoSim - 30} real): ${lista.length} clubes encontrados (${lista.map((x) => `${x.clube} [${x.jogos}j]`).join(", ")}). Selecionados os 2 com mais jogos — ajuste livremente abaixo!`
              );
              const top2 = [...lista].sort((a, b) => b.jogos - a.jogos).slice(0, 2);
              const c1 = resolverClubeId(top2[0].clube);
              const c2 = resolverClubeId(top2[1].clube);
              passagens.push(
                { ano: anoSim, semestre: 1, clube_id: c1.id, clube_nome: c1.nome, numero_camisa: "", obs: top2[0].obs },
                { ano: anoSim, semestre: 2, clube_id: c2.id, clube_nome: c2.nome, numero_camisa: "", obs: top2[1].obs }
              );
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
        `⚠️ ALERTA DE DUPLICIDADE: Já existe "${existentes[0].nome}" (Nasc: ${existentes[0].ano_nascimento}). Deseja cadastrar mesmo assim?`
      );
      if (!confirmar) return;
    }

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

    if (carreiraEdit.length > 0) {
      const rowsCarreira = carreiraEdit
        .filter((p) => p.clube_id > 0)
        .map((p) => ({
          atleta_id: novoAtleta.id,
          clube_id: p.clube_id,
          ano: p.ano,
          semestre: p.semestre,
          numero_camisa: p.numero_camisa === "" ? null : Number(p.numero_camisa),
        }));
      if (rowsCarreira.length > 0) {
        await supabase.from("carreiras_semestrais").insert(rowsCarreira);
      }
    }

    setNome("");
    setCarreiraEdit([]);
    setAvisosOgol([]);
    carregarAtletas();
    alert("✅ Atleta (anos 70 convertido +30y) e carreira semestral salvos!");
  }

  async function salvarLoteElenco() {
    const selecionados = loteElenco.filter((j) => j.selecionado);
    if (selecionados.length === 0 || !clubeLoteId) return alert("Selecione o clube e ao menos 1 jogador!");

    for (const j of selecionados) {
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

      if (novoAt) {
        await supabase.from("carreiras_semestrais").insert([
          { atleta_id: novoAt.id, clube_id: clubeLoteId, ano: anoLote, semestre: 1, numero_camisa: null },
          { atleta_id: novoAt.id, clube_id: clubeLoteId, ano: anoLote, semestre: 2, numero_camisa: null },
        ]);
      }
    }

    setLoteElenco([]);
    carregarAtletas();
    alert(`✅ ${selecionados.length} atletas do elenco cadastrados em bloco!`);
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

    await supabase.from("carreiras_semestrais").delete().eq("atleta_id", editandoAtleta.id);
    const novas = (editandoAtleta.passagens as PassagemEdit[])
      .filter((p) => p.clube_id > 0)
      .map((p) => ({
        atleta_id: editandoAtleta.id,
        clube_id: p.clube_id,
        ano: p.ano,
        semestre: p.semestre,
        numero_camisa: p.numero_camisa === "" ? null : Number(p.numero_camisa),
      }));
    if (novas.length > 0) await supabase.from("carreiras_semestrais").insert(novas);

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

  const filtrados = atletas.filter((a) => {
    const matchNome = a.nome.toLowerCase().includes(busca.toLowerCase());
    const matchPos = filtroPos === "TODAS" || a.posicao_principal === filtroPos;
    return matchNome && matchPos;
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
            placeholder="Cole a URL do jogador (ex: .../jogador/joel-mendes/119687) ou do elenco (ex: .../equipe/santos?epoca_id=99)"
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
          placeholder="Plano B (se o oGol bloquear 403): abra a página do jogador ou elenco no navegador, aperte Ctrl+A, Ctrl+C e cole aqui..."
          value={textoColadoOgol}
          onChange={(e) => setTextoColadoOgol(e.target.value)}
          className="bg-white text-black px-2 py-1 w-full text-[11px]"
        />

        <div className="bg-[#001a33] p-2 border border-[#004488] flex flex-wrap items-center gap-2">
          <span className="text-[#90ee90] font-bold">🔀 De-Para Automático:</span>
          <input
            type="text"
            placeholder="Nome no oGol (ex: América-RJ)"
            value={deOrigemNome}
            onChange={(e) => setDeOrigemNome(e.target.value)}
            className="bg-white text-black px-2 py-0.5"
          />
          <span>→</span>
          <select value={paraDestinoId} onChange={(e) => setParaDestinoId(Number(e.target.value))} className="bg-white text-black px-2 py-0.5 font-bold">
            <option value={0}>-- Clube no Jogo (ex: São Caetano) --</option>
            {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <button type="button" onClick={salvarRegraDePara} className="bg-[#004d00] text-[#90ee90] px-2 py-0.5 font-bold">+ Salvar Regra</button>
          {Object.entries(deParaClubes).map(([orig, destId]) => {
            const dest = clubes.find((c) => c.id === destId);
            return (
              <span key={orig} className="bg-[#003366] text-[#ffd700] px-2 py-0.5 flex items-center gap-1">
                {orig} → {dest?.nome}
                <button
                  type="button"
                  onClick={() => {
                    const copia = { ...deParaClubes };
                    delete copia[orig];
                    setDeParaClubes(copia);
                    localStorage.setItem("de_para_clubes_ogol", JSON.stringify(copia));
                  }}
                  className="text-[#ff8080] font-bold ml-1"
                >
                  ✕
                </button>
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
                  {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                <input type="number" value={anoLote} onChange={(e) => setAnoLote(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-20 font-bold" />
                <button type="button" onClick={salvarLoteElenco} className="elifoot-btn">💾 Salvar Selecionados em Bloco</button>
              </div>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1">
              {loteElenco.map((j, idx) => (
                <div key={idx} className="flex items-center justify-between bg-[#002244] px-2 py-1 border border-[#004488]">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={j.selecionado}
                      onChange={(e) => {
                        const l = [...loteElenco];
                        l[idx].selecionado = e.target.checked;
                        setLoteElenco(l);
                      }}
                    />
                    <span className="text-[#ffd700] font-bold w-8">{j.posicao_principal}</span>
                    <span className="font-bold">{j.nome}</span>
                    <span className="text-gray-300">(Nasc. conv: {j.ano_nascimento})</span>
                  </label>
                  <button type="button" onClick={() => importarDaUrlOgol(j.url)} className="bg-[#004d00] text-[#90ee90] px-2 py-0.5">
                    🔎 Carreira Completa
                  </button>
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
          <div key={i} className="bg-[#78350f] border border-[#ffd700] text-[#fef08a] p-2 font-bold">
            {av}
          </div>
        ))}

        <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
          <input type="text" placeholder="Nome do Atleta" value={nome} onChange={(e) => setNome(e.target.value)} className="bg-white text-black px-2 py-1 font-bold md:col-span-2" required />
          <input type="number" placeholder="Ano Nasc. (+30y)" value={anoNasc} onChange={(e) => setAnoNasc(Number(e.target.value))} className="bg-white text-black px-2 py-1" required />
          <input type="text" placeholder="País" value={nacionalidade} onChange={(e) => setNacionalidade(e.target.value)} className="bg-white text-black px-2 py-1 uppercase" maxLength={3} />
          <select value={posPrincipal} onChange={(e) => { const p = e.target.value; setPosPrincipal(p); if (p === "G") setPosDetalhada("GK (C)"); if (p === "A") setPosDetalhada("PL (C)"); }} className="bg-white text-black px-2 py-1 font-bold">
            <option value="G">G - Goleiro</option>
            <option value="LD">LD - Lat. Direito</option>
            <option value="Z">Z - Zagueiro</option>
            <option value="LE">LE - Lat. Esquerdo</option>
            <option value="V">V - Volante</option>
            <option value="MC">MC - Meia Central</option>
            <option value="M">M - Meia</option>
            <option value="A">A - Atacante</option>
          </select>
          <input type="text" placeholder="Detalhada" value={posDetalhada} onChange={(e) => setPosDetalhada(e.target.value)} className="bg-white text-black px-2 py-1" />
        </div>

        <div className="bg-[#001a33] p-2 border border-[#004488] space-y-1">
          <div className="flex justify-between items-center">
            <span className="text-[#90ee90] font-bold">LINHA DO TEMPO SEMESTRAL (EDITÁVEL — 1 CLUBE POR SEMESTRE):</span>
            <button
              type="button"
              onClick={() => setCarreiraEdit([...carreiraEdit, { ano: 2000, semestre: 1, clube_id: clubes[0]?.id || 0, clube_nome: clubes[0]?.nome || "", numero_camisa: "" }])}
              className="bg-[#004d00] text-[#90ee90] px-2 py-0.5 font-bold"
            >
              + Adicionar Semestre
            </button>
          </div>
          {carreiraEdit.map((p, idx) => (
            <div key={idx} className="flex flex-wrap items-center gap-2 pt-1">
              <input type="number" value={p.ano} onChange={(e) => { const l = [...carreiraEdit]; l[idx].ano = Number(e.target.value); setCarreiraEdit(l); }} className="bg-white text-black px-2 py-0.5 w-20 font-bold" />
              <select value={p.semestre} onChange={(e) => { const l = [...carreiraEdit]; l[idx].semestre = Number(e.target.value) as 1 | 2; setCarreiraEdit(l); }} className="bg-white text-black px-2 py-0.5 font-bold">
                <option value={1}>1º Sem</option>
                <option value={2}>2º Sem</option>
              </select>
              <select value={p.clube_id} onChange={(e) => { const l = [...carreiraEdit]; l[idx].clube_id = Number(e.target.value); setCarreiraEdit(l); }} className="bg-white text-black px-2 py-0.5 font-bold flex-1">
                {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
              <input type="number" placeholder="Nº" value={p.numero_camisa} onChange={(e) => { const l = [...carreiraEdit]; l[idx].numero_camisa = e.target.value === "" ? "" : Number(e.target.value); setCarreiraEdit(l); }} className="bg-white text-black px-2 py-0.5 w-14 text-center" />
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
            <button
              type="button"
              onClick={() => setEditandoAtleta({ ...editandoAtleta, passagens: [...editandoAtleta.passagens, { ano: anoFiltro, semestre: semestreFiltro, clube_id: clubes[0]?.id || 0, clube_nome: "", numero_camisa: "" }] })}
              className="bg-[#004d00] text-[#90ee90] px-2 py-1 font-bold"
            >
              + Novo Semestre
            </button>
          </div>

          {editandoAtleta.passagens.map((p: PassagemEdit, idx: number) => (
            <div key={idx} className="flex flex-wrap items-center gap-2">
              <input type="number" value={p.ano} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].ano = Number(e.target.value); setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} className="bg-white text-black px-2 py-0.5 w-20 font-bold" />
              <select value={p.semestre} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].semestre = Number(e.target.value) as 1 | 2; setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} className="bg-white text-black px-2 py-0.5 font-bold">
                <option value={1}>1º Sem</option>
                <option value={2}>2º Sem</option>
              </select>
              <select value={p.clube_id} onChange={(e) => { const l = [...editandoAtleta.passagens]; l[idx].clube_id = Number(e.target.value); setEditandoAtleta({ ...editandoAtleta, passagens: l }); }} className="bg-white text-black px-2 py-0.5 font-bold flex-1">
                {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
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
            <input type="text" placeholder="Buscar atleta..." value={busca} onChange={(e) => setBusca(e.target.value)} className="bg-white text-black px-2 py-1" />
            <select value={filtroPos} onChange={(e) => setFiltroPos(e.target.value)} className="bg-white text-black px-2 py-1">
              <option value="TODAS">Todas Posições</option>
              {["G", "LD", "Z", "LE", "V", "MC", "M", "A"].map((pos) => <option key={pos} value={pos}>{pos}</option>)}
            </select>
          </div>
        </div>

        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#001a33] text-[#ffd700]">
              <th className="p-1.5">Pos</th>
              <th className="p-1.5">Atleta (🔴 Base 70s / 🔵 Paralelo)</th>
              <th className="p-1.5 text-center">Idade ({anoFiltro}-S{semestreFiltro})</th>
              <th className="p-1.5">Clube ({anoFiltro}-S{semestreFiltro})</th>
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
                    {paralelo ? (
                      <span className="text-[#60a5fa]">{paralelo.nome_paralelo_70} <span className="text-gray-400 text-[10px]">({a.nome})</span></span>
                    ) : (
                      <span className="text-[#f87171]">{a.nome}</span>
                    )}
                    {bandeira(a.nacionalidade)}
                  </td>
                  <td className="p-1.5 text-center">{idade} anos</td>
                  <td className="p-1.5">
                    {passagem?.clubes?.nome || <span className="text-gray-400 italic">[Sem Clube]</span>}
                  </td>
                  <td className="p-1.5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setEditandoAtleta({
                          ...a,
                          pos_texto: a.posicoes_detalhadas?.texto || "M C",
                          passagens: (a.carreiras_semestrais || []).sort((x: any, y: any) => x.ano - y.ano || x.semestre - y.semestre),
                        })
                      }
                      className="bg-[#003366] text-[#ffd700] px-2 py-0.5 font-bold"
                    >
                      ✏️ Editar Carreira
                    </button>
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
