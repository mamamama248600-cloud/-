import * as THREE from 'three';
import { CarCustomization, CarSpec, DEFAULT_CUSTOMIZATION, UnderglowOption } from './types';

export interface CarRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  steeringWheel: THREE.Group;
  wheels: Array<{
    pivot: THREE.Group;
    spin: THREE.Group;
    isFront: boolean;
  }>;
  paintMaterial: THREE.MeshPhysicalMaterial;
  rimMaterial: THREE.MeshStandardMaterial;
  caliperMaterial: THREE.MeshStandardMaterial;
  brakeLightMaterial: THREE.MeshStandardMaterial;
  headlightMaterial: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  flames: THREE.Mesh[];
  underglowMesh: THREE.Mesh;
  liveryGroup: THREE.Group;
  wingGroup: THREE.Group;
  shadowPlane: THREE.Mesh;
  policeRedMat?: THREE.MeshBasicMaterial;
  policeBlueMat?: THREE.MeshBasicMaterial;
  dashRpmBar?: THREE.Mesh;
  dispose: () => void;
}

const UNDERGLOW_COLORS: Record<UnderglowOption, number> = {
  none: 0x000000,
  amber: 0xf59e0b,
  cyan: 0x38bdf8,
  red: 0xef4444,
  white: 0xe2e8f0,
};

function buildSideProfile(spec: CarSpec): THREE.Shape {
  const L = spec.length * 0.5;
  const s = new THREE.Shape();

  if (spec.style === 'midengine' || spec.style === 'hyper') {
    const lowNose = spec.style === 'hyper' ? 0.36 : 0.42;
    const roofH = spec.height;
    s.moveTo(-L + 0.08, 0.24);
    s.lineTo(L - 0.14, 0.24);
    s.quadraticCurveTo(L, 0.28, L - 0.02, lowNose);
    s.quadraticCurveTo(L - 0.55, 0.66, L - 1.25, 0.72);
    s.quadraticCurveTo(L - 1.9, roofH + 0.06, -0.35, roofH);
    s.quadraticCurveTo(-L + 0.85, roofH - 0.08, -L + 0.15, 0.74);
    s.quadraticCurveTo(-L, 0.68, -L + 0.02, 0.36);
    s.closePath();
  } else if (spec.style === 'muscle') {
    const roofH = spec.height;
    s.moveTo(-L + 0.06, 0.27);
    s.lineTo(L - 0.08, 0.27);
    s.lineTo(L, 0.44);
    s.lineTo(L - 0.1, 0.74);
    s.lineTo(L - 1.55, 0.82);
    s.lineTo(L - 2.1, roofH);
    s.lineTo(-L + 1.05, roofH - 0.02);
    s.lineTo(-L + 0.35, 0.86);
    s.lineTo(-L, 0.76);
    s.lineTo(-L + 0.02, 0.36);
    s.closePath();
  } else {
    const roofH = spec.height;
    s.moveTo(-L + 0.06, 0.25);
    s.lineTo(L - 0.1, 0.25);
    s.quadraticCurveTo(L + 0.02, 0.34, L - 0.04, 0.54);
    s.quadraticCurveTo(L - 0.6, 0.73, L - 1.38, 0.77);
    s.quadraticCurveTo(L - 1.95, roofH + 0.04, -0.25, roofH);
    s.quadraticCurveTo(-L + 0.92, roofH - 0.05, -L + 0.22, 0.79);
    s.quadraticCurveTo(-L - 0.02, 0.7, -L + 0.02, 0.38);
    s.closePath();
  }
  return s;
}

function buildCanopyProfile(spec: CarSpec): THREE.Shape {
  const L = spec.length * 0.5;
  const s = new THREE.Shape();
  const baseH = spec.style === 'muscle' ? 0.8 : 0.74;
  const topH = spec.height + 0.015;
  if (spec.style === 'midengine' || spec.style === 'hyper') {
    s.moveTo(-L + 0.92, baseH);
    s.lineTo(L - 1.18, baseH - 0.02);
    s.quadraticCurveTo(L - 1.82, topH + 0.04, -0.25, topH);
    s.quadraticCurveTo(-L + 1.0, topH - 0.05, -L + 0.92, baseH);
  } else if (spec.style === 'muscle') {
    s.moveTo(-L + 1.0, baseH);
    s.lineTo(L - 1.5, baseH);
    s.lineTo(L - 2.08, topH);
    s.lineTo(-L + 1.12, topH - 0.01);
    s.closePath();
  } else {
    s.moveTo(-L + 0.82, baseH);
    s.lineTo(L - 1.34, baseH);
    s.quadraticCurveTo(L - 1.88, topH + 0.03, -0.22, topH);
    s.quadraticCurveTo(-L + 0.96, topH - 0.04, -L + 0.82, baseH);
  }
  return s;
}

