# Pessoas com deficiência no Censo 2022

Mapa e gráficos sobre as pessoas com deficiência no Brasil, comparadas com o
resto da população: trabalho, renda, escolaridade, domicílio, por tipo de
deficiência. Por estado, município e área de ponderação, com busca de
município. Site estático (MapLibre GL + PMTiles + d3), publicado no GitHub
Pages.

## Estrutura

```
site/                     o que é publicado
  index.html              mapa (esquerda) e gráficos (direita)
  metodologia.html        definições, grupos e fórmulas
  data/
    mapa_{nivel}_{grupo}.csv   o que o mapa pinta, um arquivo por grupo
    graf/{codigo}.json         tudo de uma unidade, para os gráficos
                               (0 = Brasil, 2 dígitos = UF, 7 = município)
    municipios.csv ufs.csv aps.csv bbox_*.csv
  geo/                    malhas de 2022 em PMTiles (UF, município, área de ponderação)
  js/ css/ fonts/         código; d3, MapLibre e PMTiles ficam em js/vendor
scripts/
  01_extracao_pcd.R       microdados -> site/data
.github/workflows/pages.yml   publica site/ na raiz do Pages
```

## Publicar

1. Crie um repositório e suba esta pasta como raiz dele.
2. Em **Settings → Pages → Source**, escolha **GitHub Actions**.
3. Todo push na `main` publica `site/`.

Para ver localmente é preciso um servidor com suporte a `Range` (o PMTiles lê
o arquivo em pedaços). `python -m http.server` não serve; `npx http-server site`
serve.

## Refazer os dados

```
Rscript scripts/01_extracao_pcd.R
```

Roda da raiz desta pasta e leva uns 8 minutos. Precisa dos microdados de
**acesso controlado** do IBGE em parquet, no caminho de `PATH_MICRO` no topo do
script. Eles não vão para o repositório: o que se publica é só o resultado
agregado. Pacotes de R: duckdb, DBI, data.table, glue, readxl, jsonlite.

O script confere o resultado contra o publicado pelo IBGE (7,3% de pessoas com
deficiência, 1,2% com diagnóstico de autismo) e para se não bater.

## Fontes

Censo Demográfico 2022, IBGE, microdados da amostra (acesso controlado).
Malhas do [geobr](https://ipeagit.github.io/geobr/). Basemap do
[OpenFreeMap](https://openfreemap.org/) sobre
[OpenStreetMap](https://www.openstreetmap.org/copyright).
