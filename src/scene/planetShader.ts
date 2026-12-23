import { NOISE } from '../gl/noise';

/** Analytic eclipse shadows: each occluder is (centre, penumbra) + (umbra, depth, redness). */
export const ECLIPSE = /* glsl */ `
uniform vec4 uOcc[4];
uniform vec4 uOccP[4];
uniform int uOccCount;
vec3 eclipseLight(vec3 P, vec3 L){
  vec3 light = vec3(1.0);
  for(int i=0;i<4;i++){
    if(i >= uOccCount) break;
    vec3 v = uOcc[i].xyz - P;
    float t = dot(v, L);
    if(t <= 0.0) continue;
    float perp = length(v - L*t);
    float s = (1.0 - smoothstep(uOccP[i].x, uOcc[i].w, perp)) * uOccP[i].y;
    vec3 umbra = mix(vec3(0.04), vec3(0.20,0.050,0.016), uOccP[i].z);
    light *= mix(vec3(1.0), umbra, s);
  }
  return light;
}
`;

export const PLANET_VERTEX = /* glsl */ `
uniform sampler2D uMap;
uniform float uDisp;
varying vec2 vUv;
varying vec3 vObj;
varying vec3 vObjNormal;
varying vec3 vWorld;
void main(){
  vUv = uv;
  vec3 p = position;
  if(uDisp > 0.0) p *= 1.0 + (textureLod(uMap, uv, 1.0).a - 0.5)*uDisp;
  vObj = normalize(position);
  vObjNormal = normal;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

export const PLANET_FRAGMENT = /* glsl */ `
precision highp float;
#define PI 3.14159265359
uniform mat4 modelMatrix;
uniform sampler2D uMap;
uniform float uBump;
uniform float uTime;
uniform vec3 uSunPos;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uAmbient;
uniform float uWrap;
uniform vec3 uAtmColor;
uniform float uAtm;
uniform sampler2D uRingMap;
uniform vec3 uRingNormal;
uniform vec2 uRingRange;
uniform float uRingOn;
uniform float uWind;
uniform float uGain;
#ifdef EARTH
uniform sampler2D uData;
uniform sampler2D uClouds;
uniform float uCloudShift;
#endif
#ifdef STORM
uniform vec4 uSpot;
uniform vec3 uSpotColor;
uniform vec3 uSpotCore;
uniform float uCollar;
#endif
varying vec2 vUv;
varying vec3 vObj;
varying vec3 vObjNormal;
varying vec3 vWorld;
${NOISE}
${ECLIPSE}
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }

vec4 surfaceSample(){
#ifdef GAS
  float y = vObj.y;
  float wind = uWind*(sin(y*17.0)*0.8 + 0.9*exp(-y*y*40.0));
  float T = 70.0;
  float p1 = fract(uTime/T), p2 = fract(uTime/T + 0.5);
  vec2 wob = vec2(snoise(vObj*vec3(9.0,22.0,9.0) + uTime*0.015), snoise(vObj*vec3(11.0,26.0,11.0) - uTime*0.012))*vec2(0.0035,0.0018);
  vec4 a = texture(uMap, vUv + wob + vec2(wind*(p1-0.5)*T, 0.0));
  vec4 b = texture(uMap, vUv + wob + vec2(wind*(p2-0.5)*T + 0.011, 0.0));
  return mix(a, b, abs(p1-0.5)*2.0);
#else
  return texture(uMap, vUv);
#endif
}

