import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import land from 'world-atlas/land-50m.json';
import { CanvasTexture, LinearFilter, RepeatWrapping } from 'three';

/** [lat, lon] outlines are approximate and only drive surface colouring. */
const DESERTS: [number, number, number, number, number?][] = [
  // lat, lon, lat radius, lon radius, strength
  [23, 4, 9, 19], [23, 24, 9, 14], [20, -6, 8, 11], [23, 46, 9, 10], [19, 52, 6, 8], [33, 57, 6, 9], [27, 71, 4, 5],
  [42, 104, 5, 15], [39, 83, 3.5, 9], [44, 62, 5, 11, 0.8], [-23, 133, 9, 17], [-28, 122, 6, 8],
  [-24, -69, 9, 2.5], [-23, 21, 6, 7], [-25, 16, 7, 3], [32, -112, 7, 8, 0.85], [39, -116, 5, 5, 0.7],
  [28, -105, 6, 5, 0.7], [7, 46, 7, 6, 0.6], [34, 90, 4, 12, 0.7], [-44, -69, 8, 4, 0.7], [33, 40, 4, 8, 0.8],
];

const MOUNTAINS: [number, number][][] = [
  [[36, 72], [34, 77], [30, 81], [28, 86], [28, 92], [29, 96]],
  [[38, 74], [36, 83], [36, 92], [35, 100]],
  [[10, -74], [1, -78], [-10, -77], [-17, -69], [-24, -68], [-33, -70], [-42, -72], [-52, -73]],
  [[62, -142], [58, -130], [51, -118], [44, -111], [38, -106], [31, -106], [24, -104], [18, -98]],
  [[48, -123], [41, -122], [36, -118]],
  [[44, 7], [46.5, 10], [47, 14]],
  [[42.5, 43], [41, 48]],
  [[27, 56], [33, 49], [37, 45]],
  [[68, 66], [60, 59], [53, 58]],
  [[50, 87], [47, 93], [45, 100]],
  [[31, -8], [34, -2], [36, 6]],
  [[13, 38], [7, 38], [0, 36], [-8, 35]],
  [[41, -80], [36, -82]],
  [[-37, 148], [-28, 152], [-18, 146]],
  [[70, 130], [63, 140]],
];

