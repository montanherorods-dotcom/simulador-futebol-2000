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
export async function avancarFasesSerieCD(): Promise<string[]> {
  const logs: string[] = [];
  const msgGeracaoD = await gerarSerieDAposEstaduais();
  if (msgGeracaoD) logs.push(msgGeracaoD);

  const [{ data: comps }, { data: clubes }] = await Promise.all([
    supabase.from("competicoes").select("id, nome"),
    supabase.from("clubes").select("id, ranking_nacional"),
  ]);
  if (!comps || !clubes) return logs;
  const rankMap = new Map<number, number>(clubes.map((c: any) => [c.id, c.ranking_nacional ?? 9999]));

  const compC = comps.find((c) => c.nome === "Campeonato Brasileiro - Série C");
  const compD = comps.find((c) => c.nome === "Campeonato Brasileiro - Série D");
  const { data: eds } = await supabase
    .from("edicoes_competicao")
    .select("*")
    .eq("ano", 2000)
    .in("competicao_id", [compC?.id ?? 0, compD?.id ?? 0]);

  const edC = eds?.find((e) => e.competicao_id === compC?.id);
  const edD = eds?.find((e) => e.competicao_id === compD?.id);

  // --- 1. SÉRIE C ---
  if (edC && !edC.campeao_id) {
    const [{ data: clsC }, { data: jgsC }] = await Promise.all([
      supabase.from("classificacoes").select("*").eq("edicao_id", edC.id),
      supabase.from("partidas").select("*").eq("edicao_id", edC.id),
    ]);
    if (clsC && jgsC) {
      const g1 = ["Grupo A", "Grupo B", "Grupo C", "Grupo D"];
      const fase1Ok = clsC.filter((c) => g1.includes(c.grupo)).every((c) => c.jogos === 14);
      const jaTem2Fase = clsC.some((c) => c.grupo.startsWith("Acesso -"));

      if (fase1Ok && !jaTem2Fase) {
        const tops: number[][] = [];
        const bots: number[][] = [];
              g1.forEach((g) => {
          const ord = ordenarTabela(clsC.filter((c) => c.grupo === g));
          tops.push(ord.slice(0, 4).map((r) => r.clube_id));
          bots.push(ord.slice(4, 8).map((r) => r.clube_id));
        });
        const datas2 = Array.from({ length: 6 }, (_, i) => 42 + i);
        const novasCls: any[] = [];

        const novasJgs: any[] = [];
        for (let i = 0; i < 4; i++) {
          const grpAc = [tops[0][i], tops[1][(i + 1) % 4], tops[2][(i + 2) % 4], tops[3][(i + 3) % 4]];
          const grpDe = [bots[0][i], bots[1][(i + 1) % 4], bots[2][(i + 2) % 4], bots[3][(i + 3) % 4]];
          const nomeAc = `Acesso - Grupo ${i + 1}`;
          const nomeDe = `Descenso - Grupo ${i + 1}`;
          grpAc.forEach((id, p) => novasCls.push({ edicao_id: edC.id, clube_id: id, grupo: nomeAc, posicao_anterior: p + 1 }));
          grpDe.forEach((id, p) => novasCls.push({ edicao_id: edC.id, clube_id: id, grupo: nomeDe, posicao_anterior: p + 1 }));
          novasJgs.push(
            ...gerarConfrontosDatasEspecificas(grpAc, datas2.slice(0, 3), 2, edC.id, nomeAc, false),
            ...gerarConfrontosDatasEspecificas(grpAc, datas2.slice(3, 6), 2, edC.id, nomeAc, true),
            ...gerarConfrontosDatasEspecificas(grpDe, datas2.slice(0, 3), 2, edC.id, nomeDe, false),
            ...gerarConfrontosDatasEspecificas(grpDe, datas2.slice(3, 6), 2, edC.id, nomeDe, true)
          );
        }
        await Promise.all([supabase.from("classificacoes").insert(novasCls), supabase.from("partidas").insert(novasJgs)]);
        logs.push("Série C: 2ª Fase (Acesso e Descenso) gerada (Datas 42 a 47)!");
      }
      const fase2Ok = jaTem2Fase && clsC.filter((c) => c.grupo.startsWith("Acesso -") || c.grupo.startsWith("Descenso -")).every((c) => c.jogos === 6);
      const semisC = jgsC.filter((j) => j.grupo === "Semifinal Acesso");
      if (fase2Ok && semisC.length === 0) {
        const lideresAc = [1, 2, 3, 4].map((i) => ordenarTabela(clsC.filter((c) => c.grupo === `Acesso - Grupo ${i}`))[0]);
        const terceirosDe = [1, 2, 3, 4].map((i) => ordenarTabela(clsC.filter((c) => c.grupo === `Descenso - Grupo ${i}`))[2]);
        const ordAc = ordenarTabela(lideresAc).map((r) => r.clube_id);
        const ordDe = ordenarTabela(terceirosDe).map((r) => r.clube_id);

        await supabase.from("partidas").insert([
          { edicao_id: edC.id, data_calendario: 48, semestre: 2, rodada_fase: "Semifinal Acesso - Ida", grupo: "Semifinal Acesso", mandante_id: ordAc[3], visitante_id: ordAc[0], status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 49, semestre: 2, rodada_fase: "Semifinal Acesso - Volta", grupo: "Semifinal Acesso", mandante_id: ordAc[0], visitante_id: ordAc[3], status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 48, semestre: 2, rodada_fase: "Semifinal Acesso - Ida", grupo: "Semifinal Acesso", mandante_id: ordAc[2], visitante_id: ordAc[1], status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 49, semestre: 2, rodada_fase: "Semifinal Acesso - Volta", grupo: "Semifinal Acesso", mandante_id: ordAc[1], visitante_id: ordAc[2], status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 48, semestre: 2, rodada_fase: "Playoff Descenso - Ida", grupo: "Playoff Descenso C", mandante_id: ordDe[3], visitante_id: ordDe[0], status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 49, semestre: 2, rodada_fase: "Playoff Descenso - Volta", grupo: "Playoff Descenso C", mandante_id: ordDe[0], visitante_id: ordDe[3], status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 48, semestre: 2, rodada_fase: "Playoff Descenso - Ida", grupo: "Playoff Descenso C", mandante_id: ordDe[2], visitante_id: ordDe[1], status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 49, semestre: 2, rodada_fase: "Playoff Descenso - Volta", grupo: "Playoff Descenso C", mandante_id: ordDe[1], visitante_id: ordDe[2], status: "AGENDADA" },
        ]);
        logs.push("Série C: Semifinais do Acesso + Playoff Interno do Descenso gerados (Datas 48 e 49)!");
      }

      const finalC = jgsC.filter((j) => j.grupo === "Final Série C");
      if (semisC.length === 4 && semisC.every((j) => j.status === "CONFIRMADA") && finalC.length === 0) {
        const idas = semisC.filter((j) => j.rodada_fase.includes("Ida"));
        const f1 = vencedorDuelo(semisC.filter((j) => [idas[0].mandante_id, idas[0].visitante_id].includes(j.mandante_id)), idas[0].visitante_id, idas[0].mandante_id, rankMap);
        const f2 = vencedorDuelo(semisC.filter((j) => [idas[1].mandante_id, idas[1].visitante_id].includes(j.mandante_id)), idas[1].visitante_id, idas[1].mandante_id, rankMap);
        const melhor = (rankMap.get(f1) ?? 9999) < (rankMap.get(f2) ?? 9999) ? f1 : f2;
        const pior = melhor === f1 ? f2 : f1;
        await supabase.from("partidas").insert([
          { edicao_id: edC.id, data_calendario: 50, semestre: 2, rodada_fase: "Final - Ida", grupo: "Final Série C", mandante_id: pior, visitante_id: melhor, status: "AGENDADA" },
          { edicao_id: edC.id, data_calendario: 51, semestre: 2, rodada_fase: "Final - Volta", grupo: "Final Série C", mandante_id: melhor, visitante_id: pior, status: "AGENDADA" },
        ]);
        logs.push("Série C: Final gerada (Datas 50 e 51)!");
      } else if (finalC.length === 2 && finalC.every((j) => j.status === "CONFIRMADA")) {
        const camp = vencedorDuelo(finalC, finalC[0].mandante_id, finalC[0].visitante_id, rankMap);
        await supabase.from("edicoes_competicao").update({ campeao_id: camp }).eq("id", edC.id);
        logs.push("Série C: Campeão definido!");
      }
    }
  }
  // --- 2. SÉRIE D & PLAYOFF FINAL C x D ---
  if (edD && !edD.campeao_id) {
    const [{ data: clsD }, { data: jgsD }] = await Promise.all([
      supabase.from("classificacoes").select("*").eq("edicao_id", edD.id),
      supabase.from("partidas").select("*").eq("edicao_id", edD.id),
    ]);
    if (clsD && jgsD && clsD.length > 0) {
      const grupos1D = clsD.filter((c) => c.grupo.startsWith("Grupo "));
      const fase1DOk = grupos1D.every((c) => c.jogos === 14);
      const fasesD = [
        { nome: "16-avos", ida: 42, volta: 43, prox: "Oitavas" },
        { nome: "Oitavas", ida: 44, volta: 45, prox: "Quartas" },
        { nome: "Quartas", ida: 46, volta: 47, prox: "Semifinal" },
        { nome: "Semifinal", ida: 48, volta: 49, prox: "Final" },
        { nome: "Final", ida: 50, volta: 51, prox: null },
      ];

      if (fase1DOk && !jgsD.some((j) => j.grupo === "16-avos")) {
        const classif32: any[] = [];
        for (let g = 1; g <= 16; g++) {
          const nomeG = `Grupo ${String(g).padStart(2, "0")}`;
          const ord = ordenarTabela(grupos1D.filter((c) => c.grupo === nomeG));
          classif32.push(ord[0], ord[1]);
        }
        const ord32 = ordenarTabela(classif32).map((r) => r.clube_id);
        const novasJgs: any[] = [];
        for (let i = 0; i < 16; i++) {
          const melhor = ord32[i], pior = ord32[31 - i];
          novasJgs.push(
            { edicao_id: edD.id, data_calendario: 42, semestre: 2, rodada_fase: "16-avos - Ida", grupo: "16-avos", mandante_id: pior, visitante_id: melhor, status: "AGENDADA" },
            { edicao_id: edD.id, data_calendario: 43, semestre: 2, rodada_fase: "16-avos - Volta", grupo: "16-avos", mandante_id: melhor, visitante_id: pior, status: "AGENDADA" }
          );
        }
        await supabase.from("partidas").insert(novasJgs);
        logs.push("Série D: 16-avos de Final gerados (Datas 42 e 43)!");
      }

      for (let i = 0; i < fasesD.length; i++) {
        const f = fasesD[i];
        const jgsF = jgsD.filter((j) => j.grupo === f.nome);
        if (jgsF.length === 0) continue;
        const prox = fasesD[i + 1];
        if (prox && jgsD.some((j) => j.grupo === prox.nome)) continue;
        if (!jgsF.every((j) => j.status === "CONFIRMADA")) break;

        const idas = jgsF.filter((j) => j.rodada_fase.includes("Ida"));
        const vencs: number[] = [];
        const perds: number[] = [];

        for (const ida of idas) {
          const duelos = jgsF.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
          const v = vencedorDuelo(duelos, ida.visitante_id, ida.mandante_id, rankMap);
          vencs.push(v);
          perds.push(v === ida.visitante_id ? ida.mandante_id : ida.visitante_id);
        }

        if (!prox) {
          await supabase.from("edicoes_competicao").update({ campeao_id: vencs[0] }).eq("id", edD.id);
          logs.push("Série D: Campeão definido!");
          break;
        }

        const ordV = [...vencs].sort((a, b) => (rankMap.get(a) ?? 9999) - (rankMap.get(b) ?? 9999));
        const novasJgs: any[] = [];
        for (let k = 0; k < ordV.length / 2; k++) {
          const m = ordV[k], p = ordV[ordV.length - 1 - k];
          novasJgs.push(
            { edicao_id: edD.id, data_calendario: prox.ida, semestre: 2, rodada_fase: `${prox.nome} - Ida`, grupo: prox.nome, mandante_id: p, visitante_id: m, status: "AGENDADA" },
            { edicao_id: edD.id, data_calendario: prox.volta, semestre: 2, rodada_fase: `${prox.nome} - Volta`, grupo: prox.nome, mandante_id: m, visitante_id: p, status: "AGENDADA" }
          );
        }

        if (f.nome === "Quartas" && !jgsD.some((j) => j.grupo === "Playoff Acesso D")) {
          const ordP = [...perds].sort((a, b) => (rankMap.get(a) ?? 9999) - (rankMap.get(b) ?? 9999));
          novasJgs.push(
            { edicao_id: edD.id, data_calendario: 48, semestre: 2, rodada_fase: "Playoff Acesso - Ida", grupo: "Playoff Acesso D", mandante_id: ordP[3], visitante_id: ordP[0], status: "AGENDADA" },
            { edicao_id: edD.id, data_calendario: 49, semestre: 2, rodada_fase: "Playoff Acesso - Volta", grupo: "Playoff Acesso D", mandante_id: ordP[0], visitante_id: ordP[3], status: "AGENDADA" },
            { edicao_id: edD.id, data_calendario: 48, semestre: 2, rodada_fase: "Playoff Acesso - Ida", grupo: "Playoff Acesso D", mandante_id: ordP[2], visitante_id: ordP[1], status: "AGENDADA" },
            { edicao_id: edD.id, data_calendario: 49, semestre: 2, rodada_fase: "Playoff Acesso - Volta", grupo: "Playoff Acesso D", mandante_id: ordP[1], visitante_id: ordP[2], status: "AGENDADA" }
          );
        }

        await supabase.from("partidas").insert(novasJgs);
        logs.push(`Série D: ${prox.nome} gerada (Datas ${prox.ida} e ${prox.volta})!`);
        break;
      }

      const { data: jgsCAtual } = edC ? await supabase.from("partidas").select("*").eq("edicao_id", edC.id) : { data: [] };
      const poC = (jgsCAtual || []).filter((j) => j.grupo === "Playoff Descenso C");
      const poD = jgsD.filter((j) => j.grupo === "Playoff Acesso D");
      const poFinal = jgsD.filter((j) => j.grupo === "Playoff Final C x D");

      if (
        poC.length === 4 && poC.every((j) => j.status === "CONFIRMADA") &&
        poD.length === 4 && poD.every((j) => j.status === "CONFIRMADA") &&
        poFinal.length === 0
      ) {
        const perdsC = poC.filter((j) => j.rodada_fase.includes("Ida")).map((ida) => {
          const d = poC.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
          const v = vencedorDuelo(d, ida.visitante_id, ida.mandante_id, rankMap);
          return v === ida.visitante_id ? ida.mandante_id : ida.visitante_id;
        });
        const vencsD = poD.filter((j) => j.rodada_fase.includes("Ida")).map((ida) => {
          const d = poD.filter((j) => [ida.mandante_id, ida.visitante_id].includes(j.mandante_id));
          return vencedorDuelo(d, ida.visitante_id, ida.mandante_id, rankMap);
        });

        await supabase.from("partidas").insert([
          { edicao_id: edD.id, data_calendario: 50, semestre: 2, rodada_fase: "Repescagem C x D - Ida", grupo: "Playoff Final C x D", mandante_id: vencsD[0], visitante_id: perdsC[0], status: "AGENDADA" },
          { edicao_id: edD.id, data_calendario: 51, semestre: 2, rodada_fase: "Repescagem C x D - Volta", grupo: "Playoff Final C x D", mandante_id: perdsC[0], visitante_id: vencsD[0], status: "AGENDADA" },
          { edicao_id: edD.id, data_calendario: 50, semestre: 2, rodada_fase: "Repescagem C x D - Ida", grupo: "Playoff Final C x D", mandante_id: vencsD[1], visitante_id: perdsC[1], status: "AGENDADA" },
          { edicao_id: edD.id, data_calendario: 51, semestre: 2, rodada_fase: "Repescagem C x D - Volta", grupo: "Playoff Final C x D", mandante_id: perdsC[1], visitante_id: vencsD[1], status: "AGENDADA" },
        ]);
        logs.push("Repescagem Série C × Série D gerada (Datas 50 e 51)!");
      }
    }
  }

  return logs;
}
