// Google Street View along a trail. Two panoramas take turns: one shows, the other loads the next spot, then they crossfade.
// The two panorama objects are created once and reused. Imagery is only ever shown live, never stored.
const RADIUS = 30;      // metres a panorama may be from the trail
const MIN_STEP = 9;     // metres between panoramas at real-time speed
const MIN_HOLD = 1100;  // ms each panorama needs to load before it is shown

let loading;
export function loadGoogle(key) {
  return loading ||= new Promise((resolve, reject) => {
    const fail = m => { loading = null; reject(new Error(m)); };
    window.gm_authFailure = () => { dispatchEvent(new CustomEvent('maps-auth-failure')); fail('Google rejected this key. Check that the Maps JavaScript API and billing are on, and that the key allows this site’s address.'); };
    window.__mapsReady = () => resolve(google.maps);
    const s = document.createElement('script');
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&loading=async&libraries=streetView&callback=__mapsReady`;
    s.onerror = () => { s.remove(); fail('Couldn’t reach Google Maps from this page.'); };
    document.head.append(s);
  });
}

export class StreetView {
  constructor(maps, a, b, onState) {
    this.maps = maps; this.els = [a, b]; this.onState = onState; this.front = 0;
    this.service = new maps.StreetViewService();
    this.panos = [null, null]; this.cur = null; this.next = null; this.visible = false; this.token = 0; this.look = { yaw: 0, pitch: 0 };
  }
  setTrail(t) { this.trail = t; this.reset(); }
  reset() { this.token++; this.cur = this.next = null; this.pending = false; this.resume = 0; this.show(false); }
  show(v) { if (v !== this.visible) { this.visible = v; this.onState(v); } if (!v) this.els.forEach(e => e.classList.remove('on')); }

  async find(s) {
    const { StreetViewPreference: P, StreetViewSource: S } = this.maps;
    try {
      const { data } = await this.service.getPanorama({ location: this.trail.latLng(s), radius: RADIUS, preference: P.NEAREST, sources: [S.OUTDOOR] });
      return data.location.pano;
    } catch (e) {
      if (e.code === 'ZERO_RESULTS' || /ZERO_RESULTS/.test(e.message)) return null;
      throw e;
    }
  }
  pov(s, k = 0) {
    const t = this.trail, g = Math.atan(t.grade(Math.min(t.length, s + 5))) * 57.3;
    return { heading: t.heading(s, 14) + this.look.yaw * 57.3, pitch: Math.max(-60, Math.min(80, g * .6 + this.look.pitch * 57.3)), zoom: .85 + k * .55 };
  }
  place(i, pano, s) {
    const { heading, pitch, zoom } = this.pov(s);
    if (!this.panos[i]) this.panos[i] = new this.maps.StreetViewPanorama(this.els[i], {
      pano, pov: { heading, pitch }, zoom, disableDefaultUI: true, clickToGo: false, scrollwheel: false, linksControl: false, showRoadLabels: false, motionTracking: false, motionTrackingControl: false,
    });
    else { this.panos[i].setPano(pano); this.panos[i].setPov({ heading, pitch }); this.panos[i].setZoom(zoom); }
  }
  /** Line up the next panorama far enough ahead that it has time to load at this speed. */
  async prepare(s, speed) {
    const token = this.token, t = this.trail, lead = Math.max(MIN_STEP, speed * MIN_HOLD / 1000 * 1.25);
    this.pending = true;
    try {
      const base = this.cur ? Math.max(s, this.cur.s) : s, at = Math.min(t.length, this.cur ? base + lead : base + speed * .8), pano = await this.find(at);
      if (token !== this.token) return;
      if (!pano) { this.resume = at + Math.max(25, lead); if (this.cur) this.next = { s: at, gap: true, t: 0 }; return; }
      if (this.cur && pano === this.cur.pano) { this.resume = at + 4; this.cur.end = at + lead; return; } // sparse stretch: same spot is still nearest
      const back = this.cur ? 1 - this.front : this.front;
      this.place(back, pano, at); this.next = { s: at, pano, i: back, t: performance.now() };
    } catch (e) {
      if (token === this.token) { this.resume = s + Math.max(60, speed * 4); console.warn('Street View lookup failed:', e.message); }
    } finally { if (token === this.token) this.pending = false; }
  }
  update(s, speed) {
    if (!this.trail) return;
    const n = this.next, c = this.cur;
    if (!n && !this.pending && s >= (this.resume || 0) && !(c && c.s >= this.trail.length - 1)) this.prepare(s, speed);
    if (n && s >= n.s - .5 || n && !c && !n.gap) {
      if (n.gap) { this.cur = this.next = null; this.show(false); }
      else if (performance.now() - n.t > MIN_HOLD) {
        this.front = n.i; this.cur = { ...n, end: n.s + Math.max(MIN_STEP, speed * MIN_HOLD / 1000 * 1.25) }; this.next = null; this.show(true);
        this.els[n.i].classList.add('on'); this.els[1 - n.i].classList.remove('on');
      }
    }
    if (this.cur) {
      const k = Math.max(0, Math.min(1.15, (s - this.cur.s) / (((this.next && !this.next.gap ? this.next.s : this.cur.end) - this.cur.s) || 1)));
      const p = this.panos[this.front], v = this.pov(Math.max(s, this.cur.s), k); // zooming toward the next spot reads as moving
      p.setPov({ heading: v.heading, pitch: v.pitch }); p.setZoom(v.zoom);
    }
  }
  resize() { this.panos.forEach(p => p && this.maps.event.trigger(p, 'resize')); }
}
