// The war table canvas: layout, cached landscape, zoom and pan, and pointer gestures.
// A tap, a drag and a pinch are told apart so that zooming never places or moves a unit.

import { createProjection, drawMist, makeMist, paintTerrain } from '../render/boardRenderer.js';

const MAX_ZOOM = 3.5;
const DRAG_SLOP = 8;
const REPAINT_DELAY = 200;

const QUALITY = {
  high: { dpr: 2.5, pixels: 9e6 },
  med: { dpr: 1.6, pixels: 5e6 },
  low: { dpr: 1, pixels: 2e6 },
};

export class BoardView {
  constructor(stageEl, canvas, handlers) {
    this.stageEl = stageEl;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.handlers = handlers;
    this.quality = 'high';
    this.stage = null;
    this.key = '';
    this.proj = null;
    this.zoom = 1;
    this.tx = 0;
    this.ty = 0;
    this.cache = document.createElement('canvas');
    this.cacheState = '';
    this.cacheDensity = 1;
    this.repaintAt = 0;
    this.needsLayout = true;
    this.pointers = new Map();
    this.gesture = null;
    this.pinch = null;
    this.suppress = false;
    this.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    new ResizeObserver(() => {
      this.needsLayout = true;
    }).observe(stageEl);
    this._bind();
  }

  setStage(stage, key, resetCamera = true) {
    this.stage = stage;
    this.key = key;
    this.cacheState = '';
    this.needsLayout = true;
    if (resetCamera) this.fit();
  }

  setQuality(quality) {
    this.quality = QUALITY[quality] ? quality : 'high';
    this.needsLayout = true;
  }

  get dpr() {
    return Math.min(window.devicePixelRatio || 1, QUALITY[this.quality].dpr);
  }

  _layout() {
    const width = Math.floor(this.stageEl.clientWidth);
    const height = Math.floor(this.stageEl.clientHeight);
    if (width < 40 || height < 40) return false;
    const turned = this.proj?.portrait;
    this.proj = createProjection(width, height);
    if (turned !== this.proj.portrait) this.fit();
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.mist = makeMist(width, height, 1);
    this.needsLayout = false;
    this._clamp();
    return true;
  }

  _targetDensity() {
    const { width, height } = this.proj;
    const wanted = this.dpr * Math.min(this.zoom, 2.2);
    return Math.min(wanted, Math.sqrt(QUALITY[this.quality].pixels / (width * height)));
  }

  _paintCache() {
    const { width, height } = this.proj;
    const density = this._targetDensity();
    const state = `${this.key}|${width}x${height}|${density.toFixed(2)}`;
    if (state === this.cacheState) return;
    this.cache.width = Math.round(width * density);
    this.cache.height = Math.round(height * density);
    const g = this.cache.getContext('2d');
    g.setTransform(density, 0, 0, density, 0, 0);
    paintTerrain(g, this.stage, this.proj, this.key);
    this.cacheState = state;
    this.cacheDensity = density;
  }

