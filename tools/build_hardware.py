#!/usr/bin/env python3
"""
Gera data/gpus.json e data/cpus.json a partir das tabelas-fonte abaixo.

Rode:  python3 tools/build_hardware.py

GPUs
----
Escala base: "GPU Benchmarks Hierarchy 2026" do Tom's Hardware (rasterização,
média de fps na suíte de jogos, preset Ultra, CPU Ryzen 7 9800X3D).
Placas que só existem na tabela antiga (2022-2024, CPU i9-12900K) são
convertidas para a escala nova pela razão mediana entre as placas presentes
nas duas tabelas. Resoluções que a tabela antiga não informa são estimadas
pela queda típica de desempenho de placas do mesmo nível.

CPUs
----
Escala base: "Gaming CPU Benchmarks Rankings 2026" do Tom's Hardware
(1080p, RTX 5090, Ryzen 7 9850X3D = 100). Processadores que só aparecem nas
tabelas antigas (2020-2022) são convertidos pela razão média entre os
modelos presentes em ambas. Variantes "F"/"KF" usam o mesmo valor do modelo
com gráfico integrado. Alguns modelos populares sem medição direta são
derivados de um irmão próximo e marcados como estimados.
"""
import json, math, statistics, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

# ------------------------------------------------------------------ GPUs ---
# nome: (fps 1080p Ultra, 1440p Ultra, 4K Ultra) — Tom's Hardware 2026
TOMS_2026 = {
    "GeForce RTX 5090": (203.8, 167.3, 110.8),
    "GeForce RTX 4090": (183.6, 143.4, 89.1),
    "GeForce RTX 5080": (166.9, 128.3, 77.4),
    "Radeon RX 7900 XTX": (161.5, 122.3, 70.6),
    "GeForce RTX 4080 Super": (158.9, 118.6, 69.4),
    "GeForce RTX 4080": (157.3, 117.5, 67.5),
    "GeForce RTX 5070 Ti": (155.4, 116.8, 68.6),
    "Radeon RX 9070 XT": (156.6, 116.5, 65.8),
    "Radeon RX 7900 XT": (145.4, 108.0, 59.8),
    "GeForce RTX 4070 Ti Super": (141.2, 104.0, 58.5),
    "Radeon RX 9070": (140.9, 104.0, 57.7),
    "GeForce RTX 3090 Ti": (131.7, 99.9, 59.3),
    "GeForce RTX 4070 Ti": (135.1, 97.9, 53.9),
    "GeForce RTX 5070": (132.6, 96.4, 54.3),
    "GeForce RTX 3090": (122.9, 91.5, 53.1),
    "GeForce RTX 4070 Super": (126.7, 91.2, 49.2),
    "Radeon RX 6950 XT": (123.3, 89.5, 48.3),
    "GeForce RTX 3080 Ti": (119.6, 89.1, 51.0),
    "Radeon RX 9070 GRE": (120.6, 86.6, 46.3),
    "Radeon RX 7800 XT": (118.4, 84.7, 45.1),
    "Radeon RX 6900 XT": (117.1, 83.9, 44.9),
    "GeForce RTX 3080": (111.6, 82.0, 43.9),
    "Radeon RX 6800 XT": (111.8, 79.6, 42.2),
    "GeForce RTX 4070": (111.5, 77.8, 41.3),
    "GeForce RTX 5060 Ti 16GB": (105.2, 73.4, 40.2),
    "Radeon RX 7700 XT": (102.9, 72.7, 38.0),
    "Radeon RX 9060 XT 16GB": (98.3, 67.3, 35.2),
    "GeForce RTX 5060 Ti 8GB": (100.4, 68.6, 28.1),
    "GeForce RTX 3070 Ti": (94.6, 66.9, 26.0),
    "Radeon RX 9060 XT 8GB": (93.2, 62.5, 29.7),
    "GeForce RTX 4060 Ti 16GB": (89.3, 60.5, 31.3),
    "Radeon RX 7600 XT": (102.1, 50.2, 25.5),
    "GeForce RTX 3070": (87.2, 58.2, 26.2),
    "GeForce RTX 4060 Ti 8GB": (88.0, 58.9, 23.9),
    "Radeon RX 6750 XT": (83.2, 57.6, 29.6),
    "GeForce RTX 5060": (88.5, 59.8, 21.8),
    "Radeon RX 6700 XT": (79.2, 54.3, 28.0),
    "Intel Arc B580": (71.5, 50.7, 27.6),
    "GeForce RTX 3060 Ti": (74.2, 51.0, 19.4),
    "GeForce RTX 4060": (71.5, 47.6, 17.4),
    "Radeon RX 7600": (69.9, 45.4, 18.4),
    "GeForce RTX 5050": (69.3, 45.2, 17.0),
    "Intel Arc B570": (63.5, 44.3, 19.6),
    "GeForce RTX 3060 12GB": (61.5, 41.9, 22.2),
    "Radeon RX 6650 XT": (64.3, 38.0, 19.0),
    "Radeon RX 6600 XT": (62.7, 40.7, 17.3),
    "Radeon RX 6600": (51.9, 24.8, 14.5),
    "GeForce RTX 3050": (44.6, 29.8, 12.6),
}

# Valores da tabela 2026 que destoam do resto da própria tabela (provável erro
# de digitação/coleta). Corrigidos usando a placa irmã mais próxima.
ADJUST = {
    # 1080p da RX 7600 XT aparece acima da RTX 4070 Super em %, mas 1440p/4K
    # ficam no nível da RX 7600. Usa a proporção 1080/1440 da RX 7600.
    "Radeon RX 7600 XT": lambda v: (round(v[1] * 69.9 / 45.4, 1), v[1], v[2]),
    # 1440p da RX 6600 aparece com 60% do valor da 6600 XT, enquanto 1080p e 4K
    # ficam em ~83%. Usa a proporção da 6600 XT.
    "Radeon RX 6600": lambda v: (v[0], round(40.7 * v[0] / 62.7, 1), v[2]),
}

