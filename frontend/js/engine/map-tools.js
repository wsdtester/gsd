/* 3D 楼块、太阳扇区、行政区边界、多边形框选、输入提示。 */

let sunPoly = null;
let districtPolys = [];
let mouseTool = null;

function plugin(names) {
  return new Promise(function (resolve, reject) {
    if (!window.AMap) {
      reject(new Error("高德 JS API 还没加载"));
      return;
    }
    window.AMap.plugin(names, function () { resolve(); });
  });
}

function offset(origin, bearing, meters) {
  const rad = bearing * Math.PI / 180;
  const dLat = (meters * Math.cos(rad)) / 110574;
  const dLng = (meters * Math.sin(rad)) / (111320 * Math.cos(origin[1] * Math.PI / 180));
  return [origin[0] + dLng, origin[1] + dLat];
}

export function addBuildingLayer(map) {
  if (!map || !window.AMap || !window.AMap.Buildings) return null;
  // 3D 楼块是锦上添花：SDK 内部报错时只跳过楼块，不能拖累底图渲染
  try {
    const layer = new window.AMap.Buildings({
      zooms: [15, 20],
      zIndex: 10,
      heightFactor: 1,
      opacity: 1,
    });
    map.add(layer);
    return layer;
  } catch (err) {
    console.warn("3D 楼块图层加载失败，已跳过", err);
    return null;
  }
}

export function syncSunSector(map, origin, azimuth, spread, meters, visible) {
  if (!map || !window.AMap || !origin) return;
  if (!visible) {
    if (sunPoly) sunPoly.hide();
    return;
  }
  const path = [origin];
  for (let deg = -spread; deg <= spread; deg += 4) path.push(offset(origin, azimuth + deg, meters));
  if (!sunPoly) {
    sunPoly = new window.AMap.Polygon({
      path: path,
      strokeColor: "#f08a1e",
      strokeWeight: 1.4,
      strokeOpacity: 0.9,
      fillColor: "#ffab4a",
      fillOpacity: 0.28,
      bubble: true,
      zIndex: 40,
    });
    map.add(sunPoly);
    return;
  }
  sunPoly.setPath(path);
  sunPoly.show();
}

export async function drawDistrict(map, city, isCurrent = () => true) {
  if (!map || !city) return [];
  await plugin(["AMap.DistrictSearch"]);
  if (!isCurrent()) return [];
  return new Promise(function (resolve) {
    const search = new window.AMap.DistrictSearch({
      extensions: "all",
      subdistrict: 0,
      level: "city",
    });
    search.search(city, function (status, result) {
      if (!isCurrent()) { resolve([]); return; }
      districtPolys.forEach(function (poly) { map.remove(poly); });
      districtPolys = [];
      const item = result && result.districtList && result.districtList[0];
      const bounds = (item && item.boundaries) || [];
      if (status !== "complete" || !bounds.length) { resolve([]); return; }
      const rings = [];
      bounds.forEach(function (ring) {
        const path = ring.map(function (p) { return [p.lng, p.lat]; });
        rings.push(path);
        const poly = new window.AMap.Polygon({
          path: path,
          strokeColor: "#4f46e5",
          strokeWeight: 2,
          strokeOpacity: 0.85,
          fillColor: "#4f46e5",
          fillOpacity: 0.03,
          bubble: true,
          zIndex: 20,
        });
        map.add(poly);
        districtPolys.push(poly);
      });
      resolve(rings);
    });
  });
}

export async function startDrawPolygon(map, onDone) {
  if (!map) return;
  await plugin(["AMap.MouseTool"]);
  if (mouseTool) mouseTool.close(true);
  mouseTool = new window.AMap.MouseTool(map);
  mouseTool.polygon({
    strokeColor: "#4f46e5",
    strokeWeight: 2,
    fillColor: "#4f46e5",
    fillOpacity: 0.12,
  });
  mouseTool.on("draw", function (event) {
    const obj = event.obj;
    const path = obj.getPath().map(function (p) { return [p.lng, p.lat]; });
    mouseTool.close(false);
    onDone(path, obj);
  });
}

export function closeDraw() {
  if (mouseTool) mouseTool.close(true);
}

let satelliteLayer = null;
let roadNetLayer = null;
let trafficLayer = null;
let linePool = [];
let circlePool = [];
let labelLayer = null;

export function setSatelliteLayer(map, on) {
  if (!map || !window.AMap || !window.AMap.TileLayer) return;
  if (!satelliteLayer) {
    satelliteLayer = new window.AMap.TileLayer.Satellite({ zIndex: 2, opacity: 1 });
    roadNetLayer = new window.AMap.TileLayer.RoadNet({ zIndex: 3, opacity: 0.9 });
  }
  if (on) map.add([satelliteLayer, roadNetLayer]);
  else map.remove([satelliteLayer, roadNetLayer]);
}

