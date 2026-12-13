// Gera o megarelatório HTML a partir de /tmp/mega_analysis.json
const fs = require('fs');
const { alunos, turmaStats } = JSON.parse(fs.readFileSync('/tmp/mega_analysis.json', 'utf8'));

const CICLOS = ['Ciclo 1', 'Ciclo 2', 'Ciclo 3', 'Ciclo 4', 'Ciclo 5', 'Ciclo 6'];
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (v, d = 1) => v === null || v === undefined ? '—' : (+v).toFixed(d).replace('.', ',');
const fmtS = (v, d = 2) => v === null || v === undefined ? '—' : ((v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d).replace('.', ','));

// ---------- métricas derivadas ----------
for (const a of alunos) {
  const last2 = a.ciclos.filter(c => c.pct !== null).slice(-2);
  a.nivel = last2.length ? Math.round(mean(last2.map(c => c.pct))) : null;
  a.tendPct = a.tendencias.pct;
  const c6 = a.ciclos.find(c => c.ciclo === 'Ciclo 6');
  a.c6 = c6 && c6.participou ? c6 : null;
  // trava: matérias com média recente < 4.0 (regra da plataforma: qualquer 2ªfase < 4 reprova)
  a.travas = ['mat', 'fis', 'qui', 'port'].filter(m => a.recentes[m] !== null && a.recentes[m] < 4.0);
  // chute-dependência nas provas antigas
  let ac = 0, ch = 0, ns = 0;
  for (const m of Object.values(a.provasAntigas.porMateria)) { ac += m.acertou; ch += m.chute; ns += m.nao_sabia; }
  a.pa = { ac, ch, ns, total: ac + ch + ns, taxaOficial: ac + ch + ns ? (ac + ch) / (ac + ch + ns) : null, taxaReal: ac + ch + ns ? ac / (ac + ch + ns) : null, chuteDep: (ac + ch) ? ch / (ac + ch) : null };
  // tier
  a.tier = a.nivel === null ? 'D' : a.nivel >= 90 ? 'A' : a.nivel >= 75 ? 'B' : a.nivel >= 60 ? 'C' : 'D';
}
alunos.sort((x, y) => (y.nivel ?? -1) - (x.nivel ?? -1));
alunos.forEach((a, i) => a.rank = i + 1);

const TIER = {
  A: { nome: 'Prontos', desc: 'Nível de aprovação hoje — manter ritmo e lapidar', cor: '#1E7F4F', bg: '#E4F1E9' },
  B: { nome: 'Fortes', desc: 'Perto da barra — 1 ou 2 frentes decidem', cor: '#1F5FA8', bg: '#E3ECF7' },
  C: { nome: 'Em construção', desc: 'Potencial real, exige plano dirigido por matéria', cor: '#B7770A', bg: '#F7EEDA' },
  D: { nome: 'Atenção', desc: 'Tendência ou nível preocupante — decisão caso a caso', cor: '#B3362B', bg: '#F7E4E1' },
};

