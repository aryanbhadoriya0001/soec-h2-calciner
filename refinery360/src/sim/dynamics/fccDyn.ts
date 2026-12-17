/**
 * Lumped dynamic model of the FCC reactor-regenerator (training model) [A], in the spirit of the
 * classic Kurihara / Lee-Groves / Amoco Model IV teaching models (R-MCFARLANE-1993):
 *
 * States: Treg (regenerator bed temperature, K), Crgc (coke on regenerated catalyst, kg/kg)
 *
 * Riser (quasi-steady, algebraic, solved each step for ROT):
 *   G cp_c (Treg - ROT) = F [ cp_f (ROT - Tfeed) + dHv + dHcr X/X0 ]
 *   X/(1-X) = k0 (CTO/CTO0) a phi(Crgc) exp(-Ex/R (1/ROT - 1/ROT0))       (second-order cracking, Weekman form)
 *   coke make Ck = F [ y_cat0 ((X/(1-X)) / (X0/(1-X0)))^0.75 + y_add ]
 *
 * Regenerator:
 *   W cp_c dTreg/dt = G cp_c (Tsc - Treg) + m_air cp_air (Tair - Treg) + Rb dHc - Qloss0
 *   W dCrgc/dt     = Ck - Rb
 *   Rb = kb exp(-Eb/R (1/Treg - 1/Treg0)) W Crgc yO2,   yO2 = (A - nu Rb)/N_flue   =>  Rb = kA / (N + k nu)
 *
 * All base-point constants (dHv_eff, k0, kb, Qloss0) are CALIBRATED so that the model reproduces the
 * steady-state FCC solution exactly at t = 0; the dynamic constants (inventory, Eb, Ex) are illustrative [A].
 * Integration: classical RK4 (rk4Step). The model can show the well-known open-loop heat-balance
 * behaviour (ROT/Treg interaction, coke build-up when air is short) but is not a validated plant model.
 */
import { rk4Step, brent } from "../core/numerics";
import { R } from "../core/constants";

export interface FccBase {
  F: number; Tfeed: number; ROT: number; Treg: number; G: number; cokeYield: number; air: number;
  dHcr: number; conv: number; Tair: number; ccrCoke: number;
}
export interface FccDynParams { W: number; cpc: number; cpf: number; cpAir: number; Ex: number; Eb: number; Crgc0: number; dHc: number; nu: number; alphaC: number; dTstrip: number }
export const FCC_DYN_DEFAULTS: FccDynParams = {
  W: 180000, cpc: 1.15, cpf: 3.0, cpAir: 1.08, Ex: 60000, Eb: 150000, Crgc0: 0.0005,
  // full-burn coke (6.5 wt% H): 0.935 x 32.79 MJ/kg C + 0.065 x 120 MJ/kg H (to water vapour)
  dHc: 0.935 * 32790 + 0.065 * 120000,
  nu: 1000 * (0.935 / 12.011 + 0.065 / 1.008 / 4), alphaC: 100, dTstrip: 8,
};

export interface FccInputs { F: number; Tfeed: number; G: number; air: number; activity: number; ccrFactor: number; Tair: number }
export interface FccOutputs { ROT: number; Treg: number; CTO: number; X: number; cokeYield: number; Ck: number; Rb: number; yO2: number; Crgc: number; Csc: number; afterburnRisk: boolean; valid: boolean }

