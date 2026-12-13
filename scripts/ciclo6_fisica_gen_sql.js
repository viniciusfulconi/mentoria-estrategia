// Gera o SQL para importar a 2ª fase de FÍSICA do Ciclo 6 e recalcular o ranking.
// Reusa calcularRankings/ordenarEClassificar da produção (lib/rankings.ts).
//
// Entradas: /tmp/ciclo6_db_atual.json (todas as linhas do Ciclo 6 já no banco),
//           /tmp/ciclo6_fis.json (física parseada + resolução de id).
// Saída:    /tmp/upload_ciclo6_fisica.sql  (INSERT das linhas 2fase_fis + UPDATE do ranking)
const fs = require('fs');
const { calcularRankings, ordenarEClassificar } = require('../lib/rankings.ts');

const OVERRIDES = {
  'Marcos Araujo (PEC)': 'ef90a6c4',
  'Claudemir Albino (PEC)': 'bbb9e50f',
  'Leonardo Bertasso (PEC)': 'aa29a35f',
  'Alexis Stanley (PEC)': '421bbf63',
};

const db = JSON.parse(fs.readFileSync('/tmp/ciclo6_db_atual.json', 'utf8'));
const { fis, resolvidos } = JSON.parse(fs.readFileSync('/tmp/ciclo6_fis.json', 'utf8'));

// Dados canônicos (nome/mentor) por id: prioridade alunos_dados; fallback linha do banco.
const adById = new Map(); // preenchido abaixo via arquivo se existir
// Como fallback confiável usamos as próprias linhas do Ciclo 6 no banco (nome/mentor já canônicos).
const dbById = new Map();
db.forEach(r => { if (!dbById.has(r.id_aluno)) dbById.set(r.id_aluno, r); });

// ---- Linhas de fase existentes (1fase, 2fase_mat, 2fase_qui) na forma que rankings.ts espera ----
const faseRows = db.filter(r => r.fase !== 'ranking').map(r => ({
  ciclo_nome: r.ciclo_nome, concurso: r.concurso, id_aluno: r.id_aluno,
  nome_aluno: r.nome_aluno, mentor: r.mentor, fase: r.fase,
  media_1fase: r.media_1fase, nota_matematica: r.nota_matematica,
  nota_fisica: r.nota_fisica, nota_quimica: r.nota_quimica,
  media_linguagens: r.media_linguagens, nota_ingles: r.nota_ingles,
}));

// ---- Novas linhas 2fase_fis ----
const fisRows = [];
for (const f of fis) {
  const id = (resolvidos[f.nome] && resolvidos[f.nome].id) || OVERRIDES[f.nome];
  if (!id) { console.error('SEM ID:', f.nome); process.exit(1); }
  const base = dbById.get(id);
  if (!base) { console.error('id sem linha no banco (aluno novo?):', f.nome, id); process.exit(1); }
  fisRows.push({
    ciclo_nome: 'Ciclo 6', concurso: 'ITA', id_aluno: id,
    nome_aluno: base.nome_aluno, mentor: base.mentor, fase: '2fase_fis',
    nota_fisica: f.nota, notas_questoes: f.qs,
  });
}

// ---- VALIDAÇÃO DE FIDELIDADE: recomputa ranking SEM física e compara ao banco ----
const rkSemFis = ordenarEClassificar(calcularRankings(faseRows));
const rkDb = db.filter(r => r.fase === 'ranking');
const rkDbById = new Map(rkDb.map(r => [r.id_aluno, r]));
let divergencias = 0;
for (const r of rkSemFis) {
  const d = rkDbById.get(r.id_aluno);
  if (!d) { console.error('  recompute tem id ausente no banco:', r.nome_aluno); divergencias++; continue; }
  const dm = Math.abs((r.media_2fase ?? -1) - (d.media_2fase ?? -1));
  if (dm > 1e-6) { console.error(`  media_2fase difere ${r.nome_aluno}: recompute=${r.media_2fase} banco=${d.media_2fase}`); divergencias++; }
  if (r.classificacao !== d.classificacao) { console.error(`  classificacao difere ${r.nome_aluno}: recompute=${r.classificacao} banco=${d.classificacao}`); divergencias++; }
}
console.log(`VALIDAÇÃO sem-física: ${rkSemFis.length} rankings, divergências vs banco: ${divergencias}`);
if (rkSemFis.length !== rkDb.length) console.error(`  ATENÇÃO: contagem ranking recompute=${rkSemFis.length} vs banco=${rkDb.length}`);

