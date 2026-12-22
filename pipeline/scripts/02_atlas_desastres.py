"""
Atlas Digital de Desastres no Brasil (MIDR / S2iD), 1991–2025: registros por município.
Classifica cada registro num perigo (config.perigo_cobrade) e calcula prejuízo reportado.

Prejuízo reportado = danos materiais (DM_total) + prejuízos econômicos públicos e privados
(PE_PLePR). É o valor declarado pelo município no FIDE/S2iD — não é perda segurada nem
perda econômica auditada. Usar como indicador de severidade relativa.
"""
import pandas as pd

import config as C


def main():
    a = pd.read_csv(C.RAW / "atlas" / "atlas.csv", sep=";", encoding="latin1",
                    low_memory=False, on_bad_lines="skip")
    n0 = len(a)
    a["perigo"] = a["Cod_Cobrade"].map(C.perigo_cobrade)
    fora = a["perigo"].isna().sum()
    a = a[a["perigo"].notna()].copy()

    a["data"] = pd.to_datetime(a["Data_Evento"], dayfirst=True, errors="coerce")
    sem_data = a["data"].isna().sum()
    a = a[a["data"].notna()]
    a["ano"] = a["data"].dt.year
    a["mes"] = a["data"].dt.month
    a["cod_ibge"] = pd.to_numeric(a["Cod_IBGE_Mun"], errors="coerce").astype("Int64")

    num = ["DH_MORTOS", "DH_DESABRIGADOS", "DH_DESALOJADOS", "DH_total_danos_humanos_diretos",
           "DM_Uni Habita Danificadas", "DM_Uni Habita Destruidas",
           "DM_total_danos_materiais", "PEPL_total_publico", "PEPR_total_privado", "PE_PLePR",
           "PEPR_Agricultura (R$)", "PEPR_Pecuária (R$)", "PEPR_Indústria (R$)",
           "PEPR_Comércio (R$)"]
    for c in num:
        a[c] = pd.to_numeric(a[c], errors="coerce").fillna(0)
    a["prejuizo_reportado"] = a["DM_total_danos_materiais"] + a["PE_PLePR"]

    out = a.rename(columns={
        "Protocolo_S2iD": "protocolo", "Nome_Municipio": "municipio", "Sigla_UF": "UF",
        "Cod_Cobrade": "cobrade", "Status": "status", "DH_MORTOS": "mortos",
        "DH_DESABRIGADOS": "desabrigados", "DH_DESALOJADOS": "desalojados",
        "DH_total_danos_humanos_diretos": "afetados_diretos",
        "DM_Uni Habita Danificadas": "moradias_danificadas",
        "DM_Uni Habita Destruidas": "moradias_destruidas",
        "DM_total_danos_materiais": "danos_materiais", "PE_PLePR": "prejuizo_economico",
        "PEPR_Agricultura (R$)": "prej_agricultura", "PEPR_Pecuária (R$)": "prej_pecuaria",
    })[["protocolo", "data", "ano", "mes", "UF", "cod_ibge", "municipio", "cobrade",
        "perigo", "status", "mortos", "desabrigados", "desalojados", "afetados_diretos",
        "moradias_danificadas", "moradias_destruidas", "danos_materiais",
        "prejuizo_economico", "prej_agricultura", "prej_pecuaria", "prejuizo_reportado"]]
    out = out[out["ano"] >= C.ANO_INICIO_ATLAS]

    qa = {"registros_originais": n0, "fora_escopo_tecnologico_biologico": int(fora),
          "sem_data_valida": int(sem_data), "registros_finais": len(out),
          "sem_cod_ibge": int(out["cod_ibge"].isna().sum()),
          "com_prejuizo_zero": int((out["prejuizo_reportado"] == 0).sum())}
    print(qa)
    out.to_parquet(C.PROC / "atlas_eventos.parquet")
    pd.Series(qa).to_frame("valor").to_csv(C.PROC / "qa_atlas.csv")


if __name__ == "__main__":
    main()
