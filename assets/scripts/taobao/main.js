// @module-id: taobao
// @from-upstream: kelee-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/Kelee/Taobao_remove_ads/kelee_Taobao_remove_ads.js
// @upstream-sha256: 3ccb2093683d84a0085a24506fb04d3ac87713e8e1bade764711816e8908d903
// @audited-at: 2026-12-13
// @local-patches: 合并 mist-script(ishowshu_taobao.js) 对 items.bizData 的判空保护并移除调试日志；修复 default 分支漏 return 导致重复 $done；空包体或解析异常时安全透传

(function () {
  "use strict";

  const url = typeof $request !== "undefined" && $request && $request.url ? $request.url : "";
  const body = typeof $response !== "undefined" && $response ? $response.body : null;

  if (!url || typeof body !== "string" || body.length === 0) {
    $done({});
    return;
  }

  let obj;
  try {
    obj = JSON.parse(body);
  } catch (err) {
    $done({});
    return;
  }

  if (!obj || typeof obj !== "object") {
    $done({});
    return;
  }

  let modified = false;

  // 1. 淘宝开屏视频广告
  if (/^https:\/\/guide-acs\.m\.taobao\.com\/gw\/mtop\.taobao\.cloudvideo\.video\.query/i.test(url)) {
    const data = obj.data;
    if (data && typeof data === "object") {
      if (data.duration) {
        data.duration = "0";
        modified = true;
      }
      if (Array.isArray(data.resources) && data.resources.length > 0) {
        data.resources = [];
        modified = true;
      }
      if (Array.isArray(data.caches) && data.caches.length > 0) {
        data.caches = [];
        modified = true;
      }
      if (data.respTimeInMs) {
        data.respTimeInMs = "3818332800000";
        modified = true;
      }
    }
  }
  // 2. 淘宝开屏图片广告
  else if (/^https:\/\/guide-acs\.m\.taobao\.com\/gw\/mtop\.taobao\.wireless\.home\.splash\.awesome\.get/i.test(url)) {
    const sections = obj.data && obj.data.containers && obj.data.containers.splash_home_base &&
      obj.data.containers.splash_home_base.base && obj.data.containers.splash_home_base.base.sections;
    if (Array.isArray(sections) && sections.length > 0) {
      for (let i = 0; i < sections.length; i++) {
        const section = sections[i];
        const bizData = section && section.bizData;
        if (!bizData || typeof bizData !== "object" || !Object.prototype.hasOwnProperty.call(bizData, "taobao-splash")) {
          continue;
        }
        const splashData = bizData["taobao-splash"] && bizData["taobao-splash"].data;
        if (!Array.isArray(splashData) || splashData.length === 0) {
          continue;
        }
        for (let j = 0; j < splashData.length; j++) {
          const item = splashData[j];
          if (!item || typeof item !== "object") continue;
          item.waitTime = "0";
          item.times = "0";
          item.hotStart = "false";
          item.haveVoice = "false";
          item.hideTBLogo = "false";
          item.enable4G = "false";
          item.coldStart = "false";
          item.startTime = "3818332800000";
          item.endTime = "3818419199000";
          item.gmtStart = "2090-12-31 00:00:00";
          item.gmtEnd = "2090-12-31 23:59:59";
          item.gmtStartMs = "3818332800000";
          item.gmtEndMs = "3818419199000";
          if (item.imgUrl) item.imgUrl = "";
          if (item.videoUrl) item.videoUrl = "";
          modified = true;
        }
      }
    }
  }
  // 3. 淘宝开屏活动弹窗（Poplayer）
  else if (/^https:\/\/poplayer\.template\.alibaba\.com\/\w+\.json/i.test(url)) {
    if (obj.res && typeof obj.res === "object") {
      if (Array.isArray(obj.res.images) && obj.res.images.length > 0) {
        obj.res.images = [];
        modified = true;
      }
      if (Array.isArray(obj.res.videos) && obj.res.videos.length > 0) {
        obj.res.videos = [];
        modified = true;
      }
    }
    if (obj.enable) {
      obj.enable = false;
      modified = true;
    }
    if (obj.mainRes && typeof obj.mainRes === "object" && Array.isArray(obj.mainRes.images) && obj.mainRes.images.length > 0) {
      obj.mainRes.images = [];
      modified = true;
    }
  }

  if (modified) {
    $done({ body: JSON.stringify(obj) });
  } else {
    $done({});
  }
})();
