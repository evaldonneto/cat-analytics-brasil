"""
Parâmetros centrais do pipeline Cat Analytics Brasil.
Altere aqui datas, caminhos e mapeamentos — os scripts leem tudo deste arquivo.
"""
from pathlib import Path

# ---------------------------------------------------------------- caminhos
ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROC = ROOT / "data" / "processed"
OUT = ROOT / "output"

# ---------------------------------------------------------------- fontes
URL_SUSEP_SES = "https://www2.susep.gov.br/download/estatisticas/BaseCompleta.zip"
URL_ATLAS = ("https://atlasdigital.mdr.gov.br/arquivos/2026/"
             "BD_Atlas_1991_2025_v1.1_2026.08.06_Consolidado.csv")
URL_MUN_GEOJSON = "https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-100-mun.json"
URL_UF_GEOJSON = "https://raw.githubusercontent.com/tbrugz/geodata-br/master/geojson/geojs-100-uf.json"
URL_MUN_CSV = "https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/csv/municipios.csv"
URL_NASA_POWER = "https://power.larc.nasa.gov/api/temporal/monthly/point"
URL_BCB_IPCA = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados?formato=json"

# PSR (Programa de Subvenção ao Seguro Rural / MAPA) — apólice × causa × município.
# O portal dados.agricultura.gov.br não é acessível do ambiente onde o pipeline foi
# construído. Baixe o CSV manualmente (dataset "SISSER") e informe o caminho aqui;
# o script 05_psr.py só roda se o arquivo existir.
PSR_CSV_LOCAL = RAW / "psr" / "psr_dados_abertos.csv"

# ---------------------------------------------------------------- recortes
ANO_INICIO_SUSEP = 2005          # SES_UF2 começa em 2005
ANO_INICIO_ATLAS = 1991
ANO_INICIO_CLIMA = 2001
ANO_FIM_CLIMA = 2025
GRID_CLIMA_GRAUS = 1.5           # resolução da grade de pontos NASA POWER
DATA_BASE_IPCA = "2025-12"       # valores corrigidos para R$ deste mês

# ---------------------------------------------------------------- ramos SUSEP com exposição cat
# segmento -> lista de códigos de ramo (SES)
SEGMENTOS_CAT = {
    "Residencial": ["0114", "0116"],
    "Empresarial / Property": ["0111", "0118", "0141", "0142", "0196", "0171", "0176"],
    "Riscos de Engenharia": ["0167"],
    "Habitacional (DFI)": ["1065", "1066", "1068"],
    "Rural - Agrícola": ["1101", "1102", "1109", "1111", "1161", "1162", "1163"],
    "Rural - Demais": ["1103", "1104", "1105", "1106", "1107", "1108", "1112", "1113",
                       "1114", "1128", "1129", "1130", "1164", "1165"],
    "Automóvel - Casco": ["0531"],
}

# ---------------------------------------------------------------- perigos (COBRADE -> perigo)
def perigo_cobrade(cod: int) -> str | None:
    """Agrupa o código COBRADE do S2iD em perigos usados em cat modeling.
    Retorna None para desastres tecnológicos/biológicos (fora do escopo)."""
    c = int(cod)
    if c in (14110, 14120):
        return "Seca / Estiagem"
    if c == 12100:
        return "Inundação"
    if c == 12200:
        return "Enxurrada"
    if c == 12300:
        return "Alagamento"
    if c == 13214:
        return "Chuvas Intensas"
    if c in (13111, 13112, 13212, 13215):
        return "Vendaval / Ciclone"
    if c == 13213:
        return "Granizo"
    if c == 13211:
        return "Tornado"
    if 11300 <= c < 11400:
        return "Movimento de Massa"
    if c in (14131, 14132):
        return "Incêndio Florestal"
    if c in (13120, 13321, 13322):
        return "Onda de Frio / Geada"
    if c in (13310, 14140):
        return "Onda de Calor"
    if 11400 <= c < 11500:
        return "Erosão"
    if 11100 <= c < 11200:
        return "Sismo"
    return None