// ---- Ranking COM física ----
const todos = [...faseRows, ...fisRows];
const rkComFis = ordenarEClassificar(calcularRankings(todos));
console.log(`\nRanking com física: ${rkComFis.length} linhas`);
if (rkComFis.length !== rkDb.length) console.error(`  ATENÇÃO: contagem mudou (aluno novo?): com-fis=${rkComFis.length} vs banco=${rkDb.length}`);

// ---- SQL ----
const esc = s => s === null || s === undefined ? 'NULL' : `'${String(s).replace(/'/g, "''")}'`;
const num = n => n === null || n === undefined ? 'NULL' : Number(n);
const jsonb = o => (o && Object.keys(o).length) ? `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb` : 'NULL';

let sql = `-- Import Ciclo 6 — 2ª fase FÍSICA + recálculo de ranking\n`;
sql += `-- Gerado por scripts/ciclo6_fisica_gen_sql.js\nBEGIN;\n\n`;

// Segurança: aborta se já houver linhas 2fase_fis do Ciclo 6.
sql += `DO $$ BEGIN\n  IF EXISTS (SELECT 1 FROM resultados WHERE ciclo_nome='Ciclo 6' AND fase='2fase_fis') THEN\n    RAISE EXCEPTION 'Ciclo 6 ja tem 2fase_fis — abortando';\n  END IF;\nEND $$;\n\n`;

// INSERT das linhas de física.
const insCols = ['ciclo_nome', 'concurso', 'id_aluno', 'nome_aluno', 'mentor', 'fase', 'nota_fisica', 'notas_questoes'];
sql += `INSERT INTO resultados (${insCols.join(', ')}) VALUES\n`;
sql += fisRows.map(r => '(' + [
  esc(r.ciclo_nome), esc(r.concurso), esc(r.id_aluno), esc(r.nome_aluno), esc(r.mentor),
  esc(r.fase), num(r.nota_fisica), jsonb(r.notas_questoes),
].join(', ') + ')').join(',\n') + ';\n\n';

// UPDATE das linhas de ranking (media_2fase, nota_fisica, classificacao, resultado_ciclo).
sql += `-- Recálculo do ranking (inclui Física; ausentes viram 0).\n`;
for (const r of rkComFis) {
  sql += `UPDATE resultados SET media_2fase=${num(r.media_2fase)}, nota_fisica=${num(r.nota_fisica)}, `
       + `classificacao=${num(r.classificacao)}, resultado_ciclo=${esc(r.resultado_ciclo)} `
       + `WHERE ciclo_nome='Ciclo 6' AND fase='ranking' AND id_aluno=${esc(r.id_aluno)};\n`;
}
sql += `\nCOMMIT;\n`;

fs.writeFileSync('/tmp/upload_ciclo6_fisica.sql', sql);

// ---- Relatório ----
console.log('\nlinhas 2fase_fis a inserir:', fisRows.length);
console.log('linhas ranking a atualizar:', rkComFis.length);
const comFisSet = new Set(fisRows.map(r => r.id_aluno));
const zerados = rkComFis.filter(r => !comFisSet.has(r.id_aluno)).length;
console.log(`rankings com nota_fisica real: ${comFisSet.size} | zerados (fase existe, não fez): ${zerados}`);
console.log('resultado_ciclo distintos:', [...new Set(rkComFis.map(r => r.resultado_ciclo))]);
console.log('\nTop 5 novo ranking:');
rkComFis.filter(r => r.classificacao <= 5).sort((a,b)=>a.classificacao-b.classificacao)
  .forEach(r => console.log(`  ${r.classificacao}. ${r.nome_aluno}  1f=${r.media_1fase} mat=${r.nota_matematica} fis=${r.nota_fisica} qui=${r.nota_quimica} m2=${(+r.media_2fase).toFixed(4)}`));
console.log('\nSQL salvo em /tmp/upload_ciclo6_fisica.sql');
