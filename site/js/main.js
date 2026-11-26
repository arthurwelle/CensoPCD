// Arranque: indicador, grupo, nível, busca de município, recorte, figura do
// mapa e o painel de gráficos.

import { INDICADORES, TEMAS, CAMADAS, camadaDe, FOCOS, PISO_AMOSTRA, PALETAS,
         MODOS, rotuloModo, grupoDe, GRUPOS_AP, indNoModo, fmtInteiro,
         BASE_MONETARIA, ehMonetario } from './config.js';
import { fonteDoMapa, registroDe, carregarNomes, nomeDe, carregarGraf,
         grupoExiste } from './data.js';
import { map, updateChoropleth, initInteracao, initModoLimpo, setCamada,
         camada, focar, limparFoco, focoAtual, initLegendaArrastavel,
         tornarArrastavel, CANTOS_LEGENDA, setModoLimpo, modoLimpoLigado,
         applyMapTheme, montarCanvas, baixarCanvas } from './map.js';
import { desenharGraficos, redesenhar, configurarPng } from './graficos.js';
import { initTema } from './tema.js';

let indAtivo = INDICADORES.find((i) => i.default) ?? INDICADORES[0];
let modo = 'pcd';             // grupo ou comparação dos indicadores não-prevalência
let paletaAtiva = 'auto';
let bordaAtiva = 'nenhuma';
let escalaLocal = true;
let nivelAntesDoFoco = null;
let tituloFoco = '';
let alvoGraf = { cod: '0', nivel: 'br', titulo: 'Brasil' };
let nomes = null;

const FONTE = 'Censo Demográfico 2022, IBGE (microdados da amostra, acesso controlado)';
const grafBox = () => document.getElementById('graf-box');

// ------------------------------------------------------------ nível
function montarNiveis() {
  const box = document.getElementById('sel-nivel');
  box.innerHTML = ['uf', 'mun', 'ap'].map((nv) => {
    const c = camadaDe(nv);
    const ativo = camada().nivel === nv ? ' ativo' : '';
    return `<button type="button" data-nivel="${nv}" class="btn-nivel${ativo}">${c.label}</button>`;
  }).join('');
  box.onclick = async (ev) => {
    const b = ev.target.closest('.btn-nivel');
    if (!b) return;
    const novo = camadaDe(b.dataset.nivel);
    if (focoAtual()) sairDoFoco(false);
    if (novo === camada()) return;
    setCamada(novo);
    montarNiveis();
    montarModos();
    aplicarIndicador();
  };
}

// ------------------------------------------------------ indicador
let listaAberta = false;

function montarSeletor() {
  const opcoes = document.getElementById('ind-opcoes');
  const busca = document.getElementById('ind-busca');
  const desenhar = (filtro = '') => {
    const f = normalizar(filtro.trim());
    const passa = (i) => !f || normalizar(i.label).includes(f);
    opcoes.innerHTML = TEMAS.map((t) => {
      const itens = INDICADORES.filter((i) => i.tema === t.id && passa(i));
      if (!itens.length) return '';
      return `<div class="ind-tema">${t.label}</div>` + itens.map((i) => `
        <button type="button" role="option" class="ind-opcao" data-i="${INDICADORES.indexOf(i)}"
                aria-selected="${i === indAtivo}"><span class="ind-rotulo">${i.label}</span></button>`).join('');
    }).join('') || '<p class="ind-vazio">Nenhum indicador com esse texto.</p>';
  };
  desenhar();
  busca.oninput = () => desenhar(busca.value);
  opcoes.onclick = (ev) => {
    const b = ev.target.closest('.ind-opcao');
    if (!b) return;
    indAtivo = INDICADORES[Number(b.dataset.i)];
    abrirLista(false);
    atualizarBotaoIndicador();
    montarModos();
    aplicarIndicador();
  };
  atualizarBotaoIndicador();
}

