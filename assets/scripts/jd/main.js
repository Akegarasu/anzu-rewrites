// @module-id: jd
// @from-upstream: ccyykk666-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/ccyykk666/Jingdong_remove_ads/ccyykk666_Jingdong_remove_ads.js
// @upstream-sha256: f6531b0628c8b1e24b645f0b29c66db59dff6c1415ebd48bd404c3a7be1f9005
// @audited-at: 2026-12-13
// @local-patches: 整合 RuCu6 订单页 virtualServiceCenter 精选特惠清理、zirawell 底栏精简（readCustomSurfaceList 含空结果保护）与 xview2Config 弹窗清理（消除同 URL 两条重写冲突）；移除 Clash 响应阶段不可用的 $request.body 依赖，改为 URL 查询参数、x-referer-page 与 adIds 综合判定并将消息页推荐纳入 order_ads 开关；改用严格模式 IIFE，无修改或异常时原样透传；接入 5 项 [Argument] 开关

(function () {
  "use strict";

  const url = typeof $request !== "undefined" && $request && $request.url ? $request.url : "";
  const rawBody = typeof $response !== "undefined" && $response ? $response.body : null;

  if (!url || typeof rawBody !== "string" || rawBody.length === 0) {
    $done({});
    return;
  }

  const m = url.match(/[?&]functionId=([^&#]*)/i);
  let functionId = m ? m[1] : "";
  if (functionId) {
    try {
      functionId = decodeURIComponent(functionId);
    } catch (_) {}
  }
  if (!functionId) {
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
    home_clean: readArg("home_clean", true),
    clean_bottom_tabs: readArg("clean_bottom_tabs", true),
    order_ads: readArg("order_ads", true),
    profile_clean: readArg("profile_clean", true),
    product_clean: readArg("product_clean", true),
  };

  let obj;
  try {
    obj = JSON.parse(rawBody);
  } catch (err) {
    $done({});
    return;
  }

  if (!obj || typeof obj !== "object") {
    $done({});
    return;
  }

  let modified = false;

  const clearRecommendResponse = (target) => {
    if (Array.isArray(target.wareInfoList) && target.wareInfoList.length > 0) {
      target.wareInfoList = [];
      modified = true;
    }
    if (Array.isArray(target.tabs) && target.tabs.length > 0) {
      target.tabs = [];
      modified = true;
    }
    if (target.tabTnInfo && typeof target.tabTnInfo === "object" && Object.keys(target.tabTnInfo).length > 0) {
      target.tabTnInfo = {};
      modified = true;
    }
    if (Object.prototype.hasOwnProperty.call(target, "adIds") && target.adIds !== "") {
      target.adIds = "";
      modified = true;
    }
    if (Object.prototype.hasOwnProperty.call(target, "title")) {
      delete target.title;
      modified = true;
    }
    if (Object.prototype.hasOwnProperty.call(target, "dmTitle")) {
      delete target.dmTitle;
      modified = true;
    }
  };

  // 1. 物流与派送页
  if (options.order_ads && (functionId === "deliverLayer" || functionId === "orderTrackBusiness")) {
    if (obj.bannerInfo) {
      delete obj.bannerInfo;
      modified = true;
    }
    if (
      functionId === "orderTrackBusiness" &&
      obj.others &&
      Object.prototype.hasOwnProperty.call(obj.others, "showRecommendation") &&
      obj.others.showRecommendation !== false
    ) {
      obj.others.showRecommendation = false;
      modified = true;
    }
    if (Array.isArray(obj.floors) && obj.floors.length > 0) {
      const dropIds = new Set(["banner", "jdDeliveryBanner", "noticeFloorTrack", "orderTrackWidget"]);
      const kept = obj.floors.filter((floor) => !(floor && dropIds.has(floor.mId)));
      if (kept.length !== obj.floors.length) {
        obj.floors = kept;
        modified = true;
      }
      for (const floor of obj.floors) {
        if (floor && floor.mId === "orderTrackList" && floor.data && floor.data.allPackages) {
          delete floor.data.allPackages;
          modified = true;
        }
      }
    }
  }
  // 2. 订单详情页（合并 ccyykk666 与 RuCu6 精选特惠清理）
  else if (options.order_ads && functionId === "myOrderInfo") {
    const dropIds = new Set([
      "async_circleTopicFloor",
      "async_takeoutCrossFloor",
      "async_taro_contentGrassUpFloor",
      "bannerFloor",
      "bpDynamicFloor",
      "plusFloor",
    ]);
    const cleanOrderFloors = (floors) => {
      if (!Array.isArray(floors)) return floors;
      const newFloors = [];
      for (const floor of floors) {
        if (floor && dropIds.has(floor.mId)) {
          modified = true;
          continue;
        }
        if (floor && floor.mId === "virtualServiceCenter" && Array.isArray(floor.data && floor.data.virtualServiceCenters)) {
          for (const item of floor.data.virtualServiceCenters) {
            if (Array.isArray(item && item.serviceList)) {
              const keptCards = item.serviceList.filter((card) => !(card && card.serviceTitle === "精选特惠"));
              if (keptCards.length !== item.serviceList.length) {
                item.serviceList = keptCards;
                modified = true;
              }
            }
          }
        }
        if (floor && floor.mId === "customerServiceFloor" && floor.data && floor.data.moreText) {
          if (floor.data.moreIcon) {
            delete floor.data.moreIcon;
            modified = true;
          }
          if (floor.data.moreIcon_dark) {
            delete floor.data.moreIcon_dark;
            modified = true;
          }
          if (floor.data.moreText !== " ") {
            floor.data.moreText = " ";
            modified = true;
          }
        }
        newFloors.push(floor);
      }
      return newFloors;
    };

    if (Array.isArray(obj.floors)) obj.floors = cleanOrderFloors(obj.floors);
    if (obj.data && Array.isArray(obj.data.floors)) obj.data.floors = cleanOrderFloors(obj.data.floors);
    if (obj.data && obj.data.ctx) {
      for (const k of ["lotteryMap", "adBannerInfo", "orderDetailGuide"]) {
        if (Object.prototype.hasOwnProperty.call(obj.data.ctx, k)) {
          delete obj.data.ctx[k];
          modified = true;
        }
      }
    }
  }
  // 3. 订单异步楼层详情
  else if (options.order_ads && functionId === "queryFloorDetailInfo") {
    const dropIds = new Set([
      "async_circleTopicFloor",
      "async_recommendFloor",
      "async_takeoutCrossFloor",
      "async_taro_contentGrassUpFloor",
      "bpDynamicFloor",
      "plusFloor",
    ]);
    const filterFloors = (arr) => arr.filter((floor) => !(floor && dropIds.has(floor.mId)));
    if (Array.isArray(obj.floors)) {
      const kept = filterFloors(obj.floors);
      if (kept.length !== obj.floors.length) {
        obj.floors = kept;
        modified = true;
      }
    }
    if (obj.data && Array.isArray(obj.data.floors)) {
      const kept = filterFloors(obj.data.floors);
      if (kept.length !== obj.data.floors.length) {
        obj.data.floors = kept;
        modified = true;
      }
    }
  }
  // 4. 订单列表页（去动效、保险提示、评价诱导与挽留文案）
  else if (options.order_ads && functionId === "newUserAllOrderList") {
    if (Array.isArray(obj.listNavigationTabList)) {
      for (const tab of obj.listNavigationTabList) {
        if (!tab || typeof tab !== "object") continue;
        if (String(tab.tabId) === "2") {
          tab.tabIconUrl = "";
          tab.tabIconDarkUrl = "";
          tab.tabIconWidth = 0;
          tab.tabIconHeight = 0;
          tab.deliveryLottieMap = {};
          tab.deliveryLottieUrl = "";
          tab.iosDeliveryLottieUrl = "";
          tab.showDeliveryClose = false;
          modified = true;
        } else if (String(tab.tabId) === "3") {
          tab.tabIconUrl = "";
          tab.tabIconDarkUrl = "";
          tab.tabIconWidth = 0;
          tab.tabIconHeight = 0;
          tab.carouselIconList = [];
          tab.carouselIconDarkList = [];
          tab.carouselNum = 0;
          modified = true;
        }
      }
    }
    if (Array.isArray(obj.orderList)) {
      for (const order of obj.orderList) {
        if (!order || typeof order !== "object") continue;
        const guide = order.operateGuideFloor;
        if (
          guide &&
          (guide.clickPoint === "OrderList_InsuranceTip" ||
            guide.exPoint === "OrderList_InsuranceTipExpo" ||
            guide.clickPoint === "OrderList_QuickEvaluate" ||
            guide.exPoint === "OrderList_QuickEvaluateExpo")
        ) {
          delete order.operateGuideFloor;
          modified = true;
        }
        if (Array.isArray(order.buttons)) {
          for (const button of order.buttons) {
            if (
              button &&
              button.btnEvent &&
              button.btnEvent.clickPoint === "OrderList_CommentsShare" &&
              button.businessMap &&
              Object.prototype.hasOwnProperty.call(button.businessMap, "cancelDetainText")
            ) {
              delete button.businessMap.cancelDetainText;
              modified = true;
            }
          }
        }
      }
    }
  }
  // 5. 我的页面
  else if (options.profile_clean && functionId === "personinfoBusiness") {
    const removeFloorIds = new Set([
      "bigSaleFloor",
      "buyOften",
      "marketTNFloor",
      "newAttentionCard",
      "newBigSaleFloor",
      "newCardFloor",
      "newStyleAttentionCard",
      "newsFloor",
      "noticeFloor",
      "recommendfloor",
      "simpleCardFloor",
    ]);
    const cleanFloors = (floors) => {
      if (!Array.isArray(floors)) return floors;
      const newFloors = [];
      for (const floor of floors) {
        if (floor && removeFloorIds.has(floor.mId)) {
          modified = true;
          continue;
        }
        if (floor && floor.mId === "marketTNFloorNew") {
          const tnData = floor.data && floor.data.tnData;
          if (tnData && (Array.isArray(tnData.nodes) || Array.isArray(tnData.cardListStatic))) {
            modified = true;
            continue;
          }
          if (tnData) {
            if (tnData.concisePlusInfo) {
              delete tnData.concisePlusInfo;
              modified = true;
            }
            if (tnData.newsInfo) {
              delete tnData.newsInfo;
              modified = true;
            }
            if (tnData.commentRemindInfo && Array.isArray(tnData.commentRemindInfo.infos) && tnData.commentRemindInfo.infos.length > 0) {
              tnData.commentRemindInfo.infos = [];
              modified = true;
            }
          }
        } else if (floor && floor.mId === "basefloorinfo" && floor.data) {
          for (const k of ["commonPopup", "commonPopup_dynamic", "floatLayer"]) {
            if (Object.prototype.hasOwnProperty.call(floor.data, k)) {
              delete floor.data[k];
              modified = true;
            }
          }
          if (Array.isArray(floor.data.commonTips) && floor.data.commonTips.length > 0) {
            floor.data.commonTips = [];
            modified = true;
          }
          if (Array.isArray(floor.data.commonWindows) && floor.data.commonWindows.length > 0) {
            floor.data.commonWindows = [];
            modified = true;
          }
        } else if (floor && floor.mId === "orderIdFloor") {
          if (floor.data && floor.data.commentRemindInfo && Array.isArray(floor.data.commentRemindInfo.infos) && floor.data.commentRemindInfo.infos.length > 0) {
            floor.data.commentRemindInfo.infos = [];
            modified = true;
          }
        } else if (floor && floor.mId === "userinfo" && floor.data && floor.data.newPlusBlackCard) {
          delete floor.data.newPlusBlackCard;
          modified = true;
        }
        newFloors.push(floor);
      }
      return newFloors;
    };

    if (Array.isArray(obj.floors)) obj.floors = cleanFloors(obj.floors);
    if (obj.others && Array.isArray(obj.others.floors)) obj.others.floors = cleanFloors(obj.others.floors);
  }
  // 6. 我的设置页（去除常用工具推广与红点）
  else if (options.profile_clean && functionId === "myjdSetBusiness") {
    if (Array.isArray(obj.floors)) {
      const kept = obj.floors.filter((floor) => {
        const nodes = floor && floor.data && floor.data.nodes;
        return (
          !(floor && floor.refId === "TN_settingsToolFloors") &&
          !(Array.isArray(nodes) && nodes.some((node) => node && node.functionId === "changyonggongju"))
        );
      });
      if (kept.length !== obj.floors.length) {
        obj.floors = kept;
        modified = true;
      }
      for (const floor of obj.floors) {
        const templateId = String((floor && floor.tnConfig && floor.tnConfig.templateId) || "");
        if (!templateId.includes("jdmine_setting_menu")) continue;
        for (const node of (floor.data && floor.data.nodes) || []) {
          if (!node || node.functionId === "i18n") continue;
          if (node.subtitle && typeof node.subtitle === "object" && node.subtitle.value !== "") {
            node.subtitle.value = "";
            modified = true;
          }
          if (Object.prototype.hasOwnProperty.call(node, "showRedDot") && node.showRedDot !== 0) {
            node.showRedDot = 0;
            modified = true;
          }
          if (Object.prototype.hasOwnProperty.call(node, "redDotType") && node.redDotType !== 0) {
            node.redDotType = 0;
            modified = true;
          }
        }
      }
    }
  }
  // 7. 首页框架
  else if (options.home_clean && functionId === "welcomeHome") {
    const removeTypes = new Set([
      "bottomXview",
      "dynamicIcon",
      "float",
      "hybrid",
      "photoCeiling",
      "ruleFloat",
      "searchIcon",
      "tabBarAtmosphere",
      "topRotate",
    ]);
    if (Array.isArray(obj.floorList) && obj.floorList.length > 0) {
      const kept = obj.floorList.filter((floor) => !(floor && removeTypes.has(floor.type)));
      if (kept.length !== obj.floorList.length) {
        obj.floorList = kept;
        modified = true;
      }
    }
    if (Array.isArray(obj.webViewFloorList) && obj.webViewFloorList.length > 0) {
      obj.webViewFloorList = [];
      modified = true;
    }
    if (Object.prototype.hasOwnProperty.call(obj, "promotionTabs")) {
      delete obj.promotionTabs;
      modified = true;
    }
    const topTabs = obj.multipleTabs && obj.multipleTabs.content && obj.multipleTabs.content.data;
    if (Array.isArray(topTabs)) {
      const deliveryTab = topTabs.find((tab) => Number(tab && tab.id) === 495057);
      if (deliveryTab) {
        deliveryTab.labelNormal = "";
        deliveryTab.labelDark = "";
        deliveryTab.labelDeep = "";
        deliveryTab.keepLabel = 0;
        deliveryTab.labelWidth = 40;
        modified = true;
      }
      const keptTabs = topTabs.filter((tab) => Number(tab && tab.id) !== 482858 && Number(tab && tab.tabType) !== 3);
      if (keptTabs.length !== topTabs.length) {
        obj.multipleTabs.content.data = keptTabs;
        modified = true;
      }
    }
  }
  // 8. 首页点击推荐插播广告
  else if (options.home_clean && functionId === "clickRecommend") {
    if (Array.isArray(obj.data) && obj.data.length > 0) {
      const kept = obj.data.filter((item) => !(item && item.insertBizData && item.tnTemplate));
      if (kept.length !== obj.data.length) {
        obj.data = kept;
        modified = true;
      }
    }
  }
  // 9. 底部导航栏精简（仅保留首页/消息/购物车/我的，含空过滤保护）
  else if (options.clean_bottom_tabs && functionId === "readCustomSurfaceList") {
    const keepIds = new Set(["index", "messagenew", "cart", "home"]);
    const modeMap = obj.result && obj.result.modeMap;
    if (modeMap && typeof modeMap === "object") {
      for (const mode of ["dark", "normal"]) {
        const nav = modeMap[mode] && modeMap[mode].navigationAll;
        if (Array.isArray(nav) && nav.length > 0) {
          const kept = nav.filter((item) => item && keepIds.has(item.functionId));
          if (kept.length > 0 && kept.length < nav.length) {
            modeMap[mode].navigationAll = kept;
            modified = true;
          }
        }
      }
    }
  }
  // 10. 首页与我的页 XView2 活动弹窗配置
  else if (functionId === "xview2Config") {
    const targets = obj.data && obj.data.targets;
    if (Array.isArray(targets)) {
      for (const target of targets) {
        if (!target || !Array.isArray(target.layers) || target.layers.length === 0) continue;
        const tid = Number(target.targetId);
        if ((options.home_clean && tid === 34) || (options.profile_clean && (tid === 90 || tid === 141))) {
          target.layers = [];
          modified = true;
        }
      }
    }
  }
  // 11. 商品详情页（去直播浮窗、悬浮 AI 助手、AIGC 与促销楼层）
  else if (options.product_clean && functionId === "wareBusiness") {
    const data = obj.commonBaseInfo && obj.commonBaseInfo.data;
    if (data && typeof data === "object") {
      for (const k of ["liveInfo", "floatingAssistant", "aigcFloorId", "aigcBizInfo"]) {
        if (Object.prototype.hasOwnProperty.call(data, k)) {
          delete data[k];
          modified = true;
        }
      }
      if (data.asynContext && Object.prototype.hasOwnProperty.call(data.asynContext, "avoidLive") && data.asynContext.avoidLive !== true) {
        data.asynContext.avoidLive = true;
        modified = true;
      }
      for (const k of ["aigcFlag", "aigcFlagV2"]) {
        if (Object.prototype.hasOwnProperty.call(data, k) && data[k] !== false) {
          data[k] = false;
          modified = true;
        }
      }
      if (data.daJiaPing && Array.isArray(data.daJiaPing.floorQoList)) {
        for (const item of data.daJiaPing.floorQoList) {
          if (item && Object.prototype.hasOwnProperty.call(item, "aiOverview") && item.aiOverview !== "0") {
            item.aiOverview = "0";
            modified = true;
          }
        }
      }
    }
    if (
      obj.shareData &&
      obj.shareData.statusInfo &&
      Object.prototype.hasOwnProperty.call(obj.shareData.statusInfo, "livewindow") &&
      obj.shareData.statusInfo.livewindow !== false
    ) {
      obj.shareData.statusInfo.livewindow = false;
      modified = true;
    }
    if (Array.isArray(obj.floors) && obj.floors.length > 0) {
      const removeFloorIds = new Set([
        "ActivityFloor",
        "bpGiveGifts",
        "bpGjhs2",
        "bpdarenping14",
        "bpyxlc14",
        "cardBenefitLx",
        "preferenceMore",
      ]);
      const kept = obj.floors.filter((floor) => !(floor && removeFloorIds.has(floor.mId)));
      if (kept.length !== obj.floors.length) {
        obj.floors = kept;
        modified = true;
      }
    }
  }
  // 12. 商品评价页（去 AI 评价总结）
  else if (options.product_clean && functionId === "queryEvaluateFloors") {
    const result = obj.result;
    if (result && typeof result === "object") {
      for (const section of Object.values(result)) {
        if (!section || typeof section !== "object") continue;
        if (Object.prototype.hasOwnProperty.call(section, "AIcomment") && section.AIcomment !== "0") {
          section.AIcomment = "0";
          modified = true;
        }
        if (section.aiCommentInfo) {
          delete section.aiCommentInfo;
          modified = true;
        }
        if (section.commentIconInfo) {
          if (section.commentIconInfo.aiTitleIcon) {
            delete section.commentIconInfo.aiTitleIcon;
            modified = true;
          }
          if (section.commentIconInfo.darkAiTitleIcon) {
            delete section.commentIconInfo.darkAiTitleIcon;
            modified = true;
          }
        }
        for (const listName of ["semanticTagList", "tagStatisticsinfoList"]) {
          if (Array.isArray(section[listName])) {
            for (const item of section[listName]) {
              if (item && item.aiCommentInfo) {
                delete item.aiCommentInfo;
                modified = true;
              }
            }
          }
        }
      }
    }
  }
  // 13. 智能上下文 uniformRecommend（仅清空订单、物流与消息页推荐，不误伤正常推荐流）
  // Clash 在 http-response 阶段不暴露请求体，使用 URL 查询参数、x-referer-page 请求头与响应体 adIds 综合判定
  else if (options.order_ads && functionId === "uniformRecommend") {
    let decodedUrl = url;
    try {
      decodedUrl = decodeURIComponent(url);
    } catch (_) {}
    const urlContext = `${url}\n${decodedUrl}`;
    const headers = $request.headers || {};
    const refererKey = Object.keys(headers).find((name) => name.toLowerCase() === "x-referer-page");
    const requestRefererPage = refererKey ? String(headers[refererKey] || "") : "";
    const adIds = String(obj.adIds || "");
    const isOrderRecommend =
      urlContext.includes("JDOrderTest_p_detail") ||
      urlContext.includes("JDOrderTest_p_orderlist") ||
      requestRefererPage.includes("JDOrderDetail") ||
      requestRefererPage.includes("JDOrderList") ||
      adIds === "2338" ||
      adIds === "4262";
    const isLogisticsRecommend =
      requestRefererPage === "JDOrderTrackBigMapViewController" ||
      (/"source"\s*:\s*4\s*[,}]/.test(urlContext) && urlContext.includes('"dlvAddr"'));
    const isMessageRecommend =
      urlContext.includes("NavigationBar_DeployButton") ||
      urlContext.includes('"source":101') ||
      adIds === "50840";

    if (isOrderRecommend || isLogisticsRecommend || isMessageRecommend) {
      clearRecommendResponse(obj);
    }
  }

  if (modified) {
    $done({ body: JSON.stringify(obj) });
  } else {
    $done({});
  }
})();