// ---------- SVG helpers ----------
const MATCOLORS = { mat: '#1F5FA8', fis: '#B3362B', qui: '#1E7F4F', port: '#8A5FBF' };
function chartEvolucao(a, w = 320, h = 120) {
  // notas reais 2ª fase (só ITA) por ciclo — 4 linhas
  const pad = { l: 22, r: 8, t: 8, b: 16 };
  const X = i => pad.l + i * (w - pad.l - pad.r) / (CICLOS.length - 1);
  const Y = v => pad.t + (10 - v) * (h - pad.t - pad.b) / 10;
  let s = `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Evolução das notas de 2ª fase">`;
  for (const g of [0, 2, 4, 6, 8, 10]) {
    s += `<line x1="${pad.l}" y1="${Y(g)}" x2="${w - pad.r}" y2="${Y(g)}" stroke="${g === 4 ? '#E4B8B3' : '#E3E8ED'}" stroke-width="1" ${g === 4 ? 'stroke-dasharray="3 3"' : ''}/>`;
    s += `<text x="${pad.l - 4}" y="${Y(g) + 3}" class="ax">${g}</text>`;
  }
  CICLOS.forEach((c, i) => s += `<text x="${X(i)}" y="${h - 3}" class="ax" text-anchor="middle">C${i + 1}</text>`);
  for (const [sig, cor] of Object.entries(MATCOLORS)) {
    const pts = a.ciclos.map((c, i) => ({ i, v: c.concurso === 'IME' ? null : c[sig] })).filter(p => p.v !== null);
    if (!pts.length) continue;
    if (pts.length > 1) s += `<polyline fill="none" stroke="${cor}" stroke-width="1.8" points="${pts.map(p => X(p.i).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ')}"/>`;
    for (const p of pts) s += `<circle cx="${X(p.i)}" cy="${Y(p.v)}" r="2.4" fill="${cor}"/>`;
    const lp = pts[pts.length - 1];
    s += `<circle cx="${X(lp.i)}" cy="${Y(lp.v)}" r="3.6" fill="none" stroke="${cor}" stroke-width="1.4"/>`;
  }
  return s + '</svg>';
}
function chartPct(a, w = 320, h = 120) {
  const pad = { l: 26, r: 8, t: 8, b: 16 };
  const X = i => pad.l + i * (w - pad.l - pad.r) / (CICLOS.length - 1);
  const Y = v => pad.t + (100 - v) * (h - pad.t - pad.b) / 100;
  let s = `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Percentil na turma por ciclo">`;
  for (const g of [0, 25, 50, 75, 100]) {
    s += `<line x1="${pad.l}" y1="${Y(g)}" x2="${w - pad.r}" y2="${Y(g)}" stroke="#E3E8ED"/>`;
    s += `<text x="${pad.l - 4}" y="${Y(g) + 3}" class="ax">${g}</text>`;
  }
  CICLOS.forEach((c, i) => s += `<text x="${X(i)}" y="${h - 3}" class="ax" text-anchor="middle">C${i + 1}</text>`);
  const pts = a.ciclos.map((c, i) => ({ i, v: c.pct })).filter(p => p.v !== null);
  if (pts.length > 1) {
    s += `<polygon fill="#1F5FA81a" points="${X(pts[0].i)},${Y(0)} ${pts.map(p => X(p.i).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ')} ${X(pts[pts.length - 1].i)},${Y(0)}"/>`;
    s += `<polyline fill="none" stroke="#1F5FA8" stroke-width="2" points="${pts.map(p => X(p.i).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' ')}"/>`;
  }
  for (const p of pts) s += `<circle cx="${X(p.i)}" cy="${Y(p.v)}" r="2.6" fill="#1F5FA8"/>`;
  if (pts.length) { const lp = pts[pts.length - 1]; s += `<circle cx="${X(lp.i)}" cy="${Y(lp.v)}" r="4" fill="none" stroke="#1F5FA8" stroke-width="1.5"/>`; }
  return s + '</svg>';
}
function scatterSVG(w = 860, h = 460) {
  const pad = { l: 46, r: 16, t: 26, b: 40 };
  const xs = alunos.map(a => a.tendPct ?? 0);
  const xmax = Math.max(8, ...xs.map(Math.abs)) * 1.15;
  const X = v => pad.l + (v + xmax) * (w - pad.l - pad.r) / (2 * xmax);
  const Y = v => pad.t + (100 - v) * (h - pad.t - pad.b) / 100;
  let s = `<svg viewBox="0 0 ${w} ${h}" class="chart" role="img" aria-label="Nível atual × tendência">`;
  s += `<rect x="${X(0)}" y="${pad.t}" width="${w - pad.r - X(0)}" height="${Y(75) - pad.t}" fill="#1E7F4F0d"/>`;
  s += `<rect x="${pad.l}" y="${Y(75)}" width="${X(0) - pad.l}" height="${h - pad.b - Y(75)}" fill="#B3362B0a"/>`;
  for (const g of [0, 25, 50, 75, 100]) { s += `<line x1="${pad.l}" y1="${Y(g)}" x2="${w - pad.r}" y2="${Y(g)}" stroke="#E3E8ED"/><text x="${pad.l - 6}" y="${Y(g) + 3}" class="ax" text-anchor="end">${g}</text>`; }
  s += `<line x1="${X(0)}" y1="${pad.t}" x2="${X(0)}" y2="${h - pad.b}" stroke="#B8C2CC" stroke-dasharray="4 3"/>`;
  s += `<text x="${X(0) + 6}" y="${pad.t + 12}" class="axl">tendência estável →</text>`;
  s += `<text x="${pad.l}" y="${h - 8}" class="axl">← perdendo percentil por ciclo</text>`;
  s += `<text x="${w - pad.r}" y="${h - 8}" class="axl" text-anchor="end">ganhando percentil por ciclo →</text>`;
  s += `<text x="${pad.l - 34}" y="${pad.t + 8}" class="axl" transform="rotate(-90 ${pad.l - 34} ${pad.t + 8})" text-anchor="end">nível atual (percentil C5–C6)</text>`;
  for (const a of alunos) {
    if (a.nivel === null) continue;
    const x = X(a.tendPct ?? 0), y = Y(a.nivel);
    const cor = TIER[a.tier].cor;
    const iniciais = a.nome.split(' ').filter(w => w.length > 2).map(w => w[0]).slice(0, 3).join('');
    s += `<circle cx="${x}" cy="${y}" r="7" fill="${cor}" fill-opacity="0.85"><title>${esc(a.nome)} — nível ${a.nivel}, tendência ${fmtS(a.tendPct)}/ciclo</title></circle>`;
    s += `<text x="${x}" y="${y - 10}" class="pt" text-anchor="middle">${esc(iniciais)}</text>`;
  }
  return s + '</svg>';
}
function barsPA(a) {
  const mats = ['Matemática', 'Física', 'Química', 'Inglês', 'Português'];
  let rows = '';
  for (const m of mats) {
    const v = a.provasAntigas.porMateria[m];
    if (!v || !v.total) continue;
    const pa = 100 * v.acertou / v.total, pc = 100 * v.chute / v.total;
    rows += `<div class="parow"><span class="palbl">${m.slice(0, 3)}</span><div class="pabar"><span class="pa-ac" style="width:${pa.toFixed(1)}%"></span><span class="pa-ch" style="width:${pc.toFixed(1)}%"></span></div><span class="paval">${v.acertou}+${v.chute}<em>/${v.total}</em></span></div>`;
  }
  return rows || '<p class="mutedtxt">Sem provas antigas corrigidas na plataforma.</p>';
}