function atualizarBotaoIndicador() {
  document.getElementById('ind-botao').innerHTML =
    `<span class="ind-rotulo">${indAtivo.label}</span><span class="ind-seta" aria-hidden="true"></span>`;
}

function abrirLista(abrir) {
  listaAberta = abrir;
  const lista = document.getElementById('ind-lista');
  lista.hidden = !abrir;
  document.getElementById('ind-botao').setAttribute('aria-expanded', String(abrir));
  if (abrir) {
    const topo = lista.getBoundingClientRect().top;
    lista.style.setProperty('--lista-alt', `${Math.max(200, Math.round(innerHeight - topo - 14))}px`);
    const b = document.getElementById('ind-busca');
    b.value = ''; b.dispatchEvent(new Event('input')); b.focus();
    lista.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' });
  }
}

function initSeletorIndicador() {
  document.getElementById('ind-botao').addEventListener('click', () => abrirLista(!listaAberta));
  document.addEventListener('pointerdown', (ev) => {
    if (listaAberta && !ev.target.closest('#sel-indicador')) abrirLista(false);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && listaAberta) { ev.stopPropagation(); abrirLista(false); }
  });
  document.getElementById('ind-lista').addEventListener('keydown', (ev) => {
    if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(ev.key)) return;
    const itens = [...document.querySelectorAll('.ind-opcao')];
    const atual = itens.indexOf(document.activeElement);
    if (ev.key === 'Enter' && atual >= 0) { itens[atual].click(); return; }
    ev.preventDefault();
    const p = ev.key === 'ArrowDown' ? 1 : -1;
    itens[atual < 0 ? (p > 0 ? 0 : itens.length - 1) : (atual + p + itens.length) % itens.length]?.focus();
  });
}

// -------------------------------------------------------------- grupo
// Prevalência só existe sobre a população toda: o seletor some. Na área de
// ponderação só há três grupos, e os tipos saem esmaecidos.
function montarModos() {
  const sel = document.getElementById('sel-modo');
  const linha = document.getElementById('modo-linha');
  linha.hidden = !!indAtivo.prev;
  const nv = camada().nivel;
  const ok = (m) => (m.id === 'dif' || m.id === 'razao' ? true : grupoExiste(nv, m.id));
  if (!ok({ id: modo })) modo = 'pcd';
  sel.innerHTML = MODOS.map((m, i) =>
    `${i === 5 ? '<option disabled>──────────</option>' : ''}<option value="${m.id}"${m.id === modo ? ' selected' : ''}${
      ok(m) ? '' : ' disabled'}>${rotuloModo(m)}${ok(m) ? '' : ' (só município e estado)'}</option>`).join('');
  sel.onchange = () => { modo = sel.value; aplicarIndicador(); };
}

// ---------------------------------------------------- controles do mapa
function montarControles() {
  const pal = document.getElementById('sel-paleta');
  pal.innerHTML = PALETAS.map((p) =>
    `<option value="${p.id}"${p.id === paletaAtiva ? ' selected' : ''}>${p.label}</option>`).join('');
  pal.onchange = () => { paletaAtiva = pal.value; aplicarIndicador(); };
  document.getElementById('sel-borda').onchange = (ev) => { bordaAtiva = ev.target.value; aplicarIndicador(); };
  document.getElementById('gr-escala').onchange = (ev) => { escalaLocal = ev.target.value === 'local'; aplicarIndicador(); };
  document.getElementById('gr-filhos').onchange = refocar;
  document.getElementById('foco-sair').onclick = () => sairDoFoco();
  document.getElementById('btn-csv').onclick = baixarCsv;
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && focoAtual() && !editandoFigura && !listaAberta) sairDoFoco();
  });
}

// ---------------------------------------------------------- pintura
const modoEfetivo = () => (indAtivo.prev ? 'total' : modo);

