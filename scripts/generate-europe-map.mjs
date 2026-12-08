import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import * as topojson from 'topojson-client';
import { geoAzimuthalEqualArea, geoPath } from 'd3-geo';

const require = createRequire(import.meta.url);
const atlas = require('world-atlas/countries-50m.json');

const WIDTH = 800;
const HEIGHT = 660;

// 46 sovereign European countries with verified continental European pin coordinates [lon, lat]
const EUROPE_COUNTRIES = [
  { code: 'AL', numericId: '008', name: 'Albanie', lonLat: [20.17, 41.15], needsPin: false, isMicrostate: false },
  { code: 'DE', numericId: '276', name: 'Allemagne', lonLat: [10.45, 51.16], needsPin: false, isMicrostate: false },
  { code: 'AD', numericId: '020', name: 'Andorre', lonLat: [1.55, 42.54], needsPin: true, isMicrostate: true },
  { code: 'AT', numericId: '040', name: 'Autriche', lonLat: [14.55, 47.52], needsPin: false, isMicrostate: false },
  { code: 'BE', numericId: '056', name: 'Belgique', lonLat: [4.47, 50.5], needsPin: false, isMicrostate: false },
  { code: 'BY', numericId: '112', name: 'Biélorussie', lonLat: [27.95, 53.71], needsPin: false, isMicrostate: false },
  { code: 'BA', numericId: '070', name: 'Bosnie-Herzégovine', lonLat: [17.68, 43.92], needsPin: false, isMicrostate: false },
  { code: 'BG', numericId: '100', name: 'Bulgarie', lonLat: [25.49, 42.73], needsPin: false, isMicrostate: false },
  { code: 'CY', numericId: '196', name: 'Chypre', lonLat: [33.25, 35.13], needsPin: true, isMicrostate: false },
  { code: 'HR', numericId: '191', name: 'Croatie', lonLat: [15.98, 45.4], needsPin: false, isMicrostate: false },
  { code: 'DK', numericId: '208', name: 'Danemark', lonLat: [9.5, 56.1], needsPin: false, isMicrostate: false },
  { code: 'ES', numericId: '724', name: 'Espagne', lonLat: [-3.75, 40.42], needsPin: false, isMicrostate: false },
  { code: 'EE', numericId: '233', name: 'Estonie', lonLat: [25.01, 58.6], needsPin: false, isMicrostate: false },
  { code: 'FI', numericId: '246', name: 'Finlande', lonLat: [25.75, 62.5], needsPin: false, isMicrostate: false },
  { code: 'FR', numericId: '250', name: 'France', lonLat: [2.35, 46.7], needsPin: false, isMicrostate: false },
  { code: 'GR', numericId: '300', name: 'Grèce', lonLat: [22.2, 39.2], needsPin: false, isMicrostate: false },
  { code: 'HU', numericId: '348', name: 'Hongrie', lonLat: [19.5, 47.16], needsPin: false, isMicrostate: false },
  { code: 'IE', numericId: '372', name: 'Irlande', lonLat: [-8.1, 53.3], needsPin: false, isMicrostate: false },
  { code: 'IS', numericId: '352', name: 'Islande', lonLat: [-18.9, 64.96], needsPin: false, isMicrostate: false },
  { code: 'IT', numericId: '380', name: 'Italie', lonLat: [12.5, 42.9], needsPin: false, isMicrostate: false },
  { code: 'XK', numericId: null, matchName: 'Kosovo', name: 'Kosovo', lonLat: [20.9, 42.6], needsPin: true, isMicrostate: false },
  { code: 'LV', numericId: '428', name: 'Lettonie', lonLat: [24.6, 56.88], needsPin: false, isMicrostate: false },
  { code: 'LI', numericId: '438', name: 'Liechtenstein', lonLat: [9.55, 47.16], needsPin: true, isMicrostate: true },
  { code: 'LT', numericId: '440', name: 'Lituanie', lonLat: [23.88, 55.17], needsPin: false, isMicrostate: false },
  { code: 'LU', numericId: '442', name: 'Luxembourg', lonLat: [6.13, 49.82], needsPin: true, isMicrostate: false },
  { code: 'MK', numericId: '807', name: 'Macédoine du Nord', lonLat: [21.75, 41.61], needsPin: false, isMicrostate: false },
  { code: 'MT', numericId: '470', name: 'Malte', lonLat: [14.44, 35.9], needsPin: true, isMicrostate: true },
  { code: 'MD', numericId: '498', name: 'Moldavie', lonLat: [28.45, 47.25], needsPin: false, isMicrostate: false },
  { code: 'MC', numericId: '492', name: 'Monaco', lonLat: [7.42, 43.74], needsPin: true, isMicrostate: true },
  { code: 'ME', numericId: '499', name: 'Monténégro', lonLat: [19.25, 42.75], needsPin: true, isMicrostate: false },
  { code: 'NO', numericId: '578', name: 'Norvège', lonLat: [9.0, 61.2], needsPin: false, isMicrostate: false },
  { code: 'NL', numericId: '528', name: 'Pays-Bas', lonLat: [5.4, 52.2], needsPin: false, isMicrostate: false },
  { code: 'PL', numericId: '616', name: 'Pologne', lonLat: [19.15, 51.92], needsPin: false, isMicrostate: false },
  { code: 'PT', numericId: '620', name: 'Portugal', lonLat: [-8.1, 39.6], needsPin: false, isMicrostate: false },
  { code: 'CZ', numericId: '203', name: 'Tchéquie', lonLat: [15.47, 49.82], needsPin: false, isMicrostate: false },
  { code: 'RO', numericId: '642', name: 'Roumanie', lonLat: [24.97, 45.94], needsPin: false, isMicrostate: false },
  { code: 'GB', numericId: '826', name: 'Royaume-Uni', lonLat: [-2.4, 53.8], needsPin: false, isMicrostate: false },
  { code: 'RU', numericId: '643', name: 'Russie', lonLat: [37.62, 55.75], needsPin: false, isMicrostate: false },
  { code: 'SM', numericId: '674', name: 'Saint-Marin', lonLat: [12.46, 43.94], needsPin: true, isMicrostate: true },
  { code: 'RS', numericId: '688', name: 'Serbie', lonLat: [20.9, 44.1], needsPin: false, isMicrostate: false },
  { code: 'SK', numericId: '703', name: 'Slovaquie', lonLat: [19.5, 48.7], needsPin: false, isMicrostate: false },
  { code: 'SI', numericId: '705', name: 'Slovénie', lonLat: [14.8, 46.15], needsPin: false, isMicrostate: false },
  { code: 'SE', numericId: '752', name: 'Suède', lonLat: [15.8, 62.0], needsPin: false, isMicrostate: false },
  { code: 'CH', numericId: '756', name: 'Suisse', lonLat: [8.23, 46.82], needsPin: false, isMicrostate: false },
  { code: 'UA', numericId: '804', name: 'Ukraine', lonLat: [31.2, 48.8], needsPin: false, isMicrostate: false },
  { code: 'VA', numericId: '336', name: 'Vatican', lonLat: [12.45, 41.9], needsPin: true, isMicrostate: true },
];

