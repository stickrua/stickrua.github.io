'use strict';

(() => {
  const trajectory = JSON.parse(document.getElementById('trajectory-data').textContent);
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const pointColors = ['#f3c275', '#88bcff', '#fa9c90', '#88bcff', '#fa9c90', '#b9e7ce'];
  let view = null;
  let zoom = 1;
  let frameIndex = 0;
  const initialElevation = .58;
  const figureEight = canvas.dataset.view === 'figure-eight';
  let azimuth = figureEight ? 87 * Math.PI / 180 : 0;
  let elevation = initialElevation;
  let drag = null;

  // Reverse the lateral path and yaw for this recording. Rotate each pose
  // about its pelvis so the waving hand stays on the robot's right.
  if (figureEight) trajectory.frames = trajectory.frames.map(frame => {
    const [[px, py], [w, x, y, z]] = frame[0];
    const yaw = Math.atan2(2 * (w*z + x*y), 1 - 2 * (y*y + z*z));
    const c = Math.cos(-2 * yaw), s = Math.sin(-2 * yaw);
    const qw = Math.cos(-yaw), qz = Math.sin(-yaw);
    return frame.map(([[u, v, h], [a, b, d, e]]) => [
      [px + c*(u-px) - s*(v-py), -py + s*(u-px) + c*(v-py), h],
      [qw*a - qz*e, qw*b - qz*d, qw*d + qz*b, qw*e + qz*a]
    ]);
  });

  function projectPoint([x, y, z]) {
    const depth = x * Math.cos(azimuth) + y * Math.sin(azimuth);
    return [x * Math.sin(azimuth) - y * Math.cos(azimuth),
            z * Math.cos(elevation) + depth * Math.sin(elevation)];
  }

  function bodyPoints(frame) {
    const points = frame.map(([position]) => position);
    const [[x, y, z], [w, qx, qy, qz]] = frame[0];
    const up = [2 * (qx * qz + w * qy), 2 * (qy * qz - w * qx), 1 - 2 * (qx * qx + qy * qy)];
    return [...points, [x, y, z].map((v, i) => v + .36 * up[i])];
  }

  function handGuides(frame) {
    return [1, 2].map(index => {
      const [wrist, [w, x, y, z]] = frame[index];
      const fingers = [-2 * (x * z + w * y), -2 * (y * z - w * x), 2 * (x * x + y * y) - 1];
      const palm = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
      const palmBase = wrist.map((value, i) => value + .08 * fingers[i]);
      const palmTip = palmBase.map((value, i) => value + (index === 1 ? -.10 : .10) * palm[i]);
      const pen = index === 2 && trajectory.penReach;
      const fingertip = wrist.map((value, i) => value + (pen || .17) * fingers[i]);
      return {pen, wrist, fingertip, palmBase, palmTip, color: pointColors[index]};
    });
  }

  function fitPreview() {
    const low = [Infinity, Infinity], high = [-Infinity, -Infinity];
    const include = point => {
      const projected = projectPoint(point);
      for (let i = 0; i < 2; ++i) {
        low[i] = Math.min(low[i], projected[i]);
        high[i] = Math.max(high[i], projected[i]);
      }
    };
    for (const frame of trajectory.frames) {
      bodyPoints(frame).forEach(include);
      for (const {fingertip, palmTip} of handGuides(frame)) {
        include(fingertip);
        include(palmTip);
      }
    }
    view = {center: low.map((v, i) => (v + high[i]) / 2),
            extent: low.map((v, i) => Math.max(.35, high[i] - v))};
  }

  function drawPreview() {
    const {frames} = trajectory;
    const {width, height} = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelsWide = Math.round(width * dpr);
    const pixelsHigh = Math.round(height * dpr);
    if (canvas.width !== pixelsWide) canvas.width = pixelsWide;
    if (canvas.height !== pixelsHigh) canvas.height = pixelsHigh;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const points = bodyPoints(frames[frameIndex]);
    const [head, chest] = points.slice(5);
    const scale = zoom * Math.min(width * .82 / view.extent[0], height * .78 / view.extent[1]);
    const project = (point) => {
      const [u, v] = projectPoint(point);
      return [width / 2 + (u - view.center[0]) * scale,
              height / 2 - (v - view.center[1]) * scale];
    };
    const line = (a, b, color, weight) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = weight;
      ctx.beginPath();
      ctx.moveTo(...project(a));
      ctx.lineTo(...project(b));
      ctx.stroke();
    };
    ctx.strokeStyle = '#f3c27570';
    ctx.lineWidth = 2;
    ctx.beginPath();
    frames.forEach((frame, i) => {
      const point = project(frame[0][0]);
      if (i === 0) ctx.moveTo(...point);
      else ctx.lineTo(...point);
    });
    ctx.stroke();
    for (const [a, b] of [[points[0], chest], [chest, head], [chest, points[1]],
                          [chest, points[2]], [points[0], points[3]], [points[0], points[4]]]) {
      line(a, b, '#76dac9', 3);
    }
    const arrow = (a, b, color) => {
      const [sx, sy] = project(a);
      const [ex, ey] = project(b);
      const size = Math.min(8, Math.hypot(ex - sx, ey - sy) * .6);
      if (size < 1) return;
      const angle = Math.atan2(ey - sy, ex - sx);
      line(a, b, color, 2);
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(ex - size * Math.cos(angle - .45), ey - size * Math.sin(angle - .45));
      ctx.lineTo(ex, ey);
      ctx.lineTo(ex - size * Math.cos(angle + .45), ey - size * Math.sin(angle + .45));
      ctx.stroke();
    };
    for (const {pen, wrist, fingertip, palmBase, palmTip, color} of handGuides(frames[frameIndex])) {
      if (pen) arrow(wrist, fingertip, color);
      else {
        line(wrist, fingertip, color, 3);
        arrow(palmBase, palmTip, color);
      }
    }
    ctx.beginPath();
    ctx.arc(...project(head), 8, 0, Math.PI * 2);
    ctx.strokeStyle = '#76dac9';
    ctx.lineWidth = 2;
    ctx.stroke();
    points.slice(0, 6).forEach((point, i) => {
      const [sx, sy] = project(point);
      ctx.fillStyle = pointColors[i];
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  window.drawFrame = index => {
    frameIndex = index;
    drawPreview();
  };

  canvas.onpointerdown = (event) => {
    drag = [event.clientX, event.clientY];
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onpointermove = (event) => {
    if (!drag) return;
    azimuth += (event.clientX - drag[0]) * .01;
    elevation = Math.max(-.2, Math.min(1.2, elevation + (event.clientY - drag[1]) * .008));
    drag = [event.clientX, event.clientY];
    fitPreview();
    drawPreview();
  };
  function setZoom(value) {
    zoom = Math.max(.5, Math.min(8, value));
    drawPreview();
  }
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    setZoom(zoom * Math.exp(-event.deltaY * .002));
  }, {passive: false});
  window.addEventListener('resize', drawPreview);

  fitPreview();
  drawPreview();

  // The gallery controls its own clock. Standalone pages loop independently.
  if (window === window.parent) {
    let start;
    function tick(now) {
      start ??= now;
      const index = Math.floor((now - start) * trajectory.fps / 1000) % trajectory.frames.length;
      if (index !== frameIndex) window.drawFrame(index);
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
})();
