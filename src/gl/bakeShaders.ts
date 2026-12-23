import { NOISE } from './noise';

/**
 * Each body defines `vec4 surface(vec3 d, float lat, float lon)`:
 * rgb = display-space albedo, a = height (0.5 is the mean level).
 * Longitudes are east-positive, matching the sphere geometry used for rendering.
 */
export const BAKE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const HELPERS = /* glsl */ `
#define PI 3.14159265359
vec3 dirOf(float latDeg, float lonDeg){
  float la = radians(latDeg), lo = radians(lonDeg);
  return vec3(cos(la)*cos(lo), sin(la), -cos(la)*sin(lo));
}
/* Angular distance to a surface point in units of radius (degrees), with ragged edges. */
float spot(vec3 d, float latDeg, float lonDeg, float radDeg){
  return acos(clamp(dot(d, dirOf(latDeg,lonDeg)), -1.0, 1.0)) / radians(radDeg);
}
/* Shared edge noise: evaluated once per pixel, reused by every blob. */
float gRagged;
float blob(vec3 d, float latDeg, float lonDeg, float radDeg){
  float q = spot(d, latDeg, lonDeg, radDeg) + gRagged;
  return 1.0 - smoothstep(0.62, 1.22, q);
}
/* Cellular crater field: x = height, y = bright ejecta. */
vec2 craters(vec3 p, float density){
  vec3 i = floor(p), f = fract(p);
  vec2 acc = vec2(0.0);
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){
    vec3 g = vec3(float(x),float(y),float(z));
    vec3 r2 = hash33(i+g+41.7);
    if(r2.x > density) continue;
    vec3 o = hash33(i+g);
    float radius = 0.12 + 0.5*r2.y*r2.y;
    float q = length(g + o - f)/radius;
    if(q < 1.7){
      float bowl = q < 1.0 ? (q*q - 1.0)*0.9 : 0.0;
      float rim = exp(-pow((q-1.0)/0.2, 2.0))*0.45;
      acc.x += (bowl + rim)*radius;
      acc.y += step(0.9, r2.z)*exp(-q*q*0.9)*(0.6+0.8*r2.y);
    }
  }
  return acc;
}
`;

const MAIN = /* glsl */ `
varying vec2 vUv;
void main(){
  float lon = (vUv.x - 0.5)*2.0*PI;
  float lat = (vUv.y - 0.5)*PI;
  vec3 d = vec3(cos(lat)*cos(lon), sin(lat), -cos(lat)*sin(lon));
  gRagged = 0.75*fbm(d*3.3 + 2.0, 4) + 0.38*fbm(d*11.0, 5);
  gl_FragColor = surface(d, lat, lon);
}
`;

const SURFACES: Record<string, string> = {
  mercury: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float base = fbm(d*3.0, 6);
  vec2 a = craters(d*5.0, 0.55), b = craters(d*13.0, 0.6), c = craters(d*37.0, 0.6), e = craters(d*90.0, 0.5);
  float h = base*0.16 + a.x*0.32 + b.x*0.17 + c.x*0.09 + e.x*0.04;
  float caloris = spot(d, 30.0, 165.0, 23.0);
  h -= 0.08*(1.0-smoothstep(0.8,1.0,caloris)) - 0.05*exp(-pow((caloris-1.0)/0.08,2.0));
  vec3 col = mix(vec3(0.34,0.31,0.29), vec3(0.58,0.54,0.49), clamp(0.5+base*1.4,0.0,1.0));
  col += (a.y*0.12 + b.y*0.12 + c.y*0.08) * (0.7+0.6*snoise(d*40.0));
  col = mix(col, vec3(0.62,0.54,0.44), (1.0-smoothstep(0.7,1.0,caloris))*0.55);
  col *= 0.94 + 0.12*fbm(d*25.0,4) + h*0.25;
  return vec4(col, 0.5 + h*0.7);
}`,
  venusClouds: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  vec3 q = vec3(d.x, d.y*3.2, d.z);
  float w = fbm(q*1.6, 5);
  float v = fbm(q*1.8 + w*1.4 + vec3(0.0, abs(d.y)*2.0, 0.0), 6);
  float chevron = sin((abs(lat)*3.2 + lon*1.0 + w*2.5)*1.6)*0.5+0.5;
  vec3 col = mix(vec3(0.72,0.54,0.29), vec3(0.95,0.85,0.60), clamp(0.55+v*0.9,0.0,1.0));
  col = mix(col, vec3(0.99,0.94,0.79), smoothstep(0.55,1.0,abs(d.y))*0.6);
  col *= 0.9 + 0.13*chevron*(1.0-abs(d.y));
  return vec4(col, 0.5);
}`,
  venusSurface: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float plains = fbm(d*2.4, 6);
  float ishtar = blob(d, 68.0, 5.0, 24.0);
  float aphro = max(blob(d,-8.0,85.0,22.0), max(blob(d,-10.0,125.0,18.0), blob(d,-18.0,155.0,12.0)));
  float beta = blob(d, 30.0, -77.0, 14.0);
  float maxwell = 1.0 - smoothstep(0.2,1.0,spot(d,65.0,3.0,8.0));
  float high = max(ishtar, max(aphro, beta));
  float rough = ridged(d*11.0,5);
  float h = plains*0.12 + high*(0.18+rough*0.12) + maxwell*0.3 + craters(d*16.0,0.18).x*0.08;
  vec3 col = mix(vec3(0.42,0.19,0.07), vec3(0.78,0.45,0.17), clamp(0.45+plains*1.2+high*0.35,0.0,1.0));
  col = mix(col, vec3(0.95,0.75,0.42), maxwell*0.7);
  col *= 0.85 + 0.3*rough;
  return vec4(col, 0.45 + h*0.7);
}`,
  earth: /* glsl */ `
