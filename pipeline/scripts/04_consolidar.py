"""
Consolida SUSEP + Atlas + clima numa base única:
 - corrige valores monetários pelo IPCA (BCB SGS 433) para R$ de config.DATA_BASE_IPCA
 - calcula anomalias climáticas por UF e mês (z-score contra a climatologia 2001–2025)
 - grava a planilha output/cat_analytics_brasil.xlsx
 - grava os arquivos do dashboard em output/dash/ (CSV enxutos + geometria em SVG path)
"""
import json

import geopandas as gpd
import numpy as np
import pandas as pd
import requests

import config as C

DASH = C.OUT / "dash"
DASH.mkdir(parents=True, exist_ok=True)

SEG_COD = {s: f"S{i+1}" for i, s in enumerate(C.SEGMENTOS_CAT)}


# ------------------------------------------------------------------ IPCA
def fator_ipca() -> pd.DataFrame:
    """Fator mensal que leva R$ do mês para R$ de DATA_BASE_IPCA."""
    r = requests.get(C.URL_BCB_IPCA + "&dataInicial=01/01/1995", timeout=60)
    r.raise_for_status()
    s = pd.DataFrame(r.json())
    s["data"] = pd.to_datetime(s["data"], dayfirst=True)
    s["v"] = s["valor"].astype(float) / 100
    s["indice"] = (1 + s["v"]).cumprod()
    base = s.loc[s["data"] == pd.Timestamp(C.DATA_BASE_IPCA + "-01"), "indice"].iloc[0]
    s["fator"] = base / s["indice"]
    s["ano"], s["mes"] = s["data"].dt.year, s["data"].dt.month
    # meses após a última divulgação ficam com fator do último mês conhecido
    return s[["ano", "mes", "fator"]]


def aplica_fator(df, fat, cols):
    df = df.merge(fat, on=["ano", "mes"], how="left")
    df["fator"] = df["fator"].fillna(fat["fator"].iloc[-1])
    for c in cols:
        df[c + "_real"] = df[c] * df["fator"]
    return df.drop(columns="fator")


# ------------------------------------------------------------------ geometria
def geometria():
    """Municípios e UFs projetados (SIRGAS 2000 / Brazil Polyconic) como SVG path,
    num viewBox 0 0 1000 H, para o dashboard desenhar sem biblioteca de mapas."""
    mun = gpd.read_file(C.RAW / "geo" / "mun_simpl.geojson").set_crs(4326, allow_override=True)
    # alguns polígonos saem vazios da simplificação do mapshaper: usa o original simplificado
    vazios = mun.geometry.is_empty
    if vazios.any():
        orig = gpd.read_file(C.RAW / "geo" / "mun_uf.json").set_index("id").geometry
        mun.loc[vazios, "geometry"] = [orig[i].buffer(0).simplify(0.01) for i in mun.loc[vazios, "id"]]
    mun = mun.to_crs(5880)
    uf = mun.dissolve("uf").reset_index()
    # enquadramento pelo continente (Fernando de Noronha fica fora do quadro)
    minx, miny, maxx, maxy = mun[mun["id"] != "2605459"].total_bounds
    k = 1000 / (maxx - minx)
    H = round((maxy - miny) * k)

    def path(geom):
        polys = [geom] if geom.geom_type == "Polygon" else list(geom.geoms)
        partes = []
        for p in polys:
            for anel in [p.exterior, *p.interiors]:
                xy = np.asarray(anel.coords)
                px = np.round((xy[:, 0] - minx) * k, 1)
                py = np.round((maxy - xy[:, 1]) * k, 1)
                pts = [f"{a:g},{b:g}" for a, b in zip(px, py)]
                # remove pontos repetidos após arredondamento
                pts = [p for i, p in enumerate(pts) if i == 0 or p != pts[i - 1]]
                if len(pts) >= 3 or (len(pts) >= 1 and not partes):
                    partes.append("M" + "L".join(pts) + "Z")
        return "".join(partes)

    # Noronha: desenhada como ponto na margem direita do quadro
    mun.loc[mun["id"] == "2605459", "geometry"] = mun.loc[mun["id"] == "2605459", "geometry"].translate(
        xoff=-(mun.loc[mun["id"] == "2605459"].total_bounds[0] - maxx) - 20_000)
    gm = pd.DataFrame({"cod_ibge": mun["id"].astype(int), "municipio": mun["name"],
                       "UF": mun["uf"], "d": mun.geometry.map(path)})
    gu = pd.DataFrame({"UF": uf["uf"], "d": uf.geometry.map(path)})
    return gm, gu, H


