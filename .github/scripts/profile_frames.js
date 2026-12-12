const tau = 2 * Math.PI;
const svgNamespace = "http://www.w3.org/2000/svg";
const dotLayers = [...document.querySelectorAll("#globe-dots path")];
const cursor = document.querySelector("#hero-cursor");
const wave = document.querySelector(".wave");
const orbit = document.querySelector(".orbit");
const heroEdgeBeam = document.querySelector("#hero-edge-beam");
const heroNameBeam = document.querySelector("#hero-name-beam");
const heroNameAccent = document.querySelector("#name-accent");
const heroFocus = [...document.querySelectorAll("#hero-focus-backgrounds rect")];
const globeRingBeam = document.querySelector("#globe-ring-beam");
const toolkitCommand = document.querySelector("#toolkit-command");
const toolkitCommandText = toolkitCommand?.textContent;
const toolkitCursor = document.querySelector("#toolkit-cursor");
const toolkitActiveRow = document.querySelector("#toolkit-active-row");
const toolkitOutputRows = [...document.querySelectorAll("#toolkit-output text")];
const terminalEdgeBeam = document.querySelector("#terminal-edge-beam");
const points = [];
const connections = [];
const routes = [
  [0.5, -0.3, 1.4, 0.54, "rose"],
  [1.8, -0.53, 2.7, 0.23, "cyan"],
  [3.2, 0.6, 3.95, -0.3, "rose"],
  [4.1, -0.49, 5.15, 0.33, "cyan"],
  [5.0, 0.44, 5.8, -0.55, "rose"],
  [5.55, 0.18, 6.28, 0.67, "cyan"],
  [0.22, 0.59, 1.38, 0.21, "cyan"],
  [2.25, 0.52, 3.13, 0.09, "rose"],
  [3.30, -0.38, 4.07, 0.51, "cyan"],
  [4.80, -0.14, 5.56, 0.38, "rose"],
];

function addShape(parent, name, attributes) {
  const shape = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) {
    shape.setAttribute(key, value);
  }
  parent.append(shape);
  return shape;
}

const dotScan = dotLayers.length ? addShape(dotLayers[0].parentNode, "path", {
  stroke: "var(--rose)", "stroke-width": "2.6", "stroke-opacity": ".77",
}) : null;

if (dotLayers.length) {
  const command = document.querySelector("#hero-command").getBBox();
  cursor.setAttribute("x", command.x + command.width + 6);

  for (let row = -12; row <= 12; row += 1) {
    const lat = row * Math.PI / 27;
    const columns = Math.round(50 * Math.cos(lat));
    for (let column = 0; column < columns; column += 1) {
      const lon = (column + (row % 2) * 0.5) * tau / columns;
      const field = Math.sin(2 * lon + lat) * 0.52
        + Math.cos(3 * lon - 4 * lat) * 0.46
        + Math.sin(7 * lat + lon) * 0.25;
      points.push({ lon, lat, layer: field > 0.33 ? 0 : field < -0.37 ? 1 : 2 });
    }
  }

  const layer = addShape(dotLayers[0].parentNode.parentNode, "g", {
    class: "animated-connections",
    "pointer-events": "none",
  });
  document.querySelectorAll(".static-connection").forEach((node) => node.remove());
  for (const [startLon, startLat, endLon, endLat, tone] of routes) {
    const color = "var(--" + tone + ")";
    const group = addShape(layer, "g", { stroke: color });
    const arc = addShape(group, "path", { fill: "none", "stroke-width": "1.7" });
    const glow = addShape(group, "circle", { r: "7", fill: color, opacity: ".19", stroke: "none" });
    const packet = addShape(group, "circle", { r: "2.8", fill: "var(--plate)", "stroke-width": "1.7" });
    const pulse = addShape(group, "circle", { fill: "none", "stroke-width": "1.3" });
    const start = addShape(group, "circle", { r: "4.4", fill: "var(--plate)", "stroke-width": "2.4" });
    const end = addShape(group, "circle", { r: "3", fill: color });
    connections.push({ startLon, startLat, endLon, endLat, group, arc, glow, packet, pulse, start, end });
  }
}

function project(lon, lat, angle, pitch) {
  const x = Math.cos(lat) * Math.sin(lon + angle);
  const y = Math.sin(lat);
  const z = Math.cos(lat) * Math.cos(lon + angle);
  const sinPitch = Math.sin(pitch);
  const cosPitch = Math.cos(pitch);
  return { x: 118 * x, y: -118 * (cosPitch * y + sinPitch * z), depth: cosPitch * z - sinPitch * y };
}

function positionCircle(element, point) {
  element.setAttribute("cx", point.x);
  element.setAttribute("cy", point.y);
}

