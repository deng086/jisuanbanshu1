/**
 * 智能货物信息解析器
 * 支持大段自由文本、表格、列表等任意格式粘贴
 */

const QTY_LABELS = /(?:数量|件数|个数|qty|quantity|pcs?)\s*[:：]?\s*(\d+(?:\.\d+)?)/i;
const QTY_SUFFIX = /(\d+(?:\.\d+)?)\s*(?:件|个|pcs?|箱|台|套|只|组|批|包|盒|托)\b/i;
const QTY_CN = /([一二两三四五六七八九十百千\d]+)\s*(?:件|个|箱|台|套|只|组|批|包|盒|托)/;
const L_LABELS = /(?:长(?:度)?|length|L)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|毫米|厘米|米)?/i;
const W_LABELS = /(?:宽(?:度)?|width|W)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|毫米|厘米|米)?/i;
const H_LABELS = /(?:高(?:度)?|厚(?:度)?|height|H|depth|D)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|毫米|厘米|米)?/i;
const WEIGHT_LABELS = /(?:单件)?(?:重量|重|weight|wgt|毛重)\s*[:：]?\s*(?:大约|大概|约)?\s*(\d+(?:\.\d+)?)\s*(kg|g|t|千克|公斤|克|吨)?/i;
const TOTAL_WEIGHT_LABELS = /(?:总重|总重量|total\s*weight)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(kg|g|t|千克|公斤|克|吨)?/i;
const WEIGHT_SUFFIX = /(\d+(?:\.\d+)?)\s*(kg|kgs|千克|公斤)\b/i;
const VOLUME_LABELS = /(?:体积|volume|cbm)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(m³|m3|cbm|立方米|方|cm³|cm3|升|l)?/i;
const VOLUME_SUFFIX = /(\d+(?:\.\d+)?)\s*(m³|m3|cbm|立方米|方)\b/i;
const DIM_UNIT = '(?:mm|cm|m|毫米|厘米|米)';
const DIM_UNIT_CAP = 'mm|cm|毫米|厘米|米|m';
const DIM_SEP = '[×xX*＊]';
const DIM_NUM = '(\\d+(?:\\.\\d+)?)';
const DIM_PATTERN_ONCE = new RegExp(
  `${DIM_NUM}\\s*(${DIM_UNIT_CAP})?\\s*${DIM_SEP}\\s*${DIM_NUM}\\s*(${DIM_UNIT_CAP})?\\s*${DIM_SEP}\\s*${DIM_NUM}\\s*(${DIM_UNIT_CAP})?`
);
const DIM_PATTERN = new RegExp(DIM_PATTERN_ONCE.source, 'g');
const DIM_GLUE_UNIT = /(\d+(?:\.\d+)?)\s*[×xX*＊]\s*(\d+(?:\.\d+)?)\s*[×xX*＊]\s*(\d+(?:\.\d+)?)\s*(MM|mm|CM|cm|M|m)\b/gi;
const TABLE_SKIP_LINE = /^(?:total|totals?|合计|总计|小计|sub\s*total|grand\s*total|amount|\d+\s*[xX×]\s*\d+\s*['']?\s*H?[Qq]?|container|seal|hs\s*code|description|quantity|item\s*no|porcelain|goods|packing\s*list|packing\s*no|marks|唛头|毛重|净重|体积|序号|编号)/i;
const VOL_TOKEN_RE = /^(\d+(?:\.\d+)?)\s*(?:CBM|M3|M³|立方|方)$/i;
const SUMMARY_LINE = /^共\s*\d+\s*件|总体积|总重量|合计|总计|^\d+\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?\s*CBM/i;
const PALLET_ONLY_LINE = /^\d+\s*个?\s*托盘\s*$/i;
const VOLUME_CN = /(\d+(?:\.\d+)?)\s*(?:个?\s*)?(?:立方(?:米|m³|m3)?|方)/i;
const HEADER_PATTERN = /^[\s#]*(?:序号|编号|#|货物|品名|名称|数量|件数|长|宽|高|尺寸|重量|体积|qty|length|width|height|weight|volume|size)/i;
const LIST_ITEM = /^\s*(?:\d+[\.\)、．]\s*|[\-\*•·●○▪▫]\s*|[(（]\d+[)）]\s*)/;

