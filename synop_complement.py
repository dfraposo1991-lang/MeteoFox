"""Independent OGIMET and IPMA precipitation feeds in one observation snapshot.

Match only explicitly audited station pairs; never infer or mix source intervals.
Station catalogue: WMO OSCAR/Surface territoryName=PRT and IPMA stations.json,
checked 2026-12-26. Unique matching IPMA identifier suffix, station name/site,
and locations <=1.5 km; exclude unmatched military stations and Cabo Carvoeiro.
IPMA values are preliminary hourly observations, not FM-12 SYNOP bulletins.
"""
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import gzip
import io
import json
import math
from urllib.request import Request, urlopen

IPMA_URL = 'https://api.ipma.pt/open-data/observation/meteorology/stations/observations.json'
# Complete IPMA station catalogue, verified 2026-12-26. Stable identifiers.
IPMA_STATIONS = {
    '08501': {'id': '1200501', 'name': 'Flores (Aeródromo)', 'lat': 39.45819, 'lon': -31.1301, 'wmo_lat': 39.4573, 'wmo_lon': -31.130796, 'distance_km': 0.115},
    '08502': {'id': '1200502', 'name': 'Corvo (Aeródromo)', 'lat': 39.67389, 'lon': -31.11362, 'wmo_lat': 39.670791, 'wmo_lon': -31.112884, 'distance_km': 0.35},
    '08505': {'id': '1200505', 'name': 'Horta / Aeroporto', 'lat': 38.5211, 'lon': -28.7128, 'wmo_lat': 38.52114232, 'wmo_lon': -28.71283894, 'distance_km': 0.006},
    '08506': {'id': '1200506', 'name': 'Horta (Obs. Principe Alberto)', 'lat': 38.540781, 'lon': -28.63225, 'wmo_lat': 38.529772, 'wmo_lon': -28.628635, 'distance_km': 1.264},
    '08511': {'id': '1200511', 'name': 'Angra do Heroísmo', 'lat': 38.6659435, 'lon': -27.216567, 'wmo_lat': 38.65993, 'wmo_lon': -27.22424, 'distance_km': 0.942},
    '08512': {'id': '1200512', 'name': 'P. Delgada (Aeródromo)', 'lat': 37.74414, 'lon': -25.695305, 'wmo_lat': 37.74418, 'wmo_lon': -25.707954, 'distance_km': 1.112},
    '08513': {'id': '1210513', 'name': 'P. Delgada (Obs. A. Chaves)', 'lat': 37.7464, 'lon': -25.662283, 'wmo_lat': 37.746593, 'wmo_lon': -25.662619, 'distance_km': 0.036},
    '08515': {'id': '1200515', 'name': 'Santa Maria (Aeródromo)', 'lat': 36.967175, 'lon': -25.1679, 'wmo_lat': 36.973194, 'wmo_lon': -25.172794, 'distance_km': 0.798},
    '08521': {'id': '1200521', 'name': 'Santa Catarina (Aeródromo)', 'lat': 32.69688, 'lon': -16.77612, 'wmo_lat': 32.693167, 'wmo_lon': -16.776208, 'distance_km': 0.413},
    '08522': {'id': '1200522', 'name': 'Funchal', 'lat': 32.64786, 'lon': -16.888, 'wmo_lat': 32.647525, 'wmo_lon': -16.892483, 'distance_km': 0.421},
    '08524': {'id': '1200524', 'name': 'Porto Santo', 'lat': 33.074029, 'lon': -16.34868, 'wmo_lat': 33.071458, 'wmo_lon': -16.348483, 'distance_km': 0.286},
    '08533': {'id': '1200533', 'name': 'Sagres', 'lat': 37.012835, 'lon': -8.949089, 'wmo_lat': 37.012755, 'wmo_lon': -8.948913, 'distance_km': 0.018},
    '08535': {'id': '1200535', 'name': 'Lisboa (Geofísico)', 'lat': 38.719078, 'lon': -9.149722, 'wmo_lat': 38.719078, 'wmo_lon': -9.149722, 'distance_km': 0.0},
    '08541': {'id': '1200541', 'name': 'Sines', 'lat': 37.954504, 'lon': -8.838271, 'wmo_lat': 37.954523, 'wmo_lon': -8.838046, 'distance_km': 0.02},
    '08545': {'id': '1200545', 'name': 'Porto, Pedras Rubras (Aeródromo)', 'lat': 41.233502, 'lon': -8.681332, 'wmo_lat': 41.232227, 'wmo_lon': -8.67913, 'distance_km': 0.232},
    '08546': {'id': '1240546', 'name': 'Porto, Serra do Pilar', 'lat': 41.138519, 'lon': -8.6025, 'wmo_lat': 41.138425, 'wmo_lon': -8.602557, 'distance_km': 0.012},
    '08548': {'id': '1200548', 'name': 'Coimbra (Aeródromo)', 'lat': 40.150069, 'lon': -8.466692, 'wmo_lat': 40.157647, 'wmo_lon': -8.468511, 'distance_km': 0.857},
    '08550': {'id': '1210550', 'name': 'Coruche / Cruz Do Leão', 'lat': 39.07101, 'lon': -8.4, 'wmo_lat': 39.07136, 'wmo_lon': -8.40013, 'distance_km': 0.04},
    '08551': {'id': '1200551', 'name': 'Viana Castelo, Chafé', 'lat': 41.648875, 'lon': -8.804606, 'wmo_lat': 41.64882, 'wmo_lon': -8.804745, 'distance_km': 0.013},
    '08553': {'id': '1210553', 'name': 'Loulé / Cavalos De Caldeirão', 'lat': 37.3042, 'lon': -7.9534, 'wmo_lat': 37.30411, 'wmo_lon': -7.95299, 'distance_km': 0.038},
    '08554': {'id': '1200554', 'name': 'Faro (Aeródromo)', 'lat': 37.016579, 'lon': -7.971953, 'wmo_lat': 37.013165, 'wmo_lon': -7.96717, 'distance_km': 0.57},
    '08558': {'id': '1200558', 'name': 'Évora (C.Coordenação)', 'lat': 38.533364, 'lon': -7.883381, 'wmo_lat': 38.536544, 'wmo_lon': -7.887972, 'distance_km': 0.533},
    '08560': {'id': '1200560', 'name': 'Viseu (C.Coordenação)', 'lat': 40.714922, 'lon': -7.895922, 'wmo_lat': 40.714817, 'wmo_lon': -7.895942, 'distance_km': 0.012},
    '08562': {'id': '1200562', 'name': 'Beja', 'lat': 38.024931, 'lon': -7.867275, 'wmo_lat': 38.025728, 'wmo_lon': -7.867319, 'distance_km': 0.089},
    '08567': {'id': '1200567', 'name': 'Vila Real', 'lat': 41.274186, 'lon': -7.7171, 'wmo_lat': 41.274198, 'wmo_lon': -7.717088, 'distance_km': 0.002},
    '08568': {'id': '1200568', 'name': 'Penhas Douradas', 'lat': 40.411367, 'lon': -7.558653, 'wmo_lat': 40.411367, 'wmo_lon': -7.558653, 'distance_km': 0.0},
    '08570': {'id': '1200570', 'name': 'Castelo Branco', 'lat': 39.833394, 'lon': -7.466789, 'wmo_lat': 39.839444, 'wmo_lon': -7.478694, 'distance_km': 1.219},
    '08571': {'id': '1200571', 'name': 'Portalegre', 'lat': 39.295469, 'lon': -7.419969, 'wmo_lat': 39.29419, 'wmo_lon': -7.421202, 'distance_km': 0.177},
    '08575': {'id': '1200575', 'name': 'Bragança', 'lat': 41.803889, 'lon': -6.742839, 'wmo_lat': 41.803787, 'wmo_lon': -6.742837, 'distance_km': 0.011},
    'IPMA:11217160': {'id': '11217160', 'name': 'Santa Maria / Praia Formosa (DROTRH)', 'lat': 36.9542, 'lon': -25.0917},
    'IPMA:11217165': {'id': '11217165', 'name': 'Santa Maria / Maia (DROTRH)', 'lat': 36.9412, 'lon': -25.0176},
    'IPMA:11217217': {'id': '11217217', 'name': 'São Miguel / Santana (DROTRH)', 'lat': 37.8049, 'lon': -25.5618},
    'IPMA:11217225': {'id': '11217225', 'name': 'São Miguel / Sete Cidades (DROTRH)', 'lat': 37.8679, 'lon': -25.772},
    'IPMA:11217255': {'id': '11217255', 'name': 'São Miguel / Lagoa das Furnas (DROTRH)', 'lat': 37.7619, 'lon': -25.3291},
    'IPMA:11217370': {'id': '11217370', 'name': 'Terceira / Ribeira das Nove (DROTRH)', 'lat': 38.754, 'lon': -27.3245},
    'IPMA:11217372': {'id': '11217372', 'name': 'Terceira / Serra do Cume (DROTRH)', 'lat': 38.7002, 'lon': -27.1031},
    'IPMA:11217430': {'id': '11217430', 'name': 'Graciosa / Serra das Fontes (DROTRH)', 'lat': 39.0672, 'lon': -28.0038},
    'IPMA:11217510': {'id': '11217510', 'name': 'São Jorge / Pico do Areeiro (DROTRH)', 'lat': 38.6435, 'lon': -28.0591},
    'IPMA:11217625': {'id': '11217625', 'name': 'Pico / Cabeço do Teicho (DROTRH)', 'lat': 38.489, 'lon': -28.3534},
    'IPMA:11217645': {'id': '11217645', 'name': 'Pico / Cabecinho (DROTRH)', 'lat': 38.4338, 'lon': -28.1141},
    'IPMA:11217710': {'id': '11217710', 'name': 'Faial / Alto do Cabouco (DROTRH)', 'lat': 38.587, 'lon': -28.6992},
    'IPMA:11217730': {'id': '11217730', 'name': 'Faial / Cabeço Verde (DROTRH)', 'lat': 38.5843, 'lon': -28.7576},
    'IPMA:1200504': {'id': '1200504', 'name': 'Pico (Aeródromo)', 'lat': 38.55219, 'lon': -28.44137},
    'IPMA:1200507': {'id': '1200507', 'name': 'Graciosa (Aeródromo)', 'lat': 39.09036, 'lon': -28.02852},
    'IPMA:1200510': {'id': '1200510', 'name': 'São Jorge', 'lat': 38.66, 'lon': -28.17},
    'IPMA:1200531': {'id': '1200531', 'name': 'Cabo Carvoeiro', 'lat': 39.38, 'lon': -9.407378},
    'IPMA:1200559': {'id': '1200559', 'name': 'Viseu (Aeródromo)', 'lat': 40.72645, 'lon': -7.887472},
    'IPMA:1200576': {'id': '1200576', 'name': 'Bragança (Aeródromo)', 'lat': 41.857636, 'lon': -6.707964},
    'IPMA:1200843': {'id': '1200843', 'name': 'Évora (Aeródromo)', 'lat': 38.5296, 'lon': -7.8916},
    'IPMA:1210517': {'id': '1210517', 'name': 'Flores / Morro Alto', 'lat': 39.4633, 'lon': -31.2207},
    'IPMA:1210518': {'id': '1210518', 'name': 'São Miguel - Pico Santos De Cima', 'lat': 37.819, 'lon': -25.7512},
    'IPMA:1210520': {'id': '1210520', 'name': 'Ilhas selvagens', 'lat': 30.140595, 'lon': -15.869153},
    'IPMA:1210577': {'id': '1210577', 'name': 'Odemira, S.Teotónio', 'lat': 37.547108, 'lon': -8.728992},
    'IPMA:1210580': {'id': '1210580', 'name': 'Lisboa, Relógio', 'lat': 38.7618, 'lon': -9.1254},
    'IPMA:1210604': {'id': '1210604', 'name': 'V.N.Cerveira (Aeródromo)', 'lat': 41.966731, 'lon': -8.666761},
    'IPMA:1210605': {'id': '1210605', 'name': 'Monção, Valinha', 'lat': 42.06669, 'lon': -8.383347},
    'IPMA:1210606': {'id': '1210606', 'name': 'Lamas de Mouro, P.Ribeiro', 'lat': 42.033333, 'lon': -8.183333},
    'IPMA:1210611': {'id': '1210611', 'name': 'Montalegre', 'lat': 41.822767, 'lon': -7.787978},
    'IPMA:1210612': {'id': '1210612', 'name': 'Vinhais', 'lat': 41.8434, 'lon': -7.003442},
    'IPMA:1210615': {'id': '1210615', 'name': 'Ponte de Lima', 'lat': 41.750139, 'lon': -8.566714},
    'IPMA:1210616': {'id': '1210616', 'name': 'Chaves (Aeródromo)', 'lat': 41.725167, 'lon': -7.465408},
    'IPMA:1210619': {'id': '1210619', 'name': 'Cabril', 'lat': 41.716667, 'lon': -8.016667},
    'IPMA:1210622': {'id': '1210622', 'name': 'Braga, Merelim', 'lat': 41.566781, 'lon': -8.450031},
    'IPMA:1210625': {'id': '1210625', 'name': 'Guimarães', 'lat': 41.4289, 'lon': -8.3178},
    'IPMA:1210630': {'id': '1210630', 'name': 'Cabeceiras de Basto', 'lat': 41.533333, 'lon': -7.966667},
    'IPMA:1210632': {'id': '1210632', 'name': 'Mirandela', 'lat': 41.514786, 'lon': -7.190839},
    'IPMA:1210633': {'id': '1210633', 'name': 'Macedo Cavaleiros, Bagueixe', 'lat': 41.566667, 'lon': -6.783333},
    'IPMA:1210635': {'id': '1210635', 'name': 'Miranda do Douro', 'lat': 41.516667, 'lon': -6.283333},
    'IPMA:1210637': {'id': '1210637', 'name': 'Mogadouro', 'lat': 41.333333, 'lon': -6.733333},
    'IPMA:1210643': {'id': '1210643', 'name': 'Paços Ferreira', 'lat': 41.27365, 'lon': -8.38012},
    'IPMA:1210644': {'id': '1210644', 'name': 'Carrazêda de Ansiães', 'lat': 41.233333, 'lon': -7.283333},
    'IPMA:1210649': {'id': '1210649', 'name': 'S. Gens', 'lat': 41.18445, 'lon': -8.64445},
    'IPMA:1210654': {'id': '1210654', 'name': 'Moncorvo', 'lat': 41.183333, 'lon': -7.016667},
    'IPMA:1210655': {'id': '1210655', 'name': 'Pinhão, Santa Bárbara', 'lat': 41.172775, 'lon': -7.548972},
    'IPMA:1210657': {'id': '1210657', 'name': 'Luzim', 'lat': 41.14585, 'lon': -8.249033},
    'IPMA:1210659': {'id': '1210659', 'name': 'Espinho/Aeródromo', 'lat': 40.97374, 'lon': -8.6434},
    'IPMA:1210663': {'id': '1210663', 'name': 'Moimenta da Beira', 'lat': 40.983333, 'lon': -7.6},
    'IPMA:1210665': {'id': '1210665', 'name': 'Mêda', 'lat': 40.9689, 'lon': -7.2569},
    'IPMA:1210666': {'id': '1210666', 'name': 'Trancoso, Bandarra', 'lat': 40.783333, 'lon': -7.366667},
    'IPMA:1210669': {'id': '1210669', 'name': 'Arouca', 'lat': 40.933333, 'lon': -8.25},
    'IPMA:1210671': {'id': '1210671', 'name': 'F. Castelo Rodrigo, V.Torpim', 'lat': 40.75, 'lon': -6.883333},
    'IPMA:1210683': {'id': '1210683', 'name': 'Guarda', 'lat': 40.533333, 'lon': -7.266667},
    'IPMA:1210685': {'id': '1210685', 'name': 'Nelas', 'lat': 40.516667, 'lon': -7.85},
    'IPMA:1210686': {'id': '1210686', 'name': 'Pampilhosa da Serra, Fajão', 'lat': 40.145653, 'lon': -7.92704},
    'IPMA:1210687': {'id': '1210687', 'name': 'Covilhã (Aeródromo)', 'lat': 40.264309, 'lon': -7.482302},
    'IPMA:1210690': {'id': '1210690', 'name': 'Aldeia Souto (Q. Lageosa)', 'lat': 40.354258, 'lon': -7.389311},
    'IPMA:1210697': {'id': '1210697', 'name': 'Lousã (Aeródromo)', 'lat': 40.143922, 'lon': -8.244066},
    'IPMA:1210698': {'id': '1210698', 'name': 'Fundão', 'lat': 40.140636, 'lon': -7.553628},
    'IPMA:1210702': {'id': '1210702', 'name': 'Aveiro (Universidade)', 'lat': 40.635297, 'lon': -8.659583},
    'IPMA:1210704': {'id': '1210704', 'name': 'Dunas de Mira', 'lat': 40.445955, 'lon': -8.761681},
    'IPMA:1210705': {'id': '1210705', 'name': 'Anadia', 'lat': 40.438852, 'lon': -8.439996},
    'IPMA:1210707': {'id': '1210707', 'name': 'Coimbra, Bencanta', 'lat': 40.213469, 'lon': -8.455153},
    'IPMA:1210713': {'id': '1210713', 'name': 'Figueira da Foz, Vila Verde', 'lat': 40.139764, 'lon': -8.805945},
    'IPMA:1210716': {'id': '1210716', 'name': 'Ansião', 'lat': 39.9, 'lon': -8.4},
    'IPMA:1210718': {'id': '1210718', 'name': 'Leiria (Aeródromo)', 'lat': 39.780553, 'lon': -8.818166},
    'IPMA:1210721': {'id': '1210721', 'name': 'São Pedro de Moel', 'lat': 39.763619, 'lon': -9.030589},
    'IPMA:1210723': {'id': '1210723', 'name': 'Ourém / Fátima', 'lat': 39.6217, 'lon': -8.6489},
    'IPMA:1210724': {'id': '1210724', 'name': 'Tomar, Valdonas', 'lat': 39.6, 'lon': -8.366667},
    'IPMA:1210726': {'id': '1210726', 'name': 'Alcobaça', 'lat': 39.516667, 'lon': -8.966667},
    'IPMA:1210729': {'id': '1210729', 'name': 'Rio Maior', 'lat': 39.35, 'lon': -8.933333},
    'IPMA:1210734': {'id': '1210734', 'name': 'Santarém, Fonte Boa', 'lat': 39.201216, 'lon': -8.736656},
    'IPMA:1210735': {'id': '1210735', 'name': 'Chamusca / Chouto', 'lat': 39.27, 'lon': -8.3508},
    'IPMA:1210739': {'id': '1210739', 'name': 'Torres Vedras, Dois Portos', 'lat': 39.043894, 'lon': -9.179},
    'IPMA:1210744': {'id': '1210744', 'name': 'Coruche', 'lat': 38.940967, 'lon': -8.510736},
    'IPMA:1210746': {'id': '1210746', 'name': 'Santa Cruz (Aeródromo)', 'lat': 39.125942, 'lon': -9.379039},
    'IPMA:1210747': {'id': '1210747', 'name': 'Sintra, Colares', 'lat': 38.8126, 'lon': -9.46},
    'IPMA:1210750': {'id': '1210750', 'name': 'Cabo da Roca', 'lat': 38.78171, 'lon': -9.497536},
    'IPMA:1210752': {'id': '1210752', 'name': 'Sintra/Tapada do Mouco', 'lat': 38.781669, 'lon': -9.400398},
    'IPMA:1210762': {'id': '1210762', 'name': 'Lisboa, Tapada da Ajuda', 'lat': 38.709561, 'lon': -9.182825},
    'IPMA:1210765': {'id': '1210765', 'name': 'Cabo Raso', 'lat': 38.709008, 'lon': -9.485383},
    'IPMA:1210766': {'id': '1210766', 'name': 'Barreiro, Lavradio', 'lat': 38.674486, 'lon': -9.047661},
    'IPMA:1210767': {'id': '1210767', 'name': 'Pegões', 'lat': 38.65079, 'lon': -8.63503},
    'IPMA:1210770': {'id': '1210770', 'name': 'Setúbal', 'lat': 38.54846, 'lon': -8.890771},
    'IPMA:1210773': {'id': '1210773', 'name': 'Almada, P.Rainha', 'lat': 38.617111, 'lon': -9.212804},
    'IPMA:1210776': {'id': '1210776', 'name': 'Alcácer do Sal, Barrosinha', 'lat': 38.366667, 'lon': -8.483333},
    'IPMA:1210782': {'id': '1210782', 'name': 'Odemira - Vila Nova de Milfontes', 'lat': 37.726755, 'lon': -8.792547},
    'IPMA:1210783': {'id': '1210783', 'name': 'Alvalade', 'lat': 37.946806, 'lon': -8.394504},
    'IPMA:1210785': {'id': '1210785', 'name': 'Ourique / Santana Da Serra', 'lat': 37.5025, 'lon': -8.3019},
    'IPMA:1210787': {'id': '1210787', 'name': 'Odemira - Sabóia', 'lat': 37.496209, 'lon': -8.500777},
    'IPMA:1210788': {'id': '1210788', 'name': 'Zambujeira', 'lat': 37.581958, 'lon': -8.742869},
    'IPMA:1210789': {'id': '1210789', 'name': 'Aljezur', 'lat': 37.316753, 'lon': -8.800017},
    'IPMA:1210790': {'id': '1210790', 'name': 'Fóia', 'lat': 37.3143, 'lon': -8.595733},
    'IPMA:1210791': {'id': '1210791', 'name': 'Aljezur - Rogil', 'lat': 37.373399, 'lon': -8.79572},
    'IPMA:1210793': {'id': '1210793', 'name': 'Silves - São Marcos da Serra', 'lat': 37.36031, 'lon': -8.37207},
    'IPMA:1210800': {'id': '1210800', 'name': 'Sabugal, Martim Rei', 'lat': 40.339181, 'lon': -7.036933},
    'IPMA:1210803': {'id': '1210803', 'name': 'Zebreira', 'lat': 39.866667, 'lon': -7.016667},
    'IPMA:1210806': {'id': '1210806', 'name': 'Proença-a-Nova, P.Moitas', 'lat': 39.733333, 'lon': -7.866667},
    'IPMA:1210812': {'id': '1210812', 'name': 'Alvega', 'lat': 39.466667, 'lon': -8.05},
    'IPMA:1210824': {'id': '1210824', 'name': 'Avis, Benavila', 'lat': 39.1, 'lon': -7.866667},
    'IPMA:1210826': {'id': '1210826', 'name': 'Mora', 'lat': 38.94068, 'lon': -8.16406},
    'IPMA:1210835': {'id': '1210835', 'name': 'Elvas', 'lat': 38.8908, 'lon': -7.139761},
    'IPMA:1210837': {'id': '1210837', 'name': 'Estremoz', 'lat': 38.866667, 'lon': -7.516667},
    'IPMA:1210840': {'id': '1210840', 'name': 'Reguengos, S. P. do Corval', 'lat': 38.484866, 'lon': -7.472917},
    'IPMA:1210846': {'id': '1210846', 'name': 'Montemor-O-Novo', 'lat': 38.6451, 'lon': -8.1991},
    'IPMA:1210847': {'id': '1210847', 'name': 'Viana do Alentejo', 'lat': 38.331919, 'lon': -8.045539},
    'IPMA:1210848': {'id': '1210848', 'name': 'Portel, Oriola', 'lat': 38.316667, 'lon': -7.866667},
    'IPMA:1210851': {'id': '1210851', 'name': 'Amareleja', 'lat': 38.2007, 'lon': -7.2261},
    'IPMA:1210861': {'id': '1210861', 'name': 'Almodôvar - Pico do Mu', 'lat': 37.37083, 'lon': -8.080301},
    'IPMA:1210863': {'id': '1210863', 'name': 'Mértola, Vale Formoso', 'lat': 37.75, 'lon': -7.55},
    'IPMA:1210864': {'id': '1210864', 'name': 'Castro Verde, N.Corvo', 'lat': 37.576558, 'lon': -7.972114},
    'IPMA:1210865': {'id': '1210865', 'name': 'Alcoutim, Mart.Longo', 'lat': 37.433333, 'lon': -7.766667},
    'IPMA:1210866': {'id': '1210866', 'name': 'Vila Real de S. António', 'lat': 37.187106, 'lon': -7.416325},
    'IPMA:1210867': {'id': '1210867', 'name': 'Castro Marim (RN Sapal)', 'lat': 37.216667, 'lon': -7.45},
    'IPMA:1210874': {'id': '1210874', 'name': 'Albufeira', 'lat': 37.0935, 'lon': -8.262},
    'IPMA:1210878': {'id': '1210878', 'name': 'Portimão (Aeródromo)', 'lat': 37.149167, 'lon': -8.581389},
    'IPMA:1210881': {'id': '1210881', 'name': 'Olhão, EPPO', 'lat': 37.033, 'lon': -7.821},
    'IPMA:1210883': {'id': '1210883', 'name': 'Tavira', 'lat': 37.12167, 'lon': -7.620504},
    'IPMA:1210907': {'id': '1210907', 'name': 'Faja / Ilha das Flores', 'lat': 39.45328, 'lon': -31.2647},
    'IPMA:1210932': {'id': '1210932', 'name': 'S. Miguel, Nordeste', 'lat': 37.83256, 'lon': -25.150108},
    'IPMA:1210956': {'id': '1210956', 'name': 'Madeira, Porto Moniz', 'lat': 32.867477, 'lon': -17.171373},
    'IPMA:1210960': {'id': '1210960', 'name': 'Madeira, S. Jorge, Santana', 'lat': 32.834469, 'lon': -16.906219},
    'IPMA:1210965': {'id': '1210965', 'name': 'Madeira, Santana', 'lat': 32.808238, 'lon': -16.886417},
    'IPMA:1210967': {'id': '1210967', 'name': 'Madeira, São Vicente', 'lat': 32.800183, 'lon': -17.044722},
    'IPMA:1210970': {'id': '1210970', 'name': 'Madeira, Bica da Cana', 'lat': 32.756469, 'lon': -17.057689},
    'IPMA:1210972': {'id': '1210972', 'name': 'Madeira, Pico Alto', 'lat': 32.693491, 'lon': -16.903955},
    'IPMA:1210973': {'id': '1210973', 'name': 'Madeira, Areeiro', 'lat': 32.716667, 'lon': -16.916667},
    'IPMA:1210974': {'id': '1210974', 'name': 'Madeira, Pico do Areeiro', 'lat': 32.735107, 'lon': -16.928271},
    'IPMA:1210975': {'id': '1210975', 'name': 'Madeira, Santo da Serra', 'lat': 32.725897, 'lon': -16.816822},
    'IPMA:1210976': {'id': '1210976', 'name': 'Madeira, Monte', 'lat': 32.675833, 'lon': -16.906944},
    'IPMA:1210977': {'id': '1210977', 'name': 'Madeira, Cancela', 'lat': 32.645006, 'lon': -16.86575},
    'IPMA:1210978': {'id': '1210978', 'name': 'Madeira, S. Lourenço', 'lat': 32.747, 'lon': -16.706},
    'IPMA:1210980': {'id': '1210980', 'name': 'Madeira, Lombo da Terça', 'lat': 32.831, 'lon': -17.202},
    'IPMA:1210984': {'id': '1210984', 'name': 'Madeira, Quinta Grande', 'lat': 32.662972, 'lon': -17.015036},
    'IPMA:1210986': {'id': '1210986', 'name': 'Ponta do Sol/Lugar de Baixo', 'lat': 32.681502, 'lon': -17.104167},
    'IPMA:1210987': {'id': '1210987', 'name': 'Prazeres (Calheta)', 'lat': 32.757205, 'lon': -17.201551},
    'IPMA:1210990': {'id': '1210990', 'name': 'Madeira, Calheta', 'lat': 32.813842, 'lon': -17.263214},
    'IPMA:1240566': {'id': '1240566', 'name': 'Vila Real (Cidade)', 'lat': 41.308981, 'lon': -7.740522},
    'IPMA:1240610': {'id': '1240610', 'name': 'Viana do Castelo', 'lat': 41.695, 'lon': -8.82916},
    'IPMA:1240675': {'id': '1240675', 'name': 'Viseu (Cidade)', 'lat': 40.662738, 'lon': -7.903969},
    'IPMA:1240820': {'id': '1240820', 'name': 'Portalegre (cidade)', 'lat': 39.267544, 'lon': -7.420883},
    'IPMA:1240903': {'id': '1240903', 'name': 'Porto, Massarelos', 'lat': 41.15257, 'lon': -8.62598},
    'IPMA:1240916': {'id': '1240916', 'name': 'Leiria', 'lat': 39.744764, 'lon': -8.810466},
    'IPMA:1240929': {'id': '1240929', 'name': 'Setúbal, Areias', 'lat': 38.548467, 'lon': -8.890661},
    'IPMA:1240935': {'id': '1240935', 'name': 'Amadora', 'lat': 38.757579, 'lon': -9.24244},
    'IPMA:1240971': {'id': '1240971', 'name': 'Madeira, Funchal, Lido', 'lat': 32.63655, 'lon': -16.935592},
    'IPMA:1259201': {'id': '1259201', 'name': 'Lousã/Trevim', 'lat': 40.093285, 'lon': -8.179042},
    'IPMA:1259202': {'id': '1259202', 'name': 'Lousã/Candal', 'lat': 40.080908, 'lon': -8.204845},
    'IPMA:1259203': {'id': '1259203', 'name': 'Seia/Aeródromo', 'lat': 40.455171, 'lon': -7.686148},
    'IPMA:1259204': {'id': '1259204', 'name': 'Seia/Senhora do Espinheiro', 'lat': 40.412775, 'lon': -7.673406},
    'IPMA:5210758': {'id': '5210758', 'name': 'Alcochete / Campo Tiro', 'lat': 38.7627, 'lon': -8.7825},
    'IPMA:6210817': {'id': '6210817', 'name': 'Ponte de Sôr / Aeródromo', 'lat': 39.21536, 'lon': -8.05417},
    'IPMA:6210872': {'id': '6210872', 'name': 'Loulé (CML)', 'lat': 37.129946, 'lon': -8.065236},
    'IPMA:6210879': {'id': '6210879', 'name': 'Portimão (Praia da Rocha)', 'lat': 37.116705, 'lon': -8.529463},
    'IPMA:6211211': {'id': '6211211', 'name': 'Monção - Guimil (CIM)', 'lat': 42.042944, 'lon': -8.421872},
    'IPMA:6211212': {'id': '6211212', 'name': 'Vila Nova De Cerveira- Alto Pena (CIM)', 'lat': 41.920056, 'lon': -8.711917},
    'IPMA:6211213': {'id': '6211213', 'name': 'Paredes De Coura - Vascões (CIM)', 'lat': 41.913444, 'lon': -8.492111},
    'IPMA:6211214': {'id': '6211214', 'name': 'Ponte Da Barca - Lindoso (CIM)', 'lat': 41.872525, 'lon': -8.192542},
    'IPMA:6211215': {'id': '6211215', 'name': 'Caminha - Agra De Baixo (CIM)', 'lat': 41.847817, 'lon': -8.715642},
    'IPMA:6211216': {'id': '6211216', 'name': 'Arcos De Valdevez - Heliporto (CIM)', 'lat': 41.831, 'lon': -8.44375},
    'IPMA:6211217': {'id': '6211217', 'name': 'Viana Do Castelo - Fonte Louçã (CIM)', 'lat': 41.745722, 'lon': -8.815306},
    'IPMA:6211218': {'id': '6211218', 'name': 'Ponte De Lima - Anais (CIM)', 'lat': 41.698083, 'lon': -8.522444},
    'IPMA:6212121': {'id': '6212121', 'name': 'Terras de Bouro/Barral (CIM)', 'lat': 41.702253, 'lon': -8.318086},
    'IPMA:6212122': {'id': '6212122', 'name': 'Amares Caldelas (CIM)', 'lat': 41.667964, 'lon': -8.379778},
    'IPMA:6212123': {'id': '6212123', 'name': 'Vila Verde (CIM)', 'lat': 41.646861, 'lon': -8.433981},
    'IPMA:6212124': {'id': '6212124', 'name': 'Braga (CIM)', 'lat': 41.535683, 'lon': -8.425147},
    'IPMA:6212125': {'id': '6212125', 'name': 'Barcelos (CIM)', 'lat': 41.529375, 'lon': -8.627053},
    'IPMA:6212126': {'id': '6212126', 'name': 'Esposende (CIM)', 'lat': 41.526456, 'lon': -8.779844},
    'IPMA:6212410': {'id': '6212410', 'name': 'Vila Nova Famalicão (CIM)', 'lat': 41.3882, 'lon': -8.52185},
    'IPMA:6213011': {'id': '6213011', 'name': 'Aguiar da Beira (CIM)', 'lat': 40.812036, 'lon': -7.533719},
    'IPMA:6213012': {'id': '6213012', 'name': 'Carregal do Sal (CIM)', 'lat': 40.467181, 'lon': -7.926264},
    'IPMA:6213013': {'id': '6213013', 'name': 'Castro Daire / Mézio (CIM)', 'lat': 40.980861, 'lon': -7.883189},
    'IPMA:6213014': {'id': '6213014', 'name': 'Mangualde / Chãs de Tavares  (CIM)', 'lat': 40.610961, 'lon': -7.608389},
    'IPMA:6213015': {'id': '6213015', 'name': 'Nelas / Vilar Seco (CIM)', 'lat': 40.565772, 'lon': -7.836933},
    'IPMA:6213016': {'id': '6213016', 'name': 'Oliveira de Frades (CIM)', 'lat': 40.716925, 'lon': -8.201339},
    'IPMA:6213017': {'id': '6213017', 'name': 'Penalva do Castelo (CIM)', 'lat': 40.657064, 'lon': -7.696553},
    'IPMA:6213018': {'id': '6213018', 'name': 'São Pedro do Sul (CIM)', 'lat': 40.830319, 'lon': -8.115681},
    'IPMA:6213019': {'id': '6213019', 'name': 'Santa Comba Dão (CIM)', 'lat': 40.396447, 'lon': -8.139964},
    'IPMA:6213020': {'id': '6213020', 'name': 'Satão (CIM)', 'lat': 40.760728, 'lon': -7.720197},
    'IPMA:6213021': {'id': '6213021', 'name': 'Tondela, Caramulinho (CIM)', 'lat': 40.545753, 'lon': -8.208297},
    'IPMA:6213022': {'id': '6213022', 'name': 'Vila Nova de Paiva (CIM)', 'lat': 40.85595, 'lon': -7.727164},
    'IPMA:6213023': {'id': '6213023', 'name': 'Vouzela (CIM)', 'lat': 40.6742, 'lon': -8.1334},
    'IPMA:6213024': {'id': '6213024', 'name': 'Viseu / Torredeita (CIM)', 'lat': 40.674242, 'lon': -8.133442},
    'IPMA:6213611': {'id': '6213611', 'name': 'Arganil / Aeródromo (CIM)', 'lat': 40.274578, 'lon': -7.974399},
    'IPMA:6213612': {'id': '6213612', 'name': 'Cantanhede / Fonte Dom Pedro (CIM)', 'lat': 40.341894, 'lon': -8.577613},
    'IPMA:6213613': {'id': '6213613', 'name': 'Coimbra / Mata de São Pedro (CIM)', 'lat': 40.330787, 'lon': -8.374887},
    'IPMA:6213614': {'id': '6213614', 'name': 'Góis / Quinta da Ribeira (CIM)', 'lat': 40.171642, 'lon': -8.103238},
    'IPMA:6213615': {'id': '6213615', 'name': 'Mealhada / Quinta do Vale (CIM)', 'lat': 40.373343, 'lon': -8.438843},
    'IPMA:6213616': {'id': '6213616', 'name': 'Mortágua / Aeródromo (CIM)', 'lat': 40.426239, 'lon': -8.232142},
    'IPMA:6213617': {'id': '6213617', 'name': 'Penacova / Hombres (CIM)', 'lat': 40.280921, 'lon': -8.198685},
    'IPMA:6213618': {'id': '6213618', 'name': 'Penela / Serra do Espinhal (CIM)', 'lat': 40.028817, 'lon': -8.334616},
    'IPMA:6213619': {'id': '6213619', 'name': 'Vila Nova de Poiares (CIM)', 'lat': 40.211411, 'lon': -8.241995},
    'IPMA:6213620': {'id': '6213620', 'name': 'Oliveira do Hospital (CIM)', 'lat': 40.413306, 'lon': -7.867972},
    'IPMA:6213621': {'id': '6213621', 'name': 'Soure (CIM)', 'lat': 40.02927, 'lon': -8.504909},
    'IPMA:6214119': {'id': '6214119', 'name': 'Pedrógão Grande (CMPG)', 'lat': 39.926573, 'lon': -8.150912},
    'IPMA:6215302': {'id': '6215302', 'name': 'Lisboa, Carnide (CML)', 'lat': 38.7751, 'lon': -9.1855},
    'IPMA:6215360': {'id': '6215360', 'name': 'Oeiras / Vila Fria (CMO)', 'lat': 38.723954, 'lon': -9.293926},
    'IPMA:7240919': {'id': '7240919', 'name': 'Lisboa, Amoreiras (LFCL)', 'lat': 38.7239, 'lon': -9.1649},
}


