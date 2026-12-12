"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";

const POSICOES = ["G", "LD", "Z", "LE", "V", "MC", "M", "A"];
const SETORES = ["D", "DM", "M", "AM", "A"];
const LADOS = ["D", "E", "C"];

export default function FichaAtletaPage() {
  const params = useParams();
  const atletaId = Number(params.id);

  const [atleta, setAtleta] = useState<any>(null);
  const [clubes, setClubes] = useState<any[]>([]);
  const [carreira, setCarreira] = useState<any[]>([]);
  const [paralelos, setParalelos] = useState<any[]>([]);

    const [nomeEdit, setNomeEdit] = useState("");
  const [anoNascEdit, setAnoNascEdit] = useState(1978);
  const [nacEdit, setNacEdit] = useState("BRA");
  const [posPrincipalEdit, setPosPrincipalEdit] = useState("MC");

  const [setoresSel, setSetoresSel] = useState<string[]>([]);
  const [ladosSel, setLadosSel] = useState<string[]>([]);
  const [proficiencia, setProficiencia] = useState<Record<string, number>>({});

  const [anoPass, setAnoPass] = useState(2000);
  const [semPass, setSemPass] = useState(1);
  const [clubeIdPass, setClubeIdPass] = useState<number>(0);
  const [camisaPass, setCamisaPass] = useState<number>(1);
  const [vinculoPass, setVinculoPass] = useState("DEFINITIVO");
  const [origemEmpId, setOrigemEmpId] = useState<number>(0);
  const [jogosPass, setJogosPass] = useState(0);
  const [golsPass, setGolsPass] = useState(0);

  const [nomePar70, setNomePar70] = useState("");
  const [anoPar, setAnoPar] = useState(2000);
  const [semPar, setSemPar] = useState(1);
  const [clubeParId, setClubeParId] = useState<number>(0);
  const [textoOgol, setTextoOgol] = useState("");
  const [previaOgol, setPreviaOgol] = useState<any[]>([]);
  const [alerta3Clubes, setAlerta3Clubes] = useState<string[]>([]);

  useEffect(() => {
    if (atletaId) carregarTudo();
  }, [atletaId]);

  async function carregarTudo() {
        const { data: a } = await supabase.from("atletas").select("*").eq("id", atletaId).single();
    if (a) {
      setAtleta(a);
      setNomeEdit(a.nome || "");
      setAnoNascEdit(a.ano_nascimento || 1978);
      setNacEdit(a.nacionalidade || "BRA");
      setPosPrincipalEdit(a.posicao_principal || "MC");
      setSetoresSel(a.posicoes_detalhadas?.setores || []);
      const isGoleiro = a.posicao_principal === "G";
      setLadosSel(isGoleiro ? ["C"] : a.posicoes_detalhadas?.lados || []);
      setProficiencia(a.proficiencia_posicoes || { [a.posicao_principal]: 20 });
    }

    const { data: cls } = await supabase.from("clubes").select("id, nome").order("nome");
    if (cls) {
      setClubes(cls);
      if (cls.length > 0 && !clubeIdPass) { setClubeIdPass(cls[0].id); setClubeParId(cls[0].id); }
    }
    const { data: carr } = await supabase
      .from("carreiras_semestrais")
      .select("*, clubes:clube_id(nome), origem:clube_origem_emprestimo_id(nome)")
      .eq("atleta_id", atletaId)
      .order("ano", { ascending: false })
      .order("semestre", { ascending: false });
    if (carr) setCarreira(carr);

    const { data: pars } = await supabase
      .from("paralelos_70")
      .select("*, clubes(nome)")
      .eq("atleta_id", atletaId)
      .order("ano", { ascending: false })
      .order("semestre", { ascending: false });
    if (pars) setParalelos(pars);
  }
   async function salvarDadosAtleta() {
    await supabase.from("atletas").update({
      nome: nomeEdit.trim(),
      ano_nascimento: anoNascEdit,
      nacionalidade: nacEdit.toUpperCase(),
      posicao_principal: posPrincipalEdit,
    }).eq("id", atletaId);
    alert("✅ Dados principais do atleta atualizados!");
    carregarTudo();
  }

  async function excluirAtletaFicha() {
    if (!window.confirm(`🗑️ Excluir permanentemente "${atleta.nome}" e toda a sua carreira?`)) return;
    await supabase.from("carreiras_semestrais").delete().eq("atleta_id", atletaId);
    await supabase.from("paralelos_70").delete().eq("atleta_id", atletaId);
    await supabase.from("atletas").delete().eq("id", atletaId);
    window.location.href = "/atletas";
  }

  async function salvarTatica() {
    const isGoleiro = atleta.posicao_principal === "G";
    await supabase.from("atletas").update({
      posicoes_detalhadas: { setores: isGoleiro ? ["D"] : setoresSel, lados: isGoleiro ? ["C"] : ladosSel },
      proficiencia_posicoes: proficiencia,
    }).eq("id", atletaId);
    alert("Tática salva!");
    carregarTudo();
  }

  async function adicionarPassagem(e: React.FormEvent) {
    e.preventDefault();
    const { data: jogos } = await supabase.from("escalacoes_partida").select("id").eq("atleta_id", atletaId).in("status_jogo", ["TITULAR", "RESERVA_ENTROU"]);
    if (jogos && jogos.length > 0 && !window.confirm(`⚠️ Atleta já atuou em ${jogos.length} jogo(s) em súmulas. Confirmar?`)) return;

    const { error } = await supabase.from("carreiras_semestrais").upsert({
      atleta_id: atletaId, ano: anoPass, semestre: semPass, clube_id: clubeIdPass,
      numero_camisa: camisaPass, tipo_vinculo: vinculoPass,
      clube_origem_emprestimo_id: vinculoPass.startsWith("EMPRESTIMO") ? origemEmpId || null : null,
      jogos: jogosPass, gols: golsPass,
    }, { onConflict: "atleta_id,ano,semestre" });
    if (!error) carregarTudo();
  }

  function simularJG() {
    const j = Math.floor(Math.random() * 14) + 12;
    const g = atleta.posicao_principal === "A" ? Math.floor(j * 0.45) : atleta.posicao_principal.includes("M") ? Math.floor(j * 0.18) : Math.floor(Math.random() * 2);
    setJogosPass(j); setGolsPass(g);
  }

    function normTxt(s: string) {
    return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  }

  function buscarClubeIdPorNome(nomeRaw: string): number {
    const limpo = normTxt(nomeRaw);
    if (!limpo) return 0;

    const salvo = typeof window !== "undefined" ? localStorage.getItem("de_para_clubes_ogol") : null;
    if (salvo) {
      const mapa = JSON.parse(salvo);
      for (const [orig, destId] of Object.entries(mapa)) {
        if (normTxt(orig) === limpo) return Number(destId);
      }
    }

    const aliasesOgol: Record<string, string> = {
      "america-rj": "américa-rj",
      "america-mg": "américa mineiro",
      "america-sp": "américa-sp",
      "america-rn": "américa-rn",
      "atletico-mg": "atlético mineiro",
      "atletico-pr": "athletico paranaense",
      "athletico-pr": "athletico paranaense",
      "atletico-go": "atlético goianiense",
      "botafogo-rj": "botafogo",
      "botafogo-sp": "botafogo-sp",
      "botafogo-pb": "botafogo-pb",
      "vasco": "vasco da gama",
      "sport": "sport recife",
      "operario-ms": "operário-ms",
      "operario-pr": "operário ferroviário",
      "ferroviario-ce": "ferroviário",
      "abc-rn": "abc",
      "crb-al": "crb",
      "csa-al": "csa",
    };
    const alvoAlias = aliasesOgol[limpo] || limpo;

    const exato = clubes.find((c) => normTxt(c.nome) === alvoAlias);
    if (exato) return exato.id;

    const temUf = /-(rj|sp|mg|rs|pr|sc|ba|pe|ce|go|pa|ms|mt|al|rn|pb|se|pi|ma|am|es|df)$/.test(alvoAlias);
    if (!temUf) {
      const parcial = clubes.find((c) => normTxt(c.nome).startsWith(alvoAlias));
      if (parcial) return parcial.id;
    }

    return 0;
  }

  async function lerTextoOgol() {
    if (!textoOgol.trim()) return;
    const isUrl = textoOgol.trim().startsWith("http");
    const resApi = await fetch("/api/ogol", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(isUrl ? { url: textoOgol.trim() } : { textoColado: textoOgol }),
    });
    const json = await resApi.json();
    if (!resApi.ok || !json.atleta) {
      return alert(json.error || "Não foi possível ler os dados do oGol.");
    }

    const porAno: Record<number, any[]> = {};
    for (const h of json.atleta.historicoBruto || []) {
      const anoP = h.anoReal + 30;
      if (!porAno[anoP]) porAno[anoP] = [];
      porAno[anoP].push({
        ano_paralelo: anoP,
        clube_nome: h.clube,
        clube_id: buscarClubeIdPorNome(h.clube),
        origem_nome: h.origem || "",
        origem_id: h.origem ? buscarClubeIdPorNome(h.origem) : null,
        tipo_vinculo: h.obs === "S20" ? "BASE" : h.obs === "Empréstimo" || h.origem ? "EMPRESTIMO" : "DEFINITIVO",
        jogos: h.jogos,
        gols: h.gols,
      });
    }

    const avisos: string[] = [];
    const res: any[] = [];
    Object.entries(porAno).forEach(([aStr, itens]) => {
      if (itens.length >= 3) avisos.push(`⚠️ Ano ${aStr} tem ${itens.length} clubes: ${itens.map((i) => i.clube_nome).join(", ")}`);
      if (itens.length === 1) {
        res.push({ ...itens[0], semestre: 2, jogos: Math.floor(itens[0].jogos / 2), gols: Math.floor(itens[0].gols / 2) });
        res.push({ ...itens[0], semestre: 1, jogos: Math.ceil(itens[0].jogos / 2), gols: Math.ceil(itens[0].gols / 2) });
      } else {
        // No oGol, o clube de baixo é S1 e o de cima é S2
        const top2 = itens.slice(0, 2);
        res.push({ ...top2[1], semestre: 1 });
        res.push({ ...top2[0], semestre: 2 });
      }
    });
    setAlerta3Clubes(avisos);
    setPreviaOgol(res.sort((a, b) => b.ano_paralelo - a.ano_paralelo || b.semestre - a.semestre));
  }

  async function gravarPreviaOgol() {
    if (previaOgol.length === 0) return;
    const rows = previaOgol
      .filter((p) => p.clube_id > 0)
      .map((p) => ({
        atleta_id: atletaId,
        ano: p.ano_paralelo,
        semestre: p.semestre,
        clube_id: p.clube_id,
        numero_camisa: 1,
        tipo_vinculo: p.tipo_vinculo || "DEFINITIVO",
        clube_origem_emprestimo_id: p.origem_id || null,
        jogos: p.jogos || 0,
        gols: p.gols || 0,
      }));
    const { error } = await supabase.from("carreiras_semestrais").upsert(rows, { onConflict: "atleta_id,ano,semestre" });
    if (error) return alert(`Erro ao gravar: ${error.message}`);
    setPreviaOgol([]);
    setTextoOgol("");
    carregarTudo();
    alert(`✅ ${rows.length} semestres gravados na carreira do atleta!`);
  }

  async function addParalelo(e: React.FormEvent) {
    e.preventDefault();
    if (!nomePar70.trim()) return;
    await supabase.from("paralelos_70").insert({ atleta_id: atletaId, nome_paralelo_70: nomePar70.trim(), ano: anoPar, semestre: semPar, clube_id: clubeParId });
    setNomePar70(""); carregarTudo();
  }

  if (!atleta) return <p className="text-[#ffd700] p-4">Carregando...</p>;
  const travado = atleta.posicao_principal === "G";

  return (
    <div className="space-y-3 text-xs">
      <div className="elifoot-box p-3 space-y-2">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <div>
            <h1 className="text-lg font-bold text-[#ffd700]">{atleta.nome} {atleta.nacionalidade !== "BRA" ? `(${atleta.nacionalidade})` : ""}</h1>
            <p>Idade (2000-S1): <b>{2000 - atleta.ano_nascimento - 1} anos</b></p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={excluirAtletaFicha} className="bg-[#7f1d1d] text-white px-3 py-1 font-bold">🗑️ Excluir Atleta</button>
            <a href="/atletas" className="elifoot-btn">← Voltar</a>
          </div>
        </div>
        <div className="bg-[#001a33] p-2 border border-[#004488] flex flex-wrap items-center gap-2">
          <input type="text" value={nomeEdit} onChange={(e) => setNomeEdit(e.target.value)} className="bg-white text-black px-2 py-0.5 font-bold flex-1 min-w-[160px]" />
          <label className="flex items-center gap-1">Nasc:
            <input type="number" value={anoNascEdit} onChange={(e) => setAnoNascEdit(Number(e.target.value))} className="bg-white text-black px-2 py-0.5 w-20 font-bold" />
          </label>
          <label className="flex items-center gap-1">País:
            <input type="text" value={nacEdit} onChange={(e) => setNacEdit(e.target.value)} maxLength={3} className="bg-white text-black px-2 py-0.5 w-14 uppercase font-bold" />
          </label>
          <label className="flex items-center gap-1">Posição:
            <select value={posPrincipalEdit} onChange={(e) => setPosPrincipalEdit(e.target.value)} className="bg-white text-black px-2 py-0.5 font-bold">
              {POSICOES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <button type="button" onClick={salvarDadosAtleta} className="elifoot-btn">💾 Salvar Dados</button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="elifoot-box p-3 space-y-2">
          <h3 className="text-[#ffd700] font-bold">POSICIONAMENTO DETALHADO</h3>
          <div className="flex gap-2 flex-wrap">
            {SETORES.map((s) => (
              <label key={s} className="bg-[#001a33] px-2 py-1"><input type="checkbox" disabled={travado} checked={setoresSel.includes(s)} onChange={(e) => setSetoresSel(e.target.checked ? [...setoresSel, s] : setoresSel.filter((x) => x !== s))} /> {s}</label>
            ))}
          </div>
          <div className="flex gap-2 flex-wrap">
            {LADOS.map((l) => (
              <label key={l} className="bg-[#001a33] px-2 py-1"><input type="checkbox" disabled={travado} checked={travado ? l === "C" : ladosSel.includes(l)} onChange={(e) => setLadosSel(e.target.checked ? [...ladosSel, l] : ladosSel.filter((x) => x !== l))} /> {l}</label>
            ))}
          </div>
          <button onClick={salvarTatica} className="elifoot-btn">Salvar Tática</button>
        </div>

        <div className="elifoot-box p-3 space-y-2">
          <h3 className="text-[#ffd700] font-bold">PROFICIÊNCIA (0 A 20)</h3>
          <div className="grid grid-cols-4 gap-1">
            {POSICOES.map((p) => (
              <div key={p} className="bg-[#001a33] p-1 flex justify-between">
                <span>{p}</span>
                <input type="number" min={0} max={20} value={proficiencia[p] ?? (p === atleta.posicao_principal ? 20 : 0)} onChange={(e) => setProficiencia({ ...proficiencia, [p]: Number(e.target.value) })} className="bg-white text-black w-10 text-center" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="elifoot-box p-3 space-y-2">
        <h3 className="text-[#ffd700] font-bold">🔄 PARALELOS 70s & OGOL (+30 ANOS)</h3>
        <form onSubmit={addParalelo} className="flex flex-wrap gap-2">
          <input placeholder="Nome 70s" value={nomePar70} onChange={(e) => setNomePar70(e.target.value)} className="bg-white text-black px-2 py-1" />
          <input type="number" value={anoPar} onChange={(e) => setAnoPar(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-16" />
          <select value={semPar} onChange={(e) => setSemPar(Number(e.target.value))} className="bg-white text-black px-2 py-1"><option value={1}>S1</option><option value={2}>S2</option></select>
          <select value={clubeParId} onChange={(e) => setClubeParId(Number(e.target.value))} className="bg-white text-black px-2 py-1">{clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
          <button type="submit" className="elifoot-btn">Vincular</button>
        </form>
        <div className="flex gap-2 flex-wrap">{paralelos.map((p) => <span key={p.id} className="bg-[#001a33] px-2 py-1 text-[#3399ff]">{p.ano}-S{p.semestre}: {p.nome_paralelo_70}</span>)}</div>
           <div className="flex gap-2">
          <textarea rows={2} placeholder="Cole aqui a URL do jogador ou Ctrl+A / Ctrl+C da página inteira no oGol..." value={textoOgol} onChange={(e) => setTextoOgol(e.target.value)} className="bg-white text-black px-2 py-1 flex-1" />
          <button type="button" onClick={lerTextoOgol} className="elifoot-btn">📥 Ler oGol</button>
        </div>
        {alerta3Clubes.map((a, i) => <div key={i} className="bg-yellow-500 text-black font-bold p-1">{a}</div>)}
        {previaOgol.length > 0 && (
          <div className="bg-[#001a33] p-2 border border-[#ffd700] space-y-1">
            <div className="flex justify-between items-center pb-1">
              <span className="text-[#90ee90] font-bold">PRÉVIA DA CARREIRA (+30 ANOS):</span>
              <button type="button" onClick={gravarPreviaOgol} className="elifoot-btn">💾 Gravar Carreira na Ficha</button>
            </div>
            {previaOgol.map((it, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 border-b border-[#004488] py-0.5">
                <span className="font-bold text-[#ffd700]">{it.ano_paralelo}-S{it.semestre}</span>
                <select value={it.clube_id} onChange={(e) => { const l = [...previaOgol]; l[i].clube_id = Number(e.target.value); setPreviaOgol(l); }} className={`px-1 py-0.5 font-bold ${it.clube_id === 0 ? "bg-[#fef08a] text-black" : "bg-white text-black"}`}>
                  <option value={0}>[Sem Clube] ({it.clube_nome})</option>
                  {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                </select>
                {it.tipo_vinculo === "EMPRESTIMO" && <span className="text-[#ffd700]">(emp) {it.origem_nome}</span>}
                <span className="text-gray-300">J:{it.jogos} G:{it.gols}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="elifoot-box p-3 space-y-2">
        <h3 className="text-[#ffd700] font-bold">📅 CARREIRA SEMESTRAL</h3>
        <form onSubmit={adicionarPassagem} className="flex flex-wrap gap-2">
          <input type="number" value={anoPass} onChange={(e) => setAnoPass(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-16" />
          <select value={semPass} onChange={(e) => setSemPass(Number(e.target.value))} className="bg-white text-black px-2 py-1"><option value={1}>S1</option><option value={2}>S2</option></select>
          <select value={clubeIdPass} onChange={(e) => setClubeIdPass(Number(e.target.value))} className="bg-white text-black px-2 py-1">{clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select>
          <input type="number" value={camisaPass} onChange={(e) => setCamisaPass(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-14" placeholder="#" />
          <select value={vinculoPass} onChange={(e) => setVinculoPass(e.target.value)} className="bg-white text-black px-2 py-1">
            <option value="DEFINITIVO">— (Normal)</option>
            <option value="EMPRESTIMO">emp (Empréstimo)</option>
          </select>
          {vinculoPass === "EMPRESTIMO" && (
            <select value={origemEmpId} onChange={(e) => setOrigemEmpId(Number(e.target.value))} className="bg-white text-black px-2 py-1">
              <option value={0}>-- Clube que emprestou --</option>
              {clubes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          )}
          <input type="number" value={jogosPass} onChange={(e) => setJogosPass(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-14" placeholder="J" />
          <input type="number" value={golsPass} onChange={(e) => setGolsPass(Number(e.target.value))} className="bg-white text-black px-2 py-1 w-14" placeholder="G" />
          <button type="button" onClick={simularJG} className="elifoot-btn">🎲 J/G</button>
          <button type="submit" className="elifoot-btn">➕ Salvar</button>
        </form>
        <table className="w-full text-left border-collapse">
          <thead><tr className="bg-[#001a33] text-[#ffd700]"><th className="p-1">Ano</th><th className="p-1">Sem</th><th className="p-1">Clube</th><th className="p-1">#</th><th className="p-1">Obs</th><th className="p-1">J</th><th className="p-1">G</th></tr></thead>
          <tbody>
            {carreira.map((c) => (
              <tr key={c.id} className="border-b border-[#004488]">
                <td className="p-1">{c.ano}</td>
                <td className="p-1">{c.semestre}º</td>
                <td className="p-1 font-bold">
                  <a href={`/clubes/${c.clube_id}`} className="text-[#ffd700] underline hover:text-white">{c.clubes?.nome}</a>
                </td>
                <td className="p-1">{c.numero_camisa}</td>
                <td className="p-1 text-[#ffd700]">
                  {c.tipo_vinculo?.startsWith("EMPRESTIMO") ? `(emp)${c.origem?.nome ? ` ${c.origem.nome}` : ""}` : ""}
                </td>
                <td className="p-1">{c.jogos}</td>
                <td className="p-1">{c.gols}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