// ---------- insights automáticos ----------
function insights(a) {
  const pos = [], neg = [];
  const mats = { mat: 'Matemática', fis: 'Física', qui: 'Química', port: 'Português' };
  // forças e fraquezas por percentil recente
  const c56 = a.ciclos.slice(4);
  const pctm = {};
  for (const [sig, key] of [['mat', 'pctMat'], ['fis', 'pctFis'], ['qui', 'pctQui'], ['port', 'pctPort']]) {
    const v = c56.map(c => c[key]).filter(x => x !== null);
    pctm[sig] = v.length ? Math.round(mean(v)) : null;
  }
  const ord = Object.entries(pctm).filter(([, v]) => v !== null).sort((x, y) => y[1] - x[1]);
  if (ord.length) {
    const [topSig, topV] = ord[0];
    if (topV >= 75) pos.push(`<b>${mats[topSig]}</b> é o ponto forte (percentil ${topV} da turma nos ciclos recentes).`);
    const [lowSig, lowV] = ord[ord.length - 1];
    if (lowV < 55) neg.push(`<b>${mats[lowSig]}</b> é a frente mais frágil (percentil ${lowV} recente).`);
  }
  // tendências fortes
  for (const [sig, nome] of Object.entries(mats)) {
    const t = a.tendencias[sig];
    if (t !== null && t >= 0.35) pos.push(`${nome} em clara ascensão: ${fmtS(t)} ponto/ciclo na 2ª fase.`);
    if (t !== null && t <= -0.35) neg.push(`${nome} em queda: ${fmtS(t)} ponto/ciclo na 2ª fase.`);
  }
  if (a.tendencias.m1 !== null && a.tendencias.m1 >= 0.25) pos.push(`1ª fase em evolução consistente (${fmtS(a.tendencias.m1)}/ciclo).`);
  if (a.tendencias.m1 !== null && a.tendencias.m1 <= -0.25) neg.push(`1ª fase em declínio (${fmtS(a.tendencias.m1)}/ciclo).`);
  // travas
  if (a.travas.length) neg.push(`Nota recente abaixo da barra de 4,0 em: <b>${a.travas.map(t => mats[t]).join(', ')}</b> — pela régua da plataforma, reprovaria mesmo com boa média.`);
  // chute
  if (a.pa.total >= 40 && a.pa.chuteDep >= 0.30) neg.push(`${Math.round(a.pa.chuteDep * 100)}% dos acertos em provas antigas vieram de chute — nível real abaixo do placar.`);
  if (a.pa.total >= 40 && a.pa.chuteDep !== null && a.pa.chuteDep <= 0.12) pos.push(`Acerto “limpo” em provas antigas (só ${Math.round(a.pa.chuteDep * 100)}% de chute) — conhecimento sólido.`);
  // consistência
  if (a.consistenciaPct !== null && a.consistenciaPct <= 6) pos.push(`Muito consistente: percentil na turma oscila pouco (±${String(a.consistenciaPct).replace('.', ',')}).`);
  if (a.consistenciaPct !== null && a.consistenciaPct >= 15) neg.push(`Oscilação alta entre ciclos (±${String(a.consistenciaPct).replace('.', ',')} de percentil) — desempenho pouco previsível.`);
  // faltas
  if (a.faltas.length >= 3) neg.push(`${a.faltas.length} fases perdidas no semestre (${esc(a.faltas.slice(0, 3).join('; '))}${a.faltas.length > 3 ? '…' : ''}).`);
  // engajamento
  if (a.provasAntigas.feitas === 0) neg.push(`Nenhuma prova antiga corrigida na plataforma.`);
  return { pos, neg };
}

