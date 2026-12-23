import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RepeatWrapping, RGBAFormat,
  Scene, ShaderMaterial, Texture, WebGLRenderer, WebGLRenderTarget, Vector3, type IUniform,
} from 'three';
import { BAKE_VERTEX, bakeFragment } from './bakeShaders';
import { createEarthMasks } from './earthMask';
import { nextTask } from './nextTask';

interface Recipe {
  shader: string;
  uniforms?: Record<string, unknown>;
  /** Fraction of the preset resolution. */
  scale?: number;
  earth?: boolean;
}

const rock = (a: [number, number, number], b: [number, number, number], seed: number, craters: number, scale = 0.25): Recipe => ({
  shader: 'rock', scale, uniforms: { uColorA: new Vector3(...a), uColorB: new Vector3(...b), uSeed: seed, uCraters: craters },
});

const RECIPES: Record<string, Recipe> = {
  mercury: { shader: 'mercury' },
  venus: { shader: 'venusClouds', scale: 0.5 },
  venusSurface: { shader: 'venusSurface', scale: 0.5 },
  earth: { shader: 'earth', earth: true },
  earthData: { shader: 'earthData', earth: true },
  earthClouds: { shader: 'earthClouds' },
  moon: { shader: 'moon' },
  mars: { shader: 'mars' },
  jupiter: { shader: 'jupiter' },
  saturn: { shader: 'saturn', scale: 0.5 },
  uranus: { shader: 'uranus', scale: 0.5 },
  neptune: { shader: 'neptune', scale: 0.5 },
  io: { shader: 'io', scale: 0.5 },
  europa: { shader: 'europa', scale: 0.5 },
  ganymede: { shader: 'ganymede', scale: 0.5 },
  callisto: { shader: 'callisto', scale: 0.5 },
  titan: { shader: 'titan', scale: 0.25 },
  enceladus: { shader: 'enceladus', scale: 0.5 },
  rhea: { shader: 'rhea', scale: 0.5 },
  iapetus: { shader: 'iapetus', scale: 0.5 },
  triton: { shader: 'triton', scale: 0.5 },
  pluto: { shader: 'pluto', scale: 0.5 },
  phobos: rock([0.22, 0.19, 0.17], [0.46, 0.40, 0.35], 3.1, 0.6),
  deimos: rock([0.34, 0.29, 0.24], [0.58, 0.51, 0.43], 8.7, 0.35),
  haumea: rock([0.82, 0.83, 0.86], [0.95, 0.95, 0.96], 12.4, 0.2),
  makemake: rock([0.55, 0.30, 0.20], [0.86, 0.63, 0.48], 5.5, 0.3),
  eris: rock([0.78, 0.77, 0.74], [0.96, 0.95, 0.92], 21.3, 0.25),
  comet: rock([0.10, 0.09, 0.09], [0.26, 0.23, 0.21], 33.0, 0.5),
};

interface Prepared {
  scene: Scene;
  compiled: Promise<unknown>;
}

const BAKE_PLANE = new PlaneGeometry(2, 2);
const BAKE_CAMERA = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** Resolves once the GPU has finished the work submitted so far. */
async function gpuIdle(renderer: WebGLRenderer) {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) return;
  gl.flush();
  const deadline = performance.now() + 3000;
  for (;;) {
    const status = gl.clientWaitSync(fence, 0, 0);
    if (status !== gl.TIMEOUT_EXPIRED || performance.now() > deadline) break;
    await nextTask();
  }
  gl.deleteSync(fence);
}

export const TEXTURE_IDS = Object.keys(RECIPES);

/**
 * Surfaces are generated on the GPU. Each id owns one stable uniform object, so a
 * higher-resolution bake can be swapped in later without touching any material.
 */
