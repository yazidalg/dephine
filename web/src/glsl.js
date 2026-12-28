// Shader code shared by everything that can be under water. The camera looks at a cut
// through the sea: water starts at the plane z = uFront, so the light from any point
// below the surface crosses a known length of water before it reaches the camera.

export const WATER = /* glsl */ `
uniform float uTime;
uniform float uFront;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform float uDusk; // 0 by day, 1 at night
uniform float uSonar; // the sounding: arcs that leave the keel and run along the bed
uniform float uDrift; // how far the ship has sailed; the waves stay behind
uniform float uMurk; // sand in the water after the keel has hit the ground
uniform vec3 uWay; // the way the ship is heading, and how much water it moves

float wave(vec2 p) {
  float t = uTime;
  // The bow pushes water up in front of it, and behind the stern the water swings back.
  float along = dot(uWay.xy, p);
  float ahead = along - 3.2;
  float back = -along - 2.9;
  float side = abs(uWay.x * p.y - uWay.y * p.x);
  float ship = uWay.z * exp(-side * 0.3) * (0.055 * exp(-ahead * ahead * 2.4)
    + 0.085 * smoothstep(-0.2, 0.9, back) * exp(-max(back, 0.0) * 0.17) * sin(back * 2.2 - 0.9 + 0.3 * sin(t * 1.9)));
  p.x -= uDrift;
  return ship + 0.020 * sin(p.x * 1.7 + t * 1.1)
       + 0.014 * sin(p.x * 3.1 - t * 1.5 + p.y * 1.3)
       + 0.012 * sin(p.y * 2.3 + t * 0.9 + p.x * 0.6)
       + 0.006 * sin(p.x * 6.3 + p.y * 4.1 + t * 2.2);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

// Bright net of refracted light on whatever faces the surface.
float caustic(vec2 uv) {
  float t = uTime * 0.45 + 23.0;
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float k = t * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + k) / 0.005), p.y / (cos(i.y + k) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return pow(abs(c), 8.0);
}

vec3 waterColor(float depth, float x) {
  vec3 c = mix(uShallow, uDeep, smoothstep(0.0, 1.9, depth));
  float shaft = noise(vec2((x + depth * 0.55) * 1.1 + uTime * 0.05, uTime * 0.09));
  c += vec3(0.10, 0.16, 0.16) * pow(shaft, 3.0) * exp(-depth * 0.9) * (1.0 - uDusk);
  return c * mix(vec3(1.0), vec3(0.30, 0.42, 0.52), uDusk);
}

// Arcs of sound under the ship, drawn in the plane of the cut.
float sounding(vec2 p) {
  vec2 from = p - vec2(0.0, -0.75);
  float r = length(from);
  float arc = pow(1.0 - abs(fract(r * 0.62 - uTime * 0.55) - 0.5) * 2.0, 9.0);
  return uSonar * arc * smoothstep(0.30, 0.75, -from.y / max(r, 0.01)) * smoothstep(0.45, 0.8, r) * exp(-r * 0.32);
}

// Colour of a surface at world position p as seen through the water in front of it.
vec3 throughWater(vec3 col, vec3 p, vec3 n) {
  if (p.y > wave(p.xz)) return col;
  vec3 d = p - cameraPosition;
  float s = clamp((uFront - cameraPosition.z) / d.z, 0.0, 1.0);
  vec3 entry = cameraPosition + d * s;
  float depth = max(-p.y, 0.0);
  col += vec3(0.75, 0.9, 0.85) * caustic(p.xz * 0.42 + p.y * 0.12) * exp(-depth * 0.55) * (0.10 + 0.32 * max(n.y, 0.0)) * (1.0 - 0.85 * uDusk);
  // Water swallows red first, so far ground turns blue instead of just paler.
  float path = distance(p, entry);
  vec3 left = exp(-vec3(0.34, 0.15, 0.115) * (0.35 + path + 0.13 * path * path));
  vec3 seen = col * left + waterColor(0.5 * (depth + max(-entry.y, 0.0)), entry.x) * (1.0 - left);
  if (uMurk > 0.001) {
    float cloud = noise(entry.xy * 1.5 + vec2(uTime * 0.12, -uTime * 0.07)) * 0.6 + noise(entry.xy * 3.4 - uTime * 0.1) * 0.4;
    // It hangs low over the bed and thins out away from the hull.
    cloud = smoothstep(0.1, 0.9, cloud) * exp(-entry.x * entry.x * 0.055) * smoothstep(0.35, 2.0, -entry.y) * (1.0 - exp(-path * 0.9));
    seen = mix(seen, vec3(0.74, 0.62, 0.40) * mix(1.0, 0.34, uDusk), uMurk * cloud * 0.66);
  }
  return seen + vec3(0.42, 0.72, 0.88) * sounding(entry.xy);
}
`;

/**
 * Makes a built-in lit material tint its own fragments by the water in front of them. The
 * bodies run where the shape (`transformed`), the paint (`diffuseColor`) and the finished
 * colour (`gl_FragColor`) can still be changed.
 */
export function submerge(material, uniforms, { vertexHead = "", vertexBody = "", fragmentHead = "", fragmentBody = "", fragmentTail = "" } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWorld;\nvarying vec3 vLocal;\nuniform float uTime;\n${vertexHead}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${vertexBody}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 worldPoint = vec4(transformed, 1.0);
        vLocal = transformed;
        #ifdef USE_INSTANCING
          worldPoint = instanceMatrix * worldPoint;
        #endif
        vWorld = (modelMatrix * worldPoint).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWorld;\nvarying vec3 vLocal;\n${WATER}\n${fragmentHead}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${fragmentBody}`)
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        gl_FragColor.rgb = throughWater(gl_FragColor.rgb, vWorld, inverseTransformDirection(normal, viewMatrix));
        ${fragmentTail}`,
      );
  };
  // Two materials of the same class with different injected code need different programs.
  material.customProgramCacheKey = () => vertexBody + fragmentHead + fragmentBody + fragmentTail;
  return material;
}
