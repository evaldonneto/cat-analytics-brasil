#!/bin/bash
# Roda o pipeline inteiro e copia o resultado para o site (site/data).
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
cd "$AQUI/scripts"
mkdir -p ../data/processed ../output/dash
python3 00_baixar.py "$@"
python3 01_susep_ses.py
python3 02_atlas_desastres.py
python3 03_clima_nasa_power.py
python3 04_consolidar.py
python3 05_colocacao.py
python3 06_atribuicao.py
cp ../output/dash/*.csv "$AQUI/../site/data/"
python3 -c "import json,datetime;json.dump({'atualizado':datetime.datetime.now(datetime.timezone.utc).isoformat()},open('$AQUI/../site/data/build.json','w'))"
echo "Pipeline concluído; dados copiados para site/data."
