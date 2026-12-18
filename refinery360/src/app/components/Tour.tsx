import { useEffect } from "react";
import { useNav } from "../nav";

const STEPS: { page: string; area?: string; title: string; text: string }[] = [
  { page: "overview", title: "1 · The whole complex on one page", text: "This is a fictional refinery processing 1 500 tonnes of crude per hour. The Sankey diagram shows where every tonne goes. All numbers are calculated live by a chemical-engineering simulation, and the closure check proves nothing is lost: carbon and sulphur balance to about one part in a billion." },
  { page: "plant3d", title: "2 · The physical plant", text: "A 3D model of the site. Click any unit to see what it does and its live numbers. Turn on 'flow tracking' to watch product flows move between units." },
  { page: "cdu", title: "3 · A process unit explained", text: "Each unit page explains why the unit exists, how it works, what engineers watch, and shows the model's live results. Try the 'What if…?' panel: it re-solves the entire refinery." },
  { page: "fcc", title: "4 · The flagship: catalytic cracking", text: "The FCC cracks heavy oil on hot catalyst. Change the riser temperature in the what-if panel and see gasoline, LPG, coke and CO2 move together: that is the heat balance at work." },
  { page: "control", area: "CDU", title: "5 · The control room", text: "A live dynamic simulation with real PID controllers. Click TIC-101 to open its faceplate, change the setpoint and watch the trend. Alarms appear at the bottom." },
  { page: "trouble", title: "6 · Break something", text: "Pick a disturbance, for example 'H2 supply constraint', and introduce it. Watch alarms and trends, then open the diagnostic pathway, fault tree and plant-wide impact. Or try the mystery fault challenge." },
  { page: "optimise", title: "7 · Make better decisions", text: "A linear program chooses the most profitable crude slate within unit capacities and shows which constraint is worth relaxing (the shadow price). The answer is re-checked with the full model, and a CO2 cap shows the margin-vs-emissions trade-off." },
  { page: "safety", title: "8 · Safety and environment", text: "Teaching calculators for LOPA, SIL, relief sizing and flare radiation, plus HAZOP and bow-tie examples and a screening environmental footprint. Everything is conceptual and labelled as such." },
  { page: "learn", title: "9 · Learn and test yourself", text: "Plain-language basics, 25 quiz questions with explanations, interview questions and hands-on exercises. You can now explore freely." },
];

export function Tour() {
  const { tour, setTour, go } = useNav();
  useEffect(() => { if (tour !== null) go(STEPS[tour].page, STEPS[tour].area); }, [tour]);
  if (tour === null) return null;
  const s = STEPS[tour];
  return <div className="fixed bottom-4 right-4 w-[420px] z-50 card p-4 border-cyan-500 shadow-2xl shadow-black">
    <div className="text-[11px] text-cyan-400 mb-1">Guided tour · step {tour + 1} of {STEPS.length}</div>
    <div className="font-semibold mb-1">{s.title}</div>
    <div className="text-[13px] text-slate-300">{s.text}</div>
    <div className="flex gap-2 mt-3 justify-end">
      <button className="btn" onClick={() => setTour(null)}>Close</button>
      {tour > 0 && <button className="btn" onClick={() => setTour(tour - 1)}>Back</button>}
      {tour < STEPS.length - 1 ? <button className="btn btn-on" onClick={() => setTour(tour + 1)}>Next</button> : <button className="btn btn-on" onClick={() => setTour(null)}>Finish</button>}
    </div>
  </div>;
}
