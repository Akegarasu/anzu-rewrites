// @module-id: meituan
// @from-upstream: zenmofeishi-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/ZenmoFeiShi/MT/ZenmoFeiShi_MT.js
// @upstream-sha256: 9a48981f5d1cdac2d7c72c8f1164752ce712113eaf687aeeba2829e78c66308a
// @audited-at: 2026-12-15
// @local-patches: 包装为严格模式IIFE并接入clean_tabs/clean_search/clean_feed/hide_mine_tools/clean_miniapp五项[Argument]开关；修复mtqxHotRecommend在缺少segmentsV2时提前返回漏清aiSearchBubble的bug；融合sooyaaabo的mine_walletV3/mine_serviceV3隐藏选项（默认关闭）及美团/外卖小程序tabbar/all/query底栏净化（扩充白名单保留首页/神券/订单/我的并加存在性守卫）

(function () {
  "use strict";

  const url = typeof $request !== "undefined" && $request && $request.url ? $request.url : "";
  const body = typeof $response !== "undefined" && $response ? $response.body : null;

  if (!url || typeof body !== "string" || body.length === 0) {
    $done({});
    return;
  }

  let parsedArgs = null;
  if (typeof $argument === "object" && $argument !== null) {
    parsedArgs = $argument;
  } else if (typeof $argument === "string" && $argument.trim().startsWith("{")) {
    try {
      const argObj = JSON.parse($argument.trim());
      if (argObj && typeof argObj === "object") parsedArgs = argObj;
    } catch (_) {}
  }

  function readArg(key, fallback) {
    if (!parsedArgs || !Object.prototype.hasOwnProperty.call(parsedArgs, key)) return fallback;
    const v = parsedArgs[key];
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v === 1;
    if (typeof v === "string") {
      const s = v.trim().toLowerCase();
      if (s === "true" || s === "1") return true;
      if (s === "false" || s === "0") return false;
    }
    return fallback;
  }

  const options = {
    clean_tabs: readArg("clean_tabs", true),
    clean_search: readArg("clean_search", true),
    clean_feed: readArg("clean_feed", true),
    hide_mine_tools: readArg("hide_mine_tools", false),
    clean_miniapp: readArg("clean_miniapp", true),
  };

  function isObj(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  const HIDE_TABS = ["video", "xiaotuan"];
  const KEEP_TABS = ["homepage", "mine"];
  const FEED_SCENES = ["gwc_feed1_2265", "personalcenter_2154"];
  const SEARCH_HIDE = ["EntranceHotwordsV2Hotwords", "EntranceHotwordsV2ContentCard"];
  const MINIAPP_KEEP_TABS = new Set(["首页", "神券", "订单", "我的"]);

  function cleanIndexTab(obj) {
    if (!options.clean_tabs) return false;
    const res = obj && obj.data && obj.data.resource;
    if (!isObj(res) || !Array.isArray(res.tabArea)) return false;
    const names = res.tabArea.map((t) => (isObj(t) ? t.tabName : ""));
    if (!KEEP_TABS.every((n) => names.indexOf(n) >= 0)) return false;
    const kept = res.tabArea.filter((t) => !(isObj(t) && HIDE_TABS.indexOf(t.tabName) >= 0));
    if (kept.length === res.tabArea.length) return false;
    res.tabArea = kept;
    return true;
  }

  function cleanFeedScene(obj) {
    if (!options.clean_feed) return false;
    const m = url.match(/\/lycoris\/scene\/([A-Za-z0-9_]+)/);
    if (!m || FEED_SCENES.indexOf(m[1]) < 0) return false;
    if (!isObj(obj) || !Array.isArray(obj.data)) return false;
    obj.data = [];
    obj.bottom = true;
    if (!isObj(obj.ext)) obj.ext = {};
    obj.ext.forbidByExp = true;
    return true;
  }

  function cleanMineDisplay(obj) {
    if (!isObj(obj) || !Array.isArray(obj.children)) return false;
    const hideNames = [];
    if (options.clean_feed) hideNames.push("mine_cross_recommend");
    if (options.hide_mine_tools) hideNames.push("mine_walletV3", "mine_serviceV3");
    if (hideNames.length === 0) return false;
    const hideSet = new Set(hideNames);
    const kept = obj.children.filter((c) => !(isObj(c) && hideSet.has(c.name)));
    if (kept.length === obj.children.length) return false;
    obj.children = kept;
    return true;
  }

  function cleanDefaultWord(obj) {
    if (!options.clean_search) return false;
    const res = obj && obj.searchIntroduceResponse;
    if (!isObj(res)) return false;
    let changed = false;
    const dw = res.defaultWordRes;
    if (isObj(dw) && Array.isArray(dw.defaultWordItems) && dw.defaultWordItems.length > 0) {
      dw.defaultWordItems = [];
      changed = true;
    }
    if (Array.isArray(res.HotWordInfos) && res.HotWordInfos.length > 0) {
      res.HotWordInfos = [];
      changed = true;
    }
    return changed;
  }

  function cleanHotRecommend(obj) {
    if (!options.clean_search) return false;
    const d = obj && obj.data;
    if (!isObj(d)) return false;
    let changed = false;

    if (Array.isArray(d.segmentsV2)) {
      let segChanged = false;
      const kept = [];
      d.segmentsV2.forEach((s) => {
        if (!isObj(s) || !Array.isArray(s.hotwordSegments)) {
          kept.push(s);
          return;
        }
        const hs = s.hotwordSegments.filter((h) => !(isObj(h) && SEARCH_HIDE.indexOf(h.pageName) >= 0));
        if (hs.length === s.hotwordSegments.length) {
          kept.push(s);
          return;
        }
        segChanged = true;
        if (hs.length > 0) {
          s.hotwordSegments = hs;
          kept.push(s);
        }
      });
      if (segChanged) {
        d.segmentsV2 = kept;
        changed = true;
      }
    }

    const b = d.aiSearchBubble;
    if (isObj(b) && Array.isArray(b.bubbleTexts) && b.bubbleTexts.length > 0) {
      b.bubbleTexts = [];
      changed = true;
    }
    return changed;
  }

  function cleanAiSkill(obj) {
    if (!options.clean_search) return false;
    if (!isObj(obj) || typeof obj.data !== "string") return false;
    let d;
    try {
      d = JSON.parse(obj.data);
    } catch (_) {
      return false;
    }
    if (!isObj(d) || !isObj(d.skills) || Object.keys(d.skills).length === 0) return false;
    d.skills = {};
    obj.data = JSON.stringify(d);
    return true;
  }

  function clearArea(root, key) {
    const holders = [root, root && root.data];
    let changed = false;
    holders.forEach((h) => {
      if (!isObj(h)) return;
      [h.resourcesMap, h.resource].forEach((r) => {
        if (isObj(r) && Array.isArray(r[key]) && r[key].length > 0) {
          r[key] = [];
          changed = true;
        }
      });
    });
    return changed;
  }

  function cleanMiniappTabbar(obj) {
    if (!options.clean_miniapp || !options.clean_tabs) return false;
    if (!isObj(obj) || !Array.isArray(obj.data)) return false;
    const names = obj.data.map((i) => (isObj(i) ? i.name : ""));
    if (!names.includes("首页") || !names.includes("我的")) return false;
    const kept = obj.data.filter((i) => isObj(i) && MINIAPP_KEEP_TABS.has(i.name));
    if (kept.length === obj.data.length) return false;
    obj.data = kept;
    return true;
  }

  let obj;
  try {
    obj = JSON.parse(body);
  } catch (_) {
    $done({});
    return;
  }

  if (!isObj(obj)) {
    $done({});
    return;
  }

  let changed = false;
  try {
    if (/\/aggroup\/indexTab/i.test(url)) {
      changed = cleanIndexTab(obj);
    } else if (/\/lycoris\/scene\//i.test(url)) {
      changed = cleanFeedScene(obj);
    } else if (/\/usercenter\/display/i.test(url)) {
      changed = cleanMineDisplay(obj);
    } else if (/\/searchpage\/defaultword/i.test(url)) {
      changed = cleanDefaultWord(obj);
    } else if (/\/searchpage\/hotword\/city\/divide\/hotrecommend\//i.test(url)) {
      changed = cleanHotRecommend(obj);
    } else if (/\/assistant\/getAppClientHornConfig/i.test(url)) {
      changed = cleanAiSkill(obj);
    } else if (/\/mop\/entry\/shoppingCartEntry/i.test(url)) {
      changed = options.clean_feed ? clearArea(obj, "topBannerArea") : false;
    } else if (/\/entryModule\/startupPicture/i.test(url)) {
      changed = clearArea(obj, "startupPicArea");
    } else if (/\/api\/miniprogram\/tabbar\/all\/query/i.test(url)) {
      changed = cleanMiniappTabbar(obj);
    }
  } catch (_) {
    changed = false;
  }

  if (changed) {
    $done({ body: JSON.stringify(obj) });
  } else {
    $done({});
  }
})();
