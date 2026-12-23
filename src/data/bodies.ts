import type { Elements } from '../sim/ephemeris';

export type BodyKind = 'star' | 'planet' | 'dwarf' | 'moon' | 'comet';

export interface BodyInfo {
  type: string;
  description: string;
  diameter: string;
  mass: string;
  distance: string;
  orbit: string;
  rotation: string;
  temperature: string;
  moons: string;
  facts: string[];
}

export interface BodyDef {
  id: string;
  name: string;
  kind: BodyKind;
  parent?: string;
  radiusKm: number;
  /** Radius in scene units for Visual Exploration mode. */
  visualRadius: number;
  color: string;
  elements?: Elements;
  orbit?: { aKm: number; periodDays: number; incl: number; visualDist: number; phase: number };
  /** Sidereal rotation period in hours (moons are tidally locked and ignore it). */
  rotationHours: number;
  /** Spin-axis direction as ecliptic longitude/latitude (degrees); sense of spin is CCW about it. */
  pole: [number, number];
  tilt: string;
  info: BodyInfo;
}

const R = (km: number) => 2 * Math.sqrt(km / 6371);

const rate = (periodYears: number) => 360 / (periodYears * 365.25);
const century = (degPerCentury: number) => degPerCentury / 36525;

export const BODIES: BodyDef[] = [
  {
    id: 'sun', name: 'Sun', kind: 'star', radiusKm: 695700, visualRadius: 12, color: '#ffb347',
    rotationHours: 609.12, pole: [345.8, 82.75], tilt: '7.25° to the ecliptic',
    info: {
      type: 'G-type main-sequence star',
      description: 'The star at the centre of the Solar System. It holds about 99.86% of the system’s total mass, and hydrogen fusion in its core powers almost everything seen here.',
      diameter: '1,391,400 km', mass: '1.989 × 10³⁰ kg', distance: '—',
      orbit: '~230 million years around the Galaxy', rotation: '~25 days at equator, ~35 days near poles',
      temperature: '~5,500 °C surface · ~15 million °C core', moons: '8 planets',
      facts: [
        'Light from the Sun takes about 8 minutes 20 seconds to reach Earth.',
        'Sunspots are cooler, magnetically active regions of the photosphere.',
        'The corona is far hotter than the surface beneath it — over a million degrees.',
      ],
    },
  },
  {
    id: 'mercury', name: 'Mercury', kind: 'planet', radiusKm: 2439.7, visualRadius: R(2439.7), color: '#b9aa9b',
    elements: { a: 0.38709927, e: 0.20563593, i: 7.00497902, node: 48.33076593, peri: 77.45779628, L0: 252.2503235, rate: century(149472.67411175) },
    rotationHours: 1407.6, pole: [318.2, 83], tilt: '0.03°',
    info: {
      type: 'Terrestrial planet', description: 'The smallest planet and the closest to the Sun: a heavily cratered world with a very large iron core and almost no atmosphere.',
      diameter: '4,879 km', mass: '3.30 × 10²³ kg', distance: '57.9 million km (0.39 AU)', orbit: '88.0 days', rotation: '58.6 days',
      temperature: '−180 °C to 430 °C', moons: '0',
      facts: ['A solar day on Mercury lasts 176 Earth days — two Mercury years.', 'Water ice survives in permanently shadowed polar craters.', 'The Caloris impact basin is about 1,550 km across.'],
    },
  },
  {
    id: 'venus', name: 'Venus', kind: 'planet', radiusKm: 6051.8, visualRadius: R(6051.8), color: '#e8c57a',
    elements: { a: 0.72333566, e: 0.00677672, i: 3.39467605, node: 76.67984255, peri: 131.60246718, L0: 181.9790995, rate: century(58517.81538729) },
    rotationHours: 5832.5, pole: [213, -88.8], tilt: '177.4° (spins backwards)',
    info: {
      type: 'Terrestrial planet', description: 'Earth’s near-twin in size, wrapped in a dense carbon-dioxide atmosphere and sulfuric-acid clouds that trap heat in a runaway greenhouse effect.',
      diameter: '12,104 km', mass: '4.87 × 10²⁴ kg', distance: '108.2 million km (0.72 AU)', orbit: '224.7 days', rotation: '243 days (retrograde)',
      temperature: '~465 °C', moons: '0',
      facts: ['The hottest planet, despite being farther from the Sun than Mercury.', 'Surface pressure is about 92 times Earth’s.', 'The upper clouds circle the planet in about four days, far faster than it rotates.', 'Turn on “Venus radar view” to see below the clouds, as radar missions such as Magellan did.'],
    },
  },
  {
    id: 'earth', name: 'Earth', kind: 'planet', radiusKm: 6371, visualRadius: 2, color: '#5aa7ff',
    elements: { a: 1.00000261, e: 0.01671123, i: 0, node: 0, peri: 102.93768193, L0: 100.46457166, rate: century(35999.37244981) },
    rotationHours: 23.9345, pole: [90, 66.561], tilt: '23.44°',
    info: {
      type: 'Terrestrial planet', description: 'The only world known to host life: liquid-water oceans, a nitrogen–oxygen atmosphere and a large stabilising Moon.',
      diameter: '12,742 km', mass: '5.97 × 10²⁴ kg', distance: '149.6 million km (1 AU)', orbit: '365.25 days', rotation: '23 h 56 min',
      temperature: '−89 °C to 57 °C (average ~15 °C)', moons: '1',
      facts: ['About 71% of the surface is covered by water.', 'The 23.4° axial tilt produces the seasons.', 'City lights shown on the night side are an artistic approximation around real city locations.'],
    },
  },
  {
    id: 'mars', name: 'Mars', kind: 'planet', radiusKm: 3389.5, visualRadius: R(3389.5), color: '#e0744a',
    elements: { a: 1.52371034, e: 0.0933941, i: 1.84969142, node: 49.55953891, peri: -23.94362959, L0: -4.55343205, rate: century(19140.30268499) },
    rotationHours: 24.6229, pole: [352.9, 63.3], tilt: '25.19°',
    info: {
      type: 'Terrestrial planet', description: 'A cold desert world coloured by iron oxide, with giant volcanoes, a vast canyon system and seasonal polar caps.',
      diameter: '6,779 km', mass: '6.42 × 10²³ kg', distance: '227.9 million km (1.52 AU)', orbit: '687 days', rotation: '24 h 37 min',
      temperature: 'average ~−65 °C', moons: '2 (Phobos, Deimos)',
      facts: ['Olympus Mons rises about 22 km — the largest volcano known in the Solar System.', 'Valles Marineris stretches roughly 4,000 km.', 'Dust storms can grow to cover the whole planet.'],
    },
  },
  {
    id: 'jupiter', name: 'Jupiter', kind: 'planet', radiusKm: 69911, visualRadius: R(69911), color: '#d8b48a',
    elements: { a: 5.202887, e: 0.04838624, i: 1.30439695, node: 100.47390909, peri: 14.72847983, L0: 34.39644051, rate: century(3034.74612775) },
    rotationHours: 9.925, pole: [247.8, 87.8], tilt: '3.13°',
    info: {
      type: 'Gas giant', description: 'The largest planet, more than twice as massive as all the others combined, banded by fast jet streams and giant storms.',
      diameter: '139,820 km', mass: '1.898 × 10²⁷ kg', distance: '778.6 million km (5.20 AU)', orbit: '11.86 years', rotation: '9 h 56 min',
      temperature: '~−110 °C (cloud tops)', moons: '101 confirmed (as of 2026)',
      facts: ['The Great Red Spot is a storm wider than Earth that has raged for well over 150 years.', 'It has the shortest day of any planet.', 'The four Galilean moons were seen by Galileo in 1610.'],
    },
  },
  {
    id: 'saturn', name: 'Saturn', kind: 'planet', radiusKm: 58232, visualRadius: R(58232), color: '#e9d29a',
    elements: { a: 9.53667594, e: 0.05386179, i: 2.48599187, node: 113.66242448, peri: 92.59887831, L0: 49.95424423, rate: century(1222.49362201) },
    rotationHours: 10.656, pole: [79.5, 61.9], tilt: '26.73°',
    info: {
      type: 'Gas giant', description: 'A pale-gold gas giant encircled by a broad, bright system of icy rings.',
      diameter: '116,460 km', mass: '5.68 × 10²⁶ kg', distance: '1.43 billion km (9.54 AU)', orbit: '29.46 years', rotation: '~10.7 hours',
      temperature: '~−140 °C (cloud tops)', moons: '285 confirmed (as of 2026)',
      facts: ['Its average density is lower than water’s.', 'The main rings span roughly 280,000 km yet are mostly only tens of metres thick.', 'The Cassini Division is a ~4,600 km gap between the A and B rings.', 'A persistent hexagonal jet stream surrounds the north pole.'],
    },
  },
  {
    id: 'uranus', name: 'Uranus', kind: 'planet', radiusKm: 25362, visualRadius: R(25362), color: '#9fe3e8',
    elements: { a: 19.18916464, e: 0.04725744, i: 0.77263783, node: 74.01692503, peri: 170.9542763, L0: 313.23810451, rate: century(428.48202785) },
    rotationHours: 17.24, pole: [77.6, -7.7], tilt: '97.77° (rolls on its side)',
    info: {
      type: 'Ice giant', description: 'A pale cyan ice giant tipped onto its side, with narrow dark rings.',
      diameter: '50,724 km', mass: '8.68 × 10²⁵ kg', distance: '2.87 billion km (19.19 AU)', orbit: '84 years', rotation: '17 h 14 min (retrograde)',
      temperature: '~−195 °C', moons: '29 known',
      facts: ['Discovered by William Herschel in 1781.', 'Its extreme tilt gives each pole about 21 years of continuous daylight.', 'Methane in the atmosphere absorbs red light, giving the blue-green colour.'],
    },
  },
  {
    id: 'neptune', name: 'Neptune', kind: 'planet', radiusKm: 24622, visualRadius: R(24622), color: '#4d7dff',
    elements: { a: 30.06992276, e: 0.00859048, i: 1.77004347, node: 131.78422574, peri: 44.96476227, L0: -55.12002969, rate: century(218.45945325) },
    rotationHours: 16.11, pole: [319.3, 61.8], tilt: '28.32°',
    info: {
      type: 'Ice giant', description: 'The outermost planet: a deep-blue ice giant with the fastest winds measured on any planet.',
      diameter: '49,244 km', mass: '1.02 × 10²⁶ kg', distance: '4.50 billion km (30.07 AU)', orbit: '164.8 years', rotation: '16 h 6 min',
      temperature: '~−200 °C', moons: '16 known',
      facts: ['Winds exceed 2,000 km/h.', 'Its position was predicted mathematically before it was observed in 1846.', 'Voyager 2 saw a Great Dark Spot in 1989 that had vanished by 1994.'],
    },
  },

  // ---- moons ----
  moon('moon', 'Moon', 'earth', 1737.4, '#cfcfcf', 384399, 27.321661, 5.14, 4.7, 0, {
    type: 'Natural satellite of Earth', description: 'Earth’s only natural satellite, tidally locked so the same face always points toward us.',
    diameter: '3,475 km', mass: '7.35 × 10²² kg', distance: '384,400 km from Earth', orbit: '27.3 days', rotation: '27.3 days (synchronous)',
    temperature: '−173 °C to 127 °C', moons: '—', facts: ['The dark “maria” are ancient lava plains.', 'It recedes from Earth by about 3.8 cm per year.', 'Twelve people walked on it between 1969 and 1972.'],
  }),
  moon('phobos', 'Phobos', 'mars', 11.27, '#9b8b7e', 9376, 0.31891, 1.1, 2.4, 40, {
    type: 'Moon of Mars', description: 'A small, irregular, dark moon orbiting Mars faster than the planet rotates.', diameter: '~22 km', mass: '1.07 × 10¹⁶ kg',
    distance: '9,376 km from Mars', orbit: '7 h 39 min', rotation: 'synchronous', temperature: '~−40 °C (average)', moons: '—',
    facts: ['It rises in the west and sets in the east.', 'It is slowly spiralling inward toward Mars.'],
  }),
  moon('deimos', 'Deimos', 'mars', 6.2, '#a69787', 23463, 1.26244, 1.8, 3.6, 190, {
    type: 'Moon of Mars', description: 'The smaller, outer moon of Mars, with a comparatively smooth surface.', diameter: '~12 km', mass: '1.5 × 10¹⁵ kg',
    distance: '23,460 km from Mars', orbit: '30.3 hours', rotation: 'synchronous', temperature: '~−40 °C (average)', moons: '—',
    facts: ['Discovered, like Phobos, by Asaph Hall in 1877.'],
  }),
  moon('io', 'Io', 'jupiter', 1821.6, '#f2d36b', 421700, 1.769138, 0.04, 9.6, 20, {
    type: 'Galilean moon', description: 'The most volcanically active body known, kneaded by Jupiter’s tides.', diameter: '3,643 km', mass: '8.93 × 10²² kg',
    distance: '421,700 km from Jupiter', orbit: '1.77 days', rotation: 'synchronous', temperature: '~−143 °C (lava above 1,000 °C)', moons: '—',
    facts: ['Has hundreds of active volcanoes.', 'Plumes can rise hundreds of kilometres.'],
  }),
  moon('europa', 'Europa', 'jupiter', 1560.8, '#e6ddc8', 671034, 3.551181, 0.47, 12, 130, {
    type: 'Galilean moon', description: 'An ice-covered moon with a global ocean believed to lie beneath its cracked crust.', diameter: '3,122 km', mass: '4.80 × 10²² kg',
    distance: '671,000 km from Jupiter', orbit: '3.55 days', rotation: 'synchronous', temperature: '~−160 °C', moons: '—',
    facts: ['One of the most promising places to look for life beyond Earth.', 'NASA’s Europa Clipper launched in 2024 to study it.'],
  }),
  moon('ganymede', 'Ganymede', 'jupiter', 2634.1, '#b7aa9a', 1070412, 7.154553, 0.2, 15, 250, {
    type: 'Galilean moon', description: 'The largest moon in the Solar System — bigger than Mercury.', diameter: '5,268 km', mass: '1.48 × 10²³ kg',
    distance: '1.07 million km from Jupiter', orbit: '7.15 days', rotation: 'synchronous', temperature: '~−160 °C', moons: '—',
    facts: ['The only moon known to generate its own magnetic field.'],
  }),
  moon('callisto', 'Callisto', 'jupiter', 2410.3, '#8d8072', 1882709, 16.689017, 0.19, 18.8, 320, {
    type: 'Galilean moon', description: 'A dark, ancient, heavily cratered moon.', diameter: '4,821 km', mass: '1.08 × 10²³ kg',
    distance: '1.88 million km from Jupiter', orbit: '16.69 days', rotation: 'synchronous', temperature: '~−140 °C', moons: '—',
    facts: ['One of the most heavily cratered objects known.'],
  }),
  moon('enceladus', 'Enceladus', 'saturn', 252.1, '#f4f8ff', 237950, 1.370218, 0.02, 16, 75, {
    type: 'Moon of Saturn', description: 'A small, brilliantly white moon venting water-ice geysers from its south pole.', diameter: '504 km', mass: '1.08 × 10²⁰ kg',
    distance: '238,000 km from Saturn', orbit: '1.37 days', rotation: 'synchronous', temperature: '~−200 °C', moons: '—',
    facts: ['Its plumes feed Saturn’s E ring.', 'Cassini sampled a subsurface ocean through the plumes.'],
  }),
  moon('rhea', 'Rhea', 'saturn', 763.8, '#c9c4bc', 527108, 4.518212, 0.35, 19, 200, {
    type: 'Moon of Saturn', description: 'Saturn’s second-largest moon, an icy cratered world.', diameter: '1,527 km', mass: '2.31 × 10²¹ kg',
    distance: '527,000 km from Saturn', orbit: '4.52 days', rotation: 'synchronous', temperature: '−220 °C to −175 °C', moons: '—',
    facts: ['Discovered by Giovanni Cassini in 1672.'],
  }),
  moon('titan', 'Titan', 'saturn', 2574.7, '#d9a441', 1221870, 15.945, 0.33, 23, 310, {
    type: 'Moon of Saturn', description: 'The only moon with a thick atmosphere, with rivers, lakes and seas of liquid methane and ethane.', diameter: '5,150 km', mass: '1.35 × 10²³ kg',
    distance: '1.22 million km from Saturn', orbit: '15.95 days', rotation: 'synchronous', temperature: '~−179 °C', moons: '—',
    facts: ['The Huygens probe landed on it in 2005.', 'NASA’s Dragonfly rotorcraft is planned to explore it.'],
  }),
  moon('iapetus', 'Iapetus', 'saturn', 734.5, '#b5a793', 3560820, 79.3215, 15.5, 29, 100, {
    type: 'Moon of Saturn', description: 'A two-toned moon: one hemisphere dark as coal, the other bright as snow.', diameter: '1,469 km', mass: '1.81 × 10²¹ kg',
    distance: '3.56 million km from Saturn', orbit: '79.3 days', rotation: 'synchronous', temperature: '−183 °C to −143 °C', moons: '—',
    facts: ['A tall ridge runs along much of its equator.'],
  }),
  moon('triton', 'Triton', 'neptune', 1353.4, '#d8c6c0', 354759, 5.876854, 156.9, 8, 60, {
    type: 'Moon of Neptune', description: 'Neptune’s largest moon, orbiting backwards — probably a captured Kuiper belt object.', diameter: '2,707 km', mass: '2.14 × 10²² kg',
    distance: '354,800 km from Neptune', orbit: '5.88 days (retrograde)', rotation: 'synchronous', temperature: '~−235 °C', moons: '—',
    facts: ['Voyager 2 observed active nitrogen plumes in 1989.'],
  }),

  // ---- dwarf planets ----
  {
    id: 'pluto', name: 'Pluto', kind: 'dwarf', radiusKm: 1188.3, visualRadius: 1, color: '#d9bfa2',
    elements: { a: 39.48, e: 0.2488, i: 17.16, node: 110.3, peri: 224.07, L0: 238.6, rate: rate(247.9) },
    rotationHours: 153.29, pole: [312, -23], tilt: '~120°',
    info: { type: 'Dwarf planet (Kuiper belt)', description: 'A complex icy world with mountains of water ice and a vast nitrogen-ice plain.', diameter: '2,377 km', mass: '1.30 × 10²² kg',
      distance: '~39.5 AU average', orbit: '248 years', rotation: '6.39 days (retrograde)', temperature: '~−230 °C', moons: '5',
      facts: ['New Horizons flew past in July 2015.', 'Its largest moon, Charon, is half its diameter.'] },
  },
  {
    id: 'haumea', name: 'Haumea', kind: 'dwarf', radiusKm: 800, visualRadius: 0.85, color: '#e8e8ee',
    elements: { a: 43.1, e: 0.195, i: 28.2, node: 122.1, peri: 1.1, L0: 191, rate: rate(283) },
    rotationHours: 3.915, pole: [280, 30], tilt: 'not well constrained',
    info: { type: 'Dwarf planet (Kuiper belt)', description: 'An elongated, fast-spinning icy body with a thin ring.', diameter: '~1,600 km (longest axis ~2,100 km)', mass: '4.0 × 10²¹ kg',
      distance: '~43 AU average', orbit: '~283 years', rotation: '3.9 hours', temperature: '~−240 °C', moons: '2',
      facts: ['One of the fastest-rotating large objects known.', 'Its ring was discovered during a stellar occultation in 2017.'] },
  },
  {
    id: 'makemake', name: 'Makemake', kind: 'dwarf', radiusKm: 715, visualRadius: 0.8, color: '#d59a78',
    elements: { a: 45.4, e: 0.16, i: 29, node: 79.6, peri: 14.6, L0: 157, rate: rate(306) },
    rotationHours: 22.83, pole: [0, 70], tilt: 'not well constrained',
    info: { type: 'Dwarf planet (Kuiper belt)', description: 'A reddish icy world coated in frozen methane.', diameter: '~1,430 km', mass: '~3 × 10²¹ kg',
      distance: '~45 AU average', orbit: '~306 years', rotation: '~22.8 hours', temperature: '~−240 °C', moons: '1', facts: ['Discovered in 2005.'] },
  },
  {
    id: 'eris', name: 'Eris', kind: 'dwarf', radiusKm: 1163, visualRadius: 1, color: '#f0efe8',
    elements: { a: 67.8, e: 0.436, i: 44, node: 36, peri: 187.6, L0: 37, rate: rate(559) },
    rotationHours: 378.9, pole: [40, 30], tilt: 'not well constrained',
    info: { type: 'Dwarf planet (scattered disc)', description: 'A distant icy world, slightly smaller than Pluto but more massive.', diameter: '2,326 km', mass: '1.66 × 10²² kg',
      distance: '~68 AU average', orbit: '~559 years', rotation: '~15.8 days', temperature: '~−240 °C', moons: '1 (Dysnomia)',
      facts: ['Its discovery led to the 2006 definition of “planet”.'] },
  },

  // ---- comets ----
  comet('halley', 'Halley’s Comet', { a: 17.834, e: 0.96714, i: 162.26, node: 58.42, peri: 169.75, L0: 0, rate: 360 / 27509 }, 2446470.95, {
    type: 'Periodic comet (1P/Halley)', description: 'The most famous periodic comet, visible from Earth roughly every 75–76 years. Its tails only develop when it nears the Sun.',
    diameter: '~15 × 8 km nucleus', mass: '~2 × 10¹⁴ kg', distance: '0.59 AU (perihelion) to 35 AU', orbit: '~75–76 years', rotation: '~2.2 days', temperature: 'varies with distance', moons: '—',
    facts: ['Last perihelion: 1986. Next: 2061.', 'It orbits backwards relative to the planets.', 'Debris from it produces the Eta Aquariid and Orionid meteor showers.'],
  }),
  comet('encke', 'Comet Encke', { a: 2.215, e: 0.848, i: 11.8, node: 334.57, peri: 161.1, L0: 0, rate: 360 / 1205 }, 2460240.0, {
    type: 'Periodic comet (2P/Encke)', description: 'A short-period comet that returns every 3.3 years.', diameter: '~5 km nucleus', mass: 'not well measured',
    distance: '0.34 AU to 4.1 AU', orbit: '3.3 years', rotation: '~11 hours', temperature: 'varies with distance', moons: '—',
    facts: ['It is the parent body of the Taurid meteors.'],
  }),
  comet('churyumov', '67P/Churyumov–Gerasimenko', { a: 3.457, e: 0.641, i: 7.04, node: 50.14, peri: 62.9, L0: 0, rate: 360 / 2352 }, 2459521.0, {
    type: 'Jupiter-family comet', description: 'The two-lobed comet orbited by ESA’s Rosetta spacecraft.', diameter: '~4 km nucleus', mass: '1.0 × 10¹³ kg',
    distance: '1.21 AU to 5.7 AU', orbit: '6.4 years', rotation: '~12 hours', temperature: 'varies with distance', moons: '—',
    facts: ['The Philae lander touched down in 2014.'],
  }),
];