# Ray tracing — Tom's Hardware 2026, suíte de 8 jogos com RT, nativo: 1080p, 1440p, 4K Ultra
TOMS_RT_2026 = {
    "GeForce RTX 5090": (125.7, 100.8, 64.1), "GeForce RTX 4090": (112.3, 87.7, 52.2),
    "GeForce RTX 5080": (98.3, 74.0, 42.1), "GeForce RTX 4080 Super": (94.3, 69.5, 38.5),
    "GeForce RTX 4080": (92.8, 68.4, 37.4), "GeForce RTX 5070 Ti": (90.4, 66.2, 36.7),
    "GeForce RTX 4070 Ti Super": (87.9, 60.0, 32.2), "Radeon RX 9070 XT": (77.8, 55.5, 30.1),
    "GeForce RTX 4070 Ti": (78.5, 55.3, 23.9), "GeForce RTX 3090 Ti": (72.3, 52.2, 29.4),
    "GeForce RTX 5070": (74.1, 51.5, 22.7), "Radeon RX 7900 XTX": (70.4, 50.5, 27.3),
    "Radeon RX 9070": (67.6, 47.6, 25.8), "GeForce RTX 3090": (66.5, 47.4, 26.3),
    "GeForce RTX 4070 Super": (72.5, 43.6, 22.1), "GeForce RTX 3080 Ti": (64.6, 46.2, 18.0),
    "Radeon RX 7900 XT": (61.7, 43.5, 23.1), "GeForce RTX 4070": (63.8, 38.6, 19.3),
    "GeForce RTX 5060 Ti 16GB": (56.2, 38.9, 20.6), "Radeon RX 9070 GRE": (58.4, 37.3, 15.5),
    "GeForce RTX 3080": (51.3, 34.7, 13.8), "GeForce RTX 4060 Ti 16GB": (48.3, 32.7, 16.8),
    "Radeon RX 7800 XT": (48.4, 33.5, 15.1), "Radeon RX 6950 XT": (46.9, 32.8, 15.6),
    "Radeon RX 6900 XT": (45.2, 32.1, 15.1), "Radeon RX 9060 XT 16GB": (45.3, 31.0, 14.9),
    "Radeon RX 6800 XT": (42.0, 29.6, 14.1), "GeForce RTX 5060 Ti 8GB": (46.0, 26.6, 7.2),
    "GeForce RTX 3070 Ti": (42.1, 27.7, 8.8), "Radeon RX 7700 XT": (41.6, 25.3, 9.8),
    "GeForce RTX 4060 Ti 8GB": (40.8, 25.7, 8.1), "GeForce RTX 3070": (39.7, 26.2, 8.3),
    "GeForce RTX 5060": (40.9, 24.6, 6.8), "GeForce RTX 3060 Ti": (33.2, 22.3, 7.4),
    "Intel Arc B580": (34.9, 23.1, 3.8), "GeForce RTX 4060": (33.6, 21.3, 6.8),
    "GeForce RTX 3060 12GB": (30.4, 20.7, 9.5), "Radeon RX 9060 XT 8GB": (33.0, 20.2, 7.3),
    "GeForce RTX 5050": (31.2, 18.7, 6.2), "Radeon RX 6750 XT": (28.5, 19.1, 8.1),
    "Radeon RX 7600 XT": (27.0, 18.1, 8.5), "Radeon RX 6700 XT": (27.1, 18.0, 7.9),
    "GeForce RTX 3050": (19.6, 12.6, 4.5), "Intel Arc B570": (19.8, 13.1, 3.3),
    "Radeon RX 6600 XT": (17.2, 9.1, 3.4), "Radeon RX 7600": (16.0, 9.3, 4.1),
    "Radeon RX 6650 XT": (15.5, 9.2, 3.4), "Radeon RX 6600": (12.8, 9.1 * 7.7 / 9.1, 3.1),
}
# Placas com RT em hardware mas fora da tabela: razão RT/raster típica da arquitetura
RT_RATIO_FALLBACK = {"GeForce RTX 20": 0.40, "Intel Arc A": 0.42}


def features(name):
    """Tecnologias de upscaling, geração de quadros e ray tracing por placa."""
    n = name
    if "RTX 50" in n:
        return {"rt": True, "upscaler": "DLSS 4", "upscalerGood": True, "fg": 4, "fgName": "DLSS Multi Frame Generation"}
    if "RTX 40" in n:
        return {"rt": True, "upscaler": "DLSS 4", "upscalerGood": True, "fg": 2, "fgName": "DLSS Frame Generation"}
    if "RTX 30" in n or "RTX 20" in n:
        return {"rt": True, "upscaler": "DLSS 4", "upscalerGood": True, "fg": 2, "fgName": "FSR Frame Generation (via FSR 3)"}
    if "RX 90" in n:
        return {"rt": True, "upscaler": "FSR 4", "upscalerGood": True, "fg": 2, "fgName": "FSR Frame Generation"}
    if "RX 7" in n and n.endswith("S"):
        return {"rt": True, "upscaler": "FSR 3", "upscalerGood": False, "fg": 2, "fgName": "FSR 3 Frame Generation"}
    if "RX 7" in n or "RX 6" in n and "RX 6400" not in n and "RX 6500" not in n:
        return {"rt": True, "upscaler": "FSR 3", "upscalerGood": False, "fg": 2, "fgName": "FSR 3 Frame Generation"}
    if "Arc B" in n:
        return {"rt": True, "upscaler": "XeSS 2", "upscalerGood": True, "fg": 2, "fgName": "XeSS Frame Generation"}
    if "Arc A" in n:
        return {"rt": True, "upscaler": "XeSS", "upscalerGood": True, "fg": 2, "fgName": "XeSS / FSR 3 Frame Generation"}
    # GTX, RX 400/500/5000/Vega, RX 6400/6500: sem RT em hardware
    return {"rt": False, "upscaler": "FSR 3", "upscalerGood": False, "fg": 2, "fgName": "FSR 3 Frame Generation"}


