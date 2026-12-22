"""
SUSEP — Sistema de Estatísticas (SES), tabela SES_UF2:
prêmio direto e sinistro direto por seguradora × ramo × UF × mês.
Filtra os ramos com exposição cat (config.SEGMENTOS_CAT) e grava base longa.

Observações de leitura:
- sin_dir = sinistro direto (ocorrido, inclui variação de provisões) — pode ser negativo em
  meses de reversão de reserva. NÃO há causa/perigo nesta base.
- Valores em R$ nominais. Corrigidos por IPCA em 04_consolidar.py.
"""
import zipfile

import pandas as pd

import config as C


def ler_csv_zip(z, nome, **kw):
    with z.open(nome) as f:
        return pd.read_csv(f, sep=";", encoding="latin1", **kw)


def main():
    z = zipfile.ZipFile(C.RAW / "susep" / "BaseCompleta.zip")
    ramo_seg = {r: s for s, lista in C.SEGMENTOS_CAT.items() for r in lista}

    cias = ler_csv_zip(z, "Ses_cias.csv", dtype=str)
    cias.columns = [c.lower() for c in cias.columns]
    cias = cias.apply(lambda s: s.str.strip())
    cias["coenti"] = cias["coenti"].str.zfill(5)

    ramos = ler_csv_zip(z, "Ses_ramos.csv", dtype=str).apply(lambda s: s.str.strip())

    pedacos = []
    with z.open("SES_UF2.csv") as f:  # leitura em blocos: arquivo tem ~10 milhões de linhas
        for ch in pd.read_csv(f, sep=";", encoding="latin1", dtype=str, chunksize=2_000_000):
            ch = ch[ch["ramos"].isin(ramo_seg.keys())]
            pedacos.append(ch)
    df = pd.concat(pedacos, ignore_index=True)

    for c in ["premio_dir", "premio_ret", "sin_dir", "prem_ret_liq", "salvados", "recuperacao"]:
        df[c] = pd.to_numeric(df[c].str.replace(".", "", regex=False)
                              .str.replace(",", ".", regex=False), errors="coerce").fillna(0)
    df["ano"] = df["damesano"].str[:4].astype(int)
    df["mes"] = df["damesano"].str[4:6].astype(int)
    df = df[df["ano"] >= C.ANO_INICIO_SUSEP]
    df["coenti"] = df["coenti"].str.zfill(5)
    df["segmento"] = df["ramos"].map(ramo_seg)
    df["UF"] = df["UF"].str.strip().str.upper()

    df = df.merge(cias[["coenti", "noenti", "nogrupo"]], on="coenti", how="left")
    df = df.merge(ramos.rename(columns={"coramo": "ramos", "noramo": "nome_ramo"}),
                  on="ramos", how="left")
    df["seguradora"] = df["noenti"].fillna("Cód. " + df["coenti"])
    df["grupo"] = df["nogrupo"].replace("", pd.NA).fillna(df["seguradora"])

    # checagens de qualidade — impressas no log e gravadas no xlsx
    qa = {
        "linhas_filtradas": len(df),
        "ufs_distintas": sorted(df["UF"].unique().tolist()),
        "seguradoras_sem_nome": int(df["noenti"].isna().sum()),
        "meses_com_sinistro_negativo": int((df["sin_dir"] < 0).sum()),
        "periodo": f"{df['damesano'].min()} a {df['damesano'].max()}",
    }
    print(qa)

    cols = ["ano", "mes", "UF", "coenti", "seguradora", "grupo", "ramos", "nome_ramo",
            "segmento", "premio_dir", "sin_dir", "premio_ret", "prem_ret_liq"]
    df[cols].to_parquet(C.PROC / "susep_cat_mensal.parquet")
    pd.Series(qa).astype(str).to_frame("valor").to_csv(C.PROC / "qa_susep.csv")
    # totais de controle por ano para conferência com a origem
    df.groupby("ano")[["premio_dir", "sin_dir"]].sum().to_csv(C.PROC / "controle_susep_ano.csv")


if __name__ == "__main__":
    main()