function createWheelAssembly(
  radius: number,
  width: number,
  rimMat: THREE.Material,
  tireMat: THREE.Material,
  rotorMat: THREE.Material,
  caliperMat: THREE.Material,
  sideSign: number
): { pivot: THREE.Group; spin: THREE.Group } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spin.add(tire);

  const rimR = radius * 0.68;
  const barrelGeo = new THREE.CylinderGeometry(rimR, rimR, width * 1.02, 20);
  barrelGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(barrelGeo, rimMat));

  const cavityGeo = new THREE.CylinderGeometry(rimR * 0.88, rimR * 0.88, width * 1.04, 18);
  cavityGeo.rotateZ(Math.PI / 2);
  spin.add(new THREE.Mesh(cavityGeo, tireMat));

  // Cross-drilled metallic rotor
  const rotorGeo = new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, width * 0.25, 16);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotor = new THREE.Mesh(rotorGeo, rotorMat);
  rotor.position.x = sideSign * (width * 0.22);
  spin.add(rotor);

  // Outer alloy hub + 5 Y-inspired twin spokes
  const faceX = sideSign * (width * 0.51);
  const hubGeo = new THREE.CylinderGeometry(rimR * 0.22, rimR * 0.24, 0.05, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, rimMat);
  hub.position.x = faceX;
  spin.add(hub);

  const spokeGeo = new THREE.BoxGeometry(0.035, rimR * 0.88, 0.045);
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, rimMat);
    spoke.position.x = faceX;
    spoke.position.y = Math.cos(angle) * (rimR * 0.42);
    spoke.position.z = Math.sin(angle) * (rimR * 0.42);
    spoke.rotation.x = -angle;
    spin.add(spoke);
  }

  // Painted brake caliper mounted to non-spinning pivot
  const calGeo = new THREE.BoxGeometry(0.11, rimR * 0.38, 0.17);
  const caliper = new THREE.Mesh(calGeo, caliperMat);
  caliper.position.set(sideSign * (width * 0.28), rimR * 0.36, -rimR * 0.38);
  pivot.add(caliper);

  return { pivot, spin };
}

function populateWingGroup(
  wingGroup: THREE.Group,
  spec: CarSpec,
  customization: CarCustomization,
  paintMat: THREE.Material,
  carbonMat: THREE.Material
): void {
  while (wingGroup.children.length > 0) {
    const c = wingGroup.children[0] as THREE.Mesh;
    wingGroup.remove(c);
    if (c.isMesh && c.geometry) c.geometry.dispose();
  }

  const resolvedWing =
    customization.wing === 'stock'
      ? spec.wingStyle === 'ducktail' || spec.wingStyle === 'lip'
        ? 'lip'
        : spec.wingStyle === 'swan'
        ? 'swan'
        : 'gt'
      : customization.wing;

  const halfL = spec.length * 0.5;
  const halfW = spec.width * 0.5;

  if (resolvedWing === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.88, 0.11, 0.22), carbonMat);
    lip.position.set(0, 0.84, -halfL + 0.12);
    lip.rotation.x = 0.28;
    wingGroup.add(lip);
  } else {
    const wingY = resolvedWing === 'swan' ? 1.12 : 1.04;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.96, 0.055, 0.36), carbonMat);
    blade.position.set(0, wingY, -halfL + 0.14);
    blade.rotation.x = 0.08;
    blade.castShadow = true;
    wingGroup.add(blade);

    const endplateGeo = new THREE.BoxGeometry(0.035, 0.22, 0.4);
    for (const side of [-1, 1]) {
      const ep = new THREE.Mesh(endplateGeo, paintMat);
      ep.position.set(side * (halfW - 0.04), wingY - 0.01, -halfL + 0.14);
      wingGroup.add(ep);

      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.14), carbonMat);
      strut.position.set(
        side * 0.42,
        resolvedWing === 'swan' ? wingY - 0.12 : wingY - 0.18,
        -halfL + (resolvedWing === 'swan' ? 0.26 : 0.22)
      );
      strut.rotation.x = resolvedWing === 'swan' ? -0.35 : -0.22;
      wingGroup.add(strut);
    }
  }
}