HOURS = (6, 12, 24)
CACHE_HOURS = 75  # 48 h of selectable reference + 24 h accumulation and margin.
MAX_DECODED_BYTES = 2_000_000
MAX_WIRE_BYTES = 500_000


def fmt(t):
    return t.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def hour(t, now):
    """Only explicit UTC whole hours; IPMA's documented no-offset keys are UTC."""
    if not isinstance(t, str):
        return None
    try:
        x = datetime.fromisoformat(t.replace('Z', '+00:00'))
        x = x.replace(tzinfo=timezone.utc) if x.tzinfo is None else x.astimezone(timezone.utc)
        if x.minute or x.second or x.microsecond or x > now:
            return None
        return x
    except (ValueError, OverflowError):
        return None


def valid_mm(v):
    return type(v) in (float, int) and math.isfinite(v) and 0 <= v < 1000


def fetch_ipma():
    request = Request(IPMA_URL, headers={
        'User-Agent': 'MeteoFox/4.0 weather viewer (+IPMA attribution)',
        'Accept': 'application/json', 'Accept-Encoding': 'gzip',
    })
    with urlopen(request, timeout=22) as response:
        if response.status != 200:
            raise RuntimeError(f'IPMA HTTP {response.status}')
        wire = response.read(MAX_WIRE_BYTES + 1)
        if len(wire) > MAX_WIRE_BYTES:
            raise ValueError('IPMA response too large')
        encoding = response.headers.get('Content-Encoding', '').lower()
        if encoding == 'gzip':
            with gzip.GzipFile(fileobj=io.BytesIO(wire)) as gz:
                data = gz.read(MAX_DECODED_BYTES + 1)
        elif encoding in ('', 'identity'):
            data = wire
        else:
            raise ValueError('Unsupported IPMA encoding')
        if len(data) > MAX_DECODED_BYTES:
            raise ValueError('IPMA data too large')
    payload = json.loads(data)
    if not isinstance(payload, dict) or not payload:
        raise ValueError('Invalid IPMA observations')
    return payload


