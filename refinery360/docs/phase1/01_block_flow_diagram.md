# 01 Block flow diagram, unit list and stream map

Illustrative configuration. Stream ids (S-xxx) become the keys of the stream database in Phase 3.

## 1. Refinery block flow diagram

```mermaid
flowchart LR
  subgraph A[Zone A Crude handling]
    CR[Crude receipt<br/>marine/pipeline] --> TF[U-100 Crude tank farm]
  end
  TF -->|S-101 crude| DS[U-110 Desalter + preheat train]
  DS -->|S-111 desalted crude| CDU[U-110 Preflash + CDU]
  DS -->|S-112 brine| ETP[Effluent treatment]

  CDU -->|S-113 off-gas| GSU[Saturated gas / LPG recovery]
  CDU -->|S-114 LN| NSPLIT{Naphtha split}
  CDU -->|S-115 HN| NHT[U-310 NHT]
  CDU -->|S-116 kero| KHT[U-320 KHT]
  CDU -->|S-117 LGO| DHDT[U-330 DHDT]
  CDU -->|S-118 HGO| DHDT
  CDU -->|S-119 AR| VDU[U-120 VDU]

  VDU -->|S-121 LVGO| VGOHT[U-340 VGO-HT]
  VDU -->|S-122 HVGO| SPLITVGO{VGO split}
  VDU -->|S-123 VR| COKER[U-400 Delayed coker<br/>optional]
  VDU -->|S-124 VR alt| FO[Fuel-oil / bitumen pool]

  SPLITVGO -->|S-125| VGOHT
  SPLITVGO -->|S-126| HCU[U-300 Hydrocracker]
  VGOHT -->|S-341 HT-VGO| FCC[U-200 FCC + gas concentration]

  FCC -->|S-201 dry gas| FG[U-840 Fuel gas]
  FCC -->|S-202 C3/C4| PRU[Propylene recovery / C4 split]
  FCC -->|S-203 FCC gasoline| GHDS[U-210 Selective gasoline HDS]
  FCC -->|S-204 LCO| DHDT
  FCC -->|S-205 slurry| FO
  FCC -->|S-206 flue gas| STACK[(Stack)]

  HCU -->|S-301 LPG| GSU
  HCU -->|S-302 naphtha| NHT
  HCU -->|S-303 kero/jet| JETPOOL[Jet pool]
  HCU -->|S-304 diesel| DSLPOOL[Diesel pool]
  HCU -->|S-305 UCO| UCOSPLIT{UCO split}
  UCOSPLIT -->|S-306 recycle| HCU
  UCOSPLIT -->|S-307 to cracker| SC

  COKER -->|S-401 gas| GSU
  COKER -->|S-402 coker naphtha| NHT
  COKER -->|S-403 LCGO| DHDT
  COKER -->|S-404 HCGO| HCU
  COKER -->|S-405 petcoke| COKEYARD[(Petcoke)]

  NHT -->|S-311 HT-naphtha| CCR[U-350 CCR reformer]
  KHT -->|S-321| JETPOOL
  DHDT -->|S-331| DSLPOOL
  GHDS -->|S-211| GASPOOL[Gasoline pool]
  CCR -->|S-351 reformate| AROSPLIT{Reformate split}
  AROSPLIT -->|S-352| GASPOOL
  AROSPLIT -->|S-353| ARO
  CCR -->|S-354 net H2| H2NET[U-510 H2 network]

  NSPLIT -->|S-131 LN to cracker| SC[U-600 Steam cracker]
  NSPLIT -->|S-132 LN to gasoline| GASPOOL
  GSU -->|S-141 LPG| LPGPOOL[LPG]
  GSU -->|S-142 C2/C3 to cracker| SC
```

## 2. Hydrogen, sulphur and petrochemical block flow diagram

