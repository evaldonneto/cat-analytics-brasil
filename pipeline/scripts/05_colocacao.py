"""
Informações para colocação de resseguro / contrato cat, a partir de fontes públicas.

Gera em output/dash/:
 - cedente_resseguro.csv : por seguradora × ano × segmento — prêmio direto, prêmio ganho,
   sinistro ocorrido, custo de resseguro (prêmio cedido) e recuperação de resseguro (Ses_seguros, 2014+).
 - cedente_capital.csv   : por seguradora — PL ajustado, CMR (capital mínimo requerido) e índice de
   solvência no último mês disponível e em dezembro de cada ano (Ses_pl_margem); limite de retenção
   vigente por segmento (Ses_limite_ret).
 - perda_cat_cedente.csv : por seguradora × mês — sinistro direto dos segmentos patrimoniais e rurais
   (sem auto), mediana móvel dos 12 meses anteriores (linha de base atritional), excesso sobre a base,
   prêmio direto 12 meses e a UF com maior excesso no mês (SES_UF2).
 - macro_mes.csv         : ONI (El Niño / La Niña, NOAA), PTAX USD/BRL média mensal, IPCA e INCC 12 meses.

PROXY DE PERDA CAT — limitações (aparecem também no painel):
 - sinistro direto mensal inclui variação de provisão (IBNR, PSL); reforço de reserva aparece como "evento";
 - agregação é mensal, não por ocorrência: não respeita hours clause e soma eventos do mesmo mês;
 - é ground-up direto (antes de cessão), sem separar o que cada evento custou para cada contrato.
"""
import zipfile

import numpy as np
import pandas as pd
import requests

import config as C

DASH = C.OUT / "dash"
SEG_COD = {s: f"S{i+1}" for i, s in enumerate(C.SEGMENTOS_CAT)}
RAMO_SEG = {r: s for s, l in C.SEGMENTOS_CAT.items() for r in l}
SEG_PROXY = [s for s in C.SEGMENTOS_CAT if s != "Automóvel - Casco"]  # auto fora do proxy cat
JANELA_BASE = 12      # meses anteriores usados na mediana da linha de base


def rd(z, nome):
    with z.open(nome) as f:
        df = pd.read_csv(f, sep=";", encoding="latin1", dtype=str)
    df.columns = [c.strip() for c in df.columns]
    return df.apply(lambda s: s.str.strip())


def num(s):
    return pd.to_numeric(s.str.replace(",", ".", regex=False), errors="coerce").fillna(0)


def ipca_fator():
    r = requests.get(C.URL_BCB_IPCA + "&dataInicial=01/01/2000", timeout=60).json()
    s = pd.DataFrame(r)
    s["data"] = pd.to_datetime(s["data"], dayfirst=True)
    s["idx"] = (1 + s["valor"].astype(float) / 100).cumprod()
    base = s.loc[s["data"] == pd.Timestamp(C.DATA_BASE_IPCA + "-01"), "idx"].iloc[0]
    s["fator"] = base / s["idx"]
    s["mes"] = s["data"].dt.strftime("%Y-%m")
    return s.set_index("mes")["fator"]


def serie_bcb(cod, ini="01/01/2000"):
    r = requests.get(f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{cod}/dados?formato=json"
                     f"&dataInicial={ini}", timeout=60).json()
    s = pd.DataFrame(r)
    s["mes"] = pd.to_datetime(s["data"], dayfirst=True).dt.strftime("%Y-%m")
    return s.groupby("mes")["valor"].last().astype(float)


