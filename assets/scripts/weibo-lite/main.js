// @module-id: weibo-lite
// @from-upstream: ccyykk666-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/ccyykk666/weibo_ad/ccyykk666_weibo_ad_filter.js
// @upstream-sha256: 90c0b015de52a8ed50877b38f2aa2f9daa6b6d29bb624194517de675a337d0ac
// @audited-at: 2026-12-14
// @local-patches: 包装为严格模式IIFE并加固$request/$response与非对象JSON兜底；接入clean_user_center与clean_vip_marks开关（未启用对应项时原样透传不重复序列化）；补充mblogtypename广告判定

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
    clean_user_center: readArg("clean_user_center", true),
    clean_vip_marks: readArg("clean_vip_marks", true),
  };

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch (_) {
    $done({});
    return;
  }

  if (!body || typeof body !== "object") {
    $done({});
    return;
  }

  let membershipCleaned = false;
  let touched = false;

  if (url.includes("/2/comments/build_comments")) {
    cleanCommentResponse(body);
    membershipCleaned = true;
    touched = true;
  } else if (
    url.includes("/2/statuses/friends/timeline") ||
    url.includes("/2/statuses/unread_hot_timeline") ||
    url.includes("/2/statuses/container_timeline_hot") ||
    url.includes("/2/statuses/container_timeline_topic")
  ) {
    cleanTimeline(body);
    touched = true;
  } else if (url.includes("/2/statuses/container_detail")) {
    cleanContainerDetail(body);
    touched = true;
  } else if (url.includes("/2/cardlist")) {
    cleanCardList(body);
    touched = true;
  } else if (hasPortalAction(url, "user_center")) {
    if (options.clean_user_center) {
      cleanUserCenter(body);
      touched = true;
    }
  }

  if (!membershipCleaned && options.clean_vip_marks) {
    cleanMembershipMarks(body);
    touched = true;
  }

  if (!touched) {
    $done({});
    return;
  }

  $done({ body: JSON.stringify(body) });

  function hasPortalAction(requestUrl, action) {
    return new RegExp("[?&]a=" + action + "(?:&|$)").test(requestUrl);
  }

  function isAdStatus(status) {
    if (!status || typeof status !== "object") return false;
    if (status.ad_marked === true) return true;
    if (status.mblogtypename === "广告" || status.mblogtypename === "热推") return true;
    if (status.is_ad === 1 || status.is_ad === true || status.is_ad_card === 1) return true;
    return false;
  }

  function cleanCommentResponse(root) {
    walk(root, function (node) {
      if (Array.isArray(node.url_struct)) {
        node.url_struct = node.url_struct.filter(function (item) {
          const target = String((item && (item.ori_url || item.url || item.scheme)) || "");
          const log = String((item && item.actionlog && item.actionlog.ext) || "");
          return !target.includes("sinaweibo://searchall") && !log.includes("search_high_lights:");
        });
        if (node.url_struct.length === 0) delete node.url_struct;
      }

      if (typeof node.analysis_extra === "string" && node.analysis_extra.includes("search_high_lights:")) {
        node.analysis_extra = node.analysis_extra
          .split("|")
          .filter(function (part) {
            return !part.startsWith("search_high_lights:");
          })
          .join("|");
      }

      if (Object.prototype.hasOwnProperty.call(node, "ad_from_comment")) {
        node.ad_from_comment = true;
      }

      if (options.clean_vip_marks) {
        cleanMembershipNode(node);
      }
    });
  }

  function cleanTimeline(root) {
    delete root.advertises;
    delete root.ad;
    delete root.ad_version_2_weibo;

    if (Array.isArray(root.statuses)) {
      root.statuses = root.statuses.filter(function (status) {
        return !isAdStatus(status);
      });
    }

    if (Array.isArray(root.items)) {
      root.items = root.items.filter(function (item) {
        const status = item && (item.data || item.mblog);
        return !isAdStatus(status);
      });
    }
  }

  function cleanContainerDetail(root) {
    const items = root && root.pageHeader && root.pageHeader.data && root.pageHeader.data.items;
    if (Array.isArray(items)) {
      root.pageHeader.data.items = items.filter(function (item) {
        return !(item && item.data && item.data.itemid === "top_searching");
      });
    }
  }

  function cleanCardList(root) {
    if (!Array.isArray(root.cards)) return;
    root.cards = root.cards.filter(function (card) {
      if (card && isAdStatus(card.mblog)) return false;
      if (Array.isArray(card && card.card_group)) {
        card.card_group = card.card_group.filter(function (child) {
          return !(child && isAdStatus(child.mblog));
        });
        if (card.card_group.length === 0) return false;
      }
      return true;
    });
  }

  function cleanUserCenter(root) {
    const data = root && root.data;
    if (!data || !Array.isArray(data.cards)) return;

    const removeTypes = new Set([
      "personal_vip",
      "ic_profile_wallpaper",
      "personal_accessrecord",
      "personal_topic",
      "personal_wallpaper",
    ]);

    data.cards.forEach(function (card) {
      if (!Array.isArray(card && card.items)) return;
      card.items = card.items.filter(function (item) {
        return !(item && removeTypes.has(item.type));
      });
    });

    data.cards = data.cards.filter(function (card) {
      return Array.isArray(card && card.items) && card.items.length > 0;
    });
  }

  function cleanMembershipMarks(root) {
    walk(root, cleanMembershipNode);
  }

  function cleanMembershipNode(node) {
    const isUserObject =
      typeof node.screen_name === "string" ||
      Object.prototype.hasOwnProperty.call(node, "mbtype") ||
      Object.prototype.hasOwnProperty.call(node, "mbrank");

    if (!isUserObject) return;

    if (Array.isArray(node.icons)) {
      node.icons = node.icons.filter(function (icon) {
        return String((icon && icon.name) || "").toLowerCase() !== "vip";
      });
    }

    if (Object.prototype.hasOwnProperty.call(node, "mbtype")) node.mbtype = 0;
    if (Object.prototype.hasOwnProperty.call(node, "mbrank")) node.mbrank = 0;
    if (Object.prototype.hasOwnProperty.call(node, "svip")) node.svip = 0;
    if (Object.prototype.hasOwnProperty.call(node, "vvip")) node.vvip = 0;
  }

  function walk(value, visitor) {
    if (!value || typeof value !== "object") return;
    visitor(value);
    if (Array.isArray(value)) {
      value.forEach(function (item) {
        walk(item, visitor);
      });
    } else {
      Object.keys(value).forEach(function (key) {
        walk(value[key], visitor);
      });
    }
  }
})();