function paintHero(phase) {
  const angle = phase * tau;
  const pitch = 0.24 + 0.06 * Math.sin(angle * 2);
  const paths = ["", "", ""];
  const scanLatitude = -1.54 + (phase * 2 % 1) * 3.08;
  let scanPath = "";
  for (const point of points) {
    const projection = project(point.lon, point.lat, angle, pitch);
    if (projection.depth > 0) {
      const dot = "M" + projection.x.toFixed(1) + " " + projection.y.toFixed(1) + "h.01";
      paths[point.layer] += dot;
      if (point.layer !== 2 && Math.abs(point.lat - scanLatitude) < 0.13) {
        scanPath += dot;
      }
    }
  }
  dotLayers.forEach((layer, index) => layer.setAttribute("d", paths[index]));
  dotScan.setAttribute("d", scanPath);

  for (const [index, route] of connections.entries()) {
    const start = project(route.startLon, route.startLat, angle, pitch);
    const end = project(route.endLon, route.endLat, angle, pitch);
    const visibility = Math.max(0, Math.min(1, start.depth * 4, end.depth * 4));
    route.group.setAttribute("opacity", visibility);
    if (visibility === 0) continue;

    const controlX = (start.x + end.x) / 2;
    const controlY = (start.y + end.y) / 2 - 29;
    route.arc.setAttribute("d", "M" + start.x + " " + start.y
      + "Q" + controlX + " " + controlY + " " + end.x + " " + end.y);
    positionCircle(route.start, start);
    positionCircle(route.end, end);
    positionCircle(route.pulse, start);
    const travel = (phase * 2 + index / routes.length) % 1;
    const reverse = 1 - travel;
    const signal = {
      x: reverse ** 2 * start.x + 2 * reverse * travel * controlX + travel ** 2 * end.x,
      y: reverse ** 2 * start.y + 2 * reverse * travel * controlY + travel ** 2 * end.y,
    };
    positionCircle(route.glow, signal);
    positionCircle(route.packet, signal);
    route.pulse.setAttribute("r", 5 + 10 * travel);
    route.pulse.setAttribute("opacity", 0.82 * (1 - travel));
  }

  orbit.setAttribute("stroke-dashoffset", -80 * phase);
  globeRingBeam.setAttribute("transform", "rotate(" + (phase * 1080) + ")");
  heroEdgeBeam.setAttribute("transform", "translate(" + (phase * 1080) + " 0)");
  heroNameBeam.setAttribute("transform", "translate(" + (34 + (phase * 2 % 1) * 520) + " 0)");
  heroNameAccent.setAttribute("offset", 0.66 + 0.12 * Math.cos(angle));
  heroFocus.forEach((row, index) => row.setAttribute("fill-opacity", index === Math.floor(phase * 4) ? ".15" : ".035"));
  wave.style.transformOrigin = "69px 354px";
  wave.style.transform = "scaleY(" + (0.72 + 0.28 * Math.cos(5 * angle)) + ")";
  cursor.setAttribute("opacity", Math.cos(5 * angle) > 0 ? "1" : "0.15");
}

function paintToolkit(phase) {
  const angle = tau * phase;
  terminalEdgeBeam.setAttribute("transform", "translate(" + (phase * 1070) + " 0)");
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  const radius = 1 / (Math.abs(x) / 76 + Math.abs(y) / 62);
  const marker = { x: x * radius, y: y * radius };
  const ray = document.querySelector("#toolkit-ray");
  ray.setAttribute("x2", marker.x);
  ray.setAttribute("y2", marker.y);
  positionCircle(document.querySelector("#toolkit-signal"), marker);
  document.querySelector("#toolkit-sweep").setAttribute("opacity", "0.68");

  const typingDuration = 0.52;
  const typedCharacters = Math.ceil(toolkitCommandText.length * Math.min(phase / typingDuration, 1));
  toolkitCommand.textContent = toolkitCommandText.slice(0, typedCharacters);
  toolkitCursor.setAttribute("x", Number(toolkitCommand.getAttribute("x")) + toolkitCommand.getComputedTextLength() + 6);
  toolkitCursor.setAttribute("opacity", phase < typingDuration || Math.cos(5 * angle) > 0 ? "0.85" : "0");

  const rowIndex = Math.floor(phase * 4) * 3;
  const rowTop = Number(toolkitOutputRows[rowIndex].getAttribute("y")) - 13;
  toolkitActiveRow.setAttribute("transform", "translate(0 " + rowTop + ")");
  toolkitActiveRow.setAttribute("opacity", "1");
}

window.paintProfileFrame = dotLayers.length ? paintHero : paintToolkit;
window.showPublicStats = (stats) => {
  const totals = document.querySelector("#public-stats");
  if (!totals || !stats) return;
  document.querySelector("#stars").textContent = stats.stars;
  document.querySelector("#forks").textContent = stats.forks;
  totals.setAttribute("visibility", "visible");
};
