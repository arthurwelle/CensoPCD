# Extração: pessoas com deficiência no Censo 2022, comparadas com o resto da
# população, por área de ponderação, município, UF e Brasil.
#
# Gera tudo o que o site lê em site/data/:
#
#   mapa_{nivel}_{grupo}.csv   uma linha por unidade, um indicador por coluna.
#                              É o que o mapa pinta. Um arquivo por grupo para o
#                              navegador baixar só o grupo escolhido.
#   graf/{cod}.json            tudo de UMA unidade (Brasil = 0, UF, município),
#                              todos os grupos. É o que os gráficos desenham.
#   municipios.csv, ufs.csv,   nomes, para a busca e o painel.
#   aps.csv
#
# Rodar da pasta PCD/:   Rscript scripts/01_extracao_pcd.R
#
# Precisa dos microdados de ACESSO CONTROLADO do IBGE em parquet, que não vão
# para o repositório. O site publicado leva só o resultado agregado.
#
# Author: Arthur Welle
# E-mail: arthurwelle@gmail.com

suppressMessages({
  library(duckdb)
  library(DBI)
  library(data.table)
  library(glue)
  library(readxl)
  library(jsonlite)
})

PATH_MICRO <- "C:/Users/arthur/Desktop/Censo2022/Microdados"
PES <- file.path(PATH_MICRO, "Pessoas.parquet")
DOM <- file.path(PATH_MICRO, "Domicilios.parquet")
LISTA_AP <- file.path(PATH_MICRO, "Documentacao",
                      "Lista das Áreas de Ponderação_Microdado_Público.xlsx")
SAIDA <- "./site/data"

# Salário mínimo da data de referência (julho de 2022). As duas linhas de renda
# saem dele: meio salário mínimo per capita é a linha usual de baixa renda, e
# UM QUARTO é o critério de renda do BPC, o benefício assistencial pago a
# pessoas com deficiência. Para este público o quarto de salário é a linha que
# decide acesso a política, e por isso entra.
SM <- 1212

# Rendimento sai em reais de janeiro de 2026, a mesma base do site dos censos
# (Analise/Historico/_deflatores.csv, INPC de 2022-09 a 2026-01). As linhas de
# pobreza são aplicadas ANTES, sobre o valor de 2022, que é onde o SM vale.
FATOR_2026 <- 1.146733617

# Piso de amostra é aplicado no site, não aqui: o CSV leva o n de cada célula
# para quem baixar poder decidir o próprio piso.

dir.create(file.path(SAIDA, "graf"), recursive = TRUE, showWarnings = FALSE)

con <- dbConnect(duckdb::duckdb())
dbExecute(con, "SET preserve_insertion_order = false")

