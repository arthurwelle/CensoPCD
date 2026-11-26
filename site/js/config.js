// Catálogo do site: níveis geográficos, grupos, indicadores e formatação.
//
// Fonte única da interface. Indicador novo = coluna nova nos CSVs que
// scripts/01_extracao_pcd.R grava + entrada aqui. Os tiles nunca mudam: o
// valor entra por expressão 'match' no paint do MapLibre.

export function themeVar(nome, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  return v || fallback;
}

// ------------------------------------------------------------- geografia
// Só 2022. As malhas são as mesmas do site dos censos, e a junção é pelo
// código: 'chave' é a propriedade do tile, 'chaveCsv' a coluna do CSV.
export const CAMADAS = [
  { id: 'uf',  nivel: 'uf',  label: 'Estado', camada: 'ufs',
    chave: 'code_state', tiles: 'pmtiles://./geo/ufs.pmtiles' },
  { id: 'mun', nivel: 'mun', label: 'Município', camada: 'mun',
    chave: 'code_muni', tiles: 'pmtiles://./geo/municipios.pmtiles', default: true },
  { id: 'ap',  nivel: 'ap',  label: 'Área de ponderação', camada: 'ap',
    chave: 'code_weighting', tiles: 'pmtiles://./geo/areas_ponderacao.pmtiles' },
];
export const camadaDe = (nivel) => CAMADAS.find((c) => c.nivel === nivel) ?? null;

// Recorte: container -> filhos. Município acende as áreas de ponderação de
// dentro; estado, os municípios. O campo é a propriedade do tile dos FILHOS
// que diz a que container ele pertence.
export const FOCOS = {
  uf:  { bbox: './data/bbox_uf.csv',
         filhos: [{ nivel: 'mun', label: 'municípios', campo: 'abbrev_state', tipo: 'txt' },
                  { nivel: 'ap', label: 'áreas de ponderação', campo: 'abbrev_state', tipo: 'txt' }] },
  mun: { bbox: './data/bbox_mun.csv',
         filhos: [{ nivel: 'ap', label: 'áreas de ponderação', campo: 'code_muni', tipo: 'num' }] },
};

// ----------------------------------------------------------------- grupos
// Uma pessoa pode estar em vários grupos: quem tem deficiência visual e
// motora conta em 'pcd', 'visual', 'motora' e 'multipla'. Os grupos por tipo
// não somam o total, e não devem.
export const GRUPOS = [
  { id: 'pcd',      label: 'Pessoas com deficiência', curto: 'Com deficiência' },
  { id: 'sem',      label: 'Pessoas sem deficiência', curto: 'Sem deficiência' },
  { id: 'total',    label: 'População total (2 anos ou mais)', curto: 'Total' },
  { id: 'visual',   label: 'Deficiência visual', curto: 'Visual' },
  { id: 'auditiva', label: 'Deficiência auditiva', curto: 'Auditiva' },
  { id: 'motora',   label: 'Deficiência motora (andar, subir degraus)', curto: 'Motora' },
  { id: 'maos',     label: 'Dificuldade com mãos e braços', curto: 'Mãos e braços' },
  { id: 'mental',   label: 'Deficiência mental ou intelectual', curto: 'Mental' },
  { id: 'multipla', label: 'Duas ou mais deficiências', curto: 'Múltipla' },
  { id: 'autismo',  label: 'Diagnóstico de autismo', curto: 'Autismo' },
  { id: 'leve',     label: 'Só alguma dificuldade (não é PCD)', curto: 'Alguma dificuldade' },
  { id: 'nenhuma',  label: 'Nenhuma dificuldade', curto: 'Nenhuma' },
];
export const grupoDe = (id) => GRUPOS.find((g) => g.id === id);

// Abaixo do município a amostra não aguenta os tipos: a extração só grava
// total, pcd e sem por área de ponderação.
export const GRUPOS_AP = ['pcd', 'sem', 'total'];