uniform sampler2D uLand;   // r = land, g = desert, b = mountains
uniform sampler2D uShelf;  // r = blurred land, g = city lights, b = ice
vec4 surface(vec3 d, float lat, float lon){
  vec2 uv = vUv + vec2(fbm(d*28.0,4), fbm(d*28.0+7.0,4))*0.0022;
  vec3 land = texture2D(uLand, uv).rgb;
  float shelf = texture2D(uShelf, uv).r;
  float iceMask = texture2D(uShelf, uv).b;
  float latDeg = degrees(lat), a = abs(latDeg);
  float n = fbm(d*4.0, 6), n2 = fbm(d*17.0, 5), n3 = fbm(d*60.0, 4);
  float isLand = smoothstep(0.42, 0.58, land.r);

  vec3 ocean = mix(vec3(0.012,0.055,0.150), vec3(0.018,0.090,0.215), clamp(0.5+n*1.2,0.0,1.0));
  ocean = mix(ocean, vec3(0.04,0.23,0.34), smoothstep(0.18,0.6,shelf)*(1.0-isLand));

  float aj = a + n*9.0;
  vec3 veg = mix(vec3(0.055,0.165,0.040), vec3(0.20,0.28,0.085), smoothstep(8.0,30.0,aj + n2*20.0));
  veg = mix(veg, vec3(0.30,0.29,0.14), smoothstep(0.05,0.35,n2+n*0.5));
  veg = mix(veg, vec3(0.075,0.140,0.065), smoothstep(46.0,56.0,aj));
  veg = mix(veg, vec3(0.34,0.30,0.22), smoothstep(62.0,69.0,aj));
  float desert = clamp(land.g*1.25 + n2*0.5*land.g, 0.0, 1.0);
  vec3 sand = mix(vec3(0.74,0.62,0.44), vec3(0.60,0.45,0.30), smoothstep(-0.35,0.55,n+n2*0.45+n3*0.4));
  vec3 col = mix(veg, sand, desert);
  float mount = land.b;
  float rock = ridged(d*34.0,5);
  col = mix(col, vec3(0.31,0.26,0.21), mount*0.7);
  col = mix(col, vec3(0.92,0.93,0.95), smoothstep(0.55,0.85, mount*rock + max(0.0,a-30.0)*0.004*mount)*0.9);
  col *= 0.88 + 0.28*n3 + 0.10*n2;

  float h = 0.5;
  if(isLand > 0.0) h = 0.52 + mount*rock*0.30 + n2*0.025 + n3*0.012;
  col = mix(ocean, col, isLand);

  // polar ice: Greenland, Antarctica and Arctic sea ice
  float ice = max(iceMask*isLand, step(latDeg,-62.0)*isLand);
  float seaIce = max(smoothstep(74.0,80.0, latDeg + n2*14.0), smoothstep(67.0,72.0,-latDeg + n2*10.0));
  ice = max(ice, seaIce);
  vec3 iceCol = vec3(0.86,0.90,0.94)*(0.92+0.14*n3+0.06*ridged(d*70.0,3));
  col = mix(col, iceCol, clamp(ice,0.0,1.0));
  return vec4(col, mix(0.5, h, step(0.5, isLand)));
}`,
  earthData: /* glsl */ `
