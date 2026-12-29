/** Пришельцы: «Серый» и «Броненосец» — процедурные low-poly модели. */
import * as THREE from 'three';
import { PALETTE } from './theme';
import { Part, box, capsule, cyl, ball, cone, torus, type UnitModel } from './modelKit';

/** Пришелец: «Серый» — головастый и худой, «Броненосец» — тяжёлый, в броне. */
export function buildAlien(kind: 'grey' | 'brute'): UnitModel {
  const group = new THREE.Group();
  const isBrute = kind === 'brute';
  const s = isBrute ? 1.3 : 1;
  const skin = isBrute ? 0x8c5a52 : 0x8d9b96;
  const skinDark = isBrute ? 0x6f423c : 0x6f7d79;
  const skinLight = isBrute ? 0xa8756a : 0xa8b6b1;
  const under = isBrute ? 0x35201f : 0x3d4a46;
  const armorPlate = isBrute ? 0x6b2f2c : 0x2c3a3a;
  const armorTrim = isBrute ? 0x944a44 : 0x445858;
  const metal = isBrute ? 0x2a1a19 : 0x222c2c;
  const bone = 0xd9cdb4;
  const eyeGlow = isBrute ? PALETTE.bruteVisor : 0x9fe8ff;

  const leg = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.115 * s * side, 0.46 * s, 0);
    if (isBrute) {
      // Тяжёлая нога: бедро в броне, наколенник с шипом, сапог с накладками и болтами.
      part.add(capsule(0.075 * s, 0.17 * s), under, { y: -0.13 * s });
      part.add(box(0.16 * s, 0.14 * s, 0.18 * s, 0.035 * s), armorPlate, { y: -0.15 * s, z: 0.012 * s });
      part.add(box(0.17 * s, 0.035 * s, 0.19 * s, 0.012 * s), armorTrim, { y: -0.085 * s, z: 0.012 * s });
      part.add(capsule(0.06 * s, 0.15 * s), under, { y: -0.31 * s });
      part.add(box(0.15 * s, 0.12 * s, 0.17 * s, 0.035 * s), armorPlate, { y: -0.25 * s, z: 0.03 * s });
      part.add(box(0.16 * s, 0.035 * s, 0.18 * s, 0.012 * s), armorTrim, { y: -0.305 * s, z: 0.03 * s });
      part.add(cone(0.03 * s, 0.09 * s, 6), bone, { y: -0.24 * s, z: 0.125 * s, rx: 1.2 });
      part.add(box(0.14 * s, 0.13 * s, 0.15 * s, 0.03 * s), armorTrim, { y: -0.38 * s, z: 0.01 * s });
      part.add(box(0.18 * s, 0.1 * s, 0.27 * s, 0.035 * s), metal, { y: -0.42 * s, z: 0.03 * s });
      part.add(box(0.19 * s, 0.055 * s, 0.11 * s, 0.02 * s), armorPlate, { y: -0.4 * s, z: 0.145 * s });
      part.add(box(0.2 * s, 0.035 * s, 0.3 * s, 0.012 * s), metal, { y: -0.455 * s, z: 0.03 * s });
      part.add(box(0.06 * s, 0.05 * s, 0.06 * s, 0.015 * s), armorTrim, { x: 0.075 * s * side, y: -0.42 * s, z: 0.04 * s });
      part.add(cyl(0.016 * s, 0.016 * s, 0.03 * s, 6), bone, { x: -0.09 * s * side, y: -0.36 * s, z: 0.015 * s, rz: Math.PI / 2 });
      part.add(cyl(0.016 * s, 0.016 * s, 0.03 * s, 6), bone, { x: 0.09 * s * side, y: -0.36 * s, z: 0.015 * s, rz: Math.PI / 2 });
      part.add(cyl(0.018 * s, 0.018 * s, 0.09 * s, 6), metal, { x: 0.1 * s * side, y: -0.15 * s, z: -0.045 * s, rx: 0.2 });
    } else {
      // Худая нога «Серого»: сустав колена, длинная стопа с тремя когтями и пяткой.
      part.add(capsule(0.068 * s, 0.17 * s), skin, { y: -0.13 * s });
      part.add(cyl(0.072 * s, 0.06 * s, 0.05 * s, 9), skinDark, { y: -0.065 * s });
      part.add(ball(0.058 * s, 10, 8), skinDark, { y: -0.23 * s, z: 0.012 * s });
      part.add(capsule(0.05 * s, 0.15 * s), skin, { y: -0.32 * s });
      part.add(box(0.022 * s, 0.14 * s, 0.026 * s, 0.008 * s), skinDark, { x: 0.022 * s * side, y: -0.32 * s, z: 0.048 * s });
      part.add(box(0.022 * s, 0.14 * s, 0.026 * s, 0.008 * s), skinDark, { x: -0.018 * s * side, y: -0.32 * s, z: 0.05 * s });
      part.add(ball(0.045 * s, 8, 7), skinDark, { y: -0.41 * s, z: 0.005 * s });
      part.add(box(0.12 * s, 0.06 * s, 0.16 * s, 0.025 * s), skin, { y: -0.435 * s, z: 0.055 * s });
      for (let i = -1; i <= 1; i++) {
        part.add(box(0.032 * s, 0.04 * s, 0.11 * s, 0.014 * s), skinDark, { x: i * 0.04 * s, y: -0.445 * s, z: 0.14 * s, ry: i * 0.16, rx: 0.1 });
        part.add(cone(0.014 * s, 0.055 * s, 6), bone, { x: i * 0.04 * s, y: -0.445 * s, z: 0.2 * s, rx: Math.PI / 2, ry: i * 0.16 });
      }
      part.add(cone(0.022 * s, 0.07 * s, 6), skinDark, { y: -0.41 * s, z: -0.075 * s, rx: -1.9 });
    }
    pivot.add(part.build());
    return pivot;
  };
  const leftLeg = leg(-1);
  const rightLeg = leg(1);

  const torso = new THREE.Group();
  torso.position.y = (isBrute ? 0.74 : 0.72) * s;
  const chest = new Part();
  if (isBrute) {
    // Броненосец: массивный корпус, широкий нагрудник, горжет, трубки, болты и шипы на спине.
    chest.add(box(0.46 * s, 0.4 * s, 0.3 * s, 0.06 * s), under);
    chest.add(box(0.5 * s, 0.3 * s, 0.34 * s, 0.05 * s), skinDark, { y: -0.02 * s });
    chest.add(box(0.56 * s, 0.18 * s, 0.36 * s, 0.05 * s), armorPlate, { y: 0.115 * s, z: 0.01 * s });
    chest.add(box(0.58 * s, 0.05 * s, 0.37 * s, 0.02 * s), armorTrim, { y: 0.19 * s, z: 0.01 * s });
    chest.add(box(0.4 * s, 0.12 * s, 0.35 * s, 0.035 * s), armorPlate, { y: -0.11 * s, z: 0.01 * s });
    chest.add(box(0.42 * s, 0.045 * s, 0.36 * s, 0.015 * s), armorTrim, { y: -0.165 * s, z: 0.01 * s });
    chest.add(box(0.14 * s, 0.2 * s, 0.07 * s, 0.025 * s), armorTrim, { y: 0.04 * s, z: 0.185 * s });
    chest.add(box(0.08 * s, 0.14 * s, 0.05 * s, 0.02 * s), metal, { y: 0.04 * s, z: 0.215 * s });
    chest.add(cyl(0.06 * s, 0.07 * s, 0.14 * s, 8), skinDark, { y: 0.02 * s, z: 0.24 * s, rx: Math.PI / 2 });
    chest.light(box(0.13 * s, 0.03 * s, 0.02 * s), eyeGlow, { y: 0.02 * s, z: 0.315 * s });
    for (let i = -1; i <= 1; i += 2) {
      chest.add(cyl(0.018 * s, 0.018 * s, 0.03 * s, 6), bone, { x: i * 0.21 * s, y: 0.14 * s, z: 0.17 * s, rx: Math.PI / 2 });
      chest.add(cyl(0.018 * s, 0.018 * s, 0.03 * s, 6), bone, { x: i * 0.14 * s, y: -0.11 * s, z: 0.185 * s, rx: Math.PI / 2 });
      // Шланги от горжета к бокам корпуса.
      chest.add(cyl(0.026 * s, 0.026 * s, 0.26 * s, 7), metal, { x: i * 0.245 * s, y: 0.06 * s, z: 0.06 * s, rz: 0.25 * i });
      chest.add(torus(0.06 * s, 0.02 * s, 6, 12), under, { x: i * 0.24 * s, y: 0.02 * s, z: 0.11 * s, ry: 1.2 * i });
      chest.add(box(0.06 * s, 0.05 * s, 0.04 * s, 0.012 * s), armorTrim, { x: i * 0.24 * s, y: -0.09 * s, z: 0.03 * s });
    }
    // Горжет вокруг шеи и пластины на спине.
    chest.add(cyl(0.19 * s, 0.21 * s, 0.07 * s, 12), armorPlate, { y: 0.215 * s });
    chest.add(cyl(0.2 * s, 0.21 * s, 0.025 * s, 12), armorTrim, { y: 0.245 * s });
    chest.add(box(0.3 * s, 0.28 * s, 0.065 * s, 0.025 * s), armorPlate, { y: 0.02 * s, z: -0.185 * s });
    chest.add(cone(0.035 * s, 0.1 * s, 6), bone, { x: -0.09 * s, y: 0.13 * s, z: -0.22 * s, rx: -1.1 });
    chest.add(cone(0.035 * s, 0.1 * s, 6), bone, { x: 0.09 * s, y: 0.13 * s, z: -0.22 * s, rx: -1.1 });
  } else {
    // «Серый»: рёбристый торс, грудина, ключицы, позвонки и светящееся ядро.
    chest.add(box(0.3, 0.17, 0.21, 0.05), skin, { y: 0.09 });
    chest.add(box(0.27, 0.14, 0.2, 0.045), skinLight, { y: -0.04 });
    chest.add(box(0.23, 0.125, 0.18, 0.04), skin, { y: -0.15 });
    chest.add(box(0.32, 0.055, 0.22, 0.02), under, { y: 0.19 });
    chest.add(box(0.24, 0.05, 0.1, 0.02), skinDark, { y: 0.19, z: 0.065 });
    // Грудина и ключицы.
    chest.add(box(0.06, 0.18, 0.02, 0.006), skinDark, { y: 0.07, z: 0.105 });
    chest.add(box(0.24, 0.035, 0.05, 0.012), skinDark, { y: 0.165, z: 0.08 });
    chest.add(ball(0.05, 8, 6), skinDark, { x: -0.145, y: 0.165, z: 0.04 });
    chest.add(ball(0.05, 8, 6), skinDark, { x: 0.145, y: 0.165, z: 0.04 });
    // Рёбра: по три дуги с каждой стороны.
    for (let i = 0; i < 3; i++) {
      const y = 0.085 - i * 0.065;
      const w = 0.27 - Math.abs(i - 0.5) * 0.035;
      chest.add(box(w, 0.022, 0.022, 0.008), skinDark, { y, z: 0.102 - i * 0.006 });
      chest.add(box(0.024, 0.022, 0.14, 0.008), skinDark, { x: -0.14, y, z: 0.02 });
      chest.add(box(0.024, 0.022, 0.14, 0.008), skinDark, { x: 0.14, y, z: 0.02 });
      chest.add(box(0.024, 0.022, 0.1, 0.008), skinDark, { x: -0.115, y, z: -0.07 });
      chest.add(box(0.024, 0.022, 0.1, 0.008), skinDark, { x: 0.115, y, z: -0.07 });
    }
    // Светящееся ядро в груди и позвонки на спине.
    chest.add(torus(0.048, 0.012, 6, 14), skinDark, { y: 0.015, z: 0.108 });
    chest.light(ball(0.03, 8, 6), 0x7be0c0, { y: 0.015, z: 0.105 });
    for (let i = 0; i < 4; i++) chest.add(cone(0.022, 0.06, 5), skinDark, { y: 0.12 - i * 0.08, z: -0.11, rx: -1.4 });
    chest.add(box(0.22, 0.04, 0.17, 0.015), under, { y: -0.212 });
  }
  torso.add(chest.build());

  const head = new THREE.Group();
  head.position.y = (isBrute ? 1.08 : 1.05) * s;
  const skull = new Part();
  if (isBrute) {
    // Шлем Броненосца: кольцо, бронеплиты, визор, клыки, рога и дыхательные трубки.
    skull.add(cyl(0.11 * s, 0.15 * s, 0.15 * s, 9), skinDark, { y: -0.06 * s });
    skull.add(torus(0.128 * s, 0.022 * s, 6, 12), armorTrim, { y: -0.005 * s, rx: Math.PI / 2 });
    skull.add(box(0.26 * s, 0.19 * s, 0.24 * s, 0.06 * s), skin, { y: 0.06 * s });
    skull.add(box(0.3 * s, 0.06 * s, 0.1 * s, 0.02 * s), armorPlate, { y: 0.135 * s, z: 0.075 * s });
    skull.add(box(0.24 * s, 0.035 * s, 0.26 * s, 0.012 * s), armorTrim, { y: 0.168 * s });
    skull.add(box(0.22 * s, 0.07 * s, 0.05 * s, 0.02 * s), armorPlate, { y: 0.0, z: 0.12 * s });
    skull.add(box(0.2 * s, 0.085 * s, 0.08 * s, 0.025 * s), armorPlate, { y: -0.065 * s, z: 0.1 * s });
    skull.add(box(0.19 * s, 0.045 * s, 0.09 * s, 0.02 * s), skinDark, { y: -0.115 * s, z: 0.085 * s });
    for (let i = -2; i <= 2; i++) {
      const h = i === 0 ? 0.1 : Math.abs(i) === 1 ? 0.075 : 0.05;
      skull.add(cone(0.02 * s, h * s, 5), bone, { x: i * 0.045 * s, y: -0.075 * s, z: 0.135 * s, rx: 2.9 });
    }
    skull.light(box(0.21 * s, 0.04 * s, 0.02 * s), eyeGlow, { y: 0.055 * s, z: 0.152 * s });
    skull.add(cone(0.05 * s, 0.16 * s, 6), armorTrim, { x: -0.17 * s, y: 0.14 * s, z: -0.02 * s, rz: 0.55, rx: -0.15 });
    skull.add(cone(0.05 * s, 0.16 * s, 6), armorTrim, { x: 0.17 * s, y: 0.14 * s, z: -0.02 * s, rz: -0.55, rx: -0.15 });
    skull.add(cone(0.035 * s, 0.11 * s, 6), armorTrim, { y: 0.2 * s, z: -0.04 * s, rx: -0.35 });
    for (let side = -1; side <= 1; side += 2) {
      skull.add(cyl(0.03 * s, 0.03 * s, 0.06 * s, 7), armorTrim, { x: side * 0.16 * s, y: -0.02 * s, z: 0.06 * s, rx: Math.PI / 2 });
      skull.add(cyl(0.024 * s, 0.024 * s, 0.16 * s, 7), metal, { x: side * 0.16 * s, y: -0.09 * s, z: 0.03 * s, rz: 0.18 * side, rx: 0.35 });
      skull.add(cyl(0.02 * s, 0.02 * s, 0.03 * s, 6), bone, { x: side * 0.14 * s, y: 0.13 * s, z: 0.06 * s, rx: Math.PI / 2 });
    }
  } else {
    // «Серый»: вытянутый череп, надбровные дуги, огромные глаза, скулы, челюсть и имплант.
    skull.add(cyl(0.048 * s, 0.058 * s, 0.1 * s, 9), skinDark, { y: -0.07 * s });
    skull.add(box(0.022 * s, 0.1 * s, 0.022 * s, 0.006 * s), skin, { x: -0.035 * s, y: -0.07 * s, z: 0.035 * s, rz: 0.14 });
    skull.add(box(0.022 * s, 0.1 * s, 0.022 * s, 0.006 * s), skin, { x: 0.035 * s, y: -0.07 * s, z: 0.035 * s, rz: -0.14 });
    skull.add(ball(0.2 * s, 18, 14), skin, { y: 0.02 * s });
    skull.add(ball(0.19 * s, 14, 12), skin, { y: 0.115 * s, z: -0.03 * s, s: 1.08 });
    skull.add(ball(0.155 * s, 12, 10), skinDark, { y: 0.06 * s, z: -0.075 * s });
    // Затылочный гребень и прожилки на темени.
    skull.add(box(0.06 * s, 0.26 * s, 0.1 * s, 0.02 * s), skinDark, { y: 0.04 * s, z: -0.13 * s, rx: -0.25 });
    for (let i = -1; i <= 1; i++) {
      skull.add(box(0.018 * s, 0.018 * s, 0.24 * s, 0.006 * s), skinDark, { x: i * 0.075 * s, y: 0.248 * s - Math.abs(i) * 0.012, z: -0.02 * s, rx: 0.12, rz: i * 0.2 });
    }
    for (let side = -1; side <= 1; side += 2) {
      // Надбровная дуга, скула, веко и глазное яблоко.
      skull.add(box(0.13 * s, 0.032 * s, 0.05 * s, 0.014 * s), skinDark, { x: side * 0.085 * s, y: 0.105 * s, z: 0.15 * s, rz: side * 0.22, rx: -0.25 });
      skull.add(box(0.1 * s, 0.055 * s, 0.07 * s, 0.02 * s), skinDark, { x: side * 0.1 * s, y: -0.065 * s, z: 0.09 * s, ry: side * 0.35 });
      skull.add(box(0.09 * s, 0.02 * s, 0.04 * s, 0.008 * s), skinLight, { x: side * 0.09 * s, y: 0.132 * s, z: 0.14 * s, rz: side * 0.2 });
      const eyeball = ball(0.072 * s, 14, 12);
      eyeball.scale(1.25, 1.05, 0.72);
      skull.add(eyeball, 0x070b0d, { x: 0.085 * s * side, y: 0.012 * s, z: 0.15 * s, ry: side * 0.15 });
      skull.add(torus(0.056 * s, 0.013 * s, 6, 14), skinDark, { x: 0.085 * s * side, y: 0.012 * s, z: 0.176 * s });
      skull.light(ball(0.018 * s, 8, 6), 0xbfe9ff, { x: 0.098 * s * side, y: 0.034 * s, z: 0.196 * s });
      skull.add(ball(0.035 * s, 8, 6), skinDark, { x: side * 0.19 * s, y: 0.02 * s, z: -0.01 * s });
    }
    // Нос, рот, подбородок и имплант на затылке.
    skull.light(ball(0.022 * s, 8, 6), PALETTE.alienImplant, { y: 0.05 * s, z: -0.23 * s });
    skull.add(box(0.012 * s, 0.032 * s, 0.022 * s, 0.006 * s), under, { x: -0.018 * s, y: -0.022 * s, z: 0.192 * s });
    skull.add(box(0.012 * s, 0.032 * s, 0.022 * s, 0.006 * s), under, { x: 0.018 * s, y: -0.022 * s, z: 0.192 * s });
    skull.add(box(0.11 * s, 0.02 * s, 0.03 * s, 0.008 * s), under, { y: -0.085 * s, z: 0.17 * s });
    skull.add(box(0.12 * s, 0.02 * s, 0.03 * s, 0.008 * s), skinLight, { y: -0.104 * s, z: 0.168 * s });
    skull.add(box(0.12 * s, 0.06 * s, 0.08 * s, 0.022 * s), skinDark, { y: -0.12 * s, z: 0.105 * s });
    skull.add(ball(0.04 * s, 8, 6), skinDark, { y: 0.05 * s, z: -0.2 * s });
  }
  head.add(skull.build());

  // Гибкие отростки: у «Серого» усики на затылке, у «Броненосца» — выхлопные трубки на спине.
  const sway = new THREE.Group();
  if (isBrute) {
    sway.position.set(0, 0.2 * s, -0.19 * s);
    const tubes = new Part();
    const vents = new Part();
    for (const side of [-1, 1]) {
      tubes.add(cyl(0.024 * s, 0.03 * s, 0.24 * s, 7), metal, { x: side * 0.13 * s, y: 0.05 * s, z: -0.05 * s, rx: -0.55, rz: side * 0.2 });
      tubes.add(cyl(0.034 * s, 0.03 * s, 0.04 * s, 8), armorTrim, { x: side * 0.155 * s, y: 0.15 * s, z: -0.11 * s, rx: -0.55, rz: side * 0.2 });
      vents.light(ball(0.018 * s, 6, 5), eyeGlow, { x: side * 0.168 * s, y: 0.18 * s, z: -0.13 * s });
    }
    sway.add(tubes.build(), vents.build());
    torso.add(sway);
  } else {
    sway.position.set(0, 0.16 * s, -0.09 * s);
    const tendrils = new Part();
    for (const side of [-1, 1]) {
      tendrils.add(cyl(0.012 * s, 0.02 * s, 0.26 * s, 6), skinDark, { x: side * 0.055 * s, y: 0.11 * s, z: -0.1 * s, rx: -1.0, rz: side * 0.18 });
      tendrils.add(ball(0.022 * s, 7, 6), skinLight, { x: side * 0.075 * s, y: 0.22 * s, z: -0.2 * s });
      tendrils.add(cone(0.014 * s, 0.07 * s, 5), bone, { x: side * 0.085 * s, y: 0.27 * s, z: -0.24 * s, rx: -1.0, rz: side * 0.18 });
    }
    sway.add(tendrils.build());
    head.add(sway);
  }

  const arm = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.215 * s * side, 0.87 * s, 0);
    if (isBrute) {
      // Тяжёлый наплечник с шипом, латный наруч и кулак с костяными шипами.
      part.add(box(0.2 * s, 0.12 * s, 0.21 * s, 0.04 * s), armorPlate, { y: 0.03 * s });
      part.add(box(0.21 * s, 0.045 * s, 0.22 * s, 0.015 * s), armorTrim, { y: 0.095 * s });
      part.add(cone(0.04 * s, 0.13 * s, 6), bone, { x: 0.085 * s * side, y: 0.14 * s, z: 0.0, rz: -0.5 * side });
      part.add(capsule(0.062 * s, 0.14 * s), under, { y: -0.12 * s });
      part.add(box(0.16 * s, 0.06 * s, 0.18 * s, 0.02 * s), armorTrim, { y: -0.2 * s, x: 0.02 * s * side });
      part.add(box(0.13 * s, 0.09 * s, 0.14 * s, 0.03 * s), armorPlate, { y: -0.22 * s, z: 0.01 * s });
      part.add(box(0.16 * s, 0.2 * s, 0.18 * s, 0.045 * s), armorPlate, { y: -0.32 * s, z: 0.01 * s });
      part.add(box(0.175 * s, 0.05 * s, 0.195 * s, 0.015 * s), armorTrim, { y: -0.29 * s, z: 0.01 * s });
      part.add(box(0.17 * s, 0.05 * s, 0.19 * s, 0.015 * s), armorTrim, { y: -0.39 * s, z: 0.01 * s });
      part.add(cone(0.028 * s, 0.085 * s, 5), bone, { x: 0.085 * s * side, y: -0.32 * s, z: 0.01 * s, rz: -1.35 * side });
      part.add(box(0.125 * s, 0.13 * s, 0.14 * s, 0.035 * s), metal, { y: -0.48 * s, z: 0.02 * s });
      part.add(box(0.135 * s, 0.045 * s, 0.15 * s, 0.015 * s), armorPlate, { y: -0.47 * s, z: 0.025 * s });
      for (let i = -1; i <= 1; i++) part.add(cone(0.015 * s, 0.05 * s, 5), bone, { x: i * 0.04 * s, y: -0.54 * s, z: 0.075 * s, rx: 2.9 });
    } else {
      // Тонкая рука: сустав плеча, локоть, предплечье с гребнями, кисть с когтями.
      part.add(ball(0.062 * s, 10, 8), skinDark, { y: 0.0 });
      part.add(capsule(0.05 * s, 0.15 * s), skin, { y: -0.12 * s });
      part.add(box(0.02 * s, 0.12 * s, 0.024 * s, 0.008 * s), skinDark, { x: 0.03 * s * side, y: -0.12 * s, z: 0.035 * s });
      part.add(ball(0.052 * s, 9, 7), skinDark, { y: -0.22 * s, z: 0.008 * s });
      part.add(capsule(0.046 * s, 0.14 * s), skin, { y: -0.31 * s });
      for (let i = -1; i <= 1; i++) part.add(box(0.02 * s, 0.14 * s, 0.024 * s, 0.008 * s), skinDark, { x: i * 0.026 * s, y: -0.32 * s, z: 0.04 * s });
      part.add(ball(0.045 * s, 8, 6), skinDark, { y: -0.405 * s, z: 0.008 * s });
      part.add(box(0.08 * s, 0.07 * s, 0.09 * s, 0.022 * s), skin, { y: -0.45 * s, z: 0.015 * s });
      for (let i = -1; i <= 1; i++) {
        part.add(box(0.024 * s, 0.085 * s, 0.03 * s, 0.01 * s), skin, { x: i * 0.027 * s, y: -0.505 * s, z: 0.03 * s, rx: 0.25 });
        part.add(cone(0.011 * s, 0.05 * s, 5), bone, { x: i * 0.027 * s, y: -0.555 * s, z: 0.05 * s, rx: 0.5 });
      }
      part.add(box(0.024 * s, 0.07 * s, 0.03 * s, 0.01 * s), skinDark, { x: 0.048 * s * side, y: -0.45 * s, z: 0.055 * s, rz: 0.5 * side });
    }
    pivot.add(part.build());
    return pivot;
  };
  const leftArm = arm(-1);
  const rightArm = arm(1);

  const weapon = new THREE.Group();
  weapon.position.set(0.15 * s, 0.62 * s, 0.2 * s);
  const gun = new Part();
  if (isBrute) {
    // Тяжёлая плазменная пушка: ствол в кожухе, барабан, рукоять, шипы и светящиеся выхлопы.
    gun.add(box(0.1 * s, 0.14 * s, 0.44 * s, 0.03 * s), armorPlate, { y: 0.0, z: 0.1 * s });
    gun.add(box(0.08 * s, 0.05 * s, 0.38 * s, 0.015 * s), armorTrim, { y: 0.085 * s, z: 0.1 * s });
    gun.add(box(0.12 * s, 0.06 * s, 0.28 * s, 0.02 * s), metal, { y: -0.07 * s, z: 0.14 * s });
    gun.add(box(0.15 * s, 0.11 * s, 0.08 * s, 0.03 * s), armorTrim, { y: 0.0, z: 0.32 * s });
    for (let i = 0; i < 3; i++) {
      gun.add(cyl(0.026 * s, 0.032 * s, 0.18 * s, 8), metal, { x: (i - 1) * 0.036 * s, y: 0.005 * s, z: 0.37 * s, rx: Math.PI / 2 });
      gun.add(cyl(0.03 * s, 0.03 * s, 0.03 * s, 8), armorTrim, { x: (i - 1) * 0.036 * s, y: 0.005 * s, z: 0.45 * s, rx: Math.PI / 2 });
    }
    gun.add(cyl(0.06 * s, 0.06 * s, 0.13 * s, 10), armorPlate, { y: -0.09 * s, z: 0.01 * s, rz: Math.PI / 2 });
    gun.add(box(0.09 * s, 0.16 * s, 0.1 * s, 0.025 * s), metal, { y: -0.11 * s, z: 0.13 * s });
    gun.add(box(0.08 * s, 0.12 * s, 0.14 * s, 0.02 * s), armorPlate, { z: -0.16 * s });
    gun.add(box(0.1 * s, 0.14 * s, 0.04 * s, 0.015 * s), armorTrim, { z: -0.245 * s });
    gun.add(cone(0.028 * s, 0.1 * s, 5), bone, { y: 0.11 * s, z: 0.27 * s, rx: 1.1 });
    gun.add(cone(0.03 * s, 0.1 * s, 5), bone, { x: 0.08 * s, y: -0.07 * s, z: 0.26 * s, rz: -1.2 });
    gun.light(box(0.09 * s, 0.035 * s, 0.02 * s), eyeGlow, { y: 0.02 * s, z: 0.29 * s });
    gun.light(cyl(0.02 * s, 0.02 * s, 0.04 * s, 8), eyeGlow, { y: 0.005 * s, z: 0.462 * s, rx: Math.PI / 2 });
    gun.light(box(0.04 * s, 0.02 * s, 0.08 * s), eyeGlow, { y: -0.15 * s, z: 0.12 * s });
  } else {
    // Органическое ружьё «Серого»: панцирный корпус, кристалл, усики и жвала.
    gun.add(box(0.075, 0.105, 0.28, 0.03), 0x2c3a3a, { z: 0.06 });
    gun.add(ball(0.07, 10, 8), skinDark, { y: 0.01, z: 0.02 });
    gun.add(box(0.08, 0.05, 0.2, 0.02), 0x3f5252, { y: 0.065, z: 0.08 });
    for (let i = 0; i < 3; i++) gun.add(box(0.085, 0.02, 0.03, 0.006), 0x222c2c, { y: 0.01, z: 0.12 + i * 0.05 });
    gun.add(cyl(0.03, 0.04, 0.16, 9), 0x222c2c, { y: 0.012, z: 0.24, rx: Math.PI / 2 });
    gun.add(cyl(0.045, 0.035, 0.05, 9), 0x2c3a3a, { y: 0.012, z: 0.31, rx: Math.PI / 2 });
    gun.add(cyl(0.012, 0.012, 0.18, 6), 0x3f5252, { x: -0.05, y: 0.03, z: 0.18, rx: Math.PI / 2, ry: 0.12 });
    gun.add(cyl(0.012, 0.012, 0.18, 6), 0x3f5252, { x: 0.05, y: 0.03, z: 0.18, rx: Math.PI / 2, ry: -0.12 });
    gun.add(cone(0.018, 0.07, 5), bone, { x: -0.05, y: 0.02, z: 0.29, rx: Math.PI / 2, ry: 0.25 });
    gun.add(cone(0.018, 0.07, 5), bone, { x: 0.05, y: 0.02, z: 0.29, rx: Math.PI / 2, ry: -0.25 });
    gun.add(box(0.05, 0.13, 0.055, 0.02), 0x222c2c, { y: -0.09, z: 0.04, rx: -0.18 });
    gun.add(box(0.04, 0.05, 0.05, 0.012), 0x2c3a3a, { y: -0.21, z: 0.065, rx: -0.18 });
    gun.add(cyl(0.015, 0.015, 0.07, 6), 0x222c2c, { y: 0.05, z: 0.06, rx: Math.PI / 2 });
    gun.add(torus(0.032, 0.012, 6, 12), 0x3f5252, { y: 0.03, z: 0.1 });
    gun.light(ball(0.03, 8, 6), 0x7be0c0, { y: 0.03, z: 0.1 });
    gun.light(box(0.03, 0.03, 0.12), 0x7be0c0, { y: 0.065, z: 0.06 });
    gun.light(cyl(0.02, 0.02, 0.03, 8), 0x9fe8ff, { y: 0.012, z: 0.33, rx: Math.PI / 2 });
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.01 * s, (isBrute ? 0.44 : 0.34) * s);
  weapon.add(gun.build(), muzzle);

  if (isBrute) {
    // Широкое наплечное коромысло с пластинами, шипами, кольцами и заклёпками.
    const pad = new Part();
    pad.add(box(0.58 * s, 0.13 * s, 0.34 * s, 0.05 * s), armorPlate, { y: 0.93 * s });
    pad.add(box(0.6 * s, 0.045 * s, 0.36 * s, 0.015 * s), armorTrim, { y: 0.985 * s });
    pad.add(box(0.22 * s, 0.08 * s, 0.22 * s, 0.03 * s), under, { y: 1.02 * s });
    pad.add(box(0.32 * s, 0.06 * s, 0.1 * s, 0.02 * s), armorPlate, { y: 1.03 * s, z: -0.08 * s });
    for (let side = -1; side <= 1; side += 2) {
      pad.add(box(0.16 * s, 0.1 * s, 0.3 * s, 0.035 * s), armorPlate, { x: side * 0.24 * s, y: 0.9 * s, z: 0.01 * s, rz: -0.12 * side });
      pad.add(cone(0.04 * s, 0.13 * s, 6), bone, { x: side * 0.3 * s, y: 0.99 * s, z: 0.0, rz: -0.45 * side });
      pad.add(cyl(0.018 * s, 0.018 * s, 0.03 * s, 6), bone, { x: side * 0.15 * s, y: 0.96 * s, z: 0.17 * s, rx: Math.PI / 2 });
      pad.add(cyl(0.018 * s, 0.018 * s, 0.03 * s, 6), bone, { x: side * 0.15 * s, y: 0.96 * s, z: -0.17 * s, rx: Math.PI / 2 });
      pad.add(cone(0.03 * s, 0.09 * s, 6), bone, { x: side * 0.12 * s, y: 1.04 * s, z: -0.02 * s, rx: -0.2, rz: -0.3 * side });
    }
    group.add(pad.build());
  }

  group.add(leftLeg, rightLeg, torso, head, leftArm, rightArm, weapon);

  return {
    group,
    torso,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    head,
    weapon,
    muzzle,
    sway,
    parts: [torso, head, leftArm, rightArm],
    restPose: { leftArm: 0.1, rightArm: -0.1, leftArmZ: 0.06, weaponZ: 0 },
    aimPose: { leftArm: -1.05, rightArm: -1.2, leftArmZ: 0.5, weaponZ: 0.05 }
  };
}
