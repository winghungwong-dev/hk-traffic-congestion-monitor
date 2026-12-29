#!/usr/bin/env node
/**
 * Fetches live Hong Kong Transport Department (DATA.GOV.HK TDAS) XML feeds
 * and generates static JSON telemetry snapshots for GitHub Pages deployment
 * (`apps/web/public/data/traffic-summary.json`, `traffic-history.json`, `csdi-network.json`).
 *
 * Zero external dependencies — runs directly on Node.js 20+ in GitHub Actions.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_DIR = path.resolve(__dirname, '../apps/web/public/data');

const TDAS_SPEEDMAP_URL =
  process.env.TDAS_SPEEDMAP_URL || 'https://resource.data.one.gov.hk/td/speedmap.xml';
const TDAS_JOURNEY_TIME_URL =
  process.env.TDAS_JOURNEY_TIME_URL || 'https://resource.data.one.gov.hk/td/journeytime.xml';
const EXISTING_HISTORY_URL =
  process.env.EXISTING_HISTORY_URL || 'https://traffic.doit4u.net/data/traffic-history.json';
const TIMEOUT_MS = 12_000;
const POLL_INTERVAL_MS = 900_000; // 15-minute GitHub Actions Pages refresh cadence
const MAX_HISTORY_POINTS = 96; // 24 hours at 15-minute intervals

const HK_CORRIDORS = [
  {
    id: 'cht-northbound',
    routeBadge: 'Route 1',
    nameEn: 'Cross-Harbour Tunnel (Hung Hom)',
    nameZh: '紅磡海底隧道',
    directionEn: 'Causeway Bay → Hung Hom',
    directionZh: '銅鑼灣 → 紅磡',
    region: 'TUNNELS',
    isHarbourCrossing: true,
    lengthKm: 2.8,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 58,
    tdLinkIds: ['1010-1011', '4645-4646', '1011-1012'],
    jtisCode: 'CH',
    coordinates: [
      [114.1818, 22.2804],
      [114.1812, 22.2908],
      [114.1806, 22.3025],
    ],
  },
  {
    id: 'ehc-northbound',
    routeBadge: 'Route 2',
    nameEn: 'Eastern Harbour Crossing',
    nameZh: '東區海底隧道',
    directionEn: 'Quarry Bay → Lam Tin',
    directionZh: '鰂魚涌 → 藍田',
    region: 'TUNNELS',
    isHarbourCrossing: true,
    lengthKm: 3.4,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 64,
    tdLinkIds: ['2010-2011', '4651-4652', '2011-2012'],
    jtisCode: 'EH',
    coordinates: [
      [114.2128, 22.2874],
      [114.2225, 22.2952],
      [114.2334, 22.3036],
    ],
  },
  {
    id: 'whc-northbound',
    routeBadge: 'Route 3',
    nameEn: 'Western Harbour Crossing',
    nameZh: '西區海底隧道',
    directionEn: 'Sai Ying Pun → West Kowloon',
    directionZh: '西營盤 → 西九龍',
    region: 'TUNNELS',
    isHarbourCrossing: true,
    lengthKm: 3.2,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 68,
    tdLinkIds: ['3010-3011', '4641-4642', '3011-3012'],
    jtisCode: 'WH',
    coordinates: [
      [114.1445, 22.2886],
      [114.1518, 22.2974],
      [114.1586, 22.3065],
    ],
  },
  {
    id: 'iec-westbound',
    routeBadge: 'Route 4',
    nameEn: 'Island Eastern Corridor',
    nameZh: '東區走廊',
    directionEn: 'Chai Wan → Causeway Bay',
    directionZh: '柴灣 → 銅鑼灣',
    region: 'HKI',
    isHarbourCrossing: false,
    lengthKm: 9.2,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 68,
    tdLinkIds: ['877-46498', '4010-4011', '4011-4012'],
    coordinates: [
      [114.2385, 22.2662],
      [114.2254, 22.2812],
      [114.2055, 22.2914],
      [114.1865, 22.2838],
    ],
  },
  {
    id: 'gloucester-connaught',
    routeBadge: 'Route 4',
    nameEn: 'Gloucester Rd & Connaught Rd Central',
    nameZh: '告士打道及干諾道中',
    directionEn: 'Causeway Bay → Sheung Wan',
    directionZh: '銅鑼灣 → 上環',
    region: 'HKI',
    isHarbourCrossing: false,
    lengthKm: 4.6,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 52,
    tdLinkIds: ['4020-4021', '4021-4022'],
    coordinates: [
      [114.1856, 22.2818],
      [114.1732, 22.2798],
      [114.1592, 22.2835],
      [114.1482, 22.2876],
    ],
  },
  {
    id: 'central-wanchai-bypass',
    routeBadge: 'Route 4',
    nameEn: 'Central–Wan Chai Bypass',
    nameZh: '中環及灣仔繞道',
    directionEn: 'North Point → Central',
    directionZh: '北角 → 中環',
    region: 'HKI',
    isHarbourCrossing: false,
    lengthKm: 4.5,
    speedLimitKmh: 80,
    freeFlowSpeedKmh: 74,
    tdLinkIds: ['4030-4031', '4031-4032'],
    coordinates: [
      [114.1944, 22.2908],
      [114.1802, 22.2848],
      [114.1656, 22.2839],
      [114.1544, 22.2869],
    ],
  },
  {
    id: 'aberdeen-tunnel',
    routeBadge: 'Route 1',
    nameEn: 'Aberdeen Tunnel & Wong Chuk Hang Rd',
    nameZh: '香港仔隧道及黃竹坑道',
    directionEn: 'Aberdeen → Happy Valley',
    directionZh: '香港仔 → 跑馬地',
    region: 'HKI',
    isHarbourCrossing: false,
    lengthKm: 4.2,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 60,
    tdLinkIds: ['1020-1021', '1021-1022'],
    coordinates: [
      [114.1618, 22.2484],
      [114.1735, 22.2542],
      [114.1792, 22.2698],
      [114.1812, 22.2782],
    ],
  },
  {
    id: 'kwun-tong-bypass',
    routeBadge: 'Route 2',
    nameEn: 'Kwun Tong Bypass',
    nameZh: '觀塘繞道',
    directionEn: 'Lam Tin → Kai Tak / Tate’s Cairn',
    directionZh: '藍田 → 啟德／大老山',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 5.5,
    speedLimitKmh: 80,
    freeFlowSpeedKmh: 74,
    tdLinkIds: ['2020-2021', '2021-2022'],
    coordinates: [
      [114.2328, 22.3039],
      [114.2212, 22.3095],
      [114.2096, 22.3188],
      [114.2068, 22.3324],
    ],
  },
  {
    id: 'lung-cheung-road',
    routeBadge: 'Route 7',
    nameEn: 'Lung Cheung Road',
    nameZh: '龍翔道',
    directionEn: 'Kwun Tong → Kwai Chung',
    directionZh: '觀塘 → 葵涌',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 8.8,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 58,
    tdLinkIds: ['7010-7011', '7011-7012'],
    coordinates: [
      [114.2072, 22.3352],
      [114.1912, 22.3422],
      [114.1714, 22.3435],
      [114.1482, 22.3408],
    ],
  },
  {
    id: 'west-kowloon-highway',
    routeBadge: 'Route 3',
    nameEn: 'West Kowloon Highway',
    nameZh: '西九龍公路',
    directionEn: 'West Kowloon → Mei Foo / Tsing Yi',
    directionZh: '西九龍 → 美孚／青衣',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 6.4,
    speedLimitKmh: 100,
    freeFlowSpeedKmh: 90,
    tdLinkIds: ['3020-3021', '3021-3022'],
    coordinates: [
      [114.1588, 22.3075],
      [114.1558, 22.3204],
      [114.1476, 22.3318],
      [114.1325, 22.3428],
    ],
  },
  {
    id: 'princess-margaret-road',
    routeBadge: 'Route 1',
    nameEn: 'Princess Margaret Rd & Waterloo Rd',
    nameZh: '公主道及窩打老道',
    directionEn: 'Hung Hom → Kowloon Tong',
    directionZh: '紅磡 → 九龍塘',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 5.1,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 54,
    tdLinkIds: ['1030-1031', '1031-1032'],
    coordinates: [
      [114.1806, 22.3038],
      [114.1778, 22.3168],
      [114.1772, 22.3312],
      [114.1782, 22.3426],
    ],
  },
  {
    id: 'tsuen-wan-west-kln-corridor',
    routeBadge: 'Route 5',
    nameEn: 'Tsuen Wan Rd & West Kowloon Corridor',
    nameZh: '荃灣路及西九龍走廊',
    directionEn: 'Tsuen Wan → Yau Ma Tei',
    directionZh: '荃灣 → 油麻地',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 9.8,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 62,
    tdLinkIds: ['5010-5011', '5011-5012'],
    coordinates: [
      [114.1088, 22.3692],
      [114.1225, 22.3545],
      [114.1422, 22.3345],
      [114.1618, 22.3188],
    ],
  },
  {
    id: 'ckb-yau-ma-tei',
    routeBadge: 'Route 6',
    nameEn: 'Central Kowloon Bypass (Yau Ma Tei Section)',
    nameZh: '中九龍繞道（油麻地段）',
    directionEn: 'Yau Ma Tei → Kai Tak',
    directionZh: '油麻地 → 啟德',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 4.7,
    speedLimitKmh: 80,
    freeFlowSpeedKmh: 74,
    tdLinkIds: ['6010-6011', '6011-6012'],
    coordinates: [
      [114.1628, 22.3095],
      [114.1785, 22.3145],
      [114.1945, 22.3178],
      [114.2055, 22.3192],
    ],
  },
  {
    id: 'ckb-kowloon-bay',
    routeBadge: 'Route 6',
    nameEn: 'Central Kowloon Bypass (Kowloon Bay Section)',
    nameZh: '中九龍繞道（九龍灣段）',
    directionEn: 'Kai Tak → Lam Tin',
    directionZh: '啟德 → 藍田',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 3.4,
    speedLimitKmh: 80,
    freeFlowSpeedKmh: 74,
    tdLinkIds: ['6020-6021', '6021-6022'],
    coordinates: [
      [114.2055, 22.3192],
      [114.2185, 22.3098],
      [114.2335, 22.3046],
    ],
  },
  {
    id: 'tko-tunnel-cbl',
    routeBadge: 'Route 6',
    nameEn: 'Tseung Kwan O–Lam Tin Tunnel',
    nameZh: '將軍澳－藍田隧道',
    directionEn: 'Tseung Kwan O → Lam Tin',
    directionZh: '將軍澳 → 藍田',
    region: 'KLN',
    isHarbourCrossing: false,
    lengthKm: 3.8,
    speedLimitKmh: 80,
    freeFlowSpeedKmh: 72,
    tdLinkIds: ['6030-6031', '6031-6032'],
    coordinates: [
      [114.2625, 22.3005],
      [114.2484, 22.3028],
      [114.2335, 22.3046],
    ],
  },
  {
    id: 'lion-rock-tunnel',
    routeBadge: 'Route 1',
    nameEn: 'Lion Rock Tunnel',
    nameZh: '獅子山隧道',
    directionEn: 'Sha Tin → Kowloon Tong',
    directionZh: '沙田 → 九龍塘',
    region: 'NT',
    isHarbourCrossing: false,
    lengthKm: 4.6,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 60,
    tdLinkIds: ['1040-1041', '1041-1042'],
    coordinates: [
      [114.1862, 22.3742],
      [114.1804, 22.3578],
      [114.1782, 22.3428],
    ],
  },
  {
    id: 'tates-cairn-tunnel',
    routeBadge: 'Route 2',
    nameEn: 'Tate’s Cairn Tunnel',
    nameZh: '大老山隧道',
    directionEn: 'Sha Tin → Diamond Hill',
    directionZh: '沙田 → 鑽石山',
    region: 'NT',
    isHarbourCrossing: false,
    lengthKm: 5.4,
    speedLimitKmh: 70,
    freeFlowSpeedKmh: 66,
    tdLinkIds: ['2030-2031', '2031-2032'],
    coordinates: [
      [114.2122, 22.3854],
      [114.2108, 22.3612],
      [114.2072, 22.3372],
    ],
  },
  {
    id: 'tolo-highway',
    routeBadge: 'Route 9',
    nameEn: 'Tolo Highway',
    nameZh: '吐露港公路',
    directionEn: 'Tai Po → Sha Tin',
    directionZh: '大埔 → 沙田',
    region: 'NT',
    isHarbourCrossing: false,
    lengthKm: 11.4,
    speedLimitKmh: 100,
    freeFlowSpeedKmh: 92,
    tdLinkIds: ['9010-9011', '9011-9012'],
    coordinates: [
      [114.1712, 22.4468],
      [114.2016, 22.4265],
      [114.2108, 22.4044],
      [114.1984, 22.3848],
    ],
  },
  {
    id: 'tuen-mun-road',
    routeBadge: 'Route 9',
    nameEn: 'Tuen Mun Road',
    nameZh: '屯門公路',
    directionEn: 'Tuen Mun → Tsuen Wan',
    directionZh: '屯門 → 荃灣',
    region: 'NT',
    isHarbourCrossing: false,
    lengthKm: 18.2,
    speedLimitKmh: 80,
    freeFlowSpeedKmh: 74,
    tdLinkIds: ['9020-9021', '9021-9022'],
    coordinates: [
      [113.9768, 22.3924],
      [114.0225, 22.3665],
      [114.0695, 22.3698],
      [114.1128, 22.3712],
    ],
  },
  {
    id: 'tsing-sha-highway',
    routeBadge: 'Route 8',
    nameEn: 'Tsing Sha Highway (Eagle’s Nest)',
    nameZh: '青沙公路（尖山隧道）',
    directionEn: 'Sha Tin → Cheung Sha Wan',
    directionZh: '沙田 → 長沙灣',
    region: 'NT',
    isHarbourCrossing: false,
    lengthKm: 7.6,
    speedLimitKmh: 80,
    freeFlowSpeedKmh: 76,
    tdLinkIds: ['8010-8011', '8011-8012'],
    coordinates: [
      [114.1765, 22.3765],
      [114.1562, 22.3568],
      [114.1422, 22.3372],
    ],
  },
  {
    id: 'north-lantau-highway',
    routeBadge: 'Route 8',
    nameEn: 'North Lantau Highway & Lantau Link',
    nameZh: '北大嶼山公路及青嶼幹線',
    directionEn: 'HKIA / Tung Chung → Tsing Yi',
    directionZh: '機場／東涌 → 青衣',
    region: 'NT',
    isHarbourCrossing: false,
    lengthKm: 19.5,
    speedLimitKmh: 110,
    freeFlowSpeedKmh: 102,
    tdLinkIds: ['8020-8021', '8021-8022'],
    coordinates: [
      [113.9382, 22.2988],
      [114.0018, 22.3235],
      [114.0585, 22.3452],
      [114.1018, 22.3524],
    ],
  },
  {
    id: 'kong-sham-western-highway',
    routeBadge: 'Route 10',
    nameEn: 'Kong Sham Western Hwy & Shenzhen Bay Bridge',
    nameZh: '港深西部公路及深圳灣大橋',
    directionEn: 'Lam Tei → Shenzhen Bay Control Point',
    directionZh: '藍地 → 深圳灣管制站',
    region: 'NT',
    isHarbourCrossing: false,
    lengthKm: 10.9,
    speedLimitKmh: 100,
    freeFlowSpeedKmh: 92,
    tdLinkIds: ['10010-10011', '10011-10012'],
    coordinates: [
      [113.9895, 22.4165],
      [113.9852, 22.4438],
      [113.9635, 22.4648],
      [113.951, 22.482],
    ],
  },
];

function computeCongestionIndex(currentSpeedKmh, freeFlowSpeedKmh) {
  if (freeFlowSpeedKmh <= 0) return 0;
  const clamped = Math.max(0, Math.min(currentSpeedKmh, freeFlowSpeedKmh));
  return Math.round((1 - clamped / freeFlowSpeedKmh) * 100);
}

function classifyStatus(currentSpeedKmh, freeFlowSpeedKmh) {
  const ratio = freeFlowSpeedKmh > 0 ? currentSpeedKmh / freeFlowSpeedKmh : 1;
  if (currentSpeedKmh <= 15 || ratio < 0.32) return 'SEVERE';
  if (currentSpeedKmh <= 28 || ratio < 0.52) return 'CONGESTED';
  if (ratio < 0.76) return 'SLOW';
  return 'SMOOTH';
}

function computeJourneyMinutes(lengthKm, speedKmh) {
  const safeSpeed = Math.max(5, speedKmh);
  return Math.round((lengthKm / safeSpeed) * 60 * 10) / 10;
}

function getHongKongHourDecimal(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Hong_Kong',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '12');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return hour + minute / 60;
}

function simulateCorridorSpeed(corridor, now) {
  const hktHour = getHongKongHourDecimal(now);
  const amPeak = Math.exp(-Math.pow((hktHour - 8.6) / 1.15, 2));
  const pmPeak = Math.exp(-Math.pow((hktHour - 18.4) / 1.3, 2));
  const midday = 0.25 * Math.exp(-Math.pow((hktHour - 13.0) / 2.2, 2));
  const bottleneckBias = {
    'cht-northbound': 0.56,
    'ehc-northbound': 0.42,
    'whc-northbound': 0.24,
    'gloucester-connaught': 0.48,
    'lion-rock-tunnel': 0.46,
    'lung-cheung-road': 0.44,
    'tuen-mun-road': 0.43,
    'tolo-highway': 0.36,
    'aberdeen-tunnel': 0.4,
    'princess-margaret-road': 0.38,
  };
  const bias = bottleneckBias[corridor.id] ?? 0.28;
  let hash = 0;
  for (let i = 0; i < corridor.id.length; i += 1) {
    hash = (hash * 31 + corridor.id.charCodeAt(i)) >>> 0;
  }
  const timePhase = Math.floor(now.getTime() / 120_000);
  const ripple = Math.sin((hash % 97) * 0.37 + timePhase * 0.45) * 0.08;
  const peakFactor = Math.max(amPeak, pmPeak, midday);
  const load = Math.max(0.05, Math.min(0.84, bias * (0.38 + 0.95 * peakFactor) + ripple));
  return Math.round(Math.max(10, Math.min(corridor.speedLimitKmh, corridor.freeFlowSpeedKmh * (1 - load))) * 10) / 10;
}

const MAX_UPSTREAM_BYTES = 5 * 1024 * 1024;

async function fetchWithTimeout(url) {
  if (new URL(url).protocol !== 'https:') {
    throw new Error(`Refusing non-HTTPS upstream URL: ${url}`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'hk-traffic-congestion-monitor/1.0 (+https://data.gov.hk)' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    const declaredLength = Number(res.headers.get('content-length') ?? '0');
    if (declaredLength > MAX_UPSTREAM_BYTES) {
      throw new Error(`Response exceeded max size (${declaredLength} bytes) for ${url}`);
    }
    const text = await res.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_UPSTREAM_BYTES) {
      throw new Error(`Response body exceeded max size for ${url}`);
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function extractTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}>([^<]*)</${tag}>`, 'i'));
  return match ? match[1].trim() : '';
}

function parseSpeedmapXml(xml) {
  const linkSpeedMap = new Map();
  const regionSpeedBuckets = new Map();
  let recordsParsed = 0;

  const blocks = xml.match(/<(?:jtis_)?speedmap\b[^>]*>[\s\S]*?<\/(?:jtis_)?speedmap>/gi) || [];
  for (const block of blocks) {
    const speed = Number(extractTag(block, 'TRAFFIC_SPEED'));
    if (!Number.isFinite(speed) || speed <= 0 || speed > 140) continue;
    recordsParsed += 1;

    const linkId = extractTag(block, 'LINK_ID');
    if (linkId) linkSpeedMap.set(linkId, speed);

    const region = extractTag(block, 'REGION').toUpperCase();
    if (region) {
      const bucket = regionSpeedBuckets.get(region) || [];
      bucket.push(speed);
      regionSpeedBuckets.set(region, bucket);
    }
  }

  return { linkSpeedMap, regionSpeedBuckets, recordsParsed };
}

function parseJourneyTimeXml(xml) {
  const jtisMap = new Map();
  const blocks = xml.match(/<jtis_journey_time\b[^>]*>[\s\S]*?<\/jtis_journey_time>/gi) || [];
  for (const block of blocks) {
    const dest = extractTag(block, 'DESTINATION_ID').toUpperCase();
    const mins = Number(extractTag(block, 'JOURNEY_DATA'));
    if (dest && Number.isFinite(mins) && mins > 0 && mins < 180) {
      const existing = jtisMap.get(dest);
      jtisMap.set(dest, existing === undefined ? mins : Math.min(existing, mins));
    }
  }
  return jtisMap;
}

async function loadExistingHistory() {
  try {
    const text = await fetchWithTimeout(EXISTING_HISTORY_URL);
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // First deployment or unreachable; seed clean history below
  }
  return {};
}

async function main() {
  const now = new Date();
  const updatedAt = now.toISOString();
  const nextPollAt = new Date(now.getTime() + POLL_INTERVAL_MS).toISOString();

  let source = 'simulated-fallback';
  let linkSpeedMap = new Map();
  let regionSpeedBuckets = new Map();
  let jtisMap = new Map();

  const [speedResult, journeyResult] = await Promise.allSettled([
    fetchWithTimeout(TDAS_SPEEDMAP_URL),
    fetchWithTimeout(TDAS_JOURNEY_TIME_URL),
  ]);

  if (speedResult.status === 'fulfilled') {
    const parsed = parseSpeedmapXml(speedResult.value);
    linkSpeedMap = parsed.linkSpeedMap;
    regionSpeedBuckets = parsed.regionSpeedBuckets;
    if (parsed.recordsParsed > 0) {
      source = 'live-tdas';
      console.log(`Parsed ${parsed.recordsParsed} live TDAS speedmap links.`);
    }
  } else {
    console.warn(`TDAS speedmap fetch failed: ${speedResult.reason}`);
  }

  if (journeyResult.status === 'fulfilled') {
    jtisMap = parseJourneyTimeXml(journeyResult.value);
    console.log(`Parsed ${jtisMap.size} JTIS journey destinations.`);
  }

  const existingHistory = await loadExistingHistory();
  const historyMap = {};

  const regionKeyMap = {
    HKI: ['HK', 'HKI', 'HONG KONG'],
    KLN: ['K', 'KLN', 'KOWLOON'],
    NT: ['TM', 'ST', 'NT', 'NEW TERRITORIES'],
    TUNNELS: ['HK', 'K'],
  };

  const corridors = HK_CORRIDORS.map((corridor) => {
    let speedKmh;
    const directMatches = corridor.tdLinkIds
      .map((id) => linkSpeedMap.get(id))
      .filter((v) => v !== undefined);

    if (directMatches.length > 0) {
      speedKmh =
        Math.round((directMatches.reduce((a, b) => a + b, 0) / directMatches.length) * 10) / 10;
    } else if (source === 'live-tdas') {
      const pool = [];
      for (const key of regionKeyMap[corridor.region] || []) {
        const bucket = regionSpeedBuckets.get(key);
        if (bucket) pool.push(...bucket);
      }
      if (pool.length > 0) {
        const regionAvg = pool.reduce((a, b) => a + b, 0) / pool.length;
        // Blend live regional TDAS speed with corridor-specific profile
        const simSpeed = simulateCorridorSpeed(corridor, now);
        const liveScaled = Math.max(
          10,
          Math.min(corridor.speedLimitKmh, corridor.freeFlowSpeedKmh * (regionAvg / 52))
        );
        speedKmh = Math.round((liveScaled * 0.65 + simSpeed * 0.35) * 10) / 10;
      } else {
        speedKmh = simulateCorridorSpeed(corridor, now);
      }
    } else {
      speedKmh = simulateCorridorSpeed(corridor, now);
    }

    const congestionIndex = computeCongestionIndex(speedKmh, corridor.freeFlowSpeedKmh);
    const status = classifyStatus(speedKmh, corridor.freeFlowSpeedKmh);
    const freeFlowTimeMin = computeJourneyMinutes(corridor.lengthKm, corridor.freeFlowSpeedKmh);
    const jtisMins = corridor.jtisCode ? jtisMap.get(corridor.jtisCode) : undefined;
    const journeyTimeMin = jtisMins ?? computeJourneyMinutes(corridor.lengthKm, speedKmh);
    const delayMin = Math.max(0, Math.round((journeyTimeMin - freeFlowTimeMin) * 10) / 10);

    // Maintain rolling 24h history per corridor
    let prevPoints = Array.isArray(existingHistory[corridor.id])
      ? existingHistory[corridor.id]
      : [];
    if (prevPoints.length === 0) {
      prevPoints = Array.from({ length: 6 }, (_, idx) => {
        const sampleTime = new Date(now.getTime() - (6 - idx) * 15 * 60_000);
        const s = simulateCorridorSpeed(corridor, sampleTime);
        return {
          capturedAt: sampleTime.toISOString(),
          speedKmh: s,
          congestionIndex: computeCongestionIndex(s, corridor.freeFlowSpeedKmh),
          status: classifyStatus(s, corridor.freeFlowSpeedKmh),
          journeyTimeMin: computeJourneyMinutes(corridor.lengthKm, s),
        };
      });
    }

    const prevSpeed = prevPoints.length > 0 ? prevPoints[prevPoints.length - 1].speedKmh : null;
    const deltaSpeedKmh =
      prevSpeed !== null ? Math.round((speedKmh - prevSpeed) * 10) / 10 : 0;
    const trend =
      deltaSpeedKmh >= 2.5 ? 'improving' : deltaSpeedKmh <= -2.5 ? 'worsening' : 'stable';

    historyMap[corridor.id] = [
      ...prevPoints,
      { capturedAt: updatedAt, speedKmh, congestionIndex, status, journeyTimeMin },
    ].slice(-MAX_HISTORY_POINTS);

    return {
      id: corridor.id,
      routeBadge: corridor.routeBadge,
      nameEn: corridor.nameEn,
      nameZh: corridor.nameZh,
      directionEn: corridor.directionEn,
      directionZh: corridor.directionZh,
      region: corridor.region,
      isHarbourCrossing: corridor.isHarbourCrossing,
      lengthKm: corridor.lengthKm,
      speedLimitKmh: corridor.speedLimitKmh,
      freeFlowSpeedKmh: corridor.freeFlowSpeedKmh,
      currentSpeedKmh: speedKmh,
      congestionIndex,
      status,
      journeyTimeMin,
      freeFlowTimeMin,
      delayMin,
      trend,
      deltaSpeedKmh,
      tdLinkIds: corridor.tdLinkIds,
      source,
      capturedAt: updatedAt,
    };
  });

  const avgSpeedKmh =
    Math.round(
      (corridors.reduce((acc, c) => acc + c.currentSpeedKmh, 0) / corridors.length) * 10
    ) / 10;
  const avgCongestion =
    corridors.reduce((acc, c) => acc + c.congestionIndex, 0) / corridors.length;
  const networkHealthScore = Math.round(Math.max(0, Math.min(100, 100 - avgCongestion)));
  const activeBottlenecks = corridors.filter(
    (c) => c.status === 'CONGESTED' || c.status === 'SEVERE'
  ).length;
  const fastestHarbourCrossing =
    corridors
      .filter((c) => c.isHarbourCrossing)
      .sort((a, b) => a.journeyTimeMin - b.journeyTimeMin)[0] ?? null;

  const regions = ['TUNNELS', 'HKI', 'KLN', 'NT'].map((region) => {
    const group = corridors.filter((c) => c.region === region);
    const rAvgSpeed =
      Math.round((group.reduce((a, c) => a + c.currentSpeedKmh, 0) / group.length) * 10) / 10;
    const rAvgFreeFlow =
      group.reduce((a, c) => a + c.freeFlowSpeedKmh, 0) / group.length;
    return {
      region,
      corridorCount: group.length,
      avgSpeedKmh: rAvgSpeed,
      avgCongestionIndex: Math.round(
        group.reduce((a, c) => a + c.congestionIndex, 0) / group.length
      ),
      congestedCount: group.filter(
        (c) => c.status === 'CONGESTED' || c.status === 'SEVERE'
      ).length,
      status: classifyStatus(rAvgSpeed, rAvgFreeFlow),
    };
  });

  const summary = {
    updatedAt,
    nextPollAt,
    pollIntervalMs: POLL_INTERVAL_MS,
    source,
    networkHealthScore,
    avgSpeedKmh,
    activeBottlenecks,
    totalCorridors: corridors.length,
    fastestHarbourCrossing,
    regions,
    corridors,
  };

  const csdiNetwork = {
    type: 'FeatureCollection',
    source: 'catalog-fallback',
    fetchedAt: updatedAt,
    features: HK_CORRIDORS.map((c) => ({
      type: 'Feature',
      id: c.id,
      properties: {
        corridorId: c.id,
        routeBadge: c.routeBadge,
        nameEn: c.nameEn,
        nameZh: c.nameZh,
        region: c.region,
        isHarbourCrossing: c.isHarbourCrossing,
        speedLimitKmh: c.speedLimitKmh,
      },
      geometry: {
        type: 'LineString',
        coordinates: c.coordinates,
      },
    })),
  };

  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  await Promise.all([
    fs.writeFile(path.join(OUTPUT_DIR, 'traffic-summary.json'), JSON.stringify(summary, null, 2)),
    fs.writeFile(path.join(OUTPUT_DIR, 'traffic-history.json'), JSON.stringify(historyMap)),
    fs.writeFile(path.join(OUTPUT_DIR, 'csdi-network.json'), JSON.stringify(csdiNetwork)),
  ]);

  console.log(
    `Generated GitHub Pages snapshots in ${OUTPUT_DIR} (source=${source}, corridors=${corridors.length}, health=${networkHealthScore}/100)`
  );
}

main().catch((err) => {
  console.error('Failed to generate HK traffic snapshot:', err);
  process.exit(1);
});