/** name, lat, lon, relative brightness */
const CITIES: [number, number, number][] = [
  [35.7, 139.7, 1], [34.7, 135.5, .9], [37.6, 127, .9], [31.2, 121.5, 1], [39.9, 116.4, 1], [23.1, 113.3, 1], [22.5, 114.1, 1], [30.7, 104.1, .8],
  [30.6, 114.3, .7], [29.6, 106.5, .7], [25, 121.5, .8], [14.6, 121, .8], [-6.2, 106.8, .9], [1.35, 103.8, .8], [13.7, 100.5, .8], [10.8, 106.7, .7], [21, 105.8, .6],
  [3.1, 101.7, .7], [28.6, 77.2, 1], [19.1, 72.9, 1], [13.1, 80.3, .7], [12.97, 77.6, .8], [17.4, 78.5, .7], [22.6, 88.4, .8], [23, 72.6, .6], [23.8, 90.4, .8],
  [24.9, 67, .7], [31.5, 74.3, .7], [35.7, 51.4, .8], [33.3, 44.4, .6], [24.7, 46.7, .8], [25.2, 55.3, .8], [41, 29, .9], [55.75, 37.6, 1], [59.9, 30.3, .7],
  [50.45, 30.5, .6], [52.2, 21, .6], [52.5, 13.4, .8], [50.1, 8.7, .8], [51.2, 6.8, .9], [48.1, 11.6, .7], [48.86, 2.35, 1], [51.5, -0.12, 1], [53.5, -2.2, .8],
  [52.4, 4.9, .8], [50.85, 4.35, .7], [40.4, -3.7, .8], [41.4, 2.2, .7], [38.7, -9.1, .6], [45.5, 9.2, .8], [41.9, 12.5, .7], [40.85, 14.3, .6], [38, 23.7, .6],
  [59.3, 18, .5], [47.5, 19, .5], [44.4, 26.1, .5], [30, 31.2, 1], [31.2, 29.9, .6], [6.5, 3.4, .8], [5.6, -0.2, .4], [33.6, -7.6, .5], [36.8, 3, .5],
  [-1.3, 36.8, .5], [-4.3, 15.3, .4], [9, 38.7, .4], [-26.2, 28, .8], [-33.9, 18.4, .6], [40.7, -74, 1], [42.4, -71, .8], [39.95, -75.2, .8], [38.9, -77, .8],
  [41.9, -87.6, 1], [43.65, -79.4, .8], [45.5, -73.6, .7], [42.3, -83, .7], [33.75, -84.4, .8], [25.8, -80.2, .8], [28.5, -81.4, .6], [29.8, -95.4, .8],
  [32.8, -96.8, .8], [39.7, -105, .6], [33.4, -112, .7], [34, -118.2, 1], [37.6, -122.2, .9], [47.6, -122.3, .7], [49.3, -123.1, .6], [19.4, -99.1, 1],
  [20.7, -103.3, .6], [25.7, -100.3, .6], [4.7, -74.1, .7], [10.5, -66.9, .6], [-12, -77, .7], [-23.55, -46.6, 1], [-22.9, -43.2, .9], [-15.8, -47.9, .5],
  [-30, -51.2, .5], [-3.7, -38.5, .5], [-34.6, -58.4, .9], [-33.45, -70.7, .7], [-33.9, 151.2, .8], [-37.8, 145, .8], [-27.5, 153, .5], [-31.95, 115.9, .4],
  [-36.85, 174.8, .4], [43.2, 76.9, .4], [41.3, 69.3, .5], [56.8, 60.6, .4], [55, 82.9, .4], [43.1, 131.9, .3], [45.75, 126.6, .6], [41.8, 123.4, .6],
  [36, 120, .6], [34.3, 108.9, .6], [26, 119.3, .6], [28.2, 113, .5], [26.9, 80.9, .6], [21.15, 79.1, .5], [18.5, 73.9, .6], [9.9, 76.3, .5], [32, 35, .7],
];

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function createEarthMasks(width: number) {
  const w = width, h = width / 2;
  const X = (lon: number) => ((lon + 180) / 360) * w;
  const Y = (lat: number) => ((90 - lat) / 180) * h;
  const topo = land as unknown as Topology<{ land: GeometryCollection }>;
  const geo = feature(topo, topo.objects.land);

  const mask = canvas(w, h);
  const g = mask.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  for (const f of geo.features) {
    const geom = f.geometry;
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    for (const poly of polys) {
      g.beginPath();
      for (const ring of poly) {
        ring.forEach(([lon, lat], i) => (i ? g.lineTo(X(lon), Y(lat)) : g.moveTo(X(lon), Y(lat))));
        g.closePath();
      }
      g.fill('evenodd');
    }
  }

  const desert = canvas(w, h);
  const dg = desert.getContext('2d')!;
  for (const [lat, lon, rLat, rLon, s = 1] of DESERTS) {
    dg.save();
    dg.translate(X(lon), Y(lat));
    dg.scale((rLon / 360) * w * 1.35, (rLat / 180) * h * 1.35);
    const grad = dg.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, `rgba(255,255,255,${s})`);
    grad.addColorStop(0.6, `rgba(255,255,255,${s * 0.85})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    dg.fillStyle = grad;
    dg.beginPath();
    dg.arc(0, 0, 1, 0, Math.PI * 2);
    dg.fill();
    dg.restore();
  }

  const mount = canvas(w, h);
  const mg = mount.getContext('2d')!;
  mg.strokeStyle = '#fff';
  mg.lineCap = mg.lineJoin = 'round';
  mg.filter = `blur(${w / 420}px)`;
  mg.lineWidth = w / 130;
  for (const line of MOUNTAINS) {
    mg.beginPath();
    line.forEach(([lat, lon], i) => (i ? mg.lineTo(X(lon), Y(lat)) : mg.moveTo(X(lon), Y(lat))));
    mg.stroke();
  }
  // Tibetan plateau
  mg.fillStyle = 'rgba(255,255,255,0.65)';
  mg.beginPath();
  mg.ellipse(X(88), Y(33.5), (13 / 360) * w, (4 / 180) * h, 0, 0, Math.PI * 2);
  mg.fill();

  const blurred = canvas(w, h);
  const bg = blurred.getContext('2d')!;
  bg.filter = `blur(${w / 260}px)`;
  bg.drawImage(mask, 0, 0);

  const cities = canvas(w, h);
  const cg = cities.getContext('2d')!;
  cg.fillStyle = '#000';
  cg.fillRect(0, 0, w, h);
  cg.globalCompositeOperation = 'lighter';
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dot = (lat: number, lon: number, r: number, a: number) => {
    const grad = cg.createRadialGradient(X(lon), Y(lat), 0, X(lon), Y(lat), r);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    cg.fillStyle = grad;
    cg.fillRect(X(lon) - r, Y(lat) - r, r * 2, r * 2);
  };
  const unit = w / 2048;
  for (const [lat, lon, b] of CITIES) {
    dot(lat, lon, 7 * unit * (0.5 + b), 0.75 * b);
    for (let k = 0; k < 42 * b; k++) {
      const r = Math.pow(rand(), 1.6) * 6;
      const t = rand() * Math.PI * 2;
      dot(lat + Math.sin(t) * r, lon + (Math.cos(t) * r) / Math.cos((lat * Math.PI) / 180), (1.1 + rand() * 1.6) * unit, 0.25 + rand() * 0.45);
    }
  }

  // Greenland ice sheet and Arctic islands
  const ice = canvas(w, h);
  const ig = ice.getContext('2d')!;
  ig.fillStyle = '#fff';
  ig.filter = `blur(${w / 500}px)`;
  ig.beginPath();
  [[83, -35], [81, -20], [70, -26], [65, -40], [60, -44], [65, -52], [72, -54], [78, -68], [82, -55]].forEach(([lat, lon], i) =>
    i ? ig.lineTo(X(lon), Y(lat)) : ig.moveTo(X(lon), Y(lat)),
  );
  ig.fill();

  const pack = (r: HTMLCanvasElement, g2: HTMLCanvasElement, b: HTMLCanvasElement) => {
    const read = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, w, h).data;
    const rd = read(r), gd = read(g2), bd = read(b);
    const out = canvas(w, h);
    const octx = out.getContext('2d')!;
    const img = octx.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      // Source canvases are white-on-transparent or white-on-black: premultiply by alpha.
      img.data[i] = (rd[i] * rd[i + 3]) / 255;
      img.data[i + 1] = (gd[i] * gd[i + 3]) / 255;
      img.data[i + 2] = (bd[i] * bd[i + 3]) / 255;
      img.data[i + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    const t = new CanvasTexture(out);
    t.wrapS = RepeatWrapping;
    t.minFilter = LinearFilter;
    t.generateMipmaps = false;
    return t;
  };

  return { land: pack(mask, desert, mount), shelf: pack(blurred, cities, ice) };
}