// ---------- HTML ----------
const css = `
:root{--paper:#F4F6F8;--card:#FFFFFF;--ink:#182635;--muted:#5A6B7E;--line:#DDE4EA;--accent:#1F5FA8;--good:#1E7F4F;--warn:#B7770A;--crit:#B3362B}
*{box-sizing:border-box}
body{background:var(--paper);color:var(--ink);font:15px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0;font-variant-numeric:tabular-nums}
.wrap{max-width:1060px;margin:0 auto;padding:36px 28px 90px}
h1,h2,h3{font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;letter-spacing:-.015em;text-wrap:balance;margin:0}
h1{font-size:34px;font-weight:700;line-height:1.15}
h2{font-size:21px;font-weight:600;margin:0 0 4px}
h3{font-size:16px;font-weight:600}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
.sub{color:var(--muted);max-width:72ch}
section{margin-top:44px}
.card{background:var(--card);border:1px solid var(--line);border-radius:4px;padding:18px 20px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:18px}
.kpi{background:var(--card);border:1px solid var(--line);border-radius:4px;padding:12px 14px}
.kpi b{display:block;font-size:24px;font-weight:700;font-family:"Avenir Next",system-ui,sans-serif}
.kpi span{font-size:12px;color:var(--muted)}
table{border-collapse:collapse;width:100%;font-size:13px}
th{font-size:10.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);font-weight:600;text-align:left;padding:6px 8px;border-bottom:2px solid var(--line);white-space:nowrap}
td{padding:5.5px 8px;border-bottom:1px solid #ECF0F3;white-space:nowrap}
tr:last-child td{border-bottom:none}
.num{text-align:right;font-feature-settings:"tnum"}
th.num{text-align:right}
.tblwrap{overflow-x:auto}
.chip{display:inline-block;font-size:11px;font-weight:600;padding:2px 8px;border-radius:20px;line-height:1.5}
.cell-good{color:var(--good);font-weight:600}
.cell-warn{color:var(--warn);font-weight:600}
.cell-crit{color:var(--crit);font-weight:600}
.cell-abs{color:#A6B2BD;font-style:italic}
.ax{font-size:9px;fill:#8B99A6}
.axl{font-size:10.5px;fill:#5A6B7E}
.pt{font-size:9px;fill:#44536422;font-weight:600}
svg.chart{width:100%;height:auto;display:block}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--muted);margin-top:6px}
.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}
.aluno{background:var(--card);border:1px solid var(--line);border-radius:4px;padding:22px 24px;margin-top:18px;scroll-margin-top:20px}
.ahead{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:12px;margin-bottom:14px}
.arank{font-family:"Avenir Next",system-ui,sans-serif;font-size:26px;font-weight:700;color:#B8C2CC;min-width:44px}
.anome{font-size:19px;font-weight:650;font-family:"Avenir Next",system-ui,sans-serif}
.ameta{color:var(--muted);font-size:12.5px}
.agrid{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:14px 0}
@media(max-width:760px){.agrid{grid-template-columns:1fr}}
.chartbox h4{margin:0 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);font-weight:600}
.insights{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-top:12px}
@media(max-width:760px){.insights{grid-template-columns:1fr}}
.insights ul{margin:6px 0 0;padding-left:18px}
.insights li{margin-bottom:5px;font-size:13.5px}
.ins-pos h4{color:var(--good)}.ins-neg h4{color:var(--crit)}
.insights h4{margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.08em;font-weight:700}
.parow{display:flex;align-items:center;gap:8px;margin-bottom:5px}
.palbl{font-size:11px;font-weight:600;color:var(--muted);width:28px}
.pabar{flex:1;height:12px;background:#EDF1F4;border-radius:2px;overflow:hidden;display:flex}
.pa-ac{background:var(--good);height:100%}
.pa-ch{background:#D9B65C;height:100%}
.paval{font-size:11.5px;color:var(--ink);min-width:52px;text-align:right;font-family:ui-monospace,"SF Mono",monospace}
.paval em{color:#8B99A6;font-style:normal}
.mutedtxt{color:var(--muted);font-size:13px;margin:4px 0}
.toc{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.toc a{font-size:12px;color:var(--accent);text-decoration:none;border:1px solid var(--line);background:var(--card);border-radius:20px;padding:3px 10px}
.toc a:hover,.toc a:focus-visible{border-color:var(--accent);outline:none}
.note{border-left:3px solid var(--warn);background:#FCF7EC;padding:10px 14px;font-size:13px;border-radius:0 4px 4px 0;margin-top:14px}
footer{margin-top:60px;color:var(--muted);font-size:12px;border-top:1px solid var(--line);padding-top:16px}
.tiergrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:14px}
.tierbox{border:1px solid var(--line);border-radius:4px;background:var(--card);padding:14px 16px}
.tierbox h3{display:flex;align-items:center;gap:8px}
.tierbox ol{margin:8px 0 0;padding-left:20px;font-size:13.5px}
.tierbox li{margin-bottom:3px}
.tierbox .tdesc{font-size:12px;color:var(--muted);margin:2px 0 0}
a.aname{color:inherit;text-decoration:none}
a.aname:hover{color:var(--accent)}
@media print{.aluno{break-inside:avoid}}
`;