function populateLiveryGroup(
  liveryGroup: THREE.Group,
  spec: CarSpec,
  customization: CarCustomization,
  isPolice: boolean
): void {
  while (liveryGroup.children.length > 0) {
    const c = liveryGroup.children[0] as THREE.Mesh;
    liveryGroup.remove(c);
    if (c.isMesh && c.geometry) c.geometry.dispose();
  }

  const halfL = spec.length * 0.5;
  const halfW = spec.width * 0.5;

  if (isPolice) {
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.28, metalness: 0.2 });
    const doorBand = new THREE.Mesh(
      new THREE.BoxGeometry(spec.width * 0.99, 0.36, spec.length * 0.42),
      whiteMat
    );
    doorBand.position.set(0, 0.54, -0.05);
    liveryGroup.add(doorBand);
    return;
  }

  if (customization.livery === 'none') return;

  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    metalness: 0.3,
    roughness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.4,
    roughness: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  if (customization.livery === 'centerStripe') {
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, spec.length * 0.32), stripeMat);
    hoodStripe.position.set(0, 0.72, halfL - 1.0);
    hoodStripe.rotation.x = 0.09;
    liveryGroup.add(hoodStripe);
    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 1.3), stripeMat);
    roofStripe.position.set(0, spec.height + 0.025, -0.15);
    liveryGroup.add(roofStripe);
  } else if (customization.livery === 'twinStripe') {
    for (const sx of [-0.18, 0.18]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, spec.length * 0.34), stripeMat);
      s.position.set(sx, 0.72, halfL - 1.02);
      s.rotation.x = 0.09;
      liveryGroup.add(s);
    }
  } else if (customization.livery === 'sideAccent') {
    for (const side of [-1, 1]) {
      const sideLine = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.09, spec.length * 0.56),
        accentMat
      );
      sideLine.position.set(side * (halfW - 0.03), 0.46, 0);
      liveryGroup.add(sideLine);
    }
  }
}