const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  十一: 11, 十二: 12, 十三: 13, 十四: 14, 十五: 15, 十六: 16, 十七: 17, 十八: 18, 十九: 19, 二十: 20,
  三十: 30, 四十: 40, 五十: 50, 六十: 60, 七十: 70, 八十: 80, 九十: 90, 百: 100 };

function normalizeUnit(u) {
  if (!u) return null;
  const s = u.toLowerCase();
  if (s === 'mm' || s === '毫米') return 'mm';
  if (s === 'cm' || s === '厘米') return 'cm';
  if (s === 'm' || s === '米') return 'm';
  if (s === 'kg' || s === '千克' || s === '公斤' || s === 'kgs') return 'kg';
  if (s === 'g' || s === '克') return 'g';
  if (s === 't' || s === '吨') return 't';
  if (s === 'm³' || s === 'm3' || s === 'cbm' || s === '立方米' || s === '方') return 'm3';
  if (s === 'cm³' || s === 'cm3') return 'cm3';
  if (s === '升' || s === 'l') return 'l';
  return null;
}

function toMeters(val, unit) {
  switch (unit) {
    case 'mm': return val / 1000;
    case 'cm': return val / 100;
    default: return val;
  }
}

function toKg(val, unit) {
  switch (unit) {
    case 'g': return val / 1000;
    case 't': return val * 1000;
    default: return val;
  }
}

function toM3(val, unit) {
  switch (unit) {
    case 'cm3': return val / 1e6;
    case 'l': return val / 1000;
    default: return val;
  }
}

function parseChineseNumber(str) {
  if (!str) return null;
  if (/^\d+$/.test(str)) return parseInt(str, 10);
  if (CN_NUM[str] != null) return CN_NUM[str];
  let total = 0, current = 0;
  for (const ch of str) {
    if (ch === '十') {
      current = current || 1;
      total += current * 10;
      current = 0;
    } else if (CN_NUM[ch] != null) {
      if (CN_NUM[ch] >= 10) { total += CN_NUM[ch]; current = 0; }
      else current = CN_NUM[ch];
    }
  }
  return total + current || null;
}

function inferDimUnit(values, globalUnit, lineText = '') {
  if (globalUnit && globalUnit !== 'auto') return globalUnit;
  if (lineText && /米/.test(lineText) && Math.max(...values) <= 20) return 'm';
  const max = Math.max(...values);
  if (max > 50) return 'mm';
  if (max > 5) return 'cm';
  return 'm';
}

function isValidDimMatchStart(text, index) {
  if (index <= 0) return true;
  const prev = text[index - 1];
  return prev !== '.' && !/\d/.test(prev);
}

/** 提取尺寸匹配，避免从小数中间误匹配（如 1.47 → 47） */
function matchDimensionOnce(text) {
  if (!text) return null;
  const re = new RegExp(DIM_PATTERN_ONCE.source, 'g');
  let m;
  while ((m = re.exec(text)) !== null) {
    if (isValidDimMatchStart(text, m.index)) return m;
  }
  return null;
}

function findAllDimensionMatches(text) {
  const results = [];
  const re = new RegExp(DIM_PATTERN_ONCE.source, 'g');
  let m;
  while ((m = re.exec(text)) !== null) {
    if (!isValidDimMatchStart(text, m.index)) continue;
    results.push(m);
    re.lastIndex = m.index + m[0].length;
  }
  return results;
}

function nearlyEqualProduct(a, b, c, rel = 0.025) {
  const product = a * b;
  return Math.abs(product - c) <= Math.max(0.6, Math.abs(c) * rel);
}

function preprocessLineForParse(line) {
  return line
    .replace(DIM_GLUE_UNIT, (_, a, b, c, u) => `${a}*${b}*${c} ${u}`)
    .replace(/(\d+(?:\.\d+)?)(MM|mm|CM|cm)\b/g, '$1 $2')
    .replace(/(\d+(?:\.\d+)?)(CBM|M3|M³)\b/gi, '$1 $2');
}

function looksLikeDimTriple(a, b, c) {
  if (a <= 0 || b <= 0 || c <= 0) return false;
  if (looksLikeQty(a) && nearlyEqualProduct(a, b, c)) return false;
  const hasDecimal = [a, b, c].some(n => !Number.isInteger(n));
  const max = Math.max(a, b, c);
  const min = Math.min(a, b, c);
  if (max > 20000) return false;
  if (hasDecimal && max > 10) return false;
  if (max >= 30 && max <= 10000) return true;
  if (max <= 500 && min >= 0.5) return true;
  if (max <= 10) return true;
  return max / min <= 150;
}

