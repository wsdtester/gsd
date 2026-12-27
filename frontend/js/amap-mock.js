/* 前端高德 mock。开发阶段替代 JS API 与 /amap/*，不请求 webapi.amap.com / restapi.amap.com。
   关闭：把 amap-config.js 里的 mock 改成 false，刷新后走真 Key。 */
(function () {
  "use strict";

  var CITY_CENTER = {
    "上海": [121.4805, 31.2392],
    "重庆": [106.577, 29.558],
    "苏州": [120.623, 31.318],
    "北京": [116.397, 39.908],
    "杭州": [120.155, 30.274],
    "南京": [118.796, 32.060],
    "广州": [113.264, 23.129],
    "深圳": [114.057, 22.543],
    "成都": [104.066, 30.572],
  };

  var AREA_CENTER = {
    "黄浦区": [121.4846, 31.2317],
    "渝中区": [106.569, 29.553],
    "姑苏区": [120.623, 31.318],
    "工业园区": [120.723, 31.319],
    "杨浦区": [121.526, 31.270],
  };

  function poi(id, name, lng, lat, city, type, typecode, extra) {
    extra = extra || {};
    return {
      id: id,
      name: name,
      location: { lng: lng, lat: lat },
      city: city,
      type: type,
      typecode: typecode,
      address: extra.address || (city + name),
      tel: extra.tel || "",
      distance: extra.distance,
      photos: extra.photos || [],
      business: {
        rating: extra.rating || "4.5",
        opentime_today: extra.hours || "09:00-21:00",
      },
      biz_ext: { rating: extra.rating || "4.5", open_time: extra.hours || "09:00-21:00" },
      aliases: extra.aliases || [],
    };
  }

  var CATALOG = [
    poi("B00155IL1T", "外白渡桥", 121.49006, 31.242896, "上海", "交通设施服务;桥梁;桥梁", "190302", { aliases: ["外白渡桥相遇", "外白渡桥 · 苏州河口"], hours: "00:00-24:00" }),
    poi("B0FFF7M0EA", "乍浦路桥南岸", 121.487653, 31.243871, "上海", "交通设施服务;桥梁;桥梁", "190302", { aliases: ["乍浦路桥"] }),
    poi("B0IATO6B5M", "乍浦路桥", 121.487771, 31.244224, "上海", "交通设施服务;桥梁;桥梁", "190302", { aliases: ["乍浦路桥 · 同岸", "乍浦路桥河口同侧", "苏州河重逢"] }),
    poi("B00155F9RW", "上海邮政博物馆", 121.484749, 31.244286, "上海", "科教文化服务;博物馆;博物馆", "140100", { aliases: ["上海邮政博物馆廊厅"], hours: "09:00-17:00", tel: "021-6393-6666" }),
    poi("B0FFFR6GDS", "外滩观景平台", 121.490926, 31.240821, "上海", "风景名胜;风景名胜;风景名胜", "110200", { aliases: ["外滩", "外滩观景平台独白"], hours: "00:00-24:00" }),
    poi("B00156NZVG", "北外滩滨江绿地", 121.499372, 31.247461, "上海", "风景名胜;公园广场;公园", "110101"),
    poi("B00156R4JP", "外滩源", 121.488837, 31.242365, "上海", "风景名胜;风景名胜;风景名胜", "110200", { aliases: ["外滩源室内廊"] }),
    poi("B0JKA5GUMN", "九江路老式茶馆", 121.475839, 31.23432, "上海", "餐饮服务;茶艺馆;茶艺馆", "050300", { aliases: ["九江路复古茶馆", "九江路老式茶馆"], hours: "11:00-14:00, 17:00-21:00" }),
    poi("B0FFKU9KIP", "汉口路全天茶楼", 121.478505, 31.23339, "上海", "餐饮服务;茶艺馆;茶艺馆", "050300", { hours: "09:00-21:00" }),
    poi("B0K2RCDBXW", "外滩源露台茶座", 121.487844, 31.236347, "上海", "餐饮服务;茶艺馆;茶艺馆", "050300"),
    poi("B00153C454", "苔圣园", 121.47116, 31.234005, "上海", "餐饮服务;中餐厅;综合酒楼", "050100", { aliases: ["苔圣园 · 黄河路", "黄河路", "黄河路霓虹夜话", "黄河路苔圣园酒家"], hours: "11:00-14:00, 17:00-21:30" }),
    poi("BZAFR0024G", "云南南路夜市街口", 121.481056, 31.22723, "上海", "风景名胜;风景名胜;特色街区", "110200"),
    poi("B0FFF5VNSV", "南京东路复古爵士廊", 121.47949, 31.23598, "上海", "体育休闲服务;娱乐场所;酒吧", "080304", { hours: "17:00-23:00" }),
    poi("B0FFLPX4S0", "福州路旧书店", 121.481479, 31.23332, "上海", "购物服务;书店;书店", "060405", { aliases: ["上海书城福州路店"], hours: "09:30-18:00" }),
    poi("B00153CA7F", "山东路古籍书店", 121.482752, 31.233777, "上海", "购物服务;书店;书店", "060405", { hours: "09:00-18:00" }),
    poi("B0FFHK7W1H", "福州路文创阅读室", 121.482951, 31.234079, "上海", "购物服务;书店;书店", "060405"),
    poi("B001533722", "陆家嘴滨江步道", 121.49596, 31.23670, "上海", "风景名胜;风景名胜;风景名胜", "110200"),
    poi("B0HDLMVTDX", "四川路河滨咖啡馆", 121.489792, 31.235373, "上海", "餐饮服务;咖啡厅;咖啡厅", "050500"),
    poi("B00154DFBW", "杏花楼", 121.483811, 31.234096, "上海", "餐饮服务;中餐厅;综合酒楼", "050100", { rating: "4.7" }),
    poi("B00154DRA8", "和平饭店", 121.489233, 31.239098, "上海", "住宿服务;宾馆酒店;五星级宾馆", "100100", { rating: "4.8" }),
    poi("B00155R1GE", "国际饭店西饼屋", 121.471513, 31.233654, "上海", "餐饮服务;糕饼店;糕饼店", "050800", { rating: "4.8" }),
    poi("MOCKSHPARK", "人民公园", 121.4737, 31.2335, "上海", "风景名胜;公园广场;公园", "110101"),
    poi("MOCKSHVIEW", "外滩观景平台东侧", 121.4914, 31.2402, "上海", "风景名胜;风景名胜;观景台", "110200", { aliases: ["观景平台"] }),

    poi("MOCKCQ01", "朝天门广场", 106.5872, 29.5664, "重庆", "风景名胜;风景名胜;风景名胜", "110200", { aliases: ["朝天门", "朝天门江雾", "朝天门广场江岸平台"] }),
    poi("MOCKCQ02", "山城步道", 106.5754, 29.5568, "重庆", "风景名胜;风景名胜;风景名胜", "110200"),
    poi("MOCKCQ03", "山城步道茶社", 106.5758, 29.5562, "重庆", "餐饮服务;茶艺馆;茶艺馆", "050300", { aliases: ["山城步道老茶社", "山城步道临崖茶社", "老茶社", "茶社"] }),
    poi("MOCKCQ04", "十八梯", 106.5731, 29.5524, "重庆", "风景名胜;风景名胜;风景名胜", "110200"),
    poi("MOCKCQ05", "十八梯旧书肆", 106.5728, 29.5521, "重庆", "购物服务;书店;书店", "060405", { aliases: ["旧书肆", "书店"] }),
    poi("MOCKCQ06", "千厮门大桥", 106.5834, 29.5681, "重庆", "交通设施服务;桥梁;桥梁", "190302", { aliases: ["千厮门大桥对峙", "千厮门大桥人行步道"] }),
    poi("MOCKCQ07", "洪崖洞", 106.5790, 29.5642, "重庆", "风景名胜;风景名胜;风景名胜", "110200", { aliases: ["洪崖洞吊脚楼巷口", "洪崖洞临崖石阶巷口"] }),
    poi("MOCKCQ08", "解放碑", 106.5770, 29.5572, "重庆", "风景名胜;风景名胜;风景名胜", "110200"),

    poi("MOCKSZ01", "平江路", 120.634556, 31.313969, "苏州", "风景名胜;风景名胜;特色街区", "110200", { aliases: ["平江路历史街区", "历史街区", "水巷", "河边的步道"] }),
    poi("MOCKSZ02", "平江路古桥", 120.6339, 31.3144, "苏州", "交通设施服务;桥梁;桥梁", "190302", { aliases: ["古桥", "河边的古桥", "河边的古桥相遇", "河边的小桥", "河边的小桥重逢"] }),
    poi("MOCKSZ03", "相门古城墙", 120.640261, 31.312978, "苏州", "风景名胜;风景名胜;风景名胜", "110200", { aliases: ["古城墙", "相门"] }),
    poi("MOCKSZ04", "相门护城河步道", 120.639380, 31.311650, "苏州", "风景名胜;风景名胜;风景名胜", "110101", { aliases: ["滨水步道"] }),
    poi("MOCKSZ05", "金鸡湖畔", 120.7235, 31.3190, "苏州", "风景名胜;风景名胜;观景平台", "110200", { aliases: ["金鸡湖", "滨水步道", "滨江公园", "观景平台"] }),
    poi("MOCKSZ06", "山塘街", 120.598286, 31.320884, "苏州", "风景名胜;风景名胜;特色街区;夜市", "110200", { aliases: ["老街", "老街夜话", "山塘街历史街区", "夜市"] }),
    poi("MOCKSZ07", "平江路茶馆", 120.6338, 31.3132, "苏州", "餐饮服务;茶艺馆;茶艺馆", "050300", { aliases: ["老式茶馆", "茶馆", "茶楼"] }),
    poi("MOCKSZ08", "山塘街茶楼", 120.5991, 31.3212, "苏州", "餐饮服务;茶艺馆;茶艺馆", "050300"),
    poi("MOCKSZ09", "姑苏旧书店", 120.6288, 31.3116, "苏州", "购物服务;书店;书店", "060405", { aliases: ["旧书店", "书店"] }),
    poi("MOCKSZ10", "平江路书店", 120.6341, 31.3128, "苏州", "购物服务;书店;书店", "060405"),
    poi("MOCKSZ11", "吴门桥", 120.6168, 31.3012, "苏州", "交通设施服务;桥梁;桥梁", "190302", { aliases: ["古桥"] }),
    poi("MOCKSZ12", "大儒巷", 120.6318, 31.3151, "苏州", "风景名胜;风景名胜;特色街区", "110200", { aliases: ["古巷", "水巷"] }),
    poi("MOCKSZ13", "盘门", 120.6108, 31.2896, "苏州", "风景名胜;风景名胜;古城墙城楼", "110200", { aliases: ["古城墙", "城楼", "钟楼"] }),
    poi("MOCKSZ14", "阊门", 120.6052, 31.3193, "苏州", "风景名胜;风景名胜;古城墙城楼牌坊", "110200", { aliases: ["古城墙", "城楼", "牌坊"] }),
    poi("MOCKSZ15", "观前街", 120.6265, 31.3112, "苏州", "风景名胜;风景名胜;特色街区;夜市", "110200", { aliases: ["夜市", "老街"] }),
    poi("MOCKSZ16", "葑门横街", 120.6437, 31.2996, "苏州", "购物服务;综合市场;农贸市场", "060700", { aliases: ["夜市", "菜市场", "农贸市场"] }),
  ];

  function hash(text) {
    var h = 2166136261;
    String(text || "").split("").forEach(function (ch) {
      h ^= ch.charCodeAt(0);
      h = Math.imul(h, 16777619);
    });
    return h >>> 0;
  }

  function cityCenter(city) {
    var name = String(city || "上海").replace(/市$/, "");
    return (CITY_CENTER[name] || CITY_CENTER["上海"]).slice();
  }

  function offset(origin, bearing, meters) {
    var rad = bearing * Math.PI / 180;
    return [
      origin[0] + (meters * Math.sin(rad)) / (111320 * Math.cos(origin[1] * Math.PI / 180)),
      origin[1] + (meters * Math.cos(rad)) / 110574,
    ];
  }

  function haversine(a, b) {
    var R = 6371000;
    var p1 = a[1] * Math.PI / 180;
    var p2 = b[1] * Math.PI / 180;
    var dp = (b[1] - a[1]) * Math.PI / 180;
    var dl = (b[0] - a[0]) * Math.PI / 180;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function llOf(value) {
    if (!value) return null;
    if (Array.isArray(value) && value.length >= 2) return [+value[0], +value[1]];
    if (typeof value.getLng === "function") return [value.getLng(), value.getLat()];
    if (Number.isFinite(value.lng) && Number.isFinite(value.lat)) return [value.lng, value.lat];
    if (value.location) return llOf(value.location);
    return null;
  }

  function supportAround(origin, city) {
    var kinds = [
      ["停车场", "交通设施服务;停车场;停车场", "150900", 80, 40],
      ["公厕", "公共设施;公共厕所;公共厕所", "200300", 160, 70],
      ["餐饮店", "餐饮服务;中餐厅;综合酒楼", "050100", 240, 90],
      ["咖啡馆", "餐饮服务;咖啡厅;咖啡厅", "050500", 300, 120],
      ["酒店", "住宿服务;宾馆酒店;宾馆酒店", "100100", 20, 180],
      ["公园", "风景名胜;公园广场;公园", "110101", 200, 140],
      ["写字楼", "商务住宅;楼宇;商务写字楼", "120201", 50, 160],
      ["小区", "商务住宅;住宅区;住宅小区", "120302", 110, 200],
      ["文化馆", "科教文化服务;文化宫;文化宫", "140100", 280, 150],
      ["地铁站", "交通设施服务;地铁站;地铁站", "150500", 340, 220],
    ];
    return kinds.map(function (row, i) {
      var ll = offset(origin, row[3], row[4]);
      return poi("MOCKN" + hash(city + origin.join(",") + row[0]).toString(16).slice(0, 8), row[0], ll[0], ll[1], city, row[1], row[2], {
        rating: (4.2 + (i % 5) * 0.1).toFixed(1),
      });
    });
  }

  function allPois(city) {
    var name = String(city || "").replace(/市$/, "");
    var rows = CATALOG.filter(function (item) { return !name || item.city === name; });
    if (!rows.length) {
      var center = cityCenter(name || "上海");
      rows = [
        poi("MOCKGEN1", (name || "本地") + "中心广场", center[0], center[1], name || "上海", "风景名胜;公园广场;广场", "110100"),
        poi("MOCKGEN2", (name || "本地") + "老街", center[0] + 0.004, center[1] + 0.002, name || "上海", "风景名胜;风景名胜;特色街区", "110200"),
      ];
    }
    var extra = [];
    rows.slice(0, 24).forEach(function (item) {
      extra = extra.concat(supportAround([item.location.lng, item.location.lat], item.city));
    });
    extra = extra.concat(supportAround(cityCenter(name || "上海"), name || "上海"));
    return rows.concat(extra);
  }

  function norm(text) {
    return String(text || "").replace(/[\s·・\-—_（）()]/g, "").toLowerCase();
  }

  function matchScore(item, keyword) {
    var key = norm(keyword);
    if (!key) return 1;
    // supportAround 的占位点（「公园」「小区」）只回答本类检索，不能因为名字短就冒充「滨江公园」这类结果
    if (/^MOCKN/.test(item.id) && norm(item.name).indexOf(key) < 0) return 0;
    var names = [item.name].concat(item.aliases || []).map(norm);
    var best = 0;
    names.forEach(function (name) {
      if (!name) return;
      if (name === key) best = Math.max(best, 100);
      else if (name.indexOf(key) >= 0 || key.indexOf(name) >= 0) best = Math.max(best, 80);
      else {
        var hits = 0;
        for (var i = 0; i < key.length - 1; i++) {
          if (name.indexOf(key.slice(i, i + 2)) >= 0) hits += 1;
        }
        if (hits >= 2) best = Math.max(best, 40 + hits);
      }
    });
    if (norm(item.type).indexOf(key) >= 0) best = Math.max(best, 50);
    return best;
  }

  function typeHit(item, type) {
    if (!type) return true;
    var code = String(item.typecode || "");
    return String(type).split("|").some(function (prefix) {
      prefix = prefix.trim();
      if (!prefix) return false;
      if (prefix.slice(-2) === "00") return code.indexOf(prefix.slice(0, 2)) === 0 || code.indexOf(prefix) === 0;
      return code.indexOf(prefix) === 0;
    });
  }

  function clonePoi(item, distance) {
    var copy = JSON.parse(JSON.stringify(item));
    copy.location = { lng: item.location.lng, lat: item.location.lat };
    if (distance != null) copy.distance = Math.round(distance);
    return copy;
  }

  function searchPois(opts) {
    var city = opts.city;
    var keyword = opts.keyword || "";
    var type = opts.type || "";
    var center = opts.center;
    var radius = opts.radius;
    var bounds = opts.bounds;
    var pageSize = opts.pageSize || 10;
    var rows = allPois(city).map(function (item) {
      var ll = [item.location.lng, item.location.lat];
      var dist = center ? haversine(center, ll) : 0;
      return { item: item, dist: dist, score: matchScore(item, keyword) };
    }).filter(function (row) {
      if (!typeHit(row.item, type)) return false;
      if (center && radius && row.dist > radius) return false;
      if (bounds && bounds.length >= 3 && !pointInRing([row.item.location.lng, row.item.location.lat], bounds)) return false;
      if (keyword && row.score < 40 && !(center && !keyword)) return false;
      if (keyword && row.score < 40) return false;
      return true;
    });
    if (!rows.length && keyword) {
      var origin = center || cityCenter(city);
      var fakeLl = offset(origin, hash(keyword) % 360, 180 + (hash(keyword) % 400));
      rows = [{
        item: poi("MOCKQ" + hash(city + keyword).toString(16).slice(0, 8), keyword, fakeLl[0], fakeLl[1], city || "上海", "风景名胜;风景名胜;风景名胜", type ? String(type).split("|")[0] : "110200", { aliases: [keyword] }),
        dist: 0,
        score: 60,
      }];
    }
    rows.sort(function (a, b) {
      return b.score - a.score || String(b.item.name).length - String(a.item.name).length || a.dist - b.dist;
    });
    var pois = rows.slice(0, pageSize).map(function (row) { return clonePoi(row.item, row.dist); });
    return { pois: pois, count: rows.length };
  }

  function pointInRing(lnglat, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      var intersect = ((yi > lnglat[1]) !== (yj > lnglat[1]))
        && (lnglat[0] < (xj - xi) * (lnglat[1] - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function ringFromPolygon(polygon) {
    if (!polygon) return null;
    var path = polygon.getPath ? polygon.getPath() : polygon.path;
    if (!path || !path.length) return null;
    return path.map(llOf).filter(Boolean);
  }

  function later(fn) {
    setTimeout(fn, 20);
  }

  function LngLat(lng, lat) {
    if (!(this instanceof LngLat)) return new LngLat(lng, lat);
    if (Array.isArray(lng)) { lat = lng[1]; lng = lng[0]; }
    this.lng = +lng;
    this.lat = +lat;
  }
  LngLat.prototype.getLng = function () { return this.lng; };
  LngLat.prototype.getLat = function () { return this.lat; };
  LngLat.prototype.toArray = function () { return [this.lng, this.lat]; };

  function Pixel(x, y) {
    this.x = +x;
    this.y = +y;
  }
  Pixel.prototype.getX = function () { return this.x; };
  Pixel.prototype.getY = function () { return this.y; };

  function Overlay() {
    this._map = null;
    this._visible = true;
  }
  Overlay.prototype.show = function () { this._visible = true; if (this._map) this._map._draw(); };
  Overlay.prototype.hide = function () { this._visible = false; if (this._map) this._map._draw(); };
  Overlay.prototype.setOptions = function (opts) {
    Object.assign(this._opts || (this._opts = {}), opts || {});
    if (this._map) this._map._draw();
  };

  function Polygon(opts) {
    Overlay.call(this);
    this._opts = Object.assign({ path: [], strokeColor: "#4f46e5", fillColor: "#4f46e5", fillOpacity: 0.08, strokeWeight: 2 }, opts || {});
  }
  Polygon.prototype = Object.create(Overlay.prototype);
  Polygon.prototype.setPath = function (path) { this._opts.path = path; if (this._map) this._map._draw(); };
  Polygon.prototype.getPath = function () {
    return (this._opts.path || []).map(function (p) {
      var ll = llOf(p);
      return new LngLat(ll[0], ll[1]);
    });
  };

  function Polyline(opts) {
    Overlay.call(this);
    this._opts = Object.assign({ path: [], strokeColor: "#2f6af0", strokeWeight: 4 }, opts || {});
  }
  Polyline.prototype = Object.create(Overlay.prototype);
  Polyline.prototype.setPath = function (path) { this._opts.path = path; if (this._map) this._map._draw(); };

  function Circle(opts) {
    Overlay.call(this);
    this._opts = Object.assign({ center: [0, 0], radius: 300, strokeColor: "#4f46e5", fillColor: "#4f46e5", fillOpacity: 0.06 }, opts || {});
  }
  Circle.prototype = Object.create(Overlay.prototype);
  Circle.prototype.setCenter = function (center) { this._opts.center = center; if (this._map) this._map._draw(); };
  Circle.prototype.setRadius = function (radius) { this._opts.radius = radius; if (this._map) this._map._draw(); };

  function Buildings() { Overlay.call(this); }
  Buildings.prototype = Object.create(Overlay.prototype);

  function TileLayer() { Overlay.call(this); this._kind = "tile"; }
  TileLayer.prototype = Object.create(Overlay.prototype);
  TileLayer.Satellite = function () { TileLayer.call(this); this._kind = "satellite"; };
  TileLayer.Satellite.prototype = Object.create(TileLayer.prototype);
  TileLayer.RoadNet = function () { TileLayer.call(this); this._kind = "roadnet"; };
  TileLayer.RoadNet.prototype = Object.create(TileLayer.prototype);
  TileLayer.Traffic = function () { TileLayer.call(this); this._kind = "traffic"; };
  TileLayer.Traffic.prototype = Object.create(TileLayer.prototype);

  function LabelsLayer() { Overlay.call(this); this._markers = []; }
  LabelsLayer.prototype = Object.create(Overlay.prototype);
  LabelsLayer.prototype.clear = function () { this._markers = []; if (this._map) this._map._draw(); };
  LabelsLayer.prototype.add = function (marker) { this._markers.push(marker); if (this._map) this._map._draw(); };

  function LabelMarker(opts) { this._opts = opts || {}; }

  function world(lng, lat, zoom) {
    var scale = 256 * Math.pow(2, zoom);
    var sin = Math.sin(lat * Math.PI / 180);
    return [
      ((lng + 180) / 360) * scale,
      (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
    ];
  }

  function worldToLngLat(x, y, zoom) {
    var scale = 256 * Math.pow(2, zoom);
    var lng = (x / scale) * 360 - 180;
    var n = Math.PI - 2 * Math.PI * y / scale;
    var lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
    return [lng, lat];
  }

  /* 静态底图：高德 JS API 2.0 预先渲染的样例区域截图，运行时不请求高德。
     zoom 是截图级别，size 是覆盖的该级别世界像素边长，dpr 是图片像素与世界像素之比。
     远景在前、近景在后；缩放小于 minZoom 时不画近景。 */
  var BASEMAPS = [
    { src: "sh-wide", center: [121.4805, 31.2392], zoom: 14, size: 1536, dpr: 1.25 },
    { src: "cq-wide", center: [106.578, 29.56], zoom: 14, size: 1536, dpr: 1.25 },
    { src: "sz-wide", center: [120.66, 31.31], zoom: 14, size: 2048, dpr: 1.25 },
    { src: "chedun", center: [121.227, 31.012], zoom: 15, size: 1536, dpr: 1.25 },
    { src: "sz-detail", center: [120.621, 31.306], zoom: 15, size: 1536, dpr: 1.5, minZoom: 14 },
    { src: "basemap", center: [121.4805, 31.2392], zoom: 16, size: 1536, dpr: 1.5, minZoom: 14.8 },
    { src: "cq-detail", center: [106.578, 29.56], zoom: 16, size: 1536, dpr: 1.5, minZoom: 14.8 },
  ];
  // 每张截图左下角的高德 Logo 与版权标注。贴图时裁掉，固定画在画面右下角（与真地图的位置一致）。
  var CREDIT = { w: 300, h: 24 };
  var basemapImages = {};

  function Map(container, opts) {
    this._el = typeof container === "string" ? document.getElementById(container) : container;
    this._opts = opts || {};
    this._zoom = this._opts.zoom || 15;
    this._center = llOf(this._opts.center) || [121.4805, 31.2392];
    this._pitch = this._opts.pitch || 0;
    this._rotation = this._opts.rotation || 0;
    this._handlers = {};
    this._overlays = [];
    this._canvas = document.createElement("canvas");
    this._canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
    this._el.innerHTML = "";
    this._el.appendChild(this._canvas);
    this._waiting = {};
    var self = this;
    this._bind();
    later(function () { self._resize(); self.emit("complete"); });
    if (window.ResizeObserver && this._el) {
      this._observer = new ResizeObserver(function () { self._resize(); });
      this._observer.observe(this._el);
    }
  }
  Map.prototype._bind = function () {
    var self = this;
    var dragging = false;
    var last = null;
    this._el.style.cursor = "grab";
    this._onResize = function () { self._resize(); self.emit("resize"); };
    window.addEventListener("resize", this._onResize);
    this._el.addEventListener("pointerdown", function (e) {
      if (e.button !== 0) return;
      dragging = true;
      last = [e.clientX, e.clientY];
      self._el.setPointerCapture(e.pointerId);
      self._el.style.cursor = "grabbing";
    });
    this._el.addEventListener("pointermove", function (e) {
      if (!dragging || !last) return;
      var dx = e.clientX - last[0];
      var dy = e.clientY - last[1];
      last = [e.clientX, e.clientY];
      var c = world(self._center[0], self._center[1], self._zoom);
      self._center = worldToLngLat(c[0] - dx, c[1] - dy, self._zoom);
      self._draw();
      self.emit("dragging");
      self.emit("mapmove");
      self.emit("camerachange");
    });
    function end() {
      if (!dragging) return;
      dragging = false;
      last = null;
      self._el.style.cursor = "grab";
      self.emit("moveend");
      self.emit("mapmove");
    }
    this._el.addEventListener("pointerup", end);
    this._el.addEventListener("pointercancel", end);
    this._el.addEventListener("wheel", function (e) {
      e.preventDefault();
      self.setZoom(self._zoom + (e.deltaY < 0 ? 0.35 : -0.35));
    }, { passive: false });
  };
  Map.prototype._resize = function () {
    var w = this._el.clientWidth || 1;
    var h = this._el.clientHeight || 1;
    var dpr = window.devicePixelRatio || 1;
    this._canvas.width = Math.round(w * dpr);
    this._canvas.height = Math.round(h * dpr);
    this._draw();
  };
  Map.prototype._draw = function () {
    var ctx = this._canvas.getContext("2d");
    var dpr = window.devicePixelRatio || 1;
    var w = this._canvas.width;
    var h = this._canvas.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var cssW = w / dpr;
    var cssH = h / dpr;
    ctx.fillStyle = this._satellite ? "#1f2937" : "#e8eef5";
    ctx.fillRect(0, 0, cssW, cssH);
    var credit = this._drawBasemaps(ctx, cssW, cssH);
    var self = this;
    this._overlays.forEach(function (layer) {
      if (!layer || layer._visible === false) return;
      if (layer instanceof Polygon) self._drawPath(ctx, layer._opts.path, layer._opts, true);
      if (layer instanceof Polyline) self._drawPath(ctx, layer._opts.path, layer._opts, false);
      if (layer instanceof Circle) self._drawCircle(ctx, layer._opts);
      if (layer instanceof LabelsLayer) {
        (layer._markers || []).forEach(function (marker) {
          var ll = llOf(marker._opts.position);
          if (!ll) return;
          var p = self.lngLatToContainer(ll);
          var text = marker._opts.text && marker._opts.text.content || "";
          ctx.font = "11px sans-serif";
          ctx.fillStyle = "rgba(255,255,255,0.94)";
          var tw = ctx.measureText(text).width + 10;
          ctx.fillRect(p.x - tw / 2, p.y - 18, tw, 16);
          ctx.fillStyle = "#1e293b";
          ctx.fillText(text, p.x - tw / 2 + 5, p.y - 6);
        });
      }
    });
    var right = cssW - 140; // 让开右下角的悬浮按钮
    if (credit) {
      var strip = CREDIT.h * credit.base.dpr;
      ctx.drawImage(credit.img, 0, credit.img.naturalHeight - strip, CREDIT.w * credit.base.dpr, strip,
        right - CREDIT.w, cssH - CREDIT.h, CREDIT.w, CREDIT.h);
    }
    ctx.fillStyle = "rgba(15,23,42,0.6)";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(credit ? "模拟数据" : "模拟数据 · 此区域没有预置底图", right, cssH - CREDIT.h - 4);
    ctx.textAlign = "left";
  };
  // 返回最后画上的那张（用来取版权标注）；视野内没有预置截图时返回 null。
  Map.prototype._drawBasemaps = function (ctx, cssW, cssH) {
    var credit = null;
    var c = world(this._center[0], this._center[1], this._zoom);
    var self = this;
    BASEMAPS.forEach(function (base) {
      if (self._zoom < (base.minZoom || 0)) return;
      var scale = Math.pow(2, self._zoom - base.zoom);
      var side = base.size * scale;
      var b = world(base.center[0], base.center[1], self._zoom);
      var left = cssW / 2 + (b[0] - c[0]) - side / 2;
      var top = cssH / 2 + (b[1] - c[1]) - side / 2;
      if (left > cssW || top > cssH || left + side < 0 || top + side < 0) return;
      var img = self._basemapImage(base.src);
      if (!img) return;
      ctx.globalAlpha = self._satellite ? 0.35 : 0.92;
      ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight - CREDIT.h * base.dpr,
        left, top, side, side - CREDIT.h * scale);
      ctx.globalAlpha = 1;
      credit = { img: img, base: base };
    });
    return credit;
  };
  // 用到哪张才下载哪张；下载完重画。
  Map.prototype._basemapImage = function (name) {
    var img = basemapImages[name];
    if (!img) {
      img = basemapImages[name] = new Image();
      img.src = "assets/map/" + name + ".jpg";
    }
    if (img.complete) return img.naturalWidth ? img : null;
    if (!this._waiting[name]) {
      this._waiting[name] = true;
      var self = this;
      img.addEventListener("load", function () { self._draw(); });
    }
    return null;
  };
  Map.prototype._drawPath = function (ctx, path, opts, close) {
    var pts = (path || []).map(llOf).filter(Boolean).map(this.lngLatToContainer.bind(this));
    if (pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    if (close) ctx.closePath();
    if (close) {
      ctx.fillStyle = opts.fillColor || "#4f46e5";
      ctx.globalAlpha = opts.fillOpacity == null ? 0.08 : opts.fillOpacity;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.strokeStyle = opts.strokeColor || "#4f46e5";
    ctx.lineWidth = opts.strokeWeight || 2;
    ctx.stroke();
  };
  Map.prototype._drawCircle = function (ctx, opts) {
    var center = llOf(opts.center);
    if (!center) return;
    var p = this.lngLatToContainer(center);
    var edge = this.lngLatToContainer(offset(center, 90, opts.radius || 300));
    var r = Math.max(4, Math.hypot(edge.x - p.x, edge.y - p.y));
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = opts.fillColor || "#4f46e5";
    ctx.globalAlpha = opts.fillOpacity == null ? 0.06 : opts.fillOpacity;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = opts.strokeColor || "#4f46e5";
    ctx.stroke();
  };
  Map.prototype.on = function (name, fn) {
    (this._handlers[name] || (this._handlers[name] = [])).push(fn);
  };
  Map.prototype.emit = function (name) {
    (this._handlers[name] || []).forEach(function (fn) { fn(); });
  };
  Map.prototype.add = function (layer) {
    var self = this;
    (Array.isArray(layer) ? layer : [layer]).forEach(function (item) {
      if (!item) return;
      item._map = self;
      if (item._kind === "satellite") self._satellite = true;
      if (self._overlays.indexOf(item) < 0) self._overlays.push(item);
    });
    this._draw();
  };
  Map.prototype.remove = function (layer) {
    var self = this;
    (Array.isArray(layer) ? layer : [layer]).forEach(function (item) {
      self._overlays = self._overlays.filter(function (row) { return row !== item; });
      if (item && item._kind === "satellite") self._satellite = false;
    });
    this._draw();
  };
  Map.prototype.lngLatToContainer = function (lnglat) {
    var ll = llOf(lnglat);
    var c = world(this._center[0], this._center[1], this._zoom);
    var p = world(ll[0], ll[1], this._zoom);
    return new Pixel(
      (this._el.clientWidth || 1) / 2 + (p[0] - c[0]),
      (this._el.clientHeight || 1) / 2 + (p[1] - c[1])
    );
  };
  Map.prototype.containerToLngLat = function (pixel) {
    var x = pixel && (pixel.x != null ? pixel.x : pixel.getX && pixel.getX());
    var y = pixel && (pixel.y != null ? pixel.y : pixel.getY && pixel.getY());
    var c = world(this._center[0], this._center[1], this._zoom);
    var ll = worldToLngLat(
      c[0] + (x - (this._el.clientWidth || 1) / 2),
      c[1] + (y - (this._el.clientHeight || 1) / 2),
      this._zoom
    );
    return new LngLat(ll[0], ll[1]);
  };
  Map.prototype.getZoom = function () { return this._zoom; };
  Map.prototype.setZoom = function (zoom) {
    this._zoom = Math.max(11, Math.min(19, +zoom || 15));
    this._draw();
    this.emit("zoomchange");
    this.emit("zoomend");
    this.emit("camerachange");
  };
  Map.prototype.zoomIn = function () { this.setZoom(this._zoom + 1); };
  Map.prototype.zoomOut = function () { this.setZoom(this._zoom - 1); };
  Map.prototype.setZoomAndCenter = function (zoom, center) {
    this._zoom = Math.max(11, Math.min(19, +zoom || this._zoom));
    this._center = llOf(center) || this._center;
    this._draw();
    this.emit("zoomchange");
    this.emit("mapmove");
    this.emit("moveend");
    this.emit("zoomend");
    this.emit("camerachange");
  };
  Map.prototype.setPitch = function (pitch) { this._pitch = +pitch || 0; this.emit("pitchchange"); this.emit("camerachange"); };
  Map.prototype.setRotation = function (rotation) { this._rotation = +rotation || 0; this.emit("rotatechange"); this.emit("camerachange"); };
  Map.prototype.setMapStyle = function () { this._draw(); };
  Map.prototype.destroy = function () {
    window.removeEventListener("resize", this._onResize);
    if (this._observer) this._observer.disconnect();
    if (this._el) this._el.innerHTML = "";
  };

  function PlaceSearch(opts) { this._opts = opts || {}; }
  PlaceSearch.prototype._run = function (pack, cb) {
    later(function () {
      cb(pack.pois.length ? "complete" : "no_data", { info: pack.pois.length ? "OK" : "NO_DATA", poiList: pack });
    });
  };
  PlaceSearch.prototype.search = function (keyword, cb) {
    this._run(searchPois({
      city: this._opts.city,
      keyword: keyword,
      type: this._opts.type,
      pageSize: this._opts.pageSize || 8,
    }), cb);
  };
  PlaceSearch.prototype.searchNearBy = function (keyword, center, radius, cb) {
    this._run(searchPois({
      city: this._opts.city,
      keyword: keyword,
      type: this._opts.type,
      center: llOf(center),
      radius: radius || 1000,
      pageSize: this._opts.pageSize || 10,
    }), cb);
  };
  PlaceSearch.prototype.searchInBounds = function (keyword, polygon, cb) {
    this._run(searchPois({
      city: this._opts.city,
      keyword: keyword,
      type: this._opts.type,
      bounds: ringFromPolygon(polygon),
      pageSize: this._opts.pageSize || 8,
    }), cb);
  };

  function Geocoder(opts) { this._opts = opts || {}; }
  Geocoder.prototype.getLocation = function (address, cb) {
    var text = String(address || "");
    var city = this._opts.city || "上海";
    var hit = AREA_CENTER[text] || AREA_CENTER[text.replace(/市$/, "")];
    if (!hit) {
      var found = searchPois({ city: city, keyword: text, pageSize: 1 }).pois[0];
      hit = found ? [found.location.lng, found.location.lat] : cityCenter(city);
    }
    later(function () {
      cb("complete", {
        info: "OK",
        geocodes: [{ location: new LngLat(hit[0], hit[1]), adcode: "", formattedAddress: text }],
      });
    });
  };
  Geocoder.prototype.getAddress = function (lnglat, cb) {
    var ll = llOf(lnglat) || cityCenter(this._opts.city);
    var city = this._opts.city || "";
    var district = city === "重庆" ? "渝中区" : city === "苏州" ? "姑苏区" : "黄浦区";
    later(function () {
      cb("complete", {
        info: "OK",
        regeocode: {
          addressComponent: {
            district: district,
            township: "",
            businessAreas: [{ name: district }],
          },
          formattedAddress: district,
        },
      });
    });
  };

  function Weather() {}
  function dayStamp(offset) {
    var d = new Date();
    d.setDate(d.getDate() + offset);
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return d.getFullYear() + "-" + m + "-" + day;
  }
  Weather.prototype.getLive = function (city, cb) {
    later(function () {
      cb(null, { weather: "晴", temperature: 12, reportTime: new Date().toISOString(), city: city });
    });
  };
  Weather.prototype.getForecast = function (city, cb) {
    later(function () {
      cb(null, {
        city: city,
        forecasts: [0, 1, 2, 3].map(function (offset) {
          return { date: dayStamp(offset), dayweather: offset === 2 ? "小雨" : "晴", nightweather: offset === 2 ? "小雨" : "多云" };
        }),
      });
    });
  };

  function routeResult(from, to, walk) {
    var a = llOf(from);
    var b = llOf(to);
    var meters = Math.max(40, haversine(a, b) * (walk ? 1.25 : 1.35));
    var seconds = meters / (walk ? 1.25 : 7.2);
    var path = [];
    for (var i = 0; i <= 4; i++) {
      var t = i / 4;
      path.push(new LngLat(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t));
    }
    return {
      routes: [{
        distance: meters,
        time: seconds,
        duration: seconds,
        steps: [{ path: path }],
      }],
    };
  }

  function Walking() {}
  Walking.prototype.search = function (from, to, cb) {
    later(function () { cb("complete", routeResult(from, to, true)); });
  };
  function Driving() {}
  Driving.prototype.search = function (from, to, cb) {
    later(function () { cb("complete", routeResult(from, to, false)); });
  };

  function DistrictSearch() {}
  DistrictSearch.prototype.search = function (city, cb) {
    var name = String(city || "上海").replace(/市$/, "");
    var c = cityCenter(name);
    var d = name === "重庆" ? 0.18 : 0.22;
    var ring = [
      new LngLat(c[0] - d, c[1] - d),
      new LngLat(c[0] + d, c[1] - d),
      new LngLat(c[0] + d, c[1] + d),
      new LngLat(c[0] - d, c[1] + d),
    ];
    later(function () {
      cb("complete", { districtList: [{ name: name, boundaries: [ring] }] });
    });
  };

  function MouseTool(map) {
    this._map = map;
    this._handlers = {};
    this._path = [];
    this._onClick = null;
  }
  MouseTool.prototype.on = function (name, fn) { this._handlers[name] = fn; };
  MouseTool.prototype.polygon = function () {
    var self = this;
    this.close(true);
    this._path = [];
    this._onClick = function (e) {
      var rect = self._map._el.getBoundingClientRect();
      var ll = self._map.containerToLngLat(new Pixel(e.clientX - rect.left, e.clientY - rect.top));
      if (e.detail >= 2 && self._path.length >= 3) {
        var poly = new Polygon({ path: self._path.slice() });
        self._map.add(poly);
        if (self._handlers.draw) self._handlers.draw({ obj: poly });
        self.close(false);
        return;
      }
      self._path.push([ll.getLng(), ll.getLat()]);
    };
    this._map._el.addEventListener("click", this._onClick);
  };
  MouseTool.prototype.close = function () {
    if (this._onClick && this._map && this._map._el) this._map._el.removeEventListener("click", this._onClick);
    this._onClick = null;
    this._path = [];
  };

  function AutoComplete(opts) {
    this._opts = opts || {};
    this._handlers = {};
    var input = this._opts.input;
    var self = this;
    if (!input || input.dataset.mockAc === "1") return;
    input.dataset.mockAc = "1";
    input.addEventListener("change", function () {
      var hit = searchPois({ city: self._opts.city, keyword: input.value, pageSize: 1 }).pois[0];
      if (hit && self._handlers.select) self._handlers.select({ poi: hit });
    });
  }
  AutoComplete.prototype.on = function (name, fn) { this._handlers[name] = fn; };

  function jsonResponse(body) {
    return Promise.resolve({
      ok: true,
      status: 200,
      json: function () { return Promise.resolve(body); },
    });
  }

  function mockRoutes(init) {
    var body = {};
    try { body = JSON.parse((init && init.body) || "{}"); } catch (err) { body = {}; }
    var walk = body.mode === "walking";
    var routes = (body.pairs || []).map(function (pair) {
      var from = [pair.from.lng, pair.from.lat];
      var to = [pair.to.lng, pair.to.lat];
      var meters = Math.max(40, haversine(from, to) * (walk ? 1.25 : 1.35));
      var polyline = [];
      for (var i = 0; i <= 4; i++) {
        var t = i / 4;
        polyline.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
      }
      return {
        id: String(pair.id),
        minutes: Math.max(1, Math.round(meters / (walk ? 75 : 430))),
        km: Math.round(meters / 100) / 10,
        polyline: polyline,
        queriedAt: new Date().toISOString(),
      };
    });
    return jsonResponse({ ok: true, source: "mock", simulated: true, note: "模拟数据：按直线距离估算，未调用高德", routes: routes });
  }

  // 使用者在设置里填了 Web 服务 Key 时，路线和专属地图照常请求本机后端查真实接口
  function hasWebKey(init) {
    var headers = (init && init.headers) || {};
    var value = typeof headers.get === "function" ? headers.get("X-Amap-Web-Key") : headers["X-Amap-Web-Key"];
    return !!String(value || "").trim();
  }

  function installFetchGuard() {
    if (window.__LENSPIN_AMAP_FETCH_GUARD__) return;
    window.__LENSPIN_AMAP_FETCH_GUARD__ = true;
    var raw = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : (input && input.url) || "";
      if (/\/amap\/routes(?:\?|$)/.test(url)) return hasWebKey(init) ? raw(input, init) : mockRoutes(init);
      if (/\/amap\/personal-map(?:\?|$)/.test(url)) {
        if (hasWebKey(init)) return raw(input, init);
        return jsonResponse({ ok: false, simulated: true, code: "NO_WEB_KEY", error: "模拟模式：没有填 Web 服务 Key，不生成高德专属地图，单点导航仍可用" });
      }
      if (/webapi\.amap\.com|restapi\.amap\.com/.test(url)) {
        return Promise.reject(new Error("前端 mock 已拦截高德请求"));
      }
      return raw(input, init);
    };
  }

  function install() {
    installFetchGuard();
    window.AMap = {
      __LENSPIN_MOCK__: true,
      v: "mock",
      Map: Map,
      LngLat: LngLat,
      Pixel: Pixel,
      Polygon: Polygon,
      Polyline: Polyline,
      Circle: Circle,
      Buildings: Buildings,
      TileLayer: TileLayer,
      LabelsLayer: LabelsLayer,
      LabelMarker: LabelMarker,
      PlaceSearch: PlaceSearch,
      Geocoder: Geocoder,
      Weather: Weather,
      Walking: Walking,
      Driving: Driving,
      DrivingPolicy: { REAL_TRAFFIC: 0, LEAST_TIME: 1 },
      DistrictSearch: DistrictSearch,
      MouseTool: MouseTool,
      AutoComplete: AutoComplete,
      plugin: function (names, cb) { later(function () { if (cb) cb(); }); },
    };
  }

  window.LENSPIN_INSTALL_AMAP_MOCK = install;
  if (!window.LENSPIN_AMAP || window.LENSPIN_AMAP.mock !== false) install();
})();