function moon(id: string, name: string, parent: string, radiusKm: number, color: string, aKm: number, periodDays: number, incl: number, visualDist: number, phase: number, info: BodyInfo): BodyDef {
  return {
    id, name, parent, radiusKm, color, info, kind: 'moon',
    visualRadius: Math.max(R(radiusKm), id === 'deimos' ? 0.16 : id === 'phobos' ? 0.22 : 0.42),
    orbit: { aKm, periodDays, incl, visualDist, phase },
    rotationHours: periodDays * 24, pole: [0, 90], tilt: 'tidally locked',
  };
}

/** Comet mean anomaly is zero at the given perihelion Julian date. */
function comet(id: string, name: string, el: Elements, perihelionJD: number, info: BodyInfo): BodyDef {
  return {
    id, name, kind: 'comet', radiusKm: id === 'halley' ? 5.5 : 2.4, visualRadius: 0.35, color: '#9fe8ff',
    elements: { ...el, L0: el.peri - el.rate * (perihelionJD - 2451545) },
    rotationHours: id === 'halley' ? 52.8 : 12, pole: [20, 40], tilt: '—', info,
  };
}

export const BODY: Record<string, BodyDef> = Object.fromEntries(BODIES.map((b) => [b.id, b]));
export const PLANET_IDS = BODIES.filter((b) => b.kind === 'planet').map((b) => b.id);
export const moonsOf = (id: string) => BODIES.filter((b) => b.parent === id);