function tierChip(t) { const T = TIER[t]; return `<span class="chip" style="background:${T.bg};color:${T.cor}">${t} · ${T.nome}</span>`; }
// fase considerada aplicada no ciclo se algum dos 25 tem nota real nela
const faseAplicada = {};
for (const c of CICLOS) {
  faseAplicada[c] = {};
  for (const sig of ['m1', 'mat', 'fis', 'qui', 'port']) {
    faseAplicada[c][sig] = alunos.some(a => { const r = a.ciclos.find(x => x.ciclo === c); return r && r[sig] !== null; });
  }
}
function notaCell(v, aplicada, participou) {
  if (v === null && aplicada && participou) return `<td class="num cell-abs">F</td>`;
  if (v === null) return `<td class="num">—</td>`;
  const cls = v < 4 ? 'cell-crit' : v < 6 ? 'cell-warn' : 'cell-good';
  return `<td class="num ${cls}">${fmt(v)}</td>`;
}

// matriz geral
let matriz = '';
for (const a of alunos) {
  const r = a.recentes;
  const cell = v => v === null ? '<td class="num">—</td>' : `<td class="num ${v < 4 ? 'cell-crit' : v < 6 ? 'cell-warn' : 'cell-good'}">${fmt(v)}</td>`;
  matriz += `<tr>
<td class="num" style="color:#8B99A6">${a.rank}</td>
<td><a class="aname" href="#a${a.id}"><b>${esc(a.nome)}</b></a>${a.ingresso === 'PEC' ? ' <span class="chip" style="background:#EEE9F7;color:#6A4FA3">PEC</span>' : ''}</td>
<td class="ameta">${esc(a.mentor || '—')}</td>
<td>${tierChip(a.tier)}</td>
<td class="num"><b>${a.nivel ?? '—'}</b></td>
<td class="num ${a.tendPct > 1 ? 'cell-good' : a.tendPct < -1 ? 'cell-crit' : ''}">${fmtS(a.tendPct, 1)}</td>
<td class="num">${a.c6 ? `${a.c6.pos}º/${a.c6.de}` : '—'}</td>
${cell(r.m1)}${cell(r.mat)}${cell(r.fis)}${cell(r.qui)}${cell(r.port)}
<td class="num ${a.faltas.length >= 3 ? 'cell-crit' : ''}">${a.faltas.length}</td>
<td class="num">${a.provasAntigas.feitas}</td>
</tr>`;
}