function tokenizeTableLine(line) {
  return line.trim().split(/[\s\t|,，;；|｜]+/).filter(Boolean);
}

function rejoinBrokenDimensionTokens(tokens) {
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^\d+(?:\.\d+)?(?:\s*(?:mm|cm|m|MM|CM|M))?[\*×xX＊]\d+/i.test(t)) {
      out.push({ type: 'dim', raw: t });
      i += 1;
      continue;
    }
    if (i + 2 < tokens.length) {
      const a = parseFloat(tokens[i]);
      const b = parseFloat(tokens[i + 1]);
      const c = parseFloat(tokens[i + 2]);
      if (!Number.isNaN(a) && !Number.isNaN(b) && !Number.isNaN(c) && looksLikeDimTriple(a, b, c)) {
        const next = tokens[i + 3];
        const prev = out[out.length - 1];
        const prevIsNum = prev?.type === 'num' && looksLikeQty(prev.value);
        if (!prevIsNum || (prevIsNum && nearlyEqualProduct(prev.value, a, b))) {
          out.push({ type: 'dim', raw: `${a}*${b}*${c}`, values: [a, b, c] });
          i += 3;
          continue;
        }
      }
    }
    const volM = t.match(VOL_TOKEN_RE);
    if (volM) {
      out.push({ type: 'volume', value: parseFloat(volM[1]) });
      i += 1;
      continue;
    }
    const num = parseFloat(t.replace(/[^\d.+-]/g, ''));
    if (!Number.isNaN(num) && /^[\d.+-]+$/.test(t.replace(/,/g, ''))) {
      out.push({ type: 'num', value: num, raw: t });
    } else if (/^[A-Za-z0-9][A-Za-z0-9._-]{2,}$/.test(t) && /\d/.test(t) && !/[xX×*]/.test(t)) {
      out.push({ type: 'code', raw: t });
    } else if (/^[A-Za-z\u4e00-\u9fff]{2,}$/.test(t)) {
      out.push({ type: 'text', raw: t });
    } else {
      out.push({ type: 'other', raw: t });
    }
    i += 1;
  }
  return out;
}

function inferQtyWeightFromNums(nums) {
  if (!nums.length) return {};

  for (let i = 0; i <= nums.length - 3; i++) {
    const a = nums[i];
    const b = nums[i + 1];
    const c = nums[i + 2];
    if (looksLikeQty(a) && nearlyEqualProduct(a, b, c)) {
      return {
        qty: Math.round(a),
        weight: b,
        totalWeight: c,
      };
    }
  }

  const intCounts = {};
  nums.filter(n => looksLikeQty(n) && n <= 9999 && Number.isInteger(n)).forEach(n => {
    intCounts[n] = (intCounts[n] || 0) + 1;
  });
  const repeated = Object.entries(intCounts)
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]));
  let qty = repeated.length ? parseInt(repeated[0][0], 10) : null;

  if (qty == null) {
    const smallInts = nums.filter(n => looksLikeQty(n) && Number.isInteger(n) && n <= 500);
    if (smallInts.length) qty = smallInts[0];
  }

  const weightCandidates = nums.filter(n => n >= 15 && n <= 100000);
  let totalWeight = null;
  if (weightCandidates.length) {
    const heavy = weightCandidates.filter(n => n >= 50);
    totalWeight = heavy.length ? Math.max(...heavy) : Math.max(...weightCandidates);
  }

  const areaLike = nums.filter(n => n > 0 && n < 200 && !Number.isInteger(n) && String(n).includes('.'));
  if (totalWeight && areaLike.includes(totalWeight)) {
    const alt = weightCandidates.filter(n => !areaLike.includes(n));
    totalWeight = alt.length ? Math.max(...alt) : totalWeight;
  }

  return {
    qty,
    totalWeight,
    weight: qty && totalWeight ? totalWeight / qty : null,
  };
}

