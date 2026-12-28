'use client'
import { useEffect, useRef } from 'react'

// 🌌 Dancing northern lights, drawn live by the phone's graphics chip: folded curtains with fine
// rays that ripple and drift, green at the foot and violet at the top. Every ride starts somewhere else.
const FRAG = `precision highp float;
uniform vec2 r; uniform float t;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
void main(){
  vec2 p=gl_FragCoord.xy/r; float x=p.x*min(r.x/r.y,1.6)*1.7;
  vec3 c=mix(vec3(.085,.20,.29),vec3(.012,.028,.085),smoothstep(.28,.95,p.y));
  vec2 g=gl_FragCoord.xy/r.y*70.; vec2 id=floor(g); float s=h(id);
  if(s>.955){ vec2 o=fract(g)-.5-(vec2(h(id+3.),h(id+9.))-.5)*.6; c+=vec3(.85,.92,1.)*smoothstep(.11,.0,length(o))*(.55+.45*sin(t*2.+s*900.))*smoothstep(.3,.6,p.y); }
  for(int i=0;i<3;i++){
    float k=float(i), q=x*(1.+k*.25)+k*4.7;
    float fold=fbm(vec2(q*1.1+t*.055,t*.07+k*9.));
    float w=q+fold*1.5+.10*sin(q*5.+t*.7+k);
    float foot=.44+k*.105+.20*(fold-.5)+.035*sin(w*4.2-t*.55)+.012*sin(w*13.+t*1.1);
    float d=p.y-foot;
    float rays=.30+.70*pow(n(vec2(w*17.+t*.35,t*.45+k*5.)),1.4)+.35*n(vec2(w*55.-t*.8,t*.9));
    float tall=mix(3.6,8.5,n(vec2(w*3.2-t*.22,k*3.+t*.12)));
    float body=smoothstep(-.022,.03,d)*exp(-max(d,0.)*tall);
    float hem=exp(-pow(d-.012,2.)*2600.)*.55;
    float pulse=.35+.95*smoothstep(.25,.75,n(vec2(w*1.25-t*.26,t*.16+k*2.)));
    vec3 col=mix(vec3(.16,1.,.52),vec3(.10,.72,.78),smoothstep(.02,.20,d)); col=mix(col,vec3(.56,.26,.95),smoothstep(.12,.40,d)); col+=vec3(.75,.12,.38)*hem*.55;
    c+=col*(body*rays+hem*rays*.6)*pulse*(.80-k*.20);
  }
  c+=vec3(.05,.34,.22)*smoothstep(.62,.30,p.y)*(.16+.10*sin(t*.3));
  c=1.-exp(-c*1.35);
  gl_FragColor=vec4(c+(h(gl_FragCoord.xy)-.5)/200.,1.);
}`
export default function Aurora() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current, gl = cv?.getContext('webgl', { antialias: false, powerPreference: 'low-power' })
    if (!cv || !gl) return // very old phone: the plain night sky behind stays
    const shader = (kind: number, src: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, src); gl.compileShader(s); return s }
    const pr = gl.createProgram()!
    gl.attachShader(pr, shader(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }')); gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'a'), 2, gl.FLOAT, false, 0, 0)
    const size = gl.getUniformLocation(pr, 'r'), time = gl.getUniformLocation(pr, 't'), from = Math.random() * 400, still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let id = 0, last = 0
    const draw = (now: number) => {
      if (!still) id = requestAnimationFrame(draw)
      if (now - last < 30) return // 30 pictures a second is plenty, and kind to the battery
      last = now
      const w = Math.round(cv.clientWidth * 0.9), h = Math.round(cv.clientHeight * 0.9)
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h) }
      gl.uniform2f(size, w, h); gl.uniform1f(time, from + now / 620); gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    id = requestAnimationFrame(draw)
    return () => { cancelAnimationFrame(id); gl.getExtension('WEBGL_lose_context')?.loseContext() }
  }, [])
  return <canvas ref={ref} className="fm-aurora" aria-hidden="true" />
}
