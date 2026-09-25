/* global fabric, ReticleUI, reticleIcon, ZoomMath, CopyRegion */

// Load Fabric.js from node_modules via dynamic script tag.
const fabricScript = document.createElement('script');
fabricScript.src = '../../node_modules/fabric/dist/fabric.min.js';
document.head.appendChild(fabricScript);

// One-time toolbar entrance via the shared stagger recipe
const toolbarEl = document.getElementById('toolbar');
if (toolbarEl && window.ReticleUI) {
  toolbarEl.classList.add('t-stagger');
  window.ReticleUI.stagger(toolbarEl);
}

// Queue image path if IPC arrives before Fabric loads
let pendingImagePath = null;
window.api.onEditorImage((imagePath) => {
  pendingImagePath = imagePath;
});

fabricScript.onload = () => {
  initEditor();
};

function initEditor() {
  // ── State ──
  let canvas;
  let currentTool = 'select'; // overridden by preference after load
  let currentColor = '#ff0000';
  let strokeWidth = 4;
  let isFilled = false;
  let fontSize = 24;
  let counterValue = 1;
  let isDrawing = false;
  let drawStart = null;
  let tempShape = null;
  let imageLoaded = false;
  let copiedRegion = null;
  let copyToastTimer = null;

  // The scene is the image at full resolution (1 unit = 1 image pixel).
  // imageScale is the capture's pixel density (2 on Retina) and zoom is
  // CSS px per image pixel, so real size is zoom = 1 / imageScale.
  let sceneW = 0;
  let sceneH = 0;
  let imageScale = 1;
  let zoom = 1;
  let zoomMode = 'fit'; // 'fit' tracks the window size, 'manual' holds the level
  const canvasContainer = document.getElementById('canvas-container');

  // Annotation sizes are chosen in points so they look the same on any
  // capture density; convert to image pixels for the scene
  const pt = (n) => n * imageScale;

  // Undo/Redo - stores {json, canvasWidth, canvasHeight} snapshots
  let undoStack = [];
  let redoStack = [];
  let ignoreHistoryChange = false;
  let baseState = null; // initial image load - undo floor

  // ── Canvas Setup ──
  canvas = new fabric.Canvas('canvas', {
    selection: true,
    preserveObjectStacking: true,
  });

  // ── Customize selection controls (design-system tokens) ──
  const borderStrong =
    getComputedStyle(document.documentElement).getPropertyValue('--border-strong').trim() ||
    'hsl(240 5% 24%)';
  fabric.Object.prototype.set({
    transparentCorners: false,
    cornerColor: 'hsl(0, 0%, 98%)',
    cornerStrokeColor: 'hsl(240, 3.7%, 15.9%)',
    cornerSize: 8,
    cornerStyle: 'circle',
    borderColor: borderStrong,
    borderScaleFactor: 1.5,
    borderDashArray: null,
    padding: 4,
    rotatingPointOffset: 20,
  });

  // Custom rotation control icon
  fabric.Object.prototype.controls.mtr = new fabric.Control({
    x: 0,
    y: -0.5,
    offsetY: -24,
    cursorStyle: 'grab',
    actionHandler: fabric.controlsUtils.rotationWithSnapping,
    actionName: 'rotate',
    render: function(ctx, left, top, styleOverride, fabricObject) {
      const size = 16;
      ctx.save();
      ctx.translate(left, top);
      // Draw circle background
      ctx.beginPath();
      ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'hsl(0, 0%, 98%)';
      ctx.fill();
      ctx.strokeStyle = 'hsl(240, 3.7%, 15.9%)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Draw rotation arrow
      ctx.beginPath();
      ctx.arc(0, 0, 4, -Math.PI * 0.8, Math.PI * 0.5);
      ctx.strokeStyle = 'hsl(240, 5%, 30%)';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      // Arrowhead
      const endAngle = Math.PI * 0.5;
      const ax = Math.cos(endAngle) * 4;
      const ay = Math.sin(endAngle) * 4;
      ctx.beginPath();
      ctx.moveTo(ax + 2, ay - 1);
      ctx.lineTo(ax, ay);
      ctx.lineTo(ax - 1, ay - 2.5);
      ctx.stroke();
      ctx.restore();
    },
    cornerSize: 16,
  });

  // Save state BEFORE a change - captures what to undo back to
  let lastState = null;

  function captureCurrentState() {
    return {
      json: canvas.toJSON(['selectable', 'evented']),
      canvasWidth: sceneW,
      canvasHeight: sceneH,
    };
  }

  function saveState() {
    if (ignoreHistoryChange) return;
    if (lastState) {
      undoStack.push(lastState);
      if (undoStack.length > 50) undoStack.shift();
    }
    redoStack = [];
    lastState = captureCurrentState();
  }

  function restoreState(state) {
    ignoreHistoryChange = true;
    setSceneSize(state.canvasWidth, state.canvasHeight);
    canvas.loadFromJSON(state.json, () => {
      canvas.renderAll();
      ignoreHistoryChange = false;
    });
  }

  function undo() {
    if (undoStack.length === 0) {
      if (!baseState) return;
      redoStack.push(lastState);
      lastState = baseState;
      restoreState(baseState);
      return;
    }
    redoStack.push(lastState);
    lastState = undoStack.pop();
    restoreState(lastState);
  }

  function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(lastState);
    lastState = redoStack.pop();
    restoreState(lastState);
  }

  // ── Zoom ──
  function availableViewSize() {
    const style = getComputedStyle(canvasContainer);
    return {
      width: canvasContainer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      height: canvasContainer.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
    };
  }

  function fitZoomLevel() {
    const view = availableViewSize();
    return ZoomMath.fitZoom(sceneW, sceneH, view.width, view.height, imageScale);
  }

  function maxZoomLevel() {
    return ZoomMath.maxCanvasZoom(sceneW, sceneH, window.devicePixelRatio);
  }

  // Resize the canvas to the scene at the new zoom, keeping the image
  // point under `anchor` (client coords, default view center) in place
  function applyZoom(nextZoom, anchor) {
    const view = canvasContainer.getBoundingClientRect();
    const ax = anchor ? anchor.x : view.left + view.width / 2;
    const ay = anchor ? anchor.y : view.top + view.height / 2;
    const before = canvas.upperCanvasEl.getBoundingClientRect();
    const sx = (ax - before.left) / zoom;
    const sy = (ay - before.top) / zoom;

    zoom = nextZoom;
    // Above real size, show crisp pixels instead of a smeared upscale
    canvas.imageSmoothingEnabled = zoom * imageScale <= 1;
    canvas.setDimensions({
      width: Math.max(1, Math.round(sceneW * zoom)),
      height: Math.max(1, Math.round(sceneH * zoom)),
    });
    canvas.setViewportTransform([zoom, 0, 0, zoom, 0, 0]);
    canvas.requestRenderAll();

    const after = canvas.upperCanvasEl.getBoundingClientRect();
    canvasContainer.scrollLeft += after.left + sx * zoom - ax;
    canvasContainer.scrollTop += after.top + sy * zoom - ay;
    updateZoomLabel();
  }

  function setSceneSize(width, height) {
    sceneW = width;
    sceneH = height;
    const target = zoomMode === 'fit' ? fitZoomLevel() : ZoomMath.clampZoom(zoom, imageScale, maxZoomLevel());
    applyZoom(target);
  }

  function setZoomLevel(nextZoom, anchor) {
    if (!sceneW) return;
    zoomMode = 'manual';
    applyZoom(ZoomMath.clampZoom(nextZoom, imageScale, maxZoomLevel()), anchor);
  }

  function zoomToFit() {
    if (!sceneW) return;
    zoomMode = 'fit';
    applyZoom(fitZoomLevel());
  }

  function handleZoomAction(action) {
    if (action === 'in') setZoomLevel(ZoomMath.stepZoom(zoom, 1, imageScale));
    else if (action === 'out') setZoomLevel(ZoomMath.stepZoom(zoom, -1, imageScale));
    else if (action === 'actual') setZoomLevel(ZoomMath.actualSizeZoom(imageScale));
    else if (action === 'fit') zoomToFit();
  }

  const zoomLevelEl = document.getElementById('zoom-level');
  function updateZoomLabel() {
    zoomLevelEl.textContent = `${ZoomMath.zoomPercent(zoom, imageScale)}%`;
  }

  document.getElementById('btn-zoom-out').innerHTML = reticleIcon('minus', 14);
  document.getElementById('btn-zoom-in').innerHTML = reticleIcon('plus', 14);
  document.getElementById('btn-zoom-out').addEventListener('click', () => handleZoomAction('out'));
  document.getElementById('btn-zoom-in').addEventListener('click', () => handleZoomAction('in'));
  document.getElementById('btn-zoom-fit').addEventListener('click', () => handleZoomAction('fit'));
  zoomLevelEl.addEventListener('click', () => {
    const atActual = ZoomMath.zoomPercent(zoom, imageScale) === 100;
    handleZoomAction(atActual ? 'fit' : 'actual');
  });

  // Cmd +/-/0/9 are routed from the main process so the app menu cannot
  // zoom the whole page instead
  window.api.onEditorZoom(handleZoomAction);

  // Pinch (ctrlKey wheel) or Cmd+scroll zooms around the cursor; plain
  // two-finger scroll pans the view natively
  canvasContainer.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = Math.max(-50, Math.min(50, e.deltaY));
      setZoomLevel(zoom * Math.exp(-delta * 0.01), { x: e.clientX, y: e.clientY });
    },
    { passive: false }
  );

  window.addEventListener('resize', () => {
    if (zoomMode === 'fit' && sceneW) applyZoom(fitZoomLevel());
  });

  // Export a scene rect (default: the whole image) at full resolution,
  // independent of the current zoom
  function sceneDataURL(rect) {
    const r = rect || { left: 0, top: 0, width: sceneW, height: sceneH };
    return canvas.toDataURL({ format: 'png', ...ZoomMath.sceneRectToCrop(r, zoom) });
  }

  // ── Load default tool from preferences ──
  let rightClickSelect = true;
  window.api.getPreferences().then((prefs) => {
    if (prefs.defaultTool && prefs.defaultTool !== 'select') {
      setTool(prefs.defaultTool);
    }
    rightClickSelect = prefs.rightClickSelect !== false;
  });

  // ── Right-click switches to the Select tool and grabs whatever is
  // under the cursor, so annotations can be moved without leaving the
  // current tool via the toolbar (preference: rightClickSelect) ──
  document.getElementById('canvas-container').addEventListener('contextmenu', (e) => {
    if (!rightClickSelect) return;
    e.preventDefault();
    setTool('select');
    const target = canvas.findTarget(e, false);
    if (target) {
      canvas.setActiveObject(target);
      canvas.renderAll();
    }
  });

  // ── Load Image ──
  // Handle image path from either the queued IPC message or via getImagePath fallback
  if (pendingImagePath) {
    loadImage(pendingImagePath);
  } else {
    window.api.getImagePath().then((imgPath) => {
      if (imgPath && !imageLoaded) loadImage(imgPath);
    });
  }
  // Also listen for any future IPC messages (in case of late delivery)
  window.api.onEditorImage((imagePath) => {
    if (!imageLoaded) loadImage(imagePath);
  });

  async function loadImage(imagePath) {
    if (imageLoaded) return;
    imageLoaded = true;

    const scale = await window.api.getImageScale(imagePath).catch(() => 1);

    fabric.Image.fromURL(`file://${imagePath}`, (img) => {
      if (!img || !img.width) {
        console.error('Failed to load image:', imagePath);
        imageLoaded = false;
        return;
      }

      // Keep every image pixel in the scene; zoom handles the display size
      imageScale = scale || 1;
      zoomMode = 'fit';
      setSceneSize(img.width, img.height);
      canvas.setBackgroundImage(img, canvas.renderAll.bind(canvas), {
        originX: 'left',
        originY: 'top',
      });
      if (canvas.isDrawingMode) canvas.freeDrawingBrush.width = pt(strokeWidth);

      // Save as base state (undo floor)
      baseState = captureCurrentState();
      lastState = captureCurrentState();
    });
  }

  // ── Save state on object modifications (move, resize, rotate) ──
  canvas.on('object:modified', () => {
    saveState();
  });

  // ── Tool Selection ──
  const toolBtns = document.querySelectorAll('.tool-btn');
  toolBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setTool(btn.dataset.tool);
    });
  });

  // Option sections fade/slide with the shared t-panel recipe.
  // Hides wait for the exit transition before collapsing the layout.
  const sectionHideTimers = new WeakMap();

  function setSectionVisible(section, visible) {
    if (!section) return;
    const pending = sectionHideTimers.get(section);
    if (pending) {
      clearTimeout(pending);
      sectionHideTimers.delete(section);
    }
    if (visible) {
      section.style.display = 'flex';
      requestAnimationFrame(() => section.classList.add('is-open'));
    } else {
      section.classList.remove('is-open');
      sectionHideTimers.set(
        section,
        setTimeout(() => {
          section.style.display = 'none';
          sectionHideTimers.delete(section);
        }, 350)
      );
    }
  }

  function setTool(tool) {
    currentTool = tool;
    toolBtns.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));

    // Reset canvas mode
    canvas.isDrawingMode = false;
    canvas.selection = tool === 'select';
    canvas.defaultCursor = 'default';
    canvas.hoverCursor = 'default';

    // Toggle option sections visibility
    const fillSection = document.getElementById('fill-section');
    const fontSection = document.getElementById('font-section');
    setSectionVisible(fillSection, tool === 'rect' || tool === 'oval');
    setSectionVisible(fontSection, tool === 'text');

    if (tool === 'freehand') {
      canvas.isDrawingMode = true;
      canvas.freeDrawingBrush.color = currentColor;
      canvas.freeDrawingBrush.width = pt(strokeWidth);
    }

    if (tool === 'select') {
      canvas.forEachObject((obj) => {
        obj.selectable = true;
        obj.evented = true;
      });
    } else if (tool !== 'freehand') {
      canvas.discardActiveObject();
      canvas.forEachObject((obj) => {
        obj.selectable = true;
        obj.evented = true;
      });
      canvas.defaultCursor = 'crosshair';
    }

    canvas.renderAll();
  }

  // ── Color ──
  function applyColorToSelection() {
    const active = canvas.getActiveObject();
    if (active) {
      if (active.type === 'i-text' || active.type === 'textbox') {
        if (active.isEditing && active.selectionStart !== active.selectionEnd) {
          active.setSelectionStyles({ fill: currentColor }, active.selectionStart, active.selectionEnd);
        } else {
          active.set('fill', currentColor);
        }
      } else if (active.type === 'path' || active.type === 'line') {
        // Arrows, lines, freehand paths
        active.set('stroke', currentColor);
      } else if (active.type === 'rect' || active.type === 'ellipse') {
        active.set('stroke', currentColor);
        if (active.fill && active.fill !== 'transparent') {
          active.set('fill', currentColor);
        }
      } else if (active.type === 'group') {
        // Counter badges, grouped shapes
        active.getObjects().forEach((obj) => {
          if (obj.type === 'circle' || obj.type === 'polygon') obj.set('fill', currentColor);
          if (obj.stroke) obj.set('stroke', currentColor);
        });
      } else {
        // Fallback - try both stroke and fill
        if (active.stroke) active.set('stroke', currentColor);
        if (active.fill && active.fill !== 'transparent') active.set('fill', currentColor);
      }
      canvas.renderAll();
      saveState();
    }
    if (canvas.isDrawingMode) {
      canvas.freeDrawingBrush.color = currentColor;
    }
  }

  document.querySelectorAll('.swatch').forEach((sw) => {
    sw.addEventListener('click', () => {
      currentColor = sw.dataset.color;
      document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
      sw.classList.add('active');
      document.getElementById('custom-color').value = currentColor;
      applyColorToSelection();
    });
  });

  document.getElementById('custom-color').addEventListener('input', (e) => {
    currentColor = e.target.value;
    document.querySelectorAll('.swatch').forEach((s) => s.classList.remove('active'));
    applyColorToSelection();
  });

  // ── Stroke Width ──
  document.querySelectorAll('.stroke-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      strokeWidth = parseInt(btn.dataset.width, 10);
      document.querySelectorAll('.stroke-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (canvas.isDrawingMode) {
        canvas.freeDrawingBrush.width = pt(strokeWidth);
      }
    });
  });

  // ── Fill Toggle ──
  const fillToggle = document.getElementById('fill-toggle');
  fillToggle.addEventListener('click', () => {
    isFilled = !isFilled;
    fillToggle.textContent = isFilled ? 'Filled' : 'Outlined';
    fillToggle.classList.toggle('filled', isFilled);
  });

  // ── Font Size ──
  document.getElementById('font-size').addEventListener('change', (e) => {
    fontSize = parseInt(e.target.value, 10);
  });

  // ── Canvas Mouse Events ──
  canvas.on('mouse:down', (opt) => {
    if (currentTool === 'select' || currentTool === 'freehand') return;

    // If clicking on an existing object or its controls, don't start drawing
    if (opt.target) return;

    const pointer = canvas.getPointer(opt.e);
    isDrawing = true;
    drawStart = { x: pointer.x, y: pointer.y };

    if (currentTool === 'text') {
      isDrawing = false;
      placeText(pointer);
      return;
    }

    if (currentTool === 'counter') {
      isDrawing = false;
      placeCounter(pointer);
      return;
    }
  });

  canvas.on('mouse:move', (opt) => {
    if (!isDrawing || !drawStart) return;

    const pointer = canvas.getPointer(opt.e);

    if (tempShape) {
      canvas.remove(tempShape);
    }

    const shiftKey = opt.e.shiftKey;
    tempShape = createShape(currentTool, drawStart, pointer, shiftKey);

    if (tempShape) {
      tempShape.selectable = false;
      tempShape.evented = false;
      canvas.add(tempShape);
      canvas.renderAll();
    }
  });

  canvas.on('mouse:up', (opt) => {
    if (!isDrawing) return;
    isDrawing = false;

    if (!tempShape && !drawStart) return;

    const pointer = canvas.getPointer(opt.e);

    if (currentTool === 'copy-region' && drawStart) {
      if (tempShape) {
        canvas.remove(tempShape);
        tempShape = null;
      }
      copySelectedRegion(drawStart, pointer);
      drawStart = null;
      return;
    }

    if (currentTool === 'crop' && drawStart) {
      applyCrop(drawStart, pointer);
      if (tempShape) {
        canvas.remove(tempShape);
        tempShape = null;
      }
      drawStart = null;
      return;
    }

    if (currentTool === 'blur' && drawStart) {
      if (tempShape) canvas.remove(tempShape);
      applyPixelate(drawStart, pointer);
      tempShape = null;
      drawStart = null;
      return;
    }

    if (tempShape) {
      tempShape.selectable = true;
      tempShape.evented = true;
      saveState();
    }

    tempShape = null;
    drawStart = null;
  });

  // Save state after freehand path is created
  canvas.on('path:created', () => {
    saveState();
  });

  // ── Shape Creation ──
  function createShape(tool, start, end, shiftKey) {
    let width = end.x - start.x;
    let height = end.y - start.y;

    switch (tool) {
      case 'arrow':
        return createArrow(start, end);

      case 'rect': {
        if (shiftKey) {
          const size = Math.max(Math.abs(width), Math.abs(height));
          width = width < 0 ? -size : size;
          height = height < 0 ? -size : size;
        }
        return new fabric.Rect({
          left: width < 0 ? start.x + width : start.x,
          top: height < 0 ? start.y + height : start.y,
          width: Math.abs(width),
          height: Math.abs(height),
          fill: isFilled ? currentColor : 'transparent',
          stroke: currentColor,
          strokeWidth: pt(strokeWidth),
          strokeUniform: true,
        });
      }

      case 'oval': {
        if (shiftKey) {
          const size = Math.max(Math.abs(width), Math.abs(height));
          width = width < 0 ? -size : size;
          height = height < 0 ? -size : size;
        }
        return new fabric.Ellipse({
          left: width < 0 ? start.x + width : start.x,
          top: height < 0 ? start.y + height : start.y,
          rx: Math.abs(width) / 2,
          ry: Math.abs(height) / 2,
          fill: isFilled ? currentColor : 'transparent',
          stroke: currentColor,
          strokeWidth: pt(strokeWidth),
          strokeUniform: true,
        });
      }

      case 'line':
        return new fabric.Line([start.x, start.y, end.x, end.y], {
          stroke: currentColor,
          strokeWidth: pt(strokeWidth),
          strokeUniform: true,
        });

      case 'highlight':
        return new fabric.Rect({
          left: width < 0 ? start.x + width : start.x,
          top: height < 0 ? start.y + height : start.y,
          width: Math.abs(width),
          height: Math.abs(height),
          fill: 'rgba(255, 255, 0, 0.4)',
          stroke: null,
          strokeWidth: 0,
        });

      case 'copy-region':
        return new fabric.Rect({
          left: width < 0 ? start.x + width : start.x,
          top: height < 0 ? start.y + height : start.y,
          width: Math.abs(width),
          height: Math.abs(height),
          fill: 'rgba(56, 189, 248, 0.18)',
          stroke: '#38bdf8',
          strokeWidth: 1 / zoom,
          strokeDashArray: [5 / zoom, 5 / zoom],
        });

      case 'blur':
      case 'crop':
        // Draw selection rectangle
        return new fabric.Rect({
          left: width < 0 ? start.x + width : start.x,
          top: height < 0 ? start.y + height : start.y,
          width: Math.abs(width),
          height: Math.abs(height),
          fill: tool === 'crop' ? 'rgba(255,255,255,0.2)' : 'rgba(0,100,255,0.2)',
          stroke: tool === 'crop' ? '#fff' : '#0066ff',
          strokeWidth: 1 / zoom,
          strokeDashArray: [5 / zoom, 5 / zoom],
        });

      default:
        return null;
    }
  }

  // ── Arrow ──
  function createArrow(start, end) {
    const headLen = pt(15);
    const angle = Math.atan2(end.y - start.y, end.x - start.x);

    // Arrowhead points
    const h1x = end.x - headLen * Math.cos(angle - Math.PI / 6);
    const h1y = end.y - headLen * Math.sin(angle - Math.PI / 6);
    const h2x = end.x - headLen * Math.cos(angle + Math.PI / 6);
    const h2y = end.y - headLen * Math.sin(angle + Math.PI / 6);

    // Single path: line + arrowhead - avoids group coordinate issues
    const pathStr = [
      `M ${start.x} ${start.y}`,
      `L ${end.x} ${end.y}`,
      `M ${h1x} ${h1y}`,
      `L ${end.x} ${end.y}`,
      `L ${h2x} ${h2y}`,
    ].join(' ');

    return new fabric.Path(pathStr, {
      fill: null,
      stroke: currentColor,
      strokeWidth: pt(strokeWidth),
      strokeLineCap: 'round',
      strokeLineJoin: 'round',
      strokeUniform: true,
      selectable: true,
      evented: true,
    });
  }

  // ── Text ──
  function placeText(pointer) {
    // Bound the box to the image so long text wraps instead of running
    // off the edge and getting clipped in the export
    const margin = pt(8);
    const minWidth = pt(120);
    const canvasW = sceneW;
    let left = pointer.x;
    let width = canvasW - left - margin;
    if (width < minWidth) {
      width = Math.min(minWidth, canvasW - 2 * margin);
      left = Math.max(margin, canvasW - width - margin);
    }

    const text = new fabric.Textbox('Type here', {
      left,
      top: pointer.y,
      width,
      fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
      fontSize: pt(fontSize),
      fill: currentColor,
      editable: true,
      selectable: true,
      evented: true,
    });

    // Save state after user finishes editing, not when placeholder is placed
    text.on('editing:exited', () => {
      saveState();
    });

    // Keep the box on the image if wrapping grows it past the bottom edge
    text.on('changed', () => {
      const bottomOverflow = text.top + text.getScaledHeight() - sceneH;
      if (bottomOverflow > 0) {
        text.set('top', Math.max(0, text.top - bottomOverflow));
      }
    });

    canvas.add(text);
    canvas.setActiveObject(text);
    text.enterEditing();
    text.selectAll();
  }

  // ── Counter ──
  function placeCounter(pointer) {
    const radius = pt(16);

    // Pick contrasting text color
    const hex = currentColor.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const textColor = luminance > 0.5 ? '#000000' : '#ffffff';

    const circle = new fabric.Circle({
      radius: radius,
      fill: currentColor,
      originX: 'center',
      originY: 'center',
    });

    const number = new fabric.Text(String(counterValue), {
      fontSize: pt(16),
      fill: textColor,
      fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
      fontWeight: 'bold',
      originX: 'center',
      originY: 'center',
    });

    const group = new fabric.Group([circle, number], {
      left: pointer.x - radius,
      top: pointer.y - radius,
      selectable: true,
      evented: true,
    });

    canvas.add(group);
    counterValue++;
    saveState();
  }

  // ── Pixelate ──
  // Pixelates from the current canvas rendering (including annotations),
  // not just the original background image.
  function applyPixelate(start, end) {
    const rect = CopyRegion.normalizeCopyRect(start, end, { width: sceneW, height: sceneH }, 5);
    if (!rect) return;
    const { left, top, width, height } = rect;

    // Get the current canvas content (with all annotations) for the selected region
    canvas.discardActiveObject();
    canvas.renderAll();
    const regionDataURL = sceneDataURL(rect);

    const img = new Image();
    img.onload = () => {
      // Pixelate: downscale then upscale
      const pixelSize = pt(10);
      const smallW = Math.max(1, Math.ceil(width / pixelSize));
      const smallH = Math.max(1, Math.ceil(height / pixelSize));

      const smallCanvas = document.createElement('canvas');
      smallCanvas.width = smallW;
      smallCanvas.height = smallH;
      const smallCtx = smallCanvas.getContext('2d');
      smallCtx.imageSmoothingEnabled = true;
      smallCtx.drawImage(img, 0, 0, smallW, smallH);

      // Upscale back
      const resultCanvas = document.createElement('canvas');
      resultCanvas.width = width;
      resultCanvas.height = height;
      const resultCtx = resultCanvas.getContext('2d');
      resultCtx.imageSmoothingEnabled = false;
      resultCtx.drawImage(smallCanvas, 0, 0, width, height);

      const dataURL = resultCanvas.toDataURL('image/png');
      fabric.Image.fromURL(dataURL, (fabricImg) => {
        fabricImg.set({
          left: left,
          top: top,
          selectable: true,
          evented: true,
        });
        canvas.add(fabricImg);
        canvas.renderAll();
        saveState();
      });
    };
    img.src = regionDataURL;
  }

  // ── Copy region ──
  const copyToastIcon = document.querySelector('#copy-toast .copy-toast__icon');
  if (copyToastIcon) copyToastIcon.innerHTML = reticleIcon('check', 13);

  function showCopyToast() {
    const toast = document.getElementById('copy-toast');
    if (!toast) return;
    toast.hidden = false;
    requestAnimationFrame(() => ReticleUI.showToast(toast));
    if (copyToastTimer) clearTimeout(copyToastTimer);
    copyToastTimer = setTimeout(() => {
      ReticleUI.hideToast(toast);
      copyToastTimer = setTimeout(() => {
        toast.hidden = true;
      }, 260);
    }, 1800);
  }

  function copySelectedRegion(start, end) {
    const rect = CopyRegion.normalizeCopyRect(start, end, {
      width: sceneW,
      height: sceneH,
    });
    if (!rect) return;

    canvas.discardActiveObject();
    canvas.renderAll();

    const dataURL = sceneDataURL(rect);

    copiedRegion = { dataURL, width: rect.width, height: rect.height };
    window.api.copyImageToClipboard(dataURL, imageScale);
    showCopyToast();
  }

  function pasteCopiedRegion() {
    if (!copiedRegion) return;

    const layout = CopyRegion.makeStampLayout(
      copiedRegion.width,
      copiedRegion.height,
      sceneW,
      sceneH
    );

    fabric.Image.fromURL(copiedRegion.dataURL, (img) => {
      if (!img) return;
      img.set({
        left: layout.left,
        top: layout.top,
        scaleX: layout.scale,
        scaleY: layout.scale,
        selectable: true,
        evented: true,
      });
      canvas.add(img);
      canvas.setActiveObject(img);
      canvas.renderAll();
      saveState();
      setTool('select');
    });
  }

  // ── Crop ──
  function applyCrop(start, end) {
    const rect = CopyRegion.normalizeCopyRect(start, end, { width: sceneW, height: sceneH });
    if (!rect) return;

    // Flatten current canvas to an image at full resolution
    const dataURL = sceneDataURL(rect);

    fabric.Image.fromURL(dataURL, (img) => {
      if (!img) return;
      // Swap only once the flattened image is ready, so there is no blank frame
      canvas.clear();
      zoomMode = 'fit';
      setSceneSize(rect.width, rect.height);
      canvas.setBackgroundImage(img, canvas.renderAll.bind(canvas), {
        originX: 'left',
        originY: 'top',
      });

      saveState();
    });
  }

  // ── Keyboard Shortcuts ──
  document.addEventListener('keydown', (e) => {
    // Don't intercept when editing text
    const activeObj = canvas.getActiveObject();
    if (activeObj && activeObj.isEditing) return;

    // Undo/Redo
    if ((e.metaKey || e.ctrlKey) && e.key === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'z' && e.shiftKey) {
      e.preventDefault();
      redo();
      return;
    }

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      pasteCopiedRegion();
      return;
    }

    // Delete selected object
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      const active = canvas.getActiveObject();
      if (active) {
        if (canvas.getActiveObjects().length > 1) {
          canvas.getActiveObjects().forEach((obj) => canvas.remove(obj));
        } else {
          canvas.remove(active);
        }
        canvas.discardActiveObject();
        canvas.renderAll();
        saveState();
      }
      return;
    }

    // Tool shortcuts (only bare key, no modifier)
    if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      const shortcuts = {
        v: 'select',
        a: 'arrow',
        r: 'rect',
        o: 'oval',
        l: 'line',
        p: 'freehand',
        t: 'text',
        h: 'highlight',
        b: 'blur',
        n: 'counter',
        c: 'crop',
        s: 'copy-region',
      };

      const tool = shortcuts[e.key.toLowerCase()];
      if (tool) {
        e.preventDefault();
        setTool(tool);
        return;
      }
    }

    // Escape to deselect
    if (e.key === 'Escape') {
      canvas.discardActiveObject();
      canvas.renderAll();
      setTool('select');
    }
  });

  // ── Undo/Redo Buttons ──
  document.getElementById('btn-undo').addEventListener('click', () => undo());
  document.getElementById('btn-redo').addEventListener('click', () => redo());

  // ── Queue Navigation ──
  let queuePaths = [];
  let queueIndex = 0;
  const queueCanvasStates = {}; // path -> { json, canvasWidth, canvasHeight, undoStack, redoStack, lastState, baseState }

  async function initQueueNav() {
    const q = await window.api.getQueue();
    queuePaths = q.paths || [];
    queueIndex = 0; // always start at first screenshot
    const nav = document.getElementById('queue-nav');
    const copyAllBtn = document.getElementById('btn-copy-all');
    const copyPathsBtn = document.getElementById('btn-copy-paths');
    if (queuePaths.length > 1) {
      nav.style.display = 'flex';
      if (copyAllBtn) copyAllBtn.style.display = 'inline-flex';
      if (copyPathsBtn) copyPathsBtn.style.display = 'inline-flex';
      updateQueueIndicator();
    }
  }

  function updateQueueIndicator() {
    document.getElementById('queue-indicator').textContent = `${queueIndex + 1} / ${queuePaths.length}`;
    document.getElementById('btn-prev').disabled = queueIndex === 0;
    document.getElementById('btn-next').disabled = queueIndex === queuePaths.length - 1;
  }

  function saveCurrentCanvasState() {
    if (!queuePaths[queueIndex]) return;
    queueCanvasStates[queuePaths[queueIndex]] = {
      json: canvas.toJSON(['selectable', 'evented']),
      canvasWidth: sceneW,
      canvasHeight: sceneH,
      imageScale,
      undoStack: [...undoStack],
      redoStack: [...redoStack],
      lastState: lastState,
      baseState: baseState,
    };
  }

  function restoreCanvasState(path) {
    const saved = queueCanvasStates[path];
    if (saved) {
      ignoreHistoryChange = true;
      imageScale = saved.imageScale || 1;
      zoomMode = 'fit';
      setSceneSize(saved.canvasWidth, saved.canvasHeight);
      canvas.loadFromJSON(saved.json, () => {
        canvas.renderAll();
        ignoreHistoryChange = false;
      });
      undoStack = [...saved.undoStack];
      redoStack = [...saved.redoStack];
      lastState = saved.lastState;
      baseState = saved.baseState;
      imageLoaded = true;
      return true;
    }
    return false;
  }

  document.getElementById('btn-prev').addEventListener('click', () => {
    if (queueIndex > 0) {
      saveCurrentCanvasState();
      queueIndex--;
      switchToQueueImage();
    }
  });

  document.getElementById('btn-next').addEventListener('click', () => {
    if (queueIndex < queuePaths.length - 1) {
      saveCurrentCanvasState();
      queueIndex++;
      switchToQueueImage();
    }
  });

  function switchToQueueImage() {
    const path = queuePaths[queueIndex];
    if (!restoreCanvasState(path)) {
      // First time viewing this image
      imageLoaded = false;
      undoStack = [];
      redoStack = [];
      lastState = null;
      baseState = null;
      canvas.clear();
      loadImage(path);
    }
    window.api.setEditorImage(path);
    updateQueueIndicator();
  }

  initQueueNav();

  // ── Export / Action Buttons ──
  function getExportDataURL() {
    // Deselect everything first to avoid selection handles in export
    canvas.discardActiveObject();
    canvas.renderAll();
    return sceneDataURL();
  }

  document.getElementById('btn-discard').addEventListener('click', () => {
    window.api.closeEditor();
  });

  document.getElementById('btn-save').addEventListener('click', async () => {
    const dataURL = getExportDataURL();
    const filePath = await window.api.saveToFile(dataURL, imageScale);
    if (filePath) {
      window.api.closeEditor();
    }
  });

  document.getElementById('btn-copy').addEventListener('click', () => {
    const dataURL = getExportDataURL();
    window.api.copyImageToClipboard(dataURL, imageScale);
    window.api.closeEditor();
  });

  document.getElementById('btn-copy-all').addEventListener('click', async () => {
    try {
      saveCurrentCanvasState();
      const allPaths = [];
      for (let i = 0; i < queuePaths.length; i++) {
        const saved = queueCanvasStates[queuePaths[i]];
        if (saved) {
          // Export annotated version
          // Scene-sized and 1x backing store: this is a full-res export
          const tempFabric = new fabric.StaticCanvas(null, {
            width: saved.canvasWidth,
            height: saved.canvasHeight,
            enableRetinaScaling: false,
          });
          await new Promise((resolve) => {
            tempFabric.loadFromJSON(saved.json, () => {
              tempFabric.renderAll();
              resolve();
            });
          });
          const dataURL = tempFabric.toDataURL({ format: 'png', multiplier: 1 });
          const filePath = await window.api.saveToFile(dataURL, saved.imageScale || 1);
          if (filePath) allPaths.push(filePath);
          tempFabric.dispose();
        } else {
          allPaths.push(queuePaths[i]);
        }
      }
      if (allPaths.length > 0) {
        await window.api.copyFilesToClipboard(allPaths);
      }
    } catch (err) {
      console.error('Copy All failed:', err);
    }
    window.api.closeEditor();
  });

  document.getElementById('btn-copy-paths').addEventListener('click', () => {
    window.api.copyTextToClipboard(queuePaths.join('\n'));
    window.api.closeEditor();
  });

  document.getElementById('btn-save-as').addEventListener('click', async () => {
    const dataURL = getExportDataURL();
    await window.api.saveAs(dataURL, imageScale);
  });
}