function tryParseInferredTableRow(line, globalUnit) {
  const trimmed = preprocessLineForParse(line.trim());
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (TABLE_SKIP_LINE.test(trimmed) && !DIM_PATTERN_ONCE.test(trimmed)) return null;
  if (isSummaryLine(line) || isPalletOnlyLine(line)) return null;

  const dimMatch = matchDimensionOnce(trimmed);
  const tokens = rejoinBrokenDimensionTokens(tokenizeTableLine(trimmed));
  const dimToken = tokens.find(t => t.type === 'dim');
  const nums = tokens.filter(t => t.type === 'num').map(t => t.value);
  const codeToken = tokens.find(t => t.type === 'code');

  if (!dimMatch && !dimToken) {
    if (nums.length < 4) return null;
  }

  let l = null;
  let w = null;
  let h = null;

  if (dimMatch) {
    const dims = parseDimMatch(dimMatch, globalUnit, trimmed);
    l = dims.l; w = dims.w; h = dims.h;
  } else if (dimToken?.values) {
    const unit = globalUnit !== 'auto' ? globalUnit : inferDimUnit(dimToken.values, globalUnit, trimmed);
    l = toMeters(dimToken.values[0], unit);
    w = toMeters(dimToken.values[1], unit);
    h = toMeters(dimToken.values[2], unit);
  } else if (dimToken?.raw) {
    const m = matchDimensionOnce(preprocessLineForParse(dimToken.raw));
    if (m) {
      const dims = parseDimMatch(m, globalUnit, trimmed);
      l = dims.l; w = dims.w; h = dims.h;
    }
  }

  if (l == null || w == null || h == null) return null;

  const dimNums = dimMatch
    ? [parseFloat(dimMatch[1]), parseFloat(dimMatch[3]), parseFloat(dimMatch[5])]
    : (dimToken?.values || []);
  const remainingNums = nums.filter(n => !dimNums.some(d => Math.abs(d - n) < 0.001));

  const inferred = inferQtyWeightFromNums(remainingNums);
  const volToken = tokens.find(t => t.type === 'volume');

  return {
    qty: inferred.qty,
    l, w, h,
    weight: inferred.weight,
    totalWeight: inferred.totalWeight,
    volume: volToken?.value ?? null,
    name: codeToken?.raw?.slice(0, 16) || extractNameFromContext(trimmed),
    source: line,
  };
}

/** OCR 文本清洗，修正常见识别错误 */
function normalizeOcrText(text) {
  if (!text) return '';
  return text
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/(\d)[Oo](?=\d)/g, '$10')
    .replace(/(?<=[\s|^])[Oo](?=\d)/g, '0')
    .replace(/(\d)[lI](?=\d)/g, '$11')
    .replace(/(\d+(?:\.\d+)?)\s*(MM|CM|KGS|KG|CBM|M3|M²|SQMS?)\b/gi, (_, n, u) => `${n} ${u}`)
    .replace(/(\d+(?:\.\d+)?)\s*[×xX*＊]\s*(\d+(?:\.\d+)?)\s*[×xX*＊]\s*(\d+(?:\.\d+)?)/g, '$1*$2*$3')
    .replace(/[×xX＊]/g, '*')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isSummaryLine(line) {
  const t = line.trim();
  if (SUMMARY_LINE.test(t) && !DIM_PATTERN_ONCE.test(t)) return true;
  if (/总体积.*总重量|总重量.*总体积/.test(t)) return true;
  return false;
}

function isPalletOnlyLine(line) {
  const t = line.trim();
  if (PALLET_ONLY_LINE.test(t)) return true;
  if (/^\d+\s*个?\s*托盘\s*$/.test(t) && !DIM_PATTERN_ONCE.test(t)) return true;
  return false;
}

function isHeaderLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return trimmed.startsWith('#');
  const numCount = (trimmed.match(/\d+(?:\.\d+)?/g) || []).length;
  if (numCount >= 3) return false;
  return HEADER_PATTERN.test(trimmed) && numCount <= 1;
}

function extractNameFromContext(text) {
  const cleaned = text
    .replace(DIM_PATTERN_ONCE, ' ')
    .replace(/(?:数量|件数|重量|体积|尺寸|规格|外箱|包装|单件|每个|每箱)[：:].*$/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:mm|cm|m|kg|m³|件|个|箱|台|套)/gi, ' ')
    .replace(/[，,;；。！？\(\)（）\[\]【】]/g, ' ')
    .trim();

  const parts = cleaned.split(/\s+/).filter(Boolean);
  const nameParts = [];
  for (const p of parts) {
    if (/^[\d.]+$/.test(p)) continue;
    if (/^(的|和|与|及|约|各|共|有|是|为|每|单|总|大约|左右|大概)$/.test(p)) continue;
    if (p.length > 20) continue;
    nameParts.push(p);
    if (nameParts.join('').length >= 12) break;
  }
  const name = nameParts.slice(0, 4).join('');
  return name.length >= 2 ? name.slice(0, 16) : null;
}

