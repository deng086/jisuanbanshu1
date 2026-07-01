/**
 * 3D 托盘装载算法
 * 标准托盘板单元: 1.2m × 1.0m × 2.0m
 * 支持货物六向旋转、并排摆放、垂直叠加
 * 托盘板可在 L/W/H 三轴方向组合扩展
 */

const PALLET_UNIT = { l: 1.2, w: 1.0, h: 2.0 };

/** 车辆装载限界（打托后外廓尺寸不得超过） */
const VEHICLE_LIMITS = {
  small: {
    id: 'small',
    name: '小车（26尺）',
    label: '26尺小车',
    l: 6.1,
    w: 2.2,
    h: 2.1,
    note: '限高 2.1m',
  },
  large: {
    id: 'large',
    name: '大车（53尺）',
    label: '53尺大车',
    l: 15,
    w: 2.3,
    h: 2.3,
    note: '限高 2.3m',
  },
};

/** 获取装载组实际打包外廓尺寸 */
function getPackageBounds(pallet) {
  if (!pallet.placements.length) {
    return { l: pallet.l, w: pallet.w, h: pallet.h };
  }
  let maxX = 0, maxY = 0, maxZ = 0;
  for (const p of pallet.placements) {
    maxX = Math.max(maxX, p.x + p.l);
    maxY = Math.max(maxY, p.y + p.w);
    maxZ = Math.max(maxZ, p.z + p.h);
  }
  return { l: maxX, w: maxY, h: maxZ };
}

/** 判断外廓尺寸能否装入车辆（允许整体旋转方向） */
function fitsInVehicle(bounds, vehicle) {
  const pkg = [bounds.l, bounds.w, bounds.h].sort((a, b) => b - a);
  const lim = [vehicle.l, vehicle.w, vehicle.h].sort((a, b) => b - a);
  return pkg[0] <= lim[0] + 1e-6 && pkg[1] <= lim[1] + 1e-6 && pkg[2] <= lim[2] + 1e-6;
}

/** 分类各装载组适用车型；超小车则归大车 */
function classifyByVehicle(pallets) {
  const smallGroups = [];
  const largeGroups = [];
  const overLimit = [];

  pallets.forEach((pallet, idx) => {
    const bounds = getPackageBounds(pallet);
    const fitsSmall = fitsInVehicle(bounds, VEHICLE_LIMITS.small);
    const fitsLarge = fitsInVehicle(bounds, VEHICLE_LIMITS.large);
    const entry = { pallet, idx, bounds, fitsSmall, fitsLarge };

    if (fitsSmall) {
      entry.vehicle = VEHICLE_LIMITS.small;
      smallGroups.push(entry);
    } else if (fitsLarge) {
      entry.vehicle = VEHICLE_LIMITS.large;
      largeGroups.push(entry);
    } else {
      entry.vehicle = null;
      overLimit.push(entry);
    }
  });

  return { smallGroups, largeGroups, overLimit };
}

/** 汇总一组装载的外廓（多组并排时取长边累加近似） */
function summarizeVehicleLoad(groups) {
  if (!groups.length) return null;
  let maxL = 0, maxW = 0, maxH = 0, totalWeight = 0, totalBoards = 0;
  for (const g of groups) {
    maxL = Math.max(maxL, g.bounds.l);
    maxW = Math.max(maxW, g.bounds.w);
    maxH = Math.max(maxH, g.bounds.h);
    totalWeight += g.pallet.totalWeight;
    totalBoards += g.pallet.boardCount;
  }
  return { l: maxL, w: maxW, h: maxH, totalWeight, totalBoards, groupCount: groups.length };
}

/** 模拟放置后的外廓 */
function simulateBounds(pallet, orient, space) {
  let maxX = space.x + orient.l;
  let maxY = space.y + orient.w;
  let maxZ = space.z + orient.h;
  for (const p of pallet.placements) {
    maxX = Math.max(maxX, p.x + p.l);
    maxY = Math.max(maxY, p.y + p.w);
    maxZ = Math.max(maxZ, p.z + p.h);
  }
  return { l: maxX, w: maxY, h: maxZ };
}