# Tabela antiga (2022-2024, i9-12900K): 1080p Ultra, 1440p Ultra, 4K Ultra
TOMS_LEGACY = {
    "GeForce RTX 3060 12GB": (72.3, 54.0, None),
    "GeForce RTX 3060 Ti": (90.7, 70.0, None),
    "GeForce RTX 3050": (51.9, 38.5, None),
    "GeForce RTX 3070": (98.8, 77.7, 44.4),
    "GeForce RTX 2080 Ti": (96.3, 75.6, 43.5),
    "GeForce RTX 2080 Super": (86.0, 66.1, 36.7),
    "GeForce RTX 2070 Super": (77.4, 58.4, None),
    "GeForce RTX 2070": (69.8, 51.8, None),
    "GeForce RTX 2060 Super": (65.5, 48.3, None),
    "GeForce RTX 2060": (55.5, 40.1, None),
    "GeForce GTX 1660 Super": (46.8, 33.3, None),
    "GeForce GTX 1660 Ti": (46.6, 33.3, None),
    "GeForce GTX 1660": (42.6, 30.3, None),
    "GeForce GTX 1650 Super": (33.9, 21.2, None),
    "GeForce GTX 1650": (28.8, None, None),
    "GeForce GTX 1080 Ti": (66.4, 50.2, 29.5),
    "GeForce GTX 1080": (53.0, 39.4, None),
    "GeForce GTX 1070 Ti": (51.1, 37.9, None),
    "GeForce GTX 1070": (44.7, 33.1, None),
    "GeForce GTX 1060 6GB": (32.1, 23.0, None),
    "GeForce GTX 1050 Ti": (19.8, None, None),
    "Radeon RX 6500 XT": (30.6, 18.0, None),
    "Radeon RX 6400": (24.1, None, None),
    "Radeon RX 5700 XT": (73.3, 53.1, 29.3),
    "Radeon RX 5700": (64.5, 46.7, None),
    "Radeon RX 5600 XT": (57.8, 42.0, None),
    "Radeon RX 5500 XT 8GB": (39.7, 28.2, None),
    "Radeon RX 590": (39.3, 29.0, None),
    "Radeon RX 580 8GB": (35.3, 26.0, None),
    "Radeon RX 570 4GB": (28.1, 19.9, None),
    "Radeon RX Vega 64": (56.7, 41.6, 23.5),
    "Radeon RX Vega 56": (50.6, 37.0, None),
    "Intel Arc A770 16GB": (76.9, 59.8, 35.3),
    "Intel Arc A750": (70.8, 53.7, 31.1),
    "Intel Arc A380": (28.4, 19.5, None),
}

GPU_POWER = {
    "GeForce RTX 5090": 575, "GeForce RTX 4090": 450, "GeForce RTX 5080": 360, "Radeon RX 7900 XTX": 355, "GeForce RTX 4080 Super": 320,
    "GeForce RTX 4080": 320, "GeForce RTX 5070 Ti": 300, "Radeon RX 9070 XT": 304, "Radeon RX 7900 XT": 315, "GeForce RTX 4070 Ti Super": 285,
    "Radeon RX 9070": 220, "GeForce RTX 3090 Ti": 450, "GeForce RTX 4070 Ti": 285, "GeForce RTX 5070": 250, "GeForce RTX 3090": 350,
    "GeForce RTX 4070 Super": 220, "Radeon RX 6950 XT": 335, "GeForce RTX 3080 Ti": 350, "Radeon RX 9070 GRE": 220, "Radeon RX 7800 XT": 263,
    "Radeon RX 6900 XT": 300, "GeForce RTX 3080": 320, "Radeon RX 6800 XT": 300, "GeForce RTX 4070": 200, "GeForce RTX 5060 Ti 16GB": 180,
    "Radeon RX 7700 XT": 245, "Radeon RX 9060 XT 16GB": 160, "GeForce RTX 5060 Ti 8GB": 180, "GeForce RTX 3070 Ti": 290, "Radeon RX 9060 XT 8GB": 150,
    "GeForce RTX 4060 Ti 16GB": 165, "Radeon RX 7600 XT": 190, "GeForce RTX 3070": 220, "GeForce RTX 4060 Ti 8GB": 160, "Radeon RX 6750 XT": 250,
    "GeForce RTX 5060": 145, "Radeon RX 6700 XT": 230, "Intel Arc B580": 190, "GeForce RTX 3060 Ti": 200, "GeForce RTX 4060": 115,
    "Radeon RX 7600": 165, "GeForce RTX 5050": 130, "Intel Arc B570": 150, "GeForce RTX 3060 12GB": 170, "Radeon RX 6650 XT": 180,
    "Radeon RX 6600 XT": 160, "Radeon RX 6600": 132, "GeForce RTX 3050": 130, "GeForce RTX 2080 Ti": 250, "GeForce RTX 2080 Super": 250,
    "GeForce RTX 2070 Super": 215, "GeForce RTX 2070": 175, "GeForce RTX 2060 Super": 175, "GeForce RTX 2060": 160, "GeForce GTX 1660 Super": 125,
    "GeForce GTX 1660 Ti": 120, "GeForce GTX 1660": 120, "GeForce GTX 1650 Super": 100, "GeForce GTX 1650": 75, "GeForce GTX 1080 Ti": 250,
    "GeForce GTX 1080": 180, "GeForce GTX 1070 Ti": 180, "GeForce GTX 1070": 150, "GeForce GTX 1060 6GB": 120, "GeForce GTX 1050 Ti": 75,
    "Radeon RX 6500 XT": 107, "Radeon RX 6400": 53, "Radeon RX 5700 XT": 225, "Radeon RX 5700": 180, "Radeon RX 5600 XT": 150,
    "Radeon RX 5500 XT 8GB": 130, "Radeon RX 590": 225, "Radeon RX 580 8GB": 185, "Radeon RX 570 4GB": 150, "Radeon RX Vega 64": 295,
    "Radeon RX Vega 56": 210, "Intel Arc A770 16GB": 225, "Intel Arc A750": 225, "Intel Arc A380": 75,
}

