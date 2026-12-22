"""
Camada meteorológica: grade regular sobre o Brasil, série mensal NASA POWER (MERRA-2/CERES).
Variáveis: precipitação (mm/dia, média do mês), vento máx. a 10 m (m/s), Tmax e Tmin (°C).
Saída: data/processed/clima_grade_mensal.parquet + clima_pontos.parquet
"""
import json
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import geopandas as gpd
import numpy as np
import pandas as pd
import requests
from shapely.geometry import Point

import config as C

PARAMS = "PRECTOTCORR,WS10M_MAX,T2M_MAX,T2M_MIN"


def grade_brasil() -> gpd.GeoDataFrame:
    uf = gpd.read_file(C.RAW / "geo" / "uf.json")
    g = C.GRID_CLIMA_GRAUS
    lons = np.arange(-73.5, -34.0, g)
    lats = np.arange(-33.5, 5.5, g)
    pts = gpd.GeoDataFrame(
        [{"lon": round(x, 2), "lat": round(y, 2)} for x in lons for y in lats],
        geometry=[Point(x, y) for x in lons for y in lats], crs=4326)
    # mantém pontos a até ~0,5 grau do território e atribui a UF mais próxima
    uf_m = uf.to_crs(5880)
    pts_m = pts.to_crs(5880)
    j = gpd.sjoin_nearest(pts_m, uf_m[["uf", "geometry"]], max_distance=55_000,
                          distance_col="dist")
    j = j.drop_duplicates(subset=["lon", "lat"])
    return j[["lon", "lat", "uf"]].rename(columns={"uf": "UF"}).reset_index(drop=True)


def baixar_ponto(lon, lat, tentativas=4):
    url = (f"{C.URL_NASA_POWER}?parameters={PARAMS}&community=AG&longitude={lon}"
           f"&latitude={lat}&start={C.ANO_INICIO_CLIMA}&end={C.ANO_FIM_CLIMA}&format=JSON")
    for t in range(tentativas):
        try:
            r = requests.get(url, timeout=90)
            r.raise_for_status()
            par = r.json()["properties"]["parameter"]
            linhas = []
            for var, serie in par.items():
                for k, v in serie.items():
                    if k.endswith("13"):  # 13 = média anual, descartada
                        continue
                    linhas.append((lon, lat, int(k[:4]), int(k[4:]), var, v))
            return linhas
        except Exception as e:  # rede instável: espera e tenta de novo
            time.sleep(3 * (t + 1))
            erro = e
    print(f"falha no ponto {lon},{lat}: {erro}")
    return []


def main():
    pts = grade_brasil()
    pts.to_parquet(C.PROC / "clima_pontos.parquet")
    print(f"{len(pts)} pontos na grade")
    linhas = []
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = [ex.submit(baixar_ponto, r.lon, r.lat) for r in pts.itertuples()]
        for i, f in enumerate(as_completed(futs), 1):
            linhas += f.result()
            if i % 25 == 0:
                print(f"{i}/{len(futs)}", flush=True)
    df = pd.DataFrame(linhas, columns=["lon", "lat", "ano", "mes", "var", "valor"])
    df.loc[df["valor"] <= -999, "valor"] = np.nan  # fill value NASA
    df = df.pivot_table(index=["lon", "lat", "ano", "mes"], columns="var",
                        values="valor").reset_index()
    df = df.merge(pts, on=["lon", "lat"], how="left")
    df.to_parquet(C.PROC / "clima_grade_mensal.parquet")
    print("ok", df.shape)


if __name__ == "__main__":
    main()
