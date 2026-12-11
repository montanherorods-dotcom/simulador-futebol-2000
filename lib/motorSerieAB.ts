import { supabase } from "./supabase";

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

function vencedorMataMata(
  jogos: any[],
  idMelhor: number,
  idPior: number
): number {
  let gMelhor = 0, gPior = 0, foraMelhor = 0, foraPior = 0;
  for (const j of jogos) {
    const gm = Number(j.gols_mandante ?? 0);
    const gv = Number(j.gols_visitante ?? 0);
    if (j.mandante_id === idMelhor) {
      gMelhor += gm; gPior += gv; foraPior += gv;
    } else {
      gPior += gm; gMelhor += gv; foraMelhor += gv;
    }
  }
  if (gMelhor !== gPior) return gMelhor > gPior ? idMelhor : idPior;
  if (jogos.length > 1 && foraMelhor !== foraPior) return foraMelhor > foraPior ? idMelhor : idPior;
  return idMelhor;
}

async function processarDivisaoAB(
  nomeComp: string,
  edId: number,
  campeaoAtual: number | null
): Promise<string | null> {
  if (campeaoAtual) return null;

  const [{ data: classifs }, { data: jogos }] = await Promise.all([
    supabase.from("classificacoes").select("*").eq("edicao_id", edId),
    supabase.from("partidas").select("*").eq("edicao_id", edId),
  ]);
  if (!classifs || !jogos || classifs.length === 0) return null;

  const ord = ordenarTabela(classifs);
  const posMap = new Map<number, number>(ord.map((r, i) => [r.clube_id, i]));
  const tag = nomeComp.includes("Série A") ? "Série A" : "Série B";

  // 1. Quartas de Final (Datas 47 e 48)
  const quartas = jogos.filter((j) => j.grupo === "Quartas");
  if (ord[0]?.jogos === 19 && quartas.length === 0) {
    const pares = [
      [ord[0].clube_id, ord[7].clube_id],
      [ord[1].clube_id, ord[6].clube_id],
      [ord[2].clube_id, ord[5].clube_id],
      [ord[3].clube_id, ord[4].clube_id],
    ];
    const novas: any[] = [];
    for (const [melhor, pior] of pares) {
      novas.push(
        { edicao_id: edId, data_calendario: 47, semestre: 2, rodada_fase: "Quartas - Ida", grupo: "Quartas", mandante_id: pior, visitante_id: melhor, status: "AGENDADA" },
        { edicao_id: edId, data_calendario: 48, semestre: 2, rodada_fase: "Quartas - Volta", grupo: "Quartas", mandante_id: melhor, visitante_id: pior, status: "AGENDADA" }
      );
    }
    await supabase.from("partidas").insert(novas);
    return `${tag}: Quartas de Final geradas (Datas 47 e 48)!`;
  }
  // 2. Semifinal por reclassificação (Datas 49 e 50)
  const semis = jogos.filter((j) => j.grupo === "Semifinal");
  if (quartas.length === 8 && quartas.every((j) => j.status === "CONFIRMADA") && semis.length === 0) {
    const idasQ = quartas.filter((j) => j.rodada_fase.includes("Ida"));
    const vencsQ: number[] = [];
    for (const ida of idasQ) {
      const duelo = quartas.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
      vencsQ.push(vencedorMataMata(duelo, ida.visitante_id, ida.mandante_id));
    }
    const reclassif = [...vencsQ].sort((a, b) => (posMap.get(a) ?? 99) - (posMap.get(b) ?? 99));
    await supabase.from("partidas").insert([
      { edicao_id: edId, data_calendario: 49, semestre: 2, rodada_fase: "Semifinal - Ida", grupo: "Semifinal", mandante_id: reclassif[3], visitante_id: reclassif[0], status: "AGENDADA" },
      { edicao_id: edId, data_calendario: 50, semestre: 2, rodada_fase: "Semifinal - Volta", grupo: "Semifinal", mandante_id: reclassif[0], visitante_id: reclassif[3], status: "AGENDADA" },
      { edicao_id: edId, data_calendario: 49, semestre: 2, rodada_fase: "Semifinal - Ida", grupo: "Semifinal", mandante_id: reclassif[2], visitante_id: reclassif[1], status: "AGENDADA" },
      { edicao_id: edId, data_calendario: 50, semestre: 2, rodada_fase: "Semifinal - Volta", grupo: "Semifinal", mandante_id: reclassif[1], visitante_id: reclassif[2], status: "AGENDADA" },
    ]);
    return `${tag}: Semifinais geradas (Datas 49 e 50)!`;
  }

  // 3. Final (Datas 51 e 52)
  const finais = jogos.filter((j) => j.grupo === "Final");
  if (semis.length === 4 && semis.every((j) => j.status === "CONFIRMADA") && finais.length === 0) {
    const idasS = semis.filter((j) => j.rodada_fase.includes("Ida"));
    const f1 = vencedorMataMata(semis.filter((j) => [idasS[0].mandante_id, idasS[0].visitante_id].includes(j.mandante_id)), idasS[0].visitante_id, idasS[0].mandante_id);
    const f2 = vencedorMataMata(semis.filter((j) => [idasS[1].mandante_id, idasS[1].visitante_id].includes(j.mandante_id)), idasS[1].visitante_id, idasS[1].mandante_id);
    const melhor = (posMap.get(f1) ?? 99) < (posMap.get(f2) ?? 99) ? f1 : f2;
    const pior = melhor === f1 ? f2 : f1;
    await supabase.from("partidas").insert([
      { edicao_id: edId, data_calendario: 51, semestre: 2, rodada_fase: "Final - Ida", grupo: "Final", mandante_id: pior, visitante_id: melhor, status: "AGENDADA" },
      { edicao_id: edId, data_calendario: 52, semestre: 2, rodada_fase: "Final - Volta", grupo: "Final", mandante_id: melhor, visitante_id: pior, status: "AGENDADA" },
    ]);
    return `${tag}: Final gerada (Datas 51 e 52)!`;
  }

  // 4. Encerramento e Campeão
  if (finais.length === 2 && finais.every((j) => j.status === "CONFIRMADA")) {
    const camp = vencedorMataMata(finais, finais[0].visitante_id, finais[0].mandante_id);
    await supabase.from("edicoes_competicao").update({ campeao_id: camp }).eq("id", edId);
    return `${tag}: Campeão definido!`;
  }

  return null;
}