function extractQtyFromContext(text) {
  let m = text.match(QTY_LABELS) || text.match(QTY_SUFFIX);
  if (m) return parseFloat(m[1]);

  m = text.match(QTY_CN);
  if (m) {
    const n = parseChineseNumber(m[1]);
    if (n) return n;
  }

  m = text.match(/(?:共|总计|合计|一共|需要发|要发|发货)\s*(\d+)\s*(?:件|个|箱|台|套|批)?/);
  if (m) return parseFloat(m[1]);

  m = text.match(/^(\d+)\s+(?=\d+(?:\.\d+)?\s*[×xX*＊]|[\d.]+\s+[\d.]+\s+[\d.])/);
  if (m) return parseFloat(m[1]);

  return null;
}

function extractWeightFromContext(text) {
  const totalW = text.match(TOTAL_WEIGHT_LABELS);
  if (totalW) {
    return { total: toKg(parseFloat(totalW[1]), normalizeUnit(totalW[2]) || 'kg') };
  }
  const wMatch = text.match(WEIGHT_LABELS) || text.match(WEIGHT_SUFFIX);
  if (wMatch) {
    return { unit: toKg(parseFloat(wMatch[1]), normalizeUnit(wMatch[2]) || 'kg') };
  }
  return null;
}

function extractVolumeFromContext(text) {
  const volMatch = text.match(VOLUME_LABELS) || text.match(VOLUME_SUFFIX) || text.match(VOLUME_CN);
  if (volMatch) {
    return toM3(parseFloat(volMatch[1]), normalizeUnit(volMatch[2]) || 'm3');
  }
  return null;
}

function parseDimMatch(m, globalUnit, lineText = '') {
  const l = parseFloat(m[1]);
  const w = parseFloat(m[3]);
  const h = parseFloat(m[5]);
  const u = normalizeUnit(m[2]) || normalizeUnit(m[4]) || normalizeUnit(m[6])
    || inferDimUnit([l, w, h], globalUnit, lineText);
  return { l: toMeters(l, u), w: toMeters(w, u), h: toMeters(h, u) };
}

function extractLabeled(line) {
  const result = {};
  const qtyMatch = line.match(QTY_LABELS) || line.match(QTY_SUFFIX);
  if (qtyMatch) result.qty = parseFloat(qtyMatch[1]);

  const cnQty = line.match(QTY_CN);
  if (cnQty && !result.qty) {
    const n = parseChineseNumber(cnQty[1]);
    if (n) result.qty = n;
  }

  for (const [key, re] of [['l', L_LABELS], ['w', W_LABELS], ['h', H_LABELS]]) {
    const m = line.match(re);
    if (m) {
      result[key] = parseFloat(m[1]);
      result[`${key}Unit`] = normalizeUnit(m[2]);
    }
  }

  const wInfo = extractWeightFromContext(line);
  if (wInfo?.total) result.totalWeight = wInfo.total;
  else if (wInfo?.unit) result.weight = wInfo.unit;

  const volMatch = line.match(VOLUME_LABELS) || line.match(VOLUME_SUFFIX);
  if (volMatch) {
    result.volume = toM3(parseFloat(volMatch[1]), normalizeUnit(volMatch[2]) || 'm3');
  }

  const dimMatch = matchDimensionOnce(line);
  if (dimMatch) {
    result.l = parseFloat(dimMatch[1]);
    result.w = parseFloat(dimMatch[3]);
    result.h = parseFloat(dimMatch[5]);
    const u = normalizeUnit(dimMatch[2]) || normalizeUnit(dimMatch[4]) || normalizeUnit(dimMatch[6]);
    if (u && ['mm', 'cm', 'm'].includes(u)) result.dimUnit = u;
    else if (/米/.test(line)) result.dimUnit = 'm';
  }

  return result;
}

function extractNumberTokens(line) {
  const tokens = [];
  const re = /(\d+(?:\.\d+)?)\s*(mm|cm|m|kg|g|t|千克|公斤|克|吨|m³|m3|cbm|立方米|方|cm³|cm3|升|l|毫米|厘米|米)?/gi;
  let m;
  while ((m = re.exec(line)) !== null) {
    tokens.push({ val: parseFloat(m[1]), unit: normalizeUnit(m[2]), index: m.index });
  }
  return tokens;
}

