"""
Atribuição das perdas de seguro (SUSEP) a perigos (S2iD) e bases de comparação.

Para cada UF × segmento × mês, no agregado de mercado (SES_UF2, R$ dez/2025):
  base      = mediana do sinistro direto nos 12 meses anteriores (mínimo de 6, nunca negativa)
  excesso   = max(sinistro − base, 0)
  atritional= sinistro − excesso
Cada seguradora herda a composição (atritional e excesso por perigo) do mercado na mesma célula.
O excesso é repartido entre os grupos de perigo com registro de desastre no S2iD na mesma UF
no mês ou no mês anterior (o aviso de sinistro atrasa em relação ao evento), proporcionalmente
ao prejuízo reportado (ou ao número de registros, quando o prejuízo é zero). Só conta como
choque o mês ao menos CHOQUE_MIN acima da base, e só explica a perda um evento cuja UF somou ao menos
PREJ_MIN_EVENTO de prejuízo reportado; o choque sem evento relevante fica em G8. Só vale até 2024, último ano do Atlas.

Saídas em output/dash/:
  atrib_seg_uf_ano.csv : ano, UF, seg, grupo, valor     (grupo AT = atritional; G1..G8 = excesso)
  atrib_mes.csv        : mes, UF, seg, grupo, valor     (só G1..G8; o atritional mensal vai em AT)
  atrib_cia_ano.csv    : ano, coenti, seg, grupo, valor
  desastres_registros.csv : registros S2iD com prejuízo > 0 (para a distribuição por perigo)
  ramos.csv            : ramos SUSEP escolhidos, nome oficial e segmento
  grupos_perigo.csv    : grupos de perigo e os perigos S2iD de cada um
"""
import zipfile

import numpy as np
import pandas as pd
import requests

import config as C

DASH = C.OUT / "dash"
SEG_COD = {s: f"S{i+1}" for i, s in enumerate(C.SEGMENTOS_CAT)}
ANO_INI, ANO_FIM = 2006, 2024
# critérios para o excesso contar como choque e ser atribuído a um evento
CHOQUE_MIN = 0.5          # excesso só conta se o mês ficar ao menos 50% acima da base
PREJ_MIN_EVENTO = 20e6    # evento só explica perda se a UF somar ao menos R$ 20 mi de prejuízo reportado (mês e anterior)

# grupos de perigo usados no painel (ordem fixa = ordem das cores)
GRUPOS = {
    "G1": ("Seca e estiagem", ["Seca / Estiagem"]),
    "G2": ("Granizo", ["Granizo"]),
    "G3": ("Vendaval, ciclone e tornado", ["Vendaval / Ciclone", "Tornado"]),
    "G4": ("Chuva, inundação e alagamento", ["Inundação", "Enxurrada", "Alagamento", "Chuvas Intensas"]),
    "G5": ("Movimento de massa", ["Movimento de Massa"]),
    "G6": ("Geada e onda de frio", ["Onda de Frio / Geada"]),
    "G7": ("Outros perigos naturais", ["Incêndio Florestal", "Onda de Calor", "Erosão", "Sismo"]),
    "G8": ("Choque sem evento relevante", []),
}
PERIGO_GRUPO = {p: g for g, (_, ps) in GRUPOS.items() for p in ps}


def ipca_fator():
    r = requests.get(C.URL_BCB_IPCA + "&dataInicial=01/01/2000", timeout=60).json()
    s = pd.DataFrame(r)
    s["data"] = pd.to_datetime(s["data"], dayfirst=True)
    s["idx"] = (1 + s["valor"].astype(float) / 100).cumprod()
    base = s.loc[s["data"] == pd.Timestamp(C.DATA_BASE_IPCA + "-01"), "idx"].iloc[0]
    s["mes"] = s["data"].dt.strftime("%Y-%m")
    return (base / s["idx"]).set_axis(s["mes"])


def mes_anterior(m: pd.Series) -> pd.Series:
    return (pd.PeriodIndex(m, freq="M") - 1).strftime("%Y-%m")