// tiers
let tiers = '';
for (const t of ['A', 'B', 'C', 'D']) {
  const T = TIER[t]; const list = alunos.filter(a => a.tier === t);
  if (!list.length) continue;
  tiers += `<div class="tierbox"><h3><span class="chip" style="background:${T.bg};color:${T.cor}">${t}</span> ${T.nome} <span style="color:var(--muted);font-weight:400;font-size:13px">(${list.length})</span></h3><p class="tdesc">${T.desc}</p><ol ${t !== 'A' ? `start="${alunos.filter(x => x.tier < t).length + 1}"` : ''}>`;
  for (const a of list) tiers += `<li><a class="aname" href="#a${a.id}">${esc(a.nome)}</a> <span style="color:var(--muted)">· ${a.nivel} ${a.tendPct >= 1 ? '↗' : a.tendPct <= -1 ? '↘' : '→'}</span></li>`;
  tiers += '</ol></div>';
}

// fichas individuais
let fichas = '';
for (const a of alunos) {
  const ins = insights(a);
  let tbl = '';
  for (const c of a.ciclos) {
    if (!c.participou) { tbl += `<tr><td>${c.ciclo}${c.concurso === 'IME' ? ' <span class="ameta">(IME)</span>' : ''}</td><td colspan="8" class="cell-abs">não participou</td></tr>`; continue; }
    const fa = faseAplicada[c.ciclo];
    tbl += `<tr><td>${c.ciclo}${c.concurso === 'IME' ? ' <span class="ameta">(IME)</span>' : ''}</td>
${notaCell(c.m1, fa.m1, true)}${notaCell(c.mat, fa.mat, true)}${notaCell(c.fis, fa.fis, true)}${notaCell(c.qui, fa.qui, true)}${notaCell(c.port, fa.port, true)}
<td class="num">${fmt(c.media, 2)}</td><td class="num">${c.pos ?? '—'}º/${c.de}</td><td class="num">${c.pct ?? '—'}</td></tr>`;
  }
  fichas += `<article class="aluno" id="a${a.id}">
<div class="ahead">
  <span class="arank">${String(a.rank).padStart(2, '0')}</span>
  <span class="anome">${esc(a.nome)}</span>
  ${tierChip(a.tier)}
  ${a.ingresso === 'PEC' ? '<span class="chip" style="background:#EEE9F7;color:#6A4FA3">PEC</span>' : ''}
  <span class="ameta">Mentor: ${esc(a.mentor || '—')} &nbsp;·&nbsp; Nível <b>${a.nivel ?? '—'}</b> &nbsp;·&nbsp; Tendência ${fmtS(a.tendPct, 1)} pct/ciclo</span>
</div>
<div class="agrid">
  <div class="chartbox"><h4>Notas 2ª fase por ciclo (só ITA · F = faltou)</h4>${chartEvolucao(a)}
    <div class="legend"><span><i style="background:${MATCOLORS.mat}"></i>Mat</span><span><i style="background:${MATCOLORS.fis}"></i>Fís</span><span><i style="background:${MATCOLORS.qui}"></i>Quí</span><span><i style="background:${MATCOLORS.port}"></i>Port</span><span style="color:#B3362B">- - barra 4,0</span></div>
  </div>
  <div class="chartbox"><h4>Percentil na turma (média final do ciclo)</h4>${chartPct(a)}</div>
</div>
<div class="tblwrap"><table>
<thead><tr><th>Ciclo</th><th class="num">1ª fase</th><th class="num">Mat</th><th class="num">Fís</th><th class="num">Quí</th><th class="num">Port</th><th class="num">Média justa</th><th class="num">Pos. oficial</th><th class="num">Pct</th></tr></thead>
<tbody>${tbl}</tbody></table></div>
<div class="agrid" style="margin-top:16px">
  <div class="chartbox"><h4>Provas antigas — acerto real <i style="display:inline-block;width:9px;height:9px;background:var(--good);border-radius:2px"></i> vs chute <i style="display:inline-block;width:9px;height:9px;background:#D9B65C;border-radius:2px"></i> (${a.provasAntigas.feitas} de 3 corrigidas)</h4>${barsPA(a)}</div>
  <div class="chartbox"><h4>Engajamento no semestre</h4>
    <p class="mutedtxt">Fases perdidas: <b>${a.faltas.length ? esc(a.faltas.join('; ')) : 'nenhuma'}</b><br>
    ${a.pa.total ? `Chute-dependência em provas antigas: <b>${Math.round((a.pa.chuteDep ?? 0) * 100)}%</b> dos acertos` : 'Sem provas antigas corrigidas.'}</p>
  </div>
</div>
<div class="insights">
  <div class="ins-pos"><h4>A favor</h4><ul>${ins.pos.map(i => `<li>${i}</li>`).join('') || '<li class="mutedtxt">—</li>'}</ul></div>
  <div class="ins-neg"><h4>Pontos de atenção</h4><ul>${ins.neg.map(i => `<li>${i}</li>`).join('') || '<li class="mutedtxt">—</li>'}</ul></div>
</div>
</article>`;
}