def ipma_cache(existing, payload, now):
    cutoff = now - timedelta(hours=CACHE_HOURS)
    old = existing.get('ipma_hourly') or {}
    cache = {code: {fmt(t): v for k, v in (old.get(code) or {}).items()
                    if (t := hour(k, now)) is not None and t >= cutoff and valid_mm(v)}
             for code in IPMA_STATIONS}
    if payload is None:
        return cache
    if not isinstance(payload, dict):
        raise ValueError('Invalid IPMA observations')
    for key, block in payload.items():
        t = hour(key, now)
        if t is None or t < cutoff or not isinstance(block, dict):
            continue
        stamp = fmt(t)
        for code, meta in IPMA_STATIONS.items():
            item = block.get(meta['id'])
            # Explicit null/-99 is missing. Do not retain a previous estimate
            # when the API corrects a given hour to NODATA.
            if meta['id'] not in block:
                continue
            v = item.get('precAcumulada') if isinstance(item, dict) else None
            if valid_mm(v):
                cache[code][stamp] = v
            else:
                cache[code].pop(stamp, None)
    return cache


def ipma_total(cache, code, end, hours):
    values = cache.get(code, {})
    vals = [values.get(fmt(end-timedelta(hours=i))) for i in range(hours)]
    if not all(valid_mm(v) for v in vals):
        return None
    meta = IPMA_STATIONS[code]
    result = {
        'mm': float(sum(Decimal(str(v)) for v in vals)),
        'hours': hours, 'utc': fmt(end), 'trace': False, 'method': 'calculated',
        'components': hours, 'quality': 'COMPLETE', 'source': 'IPMA',
    }
    # For independent IPMA stations the station itself already contains these
    # metadata; only paired stations need source-specific marker coordinates.
    if not code.startswith('IPMA:'):
        result.update(ipma_id=meta['id'], ipma_station=meta['name'], lat=meta['lat'], lon=meta['lon'])
    return result


