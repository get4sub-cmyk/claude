// 태블릿용 터치 조작: 왼쪽 조이스틱(이동), 오른쪽 조이스틱(조준하고 떼면 던지기), 점프·대시 단추.
export function createTouch({ onPress }) {
  const $ = (id) => document.getElementById(id);
  const move = { x: 0, z: 0 };
  let aiming = null;           // 조준 중인 방향 { x, y }
  let shot = null;             // 손을 뗀 순간의 방향
  const touch = {
    enabled: false,
    move,
    get aiming() { return aiming; },
    takeShot() { const s = shot; shot = null; return s; },
    reset() { move.x = move.z = 0; aiming = shot = null; },
  };
  const enable = () => { touch.enabled = true; document.body.classList.add('touch'); };
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) enable();
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') enable(); }, true);

  // 손가락 하나가 조이스틱 하나를 잡는다.
  function stick(base, onMove, onEnd) {
    const knob = base.firstElementChild;
    let finger = null;
    const read = (e) => {
      const r = base.getBoundingClientRect(), radius = r.width / 2;
      let x = (e.clientX - r.left - radius) / (radius * 0.75), y = (e.clientY - r.top - radius) / (radius * 0.75);
      const length = Math.hypot(x, y);
      if (length > 1) { x /= length; y /= length; }
      knob.style.transform = `translate(${x * radius * 0.6}px, ${y * radius * 0.6}px)`;
      onMove(x, y);
    };
    const end = (e, cancelled) => {
      if (e.pointerId !== finger) return;
      finger = null;
      knob.style.transform = '';
      onEnd(cancelled);
    };
    base.addEventListener('pointerdown', (e) => {
      if (finger !== null) return;
      e.preventDefault();
      finger = e.pointerId;
      base.setPointerCapture(finger);
      read(e);
    });
    base.addEventListener('pointermove', (e) => { if (e.pointerId === finger) read(e); });
    base.addEventListener('pointerup', (e) => end(e, false));
    base.addEventListener('pointercancel', (e) => end(e, true));
  }
  stick($('moveStick'), (x, y) => {
    const far = Math.hypot(x, y) > 0.25;
    move.x = far ? x : 0;
    move.z = far ? y : 0;
  }, () => { move.x = move.z = 0; });
  stick($('aimStick'), (x, y) => { aiming = { x, y }; }, (cancelled) => {
    if (!cancelled) shot = aiming;
    aiming = null;
  });
  for (const button of document.querySelectorAll('[data-press]')) {
    button.addEventListener('pointerdown', (e) => { e.preventDefault(); onPress(button.dataset.press); });
  }
  return touch;
}