# VRAM (GB) e ano de lançamento
META = {
    "GeForce RTX 5090": (32, 2025), "GeForce RTX 4090": (24, 2022), "GeForce RTX 5080": (16, 2025),
    "Radeon RX 7900 XTX": (24, 2022), "GeForce RTX 4080 Super": (16, 2024), "GeForce RTX 4080": (16, 2022),
    "GeForce RTX 5070 Ti": (16, 2025), "Radeon RX 9070 XT": (16, 2025), "Radeon RX 7900 XT": (20, 2022),
    "GeForce RTX 4070 Ti Super": (16, 2024), "Radeon RX 9070": (16, 2025), "GeForce RTX 3090 Ti": (24, 2022),
    "GeForce RTX 4070 Ti": (12, 2023), "GeForce RTX 5070": (12, 2025), "GeForce RTX 3090": (24, 2020),
    "GeForce RTX 4070 Super": (12, 2024), "Radeon RX 6950 XT": (16, 2022), "GeForce RTX 3080 Ti": (12, 2021),
    "Radeon RX 9070 GRE": (12, 2025), "Radeon RX 7800 XT": (16, 2023), "Radeon RX 6900 XT": (16, 2020),
    "GeForce RTX 3080": (10, 2020), "Radeon RX 6800 XT": (16, 2020), "GeForce RTX 4070": (12, 2023),
    "GeForce RTX 5060 Ti 16GB": (16, 2025), "Radeon RX 7700 XT": (12, 2023), "Radeon RX 9060 XT 16GB": (16, 2025),
    "GeForce RTX 5060 Ti 8GB": (8, 2025), "GeForce RTX 3070 Ti": (8, 2021), "Radeon RX 9060 XT 8GB": (8, 2025),
    "GeForce RTX 4060 Ti 16GB": (16, 2023), "Radeon RX 7600 XT": (16, 2024), "GeForce RTX 3070": (8, 2020),
    "GeForce RTX 4060 Ti 8GB": (8, 2023), "Radeon RX 6750 XT": (12, 2022), "GeForce RTX 5060": (8, 2025),
    "Radeon RX 6700 XT": (12, 2021), "Intel Arc B580": (12, 2024), "GeForce RTX 3060 Ti": (8, 2020),
    "GeForce RTX 4060": (8, 2023), "Radeon RX 7600": (8, 2023), "GeForce RTX 5050": (8, 2025),
    "Intel Arc B570": (10, 2025), "GeForce RTX 3060 12GB": (12, 2021), "Radeon RX 6650 XT": (8, 2022),
    "Radeon RX 6600 XT": (8, 2021), "Radeon RX 6600": (8, 2021), "GeForce RTX 3050": (8, 2022),
    "GeForce RTX 2080 Ti": (11, 2018), "GeForce RTX 2080 Super": (8, 2019), "GeForce RTX 2070 Super": (8, 2019),
    "GeForce RTX 2070": (8, 2018), "GeForce RTX 2060 Super": (8, 2019), "GeForce RTX 2060": (6, 2019),
    "GeForce GTX 1660 Super": (6, 2019), "GeForce GTX 1660 Ti": (6, 2019), "GeForce GTX 1660": (6, 2019),
    "GeForce GTX 1650 Super": (4, 2019), "GeForce GTX 1650": (4, 2019), "GeForce GTX 1080 Ti": (11, 2017),
    "GeForce GTX 1080": (8, 2016), "GeForce GTX 1070 Ti": (8, 2017), "GeForce GTX 1070": (8, 2016),
    "GeForce GTX 1060 6GB": (6, 2016), "GeForce GTX 1050 Ti": (4, 2016), "Radeon RX 6500 XT": (4, 2022),
    "Radeon RX 6400": (4, 2022), "Radeon RX 5700 XT": (8, 2019), "Radeon RX 5700": (8, 2019),
    "Radeon RX 5600 XT": (6, 2020), "Radeon RX 5500 XT 8GB": (8, 2019), "Radeon RX 590": (8, 2018),
    "Radeon RX 580 8GB": (8, 2017), "Radeon RX 570 4GB": (4, 2017), "Radeon RX Vega 64": (8, 2017),
    "Radeon RX Vega 56": (8, 2017), "Intel Arc A770 16GB": (16, 2022), "Intel Arc A750": (8, 2022),
    "Intel Arc A380": (6, 2022),
}


