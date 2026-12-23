import { useMemo } from 'react';
import { AdditiveBlending, BackSide, ShaderMaterial, Vector3, Vector4, Color } from 'three';
import { NOISE } from '../gl/noise';
import { ECLIPSE } from './planetShader';
import { shared } from './shared';

export const occluderUniforms = () => ({
  uOcc: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
  uOccP: { value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()] },
  uOccCount: { value: 0 },
});

const WORLD_VERTEX = /* glsl */ `
varying vec2 vUv;
varying vec3 vObj;
varying vec3 vWorld;
varying vec3 vNormalW;
void main(){
  vUv = uv;
  vObj = normalize(position);
  vNormalW = mat3(modelMatrix) * vObj;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

/** Limb halo: brightness follows the view ray's closest approach to the planet. */
export function useAtmosphereMaterial(color: string, strength: number) {
  return useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uCenter: { value: new Vector3() },
          uR: { value: 1 },
          uOuter: { value: 1.1 },
          uColor: { value: new Color(color) },
          uStrength: { value: strength },
          uSunPos: shared.uSunPos,
        },
        vertexShader: WORLD_VERTEX,
        fragmentShader: /* glsl */ `
          uniform vec3 uCenter; uniform float uR; uniform float uOuter; uniform vec3 uColor; uniform float uStrength; uniform vec3 uSunPos;
          varying vec3 vWorld;
          void main(){
            vec3 rd = normalize(vWorld - cameraPosition);
            float tca = max(dot(uCenter - cameraPosition, rd), 0.0);
            vec3 closest = cameraPosition + rd*tca;
            float h = (length(closest - uCenter) - uR)/(uOuter - uR);
            float a = exp(-max(h,0.0)*3.2)*(1.0 - smoothstep(0.65,1.0,h));
            vec3 n = normalize(closest - uCenter);
            float mu = dot(n, normalize(uSunPos - uCenter));
            float day = smoothstep(-0.28, 0.30, mu);
            float dusk = smoothstep(0.16,-0.05,mu)*smoothstep(-0.3,0.0,mu);
            vec3 col = mix(uColor, vec3(1.0,0.38,0.14), dusk*0.45);
            gl_FragColor = vec4(col*a*day*uStrength, 1.0);
          }`,
        side: BackSide,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [color, strength],
  );
}

export function useCloudMaterial() {
  return useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uMap: { value: null },
          uShift: { value: 0 },
          uRadius: { value: 1 },
          uTime: shared.uTime,
          uSunPos: shared.uSunPos,
          ...occluderUniforms(),
        },
        vertexShader: WORLD_VERTEX,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform float uShift; uniform float uTime; uniform vec3 uSunPos; uniform float uRadius;
          varying vec2 vUv; varying vec3 vObj; varying vec3 vWorld; varying vec3 vNormalW;
          ${NOISE}
          ${ECLIPSE}
          void main(){
            // slowly evolving flow so weather systems change shape
            vec2 flow = vec2(snoise(vObj*6.0 + uTime*0.018), snoise(vObj*6.0 - uTime*0.015 + 7.0))*vec2(0.006,0.004);
            float c = texture(uMap, vUv + flow + vec2(uShift,0.0)).r;
            float camDist = length(cameraPosition - vWorld)/uRadius;
            if(camDist < 0.7){
              float k = 1.0 - smoothstep(0.15,0.7,camDist);
              c = clamp(c*(1.0 + (snoise(vObj*260.0 + uTime*0.05)*0.6 + snoise(vObj*800.0)*0.3)*k), 0.0, 1.0);
            }
            vec3 n = normalize(vNormalW);
            vec3 L = normalize(uSunPos - vWorld);
            float mu = dot(n, L);
            float lit = smoothstep(-0.12, 0.35, mu)*clamp(mu*0.85 + 0.15, 0.0, 1.0);
            vec3 tint = mix(vec3(1.0,0.68,0.48), vec3(1.0), smoothstep(0.0,0.22,mu));
            vec3 col = tint*(lit*1.75*eclipseLight(vWorld,L) + 0.008);
            gl_FragColor = vec4(col, pow(c,1.15)*0.93);
          }`,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );
}
