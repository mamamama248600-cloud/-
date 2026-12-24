import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltColor: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltPuddleMask: THREE.CanvasTexture;
  sidewalkColor: THREE.CanvasTexture;
  tunnelWallColor: THREE.CanvasTexture;
  highwaySignTex: THREE.CanvasTexture;
  curbColor: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  buildingEmissives: THREE.CanvasTexture[];
  barrierColor: THREE.CanvasTexture;
  checkeredColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  smokeSprite: THREE.CanvasTexture;
  spraySprite: THREE.CanvasTexture;
  cityGroundColor: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const allTextures: THREE.Texture[] = [];
  const register = (tex: THREE.CanvasTexture, isSRGB: boolean, repeatX = 1, repeatY = 1) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = Math.max(1, maxAnisotropy);
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    allTextures.push(tex);
    return tex;
  };

  // 1. High-detail asphalt road albedo (4 lanes with shoulders & dashed lines)
  const [ac, actx] = makeCanvas(512, 512);
  actx.fillStyle = '#25282e';
  actx.fillRect(0, 0, 512, 512);

  // Subtle aggregate grain & darkened tire tracks
  const rng = seededRand(42);
  for (let i = 0; i < 14000; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const v = 26 + Math.floor(rng() * 28);
    actx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    actx.fillRect(x, y, 2, 2);
  }
  // Tire groove bands across 4 lanes
  const lanes = [64, 192, 320, 448];
  for (const lx of lanes) {
    const g = actx.createLinearGradient(lx - 38, 0, lx + 38, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.28, 'rgba(8,10,12,0.34)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.05)');
    g.addColorStop(0.72, 'rgba(8,10,12,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = g;
    actx.fillRect(lx - 38, 0, 76, 512);
  }

  // Outer crisp white shoulder lines
  actx.fillStyle = '#cfd6de';
  actx.fillRect(14, 0, 8, 512);
  actx.fillRect(490, 0, 8, 512);

  // Double amber center divider line
  actx.fillStyle = '#e5a32a';
  actx.fillRect(249, 0, 5, 512);
  actx.fillRect(258, 0, 5, 512);

  // Dashed white inner lane lines
  actx.fillStyle = 'rgba(220,226,232,0.88)';
  for (let y = 18; y < 512; y += 128) {
    actx.fillRect(126, y, 5, 64);
    actx.fillRect(381, y, 5, 64);
  }

  // Subtle shoulder rumble strip shadows
  actx.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = 0; y < 512; y += 32) {
    actx.fillRect(4, y, 6, 14);
    actx.fillRect(502, y, 6, 14);
  }
  const asphaltColor = register(new THREE.CanvasTexture(ac), true, 1, 1);

  // 2. Asphalt roughness map (wet-slick tire tracks + rougher aggregate)
  const [rc, rctx] = makeCanvas(256, 256);
  rctx.fillStyle = '#bcbcbc';
  rctx.fillRect(0, 0, 256, 256);
  const rRng = seededRand(99);
  for (let i = 0; i < 4000; i++) {
    const v = 135 + Math.floor(rRng() * 90);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(rRng() * 256, rRng() * 256, 2, 3);
  }
  for (const lx of [32, 96, 160, 224]) {
    const g = rctx.createLinearGradient(lx - 18, 0, lx + 18, 0);
    g.addColorStop(0, 'rgba(70,70,70,0)');
    g.addColorStop(0.5, 'rgba(62,62,62,0.55)');
    g.addColorStop(1, 'rgba(70,70,70,0)');
    rctx.fillStyle = g;
    rctx.fillRect(lx - 18, 0, 36, 256);
  }
  const asphaltRoughness = register(new THREE.CanvasTexture(rc), false, 1, 1);

  // 3. Racing curb texture (crisp red/off-white alternating apex curbing)
  const [cc, cctx] = makeCanvas(64, 256);
  for (let i = 0; i < 4; i++) {
    cctx.fillStyle = i % 2 === 0 ? '#c8342a' : '#d9dce0';
    cctx.fillRect(0, i * 64, 64, 64);
  }
  cctx.fillStyle = 'rgba(0,0,0,0.18)';
  cctx.fillRect(0, 0, 64, 256);
  const curbColor = register(new THREE.CanvasTexture(cc), true, 1, 1);

  // 4. Concrete guardrail barrier with reflective chevrons
  const [bc, bctx] = makeCanvas(256, 64);
  bctx.fillStyle = '#5d636e';
  bctx.fillRect(0, 0, 256, 64);
  bctx.fillStyle = '#484d56';
  bctx.fillRect(0, 42, 256, 22);
  bctx.fillStyle = '#737a86';
  bctx.fillRect(0, 0, 256, 8);
  // Subtle panel seam
  bctx.fillStyle = '#383c44';
  bctx.fillRect(126, 0, 3, 64);
  // Amber reflective stripes along top band
  bctx.fillStyle = '#e5a32a';
  bctx.fillRect(18, 16, 40, 8);
  bctx.fillRect(146, 16, 40, 8);
  const barrierColor = register(new THREE.CanvasTexture(bc), true, 1, 1);

  // 5. Start/Finish checkered line texture
  const [chc, chctx] = makeCanvas(256, 128);
  const sq = 32;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 8; x++) {
      chctx.fillStyle = (x + y) % 2 === 0 ? '#e8ecf0' : '#161a20';
      chctx.fillRect(x * sq, y * sq, sq, sq);
    }
  }
  const checkeredColor = register(new THREE.CanvasTexture(chc), true, 1, 1);

  // 6. Skyscraper window facade + matching emissive textures (3 architectural styles)
  const buildingFacades: THREE.CanvasTexture[] = [];
  const buildingEmissives: THREE.CanvasTexture[] = [];
  const palettes = [
    { wall: '#202836', frame: '#161c26', glassA: '#43607f', glassB: '#2d4259', warm: '#ffd499', cool: '#b9dcff' },
    { wall: '#2b2d34', frame: '#1d1f25', glassA: '#556272', glassB: '#38424f', warm: '#ffc67d', cool: '#c7e3ff' },
    { wall: '#312b29', frame: '#211d1c', glassA: '#5f6978', glassB: '#3d4552', warm: '#ffca84', cool: '#d9ecff' },
  ];

  palettes.forEach((p, idx) => {
    const [fc, fctx] = makeCanvas(256, 512);
    const [ec, ectx] = makeCanvas(256, 512);
    const brng = seededRand(700 + idx * 131);

    fctx.fillStyle = p.wall;
    fctx.fillRect(0, 0, 256, 512);
    ectx.fillStyle = '#000000';
    ectx.fillRect(0, 0, 256, 512);

    const cols = idx === 0 ? 8 : idx === 1 ? 6 : 10;
    const rows = 20;
    const cw = 256 / cols;
    const rh = 512 / rows;

    for (let r = 0; r < rows; r++) {
      // Mechanical floor dark band every 8 floors
      const isMech = r === 0 || r % 9 === 0;
      if (isMech) {
        fctx.fillStyle = p.frame;
        fctx.fillRect(0, r * rh, 256, rh);
        continue;
      }
      for (let c = 0; c < cols; c++) {
        const px = c * cw + 3;
        const py = r * rh + 4;
        const pw = cw - 6;
        const ph = rh - 8;

        const litRoll = brng();
        fctx.fillStyle = litRoll > 0.55 ? p.glassA : p.glassB;
        fctx.fillRect(px, py, pw, ph);

        // Subtle diagonal sky sheen inside glass pane
        fctx.fillStyle = 'rgba(255,255,255,0.08)';
        fctx.fillRect(px, py, pw * 0.45, ph);

        if (litRoll > 0.68) {
          const glow = litRoll > 0.85 ? p.warm : p.cool;
          const alpha = 0.5 + brng() * 0.5;
          ectx.fillStyle = glow;
          ectx.globalAlpha = alpha;
          ectx.fillRect(px + 1, py + 1, pw - 2, ph - 2);
          ectx.globalAlpha = 1;
        }
      }
    }

    buildingFacades.push(register(new THREE.CanvasTexture(fc), true, 1, 1));
    buildingEmissives.push(register(new THREE.CanvasTexture(ec), true, 1, 1));
  });

  // 7. Ground plaza / city grid texture
  const [gc, gctx] = makeCanvas(512, 512);
  gctx.fillStyle = '#1b2028';
  gctx.fillRect(0, 0, 512, 512);
  gctx.strokeStyle = '#252c38';
  gctx.lineWidth = 4;
  for (let i = 0; i <= 512; i += 64) {
    gctx.beginPath();
    gctx.moveTo(i, 0);
    gctx.lineTo(i, 512);
    gctx.stroke();
    gctx.beginPath();
    gctx.moveTo(0, i);
    gctx.lineTo(512, i);
    gctx.stroke();
  }
  const grng = seededRand(123);
  for (let i = 0; i < 6000; i++) {
    const v = 22 + Math.floor(grng() * 16);
    gctx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
    gctx.fillRect(grng() * 512, grng() * 512, 3, 3);
  }
  const cityGroundColor = register(new THREE.CanvasTexture(gc), true, 36, 36);

  // 8. Soft radial contact shadow under cars
  const [sc, sctx] = makeCanvas(128, 256);
  sctx.clearRect(0, 0, 128, 256);
  const sGrad = sctx.createRadialGradient(64, 128, 12, 64, 128, 62);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.82)');
  sGrad.addColorStop(0.6, 'rgba(0,0,0,0.45)');
  sGrad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.save();
  sctx.scale(1, 2);
  sctx.fillStyle = sGrad;
  sctx.beginPath();
  sctx.arc(64, 64, 62, 0, Math.PI * 2);
  sctx.fill();
  sctx.restore();
  const contactShadow = new THREE.CanvasTexture(sc);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;
  allTextures.push(contactShadow);

  // 9. Soft smoke puff sprite for drift tire smoke
  const [smc, smctx] = makeCanvas(64, 64);
  const smGrad = smctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  smGrad.addColorStop(0, 'rgba(240,242,246,0.72)');
  smGrad.addColorStop(0.55, 'rgba(210,214,222,0.34)');
  smGrad.addColorStop(1, 'rgba(200,204,212,0)');
  smctx.fillStyle = smGrad;
  smctx.fillRect(0, 0, 64, 64);
  const smokeSprite = new THREE.CanvasTexture(smc);
  smokeSprite.colorSpace = THREE.SRGBColorSpace;
  smokeSprite.needsUpdate = true;
  allTextures.push(smokeSprite);

  // 10. Asphalt micro-aggregate bump map (linear grayscale data)
  const [abc, abctx] = makeCanvas(256, 256);
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 256, 256);
  const abRng = seededRand(404);
  for (let i = 0; i < 8500; i++) {
    const v = 90 + Math.floor(abRng() * 76);
    abctx.fillStyle = `rgb(${v},${v},${v})`;
    abctx.fillRect(abRng() * 256, abRng() * 256, 2, 2);
  }
  // Subtle hairline expansion cracks
  abctx.strokeStyle = '#383838';
  abctx.lineWidth = 1.2;
  for (let c = 0; c < 4; c++) {
    abctx.beginPath();
    let cx = abRng() * 256;
    let cy = abRng() * 256;
    abctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (abRng() - 0.5) * 34;
      cy += abRng() * 24;
      abctx.lineTo(cx, cy);
    }
    abctx.stroke();
  }
  const asphaltBump = register(new THREE.CanvasTexture(abc), false, 1, 1);

  // 11. Asphalt puddle alpha mask (linear grayscale — white pools = reflective water)
  const [pmC, pmCtx] = makeCanvas(512, 512);
  pmCtx.fillStyle = '#000000';
  pmCtx.fillRect(0, 0, 512, 512);
  const pmRng = seededRand(909);
  for (let i = 0; i < 18; i++) {
    const px = 48 + pmRng() * 416;
    const py = pmRng() * 512;
    const rx = 28 + pmRng() * 68;
    const ry = 48 + pmRng() * 96;
    pmCtx.save();
    pmCtx.translate(px, py);
    pmCtx.scale(rx, ry);
    const pg = pmCtx.createRadialGradient(0, 0, 0.1, 0, 0, 1);
    pg.addColorStop(0, 'rgba(255,255,255,0.92)');
    pg.addColorStop(0.55, 'rgba(220,220,220,0.55)');
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    pmCtx.fillStyle = pg;
    pmCtx.beginPath();
    pmCtx.arc(0, 0, 1, 0, Math.PI * 2);
    pmCtx.fill();
    pmCtx.restore();
  }
  // Longitudinal tire-rut pooling channels
  for (const lx of [96, 160, 352, 416]) {
    const lg = pmCtx.createLinearGradient(lx - 20, 0, lx + 20, 0);
    lg.addColorStop(0, 'rgba(0,0,0,0)');
    lg.addColorStop(0.5, 'rgba(180,180,180,0.38)');
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    pmCtx.fillStyle = lg;
    pmCtx.fillRect(lx - 20, 0, 40, 512);
  }
  const asphaltPuddleMask = register(new THREE.CanvasTexture(pmC), false, 1, 1);

  // 12. Sidewalk concrete paving tiles
  const [swC, swCtx] = makeCanvas(256, 256);
  swCtx.fillStyle = '#6c727a';
  swCtx.fillRect(0, 0, 256, 256);
  const swRng = seededRand(515);
  for (let i = 0; i < 4500; i++) {
    const v = 90 + Math.floor(swRng() * 38);
    swCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    swCtx.fillRect(swRng() * 256, swRng() * 256, 2, 2);
  }
  swCtx.strokeStyle = '#3f444b';
  swCtx.lineWidth = 3;
  for (let y = 0; y <= 256; y += 64) {
    swCtx.beginPath();
    swCtx.moveTo(0, y);
    swCtx.lineTo(256, y);
    swCtx.stroke();
  }
  for (let x = 0; x <= 256; x += 64) {
    swCtx.beginPath();
    swCtx.moveTo(x, 0);
    swCtx.lineTo(x, 256);
    swCtx.stroke();
  }
  const sidewalkColor = register(new THREE.CanvasTexture(swC), true, 1, 1);

  // 13. Concrete highway tunnel interior wall panels with reflective hazard band
  const [twC, twCtx] = makeCanvas(256, 256);
  twCtx.fillStyle = '#535962';
  twCtx.fillRect(0, 0, 256, 256);
  twCtx.fillStyle = '#3e434a';
  twCtx.fillRect(0, 182, 256, 74);
  // Subtle grime at base and seams
  twCtx.fillStyle = '#2d3138';
  for (let x = 0; x < 256; x += 64) {
    twCtx.fillRect(x, 0, 3, 256);
  }
  twCtx.fillStyle = '#474c54';
  twCtx.fillRect(0, 92, 256, 3);
  // Crisp amber safety stripe along tunnel wall
  twCtx.fillStyle = '#e5a32a';
  twCtx.fillRect(0, 168, 256, 12);
  twCtx.fillStyle = '#181b20';
  for (let x = 0; x < 256; x += 32) {
    twCtx.fillRect(x + 16, 168, 12, 12);
  }
  const tunnelWallColor = register(new THREE.CanvasTexture(twC), true, 1, 1);

  // 14. Reflective green overhead highway directional sign
  const [hsC, hsCtx] = makeCanvas(512, 128);
  hsCtx.fillStyle = '#145a3a';
  hsCtx.fillRect(0, 0, 512, 128);
  hsCtx.strokeStyle = '#e8edf2';
  hsCtx.lineWidth = 6;
  hsCtx.strokeRect(8, 8, 496, 112);
  hsCtx.fillStyle = '#f1f5f9';
  hsCtx.font = 'bold 34px sans-serif';
  hsCtx.textAlign = 'left';
  hsCtx.textBaseline = 'middle';
  hsCtx.fillText('HARBOR BRIDGE', 28, 48);
  hsCtx.font = '600 22px sans-serif';
  hsCtx.fillStyle = '#cbd5e1';
  hsCtx.fillText('DOWNTOWN LOOP  ·  EXIT 04', 28, 88);
  hsCtx.fillStyle = '#f59e0b';
  hsCtx.fillRect(390, 26, 92, 26);
  hsCtx.fillStyle = '#090c12';
  hsCtx.font = 'bold 16px sans-serif';
  hsCtx.textAlign = 'center';
  hsCtx.fillText('I-90', 436, 39);
  hsCtx.fillStyle = '#f1f5f9';
  hsCtx.font = 'bold 38px sans-serif';
  hsCtx.fillText('↑   ↑', 436, 86);
  const highwaySignTex = register(new THREE.CanvasTexture(hsC), true, 1, 1);
  highwaySignTex.wrapS = THREE.ClampToEdgeWrapping;
  highwaySignTex.wrapT = THREE.ClampToEdgeWrapping;

  // 15. Elongated soft water-mist tire spray sprite
  const [spC, spCtx] = makeCanvas(64, 64);
  const spGrad = spCtx.createRadialGradient(32, 34, 3, 32, 32, 30);
  spGrad.addColorStop(0, 'rgba(220,238,255,0.72)');
  spGrad.addColorStop(0.5, 'rgba(186,216,245,0.34)');
  spGrad.addColorStop(1, 'rgba(170,206,242,0)');
  spCtx.fillStyle = spGrad;
  spCtx.fillRect(0, 0, 64, 64);
  const spraySprite = new THREE.CanvasTexture(spC);
  spraySprite.colorSpace = THREE.SRGBColorSpace;
  spraySprite.needsUpdate = true;
  allTextures.push(spraySprite);

  return {
    asphaltColor,
    asphaltRoughness,
    asphaltBump,
    asphaltPuddleMask,
    sidewalkColor,
    tunnelWallColor,
    highwaySignTex,
    curbColor,
    buildingFacades,
    buildingEmissives,
    barrierColor,
    checkeredColor,
    contactShadow,
    smokeSprite,
    spraySprite,
    cityGroundColor,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