export function buildSportsCar(
  spec: CarSpec,
  paintHex: string,
  rimHex: string,
  shadowTexture: THREE.Texture,
  isPlayer = false,
  customization: CarCustomization = DEFAULT_CUSTOMIZATION,
  isPolice = false
): CarRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = (customization.stanceMm || 0) * 0.0025;
  root.add(bodyPivot);

  const effectivePaint = isPolice ? '#141923' : paintHex;
  const paintMaterial = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(effectivePaint),
    metalness: isPolice ? 0.55 : 0.75,
    roughness: isPolice ? 0.28 : 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
  });

  const rimMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(isPolice ? '#1f242d' : rimHex),
    metalness: 0.88,
    roughness: 0.22,
  });

  const caliperMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(isPolice ? '#dc2626' : customization.caliperColor || '#f59e0b'),
    metalness: 0.42,
    roughness: 0.34,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    metalness: 0.28,
    roughness: 0.58,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e26,
    metalness: 0.1,
    roughness: 0.82,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1524,
    metalness: 0.18,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: isPlayer ? 0.52 : 0.78, // Clearer glass so interior cockpit reads nicely!
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde5,
    metalness: 0.96,
    roughness: 0.1,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x181a1e,
    metalness: 0.05,
    roughness: 0.88,
  });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x949ba3,
    metalness: 0.86,
    roughness: 0.32,
  });

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff5dc,
    emissiveIntensity: 2.6,
    roughness: 0.12,
  });

  const brakeLightMaterial = new THREE.MeshStandardMaterial({
    color: 0xff2a1f,
    emissive: 0xd91a11,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  });

  // Main extruded sculpted body
  const bodyW = spec.width - 0.18;
  const profile = buildSideProfile(spec);
  const bodyGeo = new THREE.ExtrudeGeometry(profile, {
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.05,
    bevelSegments: 3,
    curveSegments: 14,
  });
  bodyGeo.translate(0, 0, -bodyW * 0.5);
  bodyGeo.rotateY(-Math.PI / 2);
  const mainBody = new THREE.Mesh(bodyGeo, paintMaterial);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  bodyPivot.add(mainBody);

  // Detailed cockpit interior (dashboard, twin sport seats, center console, rotating steering wheel)
  const interiorGroup = new THREE.Group();
  const dash = new THREE.Mesh(new THREE.BoxGeometry(bodyW * 0.84, 0.24, 0.44), interiorMat);
  dash.position.set(0, 0.72, 0.62);
  interiorGroup.add(dash);

  const dashScreen = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.1, 0.03),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9 })
  );
  dashScreen.position.set(0.32, 0.8, 0.42);
  dashScreen.rotation.x = -0.35;
  interiorGroup.add(dashScreen);

  const dashRpmBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.035, 0.03),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  dashRpmBar.position.set(0.32, 0.84, 0.44);
  interiorGroup.add(dashRpmBar);

  for (const sx of [-0.36, 0.36]) {
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.56), interiorMat);
    seatBase.position.set(sx, 0.48, -0.15);
    interiorGroup.add(seatBase);

    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.54, 0.12), interiorMat);
    seatBack.position.set(sx, 0.72, -0.36);
    seatBack.rotation.x = -0.22;
    interiorGroup.add(seatBack);
  }

  // Animated steering wheel
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.34, 0.79, 0.34);
  steeringWheel.rotation.x = -0.35;
  const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 8, 20), carbonMat);
  steeringWheel.add(swRim);
  const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 10), interiorMat);
  swHub.rotation.x = Math.PI / 2;
  steeringWheel.add(swHub);
  const swTopMark = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.03, 0.035),
    new THREE.MeshBasicMaterial({ color: 0xf59e0b })
  );
  swTopMark.position.y = 0.155;
  steeringWheel.add(swTopMark);
  interiorGroup.add(steeringWheel);
  bodyPivot.add(interiorGroup);

  // Tinted clearcoat glass canopy
  const canopyW = bodyW * 0.82;
  const canopyGeo = new THREE.ExtrudeGeometry(buildCanopyProfile(spec), {
    depth: canopyW,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 10,
  });
  canopyGeo.translate(0, 0, -canopyW * 0.5);
  canopyGeo.rotateY(-Math.PI / 2);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.renderOrder = 2;
  bodyPivot.add(canopy);

  const halfL = spec.length * 0.5;
  const halfW = spec.width * 0.5;

  // Front carbon splitter & grille
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.98, 0.06, 0.42), carbonMat);
  splitter.position.set(0, 0.21, halfL - 0.08);
  bodyPivot.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.62, 0.2, 0.14), carbonMat);
  grille.position.set(0, 0.36, halfL + 0.01);
  bodyPivot.add(grille);

  if (isPolice) {
    // Front steel push-bar bumper
    const barMat = new THREE.MeshStandardMaterial({ color: 0x11151b, metalness: 0.7, roughness: 0.4 });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.36, 0.2), barMat);
    bar.position.set(0, 0.46, halfL + 0.12);
    bodyPivot.add(bar);
  }

  // Side skirts, wide fenders, mirrors
  const skirtGeo = new THREE.BoxGeometry(0.14, 0.1, spec.length * 0.58);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(side * (halfW - 0.06), 0.22, 0);
    bodyPivot.add(skirt);

    const flareFront = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.9), paintMaterial);
    flareFront.position.set(side * (halfW - 0.07), 0.46, halfL - 0.86);
    bodyPivot.add(flareFront);

    const flareRear = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 0.96), paintMaterial);
    flareRear.position.set(side * (halfW - 0.06), 0.48, -halfL + 0.86);
    bodyPivot.add(flareRear);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.14), paintMaterial);
    mirror.position.set(side * (halfW - 0.08), 0.83, halfL - 1.56);
    bodyPivot.add(mirror);
  }

  // Hood vent
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.55), carbonMat);
  hoodVent.position.set(0, spec.style === 'muscle' ? 0.83 : 0.72, halfL - 1.05);
  hoodVent.rotation.x = 0.09;
  bodyPivot.add(hoodVent);

  // Rear diffuser + quad exhaust tips + nitro flames
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.9, 0.2, 0.28), carbonMat);
  diffuser.position.set(0, 0.28, -halfL + 0.06);
  bodyPivot.add(diffuser);

  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.06, 0.22, 12);
  exhaustGeo.rotateX(Math.PI / 2);
  const flames: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.075, 0.72, 8);
  flameGeo.rotateX(-Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const ex of [-0.54, -0.38, 0.38, 0.54]) {
    const tip = new THREE.Mesh(exhaustGeo, chromeMat);
    tip.position.set(ex, 0.29, -halfL - 0.05);
    bodyPivot.add(tip);
    if (Math.abs(ex) < 0.48 || spec.style === 'hyper') {
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(ex, 0.29, -halfL - 0.48);
      flame.visible = false;
      bodyPivot.add(flame);
      flames.push(flame);
    }
  }

  // LED Headlight blades & volumetric-style forward light beam cones
  const hlGeo = new THREE.BoxGeometry(0.46, 0.085, 0.14);
  const beamGeo = new THREE.ConeGeometry(2.1, 14, 12, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d4,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const headlightBeams: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMaterial);
    hl.position.set(side * (halfW - 0.34), spec.style === 'hyper' ? 0.49 : 0.56, halfL - 0.08);
    hl.rotation.y = side * 0.2;
    bodyPivot.add(hl);

    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * (halfW - 0.4), 0.45, halfL + 7.1);
    beam.visible = false;
    bodyPivot.add(beam);
    headlightBeams.push(beam);
  }

  // Full-width LED taillight bar
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.84, 0.075, 0.09), brakeLightMaterial);
  tailBar.position.set(0, 0.68, -halfL - 0.01);
  bodyPivot.add(tailBar);
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.1), brakeLightMaterial);
    tl.position.set(side * (halfW - 0.24), 0.68, -halfL + 0.02);
    bodyPivot.add(tl);
  }

  // Dynamic Livery & Wing groups
  const liveryGroup = new THREE.Group();
  populateLiveryGroup(liveryGroup, spec, customization, isPolice);
  bodyPivot.add(liveryGroup);

  const wingGroup = new THREE.Group();
  populateWingGroup(wingGroup, spec, customization, paintMaterial, carbonMat);
  bodyPivot.add(wingGroup);

  // Police flashing roof lightbar
  let policeRedMat: THREE.MeshBasicMaterial | undefined;
  let policeBlueMat: THREE.MeshBasicMaterial | undefined;
  if (isPolice) {
    const barMount = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.26), carbonMat);
    barMount.position.set(0, spec.height + 0.08, -0.05);
    bodyPivot.add(barMount);

    policeRedMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    policeBlueMat = new THREE.MeshBasicMaterial({ color: 0x2288ff });

    const rPod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.22), policeRedMat);
    rPod.position.set(0.32, spec.height + 0.15, -0.05);
    bodyPivot.add(rPod);

    const bPod = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.22), policeBlueMat);
    bPod.position.set(-0.32, spec.height + 0.15, -0.05);
    bodyPivot.add(bPod);
  }

  // Subtle ground underbody glow plane
  const glowGeo = new THREE.PlaneGeometry(spec.width * 1.12, spec.length * 0.94);
  glowGeo.rotateX(-Math.PI / 2);
  const glowMat = new THREE.MeshBasicMaterial({
    color: UNDERGLOW_COLORS[customization.underglow] || 0xf59e0b,
    transparent: true,
    opacity: customization.underglow === 'none' ? 0 : 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const underglowMesh = new THREE.Mesh(glowGeo, glowMat);
  underglowMesh.position.y = 0.06;
  underglowMesh.visible = customization.underglow !== 'none';
  root.add(underglowMesh);

  // Wheels
  const wheelRadius = 0.35;
  const wheelWidth = 0.3;
  const frontZ = halfL - 0.84;
  const rearZ = -halfL + 0.84;
  const trackX = halfW - 0.09;

  const positions: Array<[number, number, boolean, number]> = [
    [-trackX, frontZ, true, -1],
    [trackX, frontZ, true, 1],
    [-trackX, rearZ, false, -1],
    [trackX, rearZ, false, 1],
  ];

  const wheels = positions.map(([x, z, isFront, sideSign]) => {
    const w = createWheelAssembly(
      wheelRadius,
      wheelWidth,
      rimMaterial,
      tireMat,
      rotorMat,
      caliperMaterial,
      sideSign
    );
    w.pivot.position.set(x, wheelRadius, z);
    root.add(w.pivot);
    return { ...w, isFront };
  });

  // Contact shadow grounding
  const shadowGeo = new THREE.PlaneGeometry(spec.width * 1.4, spec.length * 1.26);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  return {
    root,
    bodyPivot,
    steeringWheel,
    wheels,
    paintMaterial,
    rimMaterial,
    caliperMaterial,
    brakeLightMaterial,
    headlightMaterial,
    headlightBeams,
    flames,
    underglowMesh,
    liveryGroup,
    wingGroup,
    shadowPlane,
    policeRedMat,
    policeBlueMat,
    dashRpmBar,
    dispose: () => {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          const mat = m.material;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
          else mat.dispose();
        }
      });
    },
  };
}

