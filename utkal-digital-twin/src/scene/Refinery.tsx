import { Environment, Lightformer, Sky } from '@react-three/drei';
import { EQUIPMENT } from '../data/equipment';
import { Site } from './Site';
import { PipeRacks } from './PipeRacks';
import { EquipmentItem } from './Equipment';
import { FlowPaths } from './FlowPaths';
import { Selection } from './Selection';
import { CameraRig } from './CameraRig';
import { AreaLabels } from './AreaLabels';
import { AlarmBeacons } from './AlarmBeacons';
import { WalkControls } from './WalkControls';
import { usePlant } from '../state/store';

const SUN: [number, number, number] = [700, 900, 450];

/** The whole refinery scene. Rendering only: no process calculations here. */
export function Refinery() {
  const walk = usePlant((s) => s.walk);
  return (
    <>
      <Sky sunPosition={SUN} turbidity={7} rayleigh={1.3} mieCoefficient={0.005} mieDirectionalG={0.85} distance={30000} />
      <fog attach="fog" args={['#c3cdd6', 2200, 9000]} />
      <hemisphereLight args={['#dce8f5', '#4d4236', 0.75]} />
      <directionalLight
        position={SUN}
        intensity={2.6}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-1150}
        shadow-camera-right={1150}
        shadow-camera-top={1000}
        shadow-camera-bottom={-1000}
        shadow-camera-near={50}
        shadow-camera-far={3000}
        shadow-bias={-0.0003}
        shadow-normalBias={0.8}
      />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={2} position={[0, 10, -10]} scale={[20, 6, 1]} />
        <Lightformer form="rect" intensity={1} position={[10, 5, 10]} scale={[20, 4, 1]} color="#ffd9a8" />
        <Lightformer form="ring" intensity={1.5} position={[-10, 12, 0]} scale={8} />
      </Environment>
      <Site />
      <PipeRacks />
      {EQUIPMENT.map((def) => <EquipmentItem key={def.tag} def={def} />)}
      <FlowPaths />
      <Selection />
      <AreaLabels />
      <AlarmBeacons />
      {walk ? <WalkControls /> : <CameraRig />}
    </>
  );
}