// O seletor de grupo do mapa tem, além dos grupos, duas comparações que são
// a pergunta deste site: quanto a PCD fica atrás do resto da população.
export const MODOS = [
  { id: 'pcd' }, { id: 'sem' },
  { id: 'dif', label: 'Diferença: com − sem deficiência' },
  { id: 'razao', label: 'Razão: com ÷ sem deficiência' },
  { id: 'total' },
  ...GRUPOS.filter((g) => !['pcd', 'sem', 'total'].includes(g.id)).map((g) => ({ id: g.id })),
];
export const rotuloModo = (m) => m.label ?? grupoDe(m.id).label;

// ------------------------------------------------------------ indicadores
//   col      coluna nos CSVs
//   tema     agrupa no seletor
//   dir      +1 alto é melhor, -1 alto é pior, 0 composição (paleta neutra)
//   prev     prevalência: lida no grupo 'total', o seletor de grupo some
//   den      descrição do universo, para a ficha
export const TEMAS = [
  { id: 'P', label: 'Quantas são' },
  { id: 'E', label: 'Educação' },
  { id: 'T', label: 'Trabalho' },
  { id: 'R', label: 'Renda' },
  { id: 'D', label: 'Domicílio' },
  { id: 'C', label: 'Quem são' },
];

const pct = { unidade: '%', dec: 1 };
const reais = { unidade: '', prefixo: 'R$ ', dec: 0 };

