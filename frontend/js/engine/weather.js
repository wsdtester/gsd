/* 城市级实况和预报。拍摄日当天或预报里出现雨雪时，交给排程切室内备选。 */

function plugin() {
  return new Promise(function (resolve, reject) {
    if (!window.AMap) {
      reject(new Error("高德 JS API 还没加载"));
      return;
    }
    if (window.AMap.Weather) { resolve(); return; }
    window.AMap.plugin(["AMap.Weather"], function () { resolve(); });
  });
}

function callWeather(method, city) {
  return plugin().then(function () {
    return new Promise(function (resolve) {
      const weather = new window.AMap.Weather();
      weather[method](city, function (err, data) {
        if (err || !data) {
          resolve({ error: (err && (err.message || err.info)) || "天气没有返回" });
          return;
        }
        resolve(data);
      });
    });
  });
}

function rainyText(text) {
  return /雨|雪|雷/.test(String(text || ""));
}

export async function fetchCityWeather(city, shootDate) {
  const name = String(city || "上海").replace(/市$/, "");
  const live = await callWeather("getLive", name);
  const forecast = await callWeather("getForecast", name);
  const casts = (forecast && (forecast.forecasts || forecast.casts)) || [];
  const day = casts.filter(function (item) { return item && item.date === shootDate; })[0] || null;
  const liveRain = rainyText(live && live.weather);
  const dayRain = day ? rainyText(day.dayweather) || rainyText(day.nightweather) : false;
  const summary = live && live.weather
    ? (live.weather + " " + (live.temperature != null ? live.temperature + "°C" : "")).trim()
    : "天气未返回";
  return {
    city: name,
    queriedAt: new Date().toISOString(),
    summary: summary,
    reportTime: (live && live.reportTime) || (live && live.reporttime) || "",
    liveWeather: (live && live.weather) || "",
    liveError: live && live.error || "",
    forecastError: forecast && forecast.error || "",
    casts: casts.map(function (item) {
      return {
        date: item.date,
        day: item.dayweather,
        night: item.nightweather,
      };
    }),
    coversDate: !!day,
    rainOnDate: day ? dayRain : false,
    liveRain: liveRain,
    rainSummary: day
      ? (day.date + " " + (day.dayweather || "") + (day.nightweather ? " / " + day.nightweather : ""))
      : summary,
  };
}
