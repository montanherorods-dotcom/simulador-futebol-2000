"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";

const POSICOES = ["G", "LD", "Z", "LE", "V", "MC", "M", "A"];
const SETORES = ["D", "DM", "M", "AM", "A", "PL"];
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
      "america-rj": "america-rj",
      "america-mg": "america mineiro",
      "america-sp": "america-sp",
      "atletico-mg": "atletico mineiro",
      "atletico-pr": "athletico paranaense",
      "athletico-pr": "athletico paranaense",
      "botafogo-rj": "botafogo",
      "vasco": "vasco da gama",
      "sport": "sport",
      "sport recife": "sport",
      "operario-ms": "operario-ms",
      "operario": "operario-ms",
    };
    const alvoAlias = aliasesOgol[limpo] || limpo;

    const exato = clubes.find((c) => normTxt(c.nome) === alvoAlias);
    if (exato) return exato.id;

    const temUf = /-(rj|sp|mg|rs|pr|sc|ba|pe|ce|go|pa|ms|mt|al|rn|pb|se|pi|ma|am|es|df)$/.test(alvoAlias);
    if (!temUf) {
      const parcial = clubes.find((c) => normTxt(c.nome) === alvoAlias || normTxt(c.nome).startsWith(`${alvoAlias} `) || normTxt(c.nome).startsWith(`${alvoAlias}-`));
      if (parcial) return parcial.id;
    }

    return 0;
  }
  async function salvarDadosAtleta() {
    await supabase.from("atletas").update({
      nome: nomeEdit.trim(),
      ano_nascimento: anoNascEdit,
      nacionalidade: nacEdit.toUpperCase(),
      posicao_principal: posPrincipalEdit,
    }).eq("id", atletaId);
    alert("✅ Dados principais atualizados!");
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
    alert("✅ Posicionamento e proficiência salvos!");
    carregarTudo();
  }

  async function adicionarPassagem(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("carreiras_semestrais").upsert({
      atleta_id: atletaId, ano: anoPass, semestre: semPass, clube_id: clubeIdPass,
      numero_camisa: camisaPass, tipo_vinculo: vinculoPass,
      clube_origem_emprestimo_id: vinculoPass === "EMPRESTIMO" ? origemEmpId || null : null,
      jogos: jogosPass, gols: golsPass,
    }, { onConflict: "atleta_id,ano,semestre" });
    if (!error) carregarTudo();
  }

  async function excluirPassagem(passagemId: number) {
    await supabase.from("carreiras_semestrais").delete().eq("id", passagemId);
    carregarTudo();
  }

  async function alternarEmprestimoPassagem(c: any) {
    if (c.tipo_vinculo === "EMPRESTIMO") {
      await supabase.from("carreiras_semestrais").update({ tipo_vinculo: "DEFINITIVO", clube_origem_emprestimo_id: null }).eq("id", c.id);
    } else {
      const origemNome = window.prompt("Digite o nome do clube proprietário (ex: Santos, Paraná):");
      if (origemNome === null) return;
      const origId = buscarClubeIdPorNome(origemNome);
      await supabase.from("carreiras_semestrais").update({ tipo_vinculo: "EMPRESTIMO", clube_origem_emprestimo_id: origId || null }).eq("id", c.id);
    }
    carregarTudo();
  }

  function simularJG() {
    const j = Math.floor(Math.random() * 14) + 12;
    const g = atleta.posicao_principal === "A" ? Math.floor(j * 0.45) : atleta.posicao_principal.includes("M") ? Math.floor(j * 0.18) : Math.floor(Math.random() * 2);
    setJogosPass(j); setGolsPass(g);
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
    if (!resApi.ok || !json.atleta) return alert(json.error || "Não foi possível ler os dados do oGol.");

    // Já corrige automaticamente ano de nascimento, nacionalidade, posição principal, setores, lados e proficiência 20!
    const at = json.atleta;
    const novaPos = at.posicao_principal || atleta.posicao_principal;
    const novosSetores = at.posicoes_detalhadas?.setores || [];
    const novosLados = at.posicoes_detalhadas?.lados || [];
    const novaProf = { ...proficiencia, [novaPos]: 20 };

    setAnoNascEdit(at.ano_nascimento);
    setNacEdit(at.nacionalidade);
    setPosPrincipalEdit(novaPos);
    setSetoresSel(novosSetores);
    setLadosSel(novosLados);
    setProficiencia(novaProf);

    await supabase.from("atletas").update({
      ano_nascimento: at.ano_nascimento,
      nacionalidade: at.nacionalidade,
      posicao_principal: novaPos,
      posicoes_detalhadas: { texto: at.posicoes_detalhadas?.texto || "", setores: novosSetores, lados: novosLados },
      proficiencia_posicoes: novaProf,
    }).eq("id", atletaId);

    const porAno: Record<number, any[]> = {};
    for (const h of at.historicoBruto || []) {
      const anoP = h.anoReal + 30;
      if (!porAno[anoP]) porAno[anoP] = [];
      const origId = h.origem ? buscarClubeIdPorNome(h.origem) : null;
      const origClubeObj = origId ? clubes.find((c) => c.id === origId) : null;
      porAno[anoP].push({
        ano_paralelo: anoP,
        clube_nome: h.clube,
        clube_id: buscarClubeIdPorNome(h.clube),
        origem_nome: origClubeObj ? origClubeObj.nome : h.origem || "",
        origem_id: origId || null,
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
        const top2 = itens.slice(0, 2);
        res.push({ ...top2[1], semestre: 1 });
        res.push({ ...top2[0], semestre: 2 });
      }
    });
    setAlerta3Clubes(avisos);
    setPreviaOgol(res.sort((a, b) => b.ano_paralelo - a.ano_paralelo || b.semestre - a.semestre));
    carregarTudo();
  }

  async function gravarPreviaOgol() {
    if (previaOgol.length === 0) return;
    await supabase.from("carreiras_semestrais").delete().eq("atleta_id", atletaId);
    const rows = previaOgol
      .filter((p) => p.clube_id > 0)
      .map((p) => ({
        atleta_id: atletaId,
        ano: p.ano_paralelo,
        semestre: p.semestre,
        clube_id: p.clube_id,
        numero_camisa: 1,
        tipo_vinculo: p.tipo_vinculo || "DEFINITIVO",
        clube_origem_emprestimo_id: p.tipo_vinculo === "EMPRESTIMO" ? p.origem_id || null : null,
        jogos: p.jogos || 0,
        gols: p.gols || 0,
      }));
    if (rows.length > 0) {
      const { error } = await supabase.from("carreiras_semestrais").insert(rows);
      if (error) return alert(`Erro ao gravar: ${error.message}`);
    }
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
          <button type="submit" className="elifoot-btn">➕ Salvar</button>
        </form>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#001a33] text-[#ffd700]">
              <th className="p-1">Ano</th>
              <th className="p-1">Sem</th>
              <th className="p-1">Clube</th>
              <th className="p-1">#</th>
              <th className="p-1">Obs</th>
              <th className="p-1">J</th>
              <th className="p-1">G</th>
              <th className="p-1 text-right">Ações</th>
            </tr>
          </thead>
          <tbody>
            {carreira.map((c) => (
              <tr key={c.id} className="border-b border-[#004488]">
                <td className="p-1">{c.ano}</td>
                <td className="p-1">{c.semestre}º</td>
                <td className="p-1 font-bold">
                  <a href={`/clubes/${c.clube_id}`} className="text-[#ffd700] underline hover:text-white">
                    {c.clubes?.nome}
                  </a>
                </td>
                <td className="p-1">{c.numero_camisa}</td>
                <td className="p-1">
                  <button
                    type="button"
                    onClick={() => alternarEmprestimoPassagem(c)}
                    className="text-[#ffd700] underline hover:text-white text-left"
                    title="Clique para marcar/desmarcar empréstimo"
                  >
                    {c.tipo_vinculo === "EMPRESTIMO"
                      ? `(emp)${c.origem?.nome ? ` ${c.origem.nome}` : " [definir origem]"}`
                      : c.tipo_vinculo === "BASE"
                      ? "(S20)"
                      : "+ emp"}
                  </button>
                </td>
                <td className="p-1 text-[#f87171] font-bold">{c.jogos}</td>
                <td className="p-1 text-[#f87171] font-bold">{c.gols}</td>
                <td className="p-1 text-right">
                  <button
                    type="button"
                    onClick={() => excluirPassagem(c.id)}
                    className="bg-[#7f1d1d] text-white px-1.5 py-0.5 text-[10px]"
                    title="Apagar este semestre"
                  >
                    🗑️
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