uniform sampler2D uLand;
uniform sampler2D uShelf;
vec4 surface(vec3 d, float lat, float lon){
  vec2 uv = vUv + vec2(fbm(d*28.0,4), fbm(d*28.0+7.0,4))*0.0022;
  float land = smoothstep(0.42,0.58, texture2D(uLand, uv).r);
  float latDeg = degrees(lat), n2 = fbm(d*17.0, 5);
  float ice = max(texture2D(uShelf,uv).b*land, step(latDeg,-62.0)*land);
  ice = max(ice, max(smoothstep(74.0,80.0, latDeg+n2*14.0), smoothstep(67.0,72.0,-latDeg+n2*10.0)));
  float water = (1.0-land)*(1.0-clamp(ice,0.0,1.0));
  float lights = texture2D(uShelf, vUv).g;
  float grain = smoothstep(0.05,0.75, snoise(d*230.0)*0.5+0.5);
  float sprawl = smoothstep(0.55,0.95, snoise(d*120.0)*0.5+0.5) * texture2D(uShelf,uv).r;
  lights = clamp(lights*(0.35+1.1*grain) + sprawl*0.10*step(abs(latDeg),62.0), 0.0, 1.0)*land;
  return vec4(water, lights, 0.0, 1.0);
}`,
  earthClouds: /* glsl */ `