void main(){
  vec4 tex = surfaceSample();
  vec3 albedo = lin(tex.rgb);
  vec3 nObj = normalize(vObjNormal);
  float camDist = length(cameraPosition - vWorld)/uRadius;

  // bump from the baked height channel
  if(uBump > 0.0){
    vec2 texel = 1.0/vec2(textureSize(uMap, 0));
    float hx = texture(uMap, vUv + vec2(texel.x,0.0)).a - texture(uMap, vUv - vec2(texel.x,0.0)).a;
    float hy = texture(uMap, vUv + vec2(0.0,texel.y)).a - texture(uMap, vUv - vec2(0.0,texel.y)).a;
    float lat = (vUv.y-0.5)*PI, lon = (vUv.x-0.5)*2.0*PI;
    vec3 east = vec3(-sin(lon), 0.0, -cos(lon));
    vec3 north = vec3(-sin(lat)*cos(lon), cos(lat), sin(lat)*sin(lon));
    float dx = hx/(4.0*PI*texel.x*max(cos(lat),0.12));
    float dy = hy/(2.0*PI*texel.y);
    nObj = normalize(nObj - uBump*(dx*east + dy*north));
  }

#ifdef DETAIL
  if(camDist < 0.9){
    float k = 1.0 - smoothstep(0.25, 0.9, camDist);
    float g = snoise(vObj*420.0)*0.6 + snoise(vObj*1300.0)*0.4;
    albedo *= 1.0 + g*0.22*k;
  }
#endif

#ifdef STORM
  {
    float lat = asin(clamp(vObj.y,-1.0,1.0)), lon = atan(-vObj.z, vObj.x);
    float dlon = atan(sin(lon-uSpot.y), cos(lon-uSpot.y));
    vec2 q = vec2(dlon*cos(lat)/uSpot.z, (lat-uSpot.x)/uSpot.w);
    float r = length(q);
    if(r < 1.6){
      float ang = uTime*0.22 + (1.0-min(r,1.0))*2.4;
      vec2 s = mat2(cos(ang), -sin(ang), sin(ang), cos(ang))*q;
      float n1 = snoise(vec3(s*vec2(1.6,2.3), uTime*0.015)), n2 = fbm(vec3(s*4.0, 3.0 + uTime*0.01), 4);
      float core = 1.0 - smoothstep(0.72, 1.06, r + n1*0.09);
      vec3 c = mix(uSpotColor, uSpotCore, clamp(smoothstep(0.85,0.0,r)*0.8 + n1*0.25, 0.0, 1.0));
      c *= 0.97 + 0.24*n2 + 0.025*sin(r*26.0 + n1*5.0);
      albedo = mix(albedo, lin(c), core);
      albedo = mix(albedo, lin(vec3(0.92,0.87,0.77)), exp(-pow((r-1.18)/0.15,2.0))*uCollar*(0.7+0.3*n2));
    }
  }
#endif

#ifdef DUST
  {
    vec3 p = vObj*2.6 + vec3(uTime*0.014, 0.0, uTime*0.009);
    float s = snoise(p) + 0.5*snoise(p*3.1 - uTime*0.03) + 0.2*snoise(p*9.0 + uTime*0.05);
    float storm = smoothstep(0.15, 1.35, s)*(1.0 - smoothstep(0.55,0.85,abs(vObj.y)));
    albedo = mix(albedo, lin(vec3(0.85,0.58,0.36)), storm*0.5);
    nObj = normalize(mix(nObj, vObj, storm*0.8));
  }
#endif

  vec3 N = normalize(mat3(modelMatrix)*nObj);
  vec3 Ng = normalize(mat3(modelMatrix)*normalize(vObjNormal));
  vec3 L = normalize(uSunPos - vWorld);
  vec3 V = normalize(cameraPosition - vWorld);
  float ndlG = dot(Ng, L);
  float diff = clamp((dot(N,L) + uWrap)/(1.0 + uWrap), 0.0, 1.0)*smoothstep(-0.10 - uWrap, 0.10, ndlG);

  vec3 light = eclipseLight(vWorld, L);
  if(uRingOn > 0.5){
    float denom = dot(L, uRingNormal);
    if(abs(denom) > 1e-4){
      float t = dot(uCenter - vWorld, uRingNormal)/denom;
      if(t > 0.0){
        float r = length(vWorld + L*t - uCenter)/uRadius;
        float u = (r - uRingRange.x)/(uRingRange.y - uRingRange.x);
        if(u > 0.0 && u < 1.0) light *= 1.0 - 0.88*texture(uRingMap, vec2(u,0.5)).a;
      }
    }
  }

  float sunE = 2.1*uGain;
  vec3 col = albedo*(sunE*diff*light + uAmbient);
  float day = smoothstep(-0.18, 0.25, ndlG);

#ifdef EARTH
  {
    float water = texture(uData, vUv).r;
    float lights = texture(uData, vUv).g;
    float cloud = texture(uClouds, vUv + vec2(uCloudShift, 0.0)).r;
    col *= 1.0 - 0.45*cloud*day;
    // ocean glint: GGX with a gently moving swell
    vec3 wave = vec3(snoise(vObj*110.0 + uTime*0.10), snoise(vObj*110.0 - uTime*0.08 + 5.0), snoise(vObj*110.0 + 11.0));
    vec3 Nw = normalize(Ng + wave*0.012*(1.0 - smoothstep(0.3, 2.5, camDist)));
    vec3 H = normalize(L + V);
    float nh = max(dot(Nw,H),0.0), nv = max(dot(Nw,V),0.001), nl = max(dot(Nw,L),0.0);
    float a2 = 0.030;
    float D = a2/(PI*pow(nh*nh*(a2-1.0)+1.0, 2.0));
    float F = 0.02 + 0.98*pow(1.0 - max(dot(V,H),0.0), 5.0);
    float spec = min(D*F/(4.0*nv + 0.15), 3.0)*nl;
    col += vec3(1.0,0.88,0.68)*spec*water*(1.0-cloud)*light*5.0;
    float night = smoothstep(0.08, -0.18, ndlG);
    col += vec3(1.0,0.66,0.30)*pow(lights,1.25)*night*2.6*(1.0 - cloud*0.75);
  }
#endif

#ifdef VOLCANO
  {
    float lats[7] = float[](-19.0, 13.0, 2.0, 45.0, -30.0, 24.0, -50.0);
    float lons[7] = float[](50.0, -50.0, -160.0, 100.0, -100.0, 150.0, -20.0);
    for(int i=0;i<7;i++){
      float la = radians(lats[i]), lo = radians(lons[i]);
      float q = acos(clamp(dot(vObj, vec3(cos(la)*cos(lo), sin(la), -cos(la)*sin(lo))), -1.0, 1.0))/radians(2.4);
      float flick = 0.6 + 0.4*sin(uTime*(1.3+float(i)*0.37) + float(i)*4.0);
      float hot = exp(-q*q*1.5)*flick*(0.7 + 0.5*snoise(vObj*60.0 + uTime*0.6));
      col += vec3(2.4,0.55,0.08)*max(hot,0.0);
    }
  }
#endif

  // atmosphere seen over the disc: brightens toward the lit limb
  float fres = pow(1.0 - max(dot(Ng,V),0.0), 2.6);
  col = mix(col, uAtmColor*day*1.1*light, clamp(fres*uAtm, 0.0, 0.85));

  gl_FragColor = vec4(col, 1.0);
}
`;
