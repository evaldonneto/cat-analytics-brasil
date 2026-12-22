"""
Baixa as fontes brutas e prepara a malha geográfica.

  data/raw/susep/BaseCompleta.zip   SUSEP — Sistema de Estatísticas (SES)
  data/raw/atlas/atlas.csv          Atlas Digital de Desastres no Brasil (MIDR / S2iD)
  data/raw/geo/mun_uf.json          malha municipal (geodata-br, base IBGE) com a sigla da UF
  data/raw/geo/uf.json              UFs, dissolvidas da malha municipal
  data/raw/geo/mun_simpl.geojson    malha municipal simplificada para o mapa

A simplificação usa o mapshaper (npm i -g mapshaper). Um arquivo que já existe não é baixado de novo,
exceto a SUSEP, que muda todo mês (use --sem-susep para pular).
"""
import json
import subprocess
import sys

import requests

import config as C

UF_COD = {"11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO", "21": "MA",
          "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA",
          "31": "MG", "32": "ES", "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS", "50": "MS",
          "51": "MT", "52": "GO", "53": "DF"}


def baixar(url, destino, forcar=False):
    destino.parent.mkdir(parents=True, exist_ok=True)
    if destino.exists() and not forcar:
        print(f"já existe: {destino.name}")
        return
    print(f"baixando {url}")
    with requests.get(url, stream=True, timeout=600, headers={"User-Agent": "cat-analytics-pipeline"}) as r:
        r.raise_for_status()
        tmp = destino.with_suffix(destino.suffix + ".part")
        with open(tmp, "wb") as f:
            for bloco in r.iter_content(1 << 20):
                f.write(bloco)
        tmp.replace(destino)
    print(f"  {destino.stat().st_size / 1e6:.1f} MB")


def main():
    if "--sem-susep" not in sys.argv:
        baixar(C.URL_SUSEP_SES, C.RAW / "susep" / "BaseCompleta.zip", forcar=True)
    baixar(C.URL_ATLAS, C.RAW / "atlas" / "atlas.csv")

    geo = C.RAW / "geo"
    baixar(C.URL_MUN_GEOJSON, geo / "mun.json")
    if not (geo / "mun_uf.json").exists():
        d = json.load(open(geo / "mun.json", encoding="utf-8"))
        for f in d["features"]:
            f["properties"]["uf"] = UF_COD[f["properties"]["id"][:2]]
        json.dump(d, open(geo / "mun_uf.json", "w", encoding="utf-8"))
    ms = ["mapshaper"]
    if not (geo / "uf.json").exists():
        subprocess.run(ms + [str(geo / "mun_uf.json"), "-dissolve", "uf", "-o", "format=geojson", str(geo / "uf.json")], check=True)
    if not (geo / "mun_simpl.geojson").exists():
        subprocess.run(ms + [str(geo / "mun_uf.json"), "-simplify", "3%", "keep-shapes", "-o", "format=geojson",
                             "precision=0.0001", str(geo / "mun_simpl.geojson")], check=True)
    print("fontes prontas")


if __name__ == "__main__":
    main()