# ------------------------------------------------------------------- base
# Pessoa + domicílio. A chave é o Controle (P0100 = D0100), que é único por
# domicílio: 7.689.963 nos dois arquivos.
#
# Décimos de rendimento domiciliar per capita, PONDERADOS POR PESSOA: o décimo
# 1 são os 10% de pessoas que vivem nos domicílios de menor renda per capita.
# Dois recortes:
#   dec_nac  décimo na distribuição do BRASIL. Diz onde a pessoa está no país.
#   dec_loc  décimo na distribuição do PRÓPRIO MUNICÍPIO. Diz onde ela está em
#            relação aos vizinhos, que é a comparação que interessa num
#            município rico ou pobre por inteiro.
# Empate (muita gente com renda zero) é desfeito pela ordem do domicílio, então
# a massa do zero se reparte entre os primeiros décimos como deve.
#
# Quem mora em domicílio coletivo não tem D0360 e fica fora das contas de renda
# domiciliar, como no IBGE.
cat("montando a base...\n")
t0 <- Sys.time()
dbExecute(con, glue("
CREATE TEMP TABLE base AS
WITH p AS (
  SELECT p.P0020 AS uf, p.P0080 AS mun, p.P0090 AS ap, p.P0100 AS ctrl,
         p.P0101 AS ordem, p.P0111 AS w,
         p.P0181 AS idade, p.P0160 AS sexo, p.P0210 AS raca, p.P0170 AS cond,
         p.P0420 AS tv, p.P0430 AS ta, p.P0440 AS tm, p.P0450 AS th, p.P0460 AS ti,
         p.P0470 AS pcd, p.P1200 AS aut,
         p.P0640 AS alf, p.P0650 AS freq, p.P0760 AS instr,
         p.P0930 AS forca, p.P0950 AS ocup, p.P1000 AS cart, p.P0940 AS prev,
         p.P1110 AS rend, p.P1080 AS rtrab, p.P1090 AS benef,
         d.D0360 AS rdpc, d.D0330 AS internet, d.D0150 AS morad,
         d.D0260 AS agua, d.D0250 AS esgoto, d.D0270 AS banh
  FROM read_parquet('{PES}') p
  LEFT JOIN read_parquet('{DOM}') d ON p.P0100 = d.D0100
), r AS (
  SELECT *,
    least(10, 1 + floor(10 *
      coalesce(sum(w) OVER (ORDER BY rdpc, ctrl, ordem
                            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)
      / sum(w) OVER ())) AS dec_nac,
    least(10, 1 + floor(10 *
      coalesce(sum(w) OVER (PARTITION BY mun ORDER BY rdpc, ctrl, ordem
                            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0)
      / sum(w) OVER (PARTITION BY mun))) AS dec_loc
  FROM p WHERE rdpc IS NOT NULL
)
SELECT * FROM r
UNION ALL
SELECT *, NULL AS dec_nac, NULL AS dec_loc FROM p WHERE rdpc IS NULL
"))
cat(sprintf("  %.0f s\n", as.numeric(Sys.time() - t0, units = "secs")))

# ----------------------------------------------------------------- grupos
# Uma pessoa entra em VÁRIOS grupos ao mesmo tempo: quem tem deficiência visual
# e motora conta em 'pcd', em 'visual', em 'motora' e em 'multipla'. Por isso os
# grupos por tipo não somam o total, e não devem.
#
# Definição de pessoa com deficiência: a do IBGE, P0470 = 1, que é ter MUITA
# dificuldade ou NÃO CONSEGUIR DE MODO ALGUM em ao menos um dos cinco domínios
# (enxergar, ouvir, andar ou subir degraus, pegar objetos ou abrir e fechar
# recipientes, funções mentais). Conferido no microdado: P0470 = 1 coincide
# exatamente com ter código 1 ou 2 em algum dos cinco. Só existe a partir de 2
# anos de idade.
#
#   sem      P0470 = 2: o resto da população de 2 anos ou mais
#   leve     sem deficiência pelo critério, mas com ALGUMA dificuldade em ao
#            menos um domínio. É a fronteira do critério, e mostrar o grupo diz
#            se a linha de corte separa gente parecida ou gente diferente.
#   nenhuma  nenhuma dificuldade em domínio nenhum
#   autismo  diagnóstico de autismo por profissional de saúde (P1200). É
#            quesito à parte, e NÃO entra em P0470: uma pessoa autista sem
#            dificuldade funcional nos cinco domínios não é PCD pelo critério.
GRUPOS <- c(
  total    = "TRUE",
  pcd      = "pcd = 1",
  sem      = "pcd = 2",
  leve     = "pcd = 2 AND (tv = 3 OR ta = 3 OR tm = 3 OR th = 3 OR ti = 3)",
  nenhuma  = "pcd = 2 AND tv = 4 AND ta = 4 AND tm = 4 AND th = 4 AND ti = 4",
  visual   = "tv IN (1,2)",
  auditiva = "ta IN (1,2)",
  motora   = "tm IN (1,2)",
  maos     = "th IN (1,2)",
  mental   = "ti IN (1,2)",
  multipla = paste("(tv IN (1,2))::INT + (ta IN (1,2))::INT + (tm IN (1,2))::INT",
                   "+ (th IN (1,2))::INT + (ti IN (1,2))::INT >= 2"),
  autismo  = "aut = 1"
)
GRUPOS_AP <- c("total", "pcd", "sem")   # abaixo do município o resto é ruído

lista_grupos <- paste0(
  "list_filter([", paste(sprintf("CASE WHEN %s THEN '%s' END", GRUPOS, names(GRUPOS)),
                         collapse = ",\n  "), "], x -> x IS NOT NULL)")

# ------------------------------------------------------------- indicadores
# Cada indicador é um par (denominador, numerador) de condições sobre a pessoa,
# somando peso. Média é soma de w*x sobre soma de w. Tudo numa varredura só.
PCT <- list(
  # educação
  alfab        = c("idade >= 15 AND alf IN (1,2)", "alf = 1"),
  freq617      = c("idade BETWEEN 6 AND 17 AND freq IN (1,2,3)", "freq = 1"),
  e1_sem_instr = c("idade >= 25 AND instr BETWEEN 1 AND 7", "instr = 1"),
  e2_fund_inc  = c("idade >= 25 AND instr BETWEEN 1 AND 7", "instr = 2"),
  e3_fund      = c("idade >= 25 AND instr BETWEEN 1 AND 7", "instr IN (3,4)"),
  e4_medio     = c("idade >= 25 AND instr BETWEEN 1 AND 7", "instr IN (5,6)"),
  e5_superior  = c("idade >= 25 AND instr BETWEEN 1 AND 7", "instr = 7"),
  # trabalho
  particip     = c("idade >= 14", "forca = 1"),
  ocupacao     = c("idade >= 14", "ocup = 1"),
  desocup      = c("forca = 1", "forca = 1 AND ocup = 0"),
  carteira     = c("ocup = 1 AND cart IN (1,2)", "cart = 1"),
  previd       = c("ocup = 1 AND prev IN (0,1)", "prev = 1"),
  # rendimento
  sem_rend     = c("idade >= 14", "coalesce(rend, 0) = 0"),
  benef        = c("idade >= 14 AND benef IN (1,2)", "benef = 1"),
  pob_meio     = c("rdpc IS NOT NULL", glue("rdpc < {SM / 2}")),
  pob_quarto   = c("rdpc IS NOT NULL", glue("rdpc < {SM / 4}")),
  # domicílio
  internet     = c("internet IS NOT NULL", "internet = 1"),
  saneamento   = c("agua IS NOT NULL AND esgoto IS NOT NULL AND banh IS NOT NULL",
                   "agua = 1 AND esgoto IN (1,2,3) AND banh BETWEEN 1 AND 4"),
  sozinho      = c("morad > 0", "morad = 1"),
  responsavel  = c("cond IS NOT NULL", "cond = '01'"),
  # composição
  mulher       = c("sexo IN (1,2)", "sexo = 2"),
  pretos_pardos = c("raca BETWEEN 1 AND 5", "raca IN (2,4)"),
  r_branca     = c("raca BETWEEN 1 AND 5", "raca = 1"),
  r_preta      = c("raca BETWEEN 1 AND 5", "raca = 2"),
  r_amarela    = c("raca BETWEEN 1 AND 5", "raca = 3"),
  r_parda      = c("raca BETWEEN 1 AND 5", "raca = 4"),
  r_indigena   = c("raca BETWEEN 1 AND 5", "raca = 5"),
  id_0a14      = c("idade IS NOT NULL", "idade < 15"),
  id_15a64     = c("idade IS NOT NULL", "idade BETWEEN 15 AND 64"),
  id_65mais    = c("idade IS NOT NULL", "idade >= 65"),
  # prevalência. Calculada em todo grupo, e lida de dois jeitos: no grupo
  # 'total' é a prevalência na população; no grupo 'pcd', a composição das
  # pessoas com deficiência por tipo.
  p_pcd        = c("pcd IN (1,2)", "pcd = 1"),
  p_leve       = c("pcd IN (1,2)", "pcd = 2 AND (tv = 3 OR ta = 3 OR tm = 3 OR th = 3 OR ti = 3)"),
  p_multipla   = c("pcd IN (1,2)", GRUPOS[["multipla"]]),
  p_autismo    = c("aut IN (1,2)", "aut = 1")
)
TIPOS <- c(visual = "tv", auditiva = "ta", motora = "tm", maos = "th", mental = "ti")
for (t in names(TIPOS)) {
  v <- TIPOS[[t]]
  den <- glue("{v} BETWEEN 1 AND 4")
  PCT[[glue("p_{t}")]]    <- c(den, glue("{v} IN (1,2)"))
  PCT[[glue("p_{t}_g1")]] <- c(den, glue("{v} = 1"))   # não consegue de modo algum
  PCT[[glue("p_{t}_g2")]] <- c(den, glue("{v} = 2"))   # muita dificuldade
  PCT[[glue("p_{t}_g3")]] <- c(den, glue("{v} = 3"))   # alguma dificuldade
}
# décimos de renda: quanto do grupo está em cada décimo
for (k in 1:10) {
  PCT[[glue("dn{k}")]] <- c("dec_nac IS NOT NULL", glue("dec_nac = {k}"))
  PCT[[glue("dl{k}")]] <- c("dec_loc IS NOT NULL", glue("dec_loc = {k}"))
}
# prevalência por sexo e faixa de idade (o gráfico de idade)
FAIXAS <- list(c(2, 9), c(10, 19), c(20, 29), c(30, 39), c(40, 49),
               c(50, 59), c(60, 69), c(70, 79), c(80, 200))
for (k in seq_along(FAIXAS)) {
  f <- FAIXAS[[k]]
  for (s in c(h = 1, m = 2, t = 0)) {
    sx <- if (s == 0) "TRUE" else glue("sexo = {s}")
    nm <- names(c(h = 1, m = 2, t = 0))[c(1, 2, 0) == s]
    PCT[[glue("pi_{nm}{k}")]] <-
      c(glue("pcd IN (1,2) AND {sx} AND idade BETWEEN {f[1]} AND {f[2]}"), "pcd = 1")
  }
}

MEDIA <- list(
  idade_media = c("idade IS NOT NULL", "idade"),
  rend_medio  = c("rend > 0", "rend"),
  rtrab_medio = c("rtrab > 0", "rtrab"),
  rdpc_medio  = c("rdpc IS NOT NULL", "rdpc")
)
MONETARIOS <- c("rend_medio", "rtrab_medio", "rdpc_medio")

somas <- c(
  unlist(lapply(names(PCT), function(n) c(
    glue("sum(CASE WHEN {PCT[[n]][1]} THEN w ELSE 0 END) AS d__{n}"),
    glue("sum(CASE WHEN ({PCT[[n]][1]}) AND ({PCT[[n]][2]}) THEN w ELSE 0 END) AS n__{n}")))),
  unlist(lapply(names(MEDIA), function(n) c(
    glue("sum(CASE WHEN {MEDIA[[n]][1]} THEN w ELSE 0 END) AS d__{n}"),
    glue("sum(CASE WHEN {MEDIA[[n]][1]} THEN w * {MEDIA[[n]][2]} ELSE 0 END) AS n__{n}"))))
)

cat("agregando...\n")
t0 <- Sys.time()
d <- dbGetQuery(con, glue("
WITH g AS (
  SELECT *, unnest({lista_grupos}) AS grupo FROM base
)
SELECT
  CASE WHEN grouping(ap) = 0 THEN 'ap' WHEN grouping(mun) = 0 THEN 'mun'
       WHEN grouping(uf) = 0 THEN 'uf' ELSE 'br' END AS nivel,
  coalesce(ap, mun, uf, 0) AS cod,
  grupo,
  count(*) AS n,
  sum(w)   AS pop,
  {paste(somas, collapse = ',\n  ')}
FROM g
GROUP BY GROUPING SETS ((ap, grupo), (mun, grupo), (uf, grupo), (grupo))
")) |> as.data.table()
cat(sprintf("  %.0f s, %s linhas\n", as.numeric(Sys.time() - t0, units = "secs"), nrow(d)))

dbDisconnect(con, shutdown = TRUE)

# --------------------------------------------------------- razões finais
f_pct <- function(num, den) fifelse(den > 0, round(100 * num / den, 2), NA_real_)
res <- d[, .(nivel, cod = format(cod, scientific = FALSE, trim = TRUE), grupo,
             n, pop = round(pop))]
for (nm in names(PCT)) set(res, j = nm, value = f_pct(d[[paste0("n__", nm)]], d[[paste0("d__", nm)]]))
for (nm in names(MEDIA)) {
  v <- fifelse(d[[paste0("d__", nm)]] > 0, d[[paste0("n__", nm)]] / d[[paste0("d__", nm)]], NA_real_)
  if (nm %in% MONETARIOS) v <- round(v * FATOR_2026) else v <- round(v, 1)
  set(res, j = nm, value = v)
}
res <- res[nivel != "ap" | grupo %in% GRUPOS_AP]

# ---------------------------------------------- conferência contra o IBGE
# Publicado (Censo 2022, Pessoas com deficiência, 2025): 14,4 milhões de PCD,
# 7,3% da população de 2 anos ou mais; 2,4 milhões com diagnóstico de autismo,
# 1,2%. Se isto não bater, nada abaixo vale.
br <- res[nivel == "br" & grupo == "total"]
cat(sprintf("Brasil: PCD %.2f%%, autismo %.2f%%, pop %s\n",
            br$p_pcd, br$p_autismo, format(br$pop, big.mark = ".", decimal.mark = ",")))
stopifnot(abs(br$p_pcd - 7.3) < 0.1, abs(br$p_autismo - 1.2) < 0.1)
pcd_br <- res[nivel == "br" & grupo == "pcd"]$pop
cat(sprintf("        %s pessoas com deficiência\n", format(pcd_br, big.mark = ".", decimal.mark = ",")))

# ------------------------------------------------------------- nomes
ap_meta <- as.data.table(read_excel(LISTA_AP, sheet = "APONDs"))
ap_meta <- ap_meta[, .(cod = format(as.numeric(`Área de ponderação`), scientific = FALSE),
                       cod_mun = as.character(as.numeric(`Código do Município`)),
                       nome_mun = `Nome do Município`, nome = Nome)]
UF <- fread(text = "cod,sigla,nome
11,RO,Rondônia
12,AC,Acre
13,AM,Amazonas
14,RR,Roraima
15,PA,Pará
16,AP,Amapá
17,TO,Tocantins
21,MA,Maranhão
22,PI,Piauí
23,CE,Ceará
24,RN,Rio Grande do Norte
25,PB,Paraíba
26,PE,Pernambuco
27,AL,Alagoas
28,SE,Sergipe
29,BA,Bahia
31,MG,Minas Gerais
32,ES,Espírito Santo
33,RJ,Rio de Janeiro
35,SP,São Paulo
41,PR,Paraná
42,SC,Santa Catarina
43,RS,Rio Grande do Sul
50,MS,Mato Grosso do Sul
51,MT,Mato Grosso
52,GO,Goiás
53,DF,Distrito Federal", encoding = "UTF-8", colClasses = list(character = "cod"))

mun <- unique(ap_meta[, .(cod = cod_mun, nome = nome_mun)])
mun[, uf := UF$sigla[match(substr(cod, 1, 2), UF$cod)]]
setorder(mun, cod)
stopifnot(nrow(mun) == 5570)
ap <- ap_meta[, .(cod, cod_mun, nome)]
setorder(ap, cod)

f_grava <- function(x, arq) {
  fwrite(x, file.path(SAIDA, arq), sep = ",", dec = ".", na = "", quote = "auto")
}
f_grava(mun, "municipios.csv")
f_grava(UF, "ufs.csv")
f_grava(ap, "aps.csv")

# -------------------------------------------------------------- mapa
# O mapa não usa os décimos nem o detalhe por idade: esses ficam só nos JSON
# dos gráficos, e tirá-los aqui divide o tamanho dos CSVs por três.
so_graf <- grep("^(dn|dl|pi_)\\d*|^pi_|_g[123]$", names(res), value = TRUE)
col_mapa <- setdiff(names(res), c("nivel", "grupo", so_graf))
for (nv in c("ap", "mun", "uf")) {
  for (g in unique(res[nivel == nv]$grupo)) {
    x <- res[nivel == nv & grupo == g, ..col_mapa]
    setorder(x, cod)
    f_grava(x, glue("mapa_{nv}_{g}.csv"))
  }
}
cat("mapa: ", length(list.files(SAIDA, "^mapa_")), " arquivos, ",
    round(sum(file.size(list.files(SAIDA, "^mapa_", full.names = TRUE))) / 2^20, 1),
    " MB\n", sep = "")

# ----------------------------------------------------------- gráficos
# Um JSON por unidade, com todos os grupos. Colunar: a lista de colunas vai uma
# vez em indice.json e cada grupo é um vetor na mesma ordem, o que tira os
# nomes repetidos e deixa cada município com ~10 KB.
col_graf <- setdiff(names(res), c("nivel", "cod", "grupo"))
write_json(list(colunas = col_graf, grupos = names(GRUPOS)),
           file.path(SAIDA, "graf", "indice.json"), auto_unbox = TRUE)

uni <- res[nivel != "ap"]
unlink(list.files(file.path(SAIDA, "graf"), "^[0-9]+\\.json$", full.names = TRUE))
invisible(uni[, {
  g <- lapply(seq_len(.N), function(i) unname(unlist(.SD[i])))
  names(g) <- grupo
  writeLines(toJSON(g, na = "null", digits = NA),
             file.path(SAIDA, "graf", paste0(cod, ".json")))
  NULL
}, by = cod, .SDcols = col_graf])
cat("gráficos: ", length(list.files(file.path(SAIDA, "graf"))), " arquivos, ",
    round(sum(file.size(list.files(file.path(SAIDA, "graf"), full.names = TRUE))) / 2^20, 1),
    " MB\n", sep = "")
