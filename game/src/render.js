// All canvas drawing for Aurelia Drift: the sector backdrop, worlds, station,
// asteroids, the survey ship, scan pulses, survey beams and edge markers.
import { clamp } from './random.js';

export function drawSector(ctx, view, world, time) {
  const { camX, camY, w, h } = view;
  // Deep-space backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#050914');
  bg.addColorStop(0.55, '#04060d');
  bg.addColorStop(1, '#0a0616');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Nebulae (screen-space, parallax 0.15).
  for (const n of world.nebulae) {
    const sx = n.x * 0.15 - camX * 0.15;
    const sy = n.y * 0.15 - camY * 0.15;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, n.r * 0.5);
    g.addColorStop(0, n.color + Math.round(n.a * 255).toString(16).padStart(2, '0'));
    g.addColorStop(1, n.color + '00');
    ctx.fillStyle = g;
    ctx.fillRect(sx - n.r * 0.5, sy - n.r * 0.5, n.r, n.r);
  }

  // Parallax star layers.
  for (const layer of world.stars) {
    for (const s of layer.pts) {
      const sx = s.x * layer.par - camX * layer.par;
      const sy = s.y * layer.par - camY * layer.par;
      if (sx < -4 || sx > w + 4 || sy < -4 || sy > h + 4) continue;
      const tw = 0.55 + 0.45 * Math.sin(time * 1.6 + s.tw);
      ctx.globalAlpha = tw * (layer.par === 1 ? 0.95 : 0.6);
      ctx.fillStyle = '#dfeaff';
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawStation(ctx, view, station, time) {
  const sx = station.x - view.camX, sy = station.y - view.camY;
  // Docking ring.
  ctx.strokeStyle = 'rgba(107, 232, 216, 0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 10]);
  ctx.beginPath();
  ctx.arc(sx, sy, station.r + 76, time * 0.15, time * 0.15 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  // Rotating arms.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(time * 0.25);
  ctx.fillStyle = '#2a4a6e';
  ctx.fillRect(-86, -8, 172, 16);
  ctx.fillStyle = '#6be8d8';
  ctx.fillRect(-92, -12, 14, 24);
  ctx.fillRect(78, -12, 14, 24);
  ctx.restore();
  // Hub.
  const g = ctx.createRadialGradient(sx - 18, sy - 18, 4, sx, sy, station.r);
  g.addColorStop(0, '#e8f4ff');
  g.addColorStop(0.45, '#7fa8d8');
  g.addColorStop(1, '#24344e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, station.r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffc46b';
  ctx.beginPath();
  ctx.arc(sx, sy, 9, 0, Math.PI * 2);
  ctx.fill();
  drawLabel(ctx, sx, sy - station.r - 96, 'HELIOS GATE', '#6be8d8', 'HOME · DOCK TO REFUEL');
}

export function drawPlanet(ctx, view, p, time) {
  const sx = p.x - view.camX, sy = p.y - view.camY;
  const r = p.r;
  // Atmosphere glow.
  const glow = ctx.createRadialGradient(sx, sy, r * 0.7, sx, sy, r * 1.35);
  glow.addColorStop(0, p.hue[0] + '44');
  glow.addColorStop(1, p.hue[0] + '00');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy, r * 1.35, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  const g = ctx.createRadialGradient(sx - r * 0.35, sy - r * 0.4, r * 0.1, sx, sy, r);
  g.addColorStop(0, p.hue[2]);
  g.addColorStop(0.5, p.hue[0]);
  g.addColorStop(1, p.hue[1]);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  // Craters / surface marks.
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (const c of p.craters) {
    const cx = sx + Math.cos(c.a) * r * c.d;
    const cy = sy + Math.sin(c.a) * r * c.d;
    ctx.beginPath();
    ctx.arc(cx, cy, r * c.r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Rings for the giant.
  if (p.name === 'PYRRA') {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-0.42);
    ctx.strokeStyle = 'rgba(239, 224, 176, 0.55)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(239, 224, 176, 0.28)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.95, r * 0.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // Terminator shadow.
  ctx.fillStyle = 'rgba(2,4,12,0.28)';
  ctx.beginPath();
  ctx.arc(sx + r * 0.22, sy + r * 0.18, r * 0.92, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.hue[0];
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Charted badge + label.
  const status = p.charted ? '✓ CHARTED' : p.discovered ? p.kind.toUpperCase() : '??? UNCHARTED';
  drawLabel(ctx, sx, sy - r - 26, p.name, p.charted ? '#6be8d8' : '#ffffff', status);
  if (p.charted) {
    ctx.strokeStyle = 'rgba(107, 232, 216, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, r + 10, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export function drawAsteroid(ctx, view, a) {
  const sx = a.x - view.camX, sy = a.y - view.camY;
  if (sx < -50 || sx > view.w + 50 || sy < -50 || sy > view.h + 50) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(a.rot);
  ctx.fillStyle = `rgb(${Math.round(120 * a.shade + 40)}, ${Math.round(110 * a.shade + 36)}, ${Math.round(105 * a.shade + 34)})`;
  ctx.beginPath();
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const rr = a.r * (0.78 + 0.22 * Math.sin(ang * 3 + a.rot));
    const px = Math.cos(ang) * rr, py = Math.sin(ang) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function drawShip(ctx, view, ship, time) {
  const sx = ship.x - view.camX, sy = ship.y - view.camY;
  // Engine flame when thrusting.
  if (ship.thrusting) {
    const f = 14 + Math.sin(time * 40) * 5;
    ctx.fillStyle = 'rgba(255, 180, 80, 0.9)';
    ctx.beginPath();
    ctx.moveTo(sx - Math.cos(ship.angle) * 12, sy - Math.sin(ship.angle) * 12);
    ctx.lineTo(sx - Math.cos(ship.angle) * (12 + f) + Math.sin(ship.angle) * 5, sy - Math.sin(ship.angle) * (12 + f) - Math.cos(ship.angle) * 5);
    ctx.lineTo(sx - Math.cos(ship.angle) * (12 + f) - Math.sin(ship.angle) * 5, sy - Math.sin(ship.angle) * (12 + f) + Math.cos(ship.angle) * 5);
    ctx.closePath();
    ctx.fill();
  }
  // Hull.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(ship.angle);
  ctx.fillStyle = '#e8f2ff';
  ctx.beginPath();
  ctx.moveTo(20, 0);
  ctx.lineTo(-12, -11);
  ctx.lineTo(-6, 0);
  ctx.lineTo(-12, 11);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2a6db0';
  ctx.fillRect(-8, -4, 10, 8);
  ctx.fillStyle = '#ffc46b';
  ctx.beginPath();
  ctx.arc(6, 0, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Shield ring while invulnerable.
  if (ship.invuln > 0) {
    ctx.strokeStyle = `rgba(107, 232, 216, ${0.25 + 0.35 * Math.abs(Math.sin(time * 8))})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 30, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export function drawParticles(ctx, view, particles) {
  for (const p of particles) {
    const sx = p.x - view.camX, sy = p.y - view.camY;
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(sx, sy, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawEffects(ctx, view, fx) {
  // Scan pulse rings.
  for (const s of fx.pulses) {
    const sx = s.x - view.camX, sy = s.y - view.camY;
    const t = 1 - s.life / s.max;
    ctx.strokeStyle = `rgba(107, 232, 216, ${0.7 * (1 - t)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sx, sy, 40 + t * 560, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Survey beam.
  if (fx.beam) {
    const b = fx.beam;
    const sx = b.sx - view.camX, sy = b.sy - view.camY;
    const tx = b.tx - view.camX, ty = b.ty - view.camY;
    const g = ctx.createLinearGradient(sx, sy, tx, ty);
    g.addColorStop(0, 'rgba(255, 196, 107, 0.85)');
    g.addColorStop(1, 'rgba(255, 196, 107, 0.15)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillStyle = '#ffc46b';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SURVEYING… ${Math.round(b.progress * 100)}%`, (sx + tx) / 2, (sy + ty) / 2 - 14);
  }
  // Waypoint marker.
  if (fx.waypoint) {
    const wx = fx.waypoint.x - view.camX, wy = fx.waypoint.y - view.camY;
    ctx.strokeStyle = 'rgba(255, 196, 107, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wx, wy, 12 + Math.sin(fx.time * 5) * 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(wx - 18, wy); ctx.lineTo(wx - 6, wy);
    ctx.moveTo(wx + 6, wy); ctx.lineTo(wx + 18, wy);
    ctx.moveTo(wx, wy - 18); ctx.lineTo(wx, wy - 6);
    ctx.moveTo(wx, wy + 6); ctx.lineTo(wx, wy + 18);
    ctx.stroke();
  }
}

export function drawEdgeMarkers(ctx, view, targets) {
  for (const t of targets) {
    const sx = t.x - view.camX, sy = t.y - view.camY;
    if (sx > 0 && sx < view.w && sy > 0 && sy < view.h) continue;
    const cx = clamp(sx, 30, view.w - 30);
    const cy = clamp(sy, 70, view.h - 30);
    const ang = Math.atan2(sy - cy, sx - cx);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = t.charted ? 'rgba(107, 232, 216, 0.9)' : 'rgba(255, 255, 255, 0.75)';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -7);
    ctx.lineTo(-8, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = t.charted ? '#6be8d8' : '#d7e6ff';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(t.name, cx, cy + 22);
  }
}

function drawLabel(ctx, x, y, name, color, sub) {
  ctx.textAlign = 'center';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(2,4,10,0.65)';
  const wName = ctx.measureText(name).width;
  ctx.fillRect(x - wName / 2 - 6, y - 15, wName + 12, 20);
  ctx.fillStyle = color;
  ctx.fillText(name, x, y);
  ctx.font = '10px system-ui, sans-serif';
  ctx.fillStyle = '#9fb6d8';
  ctx.fillText(sub, x, y + 14);
}
