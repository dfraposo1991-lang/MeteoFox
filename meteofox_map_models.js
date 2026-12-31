(()=>{
const map=appMap, by=id=>document.getElementById(id),bar=by('mfModelBar'),btn=by('tracado');
const models={f:'IFS',a:'AIFS',g:'GFS',i:'ICON'};
const ids={a:'aifs_single',g:'gfs',i:'icon_global'};
const {names,regularSampler,iconSampler}=window.MeteoFoxGrid;
const oldA=[[22.5,-49],[50.5,19]],previousA=[[22.5,-49],[65,25]],newA=[[17,-49],[65,30]],areaB=[[36.9,-10],[42.2,-6]];
// Continental Portugal, Natural Earth 1:10m admin_0_countries (public domain).
// The national border is a visual overlay only. Data covers all of Area B.
const mainland=[[-7.10486,38.82719],[-7.15101,38.81929],[-7.16062,38.8129],[-7.1662,38.80342],[-7.17974,38.79089],[-7.19643,38.77999],[-7.21152,38.77536],[-7.27043,38.73751],[-7.28407,38.71325],[-7.29095,38.67909],[-7.29296,38.65627],[-7.29095,38.63816],[-7.28604,38.63191],[-7.27353,38.62539],[-7.27043,38.6177],[-7.27586,38.60382],[-7.31771,38.55625],[-7.3358,38.50587],[-7.34562,38.49414],[-7.33409,38.48101],[-7.33518,38.46944],[-7.34484,38.45833],[-7.35921,38.44636],[-7.34552,38.44096],[-7.31715,38.42458],[-7.21136,38.31753],[-7.19633,38.29216],[-7.16718,38.27208],[-7.12687,38.1909],[-7.10351,38.17359],[-7.08832,38.17338],[-7.06305,38.17754],[-7.03871,38.18622],[-7.02641,38.19963],[-7.01815,38.19803],[-6.9921,38.20428],[-6.9642,38.20614],[-6.9475,38.19664],[-6.95763,38.16816],[-6.96549,38.15333],[-6.97898,38.11995],[-6.99763,38.08961],[-7.00636,38.05933],[-7.01577,38.04683],[-7.02398,38.02256],[-7.04936,38.02021],[-7.10594,38.03866],[-7.12326,38.04001],[-7.13199,38.03238],[-7.14191,38.01158],[-7.15225,38.00065],[-7.15974,37.9968],[-7.17286,37.99383],[-7.18527,37.98869],[-7.2233,37.99383],[-7.23405,37.98807],[-7.26583,37.98295],[-7.2727,37.97701],[-7.27213,37.96895],[-7.26909,37.95944],[-7.26862,37.94924],[-7.27389,37.93154],[-7.2958,37.88487],[-7.30686,37.85077],[-7.33441,37.81193],[-7.42634,37.75062],[-7.44401,37.73015],[-7.45755,37.70008],[-7.46633,37.65197],[-7.47161,37.6369],[-7.47848,37.62887],[-7.50489,37.60639],[-7.51434,37.6014],[-7.51176,37.59528],[-7.51584,37.58094],[-7.52969,37.56717],[-7.52912,37.5567],[-7.52367,37.55567],[-7.51543,37.52934],[-7.50633,37.51812],[-7.48148,37.50037],[-7.47595,37.49425],[-7.46887,37.47557],[-7.46293,37.45113],[-7.46003,37.42914],[-7.46225,37.41787],[-7.44499,37.38676],[-7.43745,37.30734],[-7.42758,37.27452],[-7.43424,37.25933],[-7.42939,37.23675],[-7.41442,37.19282],[-7.4064,37.18049],[-7.40022,37.17853],[-7.40022,37.17235],[-7.40762,37.16486],[-7.42431,37.17504],[-7.44571,37.17963],[-7.46866,37.18033],[-7.49014,37.17853],[-7.51179,37.17178],[-7.55223,37.14924],[-7.569,37.14444],[-7.62735,37.11396],[-7.63516,37.10541],[-7.78661,37.02269],[-7.81957,36.99873],[-7.83406,36.99893],[-7.8496,37.00438],[-7.87072,37.00788],[-7.93244,37.00853],[-7.94953,37.01411],[-7.95812,37.00263],[-7.96882,37.00373],[-7.9912,37.01411],[-7.98135,37.00169],[-7.9781,36.99535],[-7.9768,36.98676],[-7.99926,37.01325],[-8.03527,37.0375],[-8.10656,37.06928],[-8.14748,37.07653],[-8.17915,37.0881],[-8.2129,37.08691],[-8.2932,37.0777],[-8.36538,37.098],[-8.39522,37.08714],[-8.43883,37.08273],[-8.48226,37.09575],[-8.48425,37.09416],[-8.53746,37.11783],[-8.58015,37.12397],[-8.62678,37.12116],[-8.64159,37.11774],[-8.65465,37.1103],[-8.68627,37.08295],[-8.74767,37.08295],[-8.75967,37.08027],[-8.78555,37.06721],[-8.79857,37.06249],[-8.81371,37.06159],[-8.83722,37.05659],[-8.85916,37.0408],[-8.87892,37.04721],[-8.9051,37.02774],[-8.9156,37.0246],[-8.93562,37.01097],[-8.94603,37.00788],[-8.96117,37.0124],[-8.97208,37.02119],[-8.9829,37.0266],[-8.99787,37.02147],[-8.99104,37.04951],[-8.98559,37.06338],[-8.94179,37.11871],[-8.91356,37.16991],[-8.92272,37.19965],[-8.88137,37.23248],[-8.86709,37.27672],[-8.88277,37.30993],[-8.86668,37.33515],[-8.83866,37.36032],[-8.83336,37.38459],[-8.81599,37.41791],[-8.79786,37.4896],[-8.7955,37.53536],[-8.8013,37.55906],[-8.81114,37.5749],[-8.82437,37.58755],[-8.82653,37.60057],[-8.81286,37.64468],[-8.80826,37.67202],[-8.79931,37.69758],[-8.78621,37.70262],[-8.75764,37.70673],[-8.75219,37.73078],[-8.75219,37.73457],[-8.76183,37.72777],[-8.78406,37.72313],[-8.8087,37.72289],[-8.81701,37.7403],[-8.80958,37.79123],[-8.79718,37.84487],[-8.79896,37.87809],[-8.80481,37.90187],[-8.82067,37.92727],[-8.85387,37.93228],[-8.89485,37.95254],[-8.89005,37.96092],[-8.8754,37.96735],[-8.8675,37.97362],[-8.81568,38.06211],[-8.79699,38.13325],[-8.7744,38.18695],[-8.77795,38.24069],[-8.78547,38.30391],[-8.79507,38.35923],[-8.82094,38.39882],[-8.84679,38.42007],[-8.87828,38.44916],[-8.91466,38.47285],[-8.94262,38.48139],[-8.92732,38.4938],[-8.90453,38.4864],[-8.8675,38.46088],[-8.82185,38.44855],[-8.80016,38.43911],[-8.79857,38.42609],[-8.75699,38.42731],[-8.65689,38.40595],[-8.6068,38.41869],[-8.63683,38.42015],[-8.66275,38.42451],[-8.73616,38.45185],[-8.74503,38.46027],[-8.7508,38.47394],[-8.75251,38.48798],[-8.75089,38.50064],[-8.74576,38.51008],[-8.73717,38.51488],[-8.73717,38.52237],[-8.75145,38.52643],[-8.76122,38.53807],[-8.76423,38.55207],[-8.75764,38.5633],[-8.77335,38.56533],[-8.79296,38.5336],[-8.81286,38.52855],[-8.81286,38.52237],[-8.79064,38.51992],[-8.78026,38.50544],[-8.78002,38.48908],[-8.7884,38.48139],[-8.81233,38.48286],[-8.83226,38.48705],[-8.8675,38.50186],[-8.90583,38.5124],[-8.95489,38.50514],[-8.99977,38.46425],[-8.99186,38.45948],[-9.0486,38.44067],[-9.14566,38.43138],[-9.16591,38.42509],[-9.18214,38.41562],[-9.20036,38.41248],[-9.23062,38.41869],[-9.234,38.42422],[-9.23375,38.43146],[-9.23107,38.43769],[-9.21996,38.44904],[-9.19003,38.47253],[-9.18387,38.50413],[-9.18379,38.55154],[-9.20807,38.59742],[-9.23846,38.63541],[-9.25267,38.66548],[-9.23439,38.67336],[-9.14504,38.68107],[-9.12414,38.67097],[-9.11392,38.65888],[-9.10774,38.65888],[-9.11392,38.67939],[-9.09887,38.68561],[-9.06729,38.69233],[-9.0524,38.69367],[-9.0524,38.6999],[-9.02117,38.72653],[-8.94713,38.77424],[-8.94262,38.77558],[-8.94262,38.78172],[-8.95263,38.79491],[-8.96426,38.81485],[-8.97029,38.83543],[-8.96312,38.85065],[-8.98632,38.84943],[-8.99682,38.86555],[-9.00259,38.88984],[-9.01154,38.9134],[-8.96911,38.98395],[-8.94323,39.0152],[-8.90844,39.03628],[-8.88842,39.04011],[-8.84553,39.04291],[-8.82653,39.04926],[-8.79035,39.07062],[-8.77465,39.08344],[-8.76513,39.09772],[-8.83642,39.05671],[-8.92272,39.04926],[-8.93586,39.04072],[-8.95507,39.01219],[-9.00353,38.95775],[-9.05891,38.87141],[-9.08967,38.84357],[-9.10025,38.83023],[-9.10656,38.81379],[-9.10226,38.76159],[-9.09825,38.73786],[-9.1125,38.71418],[-9.16329,38.70167],[-9.22017,38.69389],[-9.28521,38.69876],[-9.30349,38.68771],[-9.32178,38.67032],[-9.36059,38.68952],[-9.40478,38.70409],[-9.42919,38.70726],[-9.47167,38.70246],[-9.49169,38.70759],[-9.49128,38.72773],[-9.48473,38.7447],[-9.49747,38.78824],[-9.49747,38.80976],[-9.49193,38.81924],[-9.4555,38.85047],[-9.42272,38.9314],[-9.42536,38.99164],[-9.43664,39.02949],[-9.42665,39.05172],[-9.42255,39.07863],[-9.3837,39.13403],[-9.37142,39.16092],[-9.35086,39.19731],[-9.34678,39.23523],[-9.34059,39.26683],[-9.35407,39.31623],[-9.36583,39.33601],[-9.40176,39.36522],[-9.40929,39.37519],[-9.39782,39.378],[-9.35292,39.36793],[-9.27924,39.40582],[-9.2608,39.41844],[-9.24032,39.42],[-9.2279,39.40843],[-9.2176,39.40619],[-9.20592,39.41547],[-9.21353,39.42862],[-9.22989,39.44074],[-9.21365,39.46104],[-9.19108,39.48154],[-9.18287,39.49258],[-9.13569,39.51618],[-9.09043,39.57928],[-9.08834,39.59666],[-9.09034,39.61564],[-9.07795,39.64248],[-9.07169,39.68044],[-8.99303,39.84317],[-8.86815,40.12482],[-8.85326,40.13923],[-8.84162,40.12596],[-8.82506,40.12006],[-8.78498,40.11872],[-8.78498,40.12617],[-8.8011,40.13793],[-8.81615,40.14655],[-8.83361,40.15168],[-8.87938,40.15624],[-8.89647,40.16474],[-8.90661,40.17939],[-8.90844,40.20067],[-8.89574,40.22875],[-8.86539,40.27546],[-8.79857,40.47443],[-8.78486,40.53682],[-8.76579,40.58254],[-8.753,40.64082],[-8.74462,40.64692],[-8.74462,40.61904],[-8.72468,40.64452],[-8.71028,40.65347],[-8.69616,40.64692],[-8.69001,40.64692],[-8.69001,40.65314],[-8.6964,40.66132],[-8.6988,40.66795],[-8.69616,40.67365],[-8.68639,40.67792],[-8.68078,40.67499],[-8.67687,40.66966],[-8.67199,40.66681],[-8.6621,40.66987],[-8.65363,40.67719],[-8.64159,40.69416],[-8.65746,40.7014],[-8.66633,40.7132],[-8.66365,40.72407],[-8.64493,40.72891],[-8.62182,40.73066],[-8.60387,40.73578],[-8.58837,40.74421],[-8.57266,40.75556],[-8.58951,40.75471],[-8.61473,40.74494],[-8.63988,40.74006],[-8.64537,40.73973],[-8.66845,40.74746],[-8.67569,40.75556],[-8.6837,40.78311],[-8.64558,40.82368],[-8.65526,40.84492],[-8.65697,40.82856],[-8.6632,40.81493],[-8.67052,40.81118],[-8.67569,40.82445],[-8.68981,40.8041],[-8.70055,40.77798],[-8.70739,40.75031],[-8.70983,40.72516],[-8.71426,40.70905],[-8.72509,40.68598],[-8.73843,40.6645],[-8.7508,40.65314],[-8.6551,40.9938],[-8.65526,41.0305],[-8.6671,41.09756],[-8.66613,41.13276],[-8.64835,41.14663],[-8.64835,41.15278],[-8.68578,41.15949],[-8.70519,41.18692],[-8.71837,41.2215],[-8.73717,41.24966],[-8.73229,41.26293],[-8.73461,41.27408],[-8.74462,41.29743],[-8.74446,41.32811],[-8.74914,41.33779],[-8.75613,41.34054],[-8.76403,41.36131],[-8.77815,41.37934],[-8.7838,41.39387],[-8.78556,41.43488],[-8.77485,41.46834],[-8.78647,41.49107],[-8.78826,41.5118],[-8.79273,41.52584],[-8.79542,41.54255],[-8.80834,41.57294],[-8.81286,41.5954],[-8.81949,41.61188],[-8.82045,41.6301],[-8.8286,41.64816],[-8.83051,41.67159],[-8.82706,41.68281],[-8.80468,41.68928],[-8.74328,41.69697],[-8.72594,41.70311],[-8.71003,41.71186],[-8.69616,41.72199],[-8.80687,41.69697],[-8.82999,41.69465],[-8.84289,41.69579],[-8.86111,41.70437],[-8.88031,41.73686],[-8.88032,41.76553],[-8.87204,41.81057],[-8.8789,41.83902],[-8.87475,41.84956],[-8.8675,41.85912],[-8.79662,41.90331],[-8.76277,41.93195],[-8.7508,41.96898],[-8.73959,41.97511],[-8.71701,41.98377],[-8.69127,41.98961],[-8.67081,41.99981],[-8.66321,42.00989],[-8.65257,42.03144],[-8.64389,42.04149],[-8.62688,42.05103],[-8.60942,42.05366],[-8.57281,42.05441],[-8.55443,42.06007],[-8.52002,42.07772],[-8.50121,42.08309],[-8.34675,42.10169],[-8.32995,42.10844],[-8.30427,42.12583],[-8.29538,42.13009],[-8.27068,42.132],[-8.25233,42.13758],[-8.22236,42.15363],[-8.2134,42.14402],[-8.20433,42.1288],[-8.20738,42.08578],[-8.20402,42.06955],[-8.1913,42.06209],[-8.17616,42.06526],[-8.15839,42.07139],[-8.13761,42.07291],[-8.11844,42.06686],[-8.1032,42.05581],[-8.09508,42.04092],[-8.09736,42.02348],[-8.10803,42.0109],[-8.12392,42.0009],[-8.15296,41.98682],[-8.18213,41.96542],[-8.22071,41.92271],[-8.23022,41.90468],[-8.23171,41.88605],[-8.2204,41.8682],[-8.18459,41.85773],[-8.17704,41.84985],[-8.17539,41.8366],[-8.17957,41.8107],[-8.09348,41.80673],[-8.04857,41.81639],[-8.01571,41.84189],[-8.00589,41.85396],[-7.99364,41.86367],[-7.97943,41.86861],[-7.96336,41.86662],[-7.94476,41.86695],[-7.93535,41.87995],[-7.92579,41.90817],[-7.9061,41.91385],[-7.90336,41.88682],[-7.89659,41.85794],[-7.86481,41.85789],[-7.85789,41.86378],[-7.84972,41.87577],[-7.83923,41.87837],[-7.81215,41.87714],[-7.75014,41.88838],[-7.72203,41.89925],[-7.70637,41.89625],[-7.67867,41.88135],[-7.66116,41.87491],[-7.60736,41.87318],[-7.62281,41.84174],[-7.62219,41.83233],[-7.60607,41.82554],[-7.5884,41.82422],[-7.5671,41.82659],[-7.54669,41.83205],[-7.53155,41.84016],[-7.52633,41.84737],[-7.52328,41.86016],[-7.51584,41.86499],[-7.50814,41.86494],[-7.493,41.8569],[-7.48329,41.85621],[-7.46938,41.85254],[-7.45657,41.83923],[-7.44696,41.82184],[-7.44272,41.80595],[-7.42954,41.8145],[-7.40541,41.8352],[-7.39192,41.84205],[-7.37683,41.84404],[-7.3405,41.84321],[-7.32247,41.84541],[-7.25146,41.8637],[-7.21865,41.87905],[-7.19793,41.9015],[-7.19565,41.91736],[-7.20211,41.94974],[-7.19994,41.96372],[-7.17731,41.97837],[-7.15974,41.98573],[-7.14537,41.98749],[-7.11318,41.97243],[-7.08274,41.95279],[-7.05127,41.94201],[-7.01577,41.95367],[-6.99236,41.96638],[-6.96952,41.9577],[-6.94513,41.94336],[-6.91712,41.9391],[-6.85495,41.94295],[-6.83123,41.95395],[-6.82493,41.98377],[-6.79439,41.97971],[-6.7579,41.93757],[-6.72798,41.93085],[-6.65677,41.93308],[-6.62282,41.94096],[-6.60949,41.96232],[-6.58515,41.95465],[-6.57166,41.94261],[-6.56763,41.92607],[-6.5758,41.8829],[-6.56789,41.87587],[-6.55006,41.87388],[-6.52422,41.86742],[-6.53575,41.84858],[-6.56014,41.76688],[-6.56438,41.7575],[-6.5774,41.73973],[-6.57435,41.73105],[-6.56768,41.72244],[-6.56308,41.71304],[-6.5605,41.69446],[-6.55528,41.6749],[-6.54153,41.6589],[-6.51342,41.65092],[-6.50303,41.65309],[-6.47436,41.66593],[-6.46082,41.67655],[-6.44707,41.67624],[-6.36594,41.66361],[-6.3171,41.65015],[-6.27225,41.62823],[-6.23008,41.5949],[-6.20595,41.57028],[-6.25364,41.51752],[-6.27953,41.497],[-6.28589,41.48687],[-6.28517,41.47897],[-6.28248,41.4723],[-6.28294,41.46563],[-6.32103,41.41959],[-6.32113,41.41101],[-6.35235,41.40926],[-6.36625,41.40517],[-6.37917,41.39732],[-6.37617,41.39685],[-6.37555,41.39081],[-6.37917,41.37747],[-6.39958,41.37747],[-6.431,41.33903],[-6.46314,41.31412],[-6.49585,41.29495],[-6.55445,41.27562],[-6.5635,41.27071],[-6.62892,41.26994],[-6.64664,41.26761],[-6.65822,41.25785],[-6.69377,41.21738],[-6.70695,41.19433],[-6.74224,41.17144],[-6.75522,41.15883],[-6.75899,41.15175],[-6.75651,41.12705],[-6.76478,41.10886],[-6.80436,41.06442],[-6.818,41.05414],[-6.84529,41.05191],[-6.90684,41.0561],[-6.92787,41.04794],[-6.93179,41.02913],[-6.94249,41.016],[-6.94042,41.00339],[-6.93061,40.99207],[-6.89924,40.96675],[-6.88518,40.94892],[-6.86363,40.9083],[-6.85526,40.88722],[-6.84704,40.8789],[-6.83206,40.8759],[-6.82116,40.87006],[-6.81619,40.85683],[-6.82033,40.84423],[-6.83666,40.84025],[-6.83805,40.81493],[-6.83351,40.79782],[-6.83914,40.77689],[-6.83914,40.75751],[-6.83697,40.7433],[-6.82431,40.71069],[-6.81625,40.67716],[-6.81428,40.64718],[-6.82131,40.63018],[-6.84446,40.59778],[-6.85046,40.58223],[-6.84839,40.56476],[-6.83976,40.55458],[-6.82855,40.54554],[-6.81806,40.53189],[-6.81252,40.51463],[-6.81532,40.50254],[-6.83867,40.47722],[-6.85712,40.44213],[-6.85128,40.40952],[-6.82808,40.38059],[-6.79444,40.3564],[-6.81196,40.33232],[-6.82079,40.32534],[-6.86394,40.30095],[-6.8702,40.29553],[-6.87387,40.28778],[-6.8751,40.27124],[-6.87805,40.26524],[-6.89645,40.25548],[-6.91583,40.25444],[-6.93541,40.25584],[-6.95469,40.25336],[-6.99779,40.23171],[-7.01577,40.2255],[-7.02476,40.2162],[-7.03458,40.19305],[-7.0431,40.18137],[-7.03484,40.16675],[-7.02765,40.13264],[-7.01577,40.11905],[-6.97717,40.11342],[-6.96642,40.11032],[-6.95572,40.10293],[-6.94213,40.08634],[-6.91991,40.06489],[-6.87971,40.00919],[-6.89691,39.98712],[-6.90161,39.97648],[-6.89975,39.96562],[-6.90368,39.95668],[-6.90952,39.93198],[-6.91257,39.92811],[-6.92229,39.92242],[-6.92523,39.91793],[-6.92513,39.91224],[-6.92156,39.90216],[-6.92177,39.89715],[-6.92425,39.87157],[-6.92766,39.86191],[-6.95283,39.83287],[-6.98523,39.82114],[-6.99303,39.81607],[-7.00027,39.80253],[-6.99887,39.79178],[-6.99458,39.78259],[-6.99303,39.77421],[-6.9968,39.76471],[-7.00874,39.74832],[-7.01334,39.73892],[-7.01365,39.72962],[-7.00962,39.71546],[-7.02114,39.69401],[-7.03577,39.68926],[-7.18289,39.6751],[-7.21405,39.67618],[-7.23576,39.68652],[-7.25286,39.68233],[-7.29275,39.68332],[-7.31141,39.68032],[-7.34143,39.67184],[-7.55729,39.6798],[-7.51584,39.59376],[-7.49786,39.58105],[-7.46809,39.55025],[-7.45135,39.53785],[-7.41755,39.5242],[-7.40892,39.51557],[-7.39941,39.49366],[-7.38417,39.484],[-7.36293,39.47609],[-7.32092,39.46741],[-7.31353,39.45744],[-7.31363,39.4361],[-7.31885,39.41325],[-7.32671,39.39884],[-7.33193,39.38473],[-7.33141,39.36261],[-7.32665,39.34132],[-7.31926,39.32954],[-7.30045,39.31791],[-7.25084,39.27063],[-7.26433,39.25233],[-7.26578,39.23135],[-7.25808,39.2113],[-7.24413,39.19564],[-7.21932,39.18484],[-7.19157,39.17916],[-7.16806,39.17063],[-7.15581,39.15151],[-7.15793,39.14138],[-7.16889,39.12185],[-7.16749,39.11348],[-7.15721,39.10544],[-7.14253,39.09953],[-7.12729,39.09748],[-7.11519,39.1011],[-7.09127,39.11245],[-7.06491,39.11477],[-7.03882,39.10914],[-7.01577,39.09681],[-6.9997,39.0847],[-6.98569,39.06676],[-6.97939,39.04718],[-6.98631,39.03007],[-6.97489,39.02302],[-6.97329,39.01395],[-6.97882,39.00382],[-6.98864,38.99377],[-7.02212,38.94287],[-7.0445,38.91863],[-7.06605,38.9046],[-7.0522,38.88499],[-7.05727,38.86944],[-7.05608,38.85515],[-7.07654,38.84324],[-7.08868,38.83337],[-7.10486,38.82719]];
const borderPane=map.createPane('modelBorder');
borderPane.style.cssText='z-index:649;pointer-events:none';
const border=L.polygon(mainland.map(([lon,lat])=>[lat,lon]),{
 renderer:L.svg({pane:'modelBorder'}),pane:'modelBorder',interactive:false,
 color:'#343b43',weight:1.6,opacity:.95,fill:false,smoothFactor:0
});
const areaOutline=L.rectangle(areaB,{
 renderer:L.svg({pane:'modelBorder'}),pane:'modelBorder',interactive:false,fill:false,
 color:'#263b48',weight:1.5,opacity:.65,dashArray:'5 5'
});
const region=regionalGeometry();
const regionalBounds=L.latLngBounds(areaB);
const notice=by('wxUnavailable');
let m='f',product='',chart=false,layer,lines=[],serial=0,selection=0,series=[],charts,requested='';
let regionalThunderEnabled=false;
const canRegionalThunder=()=>['g','i'].includes(m)&&product==='rain';
const productOpacityKey=(model=m,key=product)=>key?model+':'+key:null;
function modelOpacity(model=m,key=product){return window.wxOpacity?.get(productOpacityKey(model,key))??.8;}
const wx=window.wxTime={
 times:[],index:0,run:0,renderedTime:null,renderedMissing:false,
 get regional(){return m!=='f'&&!['visibility_gfs','ceiling'].includes(window.wxCurrent()?.toString())},
 get missing(){return !!series[this.index]?.missing},
 get model(){return models[m]},
 get active(){return this.times.length>0},
 get regionalThunder(){return canRegionalThunder()&&regionalThunderEnabled},
 get chart(){return chart},
 opacityTarget(){return productOpacityKey()||(chart?'f:chart':null)},
 setOpacity(key,value){
  if(key==='f:chart'&&chart)canvas.style.opacity=String(value);
  if(key===productOpacityKey()){
   layer?.setOpacity(value);
   if(product==='gust')map.getPane('regionalForecastBarbs')?.style.setProperty('--wind-barb-opacity',String(value));
  }
 },
 get chartRun(){return chart&&lines.length?Date.parse(charts.cycle_utc):null},
 // Read the same already published charts and cache as Traçado, without
 // enabling, changing or advancing the Traçado product.
 async thetaIsobars(run,stamp,stillWanted=()=>true){
  try{
   let index=await read('./data/fronts/index.json');
   if(Date.parse(index?.cycle_utc)!==run)
    index=await read('./data/fronts/index.json?thetaRun='+run);
   const lead=window.MeteoFoxThetae.isobarLead(index,run,stamp);
   if(lead===null||!stillWanted())return null;
   const geo=await read('./data/fronts/natl_t'+String(lead).padStart(3,'0')+'.geojson?run='+encodeURIComponent(index.cycle_utc));
   return stillWanted()?window.MeteoFoxThetae.isobars(geo,run,stamp):null;
  }catch{return null;}
 },
 prepareFrame(index,time=wx.times[index],stillWanted){return prepareFrame(index,time,stillWanted)},
 async set(index,ready=null,manualSeek=false){
  if(!this.times[index])return false;
  const time=this.times[index],token=++serial;
  const staged=preparedMatches(ready,index,time);
  if(!staged){this.index=index;window.wxSync();}
  if(manualSeek&&!staged){await new Promise(resolve=>requestAnimationFrame(resolve));if(token!==serial)return false;}
  const frame=staged?ready:await prepareFrame(index,time,()=>token===serial);
  if(token!==serial||!preparedMatches(frame,index,time))return false;
  this.index=index;
  commitFrame(frame);
  window.wxRefreshPoint();window.wxSync();
  return true;
 },
 match(t,ready=null){if(chart&&charts&&nativeTime!==t){nativeTime=t;if(t===null)resetLayer();else return paint(t,ready)}}
};
let regionalGap=false;
wx.follow=(t,ready=null)=>{
 const i=wx.times.indexOf(t);
 if(i===wx.index&&i>=0&&wx.renderedTime===t&&!regionalGap&&!series[i]?.missing&&(layer||lines.length||regionalWindRows.length))return;
 regionalGap=i<0||!!series[i]?.missing;
 if(regionalGap){resetLayer();wx.renderedTime=t;wx.renderedMissing=true;unavailable(product||'chart');window.wxRefreshPoint(true);window.wxSync();return}
 return wx.set(i,ready)
};
wx.endFollow=()=>{
 const restore=regionalGap&&wx.active;
 regionalGap=false;
 if(restore)wx.set(wx.index)
};
let nativeTime=null;
const pane=map.createPane('synopticIFS');pane.style.cssText='z-index:675;pointer-events:none';
map.createPane('modelCloud').style.cssText='z-index:525;pointer-events:none';
const canvas=L.DomUtil.create('canvas','leaflet-zoom-animated',pane);
canvas.style.cssText='position:absolute;pointer-events:none';
canvas.style.opacity=String(modelOpacity('f','chart'));
function render(){
 canvas.hidden=!chart||!lines.length;if(canvas.hidden)return;
 const size=map.getSize(),dpr=Math.min(devicePixelRatio||1,2);
 anchorViewportCanvas(map,canvas);
 canvas.width=size.x*dpr;canvas.height=size.y*dpr;
 canvas.style.width=size.x+'px';canvas.style.height=size.y+'px';
 const c=canvas.getContext('2d');c.scale(dpr,dpr);c.lineJoin='round';c.lineCap='round';
 const project=([x,y])=>map.latLngToContainerPoint([y,x]);
 function text(s,x,y,col,n){c.font='bold '+n+'px system-ui';c.textAlign='center';c.strokeStyle='#fff';c.lineWidth=3;c.strokeText(s,x,y);c.fillStyle=col;c.fillText(s,x,y)}
 const b=charts?.bounds||[-49,19,22.5,50.5];
 const nw=project([b[0],b[3]]),se=project([b[1],b[2]]);
 c.beginPath();c.rect(nw.x,nw.y,se.x-nw.x,se.y-nw.y);c.clip();
 const colors={cold:'#005de1',warm:'#e12b31',occluded:'#9926bd',stationary:'#087467',instability_line:'#000',isobar:'#2d4356'};
 const notes=[];
 for(const [k,a,p,code,side] of lines){
  if(k==='pressure_center'||k==='triple_point'){notes.push([k,project(a),p,code]);continue}
  const iso=k==='isobar',li=k==='instability_line',color=colors[k];
  if(!color)continue;
  const pts=a.map(project),ds=[0];
  c.beginPath();c.moveTo(pts[0].x,pts[0].y);
  for(let i=1;i<pts.length;i++){const q=pts[i];c.lineTo(q.x,q.y);ds.push(ds[i-1]+q.distanceTo(pts[i-1]))}
  const len=ds.at(-1);c.setLineDash(li?[9,5,2,5]:k==='stationary'?[7,4]:[]);
  c.strokeStyle=iso?'#ffffffe0':'#ffffffea';c.lineWidth=iso?2.3:4.7;c.stroke();
  c.strokeStyle=color;c.lineWidth=iso?.9:2.6;c.stroke();c.setLineDash([]);
  if(k==='stationary'||li||len<14)continue;
  let i=1;const spacing=iso?275:k==='occluded'?28:48;
  const count=Math.max(1,Math.floor(len/spacing));
  for(let j=0;j<count;j++){
   const target=(j+.5)*len/count;
   while(i<ds.length-1&&ds[i]<target)i++;
   const b=pts[i-1],e=pts[i],t=(target-ds[i-1])/(ds[i]-ds[i-1]||1),x=b.x+t*(e.x-b.x),y=b.y+t*(e.y-b.y);
   if(x<0||y<0||x>size.x||y>size.y)continue;
   if(iso){if(len>150)text(p,x,y,color,10);continue}
   c.save();c.translate(x,y);c.rotate(Math.atan2(e.y-b.y,e.x-b.x));if(side==='right')c.scale(1,-1);
   c.beginPath();if(k==='warm'||(k==='occluded'&&j%2))c.arc(0,0,6,Math.PI,2*Math.PI);
   else{c.moveTo(-6,0);c.lineTo(0,-8);c.lineTo(6,0)}
   c.closePath();c.strokeStyle='white';c.lineWidth=.9;c.stroke();c.fillStyle=color;c.fill();c.restore();
  }
 }
 for(const [k,{x,y},p,code] of notes){
  if(k==='triple_point'){c.beginPath();c.arc(x,y,4.5,0,Math.PI*2);c.fillStyle='#ffcb48';c.fill();c.strokeStyle='#15334b';c.lineWidth=1.5;c.stroke();text('PT',x+13,y-8,'#143750',11)}
  else{const col=code==='B'?'#ad1535':'#084e98';text(code,x,y-2,col,16);text(p,x,y+11,col,12)}
 }
}
map.on('zoom zoomanim',event=>transformViewportCanvas(map,canvas,event.type==='zoomanim'?event:null));
map.on('moveend resize',render);
const combinedWind='gust',mapView=true;
function valueOf(row,product){if(product==="wind_speed_10m_derived")return Number(row.wind_speed_10m_ms??row.value);return Number(row.value)}
const KNOTS_PER_MS=1.9438444924406;
const RAIN_LIMITS=[0.2,0.5,1,2,2.5,3,4,5,7,10,15,20,50];
const RAIN_COLORS=["#48D0EF","#25B5EA","#168DD3","#19AAAA","#21A54A","#57B913","#9AD90B","#DBF000","#FFE324","#FF9D1C","#EF482C","#C8131C","#710A0C"];
const GUST_LIMITS=[22,23,24,25,26,28,30,32,34,36,38,40,45,50,55,60,70,80,90,100];
const GUST_COLORS=["#E4D88B","#E9D061","#E9C542","#F0BB1E","#F2D5D5","#E9A1A1","#EE7272","#FF4B4B","#FF2020","#D3B5E1","#C08ED4","#A567B6","#82428F","#C59A46","#B3822C","#996200","#7F5200","#B6B6B6","#9E9E9E","#7C7C7C"];
const {scale,cloudScale}=window.MeteoFoxGrid;
const rainScale=scale(RAIN_LIMITS,RAIN_COLORS,"mm");
rainScale.continuousRain=true;
const gustScale=scale(GUST_LIMITS,GUST_COLORS,"kt");
gustScale.continuousGust=true;
const gustLabels=new Set([0,5,10,15,20,25,30,40,50,60,80,100]);
gustScale.labels=GUST_LIMITS.map(value=>gustLabels.has(value)?String(value):"");
function productScale(product){
 return product==="precipitation_total"?rainScale:product===combinedWind?gustScale:cloudScale(product);
}
function drawField(ctx,rows,product,model,geometry){
 const factor=product===combinedWind?KNOTS_PER_MS:1;
 const values=rows.map(row=>valueOf(row,product)*factor);
 window.MeteoFoxGrid.drawField(ctx,rows,model,geometry,productScale(product),values,mapView);
}
const cache=new Map();
function read(file){
 if(!cache.has(file)){
  const request=fetch(file,{cache:'no-cache'}).then(r=>{
   if(!r.ok)throw Error(file);
   return r.json()
  }).catch(e=>{cache.delete(file);throw e});
  cache.set(file,request);
  if(cache.size>24)cache.delete(cache.keys().next().value)
 }
 return cache.get(file)
}
const stamp=s=>Date.parse(s.replace(/T(\d\d)Z$/,'T$1:00Z'));
function unavailable(key){
 const label=key==='chart'?'Traçado':window.wxNames[key]||document.querySelector('[data-cloud="'+key+'"]')?.parentElement.textContent||key;
 notice.textContent='Indisponível · '+label+' · '+models[m];notice.hidden=false;
 if(key==='chart'){btn.title=notice.textContent;btn.textContent='Indisponível'}
}
window.wxFail=unavailable;
let pendingImage=null;
let regionalWindRows=[],regionalBarbs=null;
function clearWind(){regionalWindRows=[];regionalBarbs?.remove();regionalBarbs=null;}
function refreshRegionalBarbs(){
 if(m==='f'||product!=='gust'||!regionalWindRows.length){regionalBarbs?.remove();regionalBarbs=null;return;}
 const pane=map.getPane('regionalForecastBarbs')||map.createPane('regionalForecastBarbs');pane.style.zIndex='620';pane.style.pointerEvents='none';pane.style.setProperty('--wind-barb-opacity',String(modelOpacity()));
 const group=L.layerGroup(),occupied=new Map(),bounds=map.getBounds().pad(.1);
 for(const row of regionalWindRows){const lat=row.latitude,lon=row.longitude,u=row.u10_ms,v=row.v10_ms;if(![lat,lon,u,v].every(Number.isFinite)||!bounds.contains([lat,lon]))continue;
 const pt=map.latLngToContainerPoint([lat,lon]),x=Math.floor(pt.x/52),y=Math.floor(pt.y/52);let close=false;
 for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){const p=occupied.get((x+dx)+','+(y+dy));if(p&&p.distanceTo(pt)<52)close=true;}
 if(close||occupied.has(x+','+y))continue;occupied.set(x+','+y,pt);
 let k=Math.round(Math.hypot(u,v)*KNOTS_PER_MS/5)*5;const angle=Math.atan2(-u,-v)*180/Math.PI;let paths=k===0?'<circle cx="0" cy="0" r="3" fill="none"/>':'<path d="M0 0V-25"/>',p=-25;
 while(k>=50){paths+='<path d="M0 '+p+' L10 '+(p+4)+' L0 '+(p+8)+' Z" fill="#172B3D"/>';p+=8;k-=50;}while(k>=10){paths+='<path d="M0 '+p+' l10 -4"/>';p+=4;k-=10;}if(k===5){if(p===-25)p+=4;paths+='<path d="M0 '+p+' l5 -2"/>';}
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="-32 -32 64 64"><g class="mf-wind-barb-symbol" transform="rotate('+angle+')" stroke="#172B3D" stroke-width="1.6" fill="none" stroke-linecap="round">'+paths+'</g></svg>';
 L.marker([lat,lon],{pane:'regionalForecastBarbs',interactive:false,keyboard:false,icon:L.divIcon({className:'mf-wind-barb',html:svg,iconSize:[64,64],iconAnchor:[32,32]})}).addTo(group);
 }group.addTo(map);regionalBarbs?.remove();regionalBarbs=group;
}
map.on('moveend',refreshRegionalBarbs);
function clearImage(){
 window.wxClearRegionalThunder?.();
 clearWind();
 if(layer){map.removeLayer(layer);layer=null}
}
function resetLayer(keepImage=false){
 ++serial;
 if(pendingImage){pendingImage.remove();pendingImage=null}
 if(!keepImage){clearImage();lines=[];render();wx.renderedTime=null;wx.renderedMissing=false;}
}
// The regional renderer uses one persistent georeferenced canvas. Unlike the
// former PNG/data URL path, no encode/decode or layer recreation per validity.
const RegionalRaster=L.Layer.extend({
 initialize(options){L.setOptions(this,options);this.canvas=L.DomUtil.create('canvas','leaflet-zoom-animated mf-regional-raster');this.canvas.style.cssText='position:absolute;pointer-events:none';},
 onAdd(map){this._map=map;map.getPane(this.options.pane).appendChild(this.canvas);map.on('zoom viewreset moveend',this.reset,this);map.on('zoomanim',this.animateZoom,this);this.reset();},
 onRemove(map){map.off('zoom viewreset moveend',this.reset,this);map.off('zoomanim',this.animateZoom,this);this.canvas.remove();},
 getBounds(){return this.bounds;},
 getElement(){return this.canvas;},
 setOpacity(v){this.canvas.style.opacity=String(v);return this;},
 animateZoom(e){if(!this.bounds||!this._map)return;L.DomUtil.setTransform(this.canvas,this._map._latLngBoundsToNewLayerBounds(this.bounds,e.zoom,e.center).min,this._map.getZoomScale(e.zoom,this.canvasZoom));},
 reset(){if(!this.bounds||!this._map)return;const map=this._map,a=map.latLngToLayerPoint(this.bounds.getNorthWest()),b=map.latLngToLayerPoint(this.bounds.getSouthEast());this.canvasZoom=map.getZoom();L.DomUtil.setPosition(this.canvas,a);this.canvas.style.width=Math.max(1,b.x-a.x)+'px';this.canvas.style.height=Math.max(1,b.y-a.y)+'px';if(map._animatingZoom)this.animateZoom({zoom:map._animateToZoom,center:map._animateToCenter});},
 setRaster(r){const c=this.canvas,image=r.imageData||r.image,bounds=L.latLngBounds(r.bounds);
 const sameZoom=this._map?._animatingZoom&&this.bounds?.equals(bounds)&&c.width===image.width&&c.height===image.height;
 if(c.width!==image.width)c.width=image.width;if(c.height!==image.height)c.height=image.height;
 const ctx=c.getContext('2d');if(r.imageData){ctx.putImageData(r.imageData,0,0);if(r.recycleRender){window.MeteoFoxRender?.recycle(r.imageData.data.buffer);r.released=true;}}
 else{ctx.globalCompositeOperation='copy';try{ctx.drawImage(image,0,0);}finally{ctx.globalCompositeOperation='source-over';image.close?.();}}
 this.bounds=bounds;if(!sameZoom)this.reset();return this;}
});
async function gridImage(frame,rows,key,model,wanted=()=>true,wideBounds=null,packedStep=null){
 const zone=frame?[[frame.y[0],frame.x[0]],[frame.y.at(-1),frame.x.at(-1)]]:wideBounds||areaB;
 const wide=!!frame||!!wideBounds;
 const [[south,west],[north,east]]=zone;
 const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
 const cloud=Object.hasOwn(names,key);
 const width=wide?2040:(cloud?480:region.width);
 const height=Math.round(width*(merc(north)-merc(south))*180/Math.PI/(east-west));
 const x=lon=>(lon-west)*width/(east-west),y=lat=>(merc(north)-merc(lat))*height/(merc(north)-merc(south));
 const geometry={width,height,x,y};
 if(model==='i'&&key==='rain'&&wide)geometry.iconRainWidth=iconWidth;
 if(frame){
  const values=frame[key];
  if(!values)throw Error(key);
  rows=[];
  for(let j=0;j<frame.y.length;j++)for(let i=0;i<frame.x.length;i++){
   rows.push({latitude:frame.y[j],longitude:frame.x[i],value:values[j][i]==null?NaN:values[j][i]});
  }
 }else if(!packedStep&&!rows?.some(r=>Number.isFinite(r.value)))throw Error(key);
 const field=key==='rain'?'precipitation_total':key,source=frame?'ifs':ids[model];
 let values=rows?.map(row=>valueOf(row,field)*(field===combinedWind?KNOTS_PER_MS:1));
 // Dense native ICON transfers compact doubles rather than cloning >160k objects.
 const args={rows,values,model:source,bounds:zone,width,height,colors:productScale(field),iconRainWidth:geometry.iconRainWidth};
 if(packedStep&&window.MeteoFoxRender){
  const compact=packedStep.iconRaster();args.iconCoordinates=compact.coords;args.values=compact.values;delete args.rows;
 }else if(source==='icon_global'&&geometry.iconRainWidth&&window.MeteoFoxRender){
  const coords=new Float64Array(rows.length*2);
  for(let i=0;i<rows.length;i++){coords[2*i]=rows[i].latitude;coords[2*i+1]=rows[i].longitude;}
  args.iconCoordinates=coords;args.values=Float64Array.from(values);delete args.rows;
 }
 const ready=window.MeteoFoxRender?await window.MeteoFoxRender.render('regional',args,wanted):null;
 if(!wanted()){ready?.bitmap?.close();window.MeteoFoxRender?.recycle(ready?.pixels);return null;}
 if(ready===undefined)return null;
 let image=ready?.bitmap,imageData=null;
 if(ready?.pixels){try{imageData=new ImageData(new Uint8ClampedArray(ready.pixels),ready.width,ready.height);}catch{}}
 if(!image&&!imageData){
  if(packedStep)rows=packedStep.rows;
  image=document.createElement('canvas');image.width=width;image.height=height;
  drawField(image.getContext('2d'),rows,field,source,geometry);
 }
 return {image,imageData,recycleRender:!!(imageData&&ready?.pixels),bounds:zone,options:{pane:'modelCloud',opacity:modelOpacity(model,key),interactive:false,attribution:model==='g'?'NOAA GFS':model==='i'?'DWD ICON':'ECMWF · CC BY 4.0'}};
}
// Exactly one frame can be prepared by Play. It includes a decoded image
// (or a wind-only field) and the precise chart validity; no layer is mounted.
function preparedMatches(frame,index,time){
 return !!frame&&frame.selection===selection&&frame.index===index&&frame.time===time&&frame.model===m&&frame.key===product&&frame.chart===chart&&frame.run===wx.run&&frame.step===series[index]&&!frame.image?.released;
}
async function prepareFrame(index,time=wx.times[index],stillWanted=()=>true){
 const frame={selection,index,time,model:m,key:product,chart,run:wx.run,step:series[index],chartLines:null,chartError:false,image:null,windRows:[],error:false};
 const valid=()=>stillWanted()&&preparedMatches(frame,index,time);
 const chartTask=async()=>{
  if(!frame.chart)return;
  try{
   const lead=(time-Date.parse(charts.cycle_utc))/3600000;
   if(!charts.steps.includes(lead))throw Error('chart');
   const geo=await read('./data/fronts/natl_t'+String(lead).padStart(3,'0')+'.geojson?run='+encodeURIComponent(charts.cycle_utc));
   if(!valid())return;
   const meta=geo.properties;
   if(meta.area!=='A'||meta.version!==8||Date.parse(meta.valid_utc)!==time||meta.cycle_utc!==charts.cycle_utc||JSON.stringify(meta.bounds)!==JSON.stringify(charts.bounds))throw Error('chart');
   frame.chartLines=geo.features.map(f=>{const p=f.properties;return [p.front_type||p.kind,f.geometry.coordinates,p.pressure_hpa,p.code,p.side]});
  }catch{frame.chartError=true;}
 };
 const imageTask=async()=>{
  const step=frame.step,key=frame.key,model=frame.model;
  if(!key)return;
  if(!step||step.missing){frame.error=true;frame.gap=true;return;}
  try{
   let image;
   if(model==='f'){
    const data=await read('./'+step.file+'?run='+frame.run);
    if(!valid())return;
    if(Date.parse(data.run_utc)!==frame.run||Date.parse(data.frame.valid_utc)!==time)throw Error(key);
    image=await gridImage(data.frame,null,key,model,valid);
   }else{
    const {csvRows}=await import('./meteofox_model_sources.js');
    if(key==='gust'){
     const [gust,wind]=await Promise.all([step.url?csvRows(step.url).catch(()=>[]):[],step.windUrl?csvRows(step.windUrl).catch(()=>[]):[]]);
     if(!valid())return;
     frame.windRows=wind.filter(r=>Number.isFinite(r.u10_ms)&&Number.isFinite(r.v10_ms));
     if(gust.some(r=>Number.isFinite(r.value)))image=await gridImage(null,gust,key,model,valid);
     if(!image&&!frame.windRows.length)throw Error(key);
    }else{
     const packedStep=key==='rain'&&model==='i'&&typeof step.iconRaster==='function'?step:null;
     const rows=packedStep?null:step.rows||await csvRows(step.url);
     if(!valid())return;
     image=await gridImage(null,rows,key,model,valid,step.bounds,packedStep);
    }
   }
   if(!valid()){image?.image?.close?.();if(image?.recycleRender)window.MeteoFoxRender?.recycle(image.imageData.data.buffer);return;}
   if(image)frame.image=image;
   else if(!frame.windRows.length)throw Error(key);
  }catch{frame.error=true;}
 };
 await Promise.all([chartTask(),imageTask()]);
 if(valid()&&!frame.error&&frame.key)window.wxPrefetchPoint?.(index);
 return frame;
}
function commitFrame(frame){
 wx.renderedTime=frame.time;wx.renderedMissing=!!frame.error;
 notice.hidden=true;btn.textContent='Traçado';
 if(frame.chart){
  lines=frame.chartLines||[];canvas.style.opacity=String(modelOpacity('f','chart'));render();
  if(frame.chartError)unavailable('chart');
 }else if(lines.length){lines=[];render();}
 const previous=layer;
 if(frame.error||!frame.key){
  clearImage();if(frame.error)unavailable(frame.key);return;
 }
 if(frame.image){
  const next=previous instanceof RegionalRaster&&previous.options.attribution===frame.image.options.attribution?previous:new RegionalRaster(frame.image.options);
  next.setRaster(frame.image).setOpacity(modelOpacity());
  if(next!==previous)next.addTo(map);
  layer=next;regionalWindRows=frame.windRows;refreshRegionalBarbs();
  if(previous&&previous!==next)previous.remove();
  wx.refreshThunderOverlay();
 }else{
  clearImage();regionalWindRows=frame.windRows;refreshRegionalBarbs();
 }
}
wx.refreshThunderOverlay=(refresh=true)=>{
 if(wx.regionalThunder&&layer&&!wx.renderedMissing&&Number.isFinite(wx.renderedTime))
  window.wxRegionalThunderUpdate?.(wx.model,wx.run,wx.renderedTime,layer.getBounds(),refresh);
 else window.wxClearRegionalThunder?.();
};
setInterval(()=>{if(!document.hidden&&wx.regionalThunder)wx.refreshThunderOverlay()},60000);
async function paint(time=wx.times[wx.index],ready=null){
 const index=wx.index;
 resetLayer(true);const token=serial;
 const frame=preparedMatches(ready,index,time)?ready:await prepareFrame(index,time,()=>token===serial);
 if(token!==serial||!preparedMatches(frame,index,time))return false;
 commitFrame(frame);window.wxSync();return true;
}

let sources;
const interval=by('gfsInterval');
const hourlyRain=()=>m==='g'&&product==='rain'&&interval.value==='1';
interval.onchange=()=>{const wasRain=product==='rain';product='rain';if(!wasRain)regionalThunderEnabled=canRegionalThunder();window.wxOpacity?.focus(productOpacityKey());choose()};
const iconWide=()=>m==='i'&&product==='rain';
const wideRain=()=>hourlyRain()||iconWide();
const iconWidth=1020;
let iconRequest,iconChecked=0,iconLatest;
function decodeIcon(buffer){
 if(buffer.byteLength<12)throw Error("ICON A");
 const header=new DataView(buffer);
 const run=header.getUint32(4,true)*1000,count=header.getUint32(8,true);
 const magic=header.getUint32(0), bounds=magic===0x49433035?newA:magic===0x49433034?previousA:oldA;
 if(![0x49433033,0x49433034,0x49433035].includes(magic)||!run||run%21600000||count<19040||
    buffer.byteLength!==12+18*count*4)throw Error('ICON A');
 const fields=new Float32Array(buffer,12);
 if(!fields.every((v,i)=>Number.isFinite(v)&&(i<2*count||v>=0)))throw Error('ICON A');
 const [[s,w],[n,e]]=bounds, nx=Math.round(e-w),ny=Math.round(n-s),coverage=new Uint32Array(nx*ny);
 for(let i=0;i<count;i++){const y=fields[i],x=fields[count+i];if(y<s-.5||y>n+.5||x<w-.5||x>e+.5)throw Error("ICON bounds");
 if(y>=s&&y<=n&&x>=w&&x<=e)coverage[Math.min(ny-1,Math.floor(y-s))*nx+Math.min(nx-1,Math.floor(x-w))]++;}
 if(coverage.some(v=>v<10))throw Error("ICON incomplete");
 const coords=new Float64Array(count*2);
 for(let i=0;i<count;i++){coords[2*i]=fields[i];coords[2*i+1]=fields[count+i];}
 const steps=Array.from({length:16},(_,j)=>({bounds,
  time:run+(9+3*j)*3600000,
  // Copies belong to the render request; the immutable decoded series stays
  // intact for point queries, subsequent seeks and a synchronous fallback.
  iconRaster(){return {coords:coords.slice(),values:Float64Array.from(fields.subarray((j+2)*count,(j+3)*count))};},
  get rows(){
   const offset=(j+2)*count;
   return Array.from({length:count},(_,i)=>({
    latitude:fields[i],longitude:fields[count+i],value:fields[offset+i]
   }))
  }
 }));
 return {run,steps}
}
async function loadIcon(){
 if(!iconRequest||Date.now()-iconChecked>=300000){
  iconChecked=Date.now();
  iconRequest=fetch('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/meteofox-model-data-icon_global/icon-rain-3h.bin.gz',{cache:'no-cache',signal:AbortSignal.timeout(20000)})
   .then(async response=>{
    if(!response.ok)throw Error('ICON A');
    const data=decodeIcon(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    if(!iconLatest||data.run>iconLatest.run)iconLatest=data;
    return iconLatest
   }).catch(error=>{iconRequest=null;if(iconLatest)return iconLatest;throw error})
 }
 return iconRequest
}
const gfsRain=()=>m==='g'&&product==='rain';
const rainCache=new Map();
function loadHourly(regional=interval.value!=='1'){
 const name=regional?'regional':'hourly';
 const cached=rainCache.get(name);
 if(cached&&Date.now()-cached.at<300000)return cached.request;
 const request=fetch('https://raw.githubusercontent.com/dfraposo1991-lang/MeteoFox/meteofox-gfs-hourly/'+name+'.json.gz',{cache:'no-cache'})
  .then(response=>{
   if(!response.ok)throw Error('GFS');
   return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()
  }).catch(error=>{
   rainCache.delete(name);
   if(regional)return loadHourly(false); // transition from pre-54h releases
   throw error
  });
 rainCache.set(name,{at:Date.now(),request});
 return request
}
function hourlySeries({cycle,grid,frames,bounds:declared},hours){
 const run=Date.parse(cycle);
 const bounds=grid.length===61181?newA:grid.length===50787?previousA:oldA;
 const [[s,w],[n,e]]=bounds, nx=Math.round((e-w)*4)+1,ny=Math.round((n-s)*4)+1;
 const full=grid.length===nx*ny&&frames.length===120&&grid.every(([lat,lon],i)=>lat===n-Math.floor(i/nx)/4&&lon===w+(i%nx)/4)&&(!declared||JSON.stringify(declared)===JSON.stringify([w,e,s,n]));
 const short=grid.length===357&&[54,120].includes(frames.length)&&hours!==1;
 if(!Number.isFinite(run)||!(full||short)||![1,3,6].includes(hours))throw Error('GFS');
 if(!frames.every(v=>v.length===grid.length&&v.every(n=>Number.isFinite(n)&&n>=0)))throw Error('GFS');
 const indices=grid.map((_,i)=>i).filter(i=>hours===1||regionalBounds.contains(grid[i]));
 if(hours!==1&&indices.length!==357)throw Error('GFS B');
 const steps=[];
 for(let lead=hours;lead<=frames.length;lead+=hours){
  // Allocate row objects only for the displayed frame.
  steps.push({time:run+lead*3600000,bounds:hours===1?bounds:null, get rows(){
   return indices.map(i=>{
    const [latitude,longitude]=grid[i];
    let value=0;
    for(let j=lead-hours;j<lead;j++)value+=frames[j][i];
    return {latitude,longitude,value}
   })
  }})
 }
 return steps
}
function regional(step,key,model){
 const hours=model==='a'?6:3;
 const field=step.fields[key==='rain'?(hours===6?'precipitation_total':'precipitation_3h'):key==='gust'?(model==='i'?'wind_max10':'wind_gust'):names[key]];
 if(key==='gust'){
  const wind=step.fields.wind_speed_10m_derived;
  const url=field?.status==='success'?field.url:null,windUrl=wind?.status==='success'?wind.url:null;
  return url||windUrl?{url,windUrl,time:stamp(step.valid_time)}:false;
 }
 if(field?.status!=='success'||!field.url)return false;
 if(key==='rain'){
  const t=field.temporal;
  if(t?.step_type!=='accum'||t.end_step!==step.lead_hours||t.end_step-t.start_step!==hours||t.start_step<0)return false
 }
 return {url:field.url,time:stamp(step.valid_time)}
}
// Use the very same projection, pixel and interpolation as the regional overlay.
function regionalGeometry(zone=areaB,width=240){
 const [[south,west],[north,east]]=zone;
 const merc=lat=>Math.asinh(Math.tan(lat*Math.PI/180));
 const height=Math.round(width*(merc(north)-merc(south))*180/Math.PI/(east-west));
 return {width,height,x:lon=>(lon-west)*width/(east-west),
  y:lat=>(merc(north)-merc(lat))*height/(merc(north)-merc(south))}
}
wx.pointKey=index=>[selection,m,product,interval.value,wx.run,wx.times[index]??retainedTime,index,regionalGap].join('|');
wx.point=async function(index=wx.index,key=wx.pointKey(index)){
 if(key!==wx.pointKey(index))return null;
 const model=m,selected=wx.times[index]??retainedTime,run=wx.run,cloudKey=wx.cloudKey();
 const iconA=model==='i',fromSeries=gfsRain()||iconWide(),hours=gfsRain()?Number(interval.value):3,frame=series[index];
 if(regionalGap||fromSeries&&(!frame||frame.missing))return null;
 const api=await import('./meteofox_model_sources.js');
 sources??=api.loadModels();
 const entry=(await sources.catch(error=>{sources=null;if(!fromSeries)throw error;return {}}))[ids[model]];
 if(key!==wx.pointKey(index))return null;
 const sameRun=entry?.cycle&&stamp(entry.cycle)===run;
 if(!sameRun&&!fromSeries)return null;
 const steps=Object.values(fromSeries&&!sameRun?{}:entry?.steps||{}).sort((a,b)=>a.lead_hours-b.lead_hours);
 const step=selected?steps.find(s=>stamp(s.valid_time)===selected):
  steps.find(s=>stamp(s.valid_time)>=Date.now())||steps.at(-1);
 if(!step&&!fromSeries)return null;
 let wideBounds=frame?.bounds||null;
 const wind=step?.fields.wind_speed_10m_derived;
 const fields=!step?{}:{wind:wind?.status==='success'?wind:null,
  gust:regional(step,'gust',model),rain:regional(step,'rain',model),
  clouds:regional(step,cloudKey,model)};
 if(fromSeries)fields.rain=frame;
 else if(iconA){
  const rain=await loadIcon().catch(()=>null);
  fields.rain=rain?.run===stamp(entry.cycle)?rain.steps.find(f=>f.time===stamp(step.valid_time)):null;
  wideBounds=fields.rain?.bounds||null;
 }
 const wide=wideBounds&&regionalGeometry(wideBounds,iconA?iconWidth:2040);
 const sample={};
 await Promise.all(Object.entries(fields).map(async ([name,field])=>{
  if(!field||(!field.url&&!('rows' in field)))return;
  try{
   const rows=field.rows||await api.csvRows(field.url);
   const geometry=name==='rain'&&(hours===1||iconA)?wide:region;
   if(!geometry)return;
   const build=key=>{
    const values=rows.map(row=>row[key]);
    return model==='i'?window.MeteoFoxGrid.iconPointSampler(rows,values,geometry):regularSampler(rows,values,geometry,1)
   };
   if(name==='wind'){sample.u=build('u10_ms');sample.v=build('v10_ms')}
   else sample[name]=build('value')
  }catch{ /* Keep the other fields if one file is missing. */ }
 }));
 if(key!==wx.pointKey(index))return null;
 return {hours,time:fromSeries?frame.time:stamp(step.valid_time),at({lat,lng}){
  const values={};
  for(const [key,read] of Object.entries(sample)){
   const isWide=key==='rain'&&(hours===1||iconA);
   if(!(isWide?L.latLngBounds(wideBounds):regionalBounds).contains([lat,lng]))continue;
   const {width,height,x,y}=isWide?wide:region;
   const col=Math.min(width-1,Math.max(0,Math.floor(x(lng))));
   const line=Math.min(height-1,Math.max(0,Math.floor(y(lat))));
   values[key]=read(col,line)
  }
  return values
 }}
};
wx.cloudKey=()=>['lcc','mcc','hcc'].includes(product)?product:'tcc';
let retainedTime=null;
async function choose(switchTime,loadingNative=false){
 regionalGap=false;
 const token=++selection,old=switchTime??wx.times[wx.index];
 retainedTime=old??null;
 wx.pendingTime=switchTime??null;
 window.wxStop();resetLayer();wx.times=[];series=[];nativeTime=null;notice.hidden=true;
 const countries=(m==='g'||m==='i')&&!!product;
 if(m==='f'||countries)border.remove();
 else if(!map.hasLayer(border))border.addTo(map);
 if(m==='f'||['visibility_gfs','ceiling'].includes(requested))areaOutline.remove();
 else if(wideRain())areaOutline.remove();
 else areaOutline.setBounds(areaB).addTo(map);
 btn.disabled=m!=='f';btn.textContent='Traçado';btn.setAttribute('aria-pressed',String(chart));
 btn.title=btn.disabled?'Disponível apenas no IFS':'Traçado IFS';
 by('animateWind').disabled=m!=='f';
 interval.hidden=m!=='g';
 by('rainHours').hidden=m==='g';
 by('rainHours').textContent=m==='a'?'6 h':m==='i'?'3 h · A':'3 h';
 by('wxCloudModel').textContent='Nebulosidade';
 if(typeof sat!=='undefined'&&sat){sat.forecastBordersOn=countries||(m==='f'&&Object.hasOwn(names,product));sat.syncSatelliteBorders();}
 for(const b of by('modelSet').children)b.setAttribute('aria-pressed',String(m===b.dataset.m));
 for(const b of document.querySelectorAll('[data-cloud]'))b.checked=b.dataset.cloud===product;
 if(m!=='f'){
  by('fcRain').checked=product==='rain';by('fcGust').checked=product==='gust';by('fcTheta').checked=product==='thetae';
  for(const b of document.querySelectorAll('[data-fc-product]'))b.checked=b.dataset.fcProduct===product||(b.dataset.fcProduct==='tcucb'&&wx.regionalThunder);
 }
 window.wxRegionalThunderLegend?.(wx.regionalThunder);
 window.wxOpacity?.sync();
 window.wxSync();
 window.wxRefreshPoint(true);
 try{
  if(chart){
   charts=await read('./data/fronts/index.json');
   if(token!==selection)return;
   if(charts.area!=='A'||!charts.steps.length||Date.parse(charts.cycle_utc)+84*3600000<Date.now())throw Error('chart')
  }
  if(m==='f'&&product){
   const index=await read('./forecast_A_cloud_rgb_index.json');
   if(token!==selection)return;
   wx.run=Date.parse(index.run_utc);
   series=index.frames.map(f=>({...f,time:Date.parse(f.valid_utc)}))
  }else if(chart){
   wx.run=Date.parse(charts.cycle_utc);
   series=charts.steps.map(h=>({time:wx.run+h*3600000}))
  }else if(iconWide()){
   const data=await loadIcon();
   if(token!==selection)return;
   series=data.steps.slice();
   wx.run=data.run
  }else if(gfsRain()){
   const data=await loadHourly();
   if(token!==selection)return;
   series=hourlySeries(data,Number(interval.value));
   wx.run=Date.parse(data.cycle)
  }else if(product){
   const api=await import('./meteofox_model_sources.js');
   sources??=api.loadModels();
   const entry=(await sources)[ids[m]];
   if(token!==selection)return;
   wx.run=stamp(entry.cycle);
   series=Object.values(entry.steps).map(step=>regional(step,product,m)).filter(Boolean).sort((a,b)=>a.time-b.time)
  }else {if(!loadingNative)window.wxRefreshPoint();return}
  // A requested valid time may be between native steps or outside the run.
  // Keep the cursor there, without substituting a neighbouring forecast.
  if(Number.isFinite(switchTime)&&!series.some(f=>f.time===switchTime)){
   series.push({time:switchTime,missing:true});
   series.sort((a,b)=>a.time-b.time)
  }
  if(!series.length)throw Error(product);
  if(wideRain()){const b=series.find(f=>f.bounds)?.bounds;if(b)areaOutline.setBounds(b).addTo(map);}
  wx.times=series.map(f=>f.time);
  wx.index=old?wx.times.reduce((best,t,i)=>Math.abs(t-old)<Math.abs(wx.times[best]-old)?i:best,0):0;
  wx.pendingTime=null;
  retainedTime=wx.times[wx.index];
  if(window.mfAuto?.active&&!window.wxCurrent())wx.follow(mfAuto.times[mfAuto.i]);
  else{
   window.wxRefreshPoint();
   if(!window.wxCurrent())paint()
  }
  window.wxSync()
 }catch(e){if(token===selection){wx.pendingTime=null;unavailable(product||'chart');window.wxRefreshPoint()}}
}
window.wxHandle=(k,valid,defaultRainLayers=false)=>{
 if(k==='tcucb'&&canRegionalThunder()){
  regionalThunderEnabled=!regionalThunderEnabled;
  const check=by('fcBody').querySelector('[data-fc-product="tcucb"]');
  if(check)check.checked=regionalThunderEnabled;
  window.wxRegionalThunderLegend?.(wx.regionalThunder);
  window.wxOpacity?.focus(regionalThunderEnabled?'tcucb':productOpacityKey());
  wx.refreshThunderOverlay();return true;
 }
 if(['visibility_gfs','ceiling'].includes(k)){
  if(m!=='f'&&m!=='g'){m='g';chart=false;}
  requested=window.wxCurrent()===k?'':k;product='';choose(valid,true);return false
 }
 if(m==='f'){
  requested=window.wxCurrent()===k?'':k;
  product='';choose(valid,true);return false
 }
 if(['visibility_gfs','ceiling'].includes(window.wxCurrent()))window.wxReset();
 product=product===k?'':k;regionalThunderEnabled=canRegionalThunder()&&defaultRainLayers;window.wxOpacity?.focus(productOpacityKey());choose();return true
};
btn.onclick=()=>{chart=!chart;window.wxOpacity?.focus(chart?'f:chart':null);choose()};
for(const b of by('modelSet').children)b.onclick=()=>{
 if(m===b.dataset.m)return;
 const valid=window.wxNativeStamp()??wx.times[wx.index]??retainedTime;
 product=product||window.wxCurrent()||requested;
 window.wxReset();requested='';m=b.dataset.m;chart=false;regionalThunderEnabled=canRegionalThunder();window.wxOpacity?.focus(productOpacityKey());
 if((m==='f'||m==='g'&&['visibility_gfs','ceiling'].includes(product))&&window.wxNames[product]){window.wxNative(product,valid,product==='rain');return}
 choose(product?valid:null)
};
for(const b of document.querySelectorAll('[data-cloud]'))b.onchange=()=>{
 product=b.checked?b.dataset.cloud:'';regionalThunderEnabled=false;
 requested='';window.wxReset();window.wxOpacity?.focus(productOpacityKey());choose()
};
setInterval(async()=>{
 if(document.hidden)return;
 if(iconWide()){
  const token=selection;
  try{
   const data=await loadIcon();
   if(token===selection&&data.run>wx.run){sources=null;choose()}
  }catch{}
  return
 }
 if(!gfsRain())return;
 const token=selection;
 try{
  const data=await loadHourly();
  if(token===selection&&(Date.parse(data.cycle)>wx.run||(Date.parse(data.cycle)===wx.run&&data.frames.length>series.length*Number(interval.value)))){
   sources=null;choose()
  }
 }catch{ /* Keep the last complete cycle visible. */ }
},300000);
L.DomEvent.disableClickPropagation(bar);L.DomEvent.disableScrollPropagation(bar);
choose()
})();