export async function avancarFasesSerieAB(): Promise<string[]> {
  const logs: string[] = [];
  const { data: comps } = await supabase
    .from("competicoes")
    .select("id, nome")
    .in("nome", ["Campeonato Brasileiro - Série A", "Campeonato Brasileiro - Série B"]);
  if (!comps || comps.length < 2) return logs;

  const compA = comps.find((c) => c.nome.includes("Série A"))!;
  const compB = comps.find((c) => c.nome.includes("Série B"))!;

  const { data: eds } = await supabase
    .from("edicoes_competicao")
    .select("*")
    .eq("ano", 2000)
    .in("competicao_id", [compA.id, compB.id]);

  const edA = eds?.find((e) => e.competicao_id === compA.id);
  const edB = eds?.find((e) => e.competicao_id === compB.id);
  if (!edA || !edB) return logs;

  const msgA = await processarDivisaoAB(compA.nome, edA.id, edA.campeao_id);
  if (msgA) logs.push(msgA);

  const msgB = await processarDivisaoAB(compB.nome, edB.id, edB.campeao_id);
  if (msgB) logs.push(msgB);

  // Playoff 18º Série A x 3º Série B (Datas 51 e 52 — assim que as Finais forem geradas)
  const [{ data: clsA }, { data: clsB }, { data: jgsA }, { data: jgsB }] = await Promise.all([
    supabase.from("classificacoes").select("*").eq("edicao_id", edA.id),
    supabase.from("classificacoes").select("*").eq("edicao_id", edB.id),
    supabase.from("partidas").select("*").eq("edicao_id", edA.id),
    supabase.from("partidas").select("*").eq("edicao_id", edB.id),
  ]);

  if (clsA && clsB && jgsA && jgsB) {
    const finalB = jgsB.filter((j) => j.grupo === "Final");
    const jaTemPlayoff = jgsA.some((j) => j.grupo === "Playoff Série A x B");

    if (finalB.length === 2 && !jaTemPlayoff) {
      const ordA = ordenarTabela(clsA);
      const ordB = ordenarTabela(clsB);
      const decimoOitavoA = ordA[17]?.clube_id;
      const finalistasB = new Set([finalB[0].mandante_id, finalB[0].visitante_id]);
      const terceiroB = ordB.find((r) => !finalistasB.has(r.clube_id))?.clube_id;

      if (decimoOitavoA && terceiroB) {
        await supabase.from("partidas").insert([
          { edicao_id: edA.id, data_calendario: 51, semestre: 2, rodada_fase: "Playoff A x B - Ida", grupo: "Playoff Série A x B", mandante_id: terceiroB, visitante_id: decimoOitavoA, status: "AGENDADA" },
          { edicao_id: edA.id, data_calendario: 52, semestre: 2, rodada_fase: "Playoff A x B - Volta", grupo: "Playoff Série A x B", mandante_id: decimoOitavoA, visitante_id: terceiroB, status: "AGENDADA" },
        ]);
        logs.push("Playoff 18º Série A × 3º Série B gerado (Datas 51 e 52)!");
      }
    }
  }

  return logs;
}