# GPUs de notebook: estimativa a partir da média do 3DMark Time Spy (gráficos)
# reunida pelo Notebookcheck, comparada com uma placa desktop de referência.
# O desempenho real varia bastante com o TGP de cada notebook.
# nome: (desktop de referência, Time Spy do notebook, Time Spy da referência, VRAM, ano)
LAPTOP = {
    "GeForce RTX 5090 Laptop": ("GeForce RTX 4070 Ti Super", 22000, 24000, 24, 2025),
    "GeForce RTX 5080 Laptop": ("GeForce RTX 4070 Super", 19000, 21000, 16, 2025),
    "GeForce RTX 5070 Ti Laptop": ("GeForce RTX 4070", 15000, 17700, 12, 2025),
    "GeForce RTX 5070 Laptop": ("GeForce RTX 4060 Ti 8GB", 12500, 13500, 8, 2025),
    "GeForce RTX 5060 Laptop": ("GeForce RTX 4060", 11000, 10600, 8, 2025),
    "GeForce RTX 5050 Laptop": ("GeForce RTX 4060", 9000, 10600, 8, 2025),
    "GeForce RTX 4090 Laptop": ("GeForce RTX 4070 Super", 20000, 21000, 16, 2023),
    "GeForce RTX 4080 Laptop": ("GeForce RTX 4070", 17500, 17700, 12, 2023),
    "GeForce RTX 4070 Laptop": ("GeForce RTX 4060", 11000, 10600, 8, 2023),
    "GeForce RTX 4060 Laptop": ("GeForce RTX 4060", 10000, 10600, 8, 2023),
    "GeForce RTX 4050 Laptop": ("GeForce RTX 3060 12GB", 8500, 8700, 6, 2023),
    "GeForce RTX 3080 Ti Laptop": ("GeForce RTX 4060 Ti 8GB", 13000, 13500, 16, 2022),
    "GeForce RTX 3080 Laptop": ("GeForce RTX 4060", 11500, 10600, 8, 2021),
    "GeForce RTX 3070 Ti Laptop": ("GeForce RTX 4060", 11000, 10600, 8, 2022),
    "GeForce RTX 3070 Laptop": ("GeForce RTX 4060", 10000, 10600, 8, 2021),
    "GeForce RTX 3060 Laptop": ("GeForce RTX 3060 12GB", 8500, 8700, 6, 2021),
    "GeForce RTX 3050 Laptop": ("GeForce GTX 1660 Super", 5000, 6000, 4, 2021),
    "GeForce RTX 2060 Laptop": ("GeForce GTX 1660 Super", 6000, 6000, 6, 2019),
    "GeForce GTX 1660 Ti Laptop": ("GeForce GTX 1660 Super", 5500, 6000, 6, 2019),
    "GeForce GTX 1650 Laptop": ("GeForce GTX 1650", 3500, 3700, 4, 2019),
    "Radeon RX 7700S": ("GeForce RTX 4060", 9700, 10600, 8, 2023),
    "Radeon RX 7600S": ("GeForce RTX 3060 12GB", 8700, 8700, 8, 2023),
}


def slug(name):
    s = name.lower().replace("geforce ", "").replace("radeon ", "").replace("intel ", "")
    return "".join(c if c.isalnum() else "-" for c in s).strip("-").replace("--", "-")


def brand(name):
    if name.startswith("GeForce"):
        return "NVIDIA"
    if name.startswith("Radeon"):
        return "AMD"
    return "Intel"


def build_gpus():
    new = {k: (ADJUST[k](v) if k in ADJUST else v) for k, v in TOMS_2026.items()}
    # Razões de conversão antiga -> nova, por resolução, usando placas comuns
    # (exceto as que tiveram valores ajustados).
    common = [k for k in TOMS_LEGACY if k in new and k not in ADJUST]
    ratio = []
    for i in range(3):
        rs = [new[k][i] / TOMS_LEGACY[k][i] for k in common if TOMS_LEGACY[k][i]]
        ratio.append(statistics.median(rs) if rs else None)
    # Queda típica de 1080->1440 e 1440->4K entre placas antigas com dados
    d1440 = statistics.median(v[1] / v[0] for v in TOMS_LEGACY.values() if v[1])
    d1440_4gb = statistics.median(v[1] / v[0] for k, v in TOMS_LEGACY.items() if v[1] and META[k][0] <= 4)
    # Queda 1440->4K na tabela nova por faixa de VRAM (placas de 8 GB caem bem mais)
    d4k_8 = statistics.median(v[2] / v[1] for k, v in new.items() if META[k][0] <= 8)
    d4k_big = statistics.median(v[2] / v[1] for k, v in new.items() if META[k][0] >= 10)
    d4k = d4k_big
    out = []
    for name, v in new.items():
        vram, year = META[name]
        out.append(dict(id=slug(name), name=name, brand=brand(name), vram=vram, year=year,
                        fps={"1080": v[0], "1440": v[1], "2160": v[2]},
                        source="toms-2026" + ("-ajustado" if name in ADJUST else "")))
    for name, v in TOMS_LEGACY.items():
        if name in new:
            continue
        f1080 = v[0] * ratio[0]
        vram = META[name][0]
        f1440 = v[1] * ratio[1] if v[1] else f1080 * (d1440_4gb if vram <= 4 else d1440)
        if v[2]:
            f2160 = v[2] * (ratio[2] or ratio[1])
        else:
            f2160 = f1440 * (d4k_big if vram >= 10 else d4k_8)
            if vram <= 6:  # 6 GB ou menos sofre ainda mais em 4K nos jogos atuais
                f2160 *= 0.85 if vram == 6 else 0.6
        vram, year = META[name]
        out.append(dict(id=slug(name), name=name, brand=brand(name), vram=vram, year=year,
                        fps={"1080": round(f1080, 1), "1440": round(f1440, 1), "2160": round(f2160, 1)},
                        source="toms-legado-convertido"))
    by_name = {g["name"]: g for g in out}
    for name, (ref, ts, ts_ref, vram, year) in LAPTOP.items():
        r = by_name[ref]
        k = ts / ts_ref
        g = dict(id=slug(name), name=name, brand=brand(name), vram=vram, year=year, laptop=True,
                 fps={res: round(v * k, 1) for res, v in r["fps"].items()},
                 source=f"notebook-estimado ({ref} × {k:.2f})")
        out.append(g)
        GPU_POWER.setdefault(name, 100)
    for g in out:
        g["power"] = GPU_POWER[g["name"]]
        f = features(g["name"])
        g["features"] = f
        if g.get("laptop"):
            ref, ts, ts_ref = LAPTOP[g["name"]][:3]
            if ref in TOMS_RT_2026 and f["rt"]:
                g["rt"] = {res: round(v * ts / ts_ref, 1) for res, v in zip(("1080", "1440", "2160"), TOMS_RT_2026[ref])}
            elif f["rt"]:
                g["rt"] = {res: round(v * 0.4, 1) for res, v in g["fps"].items()}
                g["rtEstimated"] = True
        elif g["name"] in TOMS_RT_2026:
            r = TOMS_RT_2026[g["name"]]
            g["rt"] = {"1080": round(r[0], 1), "1440": round(r[1], 1), "2160": round(r[2], 1)}
        elif f["rt"]:
            k = next((v for key, v in RT_RATIO_FALLBACK.items() if key in g["name"]), 0.4)
            g["rt"] = {res: round(v * k, 1) for res, v in g["fps"].items()}
            g["rtEstimated"] = True
    out.sort(key=lambda g: -g["fps"]["1440"])
    meta = {"ratioLegacyToNew": [round(r, 3) if r else None for r in ratio],
            "typicalDrop1080to1440": round(d1440, 3), "typicalDrop1440to4K_8GB": round(d4k_8, 3),
            "typicalDrop1440to4K_10GBmais": round(d4k_big, 3)}
    return out, meta