export function setTrafficLayer(map, on) {
  if (!map || !window.AMap || !window.AMap.TileLayer) return;
  if (!trafficLayer) {
    trafficLayer = new window.AMap.TileLayer.Traffic({ zIndex: 5, autoRefresh: true, interval: 180 });
  }
  if (on) map.add(trafficLayer);
  else map.remove(trafficLayer);
}

function hideExtra(pool, from) {
  for (let i = from; i < pool.length; i++) {
    if (pool[i]) pool[i].hide();
  }
}

function syncLabels(map, labels) {
  if (!window.AMap.LabelsLayer || !window.AMap.LabelMarker) return;
  if (!labelLayer) {
    labelLayer = new window.AMap.LabelsLayer({
      zooms: [11, 20],
      zIndex: 130,
      collision: true,
      allowCollision: false,
    });
    map.add(labelLayer);
  }
  if (labelLayer.clear) labelLayer.clear();
  (labels || []).forEach(function (item) {
    if (!item || !item.position) return;
    const marker = new window.AMap.LabelMarker({
      position: item.position,
      zIndex: 130,
      text: {
        content: item.text || "",
        direction: item.direction || "top",
        offset: [0, 0],
        style: {
          fontSize: 11,
          fontWeight: "600",
          fillColor: item.color || "#1e293b",
          backgroundColor: item.bg || "rgba(255,255,255,0.94)",
          borderColor: item.stroke || "rgba(15,23,42,0.18)",
          borderWidth: 1,
          padding: "2px 6px",
        },
      },
    });
    labelLayer.add(marker);
  });
}

export function syncNativeOverlays(map, payload) {
  if (!map || !window.AMap) return;
  const data = payload || {};
  const lines = data.lines || [];
  const circles = data.circles || [];
  lines.forEach(function (line, i) {
    if (!line || !line.path || line.path.length < 2) return;
    if (!linePool[i]) {
      linePool[i] = new window.AMap.Polyline({
        path: line.path,
        showDir: true,
        isOutline: true,
        outlineColor: "#ffffff",
        borderWeight: 2,
        strokeWeight: 4,
        lineJoin: "round",
        lineCap: "round",
        zIndex: 80,
        bubble: true,
      });
      map.add(linePool[i]);
    }
    const poly = linePool[i];
    poly.setPath(line.path);
    poly.setOptions({
      strokeColor: line.color || "#2f6af0",
      strokeWeight: line.weight || 4,
      strokeOpacity: line.opacity == null ? 0.96 : line.opacity,
      strokeStyle: line.dashed ? "dashed" : "solid",
      strokeDasharray: line.dashed ? [8, 6] : [0, 0],
      showDir: line.dir !== false,
      isOutline: line.outline !== false,
      outlineColor: "#ffffff",
      borderWeight: 2,
      zIndex: line.zIndex || 80,
    });
    poly.show();
  });
  hideExtra(linePool, lines.length);
  circles.forEach(function (circle, i) {
    if (!circle || !circle.center) return;
    if (!circlePool[i]) {
      circlePool[i] = new window.AMap.Circle({
        center: circle.center,
        radius: circle.radius || 300,
        bubble: true,
        zIndex: 30,
      });
      map.add(circlePool[i]);
    }
    const ring = circlePool[i];
    ring.setCenter(circle.center);
    ring.setRadius(circle.radius || 300);
    ring.setOptions({
      strokeColor: circle.stroke || "#4f46e5",
      strokeWeight: circle.strokeWeight || 1.6,
      strokeOpacity: 0.9,
      strokeStyle: circle.dashed === false ? "solid" : "dashed",
      fillColor: circle.fill || "#4f46e5",
      fillOpacity: circle.fillOpacity == null ? 0.06 : circle.fillOpacity,
      zIndex: 30,
    });
    ring.show();
  });
  hideExtra(circlePool, circles.length);
  try { syncLabels(map, data.labels || []); } catch (err) { /* 标注层失败时路线和圆仍保留 */ }
}

export function clearNativeOverlays(map) {
  syncNativeOverlays(map, { lines: [], circles: [], labels: [] });
}

export async function bindAutoComplete(input, city, onPick) {
  if (!input || input.dataset.acBound === "1") return;
  await plugin(["AMap.AutoComplete"]);
  const ac = new window.AMap.AutoComplete({
    input: input,
    city: city || "全国",
    citylimit: !!city,
  });
  input.dataset.acBound = "1";
  ac.on("select", function (event) {
    const poi = event.poi || {};
    const name = poi.name || "";
    if (!name) return;
    input.value = name;
    onPick(name, poi);
  });
}
