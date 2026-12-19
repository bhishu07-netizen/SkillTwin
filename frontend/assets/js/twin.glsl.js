// Two linked chrome rings (the SkillTwin mark), raymarched. Ring B glows acid-lime as verified fit grows.
export const TWIN = /* glsl */`
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uPtr;     // pointer -1..1
uniform float uGlow;   // 0..1 verified fit
uniform float uPulse;  // 0..1 short flash when something is proven

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sdTorus(vec3 p, vec2 t){ vec2 q = vec2(length(p.xz) - t.x, p.y); return length(q) - t.y; }

vec3 tw(vec3 p){
  p.xz *= rot(uTime * 0.22 + uPtr.x * 0.5);
  p.yz *= rot(0.42 + uPtr.y * 0.35 + sin(uTime * 0.17) * 0.18);
  p.xy *= rot(-0.5);
  return p;
}
vec2 map(vec3 p){
  p = tw(p);
  float breathe = 0.012 * sin(uTime * 1.3);
  float a = sdTorus((p - vec3(-0.37, 0.0, 0.0)).xzy, vec2(0.56, 0.145 + breathe));
  float b = sdTorus(p - vec3(0.37, 0.0, 0.0), vec2(0.56, 0.145 - breathe));
  return a < b ? vec2(a, 0.0) : vec2(b, 1.0);
}
vec3 nrm(vec3 p){
  vec2 e = vec2(0.0015, 0.0);
  return normalize(vec3(map(p + e.xyy).x - map(p - e.xyy).x, map(p + e.yxy).x - map(p - e.yxy).x, map(p + e.yyx).x - map(p - e.yyx).x));
}
// studio environment: dark room, two long softboxes and a key light
vec3 env(vec3 d){
  vec3 c = mix(vec3(0.015, 0.016, 0.02), vec3(0.09, 0.1, 0.11), smoothstep(-0.7, 0.8, d.y));
  float box1 = smoothstep(0.035, 0.0, abs(d.y - 0.55)) * smoothstep(0.9, 0.2, abs(d.x));
  float box2 = smoothstep(0.05, 0.0, abs(d.x + 0.72)) * smoothstep(-0.3, 0.6, d.y);
  c += vec3(1.0) * box1 * 1.6 + vec3(0.85, 0.9, 1.0) * box2 * 0.9;
  c += vec3(1.0) * pow(max(dot(d, normalize(vec3(0.5, 0.7, 0.6))), 0.0), 40.0) * 2.0;
  c += vec3(0.78, 1.0, 0.24) * smoothstep(0.08, 0.0, abs(d.y + 0.25)) * 0.18;
  return c;
}
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  vec3 ro = vec3(0.0, 0.0, 3.1);
  vec3 rd = normalize(vec3(uv * 0.95, -1.6));
  float t = 0.0; vec2 h = vec2(1.0, -1.0); float glow = 0.0;
  for (int i = 0; i < 90; i++){
    vec3 p = ro + rd * t;
    h = map(p);
    if (h.y > 0.5) glow += exp(-h.x * 18.0) * 0.012;
    if (h.x < 0.0008 || t > 6.0) break;
    t += h.x * 0.9;
  }
  vec3 lime = vec3(0.78, 1.0, 0.24);
  vec3 col = vec3(0.0); float alpha = 0.0;
  if (h.x < 0.0015 && t < 6.0){
    vec3 p = ro + rd * t; vec3 n = nrm(p);
    vec3 r = reflect(rd, n);
    float fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
    col = env(r) * 0.92 + 0.04;
    col *= mix(vec3(0.92, 0.95, 1.0), vec3(1.0), h.y);
    if (h.y > 0.5){
      col = mix(col, col * vec3(0.9, 1.0, 0.7), uGlow * 0.6);
      col += lime * fres * (0.25 + uGlow * 1.3 + uPulse * 1.5);
    } else {
      col += vec3(0.6, 0.65, 0.75) * fres * 0.35;
    }
    alpha = 1.0;
  }
  col += lime * glow * (0.4 + uGlow * 2.2 + uPulse * 2.0);
  alpha = max(alpha, clamp(glow * (0.4 + uGlow * 2.2 + uPulse * 2.0), 0.0, 1.0));
  gl_FragColor = vec4(col, alpha);
}`;
