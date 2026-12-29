/** Боец отряда: процедурная low-poly модель с бронёй по тиру, снаряжением и винтовкой. */
import * as THREE from 'three';
import { PALETTE } from './theme';
import { Part, box, capsule, cyl, ball, torus, SOLDIER_ACCENTS, armorTier, type UnitModel } from './modelKit';
import { ROLE_COLORS, type SoldierRole } from './roles';

/**
 * Боец отряда. Силуэт как в X-COM: шлем с визором и «бровью», нагрудник с фаской,
 * наплечники, наколенники, берцы, ранец с баллонами и антенной, винтовка в двух руках.
 */
export function buildSoldier(armor = 0, accent = 0, role?: SoldierRole): UnitModel {
  const tier = armorTier(armor);
  // Роль задаёт цвет брони и значок; без роли остаётся старый акцент по имени бойца.
  const accentColor = role ? ROLE_COLORS[role] : SOLDIER_ACCENTS[accent % SOLDIER_ACCENTS.length];
  const suit = tier === 2 ? 0x4d6272 : tier === 1 ? 0x51646e : 0x566a60;
  const suitDark = tier === 2 ? 0x3a4e5b : tier === 1 ? 0x3f5059 : 0x45564d;
  const plate = tier === 2 ? 0x8ba4b5 : 0x74899a;
  const plateLight = tier === 2 ? 0xa9c0cf : 0x95a9b8;
  const dark = 0x232c33;
  const rubber = 0x11171b;
  const steel = 0x2c343b;
  const skin = 0xc79a74;
  const skinShade = 0xa67b5d;

  const group = new THREE.Group();

  const leg = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.105 * side, 0.62, 0);
    // Бедро и голень: ремень с подсумком, наколенник, бронещиток по тиру.
    part.add(capsule(0.075, 0.19), suit, { y: -0.14 });
    part.add(box(0.16, 0.035, 0.17, 0.012), dark, { y: -0.2 });
    part.add(box(0.05, 0.085, 0.1, 0.015), dark, { x: 0.075 * side, y: -0.21, z: 0.005 });
    part.add(box(0.022, 0.03, 0.05, 0.006), accentColor, { x: 0.104 * side, y: -0.2, z: 0.005 });
    part.add(capsule(0.061, 0.17), suitDark, { y: -0.36 });
    if (tier >= 1) {
      part.add(box(0.145, 0.105, 0.155, 0.03), plate, { y: -0.275, z: 0.018 });
      part.add(box(0.1, 0.03, 0.04, 0.01), plateLight, { y: -0.25, z: 0.088 });
    } else {
      part.add(box(0.12, 0.075, 0.125, 0.022), dark, { y: -0.275, z: 0.02 });
    }
    if (tier >= 2) {
      part.add(box(0.14, 0.12, 0.15, 0.03), plate, { y: -0.42, z: 0.012 });
      part.add(box(0.055, 0.1, 0.022, 0.008), plateLight, { y: -0.42, z: 0.092 });
      part.add(box(0.16, 0.03, 0.16, 0.01), dark, { y: -0.49, z: 0.008 });
    }
    // Голеностоп, ботинок с ноской накладкой, подошвой и шнуровкой.
    part.add(box(0.15, 0.07, 0.155, 0.02), dark, { y: -0.487 });
    part.add(box(0.155, 0.105, 0.26, 0.03), dark, { y: -0.553, z: 0.032 });
    part.add(box(0.148, 0.05, 0.082, 0.02), steel, { y: -0.527, z: 0.14 });
    part.add(box(0.162, 0.036, 0.285, 0.014), rubber, { y: -0.596, z: 0.032 });
    part.add(box(0.12, 0.014, 0.012, 0.004), suitDark, { y: -0.512, z: 0.134 });
    part.add(box(0.12, 0.014, 0.012, 0.004), suitDark, { y: -0.532, z: 0.122 });
    part.add(box(0.05, 0.05, 0.075, 0.01), dark, { x: 0.088 * side, y: -0.47, z: -0.005 });
    pivot.add(part.build());
    return pivot;
  };
  const leftLeg = leg(-1);
  const rightLeg = leg(1);

  const hips = new Part();
  hips.add(box(0.29, 0.13, 0.21, 0.03), suit, { y: 0.63 });
  hips.add(box(0.315, 0.055, 0.235, 0.02), dark, { y: 0.688 });
  hips.add(box(0.07, 0.055, 0.03, 0.012), accentColor, { y: 0.688, z: 0.112 });
  hips.add(box(0.2, 0.075, 0.04, 0.015), suitDark, { y: 0.595, z: 0.1 });
  hips.add(box(0.085, 0.11, 0.07, 0.02), dark, { x: -0.12, y: 0.6, z: 0.1 });
  hips.add(box(0.085, 0.11, 0.07, 0.02), dark, { x: 0.12, y: 0.6, z: 0.1 });
  hips.add(box(0.075, 0.13, 0.07, 0.02), dark, { x: -0.155, y: 0.61, z: -0.075 });
  hips.add(box(0.09, 0.1, 0.08, 0.018), dark, { x: 0.11, y: 0.61, z: -0.115 });
  if (tier >= 1) hips.add(box(0.32, 0.045, 0.235, 0.015), plate, { y: 0.7 });
  if (tier >= 2) {
    hips.add(box(0.095, 0.09, 0.05, 0.02), plate, { x: -0.1, y: 0.58, z: 0.115 });
    hips.add(box(0.095, 0.09, 0.05, 0.02), plate, { x: 0.1, y: 0.58, z: 0.115 });
  }
  const hipsGroup = hips.build();

  const torso = new THREE.Group();
  torso.position.y = 0.82;
  const chest = new Part();
  // Корпус: комбинезон, бронежилет по тиру, ремни разгрузки, подсумки, рация.
  chest.add(box(0.33, 0.35, 0.22, 0.05), suit);
  chest.add(box(0.25, 0.09, 0.195, 0.03), suitDark, { y: -0.145 });
  chest.add(box(0.28, 0.05, 0.215, 0.018), dark, { y: -0.18 });
  chest.add(cyl(0.075, 0.09, 0.055, 10), dark, { y: 0.2 });
  chest.add(cyl(0.088, 0.098, 0.028, 10), suitDark, { y: 0.186 });
  chest.add(box(0.06, 0.05, 0.235, 0.02), dark, { x: -0.1, y: 0.16 });
  chest.add(box(0.06, 0.05, 0.235, 0.02), dark, { x: 0.1, y: 0.16 });
  chest.add(box(0.22, 0.06, 0.055, 0.02), suitDark, { y: 0.185, z: -0.085 });
  chest.add(box(0.05, 0.27, 0.225, 0.014), dark, { x: -0.135, y: 0.02 });
  chest.add(box(0.05, 0.27, 0.225, 0.014), dark, { x: 0.135, y: 0.02 });
  chest.add(box(0.075, 0.05, 0.02, 0.008), dark, { x: -0.135, y: 0.12, z: 0.115 });
  chest.add(box(0.075, 0.05, 0.02, 0.008), dark, { x: 0.135, y: 0.12, z: 0.115 });
  chest.add(box(0.07, 0.04, 0.018, 0.006), accentColor, { x: -0.065, y: 0.105, z: 0.114 });
  chest.add(box(0.05, 0.03, 0.014, 0.005), dark, { x: 0.065, y: 0.105, z: 0.114 });
  chest.add(box(0.045, 0.1, 0.035, 0.01), dark, { x: -0.06, y: -0.115, z: 0.12 });
  chest.add(box(0.045, 0.1, 0.035, 0.01), dark, { x: 0.0, y: -0.115, z: 0.12 });
  chest.add(box(0.045, 0.1, 0.035, 0.01), dark, { x: 0.06, y: -0.115, z: 0.12 });
  chest.add(box(0.13, 0.028, 0.012, 0.004), accentColor, { y: -0.088, z: 0.142 });
  // Рация на боку: корпус, антенна и светодиод.
  chest.add(box(0.055, 0.1, 0.05, 0.015), dark, { x: -0.185, y: 0.05, z: 0.02 });
  chest.add(cyl(0.006, 0.006, 0.14, 5), steel, { x: -0.19, y: 0.17, z: 0.01, rz: 0.08 });
  chest.add(box(0.012, 0.022, 0.03, 0.005), accentColor, { x: -0.215, y: 0.075, z: 0.02 });
  if (tier >= 1) {
    chest.add(box(0.36, 0.25, 0.27, 0.055), plate, { y: 0.015, z: 0.006 });
    chest.add(box(0.26, 0.06, 0.045, 0.015), plateLight, { y: 0.1, z: 0.14 });
    chest.add(box(0.3, 0.045, 0.28, 0.015), dark, { y: -0.05, z: 0.004 });
    chest.add(box(0.045, 0.04, 0.02, 0.008), steel, { x: -0.115, y: 0.118, z: 0.132 });
    chest.add(box(0.045, 0.04, 0.02, 0.008), steel, { x: 0.115, y: 0.118, z: 0.132 });
    chest.add(box(0.085, 0.115, 0.075, 0.02), dark, { x: -0.115, y: -0.12, z: 0.125 });
    chest.add(box(0.085, 0.115, 0.075, 0.02), dark, { x: 0.115, y: -0.12, z: 0.125 });
    chest.add(box(0.06, 0.03, 0.02, 0.008), accentColor, { x: -0.115, y: -0.085, z: 0.165 });
    chest.add(box(0.06, 0.03, 0.02, 0.008), accentColor, { x: 0.115, y: -0.085, z: 0.165 });
  }
  if (tier >= 1) chest.add(box(0.07, 0.09, 0.055, 0.018), plate, { x: -0.185, y: 0.06, z: 0.0 });
  if (tier >= 2) {
    chest.add(box(0.4, 0.085, 0.29, 0.03), plateLight, { y: 0.17 });
    chest.add(box(0.34, 0.27, 0.06, 0.02), plate, { y: 0.015, z: -0.135 });
    chest.add(box(0.26, 0.035, 0.02, 0.008), plateLight, { y: 0.062, z: 0.158 });
    chest.add(box(0.045, 0.09, 0.035, 0.01), dark, { x: -0.14, y: -0.05, z: 0.125 });
    chest.add(box(0.045, 0.09, 0.035, 0.01), dark, { x: 0.14, y: -0.05, z: 0.125 });
    chest.add(box(0.04, 0.05, 0.02, 0.008), plateLight, { x: 0.165, y: 0.09, z: 0.115 });
    chest.light(box(0.05, 0.02, 0.02), accentColor, { x: -0.065, y: 0.105, z: 0.152 });
    chest.light(box(0.02, 0.02, 0.02), accentColor, { x: 0.145, y: 0.06, z: 0.129 });
  }
  // Ранец собран в тот же меш, что и жилет: меньше draw calls, а антенна вынесена в гибкую группу.
  chest.add(box(0.25, 0.27, 0.13, 0.035), dark, { y: 0.02, z: -0.175 });
  chest.add(box(0.2, 0.07, 0.045, 0.015), suitDark, { y: 0.115, z: -0.235 });
  chest.add(box(0.085, 0.11, 0.06, 0.02), dark, { x: -0.16, y: -0.03, z: -0.16 });
  chest.add(box(0.085, 0.11, 0.06, 0.02), dark, { x: 0.16, y: -0.03, z: -0.16 });
  chest.add(box(0.03, 0.02, 0.02, 0.005), accentColor, { x: -0.16, y: 0.0, z: -0.193 });
  // Баллоны с крышками, скатка-мат сверху и шланг.
  chest.add(cyl(0.043, 0.043, 0.2, 8), plate, { x: -0.066, y: 0.015, z: -0.24 });
  chest.add(cyl(0.043, 0.043, 0.2, 8), plate, { x: 0.066, y: 0.015, z: -0.24 });
  chest.add(cyl(0.03, 0.03, 0.03, 8), plateLight, { x: -0.066, y: 0.125, z: -0.24 });
  chest.add(cyl(0.03, 0.03, 0.03, 8), plateLight, { x: 0.066, y: 0.125, z: -0.24 });
  chest.add(cyl(0.03, 0.03, 0.03, 8), steel, { x: -0.066, y: -0.095, z: -0.24 });
  chest.add(cyl(0.03, 0.03, 0.03, 8), steel, { x: 0.066, y: -0.095, z: -0.24 });
  chest.add(cyl(0.045, 0.045, 0.3, 8), suitDark, { y: 0.165, z: -0.165, rz: Math.PI / 2 });
  chest.add(box(0.04, 0.1, 0.1, 0.012), dark, { x: -0.075, y: 0.165, z: -0.165 });
  chest.add(box(0.04, 0.1, 0.1, 0.012), dark, { x: 0.075, y: 0.165, z: -0.165 });
  chest.add(cyl(0.012, 0.012, 0.38, 6), dark, { x: 0.05, y: -0.09, z: -0.225, rz: Math.PI / 2 });
  chest.add(box(0.04, 0.03, 0.03, 0.008), accentColor, { x: -0.1, y: 0.09, z: -0.235 });
  torso.add(chest.build());

  // Антенна на ранце: отдельная группа с шарниром у основания, качается от ветра.
  const sway = new THREE.Group();
  sway.position.set(0.1, 0.08, -0.19);
  const antenna = new Part();
  antenna.add(cyl(0.006, 0.006, 0.28, 5), dark, { y: 0.14, rz: 0.2 });
  antenna.light(ball(0.016, 6, 5), accentColor, { x: 0.03, y: 0.26, z: 0 });
  sway.add(antenna.build());
  torso.add(sway);

  const head = new THREE.Group();
  head.position.y = 1.1;
  const skull = new Part();
  skull.add(cyl(0.047, 0.055, 0.095, 9), dark, { y: -0.072 });
  skull.add(ball(0.102, 14, 12), skin);
  skull.add(box(0.085, 0.05, 0.055, 0.02), skinShade, { y: -0.052, z: 0.07 });
  // Шлем: купол, гребень, боковые рейки, наушники, козырёк, защита шеи.
  const helmet = tier === 2 ? plate : tier === 1 ? 0x50656f : 0x4b6069;
  const helmetDark = tier >= 2 ? 0x6f8796 : 0x3a4c55;
  skull.add(new THREE.SphereGeometry(0.126, 18, 12, 0, Math.PI * 2, 0, Math.PI / 1.75), helmet, { y: 0.014 });
  skull.add(box(0.05, 0.03, 0.21, 0.014), helmetDark, { y: 0.136, z: -0.012 });
  skull.add(box(0.02, 0.024, 0.1, 0.008), helmetDark, { x: -0.108, y: 0.038, z: 0.01 });
  skull.add(box(0.02, 0.024, 0.1, 0.008), helmetDark, { x: 0.108, y: 0.038, z: 0.01 });
  skull.add(cyl(0.043, 0.043, 0.03, 10), dark, { x: -0.115, y: -0.008, z: 0.005, rz: Math.PI / 2 });
  skull.add(cyl(0.043, 0.043, 0.03, 10), dark, { x: 0.115, y: -0.008, z: 0.005, rz: Math.PI / 2 });
  skull.add(box(0.05, 0.06, 0.035, 0.012), helmetDark, { y: 0.0, z: 0.083 });
  skull.add(box(0.2, 0.075, 0.04, 0.02), helmet, { y: 0.008, z: 0.074 });
  skull.add(box(0.19, 0.03, 0.02, 0.008), helmetDark, { y: 0.05, z: 0.096 });
  skull.add(box(0.16, 0.055, 0.055, 0.02), helmetDark, { y: -0.035, z: -0.082 });
  skull.add(box(0.02, 0.09, 0.03, 0.008), dark, { x: -0.102, y: -0.055, z: 0.04, rz: -0.22 });
  skull.add(box(0.02, 0.09, 0.03, 0.008), dark, { x: 0.102, y: -0.055, z: 0.04, rz: 0.22 });
  skull.add(box(0.07, 0.04, 0.04, 0.012), dark, { x: -0.05, y: -0.05, z: 0.078, ry: -0.15 });
  skull.add(box(0.07, 0.04, 0.04, 0.012), dark, { x: 0.05, y: -0.05, z: 0.078, ry: 0.15 });
  skull.add(box(0.02, 0.02, 0.03, 0.006), accentColor, { x: -0.078, y: -0.05, z: 0.09 });
  skull.add(box(0.02, 0.02, 0.03, 0.006), accentColor, { x: 0.078, y: -0.05, z: 0.09 });
  skull.add(box(0.025, 0.018, 0.18, 0.008), accentColor, { y: 0.108, z: -0.008 });
  skull.add(box(0.03, 0.02, 0.025, 0.008), accentColor, { x: -0.1, y: 0.075, z: 0.03 });
  // Гарнитура: наушник, дуга и микрофон у рта.
  skull.add(cyl(0.034, 0.034, 0.032, 10), accentColor, { x: 0.128, y: 0.005, z: 0.0, rz: Math.PI / 2 });
  skull.add(cyl(0.007, 0.007, 0.1, 5), dark, { x: 0.137, y: 0.05, z: 0.0, rz: 0.12 });
  skull.add(cyl(0.006, 0.006, 0.07, 5), dark, { x: 0.1, y: -0.045, z: 0.085, rx: 1.2 });
  if (tier >= 2) {
    skull.add(box(0.27, 0.045, 0.12, 0.015), plateLight, { y: 0.085, z: 0.052, rx: 0.25 });
    skull.add(box(0.2, 0.03, 0.03, 0.01), plate, { y: 0.105, z: 0.088 });
  }
  skull.light(box(0.175, 0.045, 0.02), PALETTE.xcomVisor, { y: 0.006, z: 0.098 });
  skull.light(box(0.045, 0.018, 0.016), accentColor, { x: 0.137, y: 0.1, z: 0.0 });
  head.add(skull.build());

  const shoulder = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.215 * side, 0.95, 0);
    pivot.rotation.z = -0.14 * side;
    if (tier >= 1) {
      part.add(box(0.145, 0.08, 0.17, 0.032), plate, { y: 0.03 });
      part.add(box(0.155, 0.055, 0.175, 0.025), plate, { y: -0.022, x: 0.014 * side, rz: -0.14 * side });
      part.add(box(0.09, 0.03, 0.1, 0.012), accentColor, { y: 0.078 });
      part.add(cyl(0.013, 0.013, 0.03, 6), plateLight, { x: -0.05 * side, y: 0.066, z: 0.055, rx: Math.PI / 2 });
      part.add(cyl(0.013, 0.013, 0.03, 6), plateLight, { x: 0.05 * side, y: 0.066, z: 0.055, rx: Math.PI / 2 });
    } else {
      part.add(ball(0.078, 10, 8), suit, { y: 0.01 });
      part.add(box(0.1, 0.03, 0.11, 0.012), suitDark, { y: 0.048 });
    }
    if (tier >= 2) {
      part.add(box(0.115, 0.04, 0.125, 0.015), plateLight, { y: 0.068, x: 0.01 * side });
      part.add(box(0.04, 0.07, 0.05, 0.012), plate, { x: 0.07 * side, y: -0.04, z: 0.0, rz: -0.2 * side });
    }
    if (role && side < 0) {
      // Значок роли на внешней стороне левого наплечника: крест, прицел, шеврон или нашивка.
      const bx = 0.08 * side;
      part.add(box(0.012, 0.075, 0.08, 0.004), dark, { x: bx, y: 0.02, z: 0.02 });
      if (role === 'medic') {
        part.add(box(0.012, 0.018, 0.055, 0.003), accentColor, { x: bx + 0.006 * side, y: 0.02, z: 0.02 });
        part.add(box(0.012, 0.055, 0.018, 0.003), accentColor, { x: bx + 0.006 * side, y: 0.02, z: 0.02 });
      } else if (role === 'sniper') {
        part.add(torus(0.024, 0.006, 4, 10), accentColor, { x: bx + 0.006 * side, y: 0.02, z: 0.02, ry: Math.PI / 2 });
        part.add(box(0.014, 0.012, 0.052, 0.002), accentColor, { x: bx + 0.006 * side, y: 0.02, z: 0.02 });
      } else if (role === 'heavy') {
        part.add(box(0.012, 0.02, 0.058, 0.003), accentColor, { x: bx + 0.006 * side, y: 0.038, z: 0.02 });
        part.add(box(0.012, 0.02, 0.058, 0.003), accentColor, { x: bx + 0.006 * side, y: 0.002, z: 0.02 });
      } else {
        part.add(box(0.012, 0.02, 0.058, 0.003), accentColor, { x: bx + 0.006 * side, y: 0.038, z: 0.02, rx: 0.45 });
        part.add(box(0.012, 0.02, 0.058, 0.003), accentColor, { x: bx + 0.006 * side, y: 0.002, z: 0.02, rx: 0.45 });
      }
    }
    pivot.add(part.build());
    return pivot;
  };
  const leftShoulder = shoulder(-1);
  const rightShoulder = shoulder(1);

  const arm = (side: number) => {
    const part = new Part();
    const pivot = new THREE.Group();
    pivot.position.set(0.225 * side, 0.94, 0);
    part.add(capsule(0.053, 0.14), suit, { y: -0.13 });
    part.add(box(0.108, 0.045, 0.108, 0.015), suitDark, { y: -0.085 });
    part.add(box(0.105, 0.055, 0.105, 0.018), dark, { y: -0.21 });
    part.add(capsule(0.047, 0.13), suitDark, { y: -0.31 });
    part.add(box(0.088, 0.085, 0.1, 0.022), dark, { y: -0.42, z: 0.02 });
    part.add(box(0.03, 0.03, 0.06, 0.01), dark, { x: -0.04 * side, y: -0.43, z: 0.055 });
    part.add(box(0.024, 0.022, 0.03, 0.008), accentColor, { x: 0.032 * side, y: -0.43, z: 0.07 });
    if (tier >= 1) {
      part.add(box(0.1, 0.065, 0.11, 0.022), plate, { y: -0.26, z: 0.012 });
      part.add(box(0.095, 0.07, 0.105, 0.02), plate, { y: -0.35, z: 0.012 });
    }
    if (tier >= 2) {
      part.add(box(0.08, 0.035, 0.03, 0.01), plateLight, { y: -0.385, z: 0.075 });
      part.add(box(0.09, 0.045, 0.11, 0.015), plateLight, { y: -0.26, z: 0.012 });
    }
    if (side < 0) {
      part.add(box(0.055, 0.065, 0.035, 0.012), dark, { y: -0.335, z: 0.055 });
      part.add(box(0.035, 0.028, 0.012, 0.005), accentColor, { y: -0.32, z: 0.075 });
    }
    pivot.add(part.build());
    return pivot;
  };
  const leftArm = arm(-1);
  const rightArm = arm(1);

  const weapon = new THREE.Group();
  weapon.position.set(0.1, 0.72, 0.2);
  weapon.scale.setScalar(1.15);
  weapon.rotation.y = -0.05;
  const gun = new Part();
  gun.add(box(0.07, 0.11, 0.32, 0.022), 0x333d45, { z: 0.03 });
  gun.add(box(0.045, 0.03, 0.3, 0.01), 0x20262b, { y: 0.065, z: 0.04 });
  gun.add(box(0.062, 0.085, 0.22, 0.02), 0x3d4850, { z: 0.25 });
  for (let i = 0; i < 3; i++) gun.add(box(0.068, 0.016, 0.03, 0.004), 0x22282e, { y: 0.012, z: 0.2 + i * 0.045 });
  gun.add(box(0.04, 0.028, 0.14, 0.01), 0x22282e, { x: -0.038, y: 0.028, z: 0.14 });
  gun.add(box(0.03, 0.055, 0.045, 0.01), 0x2a3239, { y: -0.06, z: 0.24, rx: 0.15 });
  gun.add(cyl(0.014, 0.014, 0.24, 8), 0x22282e, { y: 0.014, z: 0.38, rx: Math.PI / 2 });
  gun.add(cyl(0.028, 0.024, 0.07, 8), 0x2c343b, { y: 0.014, z: 0.52, rx: Math.PI / 2 });
  gun.add(cyl(0.03, 0.03, 0.018, 8), 0x1c2227, { y: 0.014, z: 0.548, rx: Math.PI / 2 });
  gun.add(box(0.022, 0.02, 0.07, 0.006), 0x2a3239, { y: 0.052, z: 0.37 });
  // Коллиматор: кронштейн, корпус, линза и светодиод.
  gun.add(box(0.055, 0.03, 0.11, 0.012), 0x2c343b, { y: 0.095, z: 0.075 });
  gun.add(box(0.046, 0.05, 0.05, 0.014), 0x353f47, { y: 0.125, z: 0.06 });
  gun.add(box(0.05, 0.045, 0.018, 0.008), 0x2a3239, { y: 0.125, z: 0.09 });
  gun.add(box(0.036, 0.032, 0.01, 0.004), 0x1c2227, { y: 0.125, z: 0.1 });
  gun.add(box(0.03, 0.06, 0.02, 0.008), 0x2c343b, { y: 0.098, z: 0.12 });
  gun.add(cyl(0.008, 0.008, 0.07, 6), 0x39424a, { x: 0.042, y: 0.02, z: 0.23, rx: Math.PI / 2 });
  // Магазин с акцентной полосой, спусковая скоба, приклад с пяткой.
  gun.add(box(0.05, 0.15, 0.085, 0.018), 0x2a3239, { y: -0.115, z: 0.055, rx: -0.2 });
  gun.add(box(0.054, 0.04, 0.09, 0.01), accentColor, { y: -0.165, z: 0.085, rx: -0.2 });
  gun.add(box(0.03, 0.02, 0.09, 0.006), 0x2a3239, { y: -0.05, z: 0.06 });
  gun.add(box(0.066, 0.105, 0.17, 0.022), 0x2c343b, { z: -0.155 });
  gun.add(box(0.075, 0.12, 0.035, 0.015), 0x1f252a, { z: -0.245 });
  gun.add(box(0.03, 0.065, 0.04, 0.01), 0x333d45, { y: 0.02, z: -0.21 });
  gun.add(box(0.026, 0.03, 0.065, 0.008), 0x39424a, { y: 0.09, z: 0.14 });
  gun.add(box(0.028, 0.03, 0.05, 0.008), 0x2a3239, { x: -0.04, y: -0.04, z: 0.3 });
  gun.light(box(0.016, 0.016, 0.018), accentColor, { y: 0.082, z: 0.152 });
  gun.light(box(0.036, 0.02, 0.008), accentColor, { y: 0.125, z: 0.108 });
  gun.light(box(0.028, 0.01, 0.045), 0x6ff0d4, { x: -0.028, y: 0.028, z: 0.06 });
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.012, 0.58);
  weapon.add(gun.build(), muzzle);

  group.add(leftLeg, rightLeg, hipsGroup, torso, leftShoulder, rightShoulder, head, leftArm, rightArm, weapon);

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
    restPose: { leftArm: -1.15, rightArm: -0.95, leftArmZ: 0.5, weaponZ: 0 },
    aimPose: { leftArm: -1.45, rightArm: -1.35, leftArmZ: 0.55, weaponZ: 0.05 }
  };
}