def good(p, reference, hours):
    return isinstance(p, dict) and not p.get('suspect') and p.get('hours') == hours and p.get('utc') == reference and (
        p.get('trace') is True or (type(p.get('mm')) in (int,float) and math.isfinite(p['mm']) and p['mm']>=0))


def source_rank(p):
    # Rank the observation itself, not the provider. A measured full-period
    # value is preferable to a reconstructed total; partial/lower-bound and
    # rounding-flagged values are less informative than complete values.
    return (bool(p.get('lower_bound')), p.get('quality') == 'ROUNDING',
            p.get('method') != 'reported', p.get('components', 1))


def choose_period(syn, ipma, reference, hours):
    candidates = []
    for value, source in ((syn, 'OGIMET SYNOP'), (ipma, 'IPMA')):
        if good(value, reference, hours):
            candidates.append({**{k:v for k,v in value.items() if k != 'alternative'}, 'source':source})
    if not candidates:
        return {**syn, 'source':'OGIMET SYNOP'} if syn and syn.get('suspect') else None
    # Equal ranking: stable alphabetical source tie-break, not a preferred feed.
    candidates.sort(key=lambda p: (source_rank(p), p['source']))
    chosen = candidates[0]
    if len(candidates) > 1:
        chosen['alternative'] = candidates[1]
    return chosen


