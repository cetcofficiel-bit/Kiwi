// Visionneuse de photos au sol, sans bibliothèque :
//  - photo à 360° (équirectangulaire) affichée en perspective avec WebGL : on tourne la tête
//    en glissant, on zoome à la molette ou en pinçant ;
//  - photo classique : affichée en entier, zoom et déplacement.
// Si WebGL est indisponible (ou si l'image refuse d'être lue), la photo à 360° est affichée à plat
// et défile horizontalement.
const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;
uniform sampler2D t;uniform vec2 res;uniform float yaw,pitch,fov;
void main(){
  vec2 q=(gl_FragCoord.xy/res)*2.-1.;
  float f=tan(fov*.5);
  vec3 d=normalize(vec3(q.x*f*res.x/res.y,q.y*f,1.));
  float cp=cos(pitch),sp=sin(pitch);
  d=vec3(d.x,d.y*cp+d.z*sp,-d.y*sp+d.z*cp);
  float cy=cos(yaw),sy=sin(yaw);
  d=vec3(d.x*cy+d.z*sy,d.y,-d.x*sy+d.z*cy);
  float lon=atan(d.x,d.z),lat=asin(clamp(d.y,-1.,1.));
  gl_FragColor=texture2D(t,vec2(fract(lon/6.2831853+.5),.5-lat/3.1415927));
}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Pano {
  constructor({ label = 'Photo' } = {}) {
    this.el = document.createElement('div');
    this.el.className = 'pn';
    this.el.tabIndex = 0;
    this.el.setAttribute('role', 'application');
    this.el.setAttribute('aria-label', `${label} : glisse pour regarder autour`);
    this.canvas = document.createElement('canvas');
    this.flat = document.createElement('div'); this.flat.className = 'pn-flat';
    this.img = document.createElement('img'); this.img.alt = ''; this.img.draggable = false;
    this.flat.appendChild(this.img);
    this.spin = document.createElement('div'); this.spin.className = 'pn-load'; this.spin.innerHTML = '<span></span>';
    this.hdTag = document.createElement('small'); this.hdTag.className = 'pn-hd'; this.hdTag.textContent = 'HD…';
    this.el.append(this.canvas, this.flat, this.spin, this.hdTag);
    this.yaw = 0; this.pitch = 0; this.fov = 1.6; this.mode = 'none'; this.zoom = 1; this.pan = [0, 0];
    this._gl();
    this._bind();
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.render()) : null;
    this.ro?.observe(this.el);
  }

  _gl() {
    try {
      const gl = this.canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: false });
      if (!gl) return;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr); gl.useProgram(pr);
      const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      this.u = Object.fromEntries(['res', 'yaw', 'pitch', 'fov'].map((n) => [n, gl.getUniformLocation(pr, n)]));
      this.gl = gl;
      this.aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      // taille maximale de la photo envoyée à la carte graphique (plus petite sur téléphone : mémoire)
      const small = Math.min(screen.width, screen.height) < 700 || (navigator.deviceMemory || 8) < 4;
      this.maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096, small ? 4096 : 8192);
    } catch (e) { console.warn('[kiwi] WebGL indisponible', e); this.gl = null; }
  }

  // url : adresse de l'image ; pano : 360° annoncé par la source ; keepView : on avance (garder la direction
  // du regard dans le monde) ; heading : direction de la caméra au centre de la photo, en degrés
  async show(url, { pano = false, keepView = false, heading = null, hd = null } = {}) {
    const token = (this._token = (this._token || 0) + 1);
    this.el.classList.add('loading');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.src = url;
    const zoomIn = keepView && this.mode === 'gl' ? this._anim(this.fov, this.fov * 0.7, 160) : null; // on « avance » pendant le chargement
    try { await img.decode(); } catch { await new Promise((ok, ko) => { img.onload = ok; img.onerror = ko; }).catch(() => null); }
    await zoomIn;
    if (token !== this._token) return false;
    this.el.classList.remove('loading');
    if (!img.naturalWidth) { this.el.classList.add('broken'); if (zoomIn) this.fov = this._fov0 || 1.6; this.render(); return false; }
    this.el.classList.remove('broken');
    const baseFov = keepView ? (this._fov0 || 1.6) : 1.6;
    if (keepView && heading != null && this.heading != null) this.yaw += ((this.heading - heading) * Math.PI) / 180;
    if (!keepView) { this.yaw = 0; this.pitch = 0; this.zoom = 1; this.pan = [0, 0]; }
    this.heading = heading;
    // une photo deux fois plus large que haute est presque toujours une photo à 360°
    const eq = pano || Math.abs(img.naturalWidth / img.naturalHeight - 2) < 0.03;
    let mode = eq ? 'gl' : 'flat';
    if (mode === 'gl') {
      try {
        if (!this.gl) throw new Error('pas de WebGL');
        this._upload(img);
      } catch (e) { console.warn('[kiwi] 360° affiché à plat', e); mode = 'strip'; }
    }
    this.mode = mode;
    this.el.dataset.mode = mode;
    this.img.src = url;
    if (mode === 'gl' && keepView) { this.fov = baseFov * 1.18; this._anim(this.fov, baseFov, 260); } else this.fov = baseFov;
    this._fov0 = baseFov;
    if (mode !== 'gl' && keepView) { this.el.classList.remove('step'); void this.el.offsetWidth; this.el.classList.add('step'); }
    this.render();
    if (hd && hd !== url) this._sharpen(hd, token, mode);
    return true;
  }

  // photo en pleine résolution, chargée en arrière-plan puis substituée sans bouger la vue
  async _sharpen(url, token, mode) {
    this.el.classList.add('sharpening');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    try { await img.decode(); } catch { await new Promise((ok) => { img.onload = ok; img.onerror = ok; }); }
    if (token !== this._token) return;
    this.el.classList.remove('sharpening');
    if (!img.naturalWidth) return;
    try {
      if (mode === 'gl') this._upload(img);
      else if (mode === 'flat') this.img.src = url;
      else return;
      this.el.classList.add('hd');
      this.render();
    } catch (e) { console.warn('[kiwi] HD indisponible', e); }
  }

  // envoi à la carte graphique : taille en puissance de 2 (pour les mipmaps : texte net de loin),
  // limitée à ce que l'appareil supporte, avec filtrage anisotrope si disponible
  _upload(img) {
    const gl = this.gl;
    let w = 1024;
    while (w * 2 <= Math.min(this.maxTex, img.naturalWidth * 1.25)) w *= 2;
    const c = this._cv || (this._cv = document.createElement('canvas'));
    c.width = w; c.height = w / 2;
    const cx = c.getContext('2d');
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, 0, 0, w, w / 2);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    c.width = c.height = 1; // libère la mémoire du canevas intermédiaire
  }
  _anim(from, to, ms) {
    return new Promise((done) => {
      const t0 = performance.now();
      const f = (t) => {
        const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3;
        this.fov = from + (to - from) * e; this._draw();
        if (k < 1) requestAnimationFrame(f); else done();
      };
      requestAnimationFrame(f);
    });
  }

  look(dYaw, dPitch) {
    if (this.mode === 'gl') { this.yaw -= dYaw; this.pitch = clamp(this.pitch + dPitch, -1.45, 1.45); }
    else if (this.mode === 'strip') this.yaw -= dYaw;
    this.render();
  }
  zoomBy(f) {
    if (this.mode === 'gl') { this.fov = clamp(this.fov / f, 0.25, 1.9); this._fov0 = this.fov; }
    else { this.zoom = clamp(this.zoom * f, 1, 8); if (this.zoom === 1) this.pan = [0, 0]; }
    this.render();
  }

  _bind() {
    const pts = new Map();
    let last = null, pinch = null;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this.el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      last = [e.clientX, e.clientY];
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); }
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        this.zoomBy(d / pinch); pinch = d;
        return;
      }
      const dx = e.clientX - last[0], dy = e.clientY - last[1];
      last = [e.clientX, e.clientY];
      if (this.mode === 'flat') {
        if (this.zoom > 1) { this.pan = [this.pan[0] + dx, this.pan[1] + dy]; this.render(); }
        return;
      }
      const k = this.mode === 'gl' ? this.fov / Math.max(200, this.el.clientHeight) : (Math.PI * 2) / Math.max(400, this.el.clientHeight * 2);
      this.look(dx * k, dy * k);
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (pts.size === 1) last = [...pts.values()][0]; };
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', up);
    this.el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    this.el.addEventListener('keydown', (e) => {
      const s = 0.12;
      const mv = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
      if (mv && this.mode !== 'flat') { e.preventDefault(); e.stopPropagation(); this.look(-mv[0], mv[1]); }
      if (e.key === '+' || e.key === '=') { e.stopPropagation(); this.zoomBy(1.2); }
      if (e.key === '-') { e.stopPropagation(); this.zoomBy(1 / 1.2); }
    });
  }

  render() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this._draw(); });
  }
  _draw() {
    const w = this.el.clientWidth, hgt = this.el.clientHeight;
    if (!w || !hgt) return;
    if (this.mode === 'gl' && this.gl) {
      const r = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.round(w * r), ch = Math.round(hgt * r);
      if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch; }
      const gl = this.gl;
      gl.viewport(0, 0, cw, ch);
      gl.uniform2f(this.u.res, cw, ch);
      gl.uniform1f(this.u.yaw, this.yaw); gl.uniform1f(this.u.pitch, this.pitch);
      // champ de vision vertical : plus étroit sur un écran en portrait
      gl.uniform1f(this.u.fov, this.fov * Math.min(1, Math.max(0.6, hgt / w * 1.1)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (this.mode === 'strip') {
      // 360° à plat : bande qui boucle horizontalement
      const iw = (this.img.naturalWidth / this.img.naturalHeight) * hgt * 1.6;
      const x = ((((-this.yaw / (Math.PI * 2)) * iw) % iw) + iw) % iw;
      this.flat.style.backgroundImage = `url("${this.img.src}")`;
      this.flat.style.backgroundSize = `${iw}px ${hgt * 1.6}px`;
      this.flat.style.backgroundPosition = `${-x}px 50%`;
    } else if (this.mode === 'flat') {
      this.img.style.transform = `translate(${this.pan[0]}px, ${this.pan[1]}px) scale(${this.zoom})`;
    }
  }

  destroy() { this.ro?.disconnect(); this.el.remove(); }
}