export class FccDynamic {
  Treg: number; Crgc: number;
  readonly p: FccDynParams; readonly b: FccBase;
  private dHv: number; private k0: number; private yCat0: number; private yAdd0: number; private kb: number; private Qloss0: number; private N0: number;
  out!: FccOutputs;
  constructor(base: FccBase, p: Partial<FccDynParams> = {}) {
    this.p = { ...FCC_DYN_DEFAULTS, ...p }; this.b = base;
    const q = this.p;
    const CTO0 = base.G / base.F;
    this.dHv = (base.G * q.cpc * (base.Treg - base.ROT)) / base.F - q.cpf * (base.ROT - base.Tfeed) - base.dHcr;
    this.k0 = base.conv / (1 - base.conv) / CTO0;
    this.yAdd0 = Math.min(base.ccrCoke, 0.6 * base.cokeYield);
    this.yCat0 = base.cokeYield - this.yAdd0;
    const Ck0 = base.F * base.cokeYield;
    const A0 = (base.air / 0.02896) * 0.2095; // mol O2/s
    this.N0 = base.air / 0.02896;
    const yO2 = (A0 - q.nu * Ck0) / this.N0;
    if (yO2 <= 0) throw new Error("FCC base: air below stoichiometric");
    this.kb = Ck0 / (q.W * q.Crgc0 * yO2);
    const Tsc = base.ROT - q.dTstrip;
    this.Qloss0 = base.G * q.cpc * (Tsc - base.Treg) + base.air * q.cpAir * (base.Tair - base.Treg) + Ck0 * q.dHc;
    this.Treg = base.Treg; this.Crgc = q.Crgc0;
    this.out = this.algebraic(this.Treg, this.Crgc, { F: base.F, Tfeed: base.Tfeed, G: base.G, air: base.air, activity: 1, ccrFactor: 1, Tair: base.Tair });
  }
  get dHvEff() { return this.dHv; }
  get QlossBase() { return this.Qloss0; }

  private conversion(ROT: number, CTO: number, u: FccInputs, Crgc: number) {
    const phi = Math.exp(-this.p.alphaC * Math.max(0, Crgc - this.p.Crgc0));
    const r = this.k0 * CTO * u.activity * phi * Math.exp((-this.p.Ex / R) * (1 / ROT - 1 / this.b.ROT));
    return r / (1 + r);
  }
  algebraic(Treg: number, Crgc: number, u: FccInputs): FccOutputs {
    const q = this.p, b = this.b;
    const CTO = u.G / Math.max(1e-9, u.F);
    const bal = (ROT: number) => u.G * q.cpc * (Treg - ROT) - u.F * (q.cpf * (ROT - u.Tfeed) + this.dHv + (b.dHcr * this.conversion(ROT, CTO, u, Crgc)) / b.conv);
    let ROT: number;
    try { ROT = brent(bal, u.Tfeed - 50, Treg + 1, 1e-9); } catch { ROT = (u.G * q.cpc * Treg + u.F * q.cpf * u.Tfeed) / (u.G * q.cpc + u.F * q.cpf); }
    const X = this.conversion(ROT, CTO, u, Crgc);
    const sev = X / (1 - X) / (b.conv / (1 - b.conv));
    const cokeYield = this.yCat0 * Math.pow(Math.max(1e-6, sev), 0.75) + this.yAdd0 * u.ccrFactor;
    const Ck = u.F * cokeYield;
    const A = (u.air / 0.02896) * 0.2095, N = u.air / 0.02896;
    const kk = this.kb * Math.exp((-q.Eb / R) * (1 / Treg - 1 / b.Treg)) * q.W * Math.max(0, Crgc);
    const Rb = (kk * A) / (N + kk * q.nu);
    const yO2 = N > 0 ? (A - q.nu * Rb) / N : 0;
    return { ROT, Treg, CTO, X, cokeYield, Ck, Rb, yO2, Crgc, Csc: Crgc + Ck / Math.max(1e-9, u.G), afterburnRisk: yO2 < 0.005,
      // outside this window the lumped model is being extrapolated (heat balance lost / unrealistic severity)
      valid: Treg > 873.15 && Treg < 1053.15 && ROT > 743.15 && ROT < 853.15 };
  }
  private deriv(u: FccInputs) {
    const q = this.p;
    return (_t: number, y: Float64Array) => {
      const o = this.algebraic(y[0], y[1], u);
      const Tsc = o.ROT - q.dTstrip;
      const dT = (u.G * q.cpc * (Tsc - y[0]) + u.air * q.cpAir * (u.Tair - y[0]) + o.Rb * q.dHc - this.Qloss0) / (q.W * q.cpc);
      const dC = (o.Ck - o.Rb) / q.W;
      return Float64Array.from([dT, dC]);
    };
  }
  step(u: FccInputs, h: number): FccOutputs {
    const y = rk4Step(this.deriv(u), 0, Float64Array.from([this.Treg, this.Crgc]), h);
    this.Treg = y[0]; this.Crgc = Math.max(0, y[1]);
    this.out = this.algebraic(this.Treg, this.Crgc, u);
    return this.out;
  }
}
