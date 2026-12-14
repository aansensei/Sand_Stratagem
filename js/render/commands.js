// Numbered arrows expose intentions without changing simulation state.
import { t } from '../core/i18n.js';
import { FACTIONS } from '../core/constants.js';

export function drawCommandPlans(g, proj, columns, units) {
  for (const column of columns) {
    const members = units.filter((u) => (u.faction || FACTIONS.HAN) === (column.faction || FACTIONS.HAN) && column.unitIds.includes(u.id) && u.alive !== false);
    if (!members.length) continue;
    let previous = { x: members.reduce((n, u) => n + u.x, 0) / members.length, y: members.reduce((n, u) => n + u.y, 0) / members.length };
    g.save(); g.strokeStyle = column.color; g.fillStyle = column.color; g.lineWidth = 2; g.setLineDash([6, 4]);
    for (const [index, step] of column.steps.entries()) {
      if (index < (column.cursor || 0)) continue;
      let target = step.target;
      if (target.kind === 'COLUMN') {
        const other = columns.find((c) => c.id === target.columnId && c.faction === column.faction);
        const friends = other ? units.filter((u) => other.unitIds.includes(u.id)) : [];
        if (!friends.length) continue;
        target = { x: friends.reduce((n, u) => n + u.x, 0) / friends.length, y: friends.reduce((n, u) => n + u.y, 0) / friends.length };
      }
      const [ax, ay] = proj.point(previous.x, previous.y); const [bx, by] = proj.point(target.x, target.y);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      const angle = Math.atan2(by - ay, bx - ax);
      g.beginPath(); g.moveTo(bx, by); g.lineTo(bx - 10 * Math.cos(angle - .5), by - 10 * Math.sin(angle - .5)); g.lineTo(bx - 10 * Math.cos(angle + .5), by - 10 * Math.sin(angle + .5)); g.closePath(); g.fill();
      g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.fillText(`${column.id}.${index + 1}`, bx, by - 12);
      previous = target;
    }
    g.restore();
  }
}

export function drawColumnBadges(g, proj, units, columns, selected, zoom, showBoth = false) {
  for (const unit of units) {
    if ((!showBoth && unit.faction !== FACTIONS.HAN) || unit.alive === false || unit.fled) continue;
    const col = columns.find((c) => (c.faction || FACTIONS.HAN) === unit.faction && c.unitIds.includes(unit.id));
    if (!col) continue;
    const [x, y] = proj.point(unit.x, unit.y);
    g.save(); g.fillStyle = col.color; g.beginPath(); g.arc(x + proj.c * .3, y - proj.c * .35, Math.max(5, proj.c * .13), 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f1e9d6'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(col.id), x + proj.c * .3, y - proj.c * .35);
    if (unit.orderLabel && (zoom >= 2 || selected?.has(unit.id))) {
      g.font = '9px sans-serif'; g.strokeStyle = '#f1e9d6'; g.lineWidth = 3;
      const text = t(unit.orderReason || `order.${unit.orderLabel}`);
      g.strokeText(text, x, y + proj.c * .5); g.fillStyle = '#141110'; g.fillText(text, x, y + proj.c * .5);
    }
    g.restore();
  }
}
