// Gráficos do painel da direita, em d3 (v7, auto-hospedado em js/vendor).
//
// Uma unidade (Brasil, estado ou município) lida de vários ângulos, sempre
// comparando quem tem deficiência com o resto da população.
//
// As cores saem das variáveis do CSS no momento do desenho e entram no SVG
// como atributo, e não por classe: assim o SVG vira PNG sozinho, longe da
// folha de estilo. Trocar de tema redesenha.

/* global d3 */
import { themeVar, fmtValor, fmtPessoas, grupoDe, PISO_AMOSTRA,
         INDICADORES } from './config.js';

const PILHA = '"Atkinson Hyperlegible Next", system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
const ind = (col) => INDICADORES.find((i) => i.col === col);
const esc = (t) => String(t ?? '').replace(/[&<>"]/g,
  (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pctFmt = (v, dec = 1) => (v == null ? '—'
  : `${v.toLocaleString('pt-BR', { minimumFractionDigits: dec, maximumFractionDigits: dec })}%`);
const reais = (v) => (v == null ? '—' : fmtValor(v, { prefixo: 'R$ ', dec: 0 }));
const instavel = (g) => !g || g.n < PISO_AMOSTRA;

function cores() {
  const v = themeVar;
  return {
    pcd: v('--c-pcd', '#e76624'), sem: v('--c-sem', '#338ced'),
    h: v('--c-h', '#00a888'), m: v('--c-m', '#9887ef'),
    ref: v('--muted', '#7d8791'), text: v('--text', '#e8ecf1'),
    text2: v('--text-2', '#aab4bf'), muted: v('--muted', '#7d8791'),
    grade: v('--border', 'rgba(255,255,255,0.1)'), fundo: v('--surface', '#1a1f26'),
    g: [v('--g1', '#a63603'), v('--g2', '#e6550d'), v('--g3', '#fdae6b')],
    e: [1, 2, 3, 4, 5].map((i) => v(`--e${i}`, '#888')), e5txt: v('--e5-txt', '#ffffff'),
    pos: v('--div-pos', '51,140,237'), neg: v('--div-neg', '220,60,61'),
  };
}

// ----------------------------------------------------------- tooltip
// Uma caixa para a página inteira; cada marca liga o seu texto por evento.
let tip = null;
function dica(sel, html) {
  tip ??= d3.select('body').append('div').attr('id', 'graf-tip').property('hidden', true);
  sel.on('mousemove', (ev, d) => {
    tip.html(typeof html === 'function' ? html(d) : html).property('hidden', false);
    const r = tip.node().getBoundingClientRect();
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > innerHeight - 8) y = ev.clientY - r.height - 14;
    tip.style('left', `${x}px`).style('top', `${y}px`);
  }).on('mouseleave', () => tip.property('hidden', true));
}

// ------------------------------------------------------------- base
// SVG com fonte e tamanho fixos (o PNG precisa deles como atributo).
function novoSvg(alvo, w, h, rotulo) {
  return d3.select(alvo).append('svg')
    .attr('xmlns', 'http://www.w3.org/2000/svg')
    .attr('viewBox', `0 0 ${w} ${h}`).attr('width', w).attr('height', h)
    .attr('font-family', PILHA).attr('role', 'img').attr('aria-label', rotulo);
}

// texto com a cor do tema; d3 não tem um atalho para isso
function rotulo(g, { cor, tam = 11, anc = 'start', peso = 400 } = {}) {
  return g.attr('fill', cor).attr('font-size', tam).attr('font-weight', peso)
    .attr('text-anchor', anc).attr('dominant-baseline', 'middle');
}

// Barra com a ponta de DADO arredondada (4 px) e a base reta: o canto
// redondo marca onde o valor termina, não o eixo.
const pathH = (x, y, w, h) => {
  if (!(w > 0)) return '';
  const r = Math.min(4, w, h / 2);
  return `M${x},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${w - r}z`;
};
const pathV = (x, y0, w, h) => {
  if (!(h > 0)) return '';
  const r = Math.min(4, h, w / 2);
  return `M${x},${y0}v-${h - r}a${r},${r} 0 0 1 ${r},-${r}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - r}z`;
};

// eixo d3 vestido com as cores do tema: grade recessiva, sem linha de domínio
function vestirEixo(g, c, grade = null) {
  g.select('.domain').remove();
  g.selectAll('.tick text').attr('fill', c.muted).attr('font-size', 10).attr('font-family', PILHA);
  g.selectAll('.tick line').attr('stroke', c.grade);
  if (grade) g.selectAll('.tick line').attr(grade.attr, grade.len);
  return g;
}

function legenda(alvo, itens) {
  const L = d3.select(alvo).append('div').attr('class', 'graf-legenda');
  const s = L.selectAll('span').data(itens).join('span');
  s.append('i').each(function ([cor, , tracejado]) {
    const i = d3.select(this);
    if (tracejado) i.style('height', '0').style('background', 'none').style('border-top', `2px dashed ${cor}`);
    else i.style('background', cor);
  });
  s.append('span').text(([, t]) => t);
}

// ================================================================ gráficos

// A. Números de cabeçalho: não é gráfico, são quatro números.
function kpis(alvo, d, br, c) {
  const t = d.total, p = d.pcd, s = d.sem;
  const par = (a, b, dec = 0) =>
    `<span style="color:${c.pcd}">${pctFmt(a, dec)}</span> · <span style="color:${c.sem}">${pctFmt(b, dec)}</span>`;
  const tiles = [
    ['Pessoas com deficiência', pctFmt(t.p_pcd), `≈ ${fmtPessoas(p?.pop)} pessoas`,
     br ? `Brasil: ${pctFmt(br.total.p_pcd)}` : ''],
    ['Diagnóstico de autismo', pctFmt(t.p_autismo), `≈ ${fmtPessoas(d.autismo?.pop)} pessoas`,
     br ? `Brasil: ${pctFmt(br.total.p_autismo)}` : ''],
    ['Ocupadas (14 anos ou mais)', par(p?.ocupacao, s?.ocupacao), 'com · sem deficiência', ''],
    ['Abaixo de ¼ de salário mínimo', par(p?.pob_quarto, s?.pob_quarto), 'renda per capita · critério do BPC', ''],
  ];
  const k = d3.select(alvo).append('div').attr('class', 'kpis')
    .selectAll('div').data(tiles).join('div').attr('class', 'kpi');
  k.append('span').attr('class', 'kpi-rot').text((x) => x[0]);
  k.append('b').html((x) => x[1]);
  k.append('span').attr('class', 'kpi-sub').text((x) => x[2]);
  k.filter((x) => x[3]).append('small').text((x) => x[3]);
}

// B. Tipo e grau: os dois graus que fazem a deficiência pelo critério em tom
// forte, "alguma dificuldade" claro depois. O rótulo é a soma dos dois
// primeiros, a prevalência de cada tipo.
const TIPOS = [['visual', 'Enxergar'], ['auditiva', 'Ouvir'], ['motora', 'Andar, subir degraus'],
               ['maos', 'Mãos e braços'], ['mental', 'Funções mentais']];
const GRAUS = ['não consegue de modo algum', 'muita dificuldade', 'alguma dificuldade'];

function tipoGrau(alvo, d, w, c) {
  const t = d.total;
  const dados = TIPOS.map(([k, rot]) => ({ k, rot,
    g1: t[`p_${k}_g1`] ?? 0, g2: t[`p_${k}_g2`] ?? 0, g3: t[`p_${k}_g3`] ?? 0 }));
  const ml = 132, mr = 58, h = dados.length * 30;
  const y = d3.scaleBand().domain(dados.map((x) => x.k)).range([0, h]).paddingInner(0.45).paddingOuter(0.2);
  const x = d3.scaleLinear().domain([0, d3.max(dados, (x) => x.g1 + x.g2 + x.g3) || 1]).range([ml, w - mr]);
  const pilha = d3.stack().keys(['g1', 'g2', 'g3'])(dados);

  const svg = novoSvg(alvo, w, h, 'Prevalência por tipo e grau de dificuldade');
  svg.append('g').selectAll('text').data(dados).join('text')
    .attr('x', ml - 8).attr('y', (x) => y(x.k) + y.bandwidth() / 2).text((x) => x.rot)
    .call(rotulo, { cor: c.text2, anc: 'end' });

  svg.append('g').selectAll('g').data(pilha).join('g')
    .attr('fill', (s, i) => c.g[i])
    .each(function (serie, i) {
      const seg = d3.select(this).selectAll('path').data(serie).join('path')
        // vão de 2 px entre segmentos; só o último leva a ponta redonda
        .attr('d', (p) => {
          const x0 = x(p[0]), ww = x(p[1]) - x0;
          return i < 2
            ? `M${x0},${y(p.data.k)}h${Math.max(0, ww - 2)}v${y.bandwidth()}h-${Math.max(0, ww - 2)}z`
            : pathH(x0, y(p.data.k), ww, y.bandwidth());
        });
      dica(seg, (p) => `<b>${p.data.rot}</b><br>${GRAUS[i]}: ${pctFmt(p.data[`g${i + 1}`], 2)}`);
    });

  svg.append('g').selectAll('text').data(dados).join('text')
    .attr('x', (p) => x(p.g1 + p.g2 + p.g3) + 6).attr('y', (p) => y(p.k) + y.bandwidth() / 2)
    .text((p) => pctFmt(p.g1 + p.g2)).call(rotulo, { cor: c.text, peso: 600 });

  legenda(alvo, [[c.g[0], 'não consegue'], [c.g[1], 'muita dificuldade'],
                 [c.g[2], 'alguma (não conta como deficiência)']]);
}

// C. Idade e sexo: uma linha por sexo. É a leitura mais importante do site:
// deficiência é sobretudo velhice, e quase toda diferença socioeconômica
// entre os grupos passa por aqui.
const FAIXAS = ['2–9', '10–19', '20–29', '30–39', '40–49', '50–59', '60–69', '70–79', '80+'];

function idadeSexo(alvo, d, br, w, c) {
  const t = d.total;
  const linhas = FAIXAS.map((f, k) => ({ f, h: t[`pi_h${k + 1}`], m: t[`pi_m${k + 1}`],
                                         b: br ? br.total[`pi_t${k + 1}`] : null }));
  const mg = { l: 36, r: 92, t: 10, b: 24 }, h = 210;
  const x = d3.scalePoint().domain(FAIXAS).range([mg.l, w - mg.r]);
  const max = d3.max(linhas, (p) => Math.max(p.h ?? 0, p.m ?? 0, p.b ?? 0)) || 1;
  const y = d3.scaleLinear().domain([0, max]).nice(5).range([h - mg.b, mg.t]);

  const svg = novoSvg(alvo, w, h, 'Prevalência de deficiência por idade e sexo');
  svg.append('g').attr('transform', `translate(${mg.l},0)`)
    .call(d3.axisLeft(y).ticks(5).tickFormat((v) => `${v}%`).tickSize(-(w - mg.l - mg.r)))
    .call(vestirEixo, c);
  svg.append('g').attr('transform', `translate(0,${h - mg.b})`)
    .call(d3.axisBottom(x).tickSize(0).tickPadding(8)).call(vestirEixo, c);

  const series = [['h', c.h, 'Homens'], ['m', c.m, 'Mulheres']];
  if (br) series.unshift(['b', c.ref, 'Brasil, total', true]);
  for (const [k, cor, , tracejado] of series) {
    const ln = d3.line().defined((p) => p[k] != null).x((p) => x(p.f)).y((p) => y(p[k]));
    svg.append('path').datum(linhas).attr('d', ln).attr('fill', 'none').attr('stroke', cor)
      .attr('stroke-width', 2).attr('stroke-linejoin', 'round')
      .attr('stroke-dasharray', tracejado ? '4 3' : null);
    if (!tracejado) {
      svg.append('g').selectAll('circle').data(linhas.filter((p) => p[k] != null)).join('circle')
        .attr('cx', (p) => x(p.f)).attr('cy', (p) => y(p[k])).attr('r', 4)
        .attr('fill', cor).attr('stroke', c.fundo).attr('stroke-width', 2);
    }
  }
  // rótulo direto à direita da última faixa, afastando os dois quando encostam
  const u = linhas.at(-1);
  if (u.h != null && u.m != null) {
    const [yh, ym] = [y(u.h), y(u.m)];
    const afasta = Math.abs(yh - ym) < 13 ? (13 - Math.abs(yh - ym)) / 2 : 0;
    const pos = (yv, outro) => yv + (yv > outro ? afasta : -afasta);
    svg.append('text').attr('x', x(u.f) + 9).attr('y', pos(yh, ym)).text(`Homens ${pctFmt(u.h, 0)}`)
      .call(rotulo, { cor: c.text2, tam: 10 });
    svg.append('text').attr('x', x(u.f) + 9).attr('y', pos(ym, yh)).text(`Mulheres ${pctFmt(u.m, 0)}`)
      .call(rotulo, { cor: c.text2, tam: 10 });
  }
  // faixa de toque por idade, maior que a marca
  const passo = x.step();
  dica(svg.append('g').selectAll('rect').data(linhas).join('rect')
    .attr('x', (p) => x(p.f) - passo / 2).attr('width', passo)
    .attr('y', mg.t).attr('height', h - mg.t - mg.b).attr('fill', 'transparent'),
  (p) => `<b>${p.f} anos</b><br>Homens: ${pctFmt(p.h)}<br>Mulheres: ${pctFmt(p.m)}` +
         (br ? `<br>Brasil, total: ${pctFmt(p.b)}` : ''));

  legenda(alvo, [[c.h, 'Homens'], [c.m, 'Mulheres'], ...(br ? [[c.ref, 'Brasil, total', true]] : [])]);
}

// D. Décimos de renda: que parte de cada grupo mora em cada décimo do
// rendimento domiciliar per capita. Sem relação com a renda, as duas barras
// dariam 10% em todo décimo — a linha tracejada.
function decis(alvo, d, w, c, local) {
  const pre = local ? 'dl' : 'dn';
  const dados = d3.range(1, 11).map((k) => ({ k, pcd: d.pcd?.[`${pre}${k}`], sem: d.sem?.[`${pre}${k}`] }));
  const mg = { l: 36, r: 8, t: 12, b: 34 }, h = 214;
  const x = d3.scaleBand().domain(dados.map((p) => p.k)).range([mg.l, w - mg.r]).paddingInner(0.25);
  const xg = d3.scaleBand().domain(['pcd', 'sem']).range([0, x.bandwidth()]).paddingInner(0.12);
  const y = d3.scaleLinear().domain([0, Math.max(12, d3.max(dados, (p) => Math.max(p.pcd ?? 0, p.sem ?? 0)))])
    .nice(4).range([h - mg.b, mg.t]);

  const svg = novoSvg(alvo, w, h, 'Distribuição por décimos de renda');
  svg.append('g').attr('transform', `translate(${mg.l},0)`)
    .call(d3.axisLeft(y).ticks(4).tickFormat((v) => `${v}%`).tickSize(-(w - mg.l - mg.r)))
    .call(vestirEixo, c);
  svg.append('g').attr('transform', `translate(0,${h - mg.b})`)
    .call(d3.axisBottom(x).tickSize(0).tickPadding(6)).call(vestirEixo, c);

  const bw = Math.min(16, xg.bandwidth());
  const grupo = svg.append('g').selectAll('g').data(dados).join('g')
    .attr('transform', (p) => `translate(${x(p.k)},0)`);
  for (const k of ['pcd', 'sem']) {
    grupo.append('path').attr('fill', c[k])
      .attr('d', (p) => pathV(xg(k) + (xg.bandwidth() - bw) / 2, y(0), bw, y(0) - y(p[k] ?? 0)));
  }
  dica(grupo.append('rect').attr('width', x.bandwidth()).attr('y', mg.t)
    .attr('height', h - mg.t - mg.b).attr('fill', 'transparent'),
  (p) => `<b>${p.k}º décimo</b>${p.k === 1 ? ' (mais pobre)' : p.k === 10 ? ' (mais rico)' : ''}<br>` +
         `Com deficiência: ${pctFmt(p.pcd)}<br>Sem deficiência: ${pctFmt(p.sem)}`);

  svg.append('line').attr('x1', mg.l).attr('x2', w - mg.r).attr('y1', y(10)).attr('y2', y(10))
    .attr('stroke', c.text2).attr('stroke-dasharray', '4 3');
  svg.append('text').attr('x', w - mg.r).attr('y', y(10) - 7).text('10%: sem relação com a renda')
    .call(rotulo, { cor: c.text2, tam: 9.5, anc: 'end' });
  svg.append('text').attr('x', mg.l).attr('y', h - 6).text('← mais pobres').call(rotulo, { cor: c.muted, tam: 9.5 });
  svg.append('text').attr('x', w - mg.r).attr('y', h - 6).text('mais ricos →')
    .call(rotulo, { cor: c.muted, tam: 9.5, anc: 'end' });

  legenda(alvo, [[c.pcd, 'Com deficiência'], [c.sem, 'Sem deficiência']]);
}

// E. Halteres: o mesmo indicador nos dois grupos, numa régua de 0 a 100%. O
// traço entre os pontos é a distância, que é o que se quer ver.
const PERFIL = [
  ['Educação', ['alfab', 'freq617', 'e1_sem_instr', 'e5_superior']],
  ['Trabalho', ['particip', 'ocupacao', 'carteira', 'previd']],
  ['Renda', ['sem_rend', 'benef', 'pob_quarto', 'pob_meio']],
  ['Domicílio', ['internet', 'saneamento', 'sozinho']],
  ['Quem são', ['id_65mais', 'mulher', 'pretos_pardos']],
];
const CURTO = {
  alfab: 'Alfabetizadas (15+)', freq617: 'Na escola (6 a 17)', e1_sem_instr: 'Sem instrução (25+)',
  e5_superior: 'Superior completo (25+)', particip: 'Na força de trabalho', ocupacao: 'Ocupadas',
  carteira: 'Carteira assinada', previd: 'Contribuem p/ previdência', sem_rend: 'Sem rendimento próprio',
  benef: 'Aposentadoria, pensão, BPC…', pob_quarto: 'Renda < ¼ salário mínimo', pob_meio: 'Renda < ½ salário mínimo',
  internet: 'Domicílio com internet', saneamento: 'Saneamento adequado', sozinho: 'Moram sozinhas',
  id_65mais: '65 anos ou mais', mulher: 'Mulheres', pretos_pardos: 'Pretas e pardas',
};

function halteres(alvo, d, w, c) {
  const p = d.pcd, s = d.sem;
  // uma linha por indicador e uma por título de tema, com a altura de cada
  const linhas = [];
  let yy = 20;
  for (const [tema, cols] of PERFIL) {
    linhas.push({ tema, y: yy }); yy += 16;
    for (const col of cols) { linhas.push({ col, a: p?.[col], b: s?.[col], y: yy }); yy += 21; }
    yy += 4;
  }
  const h = yy;
  const ml = 156, mr = 16;
  const x = d3.scaleLinear().domain([0, 100]).range([ml, w - mr]);

  const svg = novoSvg(alvo, w, h, 'Perfil das pessoas com e sem deficiência');
  svg.append('g').attr('transform', 'translate(0,8)')
    .call(d3.axisTop(x).tickValues([0, 25, 50, 75, 100]).tickFormat((v) => `${v}%`).tickSize(-(h - 14)))
    .call(vestirEixo, c);

  const temas = linhas.filter((l) => l.tema);
  svg.append('g').selectAll('text').data(temas).join('text')
    .attr('x', 0).attr('y', (l) => l.y + 4).text((l) => l.tema.toUpperCase())
    .call(rotulo, { cor: c.muted, tam: 9.5, peso: 600 });

  const ind_ = linhas.filter((l) => l.col);
  const g = svg.append('g').selectAll('g').data(ind_).join('g').attr('transform', (l) => `translate(0,${l.y})`);
  g.append('text').attr('x', ml - 8).text((l) => CURTO[l.col]).call(rotulo, { cor: c.text2, anc: 'end' });
  const ok = g.filter((l) => l.a != null && l.b != null);
  ok.append('line').attr('x1', (l) => x(Math.min(l.a, l.b))).attr('x2', (l) => x(Math.max(l.a, l.b)))
    .attr('stroke', c.muted).attr('stroke-width', 2);
  ok.append('circle').attr('cx', (l) => x(l.b)).attr('r', 5).attr('fill', c.sem)
    .attr('stroke', c.fundo).attr('stroke-width', 2);
  ok.append('circle').attr('cx', (l) => x(l.a)).attr('r', 5).attr('fill', c.pcd)
    .attr('stroke', c.fundo).attr('stroke-width', 2);
  // valor da PCD rotulado, do lado de fora do traço
  ok.append('text').attr('x', (l) => x(l.a) + (l.a < l.b ? -9 : 9)).text((l) => pctFmt(l.a, 0))
    .each(function (l) { rotulo(d3.select(this), { cor: c.text, tam: 10, peso: 600, anc: l.a < l.b ? 'end' : 'start' }); });
  dica(g.append('rect').attr('x', 0).attr('y', -10.5).attr('width', w).attr('height', 21).attr('fill', 'transparent'),
    (l) => {
      const dif = l.a != null && l.b != null ? l.a - l.b : null;
      return `<b>${esc(ind(l.col)?.label ?? CURTO[l.col])}</b><br>Com deficiência: ${pctFmt(l.a)}<br>` +
        `Sem deficiência: ${pctFmt(l.b)}` + (dif == null ? '' : `<br>Diferença: ${dif > 0 ? '+' : dif < 0 ? '−' : ''}` +
        `${Math.abs(dif).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} p.p.`);
    });

  legenda(alvo, [[c.pcd, 'Com deficiência (valor rotulado)'], [c.sem, 'Sem deficiência']]);
}

// Barras pareadas na horizontal, pcd em cima e sem embaixo. Serve aos
// rendimentos (em reais: outra régua, nunca no eixo dos percentuais) e à cor
// ou raça.
function pares(alvo, linhas, d, w, c, fmt, rotuloSvg, ml = 156) {
  const p = d.pcd, s = d.sem;
  const dados = linhas.map(([k, rot]) => ({ k, rot, pcd: p?.[k], sem: s?.[k] }));
  const bh = 13, lh = bh * 2 + 12, h = dados.length * lh;
  const x = d3.scaleLinear().domain([0, d3.max(dados, (q) => Math.max(q.pcd ?? 0, q.sem ?? 0)) || 1])
    .range([ml, w - 70]);
  const svg = novoSvg(alvo, w, h, rotuloSvg);
  const g = svg.selectAll('g').data(dados).join('g').attr('transform', (q, i) => `translate(0,${i * lh})`);
  g.append('text').attr('x', ml - 8).attr('y', bh + 1).text((q) => q.rot).call(rotulo, { cor: c.text2, anc: 'end' });
  [['pcd', 0, c.text, 600], ['sem', bh + 2, c.text2, 400]].forEach(([k, dy, cor, peso]) => {
    g.append('path').attr('fill', c[k]).attr('d', (q) => pathH(ml, dy, x(q[k] ?? 0) - ml, bh));
    g.append('text').attr('x', (q) => x(q[k] ?? 0) + 6).attr('y', dy + bh / 2).text((q) => fmt(q[k]))
      .call(rotulo, { cor, tam: 10.5, peso });
  });
  dica(g.append('rect').attr('y', -4).attr('width', w).attr('height', lh - 4).attr('fill', 'transparent'),
    (q) => `<b>${esc(ind(q.k)?.label ?? q.rot)}</b><br>Com deficiência: ${fmt(q.pcd)}<br>Sem deficiência: ${fmt(q.sem)}` +
           (q.pcd && q.sem ? `<br>Razão: ${(q.pcd / q.sem).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}` : ''));
  legenda(alvo, [[c.pcd, 'Com deficiência'], [c.sem, 'Sem deficiência']]);
}

// F. Tabela de calor por tipo. Cada célula comparada com a linha "sem
// deficiência" da mesma coluna: azul onde o grupo está melhor, vermelho onde
// está pior, e sem cor nas colunas de composição, que não têm lado bom.
const ROWS_TIPO = ['sem', 'leve', 'pcd', 'visual', 'auditiva', 'motora', 'maos', 'mental', 'multipla', 'autismo'];
const COLS_TIPO = [['ocupacao', 'Ocupadas'], ['carteira', 'Carteira'], ['e5_superior', 'Superior'],
                   ['alfab', 'Alfabet.'], ['rend_medio', 'Rend. médio'], ['pob_quarto', '< ¼ SM'],
                   ['sozinho', 'Sozinhas'], ['id_65mais', '65+']];

function tabelaTipos(alvo, d, c) {
  const base = d.sem;
  const tab = d3.select(alvo).append('div').attr('class', 'tab-tipos-wrap')
    .append('table').attr('class', 'tab-tipos');
  tab.append('thead').append('tr').selectAll('th').data([['', ''], ...COLS_TIPO]).join('th')
    .text(([, r]) => r).attr('title', ([k]) => (k ? ind(k).label : null));
  const tr = tab.append('tbody').selectAll('tr').data(ROWS_TIPO.map((g) => ({ g, r: d[g] }))).join('tr')
    .attr('class', ({ g }) => (g === 'sem' ? 'base' : g === 'pcd' ? 'pcd' : null));
  tr.append('th').text(({ g, r }) => grupoDe(g).curto + (instavel(r) ? ' *' : ''));
  const td = tr.selectAll('td').data(({ g, r }) => COLS_TIPO.map(([k]) => ({ g, k, v: instavel(r) ? null : r?.[k] })))
    .join('td')
    .classed('vazio', (q) => q.v == null)
    .text((q) => {
      if (q.v == null) return '—';
      const I = ind(q.k);
      return I.prefixo ? fmtValor(q.v, I) : pctFmt(q.v, q.v < 10 ? 1 : 0);
    })
    .style('background', (q) => {
      const I = ind(q.k), vb = base?.[q.k];
      if (q.v == null || q.g === 'sem' || !I.dir || !vb || !q.v) return null;
      const sc = I.dir * Math.log(q.v / vb);
      const a = Math.min(0.8, (Math.abs(sc) / Math.log(3)) * 0.8);
      return `rgba(${sc > 0 ? c.pos : c.neg},${a.toFixed(2)})`;
    });
  dica(td.filter((q) => q.v != null), (q) => {
    const I = ind(q.k), vb = base?.[q.k];
    return `<b>${esc(grupoDe(q.g).label)}</b><br>${esc(I.label)}: ${esc(fmtValor(q.v, I))}` +
      (q.g !== 'sem' && vb != null ? `<br>Sem deficiência: ${esc(fmtValor(vb, I))}` : '');
  });
}

// G. Escolaridade por grupo, 100% empilhado. Rampa ordinal de um matiz só
// (violeta, que não é a cor de nenhum dos dois grupos). Mais estudo vai para
// o lado de mais contraste com o fundo: claro no tema escuro, escuro no claro.
const NIVEIS = [['e1_sem_instr', 'Sem instrução'], ['e2_fund_inc', 'Fundamental incompleto'],
                ['e3_fund', 'Fundamental completo'], ['e4_medio', 'Médio completo'], ['e5_superior', 'Superior completo']];

function escolaridade(alvo, d, w, c) {
  const dados = ROWS_TIPO.filter((g) => !instavel(d[g])).map((g) => {
    const tot = d3.sum(NIVEIS, ([k]) => d[g][k] ?? 0) || 100;
    return { g, ...Object.fromEntries(NIVEIS.map(([k]) => [k, (100 * (d[g][k] ?? 0)) / tot])) };
  });
  const ml = 112, mr = 8, h = dados.length * 22;
  const y = d3.scaleBand().domain(dados.map((q) => q.g)).range([0, h]).paddingInner(0.3);
  const x = d3.scaleLinear().domain([0, 100]).range([ml, w - mr]);
  const pilha = d3.stack().keys(NIVEIS.map(([k]) => k))(dados);

  const svg = novoSvg(alvo, w, h, 'Nível de instrução por grupo, 25 anos ou mais');
  svg.append('g').selectAll('text').data(dados).join('text')
    .attr('x', ml - 8).attr('y', (q) => y(q.g) + y.bandwidth() / 2).text((q) => grupoDe(q.g).curto)
    .each(function (q) {
      const forte = q.g === 'pcd' || q.g === 'sem';
      rotulo(d3.select(this), { cor: forte ? c.text : c.text2, anc: 'end', peso: forte ? 600 : 400 });
    });
  svg.append('g').selectAll('g').data(pilha).join('g').attr('fill', (s, i) => c.e[i])
    .each(function (serie, i) {
      const r = d3.select(this).selectAll('rect').data(serie).join('rect')
        .attr('x', (p) => x(p[0])).attr('y', (p) => y(p.data.g))
        .attr('width', (p) => Math.max(0, x(p[1]) - x(p[0]) - 2)).attr('height', y.bandwidth());
      dica(r, (p) => `<b>${esc(grupoDe(p.data.g).label)}</b><br>${NIVEIS[i][1]}: ${pctFmt(p.data[NIVEIS[i][0]])}`);
    });
  // superior completo rotulado dentro da barra, quando cabe
  svg.append('g').selectAll('text').data(pilha.at(-1).filter((p) => x(p[1]) - x(p[0]) > 30)).join('text')
    .attr('x', (p) => x(p[1]) - 6).attr('y', (p) => y(p.data.g) + y.bandwidth() / 2)
    .text((p) => pctFmt(p.data.e5_superior, 0)).call(rotulo, { cor: c.e5txt, tam: 9.5, anc: 'end', peso: 600 });

  legenda(alvo, NIVEIS.map(([, n], j) => [c.e[j], n]));
}

// ============================================================== montagem
function cartao(box, id, titulo, sub, nota = '') {
  const s = d3.select(box).append('section').attr('class', 'graf-card').attr('data-graf', id);
  const h = s.append('header');
  h.append('h3').text(titulo);
  h.append('button').attr('type', 'button').attr('class', 'graf-png')
    .attr('title', 'Baixar este gráfico em PNG').text('PNG')
    .on('click', () => baixarCartao(s.node()));
  if (sub) s.append('p').attr('class', 'graf-sub').html(sub);
  const corpo = s.append('div').attr('class', 'graf-corpo').node();
  if (nota) s.append('p').attr('class', 'graf-nota').html(nota);
  return corpo;
}

let estado = null;   // { cod, nivel, titulo, local, ultimo }

export async function desenharGraficos(box, alvo, carregar) {
  estado = { local: estado?.local ?? false, ...alvo };
  const meu = estado;
  box.classList.add('carregando');
  let d, br;
  try {
    [d, br] = await Promise.all([carregar(alvo.cod), carregar(0)]);
  } catch {
    box.innerHTML = `<p class="sem-dado">Sem dados para ${esc(alvo.titulo)}.</p>`;
    return;
  } finally {
    box.classList.remove('carregando');
  }
  if (meu !== estado) return;      // outro clique chegou primeiro
  render(box, d, String(alvo.cod) === '0' ? null : br);
}

export function redesenhar(box) {
  if (estado?.ultimo) render(box, ...estado.ultimo);
}

function render(box, d, br) {
  estado.ultimo = [d, br];
  tip?.property('hidden', true);
  const c = cores();
  const w = Math.max(320, Math.min(720, box.clientWidth - 34));
  box.innerHTML = '';

  const pequenos = ['pcd', 'sem'].filter((g) => instavel(d[g]));
  if (pequenos.length) {
    d3.select(box).append('p').attr('class', 'graf-aviso').text(
      `Amostra pequena: ${pequenos.map((g) => grupoDe(g).curto.toLowerCase()).join(' e ')} com menos de ` +
      `${PISO_AMOSTRA} pessoas entrevistadas. Os números abaixo oscilam muito.`);
  }
  kpis(box, d, br, c);

  tipoGrau(cartao(box, 'tipo', 'Que dificuldade, e quanta',
    'Percentual da população de 2 anos ou mais, por domínio. O número é quem tem deficiência naquele domínio: não consegue ou tem muita dificuldade.',
    `Autismo, quesito à parte: ${pctFmt(d.total.p_autismo, 2)}. Duas ou mais deficiências: ${pctFmt(d.total.p_multipla, 2)}.`),
  d, w, c);

  idadeSexo(cartao(box, 'idade', 'Deficiência é sobretudo velhice',
    'Percentual de pessoas com deficiência em cada faixa de idade.',
    'Boa parte das diferenças de trabalho, renda e escolaridade entre os grupos vem daqui: as pessoas com deficiência são, em média, bem mais velhas.'),
  d, br, w, c);

  const ehMun = /^\d{7}$/.test(String(estado.cod));
  const corpoDecis = cartao(box, 'decis', 'Onde estão na distribuição de renda',
    `Que parte de cada grupo mora em cada décimo do rendimento domiciliar per capita.
     <span class="graf-toggle" role="group"><button type="button" data-local="0" class="${estado.local ? '' : 'ativo'}">décimos do Brasil</button><button
       type="button" data-local="1" class="${estado.local ? 'ativo' : ''}">décimos ${ehMun ? 'do município' : 'do município de cada pessoa'}</button></span>`,
    estado.local
      ? 'Cada pessoa no décimo da renda do seu próprio município: compara com os vizinhos, sem o efeito de morar num município rico ou pobre.'
      : 'Décimos da distribuição do país inteiro: o 1º décimo são os 10% de brasileiros em domicílios de menor renda per capita.');
  decis(corpoDecis, d, w, c, estado.local);
  d3.select(box).select('.graf-toggle').selectAll('button').on('click', (ev) => {
    estado.local = ev.currentTarget.dataset.local === '1';
    render(box, d, br);
  });

  halteres(cartao(box, 'perfil', 'Com e sem deficiência, lado a lado',
    'Cada linha é um indicador calculado nos dois grupos. O traço é a distância.'), d, w, c);

  pares(cartao(box, 'rendas', 'Rendimento médio',
    'Em R$ de janeiro de 2026. O per capita do domicílio é o padrão de vida da casa; os outros dois, o que a própria pessoa recebe, entre quem recebe.'),
  [['rdpc_medio', 'Per capita do domicílio'], ['rend_medio', 'Todas as fontes, próprio'],
   ['rtrab_medio', 'Do trabalho, próprio']], d, w, c, reais, 'Rendimento médio das pessoas com e sem deficiência');

  tabelaTipos(cartao(box, 'tipos', 'Por tipo de deficiência',
    'Cada célula comparada com quem não tem deficiência (primeira linha): <span class="cor-pos">azul</span> está melhor, <span class="cor-neg">vermelho</span> está pior. 65+ e sozinhas são composição, sem lado bom.',
    `Os grupos se sobrepõem: quem tem duas deficiências conta nas duas linhas. * menos de ${PISO_AMOSTRA} pessoas na amostra.`),
  d, c);

  escolaridade(cartao(box, 'escol', 'Nível de instrução', 'Pessoas de 25 anos ou mais, por grupo.'), d, w, c);

  pares(cartao(box, 'raca', 'Cor ou raça', 'Composição de cada grupo.'),
    [['r_branca', 'Branca'], ['r_preta', 'Preta'], ['r_parda', 'Parda'], ['r_amarela', 'Amarela'],
     ['r_indigena', 'Indígena']], d, w, c, (v) => pctFmt(v), 'Cor ou raça', 70);
}

// ------------------------------------------------------------------ PNG
// O cartão vira imagem: título, subtítulo, legenda e nota redesenhados num
// canvas, e o SVG rasterizado no meio. A tabela de calor é HTML, então é
// redesenhada célula a célula a partir do DOM.
let fonteDaFigura = () => 'Fonte: Censo Demográfico 2022, IBGE.';
let tituloDaUnidade = () => '';
export function configurarPng({ fonte, unidade }) {
  if (fonte) fonteDaFigura = fonte;
  if (unidade) tituloDaUnidade = unidade;
}

async function baixarCartao(card) {
  const k = 2;
  const c = cores();
  const titulo = `${card.querySelector('h3').textContent} · ${tituloDaUnidade()}`;
  const subEl = card.querySelector('.graf-sub')?.cloneNode(true);
  subEl?.querySelector('.graf-toggle')?.remove();
  const sub = subEl?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  const nota = card.querySelector('.graf-nota')?.textContent.trim() ?? '';
  const corpo = card.querySelector('.graf-corpo');
  const svgEl = corpo.querySelector('svg');
  const leg = [...corpo.querySelectorAll('.graf-legenda > span')].map((s) => {
    const cs = getComputedStyle(s.querySelector('i'));
    return [cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : cs.borderTopColor, s.textContent];
  });

  let img = null, iw, ih;
  const tabela = corpo.querySelector('table');
  if (svgEl) {
    iw = +svgEl.getAttribute('width'); ih = +svgEl.getAttribute('height');
    const s = new XMLSerializer().serializeToString(svgEl);
    img = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('SVG não rasterizou'));
      im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
    });
  } else {
    iw = tabela.offsetWidth; ih = tabela.offsetHeight;
  }

  const W = Math.max(iw, 520) + 40;
  const medir = document.createElement('canvas').getContext('2d');
  const quebra = (t, tam, peso = 400) => {
    medir.font = `${peso} ${tam}px ${PILHA}`;
    const out = []; let l = '';
    for (const p of String(t).split(/\s+/).filter(Boolean)) {
      const tt = l ? `${l} ${p}` : p;
      if (medir.measureText(tt).width > W - 40 && l) { out.push(l); l = p; } else l = tt;
    }
    if (l) out.push(l);
    return out;
  };
  const lt = quebra(titulo, 15, 600), ls = quebra(sub, 11), ln = quebra(nota, 10.5), lf = quebra(fonteDaFigura(), 10);
  const legH = leg.length ? 22 : 0;
  const H = 18 + lt.length * 20 + ls.length * 15 + 10 + ih + 10 + legH + ln.length * 14 + 10 + lf.length * 13 + 16;

  const cv = document.createElement('canvas');
  cv.width = W * k; cv.height = H * k;
  const ctx = cv.getContext('2d');
  ctx.scale(k, k);
  ctx.fillStyle = themeVar('--bg-page', '#0f1216'); ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'top';
  let y = 18;
  const linhas = (ls_, tam, cor, peso, lh) => {
    ctx.font = `${peso} ${tam}px ${PILHA}`; ctx.fillStyle = cor;
    for (const l of ls_) { ctx.fillText(l, 20, y); y += lh; }
  };
  linhas(lt, 15, c.text, 600, 20);
  linhas(ls, 11, c.text2, 400, 15);
  y += 10;
  if (img) ctx.drawImage(img, 20, y, iw, ih); else desenharTabela(ctx, tabela, 20, y);
  y += ih + 10;
  if (leg.length) {
    let x = 20;
    ctx.font = `400 10.5px ${PILHA}`;
    for (const [cor, t] of leg) {
      ctx.fillStyle = cor; ctx.fillRect(x, y + 2, 10, 10);
      ctx.fillStyle = c.text2; ctx.fillText(t, x + 14, y + 1);
      x += 14 + ctx.measureText(t).width + 16;
    }
    y += legH;
  }
  linhas(ln, 10.5, c.text2, 400, 14);
  y += 10;
  linhas(lf, 10, c.muted, 400, 13);

  const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
  const unidade = String(tituloDaUnidade()).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^\w]+/g, '_').replace(/^_|_$/g, '').toLowerCase();
  const a = Object.assign(document.createElement('a'),
    { href: URL.createObjectURL(blob), download: `pcd2022_${card.dataset.graf}_${unidade}.png` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function desenharTabela(ctx, tab, x0, y0) {
  const base = tab.getBoundingClientRect();
  for (const cel of tab.querySelectorAll('th, td')) {
    const r = cel.getBoundingClientRect();
    const x = x0 + r.left - base.left, y = y0 + r.top - base.top;
    const cs = getComputedStyle(cel);
    if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
      ctx.fillStyle = cs.backgroundColor; ctx.fillRect(x, y, r.width, r.height);
    }
    ctx.fillStyle = cs.color;
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${PILHA}`;
    ctx.textBaseline = 'middle';
    const t = cel.textContent;
    const tw = ctx.measureText(t).width;
    const tx = cs.textAlign === 'right' || cs.textAlign === 'end' ? x + r.width - 6 - tw
             : cs.textAlign === 'center' ? x + (r.width - tw) / 2 : x + 6;
    ctx.fillText(t, tx, y + r.height / 2);
  }
  ctx.textBaseline = 'top';
}