# ------------------------------------------------------------------ CPUs ---
TOMS_CPU_2026 = {
    "Ryzen 7 9850X3D": 100, "Ryzen 7 9800X3D": 97, "Ryzen 9 9950X3D": 95.7, "Ryzen 9 9900X3D": 86.9,
    "Ryzen 7 7800X3D": 85.6, "Ryzen 9 7950X3D": 83.9, "Ryzen 5 7600X3D": 80.6, "Core i9-14900K": 78.2,
    "Core Ultra 7 270K Plus": 77.5, "Ryzen 9 7900X3D": 77.1, "Ryzen 9 9950X": 76.9, "Core i9-13900K": 76.8,
    "Core i7-14700K": 76.4, "Core i7-13700K": 75.8, "Ryzen 9 9900X": 73.9, "Core Ultra 5 250K Plus": 73.3,
    "Core i5-14600K": 72.8, "Ryzen 5 9600X": 72.6, "Core Ultra 9 285K": 71.8, "Ryzen 9 7950X": 71.0,
    "Core i5-13600K": 70.9, "Ryzen 7 7700X": 70.6, "Core Ultra 7 265K": 70.3, "Ryzen 9 7900X": 69.2,
    "Ryzen 5 7600X": 67.3, "Core Ultra 5 245K": 67.1, "Core i7-12700K": 65.8, "Core Ultra 5 225": 62.5,
    "Core i5-12600K": 60.8, "Core i5-14400": 58.0,
}
# Tabela legada 1 (Windows 11, i9-13900K = 100)
TOMS_CPU_L1 = {
    "Core i9-13900K": 100, "Core i7-13700K": 96.09, "Ryzen 7 5800X3D": 94.42, "Core i5-13600K": 90.03,
    "Ryzen 9 7900X": 87.40, "Ryzen 9 7950X": 87.25, "Ryzen 7 7700X": 87.13, "Ryzen 7 7700": 86.19,
    "Ryzen 9 7900": 84.75, "Ryzen 5 7600X": 83.62, "Ryzen 5 7600": 79.74, "Ryzen 9 5950X": 72.04,
    "Ryzen 9 5900X": 71.69, "Ryzen 7 5800X": 70.90, "Ryzen 7 5700X": 69.50, "Ryzen 5 5600X": 67.52,
    "Core i5-12400": 66.62,
}
# Tabela legada 2 (Windows 10, i9-12900K DDR4 = 100)
TOMS_CPU_L2 = {
    "Core i9-12900K": 100, "Core i7-12700K": 97.71, "Core i5-12600K": 90.89, "Ryzen 9 5900X": 90.98,
    "Ryzen 9 5950X": 90.22, "Ryzen 5 5600X": 88.51, "Ryzen 7 5800X": 86.85, "Core i9-11900K": 92.48,
    "Core i7-11700K": 86.30, "Core i5-11600K": 84.06, "Core i5-11400": 80.98, "Core i9-10900K": 85.01,
    "Core i7-10700K": 80.66, "Ryzen 7 5700G": 76.61, "Core i5-10600K": 75.42, "Core i7-9700K": 73.62,
    "Core i9-9900K": 73.41, "Ryzen 5 5600G": 71.99, "Ryzen 7 3700X": 71.43, "Ryzen 5 3600": 68.63,
    "Core i7-8700K": 68.47, "Ryzen 3 3300X": 67.49, "Core i5-9600K": 67.06, "Core i5-9400F": 64.85,
    "Core i5-8400": 63.96, "Core i3-10100": 61.88, "Ryzen 7 2700X": 59.19, "Ryzen 5 2600X": 57.55,
    "Core i3-9100": 51.96, "Ryzen 5 1600X": 49.99, "Ryzen 5 3400G": 48.81, "Ryzen 3 3200G": 45.96,
    "Ryzen 3 2200G": 42.16,
}
# Derivados de um irmão próximo (sem medição direta nessas tabelas)
DERIVED = {
    "Ryzen 7 9700X": ("Ryzen 5 9600X", 1.02),
    "Ryzen 5 9600": ("Ryzen 5 9600X", 0.98),
    "Ryzen 7 5700X3D": ("Ryzen 7 5800X3D", 0.94),
    "Ryzen 5 5600": ("Ryzen 5 5600X", 0.97),
    "Ryzen 5 5500": ("Ryzen 5 5600X", 0.85),
    "Core i5-13400": ("Core i5-12400", 1.06),
    "Core i3-12100": ("Core i5-12400", 0.90),
    "Core i7-14700": ("Core i7-14700K", 0.95),
    "Core i5-14600": ("Core i5-14600K", 0.93),
}
# Núcleos/threads e ano
CPU_META = {
    "Ryzen 7 9850X3D": ("8/16", 2026), "Ryzen 7 9800X3D": ("8/16", 2024), "Ryzen 9 9950X3D": ("16/32", 2025),
    "Ryzen 9 9900X3D": ("12/24", 2025), "Ryzen 7 7800X3D": ("8/16", 2023), "Ryzen 9 7950X3D": ("16/32", 2023),
    "Ryzen 5 7600X3D": ("6/12", 2024), "Core i9-14900K": ("24/32", 2023), "Core Ultra 7 270K Plus": ("24/24", 2026),
    "Ryzen 9 7900X3D": ("12/24", 2023), "Ryzen 9 9950X": ("16/32", 2024), "Core i9-13900K": ("24/32", 2022),
    "Core i7-14700K": ("20/28", 2023), "Core i7-13700K": ("16/24", 2022), "Ryzen 9 9900X": ("12/24", 2024),
    "Core Ultra 5 250K Plus": ("18/18", 2026), "Core i5-14600K": ("14/20", 2023), "Ryzen 5 9600X": ("6/12", 2024),
    "Core Ultra 9 285K": ("24/24", 2024), "Ryzen 9 7950X": ("16/32", 2022), "Core i5-13600K": ("14/20", 2022),
    "Ryzen 7 7700X": ("8/16", 2022), "Core Ultra 7 265K": ("20/20", 2024), "Ryzen 9 7900X": ("12/24", 2022),
    "Ryzen 5 7600X": ("6/12", 2022), "Core Ultra 5 245K": ("14/14", 2024), "Core i7-12700K": ("12/20", 2021),
    "Core Ultra 5 225": ("10/10", 2025), "Core i5-12600K": ("10/16", 2021), "Core i5-14400": ("10/16", 2024),
    "Ryzen 7 5800X3D": ("8/16", 2022), "Ryzen 7 7700": ("8/16", 2023), "Ryzen 9 7900": ("12/24", 2023),
    "Ryzen 5 7600": ("6/12", 2023), "Ryzen 9 5950X": ("16/32", 2020), "Ryzen 9 5900X": ("12/24", 2020),
    "Ryzen 7 5800X": ("8/16", 2020), "Ryzen 7 5700X": ("8/16", 2022), "Ryzen 5 5600X": ("6/12", 2020),
    "Core i5-12400": ("6/12", 2022), "Core i9-12900K": ("16/24", 2021), "Core i9-11900K": ("8/16", 2021),
    "Core i7-11700K": ("8/16", 2021), "Core i5-11600K": ("6/12", 2021), "Core i5-11400": ("6/12", 2021),
    "Core i9-10900K": ("10/20", 2020), "Core i7-10700K": ("8/16", 2020), "Ryzen 7 5700G": ("8/16", 2021),
    "Core i5-10600K": ("6/12", 2020), "Core i7-9700K": ("8/8", 2018), "Core i9-9900K": ("8/16", 2018),
    "Ryzen 5 5600G": ("6/12", 2021), "Ryzen 7 3700X": ("8/16", 2019), "Ryzen 5 3600": ("6/12", 2019),
    "Core i7-8700K": ("6/12", 2017), "Ryzen 3 3300X": ("4/8", 2020), "Core i5-9600K": ("6/6", 2018),
    "Core i5-9400F": ("6/6", 2019), "Core i5-8400": ("6/6", 2017), "Core i3-10100": ("4/8", 2020),
    "Ryzen 7 2700X": ("8/16", 2018), "Ryzen 5 2600X": ("6/12", 2018), "Core i3-9100": ("4/4", 2019),
    "Ryzen 5 1600X": ("6/12", 2017), "Ryzen 5 3400G": ("4/8", 2019), "Ryzen 3 3200G": ("4/4", 2019),
    "Ryzen 3 2200G": ("4/4", 2018), "Ryzen 7 9700X": ("8/16", 2024), "Ryzen 5 9600": ("6/12", 2025),
    "Ryzen 7 5700X3D": ("8/16", 2024), "Ryzen 5 5600": ("6/12", 2022), "Ryzen 5 5500": ("6/12", 2022),
    "Core i5-13400": ("10/16", 2023), "Core i3-12100": ("4/8", 2022), "Core i7-14700": ("20/28", 2024),
    "Core i5-14600": ("14/20", 2024),
}
# Variantes com o mesmo desempenho em jogos
ALIASES = {
    "Core i9-14900K": ["i9-14900KF"], "Core i7-14700K": ["i7-14700KF"], "Core i5-14600K": ["i5-14600KF"],
    "Core i9-13900K": ["i9-13900KF"], "Core i7-13700K": ["i7-13700KF"], "Core i5-13600K": ["i5-13600KF"],
    "Core i7-12700K": ["i7-12700KF"], "Core i5-12600K": ["i5-12600KF"], "Core i5-14400": ["i5-14400F"],
    "Core i5-13400": ["i5-13400F"], "Core i5-12400": ["i5-12400F"], "Core i3-12100": ["i3-12100F"],
    "Core i5-11400": ["i5-11400F"], "Core i5-10600K": ["i5-10600KF"], "Core i3-10100": ["i3-10100F"],
    "Core i5-9400F": ["i5-9400"], "Core i9-9900K": ["i9-9900KF"], "Core i7-9700K": ["i7-9700KF"],
    "Core Ultra 5 225": ["Ultra 5 225F"], "Core Ultra 7 265K": ["Ultra 7 265KF"], "Core i9-12900K": ["i9-12900KF"],
    "Core i7-14700": ["i7-14700F"], "Core i5-14600": ["i5-14600F"],
}


