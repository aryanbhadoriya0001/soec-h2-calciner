/**
 * Physical constants and unit conversions. SI internally (kg, s, K, Pa, J, mol).
 * Engineering units are produced ONLY through the helpers at the bottom of this file (UI edge).
 * Source: R-CODATA (R), definitions (atm, barrel). See docs/references.md.
 */
export const R = 8.314462618; // J/(mol K), exact (2019 SI)
export const P_ATM = 101325; // Pa
export const T_REF = 298.15; // K, enthalpy reference for elements (formation basis)
export const T60F = 288.706; // K, 60 degF: reference for specific gravity / API
export const RHO_W60 = 999.016; // kg/m3, water at 60 degF (IAPWS via R-CHEMICALS)
export const BBL = 0.158987294928; // m3 per US oil barrel (42 US gal), exact
export const HOURS_PER_YEAR_ONSTREAM_DEFAULT = 8000; // [A] see config

export const MW_ELEM: Record<string, number> = {
  C: 12.0107, H: 1.00794, O: 15.9994, N: 14.0067, S: 32.065, Cl: 35.453, Ar: 39.948,
};

export const K = (degC: number) => degC + 273.15;
export const C = (kelvin: number) => kelvin - 273.15;
export const bar = (barAbs: number) => barAbs * 1e5;
export const toBar = (pa: number) => pa / 1e5;
export const toBarg = (pa: number) => (pa - P_ATM) / 1e5;
export const barg = (bg: number) => bg * 1e5 + P_ATM;
export const mmHg = (mm: number) => mm * 133.322;
export const toMmHg = (pa: number) => pa / 133.322;
export const tph = (kgPerS: number) => kgPerS * 3.6; // t/h from kg/s
export const kgs = (tPerH: number) => tPerH / 3.6; // kg/s from t/h
export const MWfromW = (w: number) => w / 1e6;
export const apiFromSG = (sg: number) => 141.5 / sg - 131.5;
export const sgFromAPI = (api: number) => 141.5 / (api + 131.5);
/** kg/s to million tonnes per year at the given on-stream hours. */
export const mtpa = (kgPerS: number, hours = HOURS_PER_YEAR_ONSTREAM_DEFAULT) => (kgPerS * 3600 * hours) / 1e9;
/** kg/s of liquid at 60F with specific gravity sg -> barrels per stream day. */
export const bpsd = (kgPerS: number, sg: number) => (kgPerS * 86400) / (sg * RHO_W60) / BBL;
