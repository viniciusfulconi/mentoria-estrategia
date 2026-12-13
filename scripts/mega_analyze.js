// Análise do megarelatório — 25 alunos selecionados, turma ITA 1º semestre 2026.
// REGRA CENTRAL: nota 0 em qualquer fase = aluno não fez = ausência (null), nunca nota.
// Percentis e médias são recalculados de forma "justa" (só fases realmente feitas);
// a posição oficial da plataforma (que conta 0) é mantida apenas como referência.
// Lê /tmp/mega_data.json, escreve /tmp/mega_analysis.json
const fs = require('fs');
const d = JSON.parse(fs.readFileSync('/tmp/mega_data.json', 'utf8'));

const CICLOS = ['Ciclo 1', 'Ciclo 2', 'Ciclo 3', 'Ciclo 4', 'Ciclo 5', 'Ciclo 6'];
const CONCURSO = { 'Ciclo 1': 'ITA', 'Ciclo 2': 'IME', 'Ciclo 3': 'ITA', 'Ciclo 4': 'ITA', 'Ciclo 5': 'ITA', 'Ciclo 6': 'ITA' };
const FASEKEY = { '1fase': 'media_1fase', '2fase_mat': 'nota_matematica', '2fase_fis': 'nota_fisica', '2fase_qui': 'nota_quimica', '2fase_port': 'media_linguagens', '2fase_ing': 'nota_ingles' };

// ---------- helpers ----------
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const std = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
function slope(pts) {
  if (pts.length < 2) return null;
  const sx = mean(pts.map(p => p.x)), sy = mean(pts.map(p => p.y));
  const num = pts.reduce((s, p) => s + (p.x - sx) * (p.y - sy), 0);
  const den = pts.reduce((s, p) => s + (p.x - sx) ** 2, 0);
  return den === 0 ? null : num / den;
}
function pctl(val, arr) {
  const v = arr.filter(x => x !== null && x !== undefined);
  if (!v.length || val === null || val === undefined) return null;
  return Math.round(100 * v.filter(x => x < val).length / v.length);
}
const zeroNull = v => (v === null || v === undefined || v === 0) ? null : v; // 0 = ausência

// ---------- coorte: notas justas por ciclo a partir de TODAS as linhas de fase ----------
// fair[ciclo][id] = {m1, mat, fis, qui, port, ing} (0 → null)
const fair = {};
for (const r of d.fasesAll) {
  const cic = r.ciclo_nome;
  fair[cic] = fair[cic] || {};
  const o = fair[cic][r.id_aluno] = fair[cic][r.id_aluno] || { m1: null, mat: null, fis: null, qui: null, port: null, ing: null };
  const v = zeroNull(r[FASEKEY[r.fase]]);
  if (r.fase === '1fase') o.m1 = v;
  else if (r.fase === '2fase_mat') o.mat = v;
  else if (r.fase === '2fase_fis') o.fis = v;
  else if (r.fase === '2fase_qui') o.qui = v;
  else if (r.fase === '2fase_port') o.port = v;
  else if (r.fase === '2fase_ing') o.ing = v;
}
// média justa por aluno+ciclo (fórmula da plataforma, mas só com fases feitas)
function mediaJusta(cic, o) {
  if (CONCURSO[cic] === 'IME') {
    const notas = [o.mat, o.fis, o.qui, o.port, o.ing], pesos = [3, 2.5, 2.5, 1, 1];
    let s = 0, pt = 0;
    notas.forEach((n, i) => { if (n !== null) { s += n * pesos[i]; pt += pesos[i]; } });
    return pt > 0 ? s / pt : null;
  }
  const notas = [o.m1, o.mat, o.fis, o.qui, o.port].filter(n => n !== null);
  return notas.length ? mean(notas) : null;
}
// distribuições da coorte por ciclo (p/ percentis justos)
const dist = {}; // dist[ciclo] = {media:[], mat:[], fis:[], qui:[], port:[], m1:[]}
for (const cic of CICLOS) {
  dist[cic] = { media: [], mat: [], fis: [], qui: [], port: [], m1: [] };
  for (const o of Object.values(fair[cic] || {})) {
    const mj = mediaJusta(cic, o);
    if (mj !== null) dist[cic].media.push(mj);
    for (const k of ['mat', 'fis', 'qui', 'port', 'm1']) if (o[k] !== null) dist[cic][k].push(o[k]);
  }
}

