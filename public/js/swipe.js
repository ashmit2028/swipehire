// swipe.js: the reusable swipe deck (drag with mouse or finger, buttons, or arrow keys).
// Used for job cards (students), blind candidate cards (recruiters) and hackathon team-up.

function createDeck({ root, items, renderCard, stamps = { right: 'APPLY', left: 'SKIP', up: 'SAVE' }, allowUp = true, onSwipe, onEmpty, onChange }) {
  let index = 0;
  let busy = false;
  const THRESHOLD = 110;

  function cardHtml(item, pos) {
    const cls = pos === 0 ? 'top' : `behind-${pos}`;
    return `<article class="swipe-card ${cls}" data-pos="${pos}" aria-hidden="${pos !== 0}">
      <div class="stamp s-right">${esc(stamps.right)}</div>
      <div class="stamp s-left">${esc(stamps.left)}</div>
      ${allowUp ? `<div class="stamp s-up">${esc(stamps.up)}</div>` : ''}
      ${renderCard(item)}
    </article>`;
  }

  function render() {
    const visible = items.slice(index, index + 3);
    if (!visible.length) {
      root.innerHTML = '';
      if (onEmpty) onEmpty();
      if (onChange) onChange(null);
      return;
    }
    // Draw back-to-front so the top card is last in the DOM.
    root.innerHTML = visible.map((it, i) => cardHtml(it, i)).reverse().join('');
    const top = root.querySelector('.swipe-card.top');
    attachDrag(top);
    if (onChange) onChange(items[index]);
  }

  function setStamps(card, dx, dy) {
    const r = card.querySelector('.s-right');
    const l = card.querySelector('.s-left');
    const u = card.querySelector('.s-up');
    r.style.opacity = Math.max(0, Math.min(1, dx / THRESHOLD));
    l.style.opacity = Math.max(0, Math.min(1, -dx / THRESHOLD));
    if (u) u.style.opacity = Math.abs(dx) < 60 ? Math.max(0, Math.min(1, -dy / THRESHOLD)) : 0;
  }

  function attachDrag(card) {
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let dy = 0;
    let dragging = false;
    card.addEventListener('pointerdown', (e) => {
      if (busy || e.button > 0 || e.target.closest('button, a, input, textarea, details, summary')) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      card.setPointerCapture(e.pointerId);
      card.classList.remove('animating');
    });
    card.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dx = e.clientX - startX;
      dy = e.clientY - startY;
      card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)`;
      setStamps(card, dx, dy);
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      if (dx > THRESHOLD) swipe('right');
      else if (dx < -THRESHOLD) swipe('left');
      else if (allowUp && dy < -THRESHOLD && Math.abs(dx) < 80) swipe('up');
      else {
        card.classList.add('animating');
        card.style.transform = '';
        setStamps(card, 0, 0);
      }
      dx = 0;
      dy = 0;
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }

  // Fly the top card off screen, then call onSwipe. If that fails, bring it back.
  async function swipe(dir, { silent = false, stampText } = {}) {
    if (busy || index >= items.length) return;
    if (dir === 'up' && !allowUp) return;
    busy = true;
    const card = root.querySelector('.swipe-card.top');
    const item = items[index];
    if (stampText) card.querySelector('.s-right').textContent = stampText;
    const out = {
      right: 'translate(140%, -30px) rotate(24deg)',
      left: 'translate(-140%, -30px) rotate(-24deg)',
      up: 'translate(0, -140%) rotate(-4deg)',
    }[dir];
    setStamps(card, dir === 'right' ? 200 : dir === 'left' ? -200 : 0, dir === 'up' ? -200 : 0);
    card.classList.add('animating');
    card.style.transform = out;
    card.style.opacity = '0';
    await new Promise((r) => setTimeout(r, 260));
    index += 1;
    render();
    busy = false;
    if (!silent && onSwipe) {
      try {
        await onSwipe(dir, item);
      } catch (ex) {
        index = Math.max(0, items.indexOf(item));
        render();
        toast(ex.message);
      }
    }
  }

  function undo(item) {
    const i = items.indexOf(item);
    if (i === -1) return;
    index = i;
    render();
    const card = root.querySelector('.swipe-card.top');
    if (card) {
      card.style.transform = 'translateY(-40px) scale(1.04)';
      card.style.opacity = '0';
      requestAnimationFrame(() => {
        card.classList.add('animating');
        card.style.transform = '';
        card.style.opacity = '';
      });
    }
  }

  function onKey(e) {
    if (!root.isConnected || $('#modal').classList.contains('open')) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); swipe('right'); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); swipe('left'); }
    if (e.key === 'ArrowUp' && allowUp) { e.preventDefault(); swipe('up'); }
  }
  document.addEventListener('keydown', onKey);

  render();
  return {
    swipe,
    undo,
    current: () => items[index],
    remaining: () => items.length - index,
    destroy: () => document.removeEventListener('keydown', onKey),
  };
}