class TextureLibrary {
  private uniforms = new Map<string, IUniform<Texture>>();
  private targets = new Map<string, WebGLRenderTarget>();
  private widths = new Map<string, number>();
  private prepared = new Map<string, Prepared>();
  private probe = new WebGLRenderTarget(4, 4, { depthBuffer: false });
  private masks: ReturnType<typeof createEarthMasks> | null = null;
  private placeholder: Texture;
  private queue: Promise<void> = Promise.resolve();

  constructor() {
    const t = new DataTexture(new Uint8Array([110, 110, 110, 128]), 1, 1, RGBAFormat);
    t.needsUpdate = true;
    this.placeholder = t;
  }

  get(id: string): IUniform<Texture> {
    let u = this.uniforms.get(id);
    if (!u) this.uniforms.set(id, (u = { value: this.placeholder }));
    return u;
  }

  /**
   * Starts compiling a surface shader. Drivers compile in parallel, so preparing everything up front is
   * far quicker than one at a time. The program is kept, which makes the later high-resolution bake instant.
   */
  prepare(gl: WebGLRenderer, id: string): Prepared {
    const ready = this.prepared.get(id);
    if (ready) return ready;
    const recipe = RECIPES[id];
    const uniforms: Record<string, IUniform> = {};
    for (const [k, v] of Object.entries(recipe.uniforms ?? {})) uniforms[k] = { value: v };
    if (recipe.earth) {
      this.masks ??= createEarthMasks(2048);
      uniforms.uLand = { value: this.masks.land };
      uniforms.uShelf = { value: this.masks.shelf };
    }
    const scene = new Scene();
    scene.add(new Mesh(BAKE_PLANE, new ShaderMaterial({ vertexShader: BAKE_VERTEX, fragmentShader: bakeFragment(recipe.shader), uniforms, depthTest: false })));
    // Compile against a texture target: programs built for the screen use different output code.
    const previous = gl.getRenderTarget();
    gl.setRenderTarget(this.probe);
    const compiled = gl.compileAsync(scene, BAKE_CAMERA);
    gl.setRenderTarget(previous);
    const entry = { scene, compiled };
    this.prepared.set(id, entry);
    return entry;
  }

  /** Bake (or upgrade) one texture. Requests are serialised so the GPU is never flooded. */
  bake(gl: WebGLRenderer, id: string, presetWidth: number): Promise<void> {
    this.queue = this.queue.then(() => this.run(gl, id, presetWidth)).catch((e) => console.error(`Texture bake failed: ${id}`, e));
    return this.queue;
  }

  private async run(gl: WebGLRenderer, id: string, presetWidth: number) {
    const recipe = RECIPES[id];
    if (!recipe) return;
    const max = gl.capabilities.maxTextureSize;
    const width = Math.min(max, Math.max(256, Math.round(presetWidth * (recipe.scale ?? 1))));
    if ((this.widths.get(id) ?? 0) >= width) return;
    const height = width / 2;

    const { scene, compiled } = this.prepare(gl, id);
    await compiled;

    const target = new WebGLRenderTarget(width, height, {
      depthBuffer: false, generateMipmaps: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
    });
    target.texture.wrapS = RepeatWrapping;
    target.texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());

    // Render in strips so a large bake never stalls the GPU long enough to trip the driver watchdog.
    const strip = 256;
    for (let y = 0; y < height; y += strip) {
      const previous = gl.getRenderTarget();
      const autoClear = gl.autoClear;
      gl.autoClear = false;
      target.scissorTest = true;
      target.scissor.set(0, y, width, Math.min(strip, height - y));
      // Mipmaps are generated once, after the final strip.
      target.texture.generateMipmaps = y + strip >= height;
      gl.setRenderTarget(target);
      gl.render(scene, BAKE_CAMERA);
      gl.setRenderTarget(previous);
      gl.autoClear = autoClear;
      await gpuIdle(gl);
    }
    target.scissorTest = false;

    this.get(id).value = target.texture;
    this.targets.get(id)?.dispose();
    this.targets.set(id, target);
    this.widths.set(id, width);
  }
}

export const textures = new TextureLibrary();