export function applyCarCustomizationToRig(
  rig: CarRig,
  spec: CarSpec,
  customization: CarCustomization,
  paintHex: string,
  rimHex: string
): void {
  rig.paintMaterial.color.set(paintHex);
  rig.rimMaterial.color.set(rimHex);
  rig.caliperMaterial.color.set(customization.caliperColor || '#f59e0b');
  rig.bodyPivot.position.y = (customization.stanceMm || 0) * 0.0025;

  const ugMat = rig.underglowMesh.material as THREE.MeshBasicMaterial;
  if (customization.underglow === 'none') {
    rig.underglowMesh.visible = false;
    ugMat.opacity = 0;
  } else {
    rig.underglowMesh.visible = true;
    ugMat.color.setHex(UNDERGLOW_COLORS[customization.underglow]);
    ugMat.opacity = 0.28;
  }

  populateLiveryGroup(rig.liveryGroup, spec, customization, false);
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x16191f, metalness: 0.28, roughness: 0.58 });
  populateWingGroup(rig.wingGroup, spec, customization, rig.paintMaterial, carbonMat);
}

export function buildGhostCar(spec: CarSpec): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const bodyW = spec.width - 0.18;
  const bodyGeo = new THREE.ExtrudeGeometry(buildSideProfile(spec), {
    depth: bodyW,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 10,
  });
  bodyGeo.translate(0, 0, -bodyW * 0.5);
  bodyGeo.rotateY(-Math.PI / 2);
  g.add(new THREE.Mesh(bodyGeo, mat));

  const wGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.28, 12);
  wGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wh = new THREE.Mesh(wGeo, mat);
      wh.position.set(sx * (spec.width * 0.44), 0.35, sz * (spec.length * 0.31));
      g.add(wh);
    }
  }
  return g;
}