/** 车辆适配评分（越小越好） */
function vehicleFitScore(bounds) {
  if (fitsInVehicle(bounds, VEHICLE_LIMITS.small)) {
    const pkg = [bounds.l, bounds.w, bounds.h].sort((a, b) => b - a);
    return pkg[0] * 100 + pkg[1] * 10 + pkg[2];
  }
  if (fitsInVehicle(bounds, VEHICLE_LIMITS.large)) {
    const pkg = [bounds.l, bounds.w, bounds.h].sort((a, b) => b - a);
    return 1e6 + pkg[0] * 100 + pkg[1] * 10 + pkg[2];
  }
  const pkg = [bounds.l, bounds.w, bounds.h].sort((a, b) => b - a);
  return 1e9 + pkg[0] * 1e4 + pkg[1] * 1e2 + pkg[2];
}

/** 方向评分：长边应沿托盘长度(x)方向，避免竖放 */
function orientationPenalty(orient) {
  const maxDim = Math.max(orient.l, orient.w, orient.h);
  let penalty = 0;
  if (orient.h >= maxDim - 1e-6 && orient.h > Math.max(orient.l, orient.w) + 0.2) {
    penalty += 5e8;
  }
  if (orient.l < maxDim - 1e-6 && maxDim > 1.0) {
    penalty += 1e7;
  }
  return penalty;
}

/** 放置评分：低层优先 + 车辆限界 + 长边水平 */
function scorePlacement(pallet, orient, space) {
  const waste = space.l * space.w * space.h - orient.l * orient.w * orient.h;
  let score = space.z * 1e9 + space.y * 1e6 + space.x * 1e3 + waste;
  score += orientationPenalty(orient);
  score += vehicleFitScore(simulateBounds(pallet, orient, space));
  return score;
}