// ---------- organiza linhas dos 25 ----------
const porAluno = {};
for (const r of d.res) {
  porAluno[r.id_aluno] = porAluno[r.id_aluno] || {};
  porAluno[r.id_aluno][r.ciclo_nome] = porAluno[r.id_aluno][r.ciclo_nome] || {};
  porAluno[r.id_aluno][r.ciclo_nome][r.fase] = r;
}
const cohortRk = {};
for (const r of d.resAll) { cohortRk[r.ciclo_nome] = cohortRk[r.ciclo_nome] || []; cohortRk[r.ciclo_nome].push(r); }
const fasesPorCiclo = {};
for (const r of d.fasesAll) { fasesPorCiclo[r.ciclo_nome] = fasesPorCiclo[r.ciclo_nome] || new Set(); fasesPorCiclo[r.ciclo_nome].add(r.fase); }

// ---------- provas antigas ----------
const provaNome = Object.fromEntries(d.pa.map(p => [p.id, p.nome]));
const matPorQ = {};
for (const q of d.qpa) { matPorQ[q.prova_id] = matPorQ[q.prova_id] || {}; matPorQ[q.prova_id][q.numero] = q.materia; }
const provasPorAluno = {};
for (const c of d.cor) {
  const mats = {};
  for (const [num, resp] of Object.entries(c.respostas || {})) {
    const m = (matPorQ[c.prova_id] || {})[num] || '?';
    mats[m] = mats[m] || { acertou: 0, chute: 0, nao_sabia: 0, total: 0 };
    if (resp === 'acertou') mats[m].acertou++;
    else if (resp === 'chute') mats[m].chute++;
    else mats[m].nao_sabia++;
    mats[m].total++;
  }
  provasPorAluno[c.aluno_id] = provasPorAluno[c.aluno_id] || [];
  provasPorAluno[c.aluno_id].push({ prova: provaNome[c.prova_id] || c.prova_id, mats, confirmada: !!c.confirmed_at });
}
const provasAgendadas = {};
for (const p of d.pal) provasAgendadas[p.aluno_id] = (provasAgendadas[p.aluno_id] || 0) + 1;

// ---------- atendimentos ----------
const atPorAluno = {};
for (const a of d.atendimentos) {
  const o = atPorAluno[a.id_aluno] = atPorAluno[a.id_aluno] || { n: 0, minutos: 0, tipos: {}, mentores: new Set(), ultimo: null };
  o.n++; o.minutos += a.duracao_minutos || 0;
  o.tipos[a.tipo || '?'] = (o.tipos[a.tipo || '?'] || 0) + 1;
  if (a.mentor) o.mentores.add(a.mentor);
  if (a.data_atendimento && (!o.ultimo || a.data_atendimento > o.ultimo)) o.ultimo = a.data_atendimento;
}

// ---------- análise por aluno ----------
const FASES_2F = [['mat', '2fase_mat'], ['fis', '2fase_fis'], ['qui', '2fase_qui'], ['port', '2fase_port']];
const alunosOut = [];

