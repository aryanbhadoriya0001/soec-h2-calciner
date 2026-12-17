import { useEffect, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { EquipmentDef } from '../data/types';
import { areaById } from '../data/areas';
import { usePlant } from '../state/store';
import { registry } from './registry';
import { UnitCtx } from './simLink';
import { MAT } from './materials';
import { Digester, Evaporator, Precipitator, Silo, Tank, Thickener, Washer } from './equipment/vessels';
import { Conveyor, CoolingTower, DrumFilter, Mill, Reclaimer, Stacker, Stockpile, TransferTower } from './equipment/machines';
import { Building, CycloneStructure, ESP, GSC, HeaterBank, ResidueStack, Stack, VesselShed } from './equipment/structures';

/** Renders one unit of an equipment definition by kind. */
function Unit({ def }: { def: EquipmentDef }) {
  const d = def.dims;
  const zone = areaById(def.area)?.zone;
  const tankMat = zone === 'red' ? MAT.tankRed : MAT.tankWhite;
  switch (def.kind) {
    case 'tank': return <Tank dims={d} mat={d.dome ? MAT.cladding : tankMat} />;
    case 'digester': return <Digester dims={d} />;
    case 'thickener': return <Thickener dims={d} liquor={zone === 'red' ? MAT.liquorRed : MAT.liquorClear} />;
    case 'washer': return <Washer dims={d} />;
    case 'precipitator': return <Precipitator dims={d} />;
    case 'silo': return <Silo dims={d} />;
    case 'evaporator': return <Evaporator dims={d} />;
    case 'building': return <Building dims={d} color={def.color} />;
    case 'mill': return <Mill dims={d} />;
    case 'stockpile': return <Stockpile dims={d} color={def.color ?? '#9a5a2e'} />;
    case 'transferTower': return <TransferTower dims={d} />;
    case 'stacker': return <Stacker dims={d} />;
    case 'reclaimer': return <Reclaimer dims={d} />;
    case 'drumFilter': return <DrumFilter dims={d} />;
    case 'coolingTower': return <CoolingTower dims={d} />;
    case 'heaterBank': return <HeaterBank dims={d} />;
    case 'vesselShed': return <VesselShed dims={d} />;
    case 'cycloneStructure': return <CycloneStructure dims={d} />;
    case 'gsc': return <GSC dims={d} />;
    case 'esp': return <ESP dims={d} />;
    case 'stack': return <Stack dims={d} />;
    case 'residueStack': return <ResidueStack dims={d} />;
    case 'conveyor': return null; // drawn from its world path below
  }
}

/** One equipment definition: all of its units, pickable as one item. */
export function EquipmentItem({ def }: { def: EquipmentDef }) {
  const ref = useRef<THREE.Group>(null);
  const select = usePlant((s) => s.select);
  const hover = usePlant((s) => s.hover);

  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    registry.set(def.tag, g);
    return () => { registry.delete(def.tag); };
  }, [def.tag]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    select(def.tag);
  };
  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    hover(def.tag);
    document.body.style.cursor = 'pointer';
  };
  const onOut = () => {
    hover(null);
    document.body.style.cursor = 'auto';
  };

  return (
    <group ref={ref} name={def.tag} onClick={onClick} onPointerOver={onOver} onPointerOut={onOut}>
      {def.kind === 'conveyor' && def.path ? (
        <UnitCtx.Provider value={{ tag: def.tag, idx: 0 }}>
          <Conveyor path={def.path} width={def.dims.width} color={def.color} />
        </UnitCtx.Provider>
      ) : (
        def.positions.map(([x, z], i) => (
          <UnitCtx.Provider key={i} value={{ tag: def.tag, idx: i }}>
            <group position={[x, 0, z]} rotation={[0, def.rotY ?? 0, 0]}>
              <Unit def={def} />
            </group>
          </UnitCtx.Provider>
        ))
      )}
    </group>
  );
}