def main():
    z = zipfile.ZipFile(C.RAW / "susep" / "BaseCompleta.zip")
    fat = ipca_fator()
    ultimo_fat = fat.iloc[-1]

    def corrige(df, mescol, cols):
        f = df[mescol].map(fat).fillna(ultimo_fat)
        for c in cols:
            df[c] = df[c] * f
        return df

    # ------------------------------------------------ resseguro do cedente (Ses_seguros)
    s = rd(z, "Ses_seguros.csv")
    s = s[s["coramo"].isin(RAMO_SEG) & (s["damesano"] >= "201401")].copy()
    cols = ["premio_direto", "premio_ganho", "sinistro_ocorrido", "despesa_resseguros", "receita_resseguro"]
    for c in cols:
        s[c] = num(s[c])
    s["mes"] = s["damesano"].str[:4] + "-" + s["damesano"].str[4:6]
    s = corrige(s, "mes", cols)
    s["ano"] = s["damesano"].str[:4].astype(int)
    s["seg"] = s["coramo"].map(RAMO_SEG).map(SEG_COD)
    s["coenti"] = s["coenti"].str.zfill(5)
    r = s.groupby(["ano", "coenti", "seg"])[cols].sum().reset_index()
    r = r[(r[cols] != 0).any(axis=1)]
    r.columns = ["ano", "coenti", "seg", "premio", "premio_ganho", "sin_ocorrido", "custo_ress", "recup_ress"]
    r[r.columns[3:]] = r[r.columns[3:]].round(0).astype("int64")
    r.to_csv(DASH / "cedente_resseguro.csv", index=False)
    print("cedente_resseguro", r.shape)

    # ------------------------------------------------ capital e limite de retenção
    p = rd(z, "Ses_pl_margem.csv")
    p.columns = [c.lower() for c in p.columns]
    for c in ["plajustado", "novopla", "cmr", "pl"]:
        p[c] = num(p[c])
    p["coenti"] = p["coenti"].str.zfill(5)
    p["pla"] = np.where(p["novopla"] != 0, p["novopla"], p["plajustado"])
    p = p[(p["damesano"] >= "201812") & (p["cmr"] > 0)]
    ult = p["damesano"].max()
    cap = p[(p["damesano"] == ult) | p["damesano"].str.endswith("12")][["coenti", "damesano", "pla", "pl", "cmr"]]
    cap["mes"] = cap["damesano"].str[:4] + "-" + cap["damesano"].str[4:6]
    cap = cap.drop(columns="damesano")
    cap["solvencia"] = (cap["pla"] / cap["cmr"]).round(3)
    cap[["pla", "pl", "cmr"]] = cap[["pla", "pl", "cmr"]].round(0).astype("int64")

    lr = rd(z, "Ses_limite_ret.csv")
    lr = lr[lr["coramo"].isin(RAMO_SEG)].copy()
    lr["valor"] = num(lr["valor"])
    lr["coenti"] = lr["coenti"].str.zfill(5)
    lr = lr.sort_values("damesano").groupby(["coenti", "coramo"]).tail(1)
    lr = lr[lr["damesano"] >= "202501"]  # só limites vigentes (informados desde 2025)
    lr["seg"] = lr["coramo"].map(RAMO_SEG).map(SEG_COD)
    lim = lr.groupby(["coenti", "seg"]).agg(limite_ret=("valor", "max"), mes_limite=("damesano", "max")).reset_index()
    lim["mes_limite"] = lim["mes_limite"].str[:4] + "-" + lim["mes_limite"].str[4:6]
    lim["limite_ret"] = lim["limite_ret"].round(0).astype("int64")
    # capital (linhas tipo "cap") e limite (linhas tipo "lim") no mesmo arquivo, formato longo
    capl = cap.assign(tipo="cap", seg="")
    liml = lim.rename(columns={"mes_limite": "mes"}).assign(tipo="lim")
    out = pd.concat([capl, liml], ignore_index=True)[
        ["tipo", "coenti", "mes", "seg", "pla", "pl", "cmr", "solvencia", "limite_ret"]]
    out.to_csv(DASH / "cedente_capital.csv", index=False)
    print("cedente_capital", out.shape, "último mês capital", ult)

    # ------------------------------------------------ proxy de perda cat por cedente
    u = pd.read_parquet(C.PROC / "susep_cat_mensal.parquet")
    u = u[u["segmento"].isin(SEG_PROXY)].copy()
    u["mesk"] = u["ano"].astype(str) + "-" + u["mes"].astype(str).str.zfill(2)
    u = corrige(u, "mesk", ["sin_dir", "premio_dir"])
    # cia × mês (todas as UFs) e cia × UF × mês para achar a UF dominante do excesso
    cm = u.groupby(["coenti", "mesk"])[["sin_dir", "premio_dir"]].sum().reset_index().sort_values(["coenti", "mesk"])
    cum = u.groupby(["coenti", "UF", "mesk"])["sin_dir"].sum().reset_index().sort_values(["coenti", "UF", "mesk"])

    def completa(g, chave):
        meses = pd.period_range(g["mesk"].min(), g["mesk"].max(), freq="M").strftime("%Y-%m")
        return g.set_index("mesk").reindex(meses, fill_value=0).rename_axis("mesk").reset_index().assign(**chave)

    cm = pd.concat([completa(g.drop(columns="coenti"), {"coenti": k}) for k, g in cm.groupby("coenti")])
    cm["base"] = cm.groupby("coenti")["sin_dir"].transform(
        lambda x: x.shift(1).rolling(JANELA_BASE, min_periods=6).median())
    cm["premio12"] = cm.groupby("coenti")["premio_dir"].transform(lambda x: x.rolling(12, min_periods=12).sum())
    cm["excesso"] = (cm["sin_dir"] - cm["base"]).clip(lower=0)

    cum["base"] = cum.groupby(["coenti", "UF"])["sin_dir"].transform(
        lambda x: x.shift(1).rolling(JANELA_BASE, min_periods=6).median())
    cum["exc_uf"] = (cum["sin_dir"] - cum["base"]).clip(lower=0)
    top = cum.sort_values("exc_uf", ascending=False).drop_duplicates(["coenti", "mesk"])
    tot_exc = cum.groupby(["coenti", "mesk"])["exc_uf"].sum().rename("exc_tot")
    top = top.merge(tot_exc, on=["coenti", "mesk"])
    top["share_uf"] = np.where(top["exc_tot"] > 0, top["exc_uf"] / top["exc_tot"], np.nan)
    cm = cm.merge(top[["coenti", "mesk", "UF", "share_uf"]], on=["coenti", "mesk"], how="left")
    cm.loc[cm["excesso"] <= 0, ["UF", "share_uf"]] = [None, np.nan]

    cm = cm[cm["base"].notna() & cm["premio12"].notna() & (cm["premio12"] > 0)]
    o = cm.rename(columns={"mesk": "mes", "sin_dir": "sinistro"})[
        ["coenti", "mes", "sinistro", "base", "excesso", "premio12", "UF", "share_uf"]]
    for c in ["sinistro", "base", "excesso", "premio12"]:
        o[c] = o[c].round(0).astype("int64")
    o["share_uf"] = o["share_uf"].round(2)
    o.to_csv(DASH / "perda_cat_cedente.csv", index=False)
    print("perda_cat_cedente", o.shape)

    # ------------------------------------------------ macro
    oni_txt = requests.get("https://psl.noaa.gov/data/correlation/oni.data", timeout=60).text.splitlines()
    linhas = []
    for l in oni_txt[1:]:
        p_ = l.split()
        if len(p_) == 13 and p_[0].isdigit():
            for i, v in enumerate(p_[1:], 1):
                if float(v) > -99:
                    linhas.append((f"{p_[0]}-{i:02d}", float(v)))
    oni = pd.Series(dict(linhas), name="oni")
    ptax = serie_bcb(3698).rename("ptax")
    ipca = serie_bcb(433)
    incc = serie_bcb(192)
    acum12 = lambda s: ((1 + s / 100).rolling(12).apply(np.prod, raw=True) - 1).round(4)
    m = pd.concat([oni, ptax, acum12(ipca).rename("ipca12"), acum12(incc).rename("incc12")], axis=1)
    m = m[m.index >= "2005-01"].rename_axis("mes").reset_index()
    m.to_csv(DASH / "macro_mes.csv", index=False)
    print("macro", m.shape, m.tail(3).to_dict("records"))


if __name__ == "__main__":
    main()
