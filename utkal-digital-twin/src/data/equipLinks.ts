/** Which start/stop items (simulator keys) belong to each 3D equipment tag. */
export const EQUIP_ITEMS: Record<string, { key: string; label: string }[]> = {
  '100-CV-02': [{ key: '100-CV-02', label: 'Overland conveyor' }],
  '100-CV-04': [{ key: '100-CV-04', label: 'Reclaim conveyor' }],
  '100-SR-02': [{ key: '100-CV-04', label: 'Reclaim conveyor' }],
  '200-ML-01': [{ key: '200-ML-01A', label: 'Ball mill A' }, { key: '200-ML-01B', label: 'Ball mill B' }],
  '300-HX-01': [
    { key: '300-PU-01A', label: 'Feed pump circuit 1' }, { key: '300-PU-01B', label: 'Feed pump circuit 2' },
    { key: '300-PU-01C', label: 'Feed pump circuit 3' }, { key: '300-PU-01S', label: 'Installed spare pump' },
  ],
  '300-DG-01': [
    { key: '300-PU-01A', label: 'Feed pump circuit 1' }, { key: '300-PU-01B', label: 'Feed pump circuit 2' },
    { key: '300-PU-01C', label: 'Feed pump circuit 3' }, { key: '300-PU-01S', label: 'Installed spare pump' },
  ],
  '420-FL-01': ['A', 'B', 'C', 'D'].map((l) => ({ key: `420-FL-01${l}`, label: `Security filter ${l}${l === 'D' ? ' (standby)' : ''}` })),
  '500-PR-01': Array.from({ length: 12 }, (_, i) => ({ key: `500-AG-${String(i + 1).padStart(2, '0')}`, label: `Agitator P${i + 1}` })),
  '600-EV-01': ['A', 'B', 'C'].map((l, i) => ({ key: `600-EV-01${l}`, label: `Evaporator line ${i + 1}` })),
  '700-CL-01': ['A', 'B', 'C'].flatMap((l, i) => [
    { key: `700-CL-01${l}`, label: `GSC line ${i + 1} fuel / feed` }, { key: `700-FN-01${l}`, label: `GSC line ${i + 1} ID fan` },
  ]),
  '810-BL-01': ['A', 'B', 'C'].map((l, i) => ({ key: `810-BL-01${l}`, label: `Boiler ${i + 1}` })),
  '820-CT-01': ['A', 'B', 'C'].map((l, i) => ({ key: `820-PU-01${l}`, label: `CW pump ${i + 1}` })),
};

export const ITEM_GROUPS: { title: string; keys: string[] }[] = [
  { title: 'Bauxite and grinding', keys: ['100-CV-02', '100-CV-04', '200-ML-01A', '200-ML-01B'] },
  { title: 'Digestion feed pumps', keys: ['300-PU-01A', '300-PU-01B', '300-PU-01C', '300-PU-01S'] },
  { title: 'Security filters', keys: ['420-FL-01A', '420-FL-01B', '420-FL-01C', '420-FL-01D'] },
  { title: 'Precipitator agitators', keys: Array.from({ length: 12 }, (_, i) => `500-AG-${String(i + 1).padStart(2, '0')}`) },
  { title: 'Evaporation lines', keys: ['600-EV-01A', '600-EV-01B', '600-EV-01C'] },
  { title: 'Calciners and ID fans', keys: ['700-CL-01A', '700-CL-01B', '700-CL-01C', '700-FN-01A', '700-FN-01B', '700-FN-01C'] },
  { title: 'Boilers', keys: ['810-BL-01A', '810-BL-01B', '810-BL-01C'] },
  { title: 'Cooling-water pumps', keys: ['820-PU-01A', '820-PU-01B', '820-PU-01C'] },
];