export const INDICADORES = [
  // ------------------------------------------------------- P. quantas são
  { col: 'p_pcd', tema: 'P', ...pct, dir: 0, prev: true, default: true,
    label: 'Pessoas com deficiência',
    desc: 'Percentual da população de 2 anos ou mais com muita dificuldade, ou que não consegue de modo algum, em ao menos um dos cinco domínios: enxergar, ouvir, andar ou subir degraus, usar mãos e braços, funções mentais. É o critério do IBGE. Brasil: 7,3%.' },
  { col: 'p_visual', tema: 'P', ...pct, dir: 0, prev: true,
    label: 'Deficiência visual',
    desc: 'Muita dificuldade ou não consegue enxergar, mesmo de óculos ou lentes.' },
  { col: 'p_auditiva', tema: 'P', ...pct, dir: 0, prev: true,
    label: 'Deficiência auditiva',
    desc: 'Muita dificuldade ou não consegue ouvir, mesmo com aparelho auditivo.' },
  { col: 'p_motora', tema: 'P', ...pct, dir: 0, prev: true,
    label: 'Deficiência motora',
    desc: 'Muita dificuldade ou não consegue andar ou subir degraus, mesmo com prótese, bengala ou aparelho.' },
  { col: 'p_maos', tema: 'P', ...pct, dir: 0, prev: true,
    label: 'Dificuldade com mãos e braços',
    desc: 'Muita dificuldade ou não consegue pegar pequenos objetos ou abrir e fechar recipientes.' },
  { col: 'p_mental', tema: 'P', ...pct, dir: 0, prev: true,
    label: 'Deficiência mental ou intelectual',
    desc: 'Muita dificuldade ou não consegue realizar atividades habituais por limitação das funções mentais (comunicar-se, aprender, lembrar, concentrar-se, cuidar de si).' },
  { col: 'p_multipla', tema: 'P', ...pct, dir: 0, prev: true, dec: 2,
    label: 'Duas ou mais deficiências',
    desc: 'Muita dificuldade ou não consegue em dois ou mais dos cinco domínios.' },
  { col: 'p_autismo', tema: 'P', ...pct, dir: 0, prev: true, dec: 2,
    label: 'Diagnóstico de autismo',
    desc: 'Pessoas com diagnóstico de autismo feito por profissional de saúde. Quesito à parte: não entra no critério de deficiência, que é funcional. Brasil: 1,2%.' },
  { col: 'p_leve', tema: 'P', ...pct, dir: 0, prev: true,
    label: 'Só alguma dificuldade',
    desc: 'Não é pessoa com deficiência pelo critério, mas declarou ALGUMA dificuldade em ao menos um domínio. É a fronteira do critério.' },

  // ------------------------------------------------------------ E. educação
  { col: 'alfab', tema: 'E', ...pct, dir: +1, label: 'Alfabetização (15 anos ou mais)',
    desc: 'Sabe ler e escrever, entre as pessoas de 15 anos ou mais do grupo.' },
  { col: 'freq617', tema: 'E', ...pct, dir: +1, label: 'Frequenta escola (6 a 17 anos)',
    desc: 'Frequenta escola ou creche, entre as pessoas de 6 a 17 anos do grupo. Mede inclusão escolar.' },
  { col: 'e1_sem_instr', tema: 'E', ...pct, dir: -1, label: 'Sem instrução (25 anos ou mais)',
    desc: 'Sem instrução, entre as pessoas de 25 anos ou mais do grupo. O fundamental incompleto não entra.' },
  { col: 'e5_superior', tema: 'E', ...pct, dir: +1, label: 'Superior completo (25 anos ou mais)',
    desc: 'Superior completo, entre as pessoas de 25 anos ou mais do grupo.' },

  // ------------------------------------------------------------- T. trabalho
  { col: 'ocupacao', tema: 'T', ...pct, dir: +1, label: 'Nível de ocupação (14 anos ou mais)',
    desc: 'Ocupadas na semana de referência, sobre todas as pessoas de 14 anos ou mais do grupo. É o indicador em que a distância entre quem tem e quem não tem deficiência é maior.' },
  { col: 'particip', tema: 'T', ...pct, dir: 0, label: 'Participação na força de trabalho',
    desc: 'Ocupadas ou procurando trabalho, sobre as pessoas de 14 anos ou mais do grupo.' },
  { col: 'desocup', tema: 'T', ...pct, dir: -1, label: 'Desocupação',
    desc: 'Procurando trabalho sem conseguir, sobre quem está na força de trabalho. É a taxa de desemprego usual.' },
  { col: 'carteira', tema: 'T', ...pct, dir: +1, label: 'Carteira assinada (empregados)',
    desc: 'Entre os empregados, com carteira de trabalho assinada.' },
  { col: 'previd', tema: 'T', ...pct, dir: +1, label: 'Contribui para a previdência (ocupados)',
    desc: 'Ocupados que contribuem para instituto de previdência no trabalho principal.' },

  // ---------------------------------------------------------------- R. renda
  { col: 'rdpc_medio', tema: 'R', ...reais, dir: +1, label: 'Rendimento domiciliar per capita (média)',
    desc: 'Renda do domicílio dividida pelos moradores, na média das pessoas do grupo. Mede o padrão de vida da casa onde a pessoa mora, e não o que ela mesma ganha. Em reais de janeiro de 2026.' },
  { col: 'rend_medio', tema: 'R', ...reais, dir: +1, label: 'Rendimento de todas as fontes (média)',
    desc: 'Rendimento próprio da pessoa, entre quem tem algum: trabalho, aposentadoria, pensão, Bolsa Família, BPC e aluguel. Em reais de janeiro de 2026.' },
  { col: 'rtrab_medio', tema: 'R', ...reais, dir: +1, label: 'Rendimento do trabalho (média)',
    desc: 'Entre quem tem rendimento de trabalho. Em reais de janeiro de 2026.' },
  { col: 'pob_quarto', tema: 'R', ...pct, dir: -1, label: 'Abaixo de ¼ de salário mínimo per capita',
    desc: 'Mora em domicílio com renda per capita abaixo de um quarto do salário mínimo de 2022 (R$ 303). É o critério de renda do BPC, o benefício assistencial da pessoa com deficiência.' },
  { col: 'pob_meio', tema: 'R', ...pct, dir: -1, label: 'Abaixo de ½ salário mínimo per capita',
    desc: 'Mora em domicílio com renda per capita abaixo de meio salário mínimo de 2022 (R$ 606).' },
  { col: 'sem_rend', tema: 'R', ...pct, dir: -1, label: 'Sem rendimento próprio (14 anos ou mais)',
    desc: 'Nenhuma fonte de rendimento declarada, entre as pessoas de 14 anos ou mais do grupo.' },
  { col: 'benef', tema: 'R', ...pct, dir: 0, label: 'Recebe aposentadoria, pensão, BPC ou programa social',
    desc: 'O Censo 2022 junta aposentadoria, pensão, Bolsa Família, BPC e aluguel numa pergunta só, e não dá para separar o BPC. Entre as pessoas de 14 anos ou mais.' },

  // ------------------------------------------------------------- D. domicílio
  { col: 'sozinho', tema: 'D', ...pct, dir: 0, label: 'Mora sozinha',
    desc: 'Domicílio de um morador só. Entre pessoas com deficiência é sobretudo gente idosa.' },
  { col: 'responsavel', tema: 'D', ...pct, dir: 0, label: 'É a pessoa responsável pelo domicílio',
    desc: 'Declarada como responsável pelo domicílio.' },
  { col: 'internet', tema: 'D', ...pct, dir: +1, label: 'Domicílio com internet',
    desc: 'Mora em domicílio com acesso à internet.' },
  { col: 'saneamento', tema: 'D', ...pct, dir: +1, label: 'Saneamento adequado',
    desc: 'Mora em domicílio com água da rede geral, esgoto por rede ou fossa séptica e banheiro de uso exclusivo, os três juntos.' },

  // ------------------------------------------------------------ C. quem são
  { col: 'id_65mais', tema: 'C', ...pct, dir: 0, label: '65 anos ou mais',
    desc: 'Deficiência é muito mais comum na velhice, e boa parte das diferenças entre os grupos vem daí: compare sempre com a idade.' },
  { col: 'idade_media', tema: 'C', unidade: ' anos', dec: 1, dir: 0, label: 'Idade média',
    desc: 'Média de idade do grupo.' },
  { col: 'mulher', tema: 'C', ...pct, dir: 0, label: 'Mulheres',
    desc: 'Participação das mulheres no grupo.' },
  { col: 'pretos_pardos', tema: 'C', ...pct, dir: 0, label: 'Pretas e pardas',
    desc: 'Pessoas que se declaram pretas ou pardas.' },
];

