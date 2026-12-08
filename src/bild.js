/* ---------- Bildschirm vergrößern ----------
   Der Rechner liefert 320 × 240 Punkte; mehr Details gibt es nicht. Vergrößert wird auf der Grafikkarte:
   „glatt“ rechnet weiche Zwischenpunkte und zieht die Kanten wieder scharf, „Pixel“ zeigt das Original. */
'use strict';
function makeUpscaler(canvas){
  const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, antialias: false, alpha: false });
  const VS = 'attribute vec2 p; varying vec2 uv; void main(){ uv = vec2(p.x, -p.y) * .5 + .5; gl_Position = vec4(p, 0., 1.); }';
  const FS = `precision highp float;
    uniform sampler2D tex; uniform vec2 size, out_; uniform float soft; varying vec2 uv;
    vec3 at(vec2 i){ return texture2D(tex, (i + .5) / size).rgb; }
    vec4 weights(float t){ float t2 = t*t, t3 = t2*t;
      return vec4(-.5*t3 + t2 - .5*t, 1.5*t3 - 2.5*t2 + 1., -1.5*t3 + 2.*t2 + .5*t, .5*t3 - .5*t2); }
    vec3 row(vec2 i, float y, vec4 w){ return at(i+vec2(-1.,y))*w.x + at(i+vec2(0.,y))*w.y + at(i+vec2(1.,y))*w.z + at(i+vec2(2.,y))*w.w; }
    void main(){
      if (soft < .5) {                       // gleich große Punkte, nur an den Rändern geglättet
        vec2 p = uv * size, f = fract(p), s = max(out_ / size, 1.);
        vec2 q = floor(p) + clamp((f - .5) * s + .5, 0., 1.) - .5, i = floor(q), t = q - i;
        gl_FragColor = vec4(mix(mix(at(i), at(i+vec2(1.,0.)), t.x), mix(at(i+vec2(0.,1.)), at(i+vec2(1.,1.)), t.x), t.y), 1.);
        return;
      }
      vec2 p = uv * size - .5, i = floor(p), f = p - i;
      vec4 wx = weights(f.x), wy = weights(f.y);
      vec3 v = row(i,-1.,wx)*wy.x + row(i,0.,wx)*wy.y + row(i,1.,wx)*wy.z + row(i,2.,wx)*wy.w;
      vec3 a = at(i), b = at(i+vec2(1.,0.)), c = at(i+vec2(0.,1.)), d = at(i+vec2(1.,1.));
      vec3 lo = min(min(a,b), min(c,d)), hi = max(max(a,b), max(c,d)), range = max(hi - lo, vec3(1./512.));
      vec3 t = clamp((clamp(v, lo, hi) - lo) / range, 0., 1.);
      gl_FragColor = vec4(lo + clamp((t - .5) * 1.7 + .5, 0., 1.) * (hi - lo), 1.);
    }`;
  let prog, loc;
  function setup(){
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    loc = Object.fromEntries(['size', 'out_', 'soft'].map(n => [n, gl.getUniformLocation(prog, n)]));
  }
  // Ohne Grafikkarte: einfach vergrößern
  const flat = gl ? null : canvas.getContext('2d');
  if (gl) {
    setup();
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', setup);
  }
  return function render(source, soft){
    if (flat) { flat.imageSmoothingEnabled = soft; flat.drawImage(source, 0, 0, canvas.width, canvas.height); return; }
    if (gl.isContextLost()) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
    gl.uniform2f(loc.size, source.width, source.height);
    gl.uniform2f(loc.out_, canvas.width, canvas.height);
    gl.uniform1f(loc.soft, soft ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
}

/* ---------- Aufnahme ----------
   Die Videodaten gehen laufend an den Hauptprozess und auf die Platte – bei einem Absturz oder
   beim Beenden bleibt, was bis dahin aufgenommen wurde. */
function makeRecorder(draw){
  const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 960;
  const render = makeUpscaler(canvas);
  let rec = null, timer = null, writes = Promise.resolve(), failed = null, started = 0;
  const TYPES = [['video/mp4;codecs=avc1.640028', 'mp4'], ['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm']];
  return {
    canvas,
    get active(){ return !!rec; },
    get seconds(){ return rec ? Math.floor((Date.now() - started) / 1000) : 0; },
    async start(api, onError){
      const [mimeType, ext] = TYPES.find(([t]) => MediaRecorder.isTypeSupported(t)) || [];
      if (!mimeType) throw new Error('Dieses System kann kein Video aufnehmen.');
      await api('recStart', { ext });
      failed = null; writes = Promise.resolve(); draw(render);
      // kurze Keyframe-Abstände: sonst gibt der MP4-Schreiber die Daten erst nach vielen Sekunden heraus
      const r = new MediaRecorder(canvas.captureStream(15), { mimeType, videoBitsPerSecond: 6_000_000, videoKeyFrameIntervalDuration: 2000 });
      r.ondataavailable = e => {
        if (!e.data.size) return;
        writes = writes.then(async () => { await api('recChunk', { data: await e.data.arrayBuffer() }); })
          .catch(err => { if (!failed) { failed = err; onError(err); } });
      };
      r.start(1000);
      // regelmäßig neu zeichnen, damit auch ein ruhender Bildschirm Zeit im Video bekommt
      timer = setInterval(() => draw(render), 1000 / 15);
      started = Date.now(); rec = r;
    },
    // Beendet die Aufnahme; liefert den Dateinamen oder null (verworfen)
    async stop(api){
      const r = rec; if (!r) return null;
      rec = null; clearInterval(timer);
      await new Promise(res => { r.onstop = res; r.stop(); });
      await writes;
      return api('recStop');
    }
  };
}