function rotuloDoMapa() {
  if (indAtivo.prev) return indAtivo.label;
  const m = MODOS.find((x) => x.id === modo);
  const quem = modo === 'dif' ? 'com − sem deficiência' : modo === 'razao' ? 'com ÷ sem deficiência'
             : grupoDe(modo).curto.toLowerCase();
  return `${indAtivo.label} · ${quem}`;
}

let geracao = 0;
let ultimaFonte = null;

async function aplicarIndicador() {
  const meu = ++geracao;
  const n = camada();
  const m = modoEfetivo();
  const ind = indNoModo(indAtivo, m);
  const fonte = await fonteDoMapa(n.nivel, indAtivo, m);
  if (meu !== geracao) return;

  // recorte com cortes locais: só as unidades de dentro classificam
  const f = focoAtual();
  if (f && escalaLocal) {
    const dentro = new Map(), pop = new Map();
    for (const [cod, v] of fonte.values) {
      if (!cod.startsWith(f.cod)) continue;
      dentro.set(cod, v); pop.set(cod, fonte.pop.get(cod));
    }
    if (dentro.size) { fonte.values = dentro; fonte.pop = pop; }
  }
  fonte.label = rotuloDoMapa();
  fonte.ind = ind;
  fonte.rotuloPop = m === 'total' ? 'da população'
    : ['pcd', 'dif', 'razao'].includes(m) ? 'das pessoas com deficiência' : 'do grupo';
  ultimaFonte = fonte;

  document.getElementById('ind-desc').innerHTML = indAtivo.desc +
    (m === 'dif' ? ' <em>Diferença em pontos percentuais (ou reais) entre quem tem e quem não tem deficiência, na mesma unidade. Negativo: as pessoas com deficiência têm menos.</em>' : '') +
    (m === 'razao' ? ' <em>Valor das pessoas com deficiência dividido pelo das pessoas sem deficiência. 1 é igualdade.</em>' : '');

  const aviso = document.getElementById('ind-aviso');
  if (fonte.indisponivel) {
    aviso.hidden = false;
    aviso.textContent = 'Este grupo não é calculado por área de ponderação: a amostra não aguenta. Escolha município ou estado.';
  } else if (fonte.descartadas > 0) {
    aviso.hidden = false;
    const u = n.nivel === 'ap' ? 'áreas' : n.nivel === 'mun' ? 'municípios' : 'estados';
    aviso.textContent = `${fmtInteiro(fonte.descartadas)} ${u} sem cor: menos de ${PISO_AMOSTRA} ` +
      'pessoas do grupo na amostra, estimativa instável demais para mapear.';
  } else aviso.hidden = true;

  updateChoropleth(fonte, { paleta: paletaAtiva, borda: bordaAtiva });
  if (editandoFigura) { preencherTextos(); preencherNota(); }
}

// ------------------------------------------------------------ recorte
function montarFilhos(cont, preferido) {
  const sel = document.getElementById('gr-filhos');
  sel.innerHTML = cont.filhos.map((f, i) => `<option value="${i}">${f.label}</option>`).join('');
  const i = preferido ? cont.filhos.findIndex((f) => f.nivel === preferido) : -1;
  sel.selectedIndex = i >= 0 ? i : 0;
  document.getElementById('gr-filhos-linha').hidden = cont.filhos.length < 2;
  return cont.filhos[sel.selectedIndex];
}

// Recorta uma unidade: estado acende municípios, município acende áreas de
// ponderação. Sai do shift+clique e da busca.
async function recortar(nivelCont, cod, titulo, sigla) {
  const cont = FOCOS[nivelCont];
  if (!cont) return;
  if (focoAtual()) limparFoco(null, { zoom: false });
  else nivelAntesDoFoco = camada();
  const filhos = montarFilhos(cont, nivelCont === 'uf' ? 'mun' : null);
  await focar(camadaDe(nivelCont), cod, sigla, filhos);
  tituloFoco = titulo;
  atualizarChipFoco();
  montarNiveis();
  montarModos();
  aplicarIndicador();
}

