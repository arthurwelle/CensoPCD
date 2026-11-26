// Leitura dos dados: CSV do mapa por (nível, grupo), nomes das unidades e
// JSON dos gráficos por unidade. Tudo sob demanda e em cache: quem só olha o
// mapa por município nunca baixa as áreas de ponderação.

import { lerCsv } from './escala.js';
import { PISO_AMOSTRA, GRUPOS_AP } from './config.js';

const cache = new Map();     // `${nivel}_${grupo}` -> Map(cod -> registro)

export async function carregarGrupo(nivel, grupo) {
  const k = `${nivel}_${grupo}`;
  if (!cache.has(k)) {
    cache.set(k, lerCsv(`./data/mapa_${k}.csv`, (d) => {
      const o = {};
      for (const c in d) o[c] = c === 'cod' ? d[c] : (d[c] === '' ? null : +d[c]);
      return o;
    }).then((linhas) => new Map(linhas.map((r) => [r.cod, r]))));
  }
  return cache.get(k);
}

export const grupoExiste = (nivel, grupo) => nivel !== 'ap' || GRUPOS_AP.includes(grupo);

// Os grupos que um modo precisa: a diferença e a razão leem dois.
const gruposDoModo = (modo) => (modo === 'dif' || modo === 'razao' ? ['pcd', 'sem'] : [modo]);

// Fonte do choropleth: { values: Map(cod -> v), pop, descartadas }.
//
// O piso de amostra vale para CADA grupo envolvido: uma diferença em que um dos
// lados tem 12 pessoas na amostra é ruído, por mais que o outro lado tenha mil.
// 'pop' é a população do grupo que o mapa descreve (na diferença, a das PCD):
// a legenda diz quantas pessoas caem em cada faixa.
export async function fonteDoMapa(nivel, ind, modo) {
  const m = ind.prev ? 'total' : modo;
  const grupos = gruposDoModo(m);
  if (!grupos.every((g) => grupoExiste(nivel, g))) {
    return { values: new Map(), pop: new Map(), descartadas: 0, indisponivel: true };
  }
  const tabs = await Promise.all(grupos.map((g) => carregarGrupo(nivel, g)));
  const values = new Map(), pop = new Map();
  let descartadas = 0;
  for (const [cod, a] of tabs[0]) {
    const regs = [a, ...tabs.slice(1).map((t) => t.get(cod))];
    if (regs.some((r) => !r || r[ind.col] == null)) continue;
    if (regs.some((r) => r.n < PISO_AMOSTRA)) { descartadas++; continue; }
    let v = a[ind.col];
    if (m === 'dif') v = +(a[ind.col] - regs[1][ind.col]).toFixed(2);
    if (m === 'razao') { if (!regs[1][ind.col]) continue; v = +(a[ind.col] / regs[1][ind.col]).toFixed(3); }
    values.set(cod, v);
    pop.set(cod, a.pop ?? 0);
  }
  return { values, pop, descartadas };
}

// Registro de uma unidade em um grupo, para o popup e o CSV.
export async function registroDe(nivel, grupo, cod) {
  if (!grupoExiste(nivel, grupo)) return null;
  return (await carregarGrupo(nivel, grupo)).get(String(cod)) ?? null;
}

// --------------------------------------------------------------- nomes
let nomes = null;
export async function carregarNomes() {
  nomes ??= Promise.all([
    lerCsv('./data/ufs.csv'), lerCsv('./data/municipios.csv'), lerCsv('./data/aps.csv'),
  ]).then(([ufs, muns, aps]) => ({
    uf: new Map(ufs.map((u) => [u.cod, u])),
    mun: new Map(muns.map((m) => [m.cod, m])),
    ap: new Map(aps.map((a) => [a.cod, a])),
    listaUf: ufs, listaMun: muns,
  }));
  return nomes;
}

// "Poços de Caldas · MG", "Minas Gerais", "Brasil"
export function nomeDe(n, nivel, cod) {
  cod = String(cod);
  if (nivel === 'br' || cod === '0') return 'Brasil';
  if (nivel === 'uf') return n.uf.get(cod)?.nome ?? `UF ${cod}`;
  if (nivel === 'mun') { const m = n.mun.get(cod); return m ? `${m.nome} · ${m.uf}` : cod; }
  const a = n.ap.get(cod);
  const m = n.mun.get(a?.cod_mun ?? cod.slice(0, 7));
  return a ? `${a.nome} · ${m?.nome ?? ''}` : `Área ${cod}`;
}

// ------------------------------------------------------------ gráficos
// graf/{cod}.json: { grupo: [valores na ordem de indice.json] }. Desempacota
// em { grupo: { coluna: valor } }.
let indice = null;
const grafCache = new Map();

export async function carregarGraf(cod) {
  indice ??= fetch('./data/graf/indice.json').then((r) => r.json());
  cod = String(cod);
  if (!grafCache.has(cod)) {
    grafCache.set(cod, Promise.all([indice, fetch(`./data/graf/${cod}.json`)
      .then((r) => { if (!r.ok) throw new Error(`${r.status} em graf/${cod}.json`); return r.json(); })])
      .then(([idx, bruto]) => {
        const out = {};
        for (const [g, vals] of Object.entries(bruto)) {
          const o = {};
          idx.colunas.forEach((c, i) => { o[c] = vals[i]; });
          out[g] = o;
        }
        return out;
      }));
  }
  return grafCache.get(cod);
}