function stripKnownLabels(line) {
  return line
    .replace(/(?:数量|件数|个数|单件|总重|总重量|重量|重|体积|长(?:度)?|宽(?:度)?|高(?:度)?|厚(?:度)?|length|width|height|weight|volume|qty|quantity|pcs?)\s*[:：]?\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|kg|g|t|m³|m3|cbm|立方米|方|千克|公斤|克|吨|毫米|厘米|米|升|l)?/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:mm|cm|m|毫米|厘米|米)?\s*[×xX*＊]\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|毫米|厘米|米)?\s*[×xX*＊]\s*\d+(?:\.\d+)?\s*(?:mm|cm|m|毫米|厘米|米)?/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:kg|kgs|千克|公斤|克|吨)\b/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:m³|m3|cbm|立方米|方)\b/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:件|个|pcs?|箱|台|套|只|组|批|包|盒|托)\b/gi, ' ');
}

function looksLikeQty(n) {
  return Number.isInteger(n) && n >= 1 && n <= 9999;
}

function looksLikeDim(n) {
  return n > 0 && n <= 10000;
}

function inferFromBareNumbers(numbers, globalUnit, hasDims) {
  const plainNums = numbers.filter(n => !n.unit).map(n => n.val);
  const weightTokens = numbers.filter(n => n.unit === 'kg' || n.unit === 'g' || n.unit === 't');
  const volumeTokens = numbers.filter(n => n.unit === 'm3' || n.unit === 'cm3' || n.unit === 'l');
  const dimUnitTokens = numbers.filter(n => n.unit === 'mm' || n.unit === 'cm' || n.unit === 'm');

  let qty = null, l, w, h, weight = null, volume = null;

  if (weightTokens.length) weight = toKg(weightTokens[0].val, weightTokens[0].unit);
  if (volumeTokens.length) volume = toM3(volumeTokens[0].val, volumeTokens[0].unit);

  if (hasDims && plainNums.length >= 1) {
    const intCandidates = plainNums.filter(n => looksLikeQty(n));
    if (intCandidates.length === 1) qty = intCandidates[0];
    else if (intCandidates.length > 1) qty = Math.min(...intCandidates);
  }

  if (dimUnitTokens.length >= 3) {
    const u = dimUnitTokens[0].unit;
    l = toMeters(dimUnitTokens[0].val, u);
    w = toMeters(dimUnitTokens[1].val, u);
    h = toMeters(dimUnitTokens[2].val, u);
  }

  if (!hasDims && l == null && plainNums.length > 0) {
    if (plainNums.length === 1) {
      if (volume == null && !Number.isInteger(plainNums[0]) && plainNums[0] < 100) volume = plainNums[0];
      else if (looksLikeQty(plainNums[0])) qty = plainNums[0];
    } else if (plainNums.length === 2) {
      const intVal = plainNums.find(n => looksLikeQty(n));
      const decVal = plainNums.find(n => !Number.isInteger(n) && n < 100);
      if (intVal && decVal == null && volume == null) qty = intVal;
      else if (decVal && volume == null) volume = decVal;
      else if (intVal) qty = intVal;
    } else if (plainNums.length === 3) {
      const unit = globalUnit !== 'auto' ? globalUnit : inferDimUnit(plainNums, globalUnit);
      l = toMeters(plainNums[0], unit);
      w = toMeters(plainNums[1], unit);
      h = toMeters(plainNums[2], unit);
    } else if (plainNums.length === 4) {
      const [a, b, c, d] = plainNums;
      const firstIsQty = looksLikeQty(a) && (a < Math.min(b, c, d) || (b <= 10 && c <= 10 && d <= 10));
      if (firstIsQty && [b, c, d].every(looksLikeDim)) {
        qty = a;
        const unit = globalUnit !== 'auto' ? globalUnit : inferDimUnit([b, c, d], globalUnit);
        l = toMeters(b, unit); w = toMeters(c, unit); h = toMeters(d, unit);
      } else if ([a, b, c].every(looksLikeDim)) {
        const unit = globalUnit !== 'auto' ? globalUnit : inferDimUnit([a, b, c], globalUnit);
        l = toMeters(a, unit); w = toMeters(b, unit); h = toMeters(c, unit);
        if (weight == null) weight = d;
      }
    } else if (plainNums.length >= 5) {
      qty = plainNums[0];
      const unit = globalUnit !== 'auto' ? globalUnit : inferDimUnit(plainNums.slice(1, 4), globalUnit);
      l = toMeters(plainNums[1], unit); w = toMeters(plainNums[2], unit); h = toMeters(plainNums[3], unit);
      if (weight == null) weight = plainNums[4];
    }
  }

  return { qty, l, w, h, weight, volume };
}