async function refocar() {
  const f = focoAtual();
  if (!f) return;
  const filhos = FOCOS[f.cont.nivel].filhos[Number(document.getElementById('gr-filhos').value)];
  await focar(f.cont, f.cod, f.sigla, filhos);
  montarNiveis();
  montarModos();
  aplicarIndicador();
}

function sairDoFoco(repintar = true) {
  limparFoco(nivelAntesDoFoco);
  nivelAntesDoFoco = null;
  tituloFoco = '';
  document.getElementById('gr-escala').value = 'local';
  escalaLocal = true;
  atualizarChipFoco();
  if (repintar) { montarNiveis(); montarModos(); aplicarIndicador(); }
}

function atualizarChipFoco() {
  const f = focoAtual();
  document.body.classList.toggle('com-foco', !!f);
  document.getElementById('foco-chip').hidden = !f;
  document.getElementById('foco-nome').textContent = tituloFoco;
  const dica = document.getElementById('foco-dica');
  dica.hidden = !!f;
  dica.textContent = camada().nivel === 'ap' ? 'área de ponderação não se subdivide'
                                             : 'shift+clique recorta uma unidade';
}

// -------------------------------------------------- busca de município
// Uma caixa só para estado e município, sem acento e sem caixa: "pocos"
// acha Poços de Caldas. Escolher recorta o mapa na unidade e leva os
// gráficos para ela.
const normalizar = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
let opcoesBusca = [];

function initBusca() {
  const inp = document.getElementById('busca-mun');
  const lista = document.getElementById('busca-lista');
  let ativo = -1;

  const fechar = () => { lista.hidden = true; ativo = -1; };
  const desenhar = () => {
    const q = normalizar(inp.value.trim());
    if (!q || !nomes) { fechar(); return; }
    const todos = [{ tipo: 'br', cod: '0', nome: 'Brasil', chave: 'brasil' },
      ...nomes.listaUf.map((u) => ({ tipo: 'uf', cod: u.cod, nome: u.nome, sigla: u.sigla, chave: normalizar(`${u.nome} ${u.sigla}`) })),
      ...nomes.listaMun.map((m) => ({ tipo: 'mun', cod: m.cod, nome: m.nome, sigla: m.uf, chave: normalizar(`${m.nome} ${m.uf}`) }))];
    // começa com o texto primeiro, depois contém
    const ini = todos.filter((o) => o.chave.startsWith(q));
    const meio = todos.filter((o) => !o.chave.startsWith(q) && o.chave.includes(q));
    opcoesBusca = [...ini, ...meio].slice(0, 12);
    lista.innerHTML = opcoesBusca.length
      ? opcoesBusca.map((o, i) => `<li role="option" data-i="${i}"${i === ativo ? ' aria-selected="true"' : ''}>
          ${o.nome}<span>${o.tipo === 'mun' ? o.sigla : o.tipo === 'uf' ? 'estado' : ''}</span></li>`).join('')
      : '<li class="vazio">Nenhum município com esse nome</li>';
    lista.hidden = false;
  };
  const escolher = (o) => {
    if (!o) return;
    inp.value = '';
    fechar();
    inp.blur();
    irPara(o);
  };

  inp.addEventListener('input', () => { ativo = 0; desenhar(); });
  inp.addEventListener('focus', desenhar);
  inp.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!opcoesBusca.length) return;
      ativo = (ativo + (ev.key === 'ArrowDown' ? 1 : -1) + opcoesBusca.length) % opcoesBusca.length;
      desenhar();
    } else if (ev.key === 'Enter') {
      escolher(opcoesBusca[Math.max(0, ativo)]);
    } else if (ev.key === 'Escape') { ev.stopPropagation(); fechar(); inp.blur(); }
  });
  lista.addEventListener('pointerdown', (ev) => {
    const li = ev.target.closest('li[data-i]');
    if (li) { ev.preventDefault(); escolher(opcoesBusca[Number(li.dataset.i)]); }
  });
  inp.addEventListener('blur', () => setTimeout(fechar, 120));
  // '/' em qualquer lugar abre a busca, como nos buscadores
  document.addEventListener('keydown', (ev) => {
    if (ev.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
        && !document.activeElement.isContentEditable) { ev.preventDefault(); inp.focus(); }
  });
}

