/** Original, generic DCS display layouts (P&ID-inspired, not copied from any vendor or site). viewBox 1000 x 540. */
export type Shape = { t: "column" | "vessel" | "hvessel" | "furnace" | "reactor" | "tank" | "hx" | "pump" | "comp" | "tower" | "box" | "riser"; x: number; y: number; w: number; h: number; label?: string };
export interface Display { area: string; title: string; shapes: Shape[]; lines: { p: number[][]; c?: string; dash?: boolean }[]; tags: { tag: string; x: number; y: number }[]; valves: { tag: string; x: number; y: number }[]; trend: string[]; texts?: { x: number; y: number; s: string }[] }

export const pvOf = (pid: string) => (pid === "PIC-704" ? "PI-701" : pid.replace("IC-", "I-"));

export const DISPLAYS: Display[] = [
  {
    area: "CDU", title: "Crude unit overview (desalter, preheat, furnace, atmospheric column, VDU)",
    shapes: [
      { t: "pump", x: 40, y: 330, w: 30, h: 30, label: "P-101" }, { t: "hx", x: 120, y: 320, w: 90, h: 40, label: "Cold train E-101..104" },
      { t: "hvessel", x: 240, y: 310, w: 120, h: 55, label: "Desalter D-101" }, { t: "hx", x: 390, y: 320, w: 90, h: 40, label: "Hot train E-105..108" },
      { t: "furnace", x: 510, y: 270, w: 90, h: 140, label: "H-101" }, { t: "column", x: 690, y: 60, w: 70, h: 400, label: "C-101" },
      { t: "hx", x: 800, y: 30, w: 70, h: 30, label: "E-110 condenser" }, { t: "hvessel", x: 880, y: 80, w: 100, h: 45, label: "D-102 reflux drum" },
      { t: "column", x: 860, y: 300, w: 60, h: 190, label: "VDU C-201" },
    ],
    lines: [
      { p: [[10, 345], [40, 345]] }, { p: [[70, 345], [120, 345]] }, { p: [[210, 340], [240, 340]] }, { p: [[360, 340], [390, 340]] }, { p: [[480, 340], [510, 340]] },
      { p: [[600, 300], [650, 300], [650, 380], [690, 380]] }, { p: [[725, 60], [725, 45], [800, 45]] }, { p: [[870, 45], [930, 45], [930, 80]] },
      { p: [[900, 125], [900, 160], [760, 160]] }, { p: [[980, 100], [995, 100]], c: "#64748b" }, { p: [[725, 460], [725, 520], [890, 520], [890, 490]] },
      { p: [[760, 220], [830, 220]], c: "#a3e635" }, { p: [[760, 270], [830, 270]], c: "#a3e635" },
      { p: [[300, 365], [300, 420]], c: "#38bdf8", dash: true },
    ],
    texts: [{ x: 835, y: 224, s: "kero / diesel" }, { x: 835, y: 274, s: "AGO" }, { x: 760, y: 535, s: "atmospheric residue → VDU" }, { x: 270, y: 432, s: "brine" }, { x: 8, y: 335, s: "crude" }],
    tags: [
      { tag: "FIC-100", x: 20, y: 270 }, { tag: "TI-102", x: 440, y: 255 }, { tag: "TIC-101", x: 560, y: 200 }, { tag: "FIC-102", x: 470, y: 440 }, { tag: "XI-114", x: 560, y: 470 },
      { tag: "TI-103", x: 250, y: 255 }, { tag: "LIC-103", x: 330, y: 400 }, { tag: "AI-104", x: 170, y: 420 }, { tag: "AI-107", x: 890, y: 175 },
      { tag: "TIC-109", x: 600, y: 60 }, { tag: "PIC-112", x: 880, y: 15 }, { tag: "TI-111", x: 890, y: 135 }, { tag: "LIC-113", x: 770, y: 112 }, { tag: "AI-110", x: 600, y: 120 },
      { tag: "XI-105", x: 600, y: 330 }, { tag: "XI-106", x: 600, y: 390 }, { tag: "XI-108", x: 770, y: 330 }, { tag: "XI-150", x: 930, y: 330 }, { tag: "XI-151", x: 930, y: 390 },
    ],
    valves: [{ tag: "FV-100", x: 95, y: 345 }, { tag: "FV-102", x: 525, y: 420 }, { tag: "LV-103", x: 300, y: 395 }, { tag: "FV-109", x: 790, y: 160 }, { tag: "PV-112", x: 972, y: 100 }],
    trend: ["FI-100", "TI-101", "TIC-101.SP", "TI-102", "FI-102", "XI-108", "AI-107", "PI-112"],
  },
  {
    area: "FCC", title: "FCC reactor-regenerator",
    shapes: [
      { t: "riser", x: 300, y: 120, w: 30, h: 340, label: "Riser" }, { t: "reactor", x: 260, y: 40, w: 110, h: 110, label: "Reactor R-201" },
      { t: "reactor", x: 520, y: 160, w: 150, h: 220, label: "Regenerator R-202" }, { t: "comp", x: 760, y: 400, w: 60, h: 60, label: "Main air blower" },
      { t: "furnace", x: 80, y: 360, w: 80, h: 110, label: "Feed heater" }, { t: "column", x: 80, y: 30, w: 60, h: 280, label: "Main fractionator" },
    ],
    lines: [
      { p: [[160, 440], [300, 440]] }, { p: [[260, 90], [140, 90]] }, { p: [[370, 120], [450, 120], [450, 200], [520, 200]], c: "#a16207" },
      { p: [[520, 330], [400, 330], [400, 420], [330, 420]], c: "#f97316" }, { p: [[790, 400], [790, 360], [670, 360]], c: "#38bdf8" }, { p: [[595, 160], [595, 60], [700, 60]], c: "#64748b" },
    ],
    texts: [{ x: 455, y: 150, s: "spent catalyst" }, { x: 405, y: 350, s: "regenerated catalyst (~700 °C)" }, { x: 705, y: 64, s: "flue gas" }, { x: 680, y: 380, s: "air" }, { x: 170, y: 456, s: "VGO feed" }],
    tags: [
      { tag: "FI-200", x: 170, y: 470 }, { tag: "TIC-201", x: 380, y: 40 }, { tag: "XI-205", x: 200, y: 200 }, { tag: "XI-206", x: 200, y: 260 },
      { tag: "TI-204", x: 690, y: 230 }, { tag: "XI-207", x: 690, y: 290 }, { tag: "AIC-203", x: 720, y: 100 }, { tag: "FIC-202", x: 840, y: 320 }, { tag: "XI-208", x: 520, y: 400 }, { tag: "FI-209", x: 410, y: 450 },
    ],
    valves: [{ tag: "TV-201", x: 370, y: 420 }, { tag: "IGV-202", x: 730, y: 360 }],
    trend: ["TI-201", "TI-204", "AI-203", "FI-202", "XI-206", "XI-207"],
  },
  {
    area: "U-330", title: "Diesel hydrotreater reactor loop",
    shapes: [
      { t: "hx", x: 120, y: 250, w: 110, h: 40, label: "Feed/effluent E-331" }, { t: "furnace", x: 290, y: 200, w: 80, h: 130, label: "H-331" },
      { t: "reactor", x: 450, y: 80, w: 80, h: 300, label: "R-331" }, { t: "hvessel", x: 620, y: 300, w: 120, h: 50, label: "HP separator" },
      { t: "comp", x: 640, y: 120, w: 60, h: 60, label: "Recycle compressor" }, { t: "column", x: 830, y: 160, w: 60, h: 260, label: "Stripper" },
    ],
    lines: [{ p: [[20, 270], [120, 270]] }, { p: [[230, 270], [290, 270]] }, { p: [[370, 240], [410, 240], [410, 70], [490, 70], [490, 80]] }, { p: [[490, 380], [490, 420], [590, 420], [590, 325], [620, 325]] },
      { p: [[680, 300], [680, 180]], c: "#38bdf8" }, { p: [[640, 150], [330, 150], [330, 200]], c: "#38bdf8" }, { p: [[740, 330], [830, 330]] }],
    texts: [{ x: 22, y: 262, s: "gas oil feed" }, { x: 420, y: 145, s: "recycle H2" }],
    tags: [{ tag: "FI-330", x: 30, y: 300 }, { tag: "TIC-331", x: 280, y: 360 }, { tag: "TI-332", x: 545, y: 200 }, { tag: "XI-337", x: 545, y: 260 }, { tag: "FI-335", x: 720, y: 120 }, { tag: "AI-336", x: 720, y: 190 }, { tag: "AI-333", x: 900, y: 440 }, { tag: "XI-334", x: 900, y: 480 }, { tag: "XI-338", x: 380, y: 400 }],
    valves: [{ tag: "FV-331", x: 330, y: 345 }],
    trend: ["TI-331", "TI-332", "AI-333", "XI-334", "AI-336"],
  },
  {
    area: "U-510", title: "Hydrogen header",
    shapes: [{ t: "furnace", x: 60, y: 120, w: 100, h: 150, label: "SMR + PSA" }, { t: "box", x: 60, y: 330, w: 100, h: 60, label: "CCR net gas" }, { t: "box", x: 330, y: 230, w: 380, h: 30, label: "H2 header" }, { t: "box", x: 820, y: 140, w: 140, h: 200, label: "Consumers: HDTs, HCU, isom, pygas HT" }],
    lines: [{ p: [[160, 200], [250, 200], [250, 245], [330, 245]], c: "#34d399" }, { p: [[160, 360], [250, 360], [250, 245]], c: "#34d399" }, { p: [[710, 245], [820, 245]], c: "#34d399" }, { p: [[600, 260], [600, 400], [700, 400]], c: "#64748b" }],
    texts: [{ x: 705, y: 415, s: "spill to fuel gas" }],
    tags: [{ tag: "PIC-701", x: 420, y: 150 }, { tag: "FI-702", x: 180, y: 140 }, { tag: "XI-703", x: 60, y: 60 }, { tag: "FI-705", x: 180, y: 380 }, { tag: "PIC-704", x: 620, y: 300 }, { tag: "FI-704", x: 720, y: 430 }, { tag: "FI-706", x: 720, y: 180 }, { tag: "XI-707", x: 830, y: 370 }],
    valves: [{ tag: "PV-704", x: 600, y: 360 }],
    trend: ["PI-701", "FI-702", "XI-707", "FI-704"],
  },
  {
    area: "U-900", title: "HP steam header and cooling water",
    shapes: [{ t: "furnace", x: 60, y: 120, w: 100, h: 150, label: "Boilers" }, { t: "box", x: 60, y: 330, w: 100, h: 60, label: "Process WHBs" }, { t: "box", x: 330, y: 230, w: 380, h: 30, label: "HP steam header 42 bar" }, { t: "box", x: 820, y: 180, w: 140, h: 130, label: "Turbines, letdowns, MP/LP users, VDU ejectors" }, { t: "tower", x: 360, y: 360, w: 120, h: 120, label: "Cooling tower" }],
    lines: [{ p: [[160, 200], [250, 200], [250, 245], [330, 245]], c: "#e2e8f0" }, { p: [[160, 360], [250, 360], [250, 245]], c: "#e2e8f0" }, { p: [[710, 245], [820, 245]], c: "#e2e8f0" }, { p: [[480, 430], [600, 430]], c: "#38bdf8" }],
    texts: [{ x: 605, y: 434, s: "cooling water supply" }],
    tags: [{ tag: "PIC-901", x: 420, y: 150 }, { tag: "FI-902", x: 180, y: 140 }, { tag: "FI-903", x: 180, y: 390 }, { tag: "FI-904", x: 720, y: 180 }, { tag: "TI-911", x: 620, y: 450 }, { tag: "XI-912", x: 500, y: 360 }],
    valves: [],
    trend: ["PI-901", "FI-902", "FI-904", "TI-911"],
  },
  {
    area: "U-950", title: "Gasoline tank TK-951 with 2oo3 overfill interlock I-951",
    shapes: [{ t: "tank", x: 380, y: 140, w: 220, h: 280, label: "TK-951" }, { t: "pump", x: 720, y: 395, w: 40, h: 40, label: "P-951" }],
    lines: [{ p: [[80, 170], [380, 170]], c: "#facc15" }, { p: [[600, 410], [720, 415]], c: "#facc15" }, { p: [[760, 415], [950, 415]], c: "#facc15" }],
    texts: [{ x: 82, y: 160, s: "gasoline rundown from blender" }, { x: 800, y: 405, s: "to shipping (batch)" }, { x: 640, y: 150, s: "LT-951A / B / C voted 2oo3" }],
    tags: [{ tag: "FI-952", x: 120, y: 190 }, { tag: "LI-951", x: 640, y: 200 }, { tag: "FI-953", x: 800, y: 440 }, { tag: "XI-954", x: 640, y: 270 }],
    valves: [{ tag: "XV-951", x: 300, y: 170 }],
    trend: ["LI-951", "FI-952", "FI-953"],
  },
];
