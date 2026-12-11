import { supabase } from "./supabase";
import { gerarConfrontosDatasEspecificas } from "./motorRodada";

function ordenarTabela(lista: any[]) {
  return [...lista].sort((a, b) => {
    if (b.pontos !== a.pontos) return b.pontos - a.pontos;
    if (b.vitorias !== a.vitorias) return b.vitorias - a.vitorias;
    const sgA = a.gols_pro - a.gols_contra;
    const sgB = b.gols_pro - b.gols_contra;
    if (sgB !== sgA) return sgB - sgA;
    return b.gols_pro - a.gols_pro;
  });
}

function vencedorDuelo(jogos: any[], idA: number, idB: number, rankMap: Map<number, number>): number {
  let gA = 0, gB = 0, fA = 0, fB = 0;
  for (const j of jogos) {
    const gm = Number(j.gols_mandante ?? 0);
    const gv = Number(j.gols_visitante ?? 0);
    if (j.mandante_id === idA) { gA += gm; gB += gv; fB += gv; }
    else { gB += gm; gA += gv; fA += gv; }
  }
  if (gA !== gB) return gA > gB ? idA : idB;
  if (jogos.length > 1 && fA !== fB) return fA > fB ? idA : idB;
  return (rankMap.get(idA) ?? 9999) < (rankMap.get(idB) ?? 9999) ? idA : idB;
}

export async function gerarSerieDAposEstaduais(): Promise<string | null> {
  const { data: comps } = await supabase.from("competicoes").select("*");
  if (!comps) return null;

  let compD = comps.find((c) => c.nome === "Campeonato Brasileiro - Série D");
  if (!compD) {
    const { data: nova } = await supabase
      .from("competicoes")
      .insert({ nome: "Campeonato Brasileiro - Série D", bloco: "BR_NACIONAL", divisao: 4 })
      .select()
      .single();
    compD = nova;
  }
  if (!compD) return null;

  let { data: edD } = await supabase
    .from("edicoes_competicao")
    .select("*")
    .eq("competicao_id", compD.id)
    .eq("ano", 2000)
    .maybeSingle();

  if (!edD) {
    const { data: novaEd } = await supabase
      .from("edicoes_competicao")
      .insert({ competicao_id: compD.id, ano: 2000 })
      .select()
      .single();
    edD = novaEd;
  }
  if (!edD) return null;

  const { data: jaTem } = await supabase.from("classificacoes").select("id").eq("edicao_id", edD.id).limit(1);
  if (jaTem && jaTem.length > 0) return null;

  const estaduais = comps.filter((c) => c.bloco === "BR_ESTADUAL");
  const { data: edsEst } = await supabase
    .from("edicoes_competicao")
    .select("id, competicao_id, campeao_id")
    .eq("ano", 2000)
    .in("competicao_id", estaduais.map((e) => e.id));

  if (!edsEst || edsEst.length < 27 || edsEst.some((e) => !e.campeao_id)) return null;

  const [{ data: clubes }, { data: regioes }, { data: classifsEst }] = await Promise.all([
    supabase.from("clubes").select("id, nome, regiao_id, ranking_nacional").not("regiao_id", "is", null),
    supabase.from("regioes").select("id, nome, sigla"),
    supabase.from("classificacoes").select("*").in("edicao_id", edsEst.map((e) => e.id)),
  ]);
  if (!clubes || !regioes || !classifsEst) return null;

  const brClubes = clubes.filter((c) => (c.ranking_nacional ?? 9999) <= 232);
  const idsABC = new Set(brClubes.filter((c) => c.ranking_nacional <= 72).map((c) => c.id));
  const rebaixadosEstaduais = new Set<number>();

  for (const est of estaduais) {
    const ed = edsEst.find((e) => e.competicao_id === est.id);
    if (!ed) continue;
    let rows = classifsEst.filter((r) => r.edicao_id === ed.id);
    if (est.nome === "Campeonato Rio de Janeiro") {
      rows = rows.filter((r) => r.grupo === "Classificação Geral (11j)");
    }
    const ord = ordenarTabela(rows);
    const qtdReb = ["São Paulo", "Minas Gerais", "Acre", "Tocantins", "Amapá"].some((n) => est.nome.includes(n)) ? 2 : 1;

    // Percorre de baixo para cima ignorando clubes das Séries A, B e C
    let marcados = 0;
    for (let i = ord.length - 1; i >= 0 && marcados < qtdReb; i--) {
      const cid = ord[i].clube_id;
      if (!idsABC.has(cid)) {
        rebaixadosEstaduais.add(cid);
        marcados++;
      }
    }
  }

  const elegiveisD = brClubes.filter((c) => !idsABC.has(c.id) && !rebaixadosEstaduais.has(c.id));
  if (elegiveisD.length < 128) return null;

  const ordemGeo = ["RS", "SC", "PR", "SP", "RJ", "MG", "ES", "MS", "MT", "GO", "DF", "BA", "SE", "AL", "PE", "PB", "RN", "CE", "PI", "MA", "TO", "PA", "AP", "AM", "RR", "AC", "RO"];
  const regMap = new Map(regioes.map((r) => [r.id, ordemGeo.indexOf(r.sigla)]));
  const ordenadosGeo = [...elegiveisD]
    .slice(0, 128)
    .sort((a, b) => (regMap.get(a.regiao_id) ?? 99) - (regMap.get(b.regiao_id) ?? 99) || a.ranking_nacional - b.ranking_nacional);

  const datas1Fase = Array.from({ length: 14 }, (_, i) => 28 + i);
  const novasClassif: any[] = [];
  const novasPartidas: any[] = [];

  for (let g = 0; g < 16; g++) {
    const nomeGrupo = `Grupo ${String(g + 1).padStart(2, "0")}`;
    const slice = ordenadosGeo.slice(g * 8, (g + 1) * 8);
    slice.forEach((c, idx) => novasClassif.push({ edicao_id: edD.id, clube_id: c.id, grupo: nomeGrupo, posicao_anterior: idx + 1 }));
    novasPartidas.push(...gerarConfrontosDatasEspecificas(slice.map((c) => c.id), datas1Fase, 2, edD.id, nomeGrupo));
  }

  await Promise.all([
    supabase.from("classificacoes").insert(novasClassif),
    supabase.from("partidas").insert(novasPartidas),
  ]);
  return "Série D: 128 clubes gerados em 16 grupos (Datas 28 a 41)!";
}