// Piso de amostra: abaixo de 30 pessoas na amostra a unidade fica sem cor, e
// o gráfico marca o valor como instável.
export const PISO_AMOSTRA = 30;

export const BASE_MONETARIA = 'R$ de janeiro de 2026';
export const ehMonetario = (ind) => Boolean(ind?.prefixo);

// O indicador visto num modo. Diferença troca '%' por 'p.p.'; razão não tem
// unidade e ganha duas casas.
export function indNoModo(ind, modo) {
  if (ind.prev) return ind;
  if (modo === 'dif') {
    return { ...ind, unidade: ind.unidade === '%' ? ' p.p.' : ind.unidade,
             sinal: true, divergente: true };
  }
  if (modo === 'razao') {
    return { ...ind, unidade: '', prefixo: '', dec: 2, centro: 1, divergente: true };
  }
  return ind;
}

export const PALETAS = [
  { id: 'auto', label: 'Automática' },
  { id: 'viridis', label: 'Viridis' },
  { id: 'cividis', label: 'Cividis' },
  { id: 'magma', label: 'Magma' },
  { id: 'laranja', label: 'Laranja' },
  { id: 'azul', label: 'Azul' },
];

export function fmtValor(v, ind) {
  if (v == null || Number.isNaN(v)) return 'sem dados';
  const dec = ind?.dec ?? 1;
  const pre = ind?.prefixo ?? '';
  const un = ind?.unidade ?? '';
  const s = Math.abs(v).toLocaleString('pt-BR',
    { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const sinal = v < 0 ? '−' : ind?.sinal && v > 0 ? '+' : '';
  return `${sinal}${pre}${s}${un}`;
}

export function fmtInteiro(v) {
  if (v == null || Number.isNaN(v)) return '--';
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
}

// "1,2 milhão", "345 mil": para o número de pessoas no cabeçalho dos gráficos
export function fmtPessoas(v) {
  if (v == null) return '--';
  if (v >= 1e6) return `${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} milh${v >= 2e6 ? 'ões' : 'ão'}`;
  if (v >= 1e4) return `${Math.round(v / 1e3).toLocaleString('pt-BR')} mil`;
  return fmtInteiro(Math.round(v / 10) * 10);
}