vec3 swirl(vec3 d, float latDeg, float lonDeg, float radius, float strength){
  vec3 c = dirOf(latDeg, lonDeg);
  float q = acos(clamp(dot(d,c),-1.0,1.0))/radians(radius);
  float ang = strength*exp(-q*q*1.6);
  float s = sin(ang), co = cos(ang);
  return d*co + cross(c,d)*s + c*dot(c,d)*(1.0-co);
}
vec4 surface(vec3 d, float lat, float lon){
  vec3 p = d;
  p = swirl(p, 48.0,-35.0, 20.0, 2.1); p = swirl(p, 52.0, 165.0, 18.0, 1.9);
  p = swirl(p,-50.0, 40.0, 22.0,-2.2); p = swirl(p,-55.0,-120.0, 20.0,-2.0);
  p = swirl(p, 17.0, 135.0, 11.0, 3.4); p = swirl(p,-48.0, 110.0, 19.0,-1.8);
  p = swirl(p, 45.0, 60.0, 14.0, 1.5);
  vec3 q = vec3(p.x, p.y*2.1, p.z);
  vec3 warp = vec3(fbm(q*2.0,4), fbm(q*2.0+5.0,4), fbm(q*2.0+9.0,4));
  float v = fbm(q*2.7 + warp*0.75, 8);
  float fine = fbm(q*19.0 + warp*1.2, 6);
  float a = abs(degrees(lat));
  float cover = 0.16*exp(-pow((degrees(lat)-6.0)/8.0,2.0)) + 0.22*exp(-pow((a-52.0)/14.0,2.0)) - 0.20*exp(-pow((a-24.0)/11.0,2.0));
  float c = smoothstep(-0.04, 0.72, v + cover + fine*0.42);
  c = mix(c, c*c, 0.35) + 0.10*smoothstep(0.1,0.7,fine + v*0.5);
  float eye = smoothstep(0.02,0.09, spot(d,17.0,135.0,11.0)*0.11/0.11*0.5);
  float storm = (1.0-smoothstep(0.15,0.75,spot(d,17.0,135.0,8.0)+fine*0.5));
  c = max(c, storm*0.95)*mix(1.0, eye, storm);
  return vec4(vec3(clamp(c,0.0,1.0)), 1.0);
}`,
  moon: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float base = fbm(d*3.0,6);
  float mare = 0.0;
  mare = max(mare, blob(d, 33.0,-16.0, 19.0)); // Imbrium
  mare = max(mare, blob(d, 28.0, 18.0, 11.5)); // Serenitatis
  mare = max(mare, blob(d,  8.0, 31.0, 13.0)); // Tranquillitatis
  mare = max(mare, blob(d, 17.0, 59.0,  8.5)); // Crisium
  mare = max(mare, blob(d, -8.0, 51.0, 11.0)); // Fecunditatis
  mare = max(mare, blob(d,-15.0, 35.0,  7.0)); // Nectaris
  mare = max(mare, blob(d,-21.0,-17.0, 12.0)); // Nubium
  mare = max(mare, blob(d,-24.0,-39.0,  7.0)); // Humorum
  mare = max(mare, blob(d, 18.0,-57.0, 24.0)); // Oceanus Procellarum
  mare = max(mare, blob(d, -2.0,-45.0, 17.0));
  mare = max(mare, blob(d, 57.0,  0.0,  9.0)); // Frigoris
  mare = max(mare, blob(d, 56.0, 28.0,  8.0));
  mare = max(mare, blob(d, 13.0,  4.0,  6.0)); // Vaporum
  vec2 a = craters(d*6.0,0.5), b = craters(d*16.0,0.6), c = craters(d*44.0,0.6), e = craters(d*110.0,0.5);
  float rough = 1.0 - mare*0.8;
  float h = base*0.1 + (a.x*0.28 + b.x*0.15)*rough + c.x*0.08 + e.x*0.035 - mare*0.09;
  vec3 col = vec3(0.62,0.61,0.59) + base*0.16 + fbm(d*19.0,4)*0.09;
  col = mix(col, vec3(0.30,0.30,0.31) + fbm(d*12.0,4)*0.10, mare*0.88);
  col += (a.y*0.08 + b.y*0.12 + c.y*0.10)*rough + h*0.2;
  // Tycho and Copernicus ray systems
  vec3 t = dirOf(-43.3,-11.4), cp = dirOf(9.6,-20.1);
  float qt = spot(d,-43.3,-11.4,70.0), qc = spot(d,9.6,-20.1,24.0);
  float rays = smoothstep(0.15,0.7, snoise(normalize(d - t*dot(d,t))*11.0))*(1.0-smoothstep(0.0,1.0,qt));
  float rays2 = smoothstep(0.1,0.7, snoise(normalize(d - cp*dot(d,cp))*9.0))*(1.0-smoothstep(0.0,1.0,qc));
  col += rays*0.14 + rays2*0.10;
  float ty = spot(d,-43.3,-11.4,2.4), co = spot(d,9.6,-20.1,2.6);
  col += exp(-ty*ty*0.7)*0.28 + exp(-co*co*0.7)*0.2;
  h += exp(-pow((ty-1.0)/0.25,2.0))*0.07 - (1.0-smoothstep(0.5,1.0,ty))*0.09;
  h += exp(-pow((co-1.0)/0.25,2.0))*0.07 - (1.0-smoothstep(0.5,1.0,co))*0.09;
  return vec4(col*0.92, 0.5 + h*0.75);
}`,
  mars: /* glsl */ `
float volcano(vec3 d, float la, float lo, float r, float height, inout float caldera){
  float q = spot(d,la,lo,r);
  caldera = max(caldera, 1.0-smoothstep(0.07,0.13,q));
  return height*pow(max(0.0,1.0-q),1.3) - height*0.3*(1.0-smoothstep(0.06,0.12,q));
}
vec4 surface(vec3 d, float lat, float lon){
  float latDeg = degrees(lat), lonDeg = degrees(lon);
  float n = fbm(d*2.6,6), n2 = fbm(d*11.0,5), n3 = fbm(d*45.0,4);
  float north = smoothstep(-6.0,26.0, latDeg + n*42.0);
  vec2 a = craters(d*6.0,0.45), b = craters(d*17.0,0.45), c = craters(d*50.0,0.4);
  float h = n*0.11 - north*0.09 + (a.x*0.17 + b.x*0.09)*(1.0-north*0.75) + c.x*0.04;
  float caldera = 0.0;
  h += volcano(d, 18.65,-133.8, 10.0, 0.42, caldera);   // Olympus Mons
  h += volcano(d, 11.9,-104.5, 6.0, 0.22, caldera);     // Ascraeus
  h += volcano(d,  1.5,-112.9, 5.5, 0.20, caldera);     // Pavonis
  h += volcano(d, -8.4,-120.1, 6.0, 0.22, caldera);     // Arsia
  h += volcano(d, 25.0, 147.2, 7.0, 0.18, caldera);     // Elysium
  h += (1.0-smoothstep(0.3,1.2,spot(d,0.0,-108.0,32.0)))*0.07; // Tharsis bulge
  // Valles Marineris
  float t = clamp((lonDeg + 98.0)/58.0, 0.0, 1.0);
  float vlat = -7.5 - 6.0*sin(t*3.0) + 3.0*snoise(d*14.0);
  float along = smoothstep(-102.0,-94.0,lonDeg)*(1.0-smoothstep(-48.0,-36.0,lonDeg));
  float canyon = along*(1.0-smoothstep(0.3,2.6, abs(latDeg - vlat + snoise(d*40.0)*0.45 + n3*0.6)));
  h -= canyon*0.17;
  float hellas = spot(d,-42.0,70.0,19.0);
  h -= (1.0-smoothstep(0.4,1.05,hellas))*0.14;

  vec3 col = mix(vec3(0.53,0.29,0.18), vec3(0.76,0.50,0.32), clamp(0.5+n*0.8+n2*0.75+n3*0.35,0.0,1.0));
  float dark = 0.0;
  dark = max(dark, blob(d, 10.0, 69.0, 15.0));   // Syrtis Major
  dark = max(dark, blob(d,-22.0, 25.0, 22.0));
  dark = max(dark, blob(d,-28.0,-35.0, 24.0));
  dark = max(dark, blob(d, 46.0,-25.0, 20.0));   // Acidalium
  dark = max(dark, blob(d,-30.0,135.0, 28.0));
  dark = max(dark, blob(d,-25.0,100.0, 16.0));
  dark = max(dark, blob(d,  0.0,  5.0, 12.0));
  dark = max(dark, blob(d,-35.0,-150.0, 26.0));
  col = mix(col, vec3(0.30,0.17,0.12), dark*(0.55+0.4*clamp(n2*2.0+0.4,0.0,1.0)));
  col = mix(col, vec3(0.83,0.62,0.43), 1.0-smoothstep(0.55,1.0,hellas));
  col = mix(col, vec3(0.34,0.14,0.08), canyon*0.7);
  col = mix(col, vec3(0.45,0.22,0.13), caldera*0.8);
  col *= 0.86 + 0.30*n3 + h*0.55 + (a.x+b.x+c.x*0.6)*0.35;
  col += (a.y+b.y)*0.05;
  float cap = max(smoothstep(78.0,81.0, latDeg + n2*9.0), smoothstep(80.0,83.0, -latDeg + n2*11.0 + n3*4.0));
  col = mix(col, vec3(0.93,0.91,0.89), cap);
  return vec4(col, 0.5 + h*0.62);
}`,
  jupiter: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float y = d.y;
  float turb = fbm(vec3(d.x, d.y*5.0, d.z)*3.0, 6);
  float fine = fbm(vec3(d.x, d.y*7.0, d.z)*11.0, 5);
  float festoon = snoise(vec3(d.x*6.0, d.y*16.0, d.z*6.0) + turb*2.0);
  float latDeg = degrees(lat) + turb*3.6 + fine*1.6 + festoon*0.8;
  vec3 zone = vec3(0.90,0.86,0.76), belt = vec3(0.62,0.42,0.27), dbelt = vec3(0.47,0.29,0.20), tan_ = vec3(0.79,0.66,0.48), pole = vec3(0.34,0.35,0.37);
  vec3 col = zone;
  #define BAND(c0, w, cc, s) col = mix(col, cc, s*(1.0-smoothstep(w*0.6, w*1.35, abs(latDeg-(c0)))));
  BAND(0.0, 3.0, vec3(0.93,0.84,0.66), 0.8)
  BAND(11.5, 5.0, dbelt, 0.95)     // North Equatorial Belt
  BAND(-13.0, 6.2, belt, 0.9)      // South Equatorial Belt
  BAND(-10.0, 1.6, dbelt, 0.8)
  BAND(22.0, 3.6, tan_, 0.7)
  BAND(27.0, 2.6, belt, 0.85)      // North Temperate Belt
  BAND(-30.0, 3.0, belt, 0.8)
  BAND(36.0, 2.2, tan_, 0.9)
  BAND(-40.0, 2.4, tan_, 0.85)
  BAND(45.0, 2.2, belt, 0.6)
  BAND(-49.0, 2.0, belt, 0.6)
  col *= 0.93 + 0.10*sin(latDeg*0.95) + 0.05*sin(latDeg*2.3);
  float polar = smoothstep(46.0,66.0,abs(degrees(lat))+turb*9.0);
  col = mix(col, pole + fine*0.25 + 0.07*snoise(d*24.0), polar);
  col += fine*0.17*(1.0-polar) + festoon*0.045;
  float eddy = smoothstep(0.35,0.75, snoise(vec3(d.x*14.0,d.y*30.0,d.z*14.0)+fine*3.0));
  col = mix(col, vec3(0.96,0.93,0.86), eddy*0.22*(1.0-polar));
  // white ovals in the south
  for(int i=0;i<6;i++){
    float q = spot(d*vec3(1.0,1.0,1.0), -41.0, float(i)*57.0+13.0, 2.4);
    col = mix(col, vec3(0.95,0.94,0.90), 1.0-smoothstep(0.6,1.1,q+fine*0.6));
  }
  return vec4(col, 0.5);
}`,
  saturn: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float turb = fbm(vec3(d.x, d.y*7.0, d.z)*3.0, 5);
  float latDeg = degrees(lat) + turb*1.8;
  vec3 col = vec3(0.87,0.77,0.55);
  col = mix(col, vec3(0.93,0.85,0.66), 1.0-smoothstep(5.0,12.0,abs(latDeg)));
  col = mix(col, vec3(0.72,0.59,0.39), 0.7*(1.0-smoothstep(2.0,6.0,abs(abs(latDeg)-18.0))));
  col = mix(col, vec3(0.78,0.66,0.45), 0.6*(1.0-smoothstep(2.0,5.0,abs(abs(latDeg)-33.0))));
  col = mix(col, vec3(0.62,0.55,0.42), smoothstep(48.0,66.0,abs(latDeg)));
  col *= 0.95 + 0.055*sin(latDeg*0.85) + 0.035*sin(latDeg*2.1) + 0.025*sin(latDeg*4.7) + turb*0.09;
  // north polar hexagon
  float colat = 90.0 - degrees(lat);
  float seg = PI/3.0;
  float hexR = cos(seg*0.5)/cos(mod(lon, seg) - seg*0.5);
  float hex = colat/(13.0*hexR);
  col = mix(col, vec3(0.42,0.47,0.52), 1.0-smoothstep(0.95,1.02,hex));
  col = mix(col, vec3(0.86,0.76,0.55), exp(-pow((hex-1.03)/0.05,2.0))*step(0.0,lat));
  col = mix(col, vec3(0.30,0.34,0.40), 1.0-smoothstep(2.0,5.0,colat));
  return vec4(col, 0.5);
}`,
  uranus: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float turb = fbm(vec3(d.x, d.y*6.0, d.z)*2.2, 4);
  float latDeg = degrees(lat) + turb*3.0;
  vec3 col = vec3(0.61,0.84,0.86);
  col = mix(col, vec3(0.73,0.90,0.90), smoothstep(40.0,70.0,latDeg));
  col *= 0.97 + 0.025*sin(latDeg*0.55) + 0.012*sin(latDeg*1.7) + turb*0.03;
  float cloud = smoothstep(0.55,0.85, snoise(vec3(d.x*5.0,d.y*18.0,d.z*5.0)))*(1.0-smoothstep(5.0,12.0,abs(latDeg-38.0)));
  col = mix(col, vec3(0.93,0.98,0.98), cloud*0.5);
  return vec4(col, 0.5);
}`,
  neptune: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float turb = fbm(vec3(d.x, d.y*5.0, d.z)*2.4, 5);
  float latDeg = degrees(lat) + turb*5.0;
  vec3 col = vec3(0.19,0.37,0.78);
  col = mix(col, vec3(0.13,0.26,0.62), 1.0-smoothstep(6.0,16.0,abs(latDeg+48.0)));
  col = mix(col, vec3(0.27,0.50,0.88), 1.0-smoothstep(4.0,22.0,abs(latDeg)));
  col *= 0.95 + 0.06*sin(latDeg*0.7) + turb*0.14;
  float streak = smoothstep(0.35,0.85, fbm(vec3(d.x*4.0,d.y*26.0,d.z*4.0)+turb, 4));
  float where_ = (1.0-smoothstep(3.0,9.0,abs(latDeg+27.0))) + (1.0-smoothstep(3.0,8.0,abs(latDeg-24.0)))*0.7;
  col = mix(col, vec3(0.92,0.96,1.0), clamp(streak*where_,0.0,1.0)*0.75);
  return vec4(col, 0.5);
}`,
  io: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*3.0,6), n2 = fbm(d*9.0,5);
  vec3 col = mix(vec3(0.93,0.80,0.33), vec3(0.96,0.92,0.66), smoothstep(-0.2,0.35,n));
  col = mix(col, vec3(0.78,0.45,0.16), smoothstep(0.05,0.4,n2));
  col = mix(col, vec3(0.55,0.36,0.22), smoothstep(52.0,75.0,abs(degrees(lat))+n2*20.0));
  float h = n*0.06 + ridged(d*14.0,4)*0.03;
  float lats[7] = float[](-19.0, 13.0, 2.0, 45.0, -30.0, 24.0, -50.0);
  float lons[7] = float[](50.0, -50.0, -160.0, 100.0, -100.0, 150.0, -20.0);
  for(int i=0;i<7;i++){
    float q = spot(d, lats[i], lons[i], 9.0) + n2*0.5;
    col = mix(col, vec3(0.82,0.30,0.09), exp(-pow((q-0.75)/0.22,2.0))*0.85);
    col = mix(col, vec3(0.08,0.05,0.03), 1.0-smoothstep(0.18,0.34,q));
  }
  vec2 c = craters(d*13.0,0.45);
  col = mix(col, vec3(0.20,0.11,0.05), clamp(-c.x*3.0,0.0,1.0)*0.8);
  return vec4(col, 0.5 + h);
}`,
  europa: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*3.0,6);
  vec3 col = mix(vec3(0.90,0.89,0.84), vec3(0.72,0.62,0.48), smoothstep(-0.05,0.4,fbm(d*2.2+4.0,5)));
  vec3 w = vec3(fbm(d*2.0,4), fbm(d*2.0+3.0,4), fbm(d*2.0+6.0,4));
  float l1 = 1.0-smoothstep(0.0,0.05, abs(snoise(d*3.2 + w*1.2)));
  float l2 = 1.0-smoothstep(0.0,0.045, abs(snoise(d*6.5 + w*1.6 + 11.0)));
  float l3 = 1.0-smoothstep(0.0,0.05, abs(snoise(d*13.0 + w*2.0 + 23.0)));
  float lines = max(l1, max(l2*0.75, l3*0.45));
  col = mix(col, vec3(0.53,0.29,0.18), lines*0.75);
  float chaos = smoothstep(0.25,0.55, fbm(d*5.0+13.0,4));
  col = mix(col, vec3(0.60,0.47,0.34), chaos*0.6);
  col *= 0.95 + 0.14*fbm(d*30.0,3) + n*0.05;
  return vec4(col, 0.5 + lines*0.015 + chaos*ridged(d*40.0,3)*0.02);
}`,
  ganymede: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*2.4,6);
  float dark = smoothstep(-0.22,0.30, fbm(d*2.0+9.0,6));
  float grooves = ridged(vec3(d.x*9.0, d.y*26.0, d.z*9.0) + fbm(d*3.0,4)*4.0, 3);
  vec3 col = mix(vec3(0.61,0.58,0.53) + (grooves-0.5)*0.20, vec3(0.40,0.36,0.31), dark);
  vec2 a = craters(d*9.0,0.45), b = craters(d*30.0,0.5);
  col += a.y*0.28 + b.y*0.2 + n*0.08;
  col = mix(col, vec3(0.85,0.86,0.88), smoothstep(52.0,68.0,abs(degrees(lat))+n*18.0)*0.55);
  return vec4(col, 0.5 + a.x*0.12 + b.x*0.06 + grooves*(1.0-dark)*0.03);
}`,
  callisto: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*3.0,6);
  vec2 a = craters(d*7.0,0.6), b = craters(d*20.0,0.7), c = craters(d*55.0,0.6);
  vec3 col = vec3(0.24,0.21,0.18) + n*0.09;
  col += a.y*0.28 + b.y*0.28 + c.y*0.2;
  col += max(0.0, a.x)*0.5 + max(0.0,b.x)*0.7 + max(0.0,c.x)*0.6;
  float v = spot(d,15.0,-55.0,20.0);
  col += exp(-v*v*2.0)*0.28 + (0.5+0.5*sin(v*34.0))*exp(-v*v)*0.07;
  return vec4(col, 0.5 + a.x*0.2 + b.x*0.11 + c.x*0.05);
}`,
  titan: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(vec3(d.x,d.y*3.0,d.z)*2.0,5);
  vec3 col = mix(vec3(0.76,0.52,0.19), vec3(0.88,0.67,0.29), clamp(0.5+n,0.0,1.0));
  col *= 1.0 - 0.22*smoothstep(45.0,75.0, degrees(lat)+n*10.0);
  col *= 0.96 + 0.05*sin(degrees(lat)*0.12);
  return vec4(col, 0.5);
}`,
  enceladus: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*4.0,6);
  float young = smoothstep(-20.0,-55.0, degrees(lat)+n*30.0);
  vec2 a = craters(d*9.0,0.5), b = craters(d*28.0,0.5);
  vec3 col = vec3(0.93,0.95,0.97) + n*0.06 + (a.x+b.x)*0.12;
  float cracks = 1.0-smoothstep(0.0,0.06, abs(snoise(d*7.0 + fbm(d*3.0,4)*2.0)));
  col = mix(col, vec3(0.66,0.80,0.88), cracks*0.5);
  float stripes = 0.0;
  if(degrees(lat) < -62.0){
    for(int i=0;i<4;i++){
      float off = (float(i)-1.5)*0.13 + snoise(d*9.0)*0.025;
      stripes = max(stripes, (1.0-smoothstep(0.008,0.028,abs(d.x - off)))*(1.0-smoothstep(0.3,0.45,abs(d.z))));
    }
  }
  col = mix(col, vec3(0.36,0.66,0.82), stripes);
  return vec4(col, 0.5 + (a.x*0.1+b.x*0.05)*(1.0-young) - stripes*0.03);
}`,
  rhea: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*3.0,6);
  vec2 a = craters(d*7.0,0.6), b = craters(d*19.0,0.65), c = craters(d*50.0,0.55);
  vec3 col = vec3(0.66,0.65,0.62) + n*0.1 + a.y*0.2 + b.y*0.18 + (a.x+b.x)*0.12;
  float wisps = (1.0-smoothstep(0.0,0.07,abs(snoise(d*4.0+n*3.0))))*smoothstep(0.0,0.5,-d.z);
  col += wisps*0.16;
  return vec4(col, 0.5 + a.x*0.22 + b.x*0.12 + c.x*0.05);
}`,
  iapetus: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*3.0,6), n2 = fbm(d*12.0,4);
  vec2 a = craters(d*8.0,0.55), b = craters(d*24.0,0.55);
  float lead = smoothstep(-0.12,0.18, d.z + n*0.55 + n2*0.25 - abs(d.y)*0.35);
  vec3 col = mix(vec3(0.86,0.84,0.80), vec3(0.17,0.12,0.08), lead);
  col *= 0.92 + 0.2*n2 + (a.x+b.x)*0.2;
  float ridge = exp(-pow(degrees(lat)/2.2,2.0))*lead;
  return vec4(col, 0.5 + a.x*0.2 + b.x*0.1 + ridge*0.14);
}`,
  triton: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*3.0,6), latDeg = degrees(lat);
  float cant = abs(snoise(d*17.0 + fbm(d*8.0,3)*1.5));
  vec3 col = mix(vec3(0.66,0.60,0.58), vec3(0.78,0.73,0.70), cant);
  col *= 0.93 + 0.12*n;
  float cap = smoothstep(5.0,-20.0, latDeg + n*30.0);
  col = mix(col, vec3(0.90,0.77,0.71) + fbm(d*16.0,4)*0.1, cap);
  float streak = smoothstep(0.45,0.8, snoise(vec3(d.x*22.0, d.y*7.0, d.z*22.0)))*cap;
  col = mix(col, vec3(0.38,0.30,0.29), streak*0.55);
  float h = (1.0-smoothstep(0.0,0.15,cant))*0.05*(1.0-cap);
  return vec4(col, 0.5 - h + n*0.04);
}`,
  pluto: /* glsl */ `