async function irPara(o) {
  if (o.tipo === 'br') {
    if (focoAtual()) sairDoFoco();
    map.fitBounds([[-73.99, -33.75], [-34.79, 5.27]], { padding: 15, duration: 600 });
    mostrarGraficos({ cod: '0', nivel: 'br', titulo: 'Brasil' });
    return;
  }
  const titulo = o.tipo === 'mun' ? `${o.nome} · ${o.sigla}` : o.nome;
  await recortar(o.tipo, o.cod, titulo, o.sigla);
  mostrarGraficos({ cod: o.cod, nivel: o.tipo, titulo });
}

// ----------------------------------------------------------- gráficos
function mostrarGraficos(alvo) {
  alvoGraf = alvo;
  // o endereço guarda o município escolhido: dá para mandar o link
  const u = new URL(location.href);
  if (alvo.nivel === 'mun' || alvo.nivel === 'uf') u.searchParams.set('m', alvo.cod);
  else u.searchParams.delete('m');
  history.replaceState(null, '', u);
  document.getElementById('graf-titulo').textContent = alvo.titulo;
  document.getElementById('graf-sub').textContent = alvo.nota ??
    (alvo.nivel === 'br' ? 'Brasil inteiro. Busque um município ou clique no mapa.'
                         : 'Comparado com o Brasil onde faz sentido.');
  document.getElementById('graf-brasil').hidden = alvo.nivel === 'br';
  desenharGraficos(grafBox(), alvo, carregarGraf);
}

// clique no mapa: estado e município mostram a si mesmos; área de ponderação
// mostra o município dela, porque abaixo dele a amostra não sustenta os
// gráficos por tipo
function aoClicar(cod, titulo, props, n) {
  if (n.nivel === 'ap') {
    const mun = String(props.code_muni);
    const nm = nomeDe(nomes, 'mun', mun);
    mostrarGraficos({ cod: mun, nivel: 'mun', titulo: nm,
      nota: `Você clicou numa área de ponderação (${nomeDe(nomes, 'ap', cod)}). Os gráficos são do município: abaixo dele a amostra não sustenta o detalhe por tipo.` });
    return;
  }
  mostrarGraficos({ cod, nivel: n.nivel, titulo });
}

// ------------------------------------------------------------------ CSV
const nomeArquivo = (ext) => `pcd2022_${camada().nivel}_${indAtivo.col}_${modoEfetivo()}.${ext}`;