  // Draws one frame: cached landscape, then whatever `paint` adds, then drifting mist.
  frame(time, shake, paint) {
    if (!this.stage) return;
    if (this.needsLayout) {
      if (!this._layout()) return;
      this._paintCache();
    } else if (this.repaintAt && performance.now() >= this.repaintAt && !this.pointers.size) {
      this.repaintAt = 0;
      this._paintCache();
    } else if (!this.cacheState.startsWith(`${this.key}|`)) {
      this._paintCache();
    }

    const { ctx, proj, dpr, zoom } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * (this.tx + shake.x), dpr * (this.ty + shake.y));
    ctx.drawImage(this.cache, 0, 0, proj.width, proj.height);
    paint(ctx, proj, this.cacheDensity);
    if (!this.calm) drawMist(ctx, this.mist, proj, time);
  }

  _clamp() {
    if (!this.proj) return;
    const { width, height } = this.proj;
    this.tx = Math.min(0, Math.max(width * (1 - this.zoom), this.tx));
    this.ty = Math.min(0, Math.max(height * (1 - this.zoom), this.ty));
  }

  zoomTo(next, px, py) {
    if (!this.proj) return;
    const zoom = Math.max(1, Math.min(MAX_ZOOM, next));
    const x = px ?? this.proj.width / 2;
    const y = py ?? this.proj.height / 2;
    const wx = (x - this.tx) / this.zoom;
    const wy = (y - this.ty) / this.zoom;
    this.zoom = zoom;
    this.tx = x - wx * zoom;
    this.ty = y - wy * zoom;
    this._clamp();
    this.repaintAt = performance.now() + REPAINT_DELAY;
    this.handlers.onZoom?.(zoom);
  }

  zoomBy(factor) {
    this.zoomTo(this.zoom * factor);
  }

  fit() {
    this.zoom = 1;
    this.tx = 0;
    this.ty = 0;
    this.repaintAt = performance.now() + REPAINT_DELAY;
    this.handlers.onZoom?.(1);
  }

  // Centers the camera on a grid coordinate (gx, gy) and optionally adjusts zoom.
  centerOn(gx, gy, nextZoom = null) {
    if (!this.proj) return;
    if (nextZoom !== null) {
      this.zoom = Math.max(1, Math.min(MAX_ZOOM, nextZoom));
      this.handlers.onZoom?.(this.zoom);
    }
    const [wx, wy] = this.proj.point(gx, gy);
    this.tx = this.proj.width / 2 - wx * this.zoom;
    this.ty = this.proj.height / 2 - wy * this.zoom;
    this._clamp();
    this.repaintAt = performance.now() + REPAINT_DELAY;
  }

  getViewportGridBounds() {
    if (!this.proj) return null;
    const invZ = 1 / this.zoom;
    const topLeft = this.proj.toGrid(-this.tx * invZ, -this.ty * invZ);
    const botRight = this.proj.toGrid((this.proj.width - this.tx) * invZ, (this.proj.height - this.ty) * invZ);
    return {
      minX: Math.min(topLeft.x, botRight.x),
      maxX: Math.max(topLeft.x, botRight.x),
      minY: Math.min(topLeft.y, botRight.y),
      maxY: Math.max(topLeft.y, botRight.y),
    };
  }

  // Pans just enough to keep the cell on screen while zoomed in.
  reveal(col, row) {
    if (!this.proj || this.zoom <= 1) return;
    const [x, y] = this.proj.center(col, row);
    const margin = this.proj.c * this.zoom;
    const sx = x * this.zoom + this.tx;
    const sy = y * this.zoom + this.ty;
    if (sx < margin || sx > this.proj.width - margin) this.tx = this.proj.width / 2 - x * this.zoom;
    if (sy < margin || sy > this.proj.height - margin) this.ty = this.proj.height / 2 - y * this.zoom;
    this._clamp();
  }

  _local(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  _cell({ x, y }) {
    return this.proj ? this.proj.cellAt((x - this.tx) / this.zoom, (y - this.ty) / this.zoom) : null;
  }

  _grid({ x, y }) {
    return this.proj.toGrid((x - this.tx) / this.zoom, (y - this.ty) / this.zoom);
  }

  _bind() {
    const { canvas } = this;

    canvas.addEventListener('pointerdown', (e) => {
      if ((e.button !== 0 && e.button !== 2) || !this.proj) return;
      canvas.setPointerCapture(e.pointerId);
      const at = this._local(e);
      this.pointers.set(e.pointerId, at);
      if (this.pointers.size === 2) {
        this.lastTap = null;
        this.handlers.onBoxPreview?.(null, null);
        this.handlers.onOrderDragPreview?.(null, null);
        const [a, b] = [...this.pointers.values()];
        this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom };
        this.suppress = true;
        if (this.gesture?.grabbed) this.handlers.onDrop(null);
        this.gesture = null;
      } else if (this.pointers.size === 1 && !this.suppress) {
        const cell = this._cell(at);
        const secondary = e.button === 2;
        if (secondary) this.lastTap = null;
        const orderDrag = Boolean(cell && this.handlers.isOrderDragMode?.(e, secondary));
        const boxSelect = !secondary && !orderDrag && Boolean(cell && this.handlers.isBoxMode?.(e));
        const paintSelect = !secondary && !orderDrag && Boolean(cell && this.handlers.isPaintMode?.(e));
        const linePaint = !secondary && !orderDrag && !boxSelect && !paintSelect && Boolean(cell && this.handlers.isLineMode?.(e));
        const grabbed = !secondary && !orderDrag && !boxSelect && !paintSelect && !linePaint && Boolean(cell && this.handlers.onGrab(cell));
        this.gesture = { start: at, startCell: cell, lastCell: cell, tx: this.tx, ty: this.ty, moved: false, grabbed, linePaint, orderDrag, secondary, boxSelect, paintSelect, longPressed: false };
        if (orderDrag) {
          const gPt = this._grid(at);
          this.handlers.onOrderDragPreview?.(gPt, gPt);
        }
        if (paintSelect) this.handlers.onPaintSelect?.(cell, cell);
        if (e.pointerType === 'touch' && cell && !grabbed && !linePaint) {
          clearTimeout(this._longPressTimer);
          this._longPressTimer = setTimeout(() => {
            if (this.gesture && !this.gesture.moved) {
              this.gesture.longPressed = true;
              this.handlers.onPeek?.(cell);
            }
          }, 420);
        }
        if (linePaint) this.handlers.onLinePreview?.(cell, cell);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      const at = this._local(e);
      if (!this.pointers.has(e.pointerId)) {
        if (e.pointerType === 'mouse') this.handlers.onHover(this._cell(at));
        return;
      }
      this.pointers.set(e.pointerId, at);
      if (this.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        this.zoomTo((this.pinch.zoom * dist) / (this.pinch.dist || 1), (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      const gesture = this.gesture;
      if (!gesture || this.suppress) return;
      const dx = at.x - gesture.start.x;
      const dy = at.y - gesture.start.y;
      if (!gesture.moved && Math.hypot(dx, dy) <= DRAG_SLOP) return;
      gesture.moved = true;
      this.lastTap = null;
      clearTimeout(this._longPressTimer);
      if (gesture.orderDrag) {
        this.handlers.onOrderDragPreview?.(this._grid(gesture.start), this._grid(at));
      } else if (gesture.boxSelect) {
        this.handlers.onBoxPreview?.(this._grid(gesture.start), this._grid(at));
      } else if (gesture.paintSelect) {
        const cell = this._cell(at);
        if (cell) { this.handlers.onPaintSelect?.(gesture.lastCell, cell); gesture.lastCell = cell; }
      } else if (gesture.linePaint) {
        const cell = this._cell(at);
        if (cell) this.handlers.onLinePreview?.(gesture.startCell, cell);
      } else if (gesture.grabbed) this.handlers.onDrag(this._grid(at));
      else if (this.zoom > 1) {
        this.tx = gesture.tx + dx;
        this.ty = gesture.ty + dy;
        this._clamp();
      }
    });

    const end = (e, cancelled) => {
      clearTimeout(this._longPressTimer);
      if (cancelled) this.lastTap = null;
      if (!this.pointers.delete(e.pointerId)) return;
      const gesture = this.gesture;
      this.gesture = null;
      if (cancelled) { this.handlers.onBoxPreview?.(null, null); this.handlers.onOrderDragPreview?.(null, null); }
      if (this.pointers.size < 2) this.pinch = null;
      if (gesture && !this.suppress) {
        const cell = cancelled ? null : this._cell(this._local(e));
        if (cancelled && gesture.grabbed) this.handlers.onDrop(null);
        if (gesture.orderDrag) {
          if (cancelled) this.handlers.onOrderDragPreview?.(null, null);
          else this.handlers.onOrderDragCommit?.(this._grid(gesture.start), this._grid(this._local(e)), gesture.moved);
        } else if (cancelled || gesture.secondary || gesture.longPressed) {
          // Long-press already showed squad/terrain inspection; skip tap action.
        } else if (gesture.boxSelect && gesture.moved) {
          this.handlers.onBoxSelect?.(this._grid(gesture.start), this._grid(this._local(e)));
        } else if (gesture.paintSelect) {
          this.lastTap = null;
        } else if (gesture.linePaint) {
          this.handlers.onLineCommit?.(cancelled ? null : gesture.startCell, cell);
        } else if (gesture.grabbed && (gesture.moved || cancelled)) this.handlers.onDrop(cell);
        else {
          if (gesture.grabbed) this.handlers.onDrop(null);
          if (!gesture.moved && cell) {
            const now = performance.now();
            const prev = this.lastTap;
            if (prev && now - prev.time < 330 && prev.col === cell.col && prev.row === cell.row && prev.pointerType === e.pointerType) {
              this.lastTap = null;
              this.handlers.onDoubleTap?.(cell);
            } else {
              this.lastTap = { ...cell, time: now, pointerType: e.pointerType };
              this.handlers.onTap(cell);
            }
          } else this.lastTap = null;
        }
      }
      if (!this.pointers.size) this.suppress = false;
    };
    canvas.addEventListener('pointerup', (e) => end(e, false));
    canvas.addEventListener('pointercancel', (e) => end(e, true));
    canvas.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !this.pointers.size) this.handlers.onHover(null);
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const at = this._local(e);
        this.zoomTo(this.zoom * (e.deltaY < 0 ? 1.16 : 1 / 1.16), at.x, at.y);
      },
      { passive: false }
    );

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.pointerType === 'touch') {
        const cell = this._cell(this._local(e));
        if (cell) this.handlers.onPeek?.(cell);
        return;
      }
    });
  }
}