function volumeToCubeDims(volumeM3) {
  const side = Math.cbrt(volumeM3);
  return { l: side, w: side, h: side };
}

function finalizeItem(fields, index) {
  let { qty, l, w, h, weight, volume, totalWeight, name, source } = fields;

  if (totalWeight != null) {
    const q = qty || 1;
    weight = totalWeight / q;
  }

  if ((l == null || w == null || h == null) && volume != null && volume > 0) {
    const cube = volumeToCubeDims(volume);
    l = l ?? cube.l; w = w ?? cube.w; h = h ?? cube.h;
  }

  if (qty == null || qty <= 0) qty = 1;
  qty = Math.max(1, Math.round(qty));

  if (l == null || w == null || h == null || l <= 0 || w <= 0 || h <= 0) {
    return { error: `未能识别有效尺寸: ${(source || '').trim().slice(0, 60)}...` };
  }

  return {
    name: name || `货物${index + 1}`,
    qty, l, w, h,
    weight: weight && weight > 0 ? weight : 0,
    inputVolume: volume || null,
    source: source || '',
  };
}

function parseSingleRecord(raw, globalUnit, index) {
  const line = raw.trim().replace(/[，,;；|｜\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!line || line.startsWith('#')) return null;
  if (isSummaryLine(line) || isPalletOnlyLine(line)) return null;

  const tableInfer = tryParseInferredTableRow(line, globalUnit);
  if (tableInfer) {
    const item = finalizeItem({ ...tableInfer, volume: null, source: raw }, index);
    if (!item.error) return item;
  }

  const labeled = extractLabeled(line);
  let qty = labeled.qty ?? extractQtyFromContext(line) ?? null;
  let l = labeled.l ?? null, w = labeled.w ?? null, h = labeled.h ?? null;
  let weight = labeled.weight ?? null, volume = labeled.volume ?? null;
  let totalWeight = labeled.totalWeight ?? null;
  const name = extractNameFromContext(line.replace(LIST_ITEM, ''));

  const hasDimsFromLabels = l != null && w != null && h != null;
  const dimUnit = labeled.dimUnit || (globalUnit !== 'auto' ? globalUnit : null);

  if (hasDimsFromLabels) {
    const u = dimUnit || inferDimUnit([l, w, h], globalUnit, line);
    l = toMeters(l, labeled.lUnit || u);
    w = toMeters(w, labeled.wUnit || u);
    h = toMeters(h, labeled.hUnit || u);
  }

  const remaining = stripKnownLabels(line);
  const inferred = inferFromBareNumbers(extractNumberTokens(remaining), globalUnit, hasDimsFromLabels);

  if (qty == null) qty = inferred.qty;
  if (l == null) l = inferred.l;
  if (w == null) w = inferred.w;
  if (h == null) h = inferred.h;
  if (weight == null) weight = inferred.weight;
  // 仅有总体积、无尺寸的行不当作货物
  if (volume == null && !hasDimsFromLabels) volume = extractVolumeFromContext(line);
  if (!hasDimsFromLabels && l == null && volume != null) return null;

  return finalizeItem({ qty, l, w, h, weight, volume: null, totalWeight, name, source: raw }, index);
}

function getLineContext(text, start, end) {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = text.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = text.length;
  return text.slice(lineStart, lineEnd).trim();
}

function splitIntoSegments(text) {
  const normalized = text.replace(/\r\n/g, '\n');
  const segments = [];
  const lines = normalized.split('\n');
  let buf = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    if (isHeaderLine(trimmed)) continue;

    if (LIST_ITEM.test(trimmed)) {
      if (buf.length) { segments.push(buf.join(' ')); buf = []; }
      segments.push(trimmed.replace(LIST_ITEM, ''));
    } else if (trimmed.includes('\t') && trimmed.split('\t').filter(Boolean).length >= 3) {
      if (buf.length) { segments.push(buf.join(' ')); buf = []; }
      segments.push(trimmed.split('\t').join(' '));
    } else if (DIM_PATTERN_ONCE.test(trimmed) || /(?:数量|件|个|箱|kg|重量|体积|规格|尺寸)/i.test(trimmed)) {
      if (buf.length) { segments.push(buf.join(' ')); buf = []; }
      if (trimmed.length > 80) {
        const parts = trimmed.split(/[。；;！!？?]+/).map(s => s.trim()).filter(Boolean);
        const withDim = parts.filter(p => DIM_PATTERN_ONCE.test(p) || /(?:件|个|箱|kg|重量|体积)/i.test(p));
        if (withDim.length > 1) { segments.push(...withDim); continue; }
      }
      segments.push(trimmed);
    } else {
      buf.push(trimmed);
    }
  }
  if (buf.length) segments.push(buf.join(' '));

  return segments.filter(s => s.trim());
}

