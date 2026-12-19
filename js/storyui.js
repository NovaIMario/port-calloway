// The story on screen: letterbox bars and subtitles in cut scenes, fades to black with a caption,
// the choice dialog, the Ferryman case board, and the Calloway Gazette. The dialogs pause the game
// like the shop does, and work with the mouse, the keyboard, touch and a gamepad.
import { CLUES } from './story/ferryman.js';
import { HEADLINES, streetItems } from './news.js';
import { nameOf } from './director.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export class StoryUI {
  // game: { director, world, paperStats(), onAnswer() }
  constructor(game) {
    this.game = game;
    this.el = $('story');
    this.card = $('story-card');
    this.kind = null;   // 'choice' | 'board' | 'paper'
    this.focus = 0;
    this.papers = [];   // headlines still to show
    this.el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); this.move(1); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); this.move(-1); }
      else if (e.key === 'Escape' && this.kind === 'paper') { e.preventDefault(); this.close(); }
    });
    this.card.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (b) this.pick(b.dataset.v);
    });
  }

  get open() { return !!this.kind; }
  get d() { return this.game.director; }

  buttons() { return [...this.card.querySelectorAll('button[data-v]')]; }
  move(k) {
    const bs = this.buttons();
    if (!bs.length) return;
    this.focus = (this.focus + k + bs.length) % bs.length;
    bs[this.focus].focus();
  }

  show(kind, html, focus = 0) {
    this.kind = kind;
    this.card.className = `story-card ${kind}`;
    this.card.innerHTML = html;
    this.el.hidden = false;
    document.exitPointerLock?.();
    this.focus = focus;
    this.move(0);
  }

  close() {
    this.kind = null;
    this.el.hidden = true;
    this.game.input?.requestLock();
    this.game.canvas?.focus();
  }

  // ---- what to show, polled every frame ----
  update() {
    const d = this.d;
    if (this.kind) return;
    const q = d.pending;
    if (q?.kind === 'choice') this.showChoice(q);
    else if (q?.kind === 'board') this.showBoard(q);
    else if (this.papers.length && !d.cinema && !d.fade) this.showPaper(this.papers.shift());
  }

  showChoice(q) {
    this.show('choice', `<p class="story-kicker">Your call</p><h2>${esc(q.prompt)}</h2>
      <div class="story-options">${q.options.map((o) => `<button data-v="${esc(o.id)}"><b>${esc(o.label)}</b>${o.hint ? `<span>${esc(o.hint)}</span>` : ''}</button>`).join('')}</div>`);
  }

  showBoard(q, msg = '') {
    const got = this.d.flags.clues || [];
    const clues = Object.keys(CLUES).filter((id) => got.includes(id));
    this.show('board', `<p class="story-kicker">Det. Ruiz's case board</p><h2>The Ferryman</h2>
      <div class="board-grid">
        <div class="board-clues"><h3>What we know</h3><ul>${clues.map((id) => `<li>${esc(CLUES[id])}</li>`).join('')}</ul></div>
        <div class="board-suspects"><h3>Who did it?</h3>${q.suspects.map((s) => `<button data-v="${esc(s.id)}"><b>${esc(s.name)}</b><span>${esc(s.about)}</span></button>`).join('')}
        <p class="board-msg" role="status" aria-live="polite">${msg ? `<b>${esc(nameOf('ruiz'))}</b> ${esc(msg)}` : 'Pick the one the evidence points to.'}</p></div>
      </div>`, this.focus);
  }

  showPaper(id) {
    const h = HEADLINES[id];
    if (!h) return;
    const small = streetItems(this.game.paperStats());
    this.show('paper', `<div class="paper"><div class="masthead">The Calloway Gazette</div>
      <div class="paper-date">${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })} · 40p</div>
      <h2>${esc(h.head)}</h2><p class="paper-sub">${esc(h.sub)}</p><p class="paper-body">${esc(h.body)}</p>
      <div class="paper-small"><h3>Around the harbour</h3>${small.map((t) => `<p>${esc(t)}</p>`).join('')}</div></div>
      <div class="story-options"><button data-v="ok"><b>Put it down</b></button></div>`);
  }

  pick(v) {
    const d = this.d;
    if (this.kind === 'choice') { d.answer(v); this.close(); this.game.audio?.blip(0.4); }
    else if (this.kind === 'board') {
      const r = d.accuse(v);
      if (!r) return;
      if (r.ok) { this.close(); this.game.audio?.cash(); }
      else { this.focus = this.buttons().findIndex((b) => b.dataset.v === v); this.showBoard(d.pending, r.line); this.game.audio?.dry(); }
    } else if (this.kind === 'paper') this.close();
  }

  paper(id) { if (HEADLINES[id]) this.papers.push(id); }

  // The gamepad, while a dialog is open.
  pad(ui) {
    if (!this.kind || !ui) return;
    if (ui.up) this.move(-1);
    if (ui.down) this.move(1);
    if (ui.ok) { const b = this.buttons()[this.focus]; if (b) this.pick(b.dataset.v); }
    if (ui.back && this.kind === 'paper') this.close();
  }

  // ---- cut scenes and fades, drawn every frame ----
  frame(touch) {
    const d = this.d;
    const cine = !!d.scene || (!!d.pending && !this.kind);
    document.body.classList.toggle('cinema', cine || !!d.fade);
    const sub = $('scene-line');
    if (d.line) {
      const html = `<b>${esc(d.line.who)}</b>${esc(d.line.text)}`;
      if (sub.dataset.html !== html) { sub.innerHTML = html; sub.dataset.html = html; }
      sub.hidden = false;
    } else sub.hidden = true;
    $('scene-skip').textContent = touch ? 'Tap to skip' : 'Enter to skip';
    const f = $('fade');
    f.style.opacity = d.dark.toFixed(3);
    f.hidden = !d.fade;
    const cap = d.fade?.caption ?? '';
    if ($('fade-caption').textContent !== cap) $('fade-caption').textContent = cap;
  }
}