def merged_snapshot(existing, incoming, payload, stations, coords, now):
    """Select complete period from one source, at exactly the selected end time."""
    hourly = ipma_cache(existing, payload, now)
    old = {s['station']: s for s in existing.get('stations', [])}
    fresh = {s['station']: s for s in incoming.get('stations', [])}
    synref = hour(incoming.get('reference_utc'), now)
    oldref = hour(existing.get('reference_utc'), now)
    ipref = max((hour(k, now) for code, values in hourly.items() for k in values if ipma_total(hourly,code,hour(k,now),6)), default=None)
    # Both networks advance the common reference independently. Retain the
    # usual three-hour historical grid plus the newest complete hourly period.
    latest = max((x for x in (oldref, synref, ipref) if x is not None), default=None)
    if latest is None:
        return existing
    last = fmt(latest)
    standard = latest.replace(hour=latest.hour//3*3)
    refs = {last, *(fmt(standard-timedelta(hours=3*i)) for i in range(17))}
    # Preserve genuine older reports during an outage instead of replacing them
    # with a 48 h grid of empty times. Cap to 17 additional observed references.
    historical = sorted({t for s in old.values() for t, periods in s.get('history', {}).items()
                         if periods and hour(t, now) is not None and t not in refs}, reverse=True)
    refs.update(historical[:17])
    refs = sorted(refs, reverse=True)
    result_stations = []
    # Keep the original stations; add every known IPMA station and every
    # verified Portuguese OGIMET station with observations, without duplicate
    # entries for audited pairs.
    all_stations = dict(stations)
    all_stations.update({code:meta['name'] for code,meta in IPMA_STATIONS.items() if code not in all_stations})
    all_stations.update({code:s.get('name',code) for code,s in {**old,**fresh}.items()
                         if code not in all_stations and s.get('latest_utc')})
    for code, name in all_stations.items():
        previous, current = old.get(code, {}), fresh.get(code, {})
        out = {k: v for k, v in current.items() if k not in ('history','periods','latest_utc')}
        out.update(station=code, name=name)
        if code in coords:
            out.update(lat=coords[code][0], lon=coords[code][1])
        elif code in IPMA_STATIONS:
            meta = IPMA_STATIONS[code]
            out.update(lat=meta.get('wmo_lat',meta['lat']), lon=meta.get('wmo_lon',meta['lon']))
        elif previous.get('lat') is not None and previous.get('lon') is not None:
            out.update(lat=previous['lat'],lon=previous['lon'])
        if code in IPMA_STATIONS:
            meta=IPMA_STATIONS[code]
            out.update(ipma_id=meta['id'],ipma_station=meta['name'])
        out['wmo'] = None if code.startswith('IPMA:') else code
        synlast = max((t for t in (previous.get('synop_latest_utc') if 'synop_latest_utc' in previous else previous.get('latest_utc'),
                                   current.get('latest_utc')) if hour(t, now) is not None), default=None)
        iplatest = max(hourly.get(code, {}), default=None)
        out['synop_latest_utc'], out['ipma_latest_utc'] = synlast, iplatest
        out['latest_utc'] = max((t for t in (synlast, iplatest) if t), default=None)
        out['latest_source'] = 'OGIMET / IPMA' if iplatest and synlast == iplatest else 'IPMA' if iplatest and (not synlast or iplatest > synlast) else 'OGIMET SYNOP' if synlast else None
        out['reports'] = current.get('reports', previous.get('reports', 0))
        out['dry_reports'] = current.get('dry_reports', previous.get('dry_reports', 0))
        out['history'] = {}
        for ref in refs:
            end = hour(ref, now)
            prior = previous.get('history', {}).get(ref, {})
            new = current.get('history', {}).get(ref, {})
            selected = {}
            for h in HOURS:
                k = str(h)
                candidate = new.get(k)
                older = prior.get(k)
                # Keep both observations when they cover exactly the same interval.
                old_syn = older if older and older.get('source') != 'IPMA' else (older or {}).get('alternative')
                syn = candidate if candidate is not None else (old_syn if old_syn and old_syn.get('source') != 'IPMA' else None)
                ip = ipma_total(hourly, code, end, h) if code in IPMA_STATIONS else None
                if ip is None and end < now-timedelta(hours=CACHE_HOURS):
                    old_ip = older if older and older.get('source') == 'IPMA' else (older or {}).get('alternative')
                    if old_ip and old_ip.get('source') == 'IPMA':
                        ip = old_ip
                chosen = choose_period(syn, ip, ref, h)
                if chosen is not None:
                    selected[k] = chosen
            out['history'][ref] = selected
        out['periods'] = out['history'].get(last, {})
        result_stations.append(out)
    proven_synrefs=[t for t in (incoming.get('reference_utc'),existing.get('synop_reference_utc'),existing.get('reference_utc') if existing.get('source') == 'OGIMET getsynop' else None) if hour(t,now) is not None]
    return {
        'source': 'OGIMET SYNOP + IPMA', 'decoder_version': 7,
        'checked_utc': fmt(now), 'reference_utc': last, 'references_utc': refs,
        'synop_reference_utc': max(proven_synrefs,default=None),
        'ipma_reference_utc': max((t for v in hourly.values() for t in v), default=None),
        'ipma_hourly': hourly, 'stations': result_stations,
    }