/** 生成所有不重复的方向 (l, w, h) — 长边优先沿 x 轴 */
function getOrientations(l, w, h, allowRotate) {
  if (!allowRotate) return [{ l, w, h }];
  const seen = new Set();
  const result = [];
  const dims = [l, w, h];
  const perms = [
    [0, 1, 2], [0, 2, 1], [1, 0, 2],
    [1, 2, 0], [2, 0, 1], [2, 1, 0],
  ];
  for (const [a, b, c] of perms) {
    const key = `${dims[a]},${dims[b]},${dims[c]}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push({ l: dims[a], w: dims[b], h: dims[c] });
    }
  }
  result.sort((a, b) => orientationPenalty(a) - orientationPenalty(b));
  return result;
}

/** 将货物类型展开为单个箱子列表 */
function expandItems(cargoTypes) {
  const items = [];
  let id = 0;
  for (let t = 0; t < cargoTypes.length; t++) {
    const type = cargoTypes[t];
    for (let i = 0; i < type.qty; i++) {
      items.push({
        id: id++,
        typeIndex: t,
        typeName: type.name || `货物${t + 1}`,
        l: type.l,
        w: type.w,
        h: type.h,
        weight: type.weight || 0,
        color: type.color,
      });
    }
  }
  return items;
}

const CARGO_COLORS = [
  '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6',
  '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1',
];

/** Guillotine 3D 装箱 - 单个复合托盘空间 */
class PalletSpace {
  constructor(unitsL, unitsW, unitsH) {
    this.unitsL = unitsL;
    this.unitsW = unitsW;
    this.unitsH = unitsH;
    this.l = PALLET_UNIT.l * unitsL;
    this.w = PALLET_UNIT.w * unitsW;
    this.h = PALLET_UNIT.h * unitsH;
    this.placements = [];
    this.freeSpaces = [{ x: 0, y: 0, z: 0, l: this.l, w: this.w, h: this.h }];
  }

  get boardCount() {
    return this.unitsL * this.unitsW * this.unitsH;
  }

  get usedVolume() {
    return this.placements.reduce((s, p) => s + p.l * p.w * p.h, 0);
  }

  get totalVolume() {
    return this.l * this.w * this.h;
  }

  get totalWeight() {
    return this.placements.reduce((s, p) => s + p.weight, 0);
  }

  canFit(item, orient, space) {
    return orient.l <= space.l + 1e-9 &&
           orient.w <= space.w + 1e-9 &&
           orient.h <= space.h + 1e-9;
  }

  tryPlace(item, orient, allowStack) {
    if (!allowStack && orient.h > PALLET_UNIT.h + 1e-9) return false;

    let bestIdx = -1;
    let bestScore = Infinity;

    for (let i = 0; i < this.freeSpaces.length; i++) {
      const space = this.freeSpaces[i];
      if (!this.canFit(item, orient, space)) continue;
      const score = scorePlacement(this, orient, space);
      if (score < bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) return false;

    const space = this.freeSpaces[bestIdx];
    const placement = {
      itemId: item.id,
      typeIndex: item.typeIndex,
      typeName: item.typeName,
      color: item.color,
      x: space.x,
      y: space.y,
      z: space.z,
      l: orient.l,
      w: orient.w,
      h: orient.h,
      weight: item.weight,
    };

    this.placements.push(placement);
    this.freeSpaces.splice(bestIdx, 1);

    const nx = space.x + orient.l;
    const ny = space.y + orient.w;
    const nz = space.z + orient.h;

    // 右侧剩余
    if (space.l - orient.l > 1e-6) {
      this.freeSpaces.push({
        x: nx, y: space.y, z: space.z,
        l: space.l - orient.l, w: space.w, h: space.h,
      });
    }
    // 前方剩余
    if (space.w - orient.w > 1e-6) {
      this.freeSpaces.push({
        x: space.x, y: ny, z: space.z,
        l: orient.l, w: space.w - orient.w, h: space.h,
      });
    }
    // 上方剩余 — 允许在已放货物顶部继续叠放
    if (space.h - orient.h > 1e-6) {
      this.freeSpaces.push({
        x: space.x, y: space.y, z: nz,
        l: orient.l, w: orient.w, h: space.h - orient.h,
      });
    }

    this.mergeFreeSpaces();
    return true;
  }

  /** 获取所有可放置候选（含各空闲区） */
  findBestPlacement(item, orient, allowStack) {
    if (!allowStack && orient.h > PALLET_UNIT.h + 1e-9) return null;

    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.freeSpaces.length; i++) {
      const space = this.freeSpaces[i];
      if (!this.canFit(item, orient, space)) continue;
      const score = scorePlacement(this, orient, space);
      if (score < bestScore) {
        bestScore = score;
        best = { spaceIdx: i, orient, score };
      }
    }
    return best;
  }

  mergeFreeSpaces() {
    this.freeSpaces = this.freeSpaces.filter(s => s.l > 1e-6 && s.w > 1e-6 && s.h > 1e-6);
  }
}

/** 首选方向：最长边沿托盘长度 (x) 轴 */
function getLengthFirstOrient(item, allowRotate) {
  const orients = getOrientations(item.l, item.w, item.h, allowRotate);
  return orients.reduce((best, o) => (o.l > best.l ? o : best), orients[0]);
}

/** 沿长度方向并排追加（需时扩展托盘，避免长边竖放） */
function tryAppendAlongLength(pallets, item, allowRotate, allowStack) {
  if (!pallets.length) return false;

  const orient = getLengthFirstOrient(item, allowRotate);
  if (!allowStack && orient.h > PALLET_UNIT.h + 1e-9) return false;

  for (let pIdx = 0; pIdx < pallets.length; pIdx++) {
    const pallet = pallets[pIdx];
    const bounds = getPackageBounds(pallet);
    const endL = bounds.l + orient.l;
    const endW = Math.max(bounds.w, orient.w);
    const endH = Math.max(bounds.h, orient.h);

    const uL = Math.max(pallet.unitsL, Math.ceil(endL / PALLET_UNIT.l));
    const uW = Math.max(pallet.unitsW, Math.ceil(endW / PALLET_UNIT.w));
    const uH = Math.max(pallet.unitsH, Math.ceil(endH / PALLET_UNIT.h));

    const expanded = new PalletSpace(uL, uW, uH);
    expanded.placements = pallet.placements.map(p => ({ ...p }));
    expanded.placements.push({
      itemId: item.id,
      typeIndex: item.typeIndex,
      typeName: item.typeName,
      color: item.color,
      x: bounds.l,
      y: 0,
      z: 0,
      l: orient.l,
      w: orient.w,
      h: orient.h,
      weight: item.weight,
    });

    pallets[pIdx] = expanded;
    return true;
  }
  return false;
}

/** 是否把最长边竖放且导致超车辆限界 */
function isBadVerticalPlacement(orient, bounds) {
  const maxDim = Math.max(orient.l, orient.w, orient.h);
  if (orient.h < maxDim - 1e-6) return false;
  if (orient.h <= 1.0) return false;
  return !fitsInVehicle(bounds, VEHICLE_LIMITS.large);
}

/** 尝试将单个货物放入已有托盘（优先复用、优先叠加） */
function tryPlaceInExisting(pallets, item, allowRotate, allowStack) {
  const orientations = getOrientations(item.l, item.w, item.h, allowRotate);
  let bestPallet = null;
  let bestOrient = null;
  let bestScore = Infinity;

  for (const pallet of pallets) {
    for (const orient of orientations) {
      for (let i = 0; i < pallet.freeSpaces.length; i++) {
        const space = pallet.freeSpaces[i];
        if (!pallet.canFit(item, orient, space)) continue;
        const bounds = simulateBounds(pallet, orient, space);
        if (isBadVerticalPlacement(orient, bounds)) continue;
        const score = scorePlacement(pallet, orient, space);
        if (score < bestScore) {
          bestScore = score;
          bestPallet = pallet;
          bestOrient = orient;
        }
      }
    }
  }

  if (bestPallet && bestOrient) {
    return bestPallet.tryPlace(item, bestOrient, allowStack);
  }
  return false;
}

/** 托盘配置评分：少板数 > 少高度叠板 > 长边水平 > 车辆适配 */
function scorePalletConfig(uL, uW, uH, orient) {
  const boards = uL * uW * uH;
  const bounds = { l: PALLET_UNIT.l * uL, w: PALLET_UNIT.w * uW, h: PALLET_UNIT.h * uH };
  const longIsHeight = orient.h > Math.max(orient.l, orient.w) + 1e-6 && orient.h > PALLET_UNIT.l;
  return boards * 1e6 + uH * 1e4 + uW * 1e2 + uL
    + (longIsHeight ? 5e3 : 0)
    + vehicleFitScore(bounds) * 0.01;
}

/** 找最小能容纳该货物的托盘板组合 */
function findMinimalPalletSize(item, allowRotate, allowStack) {
  const orientations = getOrientations(item.l, item.w, item.h, allowRotate)
    .filter(o => allowStack || o.h <= PALLET_UNIT.h + 1e-9);
  if (!orientations.length) return null;

  let best = null;
  let bestScore = Infinity;

  for (let uL = 1; uL <= 6; uL++) {
    for (let uW = 1; uW <= 4; uW++) {
      for (let uH = 1; uH <= 4; uH++) {
        const pl = PALLET_UNIT.l * uL;
        const pw = PALLET_UNIT.w * uW;
        const ph = PALLET_UNIT.h * uH;
        for (const orient of orientations) {
          if (orient.l <= pl + 1e-9 && orient.w <= pw + 1e-9 && orient.h <= ph + 1e-9) {
            const itemBounds = { l: orient.l, w: orient.w, h: orient.h };
            const score = scorePalletConfig(uL, uW, uH, orient)
              + vehicleFitScore(itemBounds) * 0.1;
            if (score < bestScore) {
              bestScore = score;
              best = { unitsL: uL, unitsW: uW, unitsH: uH, boards: uL * uW * uH, orient };
            }
          }
        }
      }
    }
  }
  return best;
}

/** 计算容纳货物所需托盘板数（含与已有货物并排） */
function computeExpandedUnits(pallet, orient, allowStack) {
  const bounds = getPackageBounds(pallet);
  const endL = bounds.l + orient.l;
  const endW = Math.max(bounds.w, orient.w);
  const endH = allowStack ? Math.max(bounds.h, orient.h) : Math.max(bounds.h, orient.h);

  return {
    unitsL: Math.max(pallet.unitsL, Math.ceil(endL / PALLET_UNIT.l)),
    unitsW: Math.max(pallet.unitsW, Math.ceil(endW / PALLET_UNIT.w)),
    unitsH: Math.max(pallet.unitsH, Math.ceil(endH / PALLET_UNIT.h)),
  };
}

/** 尝试扩大已有托盘以容纳新货物 */
function tryExpandAndPlace(pallets, item, allowRotate, allowStack) {
  for (let pIdx = 0; pIdx < pallets.length; pIdx++) {
    const pallet = pallets[pIdx];
    const orientations = getOrientations(item.l, item.w, item.h, allowRotate);

    for (const orient of orientations) {
      if (!allowStack && orient.h > PALLET_UNIT.h + 1e-9) continue;
      if (pallet.findBestPlacement(item, orient, allowStack)) {
        return pallet.tryPlace(item, orient, allowStack);
      }

      const { unitsL: newUL, unitsW: newUW, unitsH: newUH } = computeExpandedUnits(pallet, orient, allowStack);
      if (newUL * newUW * newUH <= pallet.boardCount) continue;

      const expanded = new PalletSpace(newUL, newUW, newUH);
      const saved = pallet.placements.map(p => ({ ...p }));
      for (const p of saved) {
        expanded.tryPlace(
          { id: p.itemId, typeIndex: p.typeIndex, typeName: p.typeName, color: p.color, weight: p.weight, l: p.l, w: p.w, h: p.h },
          { l: p.l, w: p.w, h: p.h },
          allowStack
        );
      }
      if (expanded.tryPlace(item, orient, allowStack)) {
        pallets[pIdx] = expanded;
        return true;
      }
    }
  }
  return false;
}

/** 估算所需托盘板组合尺寸 */
function estimateCompoundSize(items, allowRotate) {
  if (items.length === 0) return { unitsL: 1, unitsW: 1, unitsH: 1 };

  let maxL = 0, maxW = 0, maxH = 0, totalVol = 0;

  for (const item of items) {
    const orients = getOrientations(item.l, item.w, item.h, allowRotate);
    const minFootprint = orients.reduce((best, o) => {
      const fp = o.l * o.w;
      return fp < best ? fp : best;
    }, Infinity);
    const minH = orients.reduce((best, o) => o.h < best ? o.h : best, Infinity);

    maxL = Math.max(maxL, ...orients.map(o => o.l));
    maxW = Math.max(maxW, ...orients.map(o => o.w));
    maxH = Math.max(maxH, ...orients.map(o => o.h));
    totalVol += item.l * item.w * item.h;
  }

  const unitsL = Math.max(1, Math.ceil(maxL / PALLET_UNIT.l));
  const unitsW = Math.max(1, Math.ceil(maxW / PALLET_UNIT.w));
  const unitsH = Math.max(1, Math.ceil(maxH / PALLET_UNIT.h));

  const volUnitsL = Math.max(1, Math.ceil(Math.cbrt(totalVol / (PALLET_UNIT.l * PALLET_UNIT.w * PALLET_UNIT.h))));

  return {
    unitsL: Math.max(unitsL, Math.min(volUnitsL, 3)),
    unitsW: Math.max(unitsW, 1),
    unitsH: Math.max(unitsH, 1),
  };
}

/** 创建新托盘并放入货物 */
function createPalletWithItem(item, allowRotate, allowStack) {
  const minimal = findMinimalPalletSize(item, allowRotate, allowStack);
  if (!minimal) {
    const hint = estimateCompoundSize([item], allowRotate);
    const pallet = new PalletSpace(
      Math.max(hint.unitsL, Math.ceil(item.l / PALLET_UNIT.l)),
      Math.max(hint.unitsW, Math.ceil(item.w / PALLET_UNIT.w)),
      Math.max(hint.unitsH, Math.ceil(item.h / PALLET_UNIT.h))
    );
    const orient = getOrientations(item.l, item.w, item.h, allowRotate)[0];
    pallet.tryPlace(item, orient, allowStack);
    return pallet;
  }

  const pallet = new PalletSpace(minimal.unitsL, minimal.unitsW, minimal.unitsH);
  pallet.tryPlace(item, minimal.orient, allowStack);
  return pallet;
}

/** 从原始货物列表还原装载组内的件 */
function extractItemsFromPalletWithOrig(pallet, allItems) {
  const ids = new Set(pallet.placements.map(p => p.itemId));
  return allItems.filter(i => ids.has(i.id));
}

function permuteItems(items, maxPerms = 24) {
  if (items.length <= 1) return [items];
  if (items.length === 2) return [items, [items[1], items[0]]];
  const results = [];
  const arr = [...items];
  function permute(start) {
    if (results.length >= maxPerms) return;
    if (start >= arr.length - 1) {
      results.push([...arr]);
      return;
    }
    for (let i = start; i < arr.length; i++) {
      [arr[start], arr[i]] = [arr[i], arr[start]];
      permute(start + 1);
      if (results.length >= maxPerms) return;
    }
  }
  permute(0);
  return results.length ? results : [items];
}

function packItemSequence(items, allowRotate, allowStack) {
  const pallets = [];
  for (const item of items) {
    if (tryAppendAlongLength(pallets, item, allowRotate, allowStack)) continue;
    if (tryExpandAndPlace(pallets, item, allowRotate, allowStack)) continue;
    if (tryPlaceInExisting(pallets, item, allowRotate, allowStack)) continue;
    pallets.push(createPalletWithItem(item, allowRotate, allowStack));
  }
  return pallets;
}

/** 按给定顺序装箱到单个托盘 */
function packItemsInOrder(items, allowRotate, allowStack) {
  const pallets = packItemSequence(items, allowRotate, allowStack);
  return pallets.length === 1 ? pallets[0] : null;
}

/** 对超限装载组尝试重新排列以适配车辆 */
function optimizePalletForVehicle(pallet, allItems, options) {
  const { allowRotate, allowStack } = options;
  const items = extractItemsFromPalletWithOrig(pallet, allItems);
  if (items.length === 0) return pallet;

  const currentBounds = getPackageBounds(pallet);
  const currentScore = vehicleFitScore(currentBounds) + pallet.boardCount * 1000;

  let best = pallet;
  let bestScore = currentScore;

  for (const order of permuteItems(items)) {
    const candidate = packItemsInOrder(order, allowRotate, allowStack);
    if (!candidate || candidate.placements.length !== items.length) continue;
    const bounds = getPackageBounds(candidate);
    const score = vehicleFitScore(bounds) + candidate.boardCount * 1000;
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  return best;
}

/** 主装箱算法 */
function packCargo(cargoTypes, options = {}) {
  const { allowRotate = true, allowStack = true } = options;

  cargoTypes.forEach((t, i) => {
    t.color = t.color || CARGO_COLORS[i % CARGO_COLORS.length];
  });

  const items = expandItems(cargoTypes);

  items.sort((a, b) => {
    const maxA = Math.max(a.l, a.w, a.h);
    const maxB = Math.max(b.l, b.w, b.h);
    if (maxB !== maxA) return maxB - maxA;
    const volB = b.l * b.w * b.h;
    const volA = a.l * a.w * a.h;
    if (volB !== volA) return volB - volA;
    return b.l * b.w - a.l * a.w;
  });

  const pallets = [];
  const unplaced = [];

  for (const item of items) {
    if (tryAppendAlongLength(pallets, item, allowRotate, allowStack)) continue;
    if (tryExpandAndPlace(pallets, item, allowRotate, allowStack)) continue;
    if (tryPlaceInExisting(pallets, item, allowRotate, allowStack)) continue;

    const pallet = createPalletWithItem(item, allowRotate, allowStack);
    pallets.push(pallet);

    if (!pallet.placements.some(p => p.itemId === item.id)) {
      pallets.pop();
      unplaced.push(item);
    }
  }

  for (let i = 0; i < pallets.length; i++) {
    const bounds = getPackageBounds(pallets[i]);
    if (!fitsInVehicle(bounds, VEHICLE_LIMITS.large)) {
      pallets[i] = optimizePalletForVehicle(pallets[i], items, { allowRotate, allowStack });
    } else if (!fitsInVehicle(bounds, VEHICLE_LIMITS.small)) {
      const optimized = optimizePalletForVehicle(pallets[i], items, { allowRotate, allowStack });
      if (vehicleFitScore(getPackageBounds(optimized)) < vehicleFitScore(bounds)) {
        pallets[i] = optimized;
      }
    }
  }

  const totalBoards = pallets.reduce((s, p) => s + p.boardCount, 0);
  const totalUsedVol = pallets.reduce((s, p) => s + p.usedVolume, 0);
  const totalPalletVol = pallets.reduce((s, p) => s + p.totalVolume, 0);
  const totalWeight = items.reduce((s, i) => s + i.weight, 0);

  return {
    pallets,
    unplaced,
    vehicle: classifyByVehicle(pallets),
    stats: {
      palletCount: pallets.length,
      totalBoards,
      totalItems: items.length,
      placedItems: items.length - unplaced.length,
      totalCargoVolume: items.reduce((s, i) => s + i.l * i.w * i.h, 0),
      totalUsedVolume: totalUsedVol,
      totalPalletVolume: totalPalletVol,
      volumeUtilization: totalPalletVol > 0 ? totalUsedVol / totalPalletVol : 0,
      totalWeight,
    },
  };
}

/** 格式化尺寸显示 */
function fmtDim(l, w, h) {
  const f = (v) => {
    if (v >= 1) return v.toFixed(2);
    if (v >= 0.01) return v.toFixed(3);
    return v.toFixed(4);
  };
  return `${f(l)} × ${f(w)} × ${f(h)} m`;
}

/** 格式化托盘组合描述 */
function describeCompound(pallet) {
  const { unitsL, unitsW, unitsH, l, w, h } = pallet;
  const parts = [];
  if (unitsL > 1) parts.push(`长 ${unitsL} 板`);
  if (unitsW > 1) parts.push(`宽 ${unitsW} 板`);
  if (unitsH > 1) parts.push(`高 ${unitsH} 板`);
  const compound = parts.length > 0 ? parts.join(' + ') : '标准单板';
  return {
    compound,
    size: fmtDim(l, w, h),
    boards: pallet.boardCount,
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    packCargo, PALLET_UNIT, VEHICLE_LIMITS, getOrientations, fmtDim, describeCompound,
    getPackageBounds, fitsInVehicle, classifyByVehicle, CARGO_COLORS,
  };
}