const nAprov = alunos.filter(a => a.travas.length === 0 && a.nivel >= 75).length;
const html = `<title>Megarelatório · Turma ITA 2026 — Reta Final</title>
<style>${css}</style>
<div class="wrap">
<header>
  <p class="eyebrow">Mentoria Estratégia · Turma ITA · 1º semestre 2026</p>
  <h1>Megarelatório dos 25 selecionados — reta final até setembro</h1>
  <p class="sub">Análise consolidada dos 6 simulados de ciclo (todas as fases e matérias), 3 provas antigas com qualidade de acerto (real × chute) e engajamento na mentoria. Base para decisão de investimento e direcionamento individual da reta final.</p>
  <div class="kpis">
    <div class="kpi"><b>25</b><span>alunos avaliados</span></div>
    <div class="kpi"><b>${alunos.filter(a => a.tier === 'A').length}</b><span>no nível de aprovação hoje (tier A)</span></div>
    <div class="kpi"><b>${alunos.filter(a => a.tendPct >= 1).length}</b><span>com tendência clara de subida</span></div>
    <div class="kpi"><b>${alunos.filter(a => a.travas.length > 0).length}</b><span>com matéria abaixo da barra de 4,0</span></div>
    <div class="kpi"><b>${alunos.filter(a => a.faltas.length >= 3).length}</b><span>com 3+ fases perdidas</span></div>
  </div>
</header>

<section>
  <p class="eyebrow">Visão geral</p>
  <h2>Matriz da coorte — nível, tendência e frentes por aluno</h2>
  <p class="sub">Nota zero em dissertativa = aluno não fez (regra da coordenação): essas notas foram <b>descartadas</b>, e médias e percentis recalculados só com as fases realmente feitas (“média justa”). Notas “recentes” = média dos 2 últimos ciclos com dado real. Verde ≥ 6,0 · âmbar 4,0–5,9 · vermelho &lt; 4,0 (abaixo da barra de reprovação da régua interna). Nível = percentil justo médio em C5–C6.</p>
  <div class="card tblwrap" style="margin-top:14px">
  <table>
  <thead><tr><th class="num">#</th><th>Aluno</th><th>Mentor</th><th>Tier</th><th class="num">Nível</th><th class="num">Tend.</th><th class="num">C6</th><th class="num">1ªF</th><th class="num">Mat</th><th class="num">Fís</th><th class="num">Quí</th><th class="num">Port</th><th class="num">Faltas</th><th class="num">PA</th></tr></thead>
  <tbody>${matriz}</tbody></table>
  </div>
</section>

<section>
  <p class="eyebrow">Quadrantes de decisão</p>
  <h2>Nível atual × tendência</h2>
  <p class="sub">Cada ponto é um aluno (cor = tier). Direita-alto: investir e manter. Direita-médio: maior retorno por real investido — estão subindo. Esquerda-alto: sustentar, entender a queda. Esquerda-baixo: decisão dura.</p>
  <div class="card" style="margin-top:14px">${scatterSVG()}</div>
  <div class="tiergrid">${tiers}</div>
</section>

<section>
  <p class="eyebrow">Como ler este relatório</p>
  <h2>Metodologia e ressalvas</h2>
  <div class="card" style="margin-top:14px;font-size:13.5px">
  <ul style="margin:0;padding-left:20px">
    <li><b>Fontes:</b> 6 ciclos de simulado (1ª fase objetiva + 2ª fase dissertativa por matéria) e 3 provas antigas ITA objetivas com autocorreção (acertou / chute / não sabia).</li>
    <li><b>Nota 0 em dissertativa = não fez</b> (regra confirmada pela coordenação). Foram descartadas ${turmaStats.zerosDescartados} notas-zero na turma toda; nas tabelas aparecem como “F”. Médias (“média justa”) e percentis foram recalculados usando só as fases realmente feitas — a <em>posição oficial</em> da plataforma (que conta 0) fica ao lado como referência.</li>
    <li><b>Percentil</b> compara com todos os alunos que fizeram o mesmo ciclo (97–130 por ciclo), sobre a média justa — é a métrica mais comparável entre ciclos.</li>
    <li><b>Ciclo 2 foi modelo IME</b> — escala e prova diferentes: entra no percentil, fica fora das curvas de nota absoluta.</li>
    <li><b>Ciclo 6 ainda sem Português</b> (média provisória de 4 fases) — as notas de Port mostradas são de C4–C5.</li>
    <li><b>Barra de 4,0:</b> pela régua interna (espelho da regra ITA), média ≥ 5,0 <em>e</em> nenhuma matéria de 2ª fase abaixo de 4,0. Matéria travada reprova sozinha — por isso o destaque em vermelho.</li>
    <li><b>Tendência</b> = inclinação da regressão linear por ciclo (pontos de percentil, ou pontos de nota por matéria).</li>
  </ul>
  </div>
  <div class="note"><b>Uso responsável:</b> este relatório resume desempenho medido na plataforma. Para decisões financeiras individuais, recomendo cruzar com a leitura qualitativa dos mentores — contexto pessoal, saúde e trajetória fora dos simulados não estão nos dados.</div>
</section>

<section>
  <p class="eyebrow">Fichas individuais</p>
  <h2>Análise aluno a aluno</h2>
  <div class="toc">${alunos.map(a => `<a href="#a${a.id}">${String(a.rank).padStart(2, '0')} ${esc(a.nome.split(' ')[0])} ${esc(a.nome.split(' ').slice(-1)[0])}</a>`).join('')}</div>
  ${fichas}
</section>

<footer>Gerado em 14/07/2026 a partir do banco de produção da Plataforma Mentoria Estratégia · ${alunos.length} alunos · ${CICLOS.length} ciclos · dados de 1ª fase, 2ª fase (Mat, Fís, Quí, Port) e provas antigas.</footer>
</div>`;

fs.writeFileSync('/private/tmp/claude-501/-Users-viniciusfulconi/0c348931-09ec-4521-9d42-89ea7453df5d/scratchpad/megarelatorio-ita.html', html);
console.log('HTML gerado:', Math.round(html.length / 1024), 'KB');
console.log('Tiers:', ['A', 'B', 'C', 'D'].map(t => t + '=' + alunos.filter(a => a.tier === t).length).join(' '));