```mermaid
flowchart LR
  NG[(Natural gas)] -->|S-501| SMR[U-500 SMR + shift + PSA]
  SMR -->|S-502 H2 99.9%| H2NET[U-510 H2 headers]
  SMR -->|S-503 PSA tail gas| FG[U-840 Fuel gas]
  CCRH2[CCR net H2 S-354] --> H2NET
  SCH2[Cracker H2 S-605] --> H2NET
  H2NET --> NHT[NHT] & KHT[KHT] & DHDT[DHDT] & VGOHT[VGO-HT] & HCU[HCU] & GHDS[Gasoline HDS] & PGHT[U-610 Pygas HT]
  H2NET -->|S-511 purge| FG

  NHT & KHT & DHDT & VGOHT & HCU & GHDS -->|sour gas| AMINE[U-520 Amine absorbers + regen]
  FCCG[FCC/coker sour gases] --> AMINE
  AMINE -->|S-521 sweet fuel gas| FG
  AMINE -->|S-522 acid gas| SRU[U-540 Claus SRU + TGTU]
  SWS[U-530 Sour water stripper] -->|S-531 SWS gas NH3+H2S| SRU
  SRU -->|S-541 liquid sulphur| SPIT[(Sulphur storage)]
  SRU -->|S-542 tail gas| INC[Incinerator/stack]

  SC[U-600 Steam cracker furnaces] --> QT[Quench + primary fractionator]
  QT -->|S-601 pyrolysis fuel oil| FO[(Fuel oil)]
  QT --> CGC[Cracked-gas compressor + caustic wash + dryers]
  CGC --> CE[Cold box, demethaniser, deethaniser,<br/>acetylene converter, C2 splitter,<br/>depropaniser, C3 splitter, debutaniser]
  CE -->|S-602 polymer-grade C2=| PE[U-700 PE]
  CE -->|S-603 polymer-grade C3=| PP[U-710 PP]
  FCCC3[FCC propylene S-202] --> PP
  CE -->|S-604 mixed C4| C4OUT[(C4 product / butadiene option)]
  CE -->|S-605 H2-rich| H2NET
  CE -->|S-606 CH4-rich| FG
  CE -->|S-607 ethane/propane recycle| SC
  CE -->|S-608 raw pygas| PGHT
  PGHT -->|S-611 HT-pygas| ARO[U-650 Aromatics complex]
  REF[Reformate S-353] --> ARO
  ARO -->|S-651| BZ[(Benzene)]
  ARO -->|S-652| TOL[(Toluene)]
  ARO -->|S-653| PX[(Paraxylene)]
  ARO -->|S-654 raffinate| SC
  BZ -->|S-655 if D-005=SM| SM[U-720 EB/SM/PS]
  CE -->|S-609 if D-005=SM| SM
  PE --> PEP[(PE pellets)]
  PP --> PPP[(PP pellets)]
  SM --> PSP[(PS pellets)]
```

Notes:
- Aromatics raffinate (S-654) going back to the cracker is a real and common integration loop. It is a recycle the flowsheet solver must converge.
- If D-005 = PVC: ethylene + **imported Cl2** to EDC (direct chlorination + oxychlorination), EDC cracking to VCM, HCl recycled to oxychlorination ("balanced process"), and suspension polymerisation of VCM to PVC. The flowsheet shows the Cl2 boundary explicitly.

## 3. Stream map (feed, intermediate, product)

| Category | Streams | Tracked properties (beyond T, P, flow, composition) |
|---|---|---|
| Crude | S-101, S-111 | API, S wt%, N ppm, salt, BS&W, TBP, CCR, Ni+V, TAN |
| Light ends | S-113, S-141, S-142, S-201, S-202, S-301, S-401 | Composition by discrete species |
| Naphthas | S-114, S-115, S-131, S-132, S-302, S-311, S-402 | PONA, S, N, RVP, RON (blend index) |
| Middle distillates | S-116, S-117, S-118, S-204, S-303, S-304, S-403 | S, N, aromatics, cetane index, flash, cold flow indicator |
| Gas oils | S-121, S-122, S-125, S-126, S-341, S-404 | S, N, CCR, metals, Watson K, aromatics |
| Residues | S-119, S-123, S-124, S-205 | CCR, metals, S, viscosity indicator |
| Hydrogen | S-354, S-502, S-605, S-511 | Purity, H2 partial pressure at consumer |
| Sour | S-521, S-522, S-531 | H2S, NH3, CO2, hydrocarbons |
| Olefins and aromatics | S-602 to S-611, S-651 to S-655 | Purity spec, key impurities (acetylene, MAPD, sulphur in pygas) |
| Products | Pools, pellets, sulphur, coke | Spec targets vs computed property (spec margin) |
| Emissions | S-206, S-542, furnace flue gases, flare | CO2, SO2, NOx (factor-based, labelled), particulates (labelled) |

Property blending (RON, cetane index, RVP, cold flow) uses **blending indices**, not linear mixing by volume.
Each index's source and validity are recorded in the reference database.