# ------------------------------------------------------------------ clima
def clima_uf(cl):
    cl = cl.copy()
    dias = pd.to_datetime(dict(year=cl.ano, month=cl.mes, day=1)).dt.days_in_month
    cl["precip_mm"] = cl["PRECTOTCORR"] * dias
    g = cl.groupby(["UF", "ano", "mes"]).agg(
        precip_mm=("precip_mm", "mean"), vento_max=("WS10M_MAX", "max"),
        tmax=("T2M_MAX", "max"), tmin=("T2M_MIN", "min")).reset_index()
    for v in ["precip_mm", "vento_max", "tmax", "tmin"]:
        clim = g.groupby(["UF", "mes"])[v].agg(["mean", "std"]).reset_index()
        g = g.merge(clim, on=["UF", "mes"])
        g[f"z_{v}"] = ((g[v] - g["mean"]) / g["std"]).round(2)
        g = g.drop(columns=["mean", "std"])
    return g


def main():
    fat = fator_ipca()
    sus = pd.read_parquet(C.PROC / "susep_cat_mensal.parquet")
    atl = pd.read_parquet(C.PROC / "atlas_eventos.parquet")
    cl = pd.read_parquet(C.PROC / "clima_grade_mensal.parquet")

    sus = aplica_fator(sus, fat, ["premio_dir", "sin_dir"])
    atl = atl[atl["ano"] >= 1995].pipe(aplica_fator, fat,
                                         ["prejuizo_reportado", "prej_agricultura"])
    clu = clima_uf(cl)

    # ---------- agregações
    sus_ano = (sus.groupby(["ano", "UF", "segmento", "coenti", "seguradora"])
               [["premio_dir", "sin_dir", "premio_dir_real", "sin_dir_real"]].sum().reset_index())
    sus_ano = sus_ano[(sus_ano.premio_dir != 0) | (sus_ano.sin_dir != 0)]
    sus_mes = (sus.groupby(["ano", "mes", "UF", "segmento"])
               [["premio_dir_real", "sin_dir_real"]].sum().reset_index())
    atl_mun = (atl.groupby(["cod_ibge", "municipio", "UF", "perigo", "ano"])
               .agg(registros=("protocolo", "size"), prejuizo_real=("prejuizo_reportado_real", "sum"),
                    mortos=("mortos", "sum"),
                    desab_desal=("desabrigados", "sum"),
                    moradias_afetadas=("moradias_danificadas", "sum")).reset_index())
    atl_mun["desab_desal"] += atl.groupby(["cod_ibge", "municipio", "UF", "perigo", "ano"])[
        "desalojados"].sum().values
    atl_mes = (atl.groupby(["UF", "perigo", "ano", "mes"])
               .agg(registros=("protocolo", "size"), municipios=("cod_ibge", "nunique"),
                    prejuizo_real=("prejuizo_reportado_real", "sum"),
                    mortos=("mortos", "sum")).reset_index())

    # ---------- planilha
    with pd.ExcelWriter(C.OUT / "cat_analytics_brasil.xlsx", engine="openpyxl") as xw:
        notas = pd.DataFrame({"Item": [
            "Fonte seguros", "Fonte desastres", "Fonte clima", "Correção monetária",
            "Sinistro direto", "Prejuízo reportado", "Perigo", "Limitação"], "Descrição": [
            "SUSEP — SES, tabela SES_UF2 (prêmio e sinistro diretos por seguradora × ramo × UF × mês), "
            f"ramos com exposição cat; {sus.ano.min()}–{sus.ano.max()} (último ano parcial).",
            "Atlas Digital de Desastres no Brasil (MIDR/S2iD) 1991–2024, registros por município. "
            "Valores monetários só a partir de 1995.",
            "NASA POWER (MERRA-2) mensal, grade de 1,5°, agregada por UF; anomalias z contra a "
            "climatologia do próprio mês 2001–2025.",
            f"IPCA (BCB SGS 433) — colunas *_real em R$ de {C.DATA_BASE_IPCA}.",
            "Sinistro direto SUSEP inclui variação de provisões; pode ser negativo em meses de reversão. "
            "Não tem causa/perigo.",
            "Danos materiais + prejuízos econômicos públicos e privados declarados pelo município no "
            "S2iD. Não é perda segurada.",
            "COBRADE agrupado em perigos de cat modeling (ver config.perigo_cobrade).",
            "Seguro e desastre só se cruzam por UF e mês; atribuição de sinistro a perigo é indicativa.",
        ]})
        notas.to_excel(xw, "Notas", index=False)
        sus_ano.to_excel(xw, "SUSEP_UF_seguradora_ano", index=False)
        sus_mes.to_excel(xw, "SUSEP_UF_segmento_mes", index=False)
        atl_mun.to_excel(xw, "Desastres_municipio_ano", index=False)
        atl_mes.to_excel(xw, "Desastres_UF_mes", index=False)
        clu.to_excel(xw, "Clima_UF_mes", index=False)
        top = atl.nlargest(500, "prejuizo_reportado_real")[
            ["data", "municipio", "UF", "perigo", "cobrade", "status", "mortos", "desabrigados",
             "desalojados", "prejuizo_reportado", "prejuizo_reportado_real", "protocolo"]]
        top.to_excel(xw, "Top500_registros", index=False)
        pd.read_csv(C.PROC / "controle_susep_ano.csv").to_excel(xw, "Controle_SUSEP", index=False)

    # ---------- arquivos do dashboard (enxutos)
    cias = sus_ano.groupby(["coenti", "seguradora"]).premio_dir_real.sum().reset_index()
    cias = cias.sort_values("premio_dir_real", ascending=False)
    cias[["coenti", "seguradora"]].to_csv(DASH / "seguradoras.csv", index=False)
    pd.DataFrame({"seg": list(SEG_COD.values()), "segmento": list(SEG_COD.keys())}).to_csv(
        DASH / "segmentos.csv", index=False)

    d1 = sus_ano.assign(seg=sus_ano.segmento.map(SEG_COD))[
        ["ano", "UF", "seg", "coenti", "premio_dir_real", "sin_dir_real"]]
    d1 = d1.rename(columns={"premio_dir_real": "premio", "sin_dir_real": "sinistro"})
    d1[["premio", "sinistro"]] = d1[["premio", "sinistro"]].round(0).astype("int64")
    d1.to_csv(DASH / "susep_ano.csv", index=False)

    d2 = sus_mes.assign(seg=sus_mes.segmento.map(SEG_COD),
                        mes=sus_mes.ano.astype(str) + "-" + sus_mes.mes.astype(str).str.zfill(2))
    d2 = d2.rename(columns={"premio_dir_real": "premio", "sin_dir_real": "sinistro"})[
        ["mes", "UF", "seg", "premio", "sinistro"]]
    d2[["premio", "sinistro"]] = d2[["premio", "sinistro"]].round(0).astype("int64")
    d2.to_csv(DASH / "susep_mes.csv", index=False)

    d3 = atl_mun[["cod_ibge", "UF", "perigo", "ano", "registros", "prejuizo_real", "mortos",
                  "desab_desal"]].copy()
    d3["prejuizo_real"] = d3["prejuizo_real"].round(0).astype("int64")
    d3.to_csv(DASH / "desastres_mun_ano.csv", index=False)

    d4 = atl_mes.assign(mes=atl_mes.ano.astype(str) + "-" + atl_mes.mes.astype(str).str.zfill(2))[
        ["mes", "UF", "perigo", "registros", "municipios", "prejuizo_real", "mortos"]]
    d4["prejuizo_real"] = d4["prejuizo_real"].round(0).astype("int64")
    d4.to_csv(DASH / "desastres_uf_mes.csv", index=False)

    d5 = clu.assign(mes=clu.ano.astype(str) + "-" + clu.mes.astype(str).str.zfill(2))[
        ["mes", "UF", "precip_mm", "z_precip_mm", "vento_max", "z_vento_max", "tmax", "tmin",
         "z_tmin"]].round(2)
    d5.to_csv(DASH / "clima_uf_mes.csv", index=False)

    gm, gu, H = geometria()
    gm.to_csv(DASH / "geo_municipios.csv", index=False)
    gu.to_csv(DASH / "geo_uf.csv", index=False)
    json.dump({"altura_viewbox": H}, open(DASH / "geo_meta.json", "w"))

    for f in sorted(DASH.iterdir()):
        print(f"{f.name:28s} {f.stat().st_size/1e6:6.2f} MB")


if __name__ == "__main__":
    main()
