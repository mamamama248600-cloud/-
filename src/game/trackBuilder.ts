import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { TimeOfDay, WeatherType } from './types';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  s: number;
  t: number;
}

export interface CheckpointData {
  index: number;
  t: number;
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  mesh: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
}

export interface TrackWorld {
  curve: THREE.CatmullRomCurve3;
  samples: TrackSample[];
  totalLength: number;
  roadHalfWidth: number;
  guardrailOffset: number;
  checkpoints: CheckpointData[];
  gantryLights: THREE.MeshStandardMaterial[];
  skyMaterial: THREE.ShaderMaterial;
  roadMat: THREE.MeshStandardMaterial;
  puddleOverlayMat: THREE.MeshPhysicalMaterial;
  buildingEmissiveMats: THREE.MeshStandardMaterial[];
  lampBulbMat: THREE.MeshStandardMaterial;
  tunnelLightMat: THREE.MeshStandardMaterial;
  waterMesh: THREE.Mesh;
  groundMesh: THREE.Mesh;
  tunnelRange: [number, number];
  bridgeRange: [number, number];
  dispose: () => void;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createCityTrack(
  scene: THREE.Scene,
  textures: ProceduralTextureSet,
  buildingDensity = 1.0
): TrackWorld {
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const roadHalfWidth = 10.5;
  const guardrailOffset = roadHalfWidth + 1.15;
  const tunnelRange: [number, number] = [0.64, 0.77];
  const bridgeRange: [number, number] = [0.06, 0.21];

  const controlPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, 260),
    new THREE.Vector3(40, 0, 440),
    new THREE.Vector3(170, 0, 500),
    new THREE.Vector3(340, 0, 440),
    new THREE.Vector3(430, 0, 310),
    new THREE.Vector3(390, 0, 140),
    new THREE.Vector3(480, 0, -40),
    new THREE.Vector3(430, 0, -240),
    new THREE.Vector3(280, 0, -340),
    new THREE.Vector3(110, 0, -270),
    new THREE.Vector3(15, 0, -180),
  ];

  const curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.48);
  const totalLength = curve.getLength();
  const numSamples = 420;
  const samples: TrackSample[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < numSamples; i++) {
    const t = i / numSamples;
    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const normal = new THREE.Vector3().crossVectors(tangent, up).normalize();
    samples.push({ position, tangent, normal, s: t * totalLength, t });
  }

  // Upward-facing (+Y) lofted ribbon builder
  const buildRibbonGeo = (
    leftOff: number,
    rightOff: number,
    yOff: number,
    vRepeatMeters: number
  ): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= numSamples; i++) {
      const sp = samples[i % numSamples];
      const v = (i * (totalLength / numSamples)) / vRepeatMeters;

      const pL = sp.position.clone().addScaledVector(sp.normal, leftOff);
      const pR = sp.position.clone().addScaledVector(sp.normal, rightOff);
      pL.y = yOff;
      pR.y = yOff;

      positions.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, v, 1, v);

      if (i < numSamples) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    disposableGeos.push(geo);
    return geo;
  };

  // 1. Main asphalt road surface with bump micro-grain
  const roadGeo = buildRibbonGeo(-roadHalfWidth, roadHalfWidth, 0.02, 22);
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.asphaltColor,
    roughnessMap: textures.asphaltRoughness,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.03,
    roughness: 0.68,
    metalness: 0.14,
  });
  disposableMats.push(roadMat);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  // 2. Dynamic Wet Puddle Reflection Overlay (opacity & sheen driven by weather!)
  const puddleGeo = buildRibbonGeo(-roadHalfWidth + 0.3, roadHalfWidth - 0.3, 0.032, 34);
  const puddleOverlayMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1622,
    alphaMap: textures.asphaltPuddleMask,
    transparent: true,
    opacity: 0.0,
    roughness: 0.06,
    metalness: 0.85,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposableMats.push(puddleOverlayMat);
  const puddleMesh = new THREE.Mesh(puddleGeo, puddleOverlayMat);
  puddleMesh.visible = false;
  scene.add(puddleMesh);

  // 3. Apex curbs & elevated concrete sidewalks
  const curbMat = new THREE.MeshStandardMaterial({
    map: textures.curbColor,
    roughness: 0.68,
    metalness: 0.06,
  });
  disposableMats.push(curbMat);
  const curbLeft = new THREE.Mesh(buildRibbonGeo(-roadHalfWidth - 1.15, -roadHalfWidth, 0.05, 8), curbMat);
  const curbRight = new THREE.Mesh(buildRibbonGeo(roadHalfWidth, roadHalfWidth + 1.15, 0.05, 8), curbMat);
  curbLeft.receiveShadow = true;
  curbRight.receiveShadow = true;
  scene.add(curbLeft, curbRight);

  const swMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkColor,
    roughness: 0.86,
    metalness: 0.05,
  });
  disposableMats.push(swMat);
  scene.add(
    new THREE.Mesh(buildRibbonGeo(-guardrailOffset - 4.2, -guardrailOffset, 0.08, 12), swMat),
    new THREE.Mesh(buildRibbonGeo(guardrailOffset, guardrailOffset + 4.2, 0.08, 12), swMat)
  );

  // 4. Concrete highway guardrails
  const buildWallGeo = (offset: number, height: number): THREE.BufferGeometry => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const nSign = offset > 0 ? -1 : 1;

    for (let i = 0; i <= numSamples; i++) {
      const sp = samples[i % numSamples];
      const v = (i * (totalLength / numSamples)) / 14;
      const base = sp.position.clone().addScaledVector(sp.normal, offset);
      positions.push(base.x, 0, base.z, base.x, height, base.z);
      const nx = sp.normal.x * nSign;
      const nz = sp.normal.z * nSign;
      normals.push(nx, 0, nz, nx, 0, nz);
      uvs.push(v, 0, v, 1);

      if (i < numSamples) {
        const b = i * 2;
        if (offset > 0) indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        else indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    disposableGeos.push(geo);
    return geo;
  };

  const barrierMat = new THREE.MeshStandardMaterial({
    map: textures.barrierColor,
    roughness: 0.7,
    metalness: 0.14,
    side: THREE.DoubleSide,
  });
  disposableMats.push(barrierMat);
  scene.add(
    new THREE.Mesh(buildWallGeo(-guardrailOffset, 1.15), barrierMat),
    new THREE.Mesh(buildWallGeo(guardrailOffset, 1.15), barrierMat)
  );

  // 5. Concrete Highway Tunnel (walls, roof slab, and instanced LED overhead light strips)
  const tunnelWallMat = new THREE.MeshStandardMaterial({
    map: textures.tunnelWallColor,
    roughness: 0.8,
    metalness: 0.12,
    side: THREE.DoubleSide,
  });
  const tunnelLightMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xffe4b5,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  disposableMats.push(tunnelWallMat, tunnelLightMat);

  const tunStart = Math.floor(tunnelRange[0] * numSamples);
  const tunEnd = Math.floor(tunnelRange[1] * numSamples);
  const tunSegs = tunEnd - tunStart;

  const tWallGeoL = new THREE.BoxGeometry(1.1, 8.2, 1);
  const tRoofGeo = new THREE.BoxGeometry(guardrailOffset * 2 + 2.6, 1.2, 1);
  const tLightGeo = new THREE.BoxGeometry(5.5, 0.22, 0.45);
  disposableGeos.push(tWallGeoL, tRoofGeo, tLightGeo);

  const tunWalls = new THREE.InstancedMesh(tWallGeoL, tunnelWallMat, tunSegs * 2);
  const tunRoofs = new THREE.InstancedMesh(tRoofGeo, tunnelWallMat, tunSegs);
  const tunLights = new THREE.InstancedMesh(tLightGeo, tunnelLightMat, Math.ceil(tunSegs / 2));
  const dummy = new THREE.Object3D();
  let twIdx = 0;
  let trIdx = 0;
  let tlIdx = 0;

  for (let i = tunStart; i < tunEnd; i++) {
    const sp = samples[i % numSamples];
    const nextSp = samples[(i + 1) % numSamples];
    const segLen = sp.position.distanceTo(nextSp.position) + 0.6;
    const mid = sp.position.clone().add(nextSp.position).multiplyScalar(0.5);
    const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);

    for (const side of [-1, 1]) {
      const wp = mid.clone().addScaledVector(sp.normal, side * (guardrailOffset + 0.55));
      dummy.position.set(wp.x, 4.1, wp.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, segLen);
      dummy.updateMatrix();
      tunWalls.setMatrixAt(twIdx++, dummy.matrix);
    }

    dummy.position.set(mid.x, 8.4, mid.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, segLen);
    dummy.updateMatrix();
    tunRoofs.setMatrixAt(trIdx++, dummy.matrix);

    if (i % 2 === 0 && tlIdx < tunLights.count) {
      dummy.position.set(mid.x, 7.68, mid.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tunLights.setMatrixAt(tlIdx++, dummy.matrix);
    }
  }
  tunWalls.count = twIdx;
  tunRoofs.count = trIdx;
  tunLights.count = tlIdx;
  tunWalls.instanceMatrix.needsUpdate = true;
  tunRoofs.instanceMatrix.needsUpdate = true;
  tunLights.instanceMatrix.needsUpdate = true;
  tunWalls.computeBoundingSphere();
  tunRoofs.computeBoundingSphere();
  tunLights.computeBoundingSphere();
  scene.add(tunWalls, tunRoofs, tunLights);

  // 6. Coastal Cable-Stayed Harbor Bridge (twin steel pylons + diagonal cables)
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    metalness: 0.85,
    roughness: 0.3,
  });
  const cableMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.88,
    roughness: 0.25,
  });
  disposableMats.push(steelMat, cableMat);

  const pylonPositions = [0.09, 0.18];
  const pylonGeo = new THREE.BoxGeometry(2.1, 46, 2.8);
  const crossBeamGeo = new THREE.BoxGeometry(guardrailOffset * 2 + 4.5, 2.2, 2.2);
  const cableGeo = new THREE.CylinderGeometry(0.11, 0.11, 1, 6);
  disposableGeos.push(pylonGeo, crossBeamGeo, cableGeo);

  for (const bt of pylonPositions) {
    const sp = samples[Math.floor(bt * numSamples) % numSamples];
    const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
    const towerGroup = new THREE.Group();
    towerGroup.position.copy(sp.position);
    towerGroup.rotation.y = yaw;

    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(pylonGeo, steelMat);
      leg.position.set(sx * (guardrailOffset + 1.4), 23, 0);
      leg.rotation.z = sx * 0.06;
      leg.castShadow = true;
      towerGroup.add(leg);

      // Angled cable stays fanning along roadway
      for (const cz of [-58, -42, -26, 26, 42, 58]) {
        const startV = new THREE.Vector3(sx * (guardrailOffset + 0.5), 40, 0);
        const endV = new THREE.Vector3(sx * (guardrailOffset + 0.8), 1.4, cz);
        const len = startV.distanceTo(endV);
        const cable = new THREE.Mesh(cableGeo, cableMat);
        cable.position.copy(startV).add(endV).multiplyScalar(0.5);
        cable.scale.set(1, len, 1);
        cable.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          endV.clone().sub(startV).normalize()
        );
        towerGroup.add(cable);
      }
    }
    const upperBeam = new THREE.Mesh(crossBeamGeo, steelMat);
    upperBeam.position.set(0, 38, 0);
    towerGroup.add(upperBeam);
    const midBeam = new THREE.Mesh(crossBeamGeo, steelMat);
    midBeam.position.set(0, 16, 0);
    towerGroup.add(midBeam);

    scene.add(towerGroup);
  }

  // 7. Start / Finish Line & Overhead Steel Gantry
  const startMat = new THREE.MeshStandardMaterial({
    map: textures.checkeredColor,
    roughness: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposableMats.push(startMat);
  const startStripGeo = new THREE.PlaneGeometry(roadHalfWidth * 2, 6);
  startStripGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(startStripGeo);
  const startSp = samples[0];
  const startYaw = Math.atan2(startSp.tangent.x, startSp.tangent.z);
  const startStrip = new THREE.Mesh(startStripGeo, startMat);
  startStrip.position.set(startSp.position.x, 0.048, startSp.position.z);
  startStrip.rotation.y = startYaw;
  startStrip.receiveShadow = true;
  scene.add(startStrip);

  const gantryGroup = new THREE.Group();
  gantryGroup.position.copy(startSp.position);
  gantryGroup.rotation.y = startYaw;
  const trussGeo = new THREE.BoxGeometry(guardrailOffset * 2 + 2.4, 1.5, 2.2);
  const pillarGeo = new THREE.BoxGeometry(1.1, 8.6, 1.6);
  disposableGeos.push(trussGeo, pillarGeo);

  const truss = new THREE.Mesh(trussGeo, steelMat);
  truss.position.set(0, 8.2, 0);
  truss.castShadow = true;
  gantryGroup.add(truss);
  for (const sx of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, steelMat);
    pillar.position.set(sx * (guardrailOffset + 0.6), 4.3, 0);
    pillar.castShadow = true;
    gantryGroup.add(pillar);
  }
  const bannerMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.5,
    roughness: 0.4,
  });
  disposableMats.push(bannerMat);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(16, 0.85, 2.3), bannerMat);
  banner.position.set(0, 8.2, 0);
  gantryGroup.add(banner);

  const gantryLights: THREE.MeshStandardMaterial[] = [];
  const podGeo = new THREE.CylinderGeometry(0.42, 0.42, 2.42, 16);
  podGeo.rotateX(Math.PI / 2);
  disposableGeos.push(podGeo);
  for (let i = 0; i < 3; i++) {
    const lMat = new THREE.MeshStandardMaterial({
      color: 0x331414,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    disposableMats.push(lMat);
    gantryLights.push(lMat);
    const bulb = new THREE.Mesh(podGeo, lMat);
    bulb.position.set((i - 1) * 2.2, 7.0, 0);
    gantryGroup.add(bulb);
  }
  scene.add(gantryGroup);

  // 8. Overhead Highway Direction Signage Gantries
  const signMat = new THREE.MeshStandardMaterial({
    map: textures.highwaySignTex,
    roughness: 0.4,
    metalness: 0.15,
    emissive: 0x163d2d,
    emissiveIntensity: 0.35,
  });
  disposableMats.push(signMat);
  const signBoardGeo = new THREE.BoxGeometry(13.5, 3.6, 0.35);
  disposableGeos.push(signBoardGeo);

  for (const st of [0.32, 0.54, 0.86]) {
    const sp = samples[Math.floor(st * numSamples) % numSamples];
    const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
    const sg = new THREE.Group();
    sg.position.copy(sp.position);
    sg.rotation.y = yaw;
    const board = new THREE.Mesh(signBoardGeo, signMat);
    board.position.set(0, 8.6, 0);
    sg.add(board);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(pillarGeo, steelMat);
      post.position.set(sx * (guardrailOffset + 0.5), 4.3, 0);
      post.scale.set(0.55, 1, 0.55);
      sg.add(post);
    }
    scene.add(sg);
  }

  // 9. Checkpoints around loop
  const checkpointCount = 8;
  const checkpoints: CheckpointData[] = [];
  for (let i = 0; i < checkpointCount; i++) {
    const t = i / checkpointCount;
    const sp = samples[Math.floor(t * numSamples) % numSamples];
    const cpGroup = new THREE.Group();
    cpGroup.position.copy(sp.position);
    cpGroup.rotation.y = Math.atan2(sp.tangent.x, sp.tangent.z);

    const ringMat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xf59e0b : 0x38bdf8,
      transparent: true,
      opacity: i === 0 ? 0.0 : 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposableMats.push(ringMat);

    const postGeo = new THREE.BoxGeometry(0.45, 5.2, 0.45);
    disposableGeos.push(postGeo);
    const postMat = new THREE.MeshStandardMaterial({
      color: i === 0 ? 0xf59e0b : 0x0ea5e9,
      emissive: i === 0 ? 0xf59e0b : 0x0284c7,
      emissiveIntensity: 1.1,
      roughness: 0.35,
    });
    disposableMats.push(postMat);

    if (i > 0) {
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(postGeo, postMat);
        p.position.set(sx * (guardrailOffset + 0.3), 2.6, 0);
        cpGroup.add(p);
      }
      const gateGeo = new THREE.PlaneGeometry(roadHalfWidth * 2, 0.55);
      disposableGeos.push(gateGeo);
      const topBar = new THREE.Mesh(gateGeo, ringMat);
      topBar.position.set(0, 5.1, 0);
      cpGroup.add(topBar);
    }
    scene.add(cpGroup);
    checkpoints.push({
      index: i,
      t,
      position: sp.position.clone(),
      tangent: sp.tangent.clone(),
      mesh: cpGroup,
      ringMat,
    });
  }

  // 10. Ground plane, Coastal Bay & Mountain Horizon
  const groundGeo = new THREE.PlaneGeometry(2800, 2800);
  groundGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(groundGeo);
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.cityGroundColor,
    roughness: 0.92,
    metalness: 0.04,
  });
  disposableMats.push(groundMat);
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.y = -0.05;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  const waterGeo = new THREE.PlaneGeometry(1100, 2800);
  waterGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(waterGeo);
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e344e,
    roughness: 0.1,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  disposableMats.push(waterMat);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(-590, -0.01, 100);
  scene.add(waterMesh);

  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 1.0, metalness: 0.0 });
  disposableMats.push(ridgeMat);
  const mtnGroup = new THREE.Group();
  const mrng = rng(888);
  const peakGeo = new THREE.ConeGeometry(130, 118, 6);
  disposableGeos.push(peakGeo);
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const dist = 760 + mrng() * 140;
    const px = 210 + Math.cos(a) * dist;
    const pz = 110 + Math.sin(a) * dist;
    if (px < -100) continue;
    const peak = new THREE.Mesh(peakGeo, ridgeMat);
    peak.position.set(px, 34, pz);
    peak.scale.set(0.8 + mrng() * 1.15, 0.7 + mrng() * 1.35, 0.8 + mrng() * 1.0);
    peak.rotation.y = mrng() * Math.PI;
    mtnGroup.add(peak);
  }
  scene.add(mtnGroup);

  // 11. Diverse City Skyscrapers & Urban Architecture
  const isClearOfTrack = (x: number, z: number, minClearance: number): boolean => {
    const minSq = minClearance * minClearance;
    for (let i = 0; i < numSamples; i += 3) {
      const p = samples[i].position;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };

  const buildingEmissiveMats: THREE.MeshStandardMaterial[] = textures.buildingFacades.map(
    (facadeTex, idx) => {
      const m = new THREE.MeshStandardMaterial({
        map: facadeTex,
        emissiveMap: textures.buildingEmissives[idx],
        emissive: new THREE.Color(0xffdfa6),
        emissiveIntensity: 0.75,
        roughness: 0.44,
        metalness: 0.4,
      });
      disposableMats.push(m);
      return m;
    }
  );
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x1b2029, roughness: 0.85, metalness: 0.15 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  disposableMats.push(roofMat, beaconMat);

  const bBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const beaconGeo = new THREE.SphereGeometry(0.95, 6, 6);
  disposableGeos.push(bBoxGeo, beaconGeo);

  const brng = rng(2026);
  const maxAttempts = Math.round(300 * buildingDensity);
  let placed = 0;
  for (let attempt = 0; attempt < maxAttempts * 4 && placed < maxAttempts; attempt++) {
    const x = -25 + brng() * 680;
    const z = -470 + brng() * 1120;
    if (x < -38) continue;

    const footprintW = 20 + brng() * 28;
    const footprintD = 20 + brng() * 28;
    const clearance = Math.max(footprintW, footprintD) * 0.65 + guardrailOffset + 12;
    if (!isClearOfTrack(x, z, clearance)) continue;

    const distCore = Math.hypot(x - 240, z - 80);
    const heightScale = distCore < 240 ? 1.5 : distCore < 420 ? 1.0 : 0.72;
    const height = (28 + brng() * 120) * heightScale;

    const mat = buildingEmissiveMats[Math.floor(brng() * buildingEmissiveMats.length)];
    const bGroup = new THREE.Group();
    bGroup.position.set(x, 0, z);

    const tower = new THREE.Mesh(bBoxGeo, mat);
    tower.scale.set(footprintW, height, footprintD);
    tower.position.y = height * 0.5;
    bGroup.add(tower);

    if (height > 62) {
      const topH = height * 0.24;
      const crown = new THREE.Mesh(bBoxGeo, mat);
      crown.scale.set(footprintW * 0.66, topH, footprintD * 0.66);
      crown.position.y = height + topH * 0.5;
      bGroup.add(crown);

      const cap = new THREE.Mesh(bBoxGeo, roofMat);
      cap.scale.set(footprintW * 0.68, 1.2, footprintD * 0.68);
      cap.position.y = height + topH + 0.6;
      bGroup.add(cap);

      if (height > 90) {
        const spire = new THREE.Mesh(bBoxGeo, roofMat);
        spire.scale.set(0.7, 17, 0.7);
        spire.position.y = height + topH + 8.5;
        bGroup.add(spire);
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.y = height + topH + 17;
        bGroup.add(beacon);
      }
    } else {
      const cap = new THREE.Mesh(bBoxGeo, roofMat);
      cap.scale.set(footprintW * 1.02, 1.0, footprintD * 1.02);
      cap.position.y = height + 0.5;
      bGroup.add(cap);
    }

    scene.add(bGroup);
    placed++;
  }

  // 12. Instanced Streetlights (skipped inside tunnel)
  const poleCount = Math.floor(numSamples / 7) * 2;
  const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 8.2, 6);
  const armGeo = new THREE.BoxGeometry(2.8, 0.16, 0.18);
  const bulbGeo = new THREE.BoxGeometry(1.0, 0.16, 0.35);
  disposableGeos.push(poleGeo, armGeo, bulbGeo);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x363d48, metalness: 0.75, roughness: 0.4 });
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff5db,
    emissive: 0xffcf82,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  disposableMats.push(poleMat, lampBulbMat);

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, poleCount);
  const bulbs = new THREE.InstancedMesh(bulbGeo, lampBulbMat, poleCount);
  let pIdx = 0;

  for (let i = 0; i < numSamples; i += 7) {
    const sp = samples[i];
    if (sp.t >= tunnelRange[0] && sp.t <= tunnelRange[1]) continue;
    const yaw = Math.atan2(sp.tangent.x, sp.tangent.z);
    for (const side of [-1, 1]) {
      if (pIdx >= poleCount) break;
      const base = sp.position.clone().addScaledVector(sp.normal, side * (guardrailOffset + 0.9));
      dummy.position.set(base.x, 4.1, base.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(pIdx, dummy.matrix);

      const armPos = sp.position.clone().addScaledVector(sp.normal, side * (guardrailOffset - 0.35));
      dummy.position.set(armPos.x, 8.15, armPos.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      arms.setMatrixAt(pIdx, dummy.matrix);

      const bulbPos = sp.position.clone().addScaledVector(sp.normal, side * (guardrailOffset - 1.35));
      dummy.position.set(bulbPos.x, 8.0, bulbPos.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      bulbs.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }
  }
  poles.count = pIdx;
  arms.count = pIdx;
  bulbs.count = pIdx;
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  arms.computeBoundingSphere();
  bulbs.computeBoundingSphere();
  scene.add(poles, arms, bulbs);

  // 13. Instanced Boulevard Trees & Roadside Reflective Bollards
  const treeCount = 130;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 4.6, 6);
  const canopyGeo = new THREE.DodecahedronGeometry(2.15, 1);
  disposableGeos.push(trunkGeo, canopyGeo);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3b2e, roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2c5234, roughness: 0.84 });
  disposableMats.push(trunkMat, canopyMat);

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount);
  const trng = rng(404);
  let tPlaced = 0;

  for (let i = 0; i < numSamples && tPlaced < treeCount; i += 3) {
    const sp = samples[i];
    if (sp.t >= tunnelRange[0] && sp.t <= tunnelRange[1]) continue;
    const side = tPlaced % 2 === 0 ? -1 : 1;
    const dist = guardrailOffset + 5.2 + trng() * 2.8;
    const p = sp.position.clone().addScaledVector(sp.normal, side * dist);
    if (p.x < -30) continue;
    const sc = 0.85 + trng() * 0.35;

    dummy.position.set(p.x, 2.3 * sc, p.z);
    dummy.rotation.set(0, trng() * Math.PI * 2, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    trunks.setMatrixAt(tPlaced, dummy.matrix);

    dummy.position.set(p.x, 5.1 * sc, p.z);
    dummy.scale.set(sc * 1.15, sc * 0.85, sc * 1.15);
    dummy.updateMatrix();
    canopies.setMatrixAt(tPlaced, dummy.matrix);
    tPlaced++;
  }
  trunks.count = tPlaced;
  canopies.count = tPlaced;
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  trunks.computeBoundingSphere();
  canopies.computeBoundingSphere();
  scene.add(trunks, canopies);

  // Reflective hazard bollards along guardrails
  const bollardGeo = new THREE.BoxGeometry(0.16, 0.72, 0.16);
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.75,
    roughness: 0.3,
  });
  disposableGeos.push(bollardGeo);
  disposableMats.push(bollardMat);
  const bollardCount = Math.floor(numSamples / 5) * 2;
  const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCount);
  let blIdx = 0;
  for (let i = 0; i < numSamples; i += 5) {
    const sp = samples[i];
    for (const side of [-1, 1]) {
      if (blIdx >= bollardCount) break;
      const p = sp.position.clone().addScaledVector(sp.normal, side * (guardrailOffset + 0.05));
      dummy.position.set(p.x, 1.48, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollards.setMatrixAt(blIdx++, dummy.matrix);
    }
  }
  bollards.count = blIdx;
  bollards.instanceMatrix.needsUpdate = true;
  bollards.computeBoundingSphere();
  scene.add(bollards);

  // 14. Procedural Atmospheric Sky Dome Shader
  const skyGeo = new THREE.SphereGeometry(1400, 32, 20);
  disposableGeos.push(skyGeo);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#192848') },
      midColor: { value: new THREE.Color('#5c465e') },
      horizonColor: { value: new THREE.Color('#df8b52') },
      sunDir: { value: new THREE.Vector3(-0.78, 0.22, 0.58).normalize() },
      sunColor: { value: new THREE.Color('#ffe0a8') },
      sunIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      uniform float sunIntensity;
      varying vec3 vWorldPos;

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.22, 0.82, h));

        float sunDot = max(dot(dir, sunDir), 0.0);
        col += sunColor * pow(sunDot, 10.0) * 0.35 * sunIntensity;
        col += sunColor * pow(sunDot, 280.0) * 1.45 * sunIntensity;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposableMats.push(skyMaterial);
  scene.add(new THREE.Mesh(skyGeo, skyMaterial));

  return {
    curve,
    samples,
    totalLength,
    roadHalfWidth,
    guardrailOffset,
    checkpoints,
    gantryLights,
    skyMaterial,
    roadMat,
    puddleOverlayMat,
    buildingEmissiveMats,
    lampBulbMat,
    tunnelLightMat,
    waterMesh,
    groundMesh,
    tunnelRange,
    bridgeRange,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}