# Consumo típico (W): TDP/PBP para processadores, consumo de placa para GPUs
CPU_TDP = {
    "Ryzen 7 9850X3D": 120, "Ryzen 7 9800X3D": 120, "Ryzen 9 9950X3D": 170, "Ryzen 9 9900X3D": 120, "Ryzen 7 7800X3D": 120,
    "Ryzen 9 7950X3D": 120, "Ryzen 5 7600X3D": 65, "Core i9-14900K": 125, "Core Ultra 7 270K Plus": 125, "Ryzen 9 7900X3D": 120,
    "Ryzen 9 9950X": 170, "Core i9-13900K": 125, "Core i7-14700K": 125, "Core i7-13700K": 125, "Ryzen 9 9900X": 120,
    "Core Ultra 5 250K Plus": 125, "Core i5-14600K": 125, "Ryzen 5 9600X": 65, "Core Ultra 9 285K": 125, "Ryzen 9 7950X": 170,
    "Core i5-13600K": 125, "Ryzen 7 7700X": 105, "Core Ultra 7 265K": 125, "Ryzen 9 7900X": 170, "Ryzen 5 7600X": 105,
    "Core Ultra 5 245K": 125, "Core i7-12700K": 125, "Core Ultra 5 225": 65, "Core i5-12600K": 125, "Core i5-14400": 65,
    "Ryzen 7 5800X3D": 105, "Ryzen 7 7700": 65, "Ryzen 9 7900": 65, "Ryzen 5 7600": 65, "Ryzen 9 5950X": 105,
    "Ryzen 9 5900X": 105, "Ryzen 7 5800X": 105, "Ryzen 7 5700X": 65, "Ryzen 5 5600X": 65, "Core i5-12400": 65,
    "Core i9-12900K": 125, "Core i9-11900K": 125, "Core i7-11700K": 125, "Core i5-11600K": 125, "Core i5-11400": 65,
    "Core i9-10900K": 125, "Core i7-10700K": 125, "Ryzen 7 5700G": 65, "Core i5-10600K": 125, "Core i7-9700K": 95,
    "Core i9-9900K": 95, "Ryzen 5 5600G": 65, "Ryzen 7 3700X": 65, "Ryzen 5 3600": 65, "Core i7-8700K": 95,
    "Ryzen 3 3300X": 65, "Core i5-9600K": 95, "Core i5-9400F": 65, "Core i5-8400": 65, "Core i3-10100": 65,
    "Ryzen 7 2700X": 105, "Ryzen 5 2600X": 95, "Core i3-9100": 65, "Ryzen 5 1600X": 95, "Ryzen 5 3400G": 65,
    "Ryzen 3 3200G": 65, "Ryzen 3 2200G": 65, "Ryzen 7 9700X": 65, "Ryzen 5 9600": 65, "Ryzen 7 5700X3D": 105,
    "Ryzen 5 5600": 65, "Ryzen 5 5500": 65, "Core i5-13400": 65, "Core i3-12100": 60, "Core i7-14700": 65, "Core i5-14600": 65,
}


