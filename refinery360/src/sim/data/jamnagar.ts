/**
 * Public-domain facts about the Jamnagar refining complex (Gujarat, India), gathered by web search in December 2026.
 * Only published nameplate / descriptive information is used. Nothing here is operating data, design data or
 * confidential information, and the model built on it is an independent educational approximation, not affiliated
 * with or endorsed by the owner. Where sources disagree, both values are listed.
 */
export interface PublicFact { key: string; label: string; value: string; source: string; url: string; date: string; note?: string }

export const JAMNAGAR_FACTS: PublicFact[] = [
  { key: "crude", label: "Crude processing capacity (whole complex)", value: "1.4 million bbl/d", source: "Company website, Refining & Marketing", url: "https://www.ril.com/businesses/energy/refining-marketing", date: "accessed 2026-12", note: "Also reported by Business Today (Oct 2026)." },
  { key: "crudeOld", label: "Earlier installed capacity", value: "1.24 million bbl/d (68.2 Mt/y)", source: "Company annual report 2018-19; Wikipedia", url: "https://www.ril.com/ar2018-19/refining-and-marketing.html", date: "2019", note: "Older figure; the difference reflects later expansion (not confirmed in detail)." },
  { key: "nci", label: "Nelson complexity index", value: "21.1", source: "Company website; Wikipedia (Nelson complexity index)", url: "https://en.wikipedia.org/wiki/Nelson_complexity_index", date: "accessed 2026-12" },
  { key: "two", label: "Site structure", value: "Two refineries: first commissioned 1999 (~660 kbbl/d); second, export-oriented, commissioned 2008 (initially ~580 kbbl/d)", source: "Wikipedia, Jamnagar Refinery", url: "https://en.wikipedia.org/wiki/Jamnagar_Refinery", date: "accessed 2026-12" },
  { key: "sez", label: "Second (export) refinery design, pre-commissioning", value: "CDU 580 kbpsd; FCC 200 kbpsd; delayed coker 160 kbpsd; alkylation 85 kbpsd; catalytic product hydrotreaters 360 kbpsd; polypropylene 900 kt/y", source: "ICIS News, 23 Jul 2007", url: "https://icis.com/explore/resources/news/2007/07/23/9046296/reliance-industries-pushes-to-complete-jamnagar-refinery", date: "2007", note: "Design intent before start-up, not current throughput." },
  { key: "big", label: "Units described as among the world's largest", value: "FCC, coker, alkylation, paraxylene, polypropylene, refinery off-gas cracker, petcoke gasification", source: "Company website, Refining & Marketing", url: "https://www.ril.com/businesses/energy/refining-marketing", date: "accessed 2026-12" },
  { key: "px", label: "Paraxylene / benzene capacity", value: "PX 4.6 Mt/y; benzene 1.4 Mt/y", source: "Company website, Aromatics", url: "https://ril.com/businesses/petrochemicals/aromatics", date: "accessed 2026-12" },
  { key: "rogc", label: "Refinery off-gas cracker (ROGC) ethylene capacity", value: "1.7 Mt/y (earlier reported 1.5 Mt/y)", source: "Company website; ICIS (commissioning, Jan 2018)", url: "https://icis.com/resources/news/2018/01/02/10179032/india-s-reliance-commissions-refinery-off-gas-cracker-at-jamnagar", date: "2018 / accessed 2026-12" },
  { key: "gasif", label: "Petcoke gasification", value: "Described as the largest petcoke gasifier; syngas for energy and for refinery hydrogen; assets transferred to a subsidiary (2021)", source: "Company website; Argus Media (2021)", url: "https://www.argusmedia.com/en/news-and-insights/latest-market-news/2277245-india-s-ril-to-transfer-gasification-operations", date: "2021", note: "No syngas or hydrogen capacity figure found in public sources." },
  { key: "grades", label: "Crude grades processed", value: "over 216 (company); more than 240 (S&P Global, 2026)", source: "Company website; S&P Global Commodity Insights", url: "https://www.spglobal.com/energy/en/news-research/latest-news/crude-oil/090826-appec-interview-reliance-banks-on-jamnagar-refinerys-flexibility-to-weather-crude-shocks", date: "2026" },
  { key: "sru", label: "Sulphur recovery requirement", value: "SRU efficiency not less than 99 % (regulatory condition)", source: "Environmental clearance pre-feasibility report", url: "https://environmentclearance.nic.in/writereaddata/Online/TOR/16_Nov_2021_15451393352077545PFR.pdf", date: "2021" },
];

/** Things the public sources do NOT give, which the model therefore assumes [A] or leaves open [O]. */
export const JAMNAGAR_GAPS = [
  "Crude slate shares (only 'heavy-crude' positioning and the number of grades are public): assumed.",
  "Whether, and how large, hydrocracking capacity is: not confirmed by the sources found; the model's hydrocracker share is an assumption.",
  "Unit operating conditions, catalysts, yields, energy use and emissions: generic training-model values, not site data.",
  "Gasifier hydrogen output: not public; the model sizes it to the hydrogen deficit.",
  "Product prices and margins: placeholders [O].",
  "Plot plan and equipment layout: the 3D view is generic, not the real site layout.",
];