export function buildTrafficCar(
  variant: 'sedan' | 'suv' | 'van',
  colorHex: number,
  shadowTexture: THREE.Texture
): THREE.Group {
  const g = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    metalness: 0.45,
    roughness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x16202e,
    metalness: 0.25,
    roughness: 0.14,
  });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.9 });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: 0xfff2cc,
    emissiveIntensity: 1.6,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff2b20,
    emissive: 0xc91a12,
    emissiveIntensity: 1.3,
  });

  const dims =
    variant === 'van'
      ? { w: 2.02, h: 1.05, l: 4.9, cabH: 0.95, cabL: 4.2, cabZ: -0.15 }
      : variant === 'suv'
      ? { w: 1.96, h: 0.78, l: 4.6, cabH: 0.68, cabL: 2.8, cabZ: -0.35 }
      : { w: 1.86, h: 0.6, l: 4.4, cabH: 0.56, cabL: 2.1, cabZ: -0.1 };

  const lower = new THREE.Mesh(new THREE.BoxGeometry(dims.w, dims.h, dims.l), bodyMat);
  lower.position.y = 0.34 + dims.h * 0.5;
  lower.castShadow = true;
  g.add(lower);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(dims.w * 0.88, dims.cabH, dims.cabL), glassMat);
  cabin.position.set(0, 0.34 + dims.h + dims.cabH * 0.45, dims.cabZ);
  g.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(dims.w * 0.84, 0.08, dims.cabL * 0.9), bodyMat);
  roof.position.set(0, 0.34 + dims.h + dims.cabH * 0.9, dims.cabZ);
  g.add(roof);

  const wGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.26, 12);
  wGeo.rotateZ(Math.PI / 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const wh = new THREE.Mesh(wGeo, tireMat);
      wh.position.set(sx * (dims.w * 0.48), 0.33, sz * (dims.l * 0.32));
      g.add(wh);
    }
  }

  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), headMat);
    hl.position.set(sx * (dims.w * 0.32), 0.64, dims.l * 0.5);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.08), tailMat);
    tl.position.set(sx * (dims.w * 0.32), 0.68, -dims.l * 0.5);
    g.add(tl);
  }

  const sGeo = new THREE.PlaneGeometry(dims.w * 1.32, dims.l * 1.18);
  sGeo.rotateX(-Math.PI / 2);
  const sMesh = new THREE.Mesh(
    sGeo,
    new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0.6 })
  );
  sMesh.position.y = 0.03;
  g.add(sMesh);

  return g;
}
