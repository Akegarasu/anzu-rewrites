// @module-id: pinduoduo
// @from-upstream: rucu6-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/rucu6/pinduoduo/rucu6_pinduoduo.js
// @upstream-sha256: 817d4582c77a063e5716866d19aedc4944170996eb8a7ff3bf5392bfe9053dbb
// @audited-at: 2026-12-13
// @local-patches: 整合 ZenmoFeiShi 底栏 pageOf(link) 去 query 精准匹配、Kelee 顶部频道图标清理与取件页本地 __NEXT_DATA__/GIF 裁剪（彻底剔除 Kelee 第三方远程 JS bundle 替换）；修复空包体未 return 导致重复 $done；__NEXT_DATA__ 序列化转义 < 与行分隔符并增加空过滤保护；放宽取件页 CSS 类名选择器与大小写 </head> 检测；全面接入 [Argument] 对象开关（clean_bottom_tabs/clean_home_ads/hide_home_icons/hide_home_top_tabs）

(function () {
  "use strict";

  const url = typeof $request !== "undefined" && $request && $request.url ? $request.url : "";
  const rawBody = typeof $response !== "undefined" && $response ? $response.body : null;

  if (!url || typeof rawBody !== "string" || rawBody.length === 0) {
    $done({});
    return;
  }

  let parsedArgs = null;
  if (typeof $argument === "object" && $argument !== null) {
    parsedArgs = $argument;
  } else if (typeof $argument === "string" && $argument.trim().startsWith("{")) {
    try {
      const obj = JSON.parse($argument.trim());
      if (obj && typeof obj === "object") parsedArgs = obj;
    } catch (_) {}
  }

  function readArg(key, fallback) {
    if (!parsedArgs || !Object.prototype.hasOwnProperty.call(parsedArgs, key)) return fallback;
    const v = parsedArgs[key];
    if (typeof v === "boolean") return v;
    if (typeof v === "string") {
      const s = v.trim().toLowerCase();
      if (s === "true" || s === "1") return true;
      if (s === "false" || s === "0") return false;
    }
    return fallback;
  }

  function pageOf(link) {
    return String(link || "").split("?")[0].split("#")[0];
  }

  function removeGifContainer(html) {
    const marker = "index_gif-container";
    let pos = html.indexOf(marker);
    while (pos !== -1) {
      const open = html.lastIndexOf("<div", pos);
      const tagClose = open !== -1 ? html.indexOf(">", open) : -1;
      if (open === -1 || tagClose === -1 || tagClose < pos) {
        pos = html.indexOf(marker, pos + marker.length);
        continue;
      }
      let i = open;
      let depth = 0;
      let end = -1;
      const openTagRe = /<div(?=[\s>/])/gi;
      const closeTagRe = /<\/div\s*>/gi;
      while (i < html.length) {
        openTagRe.lastIndex = i;
        closeTagRe.lastIndex = i;
        const openMatch = openTagRe.exec(html);
        const closeMatch = closeTagRe.exec(html);
        if (!closeMatch) break;
        if (openMatch && openMatch.index < closeMatch.index) {
          depth++;
          i = openMatch.index + openMatch[0].length;
        } else {
          depth--;
          i = closeMatch.index + closeMatch[0].length;
          if (depth === 0) {
            end = i;
            break;
          }
        }
      }
      if (end === -1) break;
      html = html.slice(0, open) + html.slice(end);
      pos = html.indexOf(marker, open);
    }
    return html;
  }

  function trimNextData(html) {
    const idNeedle = 'id="__NEXT_DATA__"';
    const idPos = html.indexOf(idNeedle);
    if (idPos === -1) return html;
    const tagStart = html.lastIndexOf("<script", idPos);
    if (tagStart === -1) return html;
    const contentStart = html.indexOf(">", tagStart);
    if (contentStart === -1) return html;
    const tagEnd = html.indexOf("</script>", contentStart);
    if (tagEnd === -1) return html;
    const jsonText = html.slice(contentStart + 1, tagEnd);
    try {
      const data = JSON.parse(jsonText);
      const serverData = data && data.props && data.props.pageProps && data.props.pageProps.serverData;
      if (Array.isArray(serverData)) {
        const filtered = serverData.filter(
          (item) => item && (item.key === "fastBindCMobilePreCheck" || item.key === "queryStationPackageInfo")
        );
        if (filtered.length > 0 && filtered.length < serverData.length) {
          data.props.pageProps.serverData = filtered;
          const safeJson = JSON.stringify(data)
            .replace(/</g, "\\u003c")
            .replace(/\u2028/g, "\\u2028")
            .replace(/\u2029/g, "\\u2029");
          return html.slice(0, contentStart + 1) + safeJson + html.slice(tagEnd);
        }
      }
    } catch (err) {
      return html;
    }
    return html;
  }

  function injectStyleBeforeHeadEnd(html, styleId, cssText) {
    if (html.indexOf(styleId) !== -1) return html;
    const styleBlock = `<style id="${styleId}">${cssText}</style></head>`;
    return html.replace(/<\/head>/i, styleBlock);
  }

  // 1. 首页框架（底栏、横幅/皮肤/热词、金刚区图标、顶部频道栏）
  if (/\/api\/alexa\/homepage\/hub(?:\/refresh)?(?:\?|$)/i.test(url)) {
    let obj;
    try {
      obj = JSON.parse(rawBody);
    } catch (err) {
      $done({});
      return;
    }

    const result = obj && obj.result;
    if (!result || typeof result !== "object") {
      $done({});
      return;
    }

    const cleanBottomTabs = readArg("clean_bottom_tabs", true);
    const cleanHomeAds = readArg("clean_home_ads", true);
    const hideHomeIcons = readArg("hide_home_icons", false);
    const hideHomeTopTabs = readArg("hide_home_top_tabs", false);
    let modified = false;

    if (cleanBottomTabs) {
      const keepPages = new Set(["index.html", "chat_list.html", "personal.html"]);
      const filterTabs = (arr) => {
        if (!Array.isArray(arr) || arr.length === 0) return null;
        const kept = arr.filter((t) => t && keepPages.has(pageOf(t.link)));
        if (kept.length > 0 && kept.length < arr.length) return kept;
        return null;
      };
      const nextTabs = filterTabs(result.bottom_tabs);
      if (nextTabs) {
        result.bottom_tabs = nextTabs;
        modified = true;
      }
      const nextBufferTabs = filterTabs(result.buffer_bottom_tabs);
      if (nextBufferTabs) {
        result.buffer_bottom_tabs = nextBufferTabs;
        modified = true;
      }
    }

    if (cleanHomeAds) {
      if (result.dy_module && typeof result.dy_module === "object" && Object.prototype.hasOwnProperty.call(result.dy_module, "irregular_banner_dy")) {
        delete result.dy_module.irregular_banner_dy;
        modified = true;
      }
      if (Object.prototype.hasOwnProperty.call(result, "search_bar_hot_query")) {
        delete result.search_bar_hot_query;
        modified = true;
      }
      if (Object.prototype.hasOwnProperty.call(result, "top_skin")) {
        delete result.top_skin;
        modified = true;
      }
      if (Array.isArray(result.module_order)) {
        const dropModules = new Set(["irregular_banner_dy", "irregular_banner", "ad_module", "timeline"]);
        const filteredOrder = result.module_order.filter((m) => !(m && dropModules.has(m.module_name)));
        if (filteredOrder.length !== result.module_order.length) {
          result.module_order = filteredOrder;
          modified = true;
        }
      }
      if (!hideHomeTopTabs && Array.isArray(result.all_top_opts)) {
        for (let i = 0; i < result.all_top_opts.length; i++) {
          const opt = result.all_top_opts[i];
          if (!opt || typeof opt !== "object") continue;
          for (const k of ["selected_image", "image", "height", "width"]) {
            if (Object.prototype.hasOwnProperty.call(opt, k)) {
              delete opt[k];
              modified = true;
            }
          }
        }
      }
    }

    if (hideHomeIcons) {
      if (Object.prototype.hasOwnProperty.call(result, "icon_set")) {
        delete result.icon_set;
        modified = true;
      }
      if (Array.isArray(result.module_order)) {
        const filteredOrder = result.module_order.filter((m) => !(m && m.module_name === "icon_set"));
        if (filteredOrder.length !== result.module_order.length) {
          result.module_order = filteredOrder;
          modified = true;
        }
      }
    }

    if (hideHomeTopTabs && Array.isArray(result.all_top_opts) && result.all_top_opts.length > 0) {
      result.all_top_opts = [];
      modified = true;
    }

    if (modified) {
      $done({ body: JSON.stringify(obj) });
    } else {
      $done({});
    }
    return;
  }

  // 2. 评价结果页（纯本地 CSS 隐藏推荐流并停止翻页加载）
  if (/^https:\/\/m\.pinduoduo\.net\/comment_result\.html/i.test(url)) {
    if (!/^\s*<!DOCTYPE\s+html>/i.test(rawBody) && !/<\/head>/i.test(rawBody)) {
      $done({});
      return;
    }
    let html = injectStyleBeforeHeadEnd(
      rawBody,
      "anzu-pdd-comment-clean",
      "#recommend-wrapper,#downloader-container{display:none!important;height:0!important;overflow:hidden!important;}"
    );
    if (html.indexOf('"has_more":true') !== -1) {
      html = html.replace(/"has_more":true/g, '"has_more":false');
    }
    if (html !== rawBody) {
      $done({ body: html });
    } else {
      $done({});
    }
    return;
  }

  // 3. 多多买菜扫码取件页（纯本地 CSS + DOM/JSON 裁剪，无任何外部脚本注入）
  if (/^https:\/\/m\.pinduoduo\.net\/mdkd\/package/i.test(url)) {
    if (!/^\s*<!DOCTYPE\s+html>/i.test(rawBody) && !/<\/head>/i.test(rawBody)) {
      $done({});
      return;
    }
    let html = removeGifContainer(rawBody);
    html = trimNextData(html);
    html = injectStyleBeforeHeadEnd(
      html,
      "anzu-pdd-pickup-clean",
      '#goods-list-big-container,[class*="index_goods-list-big-container"],.goods-list-container,[class*="index_gif-container"]{display:none!important;height:0!important;overflow:hidden!important;}'
    );
    if (html !== rawBody) {
      $done({ body: html });
    } else {
      $done({});
    }
    return;
  }

  $done({});
})();