// Neighboring non-European territories visible inside the map frame for geographic context
const CONTEXT_IDS = new Set([
  '792', // Turkey
  '504', // Morocco
  '012', // Algeria
  '788', // Tunisia
  '434', // Libya
  '818', // Egypt
  '304', // Greenland
  '268', // Georgia
  '051', // Armenia
  '031', // Azerbaijan
  '398', // Kazakhstan
  '760', // Syria
  '422', // Lebanon
  '376', // Israel
  '400', // Jordan
  '368', // Iraq
  '364', // Iran
]);

const CONTEXT_NAMES = new Set(['N. Cyprus', 'Palestine', 'W. Sahara']);

function roundPathDecimals(d) {
  if (!d) return '';
  return d.replace(/-?\d+\.\d+/g, (match) => {
    const rounded = Number.parseFloat(match).toFixed(1);
    return rounded.endsWith('.0') ? rounded.slice(0, -2) : rounded;
  });
}

function main() {
  const geo = topojson.feature(atlas, atlas.objects.countries);

  // Calibrated projection covering Iceland -> European Russia and Portugal -> Cyprus
  const projection = geoAzimuthalEqualArea()
    .rotate([-14.5, -53.5, 0])
    .scale(730)
    .translate([382, 318])
    .clipExtent([
      [0, 0],
      [WIDTH, HEIGHT],
    ]);

  const pathGenerator = geoPath(projection);

  const byId = new Map();
  const byName = new Map();
  for (const feature of geo.features) {
    if (feature.id != null) {
      byId.set(String(feature.id).padStart(3, '0'), feature);
    }
    if (feature.properties?.name) {
      byName.set(String(feature.properties.name), feature);
    }
  }

  const regions = {};
  for (const entry of EUROPE_COUNTRIES) {
    let feature = entry.numericId ? byId.get(entry.numericId) : undefined;
    if (!feature && entry.matchName) {
      feature = byName.get(entry.matchName);
    }
    if (!feature) {
      console.error(`Missing TopoJSON feature for ${entry.code} (${entry.name})`);
      process.exit(1);
    }

    const rawD = pathGenerator(feature) || '';
    const d = roundPathDecimals(rawD);

    if (!d && !entry.isMicrostate) {
      console.error(`Empty SVG path for non-microstate ${entry.code} (${entry.name})`);
      process.exit(1);
    }

    const projected = projection(entry.lonLat);
    if (!projected) {
      console.error(`Failed to project pin for ${entry.code}`);
      process.exit(1);
    }
    const pin = [
      Math.round(projected[0] * 10) / 10,
      Math.round(projected[1] * 10) / 10,
    ];

    if (pin[0] < 10 || pin[0] > WIDTH - 10 || pin[1] < 10 || pin[1] > HEIGHT - 10) {
      console.error(`Pin out of bounds for ${entry.code} (${entry.name}): [${pin[0]}, ${pin[1]}]`);
      process.exit(1);
    }

    regions[entry.code] = {
      code: entry.code,
      name: entry.name,
      d,
      pin,
      needsPin: entry.needsPin,
      isMicrostate: entry.isMicrostate,
    };
  }

  const contextPaths = [];
  for (const feature of geo.features) {
    const paddedId = feature.id != null ? String(feature.id).padStart(3, '0') : '';
    const name = feature.properties?.name || '';
    if (CONTEXT_IDS.has(paddedId) || CONTEXT_NAMES.has(name)) {
      const d = roundPathDecimals(pathGenerator(feature) || '');
      if (d) {
        contextPaths.push(d);
      }
    }
  }

  const output = {
    id: 'europe',
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    width: WIDTH,
    height: HEIGHT,
    contextPaths,
    regions,
  };

  const outDir = path.resolve(process.cwd(), 'src/data/maps');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'europe-map.json');
  const serialized = JSON.stringify(output);
  fs.writeFileSync(outPath, serialized, 'utf8');

  const kb = (Buffer.byteLength(serialized, 'utf8') / 1024).toFixed(1);
  console.log(`Generated ${outPath}: ${Object.keys(regions).length} regions, ${contextPaths.length} context paths, ${kb} KB`);
}

main();