for (const [nomeListado, info] of Object.entries(d.alunos)) {
  const id = info.id;
  const ciclosData = [];
  const serie = { m1: [], mat: [], fis: [], qui: [], port: [], media: [], pct: [] };
  const faltas = [];

  CICLOS.forEach((cic, ix) => {
    const c = (porAluno[id] || {})[cic] || {};
    const rk = c['ranking'];
    const f1 = c['1fase'];
    const o = (fair[cic] || {})[id] || { m1: null, mat: null, fis: null, qui: null, port: null, ing: null };
    const isIME = CONCURSO[cic] === 'IME';
    const mj = mediaJusta(cic, o);
    const participou = !!rk || mj !== null;

    const row = {
      ciclo: cic, concurso: CONCURSO[cic], participou,
      m1: o.m1, mat: o.mat, fis: o.fis, qui: o.qui, port: o.port, ing: o.ing,
      media: mj,                          // média JUSTA (sem ausências)
      mediaOf: rk?.media_2fase ?? null,   // média oficial (ausência = 0) — referência
      pos: rk?.classificacao ?? null, de: (cohortRk[cic] || []).length,
      resultado: rk?.resultado_ciclo ?? null,
      acM: f1?.acertos_mat_1f ?? null, acF: f1?.acertos_fis_1f ?? null,
      acQ: f1?.acertos_qui_1f ?? null, acI: f1?.acertos_ing_1f ?? null,
      pct: pctl(mj, dist[cic].media),
      pctMat: pctl(o.mat, dist[cic].mat), pctFis: pctl(o.fis, dist[cic].fis),
      pctQui: pctl(o.qui, dist[cic].qui), pctPort: pctl(o.port, dist[cic].port),
    };
    // faltas: fase aplicada no ciclo, aluno participou do ciclo, mas não fez a fase (sem linha OU nota 0)
    if (participou) {
      for (const [sig, fase] of FASES_2F) {
        if (fasesPorCiclo[cic]?.has(fase) && o[sig] === null) faltas.push(`${cic}: 2ª fase ${sig === 'port' ? 'Port' : sig[0].toUpperCase() + sig.slice(1)}`);
      }
      if (fasesPorCiclo[cic]?.has('1fase') && o.m1 === null) faltas.push(`${cic}: 1ª fase`);
    } else if ((cohortRk[cic] || []).length) faltas.push(`${cic}: ciclo inteiro`);

    ciclosData.push(row);

    if (row.m1 !== null) serie.m1.push({ x: ix, y: row.m1 });
    if (!isIME) {
      for (const k of ['mat', 'fis', 'qui', 'port']) if (row[k] !== null) serie[k].push({ x: ix, y: row[k] });
      if (mj !== null) serie.media.push({ x: ix, y: mj });
    }
    if (row.pct !== null) serie.pct.push({ x: ix, y: row.pct });
  });

  const tend = {};
  for (const k of Object.keys(serie)) tend[k] = slope(serie[k]);

  const recentes = {};
  for (const k of ['mat', 'fis', 'qui', 'port', 'm1']) {
    const pts = serie[k].slice(-2).map(p => p.y);
    recentes[k] = pts.length ? +mean(pts).toFixed(2) : null;
  }

  const consistencia = std(serie.pct.map(p => p.y));

  const provas = provasPorAluno[id] || [];
  const paMat = {};
  for (const p of provas) for (const [m, v] of Object.entries(p.mats)) {
    paMat[m] = paMat[m] || { acertou: 0, chute: 0, nao_sabia: 0, total: 0 };
    for (const k of ['acertou', 'chute', 'nao_sabia', 'total']) paMat[m][k] += v[k];
  }

  const at = atPorAluno[id];
  alunosOut.push({
    nomeListado, id, nome: info.nome, mentor: info.mentor, ingresso: info.ingresso,
    ciclos: ciclosData, tendencias: tend, recentes,
    consistenciaPct: consistencia !== null ? +consistencia.toFixed(1) : null,
    faltas,
    provasAntigas: { feitas: provas.length, agendadas: provasAgendadas[id] || 0, porMateria: paMat, detalhe: provas },
    atendimentos: at ? { n: at.n, minutos: at.minutos, tipos: at.tipos, mentores: [...at.mentores], ultimo: at.ultimo } : { n: 0, minutos: 0, tipos: {}, mentores: [], ultimo: null },
  });
}

const turmaStats = {
  porCiclo: Object.fromEntries(CICLOS.map(c => [c, {
    n: (cohortRk[c] || []).length,
    nJusta: dist[c].media.length,
    mediaTurma: mean(dist[c].media)?.toFixed(2) ?? null,
  }])),
  zerosDescartados: d.fasesAll.filter(r => r[FASEKEY[r.fase]] === 0).length,
};

fs.writeFileSync('/tmp/mega_analysis.json', JSON.stringify({ alunos: alunosOut, turmaStats }, null, 1));

// ---------- resumo console ----------
console.log('=== RESUMO (percentil JUSTO médio C5–C6; 0 = ausência descartada) ===');
const rank = alunosOut.map(a => {
  const pctRec = a.ciclos.slice(-2).map(c => c.pct).filter(x => x !== null);
  return { a, pctRec: pctRec.length ? mean(pctRec) : -1 };
}).sort((x, y) => y.pctRec - x.pctRec);
for (const { a, pctRec } of rank) {
  const t = a.tendencias;
  const fmt = v => v === null ? '  — ' : (v >= 0 ? '+' : '') + v.toFixed(2);
  console.log(`${a.nome.padEnd(42).slice(0, 42)} pct~${String(Math.round(pctRec)).padStart(3)} | tend media=${fmt(t.media)} mat=${fmt(t.mat)} fis=${fmt(t.fis)} qui=${fmt(t.qui)} | 1f=${fmt(t.m1)} | PA:${a.provasAntigas.feitas} At:${a.atendimentos.n} | faltas:${a.faltas.length}`);
}
console.log('\nzeros descartados na turma:', turmaStats.zerosDescartados);
console.log('Turma por ciclo:', JSON.stringify(turmaStats.porCiclo));
