# Pipeline Cat Analytics Brasil

Parâmetros (datas, URLs, ramos por segmento, mapeamento COBRADE → perigo) ficam em `config.py`.

## Pré-requisitos
- Python 3.11+ com `pandas`, `pyarrow`, `geopandas`, `requests` e `openpyxl`
- `mapshaper` (npm) para simplificar a malha municipal

## Ordem de execução
1. Baixe as fontes em `data/raw/`:
   - SUSEP: `susep/BaseCompleta.zip`
   - Atlas de Desastres: `atlas/atlas.csv`
   - Malha municipal: `geo/mun.json`. Gere `mun_uf.json` com a sigla da UF e simplifique para `mun_simpl.geojson` com `mapshaper -simplify 3% keep-shapes`.
   
   As URLs de cada fonte estão em `config.py`.
2. `python 01_susep_ses.py`: prêmio e sinistro diretos por seguradora × ramo × UF × mês, apenas os ramos com exposição cat.
3. `python 02_atlas_desastres.py`: registros S2iD classificados por perigo.
4. `python 03_clima_nasa_power.py`: grade de 1,5° no Brasil, série mensal do NASA POWER. Leva cerca de 5 minutos.
5. `python 04_consolidar.py`: correção pelo IPCA, anomalias climáticas, a planilha `output/cat_analytics_brasil.xlsx` e os CSVs do dashboard em `output/dash/`.

6. `python 05_colocacao.py`: dados de colocação (cessão, recuperação, solvência, limite de retenção), a perda mensal estimada por seguradora (excesso sobre a mediana de 12 meses) e a série macro (ONI, PTAX, IPCA, INCC).
7. `python 06_atribuicao.py`: divide o sinistro de cada UF, segmento e mês em atritional e perda acima do normal, atribuída aos perigos com desastre relevante no S2iD (mês e anterior). Gera também os registros S2iD com prejuízo e a lista de ramos escolhidos. Os critérios (`CHOQUE_MIN`, `PREJ_MIN_EVENTO`) ficam no topo do script.

## Atualização
- SUSEP: mensal.
- Atlas: anual.
- Clima: anual.

Depois de rodar o pipeline, suba os CSVs de `output/dash/` como nova versão das fontes do dashboard.

## Próximas fontes
- **PSR/MAPA** (seguro rural por apólice, com causa do sinistro e município): coloque o CSV em `data/raw/psr/`. Ele permite cruzar seguradora × perigo × município no rural.
- **INMET** (estações automáticas): rajada e precipitação horária, para identificar eventos de vendaval e granizo.
- **Base interna de sinistros**: entra no mesmo esquema, com seguradora, UF/município, data de ocorrência e causa.