vec4 surface(vec3 d, float lat, float lon){
  float n = fbm(d*3.0,6), n2 = fbm(d*13.0,5);
  vec2 a = craters(d*9.0,0.4), b = craters(d*28.0,0.4);
  vec3 col = mix(vec3(0.62,0.47,0.33), vec3(0.83,0.73,0.60), clamp(0.5+n*1.4,0.0,1.0));
  col = mix(col, vec3(0.90,0.86,0.80), smoothstep(48.0,70.0, degrees(lat)+n*26.0));
  float belton = blob(d,-8.0, 100.0, 34.0) + blob(d,-12.0,135.0,18.0);
  col = mix(col, vec3(0.22,0.11,0.07), clamp(belton,0.0,1.0));
  float heart = max(blob(d, 22.0,178.0, 22.0), max(blob(d, 5.0,-162.0, 14.0), blob(d,-8.0,-170.0,13.0)));
  float cells = 1.0-smoothstep(0.0,0.08,abs(snoise(d*22.0)));
  col = mix(col, vec3(0.95,0.92,0.86) - cells*0.07, heart);
  float mask = 1.0 - heart;
  col += ((a.x+b.x)*0.15 + n2*0.1)*mask;
  return vec4(col, 0.5 + (a.x*0.12 + b.x*0.06 + ridged(d*14.0,4)*0.05)*mask - heart*0.03);
}`,
  rock: /* glsl */ `
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform float uSeed;
uniform float uCraters;
vec4 surface(vec3 d, float lat, float lon){
  vec3 p = d + uSeed;
  float n = fbm(p*2.6,6), n2 = fbm(p*11.0,5);
  vec2 a = craters(p*5.0,uCraters), b = craters(p*15.0,uCraters), c = craters(p*42.0,uCraters);
  vec3 col = mix(uColorA, uColorB, clamp(0.5+n*1.5+n2*0.5,0.0,1.0));
  col *= 0.9 + 0.2*n2 + (a.x+b.x)*0.25;
  col += (a.y+b.y)*0.08;
  return vec4(col, 0.5 + n*0.07 + a.x*0.22 + b.x*0.12 + c.x*0.05);
}`,
};

export function bakeFragment(name: string): string {
  return `precision highp float;\n${NOISE}\n${HELPERS}\nvarying vec2 vUv;\n${SURFACES[name]}\n${MAIN.replace('varying vec2 vUv;', '')}`;
}