def cpu_platform(n):
    import re
    if n.startswith("Ryzen"):
        gen = int(re.search(r"Ryzen \d (\d)", n).group(1))
        return ("AM5", "DDR5") if gen in (7, 9) else ("AM4", "DDR4")
    if "Ultra" in n:
        return ("LGA1851", "DDR5")
    gen = int(re.search(r"i\d-(\d+)", n).group(1)[:-3])
    if gen >= 12:
        return ("LGA1700", "DDR4 ou DDR5")
    if gen >= 10:
        return ("LGA1200", "DDR4")
    return ("LGA1151", "DDR4")


def build_cpus():
    common1 = [k for k in TOMS_CPU_L1 if k in TOMS_CPU_2026]
    k1 = statistics.mean(TOMS_CPU_2026[k] / TOMS_CPU_L1[k] for k in common1)
    common2 = [k for k in TOMS_CPU_L2 if k in TOMS_CPU_L1]
    k2 = statistics.mean(TOMS_CPU_L1[k] / TOMS_CPU_L2[k] for k in common2) * k1
    scores, src = {}, {}
    for n, v in TOMS_CPU_2026.items():
        scores[n], src[n] = v, "toms-2026"
    for n, v in TOMS_CPU_L1.items():
        if n not in scores:
            scores[n], src[n] = v * k1, "toms-legado-convertido"
    for n, v in TOMS_CPU_L2.items():
        if n not in scores:
            scores[n], src[n] = v * k2, "toms-legado-convertido"
    for n, (base, f) in DERIVED.items():
        scores[n], src[n] = scores[base] * f, "estimado"
    out = []
    for n, s in scores.items():
        ct, year = CPU_META[n]
        sock, mem = cpu_platform(n)
        out.append(dict(id=slug(n), name=n, brand="AMD" if n.startswith("Ryzen") else "Intel",
                        cores=ct, year=year, score=round(s, 1), source=src[n], aliases=ALIASES.get(n, []),
                        socket=sock, memory=mem, tdp=CPU_TDP[n], x3d="X3D" in n))
    out.sort(key=lambda c: -c["score"])
    return out, {"factorLegacy1": round(k1, 4), "factorLegacy2": round(k2, 4)}


if __name__ == "__main__":
    gpus, gmeta = build_gpus()
    cpus, cmeta = build_cpus()
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data/gpus.json").write_text(json.dumps(
        {"_sobre": "fps médio na suíte de jogos do Tom's Hardware (rasterização, Ultra). Gerado por tools/build_hardware.py",
         "_conversao": gmeta, "gpus": gpus}, ensure_ascii=False, indent=1) + "\n")
    (ROOT / "data/cpus.json").write_text(json.dumps(
        {"_sobre": "índice de desempenho em jogos (1080p, RTX 5090). Ryzen 7 9850X3D = 100. Gerado por tools/build_hardware.py",
         "_conversao": cmeta, "cpus": cpus}, ensure_ascii=False, indent=1) + "\n")
    print(len(gpus), "GPUs", gmeta)
    print(len(cpus), "CPUs", cmeta)