async function baixarCsv() {
  const f = ultimaFonte;
  if (!f) return;
  const n = camada();
  const nv = n.nivel;
  const linhas = [['codigo', 'nome', 'valor', 'unidade', 'n_amostra_grupo'].join(',')];
  const g = ['dif', 'razao'].includes(modoEfetivo()) ? 'pcd' : modoEfetivo();
  for (const [cod, v] of [...f.values].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const r = await registroDe(nv, g, cod);
    const nome = nomeDe(nomes, nv, cod);
    linhas.push([cod, /[",]/.test(nome) ? `"${nome.replace(/"/g, '""')}"` : nome, v,
      ehMonetario(f.ind) ? BASE_MONETARIA : (f.ind.unidade ?? '').trim(), r?.n ?? ''].join(','));
  }
  const blob = new Blob(['﻿' + linhas.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = Object.assign(document.createElement('a'),
    { href: URL.createObjectURL(blob), download: nomeArquivo('csv') });
  document.body.appendChild(a); a.click(); a.remove();
}

// --------------------------------------------------------------- figura
// O mesmo fazedor de figura do site dos censos: clicar em PNG abre a
// montagem, título e fonte são editados sobre o mapa, e o segundo clique salva.
let editandoFigura = false;
let cantoLegenda = 'ie';
let comLegenda = true;
let comNota = true;

function initFigura() {
  document.getElementById('btn-png').onclick = () => (editandoFigura ? salvarFigura() : abrirFigura());
  document.getElementById('fig-cancelar').onclick = fecharFigura;
  document.getElementById('fig-salvar').onclick = salvarFigura;
  const canto = document.getElementById('fig-canto');
  canto.innerHTML = CANTOS_LEGENDA.map((c) => `<option value="${c.id}">${c.label}</option>`).join('') +
    '<option value="nenhuma">sem legenda</option>';
  canto.onchange = () => { comLegenda = canto.value !== 'nenhuma'; if (comLegenda) cantoLegenda = canto.value; };
  document.getElementById('fig-limpo').onchange = (ev) => setModoLimpo(ev.target.checked);
  const liga = document.getElementById('fig-nota');
  liga.onchange = (ev) => {
    comNota = ev.target.checked;
    document.getElementById('gr-nota').hidden = !comNota;
    if (comNota) preencherNota();
  };
  document.getElementById('gr-nota-fechar').onclick = () => { liga.checked = false; liga.onchange({ target: liga }); };
  document.getElementById('gr-nota-refazer').onclick = () => {
    delete document.getElementById('gr-nota-texto').dataset.editado; preencherNota();
  };
  for (const id of ['gr-titulo', 'gr-fonte', 'gr-nota-texto']) {
    document.getElementById(id).addEventListener('input', (ev) => { ev.target.dataset.editado = '1'; });
  }
  tornarArrastavel(document.getElementById('gr-nota'), { pega: '#gr-nota-alca', quando: () => editandoFigura });
  tornarArrastavel(document.getElementById('fig-panel'), { pega: '#fig-cabeca', quando: () => editandoFigura });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && editandoFigura) fecharFigura(); });
}

function abrirFigura() {
  editandoFigura = true;
  document.body.classList.add('editando-figura');
  const barra = document.getElementById('mapa-controles');
  const painel = document.getElementById('map-panel');
  painel.style.setProperty('--fig-topo',
    `${Math.round(barra.getBoundingClientRect().bottom - painel.getBoundingClientRect().top) + 12}px`);
  document.getElementById('fig-limpo').checked = modoLimpoLigado();
  document.getElementById('fig-nota').checked = comNota;
  document.getElementById('gr-nota').hidden = !comNota;
  preencherTextos();
  preencherNota();
  document.getElementById('fig-panel').hidden = false;
  document.getElementById('btn-png').classList.add('ativo');
}

function fecharFigura() {
  editandoFigura = false;
  document.body.classList.remove('editando-figura');
  document.getElementById('fig-panel').hidden = true;
  document.getElementById('btn-png').classList.remove('ativo');
  for (const id of ['gr-titulo', 'gr-fonte', 'gr-nota-texto']) {
    const el = document.getElementById(id);
    el.textContent = ''; delete el.dataset.editado;
  }
}

function preencherTextos() {
  const t = document.getElementById('gr-titulo');
  const f = document.getElementById('gr-fonte');
  if (!t.dataset.editado) {
    t.textContent = [rotuloDoMapa(), tituloFoco || 'Brasil',
                     `por ${camada().label.toLowerCase()}`, '2022'].join(' · ');
  }
  if (!f.dataset.editado) {
    f.textContent = `Fonte: ${FONTE}. Estimativas ponderadas pelo peso amostral.` +
      (ehMonetario(indAtivo) && modoEfetivo() !== 'razao' ? ` Valores em ${BASE_MONETARIA}, deflacionados pelo INPC.` : '');
  }
}

function preencherNota() {
  const el = document.getElementById('gr-nota-texto');
  if (!el || el.dataset.editado) return;
  const linhas = [indAtivo.desc.replace(/<[^>]+>/g, '')];
  if (!indAtivo.prev) {
    linhas.push('Pessoa com deficiência: muita dificuldade ou não consegue de modo algum enxergar, ouvir, ' +
                'andar ou subir degraus, usar mãos e braços, ou realizar atividades por limitação mental (critério do IBGE).');
  }
  linhas.push(`Unidades com menos de ${PISO_AMOSTRA} pessoas do grupo na amostra ficam sem cor.`);
  el.textContent = linhas.join('\n');
}

async function salvarFigura() {
  const btn = document.getElementById('fig-salvar');
  const titulo = document.getElementById('gr-titulo').textContent.trim();
  const creditos = document.getElementById('gr-fonte').textContent.trim();
  const el = document.getElementById('gr-nota-texto');
  const nota = comNota && !document.getElementById('gr-nota').hidden
    ? (el.innerText ?? '').replace(/ /g, ' ').trimEnd() : '';
  btn.disabled = true;
  try {
    const canvas = await montarCanvas({ titulo, creditos, nota, comLegenda, cantoLegenda });
    await baixarCanvas(canvas, nomeArquivo('png'));
    fecharFigura();
  } catch (e) {
    alert(`Não foi possível gerar o PNG: ${e.message}\n\nMarque "sem mapa de fundo" e tente de novo.`);
  } finally {
    btn.disabled = false;
  }
}

// ------------------------------------------------------------- painéis
function initPaineis() {
  const b = document.getElementById('gp-toggle');
  b.addEventListener('click', () => {
    const fechado = document.body.classList.toggle('gp-fechado');
    b.textContent = fechado ? '‹' : '›';
    b.title = fechado ? 'Mostrar os gráficos' : 'Recolher os gráficos';
    setTimeout(() => { map.resize(); if (!fechado) redesenhar(grafBox()); }, 210);
  });
  document.getElementById('graf-brasil').onclick = () => irPara({ tipo: 'br' });
  let t = null;
  new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => redesenhar(grafBox()), 150); })
    .observe(grafBox());
}

// -------------------------------------------------------------- arranque
async function init() {
  initTema((tema) => { applyMapTheme(tema); redesenhar(grafBox()); });
  initModoLimpo();
  initLegendaArrastavel();
  initSeletorIndicador();
  montarNiveis();
  montarSeletor();
  montarModos();
  montarControles();
  atualizarChipFoco();
  initFigura();
  initPaineis();
  initBusca();
  configurarPng({ fonte: () => `Fonte: ${FONTE}. Estimativas ponderadas pelo peso amostral.`,
                  unidade: () => alvoGraf.titulo });

  nomes = await carregarNomes();
  const pintar = () => aplicarIndicador();
  if (map.isStyleLoaded()) pintar(); else map.once('load', pintar);

  initInteracao(
    (cod, titulo, sub, props, n, recortarAgora) => {
      if (recortarAgora && FOCOS[n.nivel]) { recortar(n.nivel, cod, titulo, props.abbrev_state); return; }
      aoClicar(cod, titulo, props, n);
    },
    () => {},
  );

  // ?m=3151800 abre direto num município (link compartilhável)
  const q = new URLSearchParams(location.search).get('m');
  const m = q && nomes.mun.get(q);
  const u = q && nomes.uf.get(q);
  if (m) irPara({ tipo: 'mun', cod: m.cod, nome: m.nome, sigla: m.uf });
  else if (u) irPara({ tipo: 'uf', cod: u.cod, nome: u.nome, sigla: u.sigla });
  else mostrarGraficos(alvoGraf);

  const pronto = () => document.getElementById('carregando')?.remove();
  map.once('idle', pronto);
  setTimeout(pronto, 15000);
}

init();