/** 从大段文本中扫描所有货物 */
function scanFreeformText(text, globalUnit) {
  const normalized = text.replace(/\r\n/g, '\n');
  const items = [];
  let summaryMeta = null;

  // 优先按行解析（每行一件货物，最常见）
  const lines = normalized.split('\n').map(l => l.trim()).filter(Boolean);
  let usedLineParse = false;

  for (const line of lines) {
    if (line.startsWith('#') || isHeaderLine(line)) continue;
    if (isSummaryLine(line)) {
      const wInfo = extractWeightFromContext(line);
      const qtyM = line.match(/共\s*(\d+)\s*件/);
      summaryMeta = {
        totalQty: qtyM ? parseInt(qtyM[1], 10) : null,
        totalWeight: wInfo?.total ?? null,
        totalVolume: extractVolumeFromContext(line),
      };
      continue;
    }
    if (isPalletOnlyLine(line)) continue;

    const item = parseSingleRecord(line, globalUnit, items.length);
    if (item && !item.error) {
      items.push(item);
      usedLineParse = true;
    }
  }

  if (usedLineParse && items.length > 0) {
    applySummaryMeta(items, summaryMeta);
    return items;
  }

  // 回退：段落模式（邮件/长文本）
  const segments = splitIntoSegments(normalized);

  for (const segment of segments) {
    if (!segment.trim() || isSummaryLine(segment) || isPalletOnlyLine(segment)) {
      if (isSummaryLine(segment)) {
        const wInfo = extractWeightFromContext(segment);
        summaryMeta = {
          totalWeight: wInfo?.total ?? null,
          totalVolume: extractVolumeFromContext(segment),
        };
      }
      continue;
    }
    if (!matchDimensionOnce(segment) && !/(?:体积|volume)/i.test(segment)) continue;

    const direct = parseSingleRecord(segment, globalUnit, items.length);
    if (direct && !direct.error) {
      items.push(direct);
      continue;
    }

    for (const m of findAllDimensionMatches(segment)) {
      const context = segment.slice(Math.max(0, m.index - 40), Math.min(segment.length, m.index + m[0].length + 40));
      const dims = parseDimMatch(m, globalUnit, segment);
      const item = finalizeItem({
        qty: extractQtyFromContext(context),
        l: dims.l, w: dims.w, h: dims.h,
        weight: extractWeightFromContext(context)?.unit ?? null,
        volume: null,
        totalWeight: extractWeightFromContext(context)?.total ?? null,
        name: extractNameFromContext(context),
        source: context,
      }, items.length);
      if (!item.error) items.push(item);
    }
  }

  applySummaryMeta(items, summaryMeta);
  return items;
}

function applySummaryMeta(items, meta) {
  if (!meta?.totalWeight || !items.length) return;
  if (items.some(i => i.weight > 0)) return;
  const totalQty = meta.totalQty || items.reduce((s, i) => s + i.qty, 0);
  if (totalQty <= 0) return;
  const unitWeight = meta.totalWeight / totalQty;
  for (const item of items) item.weight = unitWeight;
}

function dedupeItems(items) {
  const seen = new Set();
  return items.filter(item => {
    const key = `${item.qty}|${item.l.toFixed(3)}|${item.w.toFixed(3)}|${item.h.toFixed(3)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function parseCargoInput(text, unitMode = 'auto') {
  if (!text || !text.trim()) return { items: [], errors: [] };

  const normalized = normalizeOcrText(text);
  const items = scanFreeformText(normalized, unitMode);
  const deduped = dedupeItems(items);

  const errors = [];
  if (deduped.length === 0) {
    errors.push('未能从文本中识别到货物尺寸信息，请确认包含长×宽×高或相关描述');
  }

  return { items: deduped, errors };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseCargoInput, parseSingleRecord, normalizeOcrText, tryParseInferredTableRow,
  };
}