def main():
    # ------------------------------------------------ pesos de perigo por UF × mês (S2iD)
    a = pd.read_parquet(C.PROC / "atlas_eventos.parquet")
    a["grupo"] = a["perigo"].map(PERIGO_GRUPO)
    a["mes"] = a["data"].dt.strftime("%Y-%m")
    a["prej"] = a["prejuizo_reportado"]
    w = a.groupby(["UF", "mes", "grupo"]).agg(prej=("prej", "sum"), reg=("protocolo", "size")).reset_index()
    # o evento do mês m explica sinistro avisado em m e em m+1
    w2 = w.copy()
    w2["mes"] = (pd.PeriodIndex(w2["mes"], freq="M") + 1).strftime("%Y-%m")
    w = pd.concat([w, w2]).groupby(["UF", "mes", "grupo"])[["prej", "reg"]].sum().reset_index()
    tot = w.groupby(["UF", "mes"])[["prej", "reg"]].transform("sum")
    w["peso"] = np.where(tot["prej"] > 0, w["prej"] / tot["prej"].replace(0, np.nan), w["reg"] / tot["reg"])
    w = w[tot["prej"] >= PREJ_MIN_EVENTO][["UF", "mes", "grupo", "peso"]]

    # ------------------------------------------------ excesso no mercado por UF × segmento × mês
    # A linha de base é calculada no agregado de mercado (soma das seguradoras) da UF e segmento:
    # na série de uma seguradora isolada, reservas e reversões de grandes riscos distorcem a mediana.
    fat = ipca_fator()
    u = pd.read_parquet(C.PROC / "susep_cat_mensal.parquet")
    u["seg"] = u["segmento"].map(SEG_COD)
    u["mes"] = u["ano"].astype(str) + "-" + u["mes"].astype(str).str.zfill(2)
    u["sin"] = u["sin_dir"] * u["mes"].map(fat).fillna(fat.iloc[-1])
    cia = u.groupby(["coenti", "UF", "seg", "mes"])["sin"].sum().reset_index()
    m = cia.groupby(["UF", "seg", "mes"])["sin"].sum()
    meses = pd.period_range("2005-01", u["mes"].max(), freq="M").strftime("%Y-%m")
    chaves = m.reset_index()[["UF", "seg"]].drop_duplicates()
    idx = pd.MultiIndex.from_frame(chaves.merge(pd.DataFrame({"mes": meses}), how="cross"))
    m = m.reindex(idx, fill_value=0).reset_index()
    m["base"] = m.groupby(["UF", "seg"])["sin"].transform(
        lambda x: x.shift(1).rolling(12, min_periods=6).median()).clip(lower=0)
    m["ano"] = m["mes"].str[:4].astype(int)
    m = m[m["base"].notna() & (m["ano"] >= ANO_INI) & (m["ano"] <= ANO_FIM)]
    m["exc"] = np.where(m["sin"] > 0, (m["sin"] - m["base"]).clip(lower=0), 0)
    m.loc[m["exc"] < CHOQUE_MIN * m["base"], "exc"] = 0   # variação normal do mês fica no atritional
    print("células UF×seg×mês", len(m))

    # repartição do excesso por grupo de perigo, como fração do sinistro da célula
    e = m[m["exc"] > 0][["UF", "seg", "mes", "sin", "exc"]].merge(w, on=["UF", "mes"], how="left")
    e["grupo"] = e["grupo"].fillna("G8")
    e["peso"] = e["peso"].fillna(1.0)
    e["fr"] = e["exc"] * e["peso"] / e["sin"]
    at = m[["UF", "seg", "mes", "sin", "exc"]].copy()
    at["fr"] = np.where(at["sin"] > 0, (at["sin"] - at["exc"]) / at["sin"].where(at["sin"] > 0, 1), 1.0)
    at["grupo"] = "AT"
    fr = pd.concat([e[["UF", "seg", "mes", "grupo", "fr"]], at[["UF", "seg", "mes", "grupo", "fr"]]])

    # cada seguradora herda a composição do mercado na mesma UF, segmento e mês
    cia = cia[cia["mes"].str[:4].astype(int).between(ANO_INI, ANO_FIM)]
    tudo = cia.merge(fr, on=["UF", "seg", "mes"], how="inner")
    tudo["valor"] = tudo["sin"] * tudo["fr"]
    tudo["ano"] = tudo["mes"].str[:4].astype(int)
    base_sin = cia.merge(m[["UF", "seg", "mes"]], on=["UF", "seg", "mes"])["sin"].sum()

    # conferência: atritional + excesso repartido = sinistro
    dif = abs(tudo["valor"].sum() - base_sin) / base_sin
    print(f"conciliação sinistro: diferença relativa {dif:.2e}")
    assert dif < 1e-6

    def grava(df, chaves, nome):
        g = df.groupby(chaves)["valor"].sum().reset_index()
        g = g[g["valor"].round(0) != 0]
        g["valor"] = g["valor"].round(0).astype("int64")
        g.to_csv(DASH / nome, index=False)
        print(nome, g.shape, f"{(DASH / nome).stat().st_size/1e6:.2f} MB")

    grava(tudo, ["ano", "UF", "seg", "grupo"], "atrib_seg_uf_ano.csv")
    grava(tudo, ["mes", "UF", "seg", "grupo"], "atrib_mes.csv")
    grava(tudo, ["ano", "coenti", "seg", "grupo"], "atrib_cia_ano.csv")

    # ------------------------------------------------ registros S2iD para distribuição por perigo
    fa = a["mes"].map(fat).fillna(fat.iloc[-1])
    r = a.assign(prej_real=a["prej"] * fa)
    r = r[(r["prej_real"] > 0) & (r["ano"] >= 1995)]
    r = r[["ano", "UF", "cod_ibge", "perigo", "prej_real"]]
    r["prej_real"] = r["prej_real"].round(0).astype("int64")
    r.to_csv(DASH / "desastres_registros.csv", index=False)
    print("desastres_registros", r.shape)

    # ------------------------------------------------ ramos escolhidos e grupos de perigo
    z = zipfile.ZipFile(C.RAW / "susep" / "BaseCompleta.zip")
    with z.open("Ses_ramos.csv") as f:
        ramos = pd.read_csv(f, sep=";", encoding="latin1", dtype=str).apply(lambda s: s.str.strip())
    linhas = [{"coramo": c, "seg": SEG_COD[s], "segmento": s} for s, l in C.SEGMENTOS_CAT.items() for c in l]
    rm = pd.DataFrame(linhas).merge(ramos.rename(columns={"noramo": "nome_ramo"}), on="coramo", how="left")
    sus = pd.read_parquet(C.PROC / "susep_cat_mensal.parquet")
    p24 = sus[sus["ano"] == 2024].groupby("ramos")["premio_dir"].sum()
    rm["premio_2024"] = rm["coramo"].map(p24).fillna(0).round(0).astype("int64")
    rm.to_csv(DASH / "ramos.csv", index=False)
    print(rm.to_string())

    gp = pd.DataFrame([{"grupo": g, "nome": n, "perigos": ", ".join(ps) if ps else "—"} for g, (n, ps) in GRUPOS.items()])
    gp = pd.concat([gp, pd.DataFrame([{"grupo": "AT", "nome": "Atritional (sinistro do dia a dia)", "perigos": "—"}])])
    gp.to_csv(DASH / "grupos_perigo.csv", index=False)


if __name__ == "__main__":
    main()
