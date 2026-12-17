# 05 3D plant layout and rendering design

## 1. Plot plan logic (generic, not any real site)

The layout follows widely taught plant-layout principles (CCPS layout guidance, API RP 752 concept of
occupied-building siting). These are used **as concepts only**; no spacing value is claimed to meet a code.

```
            N  (prevailing wind from SW -> NE, assumed [A])
  +-----------------------------------------------------------------------------------+
  | Zone A  Crude tank farm (bunded)         | Product tank farm + blending (U-900)    |
  |  floating-roof tanks, transfer pumps     | gasoline/diesel/ATF/LPG spheres         |
  +------------------- main pipe-rack spine (E-W), secondary racks N-S ----------------+
  | B CDU | C VDU | F Hydrotreaters | D FCC + GCU | E HCU | G CCR | H Coker | H2/SMR   |
  +------------------------------------------------------------------------------------+
  | Utilities: CPP/boilers, cooling towers, DM/BFW, air/N2  | Amine, SWS, SRU, S yard   |
  +------------------------------------------------------------------------------------+
  | I Steam cracker (furnace row + cold end) | J Aromatics | K PE | K PP | K third polymer + silos, bagging |
  +------------------------------------------------------------------------------------+
  Control room + admin: upwind (SW corner), away from process blocks
  Flare: downwind (NE), at distance, with its knock-out drum and header along the rack
```

Rules encoded in the layout generator:
1. Process flows left to right along the rack spine (crude → primary → conversion → treating → petrochemicals).
2. Fired heaters at block edges, upwind of hydrocarbon-handling equipment.
3. Furnace rows of the cracker in a line with a common stack corridor.
4. Pumps under the pipe rack; air coolers on top of the rack.
5. Tank farms bunded, with separation from process blocks.
6. Every zone has road access on two sides.

## 2. Equipment is generated from engineering data

| Equipment | Generator inputs (from the engine / equipment registry) | Geometry |
|---|---|---|
| Column | diameter(s), tray count, tray spacing, skirt, nozzles at feed/draw stages | Stacked cylinders + swage, platforms every N trays, ladders, nozzles at the right stage heights |
| Drum / vessel | D, L, orientation | Cylinder + 2:1 elliptical heads, saddles or skirt |
| Tank | capacity, D/H ratio, roof type | Floating roof moves with simulated level |
| Shell-and-tube exchanger | shell D, length, TEMA type | Shell, channel head, nozzles; cutaway shows tube bundle |
| Fired heater | duty → firebox size (illustrative) | Box/cylindrical firebox, convection section, stack |
| Pump / compressor | type, driver | Pump on baseplate + motor; centrifugal compressor casing + driver; rotating shaft animation |
| FCC | riser height, reactor/regen diameters | Riser, reactor vessel, regenerator, standpipes, slide valves, cyclones (cutaway) |
| Pipe | stream id, line size | Routed along racks via orthogonal routing; flow animation by UV scroll shader, speed ∝ velocity |

So a reflux change that alters the column's tray loading changes the flooding-indicator colour on the
**same** column object. The 3D object is a view of the engineering object.

## 3. Rendering architecture (performance)

- React Three Fiber scene graph per zone; zones are lazy-loaded when the camera approaches (Suspense).
- **InstancedMesh** for repeated parts (pipe supports, ladders, platform grating, valves, bolts, rack bays).
- Merged static geometry per zone (BufferGeometryUtils) and LOD (Drei `<Detailed>`) for far zones.
- One shared material library (PBR, physically plausible metals/paint), baked ambient occlusion for structures.
- Cutaways by **clipping planes** with capped sections (stencil), used for columns, exchangers, the FCC and the coke drum.
- Flow, temperature and level visualisation via shader uniforms that the worker updates. The React tree does not re-render per simulation tick.
- Selection via a BVH (three-mesh-bvh) for fast raycasts; each mesh carries its `equipmentId`.
- Target: 60 fps on a mid-range laptop GPU with the full complex at far LOD; measured in Phase 5 with a perf budget test.

## 4. Cameras and navigation

Orbit (default), first-person walk (pointer lock, collision with a simplified nav-mesh), top view (orthographic plot
plan), unit focus (camera rail to a unit's bounding box), equipment cutaway, and **process flow tracking**:
the camera follows a stream id from crude tank to product, with live values overlaid.

## 5. Interactions

Click equipment → inspector panel (registry data, live variables, model, validity, documentation) →
"Open DCS display" (navigates to the matching control screen) → "Learn this unit" (learning centre page).
Hover shows a tag tooltip (e.g. `110-C-101 Atmospheric column`).

Tag convention (ISA-5.1 style, illustrative): `<unit>-<type>-<seq>[A/B]`, e.g. `110-F-101` CDU furnace,
`110-P-103A/B` reflux pumps, `110-FIC-105` reflux flow controller, `200-TIC-201` riser outlet temperature controller.
