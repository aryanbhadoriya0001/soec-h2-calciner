import { Component, type ReactNode, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Refinery } from './scene/Refinery';
import { TopBar } from './ui/TopBar';
import { LeftNav } from './ui/LeftNav';
import { RightPanel } from './ui/RightPanel';
import { BottomPanel } from './ui/BottomPanel';
import { ControlRoom } from './ui/control/ControlRoom';
import { CutawayViewer } from './ui/cutaway/CutawayViewer';
import { Toast, WalkHelp } from './ui/Overlays';
import { startSimulation } from './sim/bridge';
import { Loader } from './ui/Loader';
import { usePlant } from './state/store';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div className="flex h-full items-center justify-center p-8 text-center text-slate-300">
          <div>
            <div className="mb-2 text-lg font-semibold">The 3D view failed to start</div>
            <div className="mono text-xs text-rose-300">{this.state.error.message}</div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function hasWebGL() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

export default function App() {
  const [webgl] = useState(hasWebGL);
  const setReady = usePlant((s) => s.setReady);
  useEffect(() => { startSimulation(); }, []);
  if (!webgl) {
    return <div className="flex h-full items-center justify-center text-slate-300">This viewer needs WebGL 2. Please use a recent desktop browser with hardware acceleration on.</div>;
  }
  return (
    <div className="relative h-full w-full">
      <ErrorBoundary>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [700, 560, 860], fov: 42, near: 1, far: 30000 }}
          gl={{ antialias: true, logarithmicDepthBuffer: true }}
          onCreated={() => requestAnimationFrame(() => requestAnimationFrame(setReady))}
        >
          <Refinery />
        </Canvas>
      </ErrorBoundary>
      <div className="pointer-events-none absolute inset-0 z-10">
        <LeftNav />
        <RightPanel />
        <CutawayViewer />
        <ControlRoom />
        <BottomPanel />
        <TopBar />
        <WalkHelp />
        <Toast />
      </div>
      <Loader />
    </div>
  );
}