export function applyEnvironmentState(
  tod: TimeOfDay,
  weather: WeatherType,
  dynamicPhase: number, // 0..1 when tod === 'dynamic'
  scene: THREE.Scene,
  track: TrackWorld,
  sunLight: THREE.DirectionalLight,
  hemiLight: THREE.HemisphereLight,
  rimLight: THREE.DirectionalLight
): { effectiveTod: Exclude<TimeOfDay, 'dynamic'>; wetness: number; rainIntensity: number } {
  let effectiveTod: Exclude<TimeOfDay, 'dynamic'> = 'sunset';
  if (tod === 'dynamic') {
    const ph = ((dynamicPhase % 1) + 1) % 1;
    effectiveTod = ph < 0.22 ? 'sunrise' : ph < 0.52 ? 'midday' : ph < 0.78 ? 'sunset' : 'night';
  } else {
    effectiveTod = tod;
  }

  const sky = track.skyMaterial.uniforms;
  let fogColor = '#4b3d4a';
  let fogDensity = 0.00145;
  let sunInt = 2.6;
  let hemiInt = 0.85;
  let rimInt = 0.8;
  let bldgGlow = 0.9;
  let lampGlow = 1.8;

  if (effectiveTod === 'sunrise') {
    sky.topColor.value.set('#22385e');
    sky.midColor.value.set('#805d6e');
    sky.horizonColor.value.set('#f0a278');
    sky.sunDir.value.set(0.75, 0.18, -0.58).normalize();
    sky.sunColor.value.set('#ffe2b8');
    sky.sunIntensity.value = 1.05;
    fogColor = '#7d5f6a';
    fogDensity = 0.00155;
    sunLight.color.set('#ffd2a6');
    hemiLight.color.set('#96a8cc');
    hemiLight.groundColor.set('#3d322c');
    rimLight.color.set('#ffbc8a');
    sunInt = 2.4;
    hemiInt = 0.92;
    bldgGlow = 0.48;
    lampGlow = 0.95;
    (track.waterMesh.material as THREE.MeshPhysicalMaterial).color.set('#1f3b54');
  } else if (effectiveTod === 'sunset') {
    sky.topColor.value.set('#14233d');
    sky.midColor.value.set('#5a435a');
    sky.horizonColor.value.set('#d98450');
    sky.sunDir.value.set(-0.78, 0.22, 0.56).normalize();
    sky.sunColor.value.set('#ffd9a0');
    sky.sunIntensity.value = 1.0;
    fogColor = '#4b3d4a';
    fogDensity = 0.0014;
    sunLight.color.set('#ffd09e');
    hemiLight.color.set('#7a8bb0');
    hemiLight.groundColor.set('#382b24');
    rimLight.color.set('#6b93c9');
    bldgGlow = 0.95;
    lampGlow = 1.9;
    (track.waterMesh.material as THREE.MeshPhysicalMaterial).color.set('#1a3045');
  } else if (effectiveTod === 'midday') {
    sky.topColor.value.set('#2c6bb2');
    sky.midColor.value.set('#70a8dc');
    sky.horizonColor.value.set('#c4dcf0');
    sky.sunDir.value.set(0.42, 0.72, 0.55).normalize();
    sky.sunColor.value.set('#fff9ea');
    sky.sunIntensity.value = 1.1;
    fogColor = '#b0cde5';
    fogDensity = 0.00105;
    sunLight.color.set('#fff6e5');
    sunInt = 2.85;
    hemiLight.color.set('#a8d0f5');
    hemiLight.groundColor.set('#444a52');
    hemiInt = 1.08;
    rimLight.color.set('#d4e9ff');
    rimInt = 0.65;
    bldgGlow = 0.08;
    lampGlow = 0.0;
    (track.waterMesh.material as THREE.MeshPhysicalMaterial).color.set('#145075');
  } else {
    sky.topColor.value.set('#050811');
    sky.midColor.value.set('#0d162a');
    sky.horizonColor.value.set('#1d2c4a');
    sky.sunDir.value.set(-0.5, 0.45, -0.7).normalize();
    sky.sunColor.value.set('#9ec5ff');
    sky.sunIntensity.value = 0.4;
    fogColor = '#0d1526';
    fogDensity = 0.00175;
    sunLight.color.set('#9ab8eb');
    sunInt = 1.1;
    hemiLight.color.set('#2c436e');
    hemiLight.groundColor.set('#141720');
    hemiInt = 0.62;
    rimLight.color.set('#38bdf8');
    rimInt = 0.95;
    bldgGlow = 1.65;
    lampGlow = 2.8;
    (track.waterMesh.material as THREE.MeshPhysicalMaterial).color.set('#071a2b');
  }

  // Weather modulation: fog, rain intensity, sky overcast darkening & wet puddle reflections
  let wetness = 0;
  let rainIntensity = 0;
  if (weather === 'overcast') {
    fogDensity *= 1.35;
    sunInt *= 0.58;
    sky.topColor.value.multiplyScalar(0.72);
    sky.horizonColor.value.lerp(new THREE.Color('#64748b'), 0.45);
    wetness = 0.15;
  } else if (weather === 'rain') {
    fogDensity *= 1.85;
    sunInt *= 0.42;
    hemiInt *= 0.9;
    sky.topColor.value.multiplyScalar(0.55);
    sky.horizonColor.value.lerp(new THREE.Color('#475569'), 0.55);
    wetness = 0.78;
    rainIntensity = 0.68;
    lampGlow = Math.max(lampGlow, 2.1);
  } else if (weather === 'storm') {
    fogDensity *= 2.35;
    sunInt *= 0.3;
    hemiInt *= 0.78;
    sky.topColor.value.multiplyScalar(0.35);
    sky.horizonColor.value.lerp(new THREE.Color('#2d3748'), 0.68);
    wetness = 1.0;
    rainIntensity = 1.0;
    lampGlow = Math.max(lampGlow, 2.6);
    bldgGlow = Math.max(bldgGlow, 1.35);
  } else if (weather === 'fog') {
    fogDensity *= 3.8;
    sunInt *= 0.5;
    sky.horizonColor.value.lerp(new THREE.Color('#8e9aab'), 0.6);
    fogColor = '#' + new THREE.Color(fogColor).lerp(new THREE.Color('#7f8b9c'), 0.55).getHexString();
    wetness = 0.32;
    lampGlow = Math.max(lampGlow, 2.0);
  }

  scene.fog = new THREE.FogExp2(fogColor, fogDensity);
  scene.background = new THREE.Color(fogColor);
  sunLight.intensity = sunInt;
  hemiLight.intensity = hemiInt;
  rimLight.intensity = rimInt;

  // Wet asphalt sheen & puddle mirror overlay
  track.roadMat.roughness = THREE.MathUtils.lerp(0.68, 0.24, wetness);
  track.roadMat.metalness = THREE.MathUtils.lerp(0.14, 0.46, wetness);
  track.puddleOverlayMat.opacity = wetness * 0.76;
  const puddleParent = scene.children.find(
    (c) => (c as THREE.Mesh).material === track.puddleOverlayMat
  );
  if (puddleParent) puddleParent.visible = wetness > 0.08;

  track.buildingEmissiveMats.forEach((m) => (m.emissiveIntensity = bldgGlow));
  track.lampBulbMat.emissiveIntensity = lampGlow;
  track.tunnelLightMat.emissiveIntensity = effectiveTod === 'midday' ? 1.8 : 2.6;

  return { effectiveTod, wetness, rainIntensity };
}
