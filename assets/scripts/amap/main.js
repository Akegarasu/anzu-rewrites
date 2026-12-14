// @module-id: amap
// @from-upstream: rucu6-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/rucu6/amap/rucu6_amap.js
// @upstream-sha256: 90be0dca3a927df667c805470c31f75e2abd9a7d1c7903dd40e17ecb12c54004
// @audited-at: 2026-12-15
// @local-patches: 包装为严格模式IIFE并加固$request/$response与JSON解析兜底；统一大小写无关路由与按需重序列化；修复splash_screen仅处理creative[0]的遗漏；融合Kelee 2026 aocs/updatable/1内嵌JSON字段级净化（含custom_consultdata双兼容与5项开关完整接入，修复jq非JSON异常误删隐患）、poi/detail 8组平衡白名单同步裁剪（保留评价/图集/本店预订不断锚点）、nodefaasv3我的页、scene/recommend首页快捷入口与shadingWords（同步regions/modules白名单）、opc/tools/list、raise_list、af-search与middleLayer/sug（加存在守卫防清空）；融合ishowshu-new 2026 search/sp独立块净化与listResult（带PoiCardUniversal存在守卫）、poiMapModule去营销纹理与tradeUnionPortal酒店页白名单过滤

(function () {
  "use strict";

  const url = typeof $request !== "undefined" && $request && $request.url ? $request.url : "";
  const rawBody = typeof $response !== "undefined" && $response ? $response.body : null;

  if (!url || typeof rawBody !== "string" || rawBody.length === 0) {
    $done({});
    return;
  }

  const urlLower = url.toLowerCase();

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

  function isPlainObject(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function hasOwn(target, key) {
    return target !== null && typeof target === "object" && Object.prototype.hasOwnProperty.call(target, key);
  }

  function deleteKey(target, key) {
    if (isPlainObject(target) && hasOwn(target, key)) {
      delete target[key];
      return true;
    }
    return false;
  }

  function deleteKeys(target, keys) {
    if (!isPlainObject(target)) return false;
    let changed = false;
    for (let i = 0; i < keys.length; i++) {
      if (hasOwn(target, keys[i])) {
        delete target[keys[i]];
        changed = true;
      }
    }
    return changed;
  }

  function setField(target, key, value) {
    if (!isPlainObject(target)) return false;
    if (hasOwn(target, key) && target[key] === value) return false;
    target[key] = value;
    return true;
  }

  function clearArray(parent, key) {
    if (isPlainObject(parent) && Array.isArray(parent[key]) && parent[key].length > 0) {
      parent[key] = [];
      return true;
    }
    return false;
  }

  function clearToEmptyObject(parent, key) {
    if (!isPlainObject(parent) || !hasOwn(parent, key)) return false;
    const cur = parent[key];
    if (isPlainObject(cur) && Object.keys(cur).length === 0) return false;
    parent[key] = {};
    return true;
  }

  function filterArray(parent, key, predicate) {
    if (!isPlainObject(parent) || !Array.isArray(parent[key])) return false;
    const before = parent[key];
    const after = before.filter(predicate);
    if (after.length === before.length) return false;
    parent[key] = after;
    return true;
  }

  function patchNestedJson(container, key, mutator) {
    if (!isPlainObject(container) || !isPlainObject(container[key])) return false;
    const raw = container[key].value;
    if (typeof raw !== "string" || raw.length === 0) return false;
    let inner;
    try {
      inner = JSON.parse(raw);
    } catch (_) {
      return false;
    }
    if (!isPlainObject(inner)) return false;
    if (!mutator(inner)) return false;
    container[key].value = JSON.stringify(inner);
    return true;
  }

  const options = {
    clean_home_tools: readArg("clean_home_tools", true),
    clean_profile: readArg("clean_profile", true),
    clean_taxi: readArg("clean_taxi", true),
    clean_poi_detail: readArg("clean_poi_detail", true),
    clean_route_navi: readArg("clean_route_navi", true),
  };

  let obj;
  try {
    obj = JSON.parse(rawBody);
  } catch (_) {
    $done({});
    return;
  }

  if (!isPlainObject(obj)) {
    $done({});
    return;
  }

  // Kelee 2026 POI 详情页平衡白名单（保留地点本体/图集评价/介绍百科/专有数据/本店服务/到店指引/资质合规/本店预订）
  const KEEP_POI_MODULES = new Set([
    // 1. 骨架
    "baseInfo",
    "poiDetailCommonConfig",
    "navbarMore",
    "backToTop",
    "poiDetailBottomBar",
    "poiMapModule",
    "anchor",
    "reSortContentAndSimilar",
    "comprehensiveEditEntrance",
    "functionZone",
    "poiTipBar",
    "floatTelButton",
    "footer_tel_button",
    "footer_retain_button",
    // 2. 图集 / 评价 / UGC
    "attractGalleryInfo",
    "combineReviews",
    "evaluateVO",
    "reviews",
    "inviteReview",
    "seriousPublicExperience",
    "societyPublicExperience",
    "poiDetailRankUpCard",
    "travelGuideAndQa",
    "poiDetailAQModule",
    "AIStreetTips",
    "expertNote",
    "recommend_food",
    "shopNews",
    "mallNews",
    "shopBaseCase",
    // 3. 介绍与百科
    "wikiInfo",
    "wikiInfoBelow",
    "poiDetailNote",
    "poiDetailWikiAndLOI",
    // 4. 本地点专属数据
    "human_traffic",
    "floorGuideGbf",
    "houseEvaluationInfo",
    "residentialOwnersVO",
    "realtorRealStep",
    "houseOfficeInfo",
    "houseOfficeService",
    "houseOfficeBrandIntroduction",
    "houseOfficeNotice",
    "newHouseDetailInfo",
    "house_apart_info",
    "scenic_mustplay",
    "hotelGraphicDetail",
    "homestayGraphicDetail",
    "hotelFacilities",
    "hotelMustRead",
    "shoppingMallEvent",
    // 5. 本店服务与经营内容
    "enhanceIMQuestions",
    "enhanceCustomerServicePoiModule",
    "aiAgentFooterBar",
    "imBottomGuide",
    "enhanceCustomerServiceFixedBottom",
    "shopBasePerson",
    "shopServiceBffvo",
    "service_process",
    "shopCourseList",
    "poiDetailJobList",
    "jobRec",
    "shop_vip_card",
    "shopStdActivity",
    "privateSphereChannel",
    "kaShopService",
    "ka_not_enter",
    "company1688Info",
    "thirdparty_info",
    "expressEntryCard",
    "poi_intercept",
    "aiAgentEntry",
    "commonAiAgent",
    "poiCardAiAgentEntryV2",
    // 6. 位置与指引
    "storeDirections",
    "shopFindWayGuide",
    // 7. 资质与合规
    "shopQualifications",
    "businessQualifications",
    "legal_document",
    "home_legal_document",
    "rec_legal_document",
    "business_scope",
    "governmentInformation",
    "official_account",
    "merchantSettlement",
    "shop_settlement",
    // 8. 本地点自有预订
    "scenic_ticket",
    "movieBookingShelf",
    "hotelRooms",
    "ktvBookingShelf",
    "venueBookingShelfModule",
    "reserveShelf",
    "DinnerBottomBar",
    "poiDetailAppointmentRegister",
  ]);

  const TAXI_KEEP_TOOLS = new Set([
    "dache_toolbox_GDIntercity",
    "dache_toolbox_hitch",
    "dache_toolbox_chauffeur",
    "dache_toolbox_quality",
    "dache_toolbox_charterCar",
  ]);

  let touched = false;

  if (urlLower.includes("/valueadded/alimama/splash_screen")) {
    // 1. 开屏广告（遍历全部 creative 置零时长与过期区间）
    if (Array.isArray(obj?.data?.ad)) {
      for (const item of obj.data.ad) {
        if (setField(item?.set?.setting, "display_time", 0)) touched = true;
        if (Array.isArray(item?.creative)) {
          for (const cr of item.creative) {
            if (isPlainObject(cr)) {
              if (setField(cr, "start_time", 3818332800)) touched = true; // 2090-12-31 00:00:00
              if (setField(cr, "end_time", 3818419199)) touched = true; // 2090-12-31 23:59:59
            }
          }
        }
      }
    }
  } else if (urlLower.includes("/shield/frogserver/aocs/updatable/")) {
    // 2. 全局云控配置（Kelee 2026 顶层删键 + 15 项内嵌 JSON 字段级净化 + custom_consultdata 双兼容 + RuCu6 纯推广键补充）
    if (isPlainObject(obj.data)) {
      const topDeleteKeys = [
        "adStatementConfig",
        "adCustomerRetainArchitecture",
        "adImEntryConfig",
        "adVenueConfig",
        "adPerfSwitch",
        "infoCpcReport",
        "hotsaleConfig",
        "marketing_resource_config",
        "coupon_risk_asac",
        "commonCouponSceneLog",
        "sug_coupon_opt",
        "giftEntryConfig",
        "splashscreen",
        "SplashScreenControl",
        "splashview_config",
        "feedback_banner",
        "TrainOrderBanner",
        "nearby_business_popup",
        "shortcut_popup_frequency",
        "tel_retention_popup",
        "hotel_activity",
        "hotel_privilege",
        "sportsActivityConfig",
        "activity_qingke_contry_control",
        "920bestwishes",
        "hotel_tipsicon",
        "sur_bar",
        "nearby_map_entry_guide",
        "comment_info",
        "small_biz_index",
        "small_biz_fun",
        "setpagesearch",
        // RuCu6 补充纯推广/测试提醒键（保留 footprint 与 map_weather_switch）
        "amapCoin",
        "operation_layer",
        "testflight_adiu",
        "tf_remind",
      ];
      if (deleteKeys(obj.data, topDeleteKeys)) touched = true;

      if (options.clean_home_tools) {
        if (
          deleteKeys(obj.data, [
            "homepage_resource_config",
            "home_message_guide",
            "home_business_position_config",
          ])
        ) {
          touched = true;
        }
      }
      if (options.clean_profile) {
        if (deleteKey(obj.data, "wallet")) touched = true;
      }
      if (options.clean_taxi) {
        if (deleteKeys(obj.data, ["taxi_activity", "free_ride", "TipsTaxiButton"])) touched = true;
      }
      if (options.clean_route_navi) {
        if (
          deleteKeys(obj.data, [
            "EndNaviC3AdCard",
            "Naviendpage_Searchwords",
            "route_banner",
            "routeresult_banner",
          ])
        ) {
          touched = true;
        }
      }

      // 兼容 custom_consultdata 顶层字段或 AOCS .value 内嵌 JSON 两种结构
      if (deleteKey(obj.data.custom_consultdata, "widget_guide")) touched = true;
      if (patchNestedJson(obj.data, "custom_consultdata", (o) => deleteKey(o, "widget_guide"))) touched = true;

      // 2.1 高德运动 banner
      if (patchNestedJson(obj.data, "sportsGroupConfig", (o) => deleteKey(o, "group_banner"))) touched = true;
      if (patchNestedJson(obj.data, "sportsRouteConfig", (o) => deleteKey(o, "group_banner"))) touched = true;

      // 2.2 搜索历史推荐榜单与附近热词
      if (
        patchNestedJson(obj.data, "his_input_tip", (o) => {
          let c = deleteKey(o, "channel_zhitiao");
          if (setField(o, "his_recommend_bangdan", 0)) c = true;
          if (!isPlainObject(o.nearby_hotword)) {
            o.nearby_hotword = { search_detail: 0 };
            c = true;
          } else if (setField(o.nearby_hotword, "search_detail", 0)) {
            c = true;
          }
          return c;
        })
      ) {
        touched = true;
      }

      // 2.3 引擎渲染广告位开关
      if (patchNestedJson(obj.data, "engine_render", (o) => deleteKeys(o, ["can_show_advert", "advert_note_num"]))) {
        touched = true;
      }

      // 2.4 导航结束与导航云控推广（受 clean_route_navi 控制）
      if (options.clean_route_navi) {
        if (patchNestedJson(obj.data, "navi_end", (o) => deleteKey(o, "operator_btns"))) touched = true;
        if (
          patchNestedJson(obj.data, "navi_cloud", (o) => {
            let c = deleteKeys(o, [
              "long_trip_service_coupon",
              "long_trip_service_coupon_enter",
              "long_trip_service_coupon_links",
              "QQMusicVipText",
              "QQMusicMembershipVoice",
              "ETCGuide",
              "etc_banner",
              "music_config",
              "music_sdk_recommend_title",
              "music_ai_guide_fatigue",
              "music_ai_next_login_rate",
              "music_source",
              "DownloadQQplayerSDK",
              "voicePlayground",
              "route_search_Starbucks",
              "Starbucksfinish",
              "H5guidelottie",
              "route_search_guide_lottie",
              "via_result_bottomtext",
              "planHomeGuideConfig",
              "energy_add_plate_list",
              "operation_consumer_bubble",
              "bubble_priority",
              "desk_card_commute",
              "consumeAfterPopup_days",
              "Rescue_popup_service",
              "smart_drive_tips",
              "city_drive_tips",
              "BackCar",
              "customized_navigation",
              "TabRecommend",
              "newTabRecommendSwitch",
              "tab_recommend_filter",
              "tab_recommend_switch_third_schema",
              "dropby_scroll",
              "gas_path_bubble",
              "carowner",
              "operation_chat_add_group",
              "noInternetCardSwitch",
            ]);
            if (setField(o, "end_auto_foot_explore", 0)) c = true;
            if (setField(o, "ExtremelyRecommendCount", 0)) c = true;
            return c;
          })
        ) {
          touched = true;
        }
      }

      // 2.5 POI 详情页货架与文件夹配置（受 clean_poi_detail 控制）
      if (options.clean_poi_detail) {
        if (
          patchNestedJson(obj.data, "detail_config", (o) => {
            let c = deleteKey(o, "shelf_coupon_refresh");
            if (setField(o, "isGoodsShelfPerfV2", 0)) c = true;
            if (setField(o, "NearbySearchOptimization", 0)) c = true;
            if (!isPlainObject(o.poiDetailScreenCacheConfig)) {
              o.poiDetailScreenCacheConfig = { secondScreenAnchorModule: "" };
              c = true;
            } else if (setField(o.poiDetailScreenCacheConfig, "secondScreenAnchorModule", "")) {
              c = true;
            }
            if (!isPlainObject(o.poiDetailScreenCacheOtherConfig)) {
              o.poiDetailScreenCacheOtherConfig = { secondScreenAnchorModule: "" };
              c = true;
            } else if (setField(o.poiDetailScreenCacheOtherConfig, "secondScreenAnchorModule", "")) {
              c = true;
            }
            return c;
          })
        ) {
          touched = true;
        }

        const keepShelf = new Set([
          "enhanceIMQuestions",
          "platformCustomerCommonModule",
          "platformCustomerComplianceInfo",
          "evaluateVO",
        ]);
        if (
          patchNestedJson(obj.data, "poi_folder_modules", (o) => {
            let c = false;
            if (filterArray(o, "folder_modules", (k) => keepShelf.has(k))) c = true;
            if (filterArray(o, "newFolderModules", (k) => keepShelf.has(k))) c = true;
            return c;
          })
        ) {
          touched = true;
        }
      }

      // 2.6 基础地图开屏、抽奖、弹窗与引导
      if (
        patchNestedJson(obj.data, "amap_basemap_config", (o) => {
          let c = deleteKeys(o, [
            "splash",
            "ai_splash",
            "ipSquare_window_video_config",
            "usercenter_lottery_switch",
            "coins_lottery",
            "coins_wish",
            "newYearLotteryTips",
            "mileage_coin_scene",
            "licheng_coin_mine_entry",
            "member_grabbing",
            "vip_checkout_welfare_dialog_config",
            "task_poi_card_coupon_switch",
            "jay_act",
            "pointExchangeCenter",
            "pointExchangeGoCommentUrl",
            "batchCheckIn",
            "batchCheckIn_new",
            "fireworks",
            "fireworkFeatureCodes",
            "setFireworksNightMode",
            "fireworks_click_change_night",
            "2024greetingTofireworks",
            "greeting_widget_switch",
            "newYearSystemScreenRecordListenSwitch",
            "ugcActivityH5",
            "study_create_url",
            "asset_space_pilot",
            "ipSquare_goods_tab_desc",
            "vip_member_config",
            "recently_activity",
            "business_position",
            "carLogos",
            "voiceLogos",
            "increase_product_name_account",
            "invite_poi_share_pic",
            "block_increase_product_detail_share_button",
            "suit_set_popup",
            "pop_selection",
            "ipsqure_free_pop_hours",
            "arLayerDialogConfig",
            "geochoBackConfirmDialogConfig",
            "followGuidePopupConfig",
            "growth_bubble_guide_config",
            "bottom_login_guide_config",
            "frequent_location_login_guide_config",
            "login_guide_show_rules",
            "show_landmark_exploration_card",
            "reachFrequency",
            "reachTaskFrequency",
            "msgbox_show_popwindow",
            "full_screen_guide_video_config",
            "ai_guideo_video_map",
            "feature_guide_switch",
            "geoechoGuideLottieConfig",
            "level_page_slide",
            "level_page_tips",
            "garage_top_button",
            "ThemeSquareSwiperCanJumpUrlList",
          ]);
          if (options.clean_home_tools) {
            if (
              deleteKeys(o, [
                "mainIcon",
                "mainBubble",
                "blueBar",
                "presetWord",
                "homepage_tabguide",
                "desk_card_footprint_check_in",
                "desk_card_searchtool",
                "aiqs_pull_up_guide",
                "new_aiqs_pull_up_guide",
              ])
            ) {
              c = true;
            }
          }
          return c;
        })
      ) {
        touched = true;
      }

      // 2.7 打车云控广告与营销（受 clean_taxi 控制）
      if (options.clean_taxi) {
        if (
          patchNestedJson(obj.data, "taxi", (o) => {
            let c = deleteKeys(o, [
              "denghuo_ad",
              "banner_picture_url",
              "carpool_city",
              "carpool_intercity",
              "intercity_index_page_header",
              "skin_show",
              "hq_112background",
              "chauffeurBannerSort",
              "hitch_other_tab",
              "hitch_other_tab_v2",
              "dache_toolbox_promo",
              "dache_toolbox_marketing",
              "dache_toolbox_remote",
              "dache_toolbox_carpool",
              "dache_toolbox_chauffeur",
              "PaymentOneClickLayerInfo",
              "s_reward_center_config",
              "taxi_personal_virtual_gold_url",
              "student_url",
              "student_icon",
              "student_title",
              "student_describe",
              "chauffeurTabKingToolConfig_left",
              "chauffeurTabBubbleText",
              "discount_bubble",
              "coupon_traction_bubble_v3",
              "intercity_entrance_tag",
              "long-dis_preferential",
              "taxi_shortcut_manager",
              "vip_88_guide_fatigue",
              "vip-h5",
              "taxi_commercialization",
              "isUseChauffeurNewMarketingSlot",
              "operation_module_render_new",
              "retainPopupDiscount",
              "taxi_coupon_entry_new",
              "thailandCouponRedirectAimap",
              "isChauffeurUseNewCouponCenter",
              "chauffeurComboCouponSwitch",
              "couponNewStyleV730",
              "is_favorable_show",
              "taxi_personal_virtual_gold",
              "taxi_personal_virtual_gold_title",
              "student_entry",
              "unionvip_white_list",
              "premium_customer_card_config",
              "chauffeurTabKingToolConfig_alternative",
              "chauffeurTabKingToolConfig_right",
              "chauffeur_fatigue_config",
              "hitch_101_popup_polling",
              "ChauffeurViaPoisConfig",
              "driveDiversionCardHitchTab",
              "pinzhi_daoliu",
              "CancelRetentionTec",
              "intercity_atmosphere_config",
              "carpool_waiting_config",
            ]);
            if (setField(o, "recommend_point_optimization", 0)) c = true;
            if (setField(o, "recommend_point_service_overview", 0)) c = true;
            if (setField(o, "end_point_optimization", 0)) c = true;
            if (setField(o, "hitch_way_point_nav_default", 0)) c = true;
            return c;
          })
        ) {
          touched = true;
        }
      }

      // 2.8 收藏夹/附近信息流/气泡/小程序引导
      if (
        patchNestedJson(obj.data, "favorites_info", (o) => {
          let c = setField(o, "nearby_picture_on", 0);
          if (setField(o, "nearby_picture_distance", 0)) c = true;
          return c;
        })
      ) {
        touched = true;
      }
      if (patchNestedJson(obj.data, "container_isolation", (o) => setField(o, "nearby_feed_poi_card_v2_multi_img", 0))) {
        touched = true;
      }
      if (patchNestedJson(obj.data, "nore_rec", (o) => setField(o, "recommend", 0))) touched = true;
      if (patchNestedJson(obj.data, "engine_eyrie", (o) => deleteKey(o, "poi_area_bubble"))) touched = true;
      if (patchNestedJson(obj.data, "WIA", (o) => deleteKey(o, "orgGuideVideoConfig"))) touched = true;
    }
  } else if (urlLower.includes("/shield/dsp/profile/index/nodefaasv3")) {
    // 3. 我的页面（Kelee 2026 平衡布局：保留足迹与常用工具入口）
    if (options.clean_profile && isPlainObject(obj.data)) {
      if (deleteKeys(obj.data, ["tipData", "wallet"])) touched = true;
      if (Array.isArray(obj.data.cardList)) {
        const keepList1 = new Set([7, 8, 10, 17]);
        const keepList2 = new Set([32, 4, 9, 16, 14]);
        const beforeLen = obj.data.cardList.length;
        obj.data.cardList = obj.data.cardList.filter((card) => {
          if (!isPlainObject(card)) return false;
          if (card.dataKey === "MineNewFootprintCard") return true;
          if (card.dataKey === "MineNewBEntranceCardV4") {
            if (isPlainObject(card.content)) {
              if (filterArray(card.content, "entranceList_1", (e) => isPlainObject(e) && keepList1.has(Number(e.id)))) {
                touched = true;
              }
              if (filterArray(card.content, "entranceList_2", (e) => isPlainObject(e) && keepList2.has(Number(e.id)))) {
                touched = true;
              }
            }
            return true;
          }
          return false;
        });
        if (obj.data.cardList.length !== beforeLen) touched = true;
      }
    }
  } else if (urlLower.includes("/shield/scene/recommend")) {
    // 4. 首页快捷入口与搜索填充词（修复 Kelee 同 URL 三条重写冲突，同步 regions 与 modules 白名单）
    if (options.clean_home_tools) {
      if (isPlainObject(obj?.data?.shadingWords?.data)) {
        const swData = obj.data.shadingWords.data;
        const keepRegions = new Set(["quickLink", "history", "searchFind"]);
        if (filterArray(swData.regions, "content", (r) => keepRegions.has(r))) touched = true;
        if (isPlainObject(swData.modules)) {
          for (const k of Object.keys(swData.modules)) {
            if (!keepRegions.has(k)) {
              delete swData.modules[k];
              touched = true;
            }
          }
        }
      }
      if (Array.isArray(obj?.data?.toolsRecommend?.data?.default)) {
        // 保留核心出行入口：驾车(102)、公交地铁(103)、步行(104)、骑行(105)、打车(106)、实时公交(151)
        const keepToolIds = new Set([102, 103, 104, 105, 106, 151]);
        const before = obj.data.toolsRecommend.data.default;
        const after = [];
        for (const t of before) {
          if (!isPlainObject(t) || !keepToolIds.has(Number(t.id))) continue;
          if (hasOwn(t, "tips") && t.tips !== "") {
            t.tips = "";
            touched = true;
          }
          if (hasOwn(t, "label") && t.label !== "") {
            t.label = "";
            touched = true;
          }
          after.push(t);
        }
        if (after.length !== before.length) {
          obj.data.toolsRecommend.data.default = after;
          touched = true;
        }
      }
    }
  } else if (urlLower.includes("/ws/opc/tools/list")) {
    // 5. 更多工具列表（去红点提示与推广项 id=547）
    if (Array.isArray(obj?.data?.category)) {
      for (const cat of obj.data.category) {
        if (!isPlainObject(cat) || !Array.isArray(cat.tools)) continue;
        const before = cat.tools;
        const after = [];
        for (const tool of before) {
          if (isPlainObject(tool) && String(tool.id) === "547") continue;
          if (deleteKey(tool, "tips")) touched = true;
          after.push(tool);
        }
        if (after.length !== before.length) {
          cat.tools = after;
          touched = true;
        }
      }
    }
  } else if (urlLower.includes("/amc/server/conv/raise_list")) {
    // 6. 消息会话列表（Kelee 2026）
    if (
      filterArray(
        obj.data,
        "dataList",
        (item) =>
          isPlainObject(item) &&
          (hasOwn(item, "categoryId") || (isPlainObject(item.data) && item.data.id === "M_100007"))
      )
    ) {
      touched = true;
    }
  } else if (urlLower.includes("/c3frontend/af-search/search")) {
    // 7. 搜索快捷入口角标文案清空
    if (Array.isArray(obj?.data?.modules?.quickLink?.data?.list)) {
      for (const item of obj.data.modules.quickLink.data.list) {
        if (isPlainObject(item?.badge) && hasOwn(item.badge, "text") && item.badge.text !== "") {
          item.badge.text = "";
          touched = true;
        }
      }
    }
  } else if (urlLower.includes("/shield/search_business/process/middlelayer/sug")) {
    // 8. 搜索联想词过滤（Kelee 2026；加存在守卫防止接口改名 task_tag 时清空全部联想词）
    if (Array.isArray(obj.tip_list)) {
      const keepSug = (item) =>
        item?.tip?.task_tag === "common_content_general" || item?.tip?.task_tag === "sp";
      if (obj.tip_list.some(keepSug) && filterArray(obj, "tip_list", keepSug)) {
        touched = true;
      }
    }
  } else if (urlLower.includes("/shield/search/common/coupon/info")) {
    // 9. 优惠券信息清空
    if (clearToEmptyObject(obj, "data")) touched = true;
  } else if (urlLower.includes("/shield/search/poi/detail")) {
    // 10. 地点详情页（Kelee 2026 平衡白名单 + ishowshu-new 地图主点去营销纹理）
    if (options.clean_poi_detail && isPlainObject(obj.data)) {
      const d = obj.data;

      if (deleteKeys(d.modules?.combineReviews?.data?.write_comment, ["btnRightTag", "title"])) touched = true;

      if (isPlainObject(d.regions)) {
        for (const key of Object.keys(d.regions)) {
          if (filterArray(d.regions, key, (ref) => typeof ref !== "string" || KEEP_POI_MODULES.has(ref))) {
            touched = true;
          }
        }
      }

      if (isPlainObject(d.modules)) {
        for (const key of Object.keys(d.modules)) {
          if (!KEEP_POI_MODULES.has(key)) {
            delete d.modules[key];
            touched = true;
          }
        }
      }

      if (filterArray(d.meta, "half_hidden_modules", (ref) => typeof ref !== "string" || KEEP_POI_MODULES.has(ref))) {
        touched = true;
      }

      if (clearArray(d.meta?.vo_meta_info, "couponRefreshModules")) touched = true;

      if (deleteKeys(d.modules?.baseInfo?.data?.user, ["userLocRgeo", "homeInfo", "companyInfo"])) touched = true;

      if (
        filterArray(
          d.modules?.anchor?.data,
          "items",
          (item) =>
            isPlainObject(item) &&
            Array.isArray(item.anchor) &&
            item.anchor.some((ref) => typeof ref === "string" && KEEP_POI_MODULES.has(ref))
        )
      ) {
        touched = true;
      }

      if (
        filterArray(d.modules?.poiDetailCommonConfig?.data?.swipeUpPanelConfig, "swipeUpPanelTextList", (item) => {
          if (isPlainObject(item) && Array.isArray(item.modulesMap)) {
            return item.modulesMap.some((ref) => typeof ref === "string" && KEEP_POI_MODULES.has(ref));
          }
          return true;
        })
      ) {
        touched = true;
      }

      // ishowshu-new: 移除地图主点营销纹理与商业 logo
      if (isPlainObject(d.modules?.poiMapModule?.data?.map?.main_point)) {
        const mainPoint = d.modules.poiMapModule.data.map.main_point;
        if (deleteKey(mainPoint, "dynamic_texture")) touched = true;
        if (hasOwn(mainPoint, "card_id") && mainPoint.card_id !== "normal_lottie") {
          mainPoint.card_id = "normal_lottie";
          touched = true;
        }
        if (hasOwn(mainPoint, "logo") && mainPoint.logo !== "") {
          mainPoint.logo = "";
          touched = true;
        }
      }
    }
  } else if (urlLower.includes("/boss/car/order/content_info")) {
    // 11. 打车首页（融合 Kelee 金刚位精简 + RuCu6/ishowshu-new 权益/皮肤/弹窗/导流清理）
    if (options.clean_taxi) {
      if (isPlainObject(obj?.data?.lubanData)) {
        const luban = obj.data.lubanData;
        if (deleteKeys(luban, ["skin", "kingToolBoxBubble", "popup"])) touched = true;
        if (clearArray(luban.benefitsCard, "dataList")) touched = true;
        if (clearArray(luban.banner, "dataList")) touched = true;
        if (clearToEmptyObject(luban, "toolMapBar")) touched = true;

        if (Array.isArray(luban?.kingToolSort?.dataList)) {
          for (const item of luban.kingToolSort.dataList) {
            if (filterArray(item?.biz, "kingToolIdList", (id) => TAXI_KEEP_TOOLS.has(id))) touched = true;
          }
        }
        if (filterArray(luban.kingToolBox, "dataList", (item) => isPlainObject(item?.biz) && TAXI_KEEP_TOOLS.has(item.biz.id))) {
          touched = true;
        }
      }
      if (clearArray(obj?.data?.matrixData?.c3DiversionCard, "dataList")) touched = true;
      if (clearArray(obj?.data?.matrixData?.DiversionCard, "dataList")) touched = true;
    }
  } else if (urlLower.includes("/boss/order_web/friendly_information")) {
    // 12. 打车页友好提示推广
    if (options.clean_taxi) {
      if (
        deleteKeys(obj?.data?.["105"], [
          "banners",
          "carouselTips",
          "integratedBanners",
          "integratedTips",
          "skins",
          "skinAndTips",
          "tips",
        ])
      ) {
        touched = true;
      }
    }
  } else if (urlLower.includes("/aos/perception/publictravel/beforenavi")) {
    // 13. 公交出行导航前推广
    if (options.clean_route_navi) {
      if (clearArray(obj?.data?.common_data?.bus_plan_bottom_event, "data")) touched = true;
      if (clearArray(obj?.data?.common_data?.bus_plan_bottom_tips, "data")) touched = true;
      if (clearArray(obj?.data?.common_data?.bus_plan_segment_event, "data")) touched = true;
      if (clearArray(obj?.data?.front_end, "assistant")) touched = true;
    }
  } else if (urlLower.includes("/bus/plan/integrate")) {
    // 14. 公交路线列表横幅与打车推广
    if (options.clean_route_navi) {
      if (clearArray(obj?.data?.banner_lists, "data")) touched = true;
      if (clearArray(obj?.data?.banner_lists, "tips")) touched = true;
      if (clearArray(obj?.data?.mixed_plans?.data, "taxiPlans")) touched = true;
    }
  } else if (urlLower.includes("/perception/drive/routeinfo")) {
    // 15. 驾车导航中语音插播广告与助手皮肤
    if (options.clean_route_navi) {
      if (filterArray(obj?.data?.tbt, "event", (i) => !/ads-\d+/.test(String(i?.dynamic_id_s || "")))) touched = true;
      if (isPlainObject(obj?.data?.front_end)) {
        if (deleteKey(obj.data.front_end, "assistant")) touched = true;
        if (filterArray(obj.data.front_end, "guide_tips", (i) => i?.biz_type !== "music")) touched = true;
        if (filterArray(obj.data.front_end, "download", (i) => !/ads-\d+/.test(String(i?.dynamic_id_s || "")))) {
          touched = true;
        }
      }
    }
  } else if (urlLower.includes("/perception/drive/routeplan")) {
    // 16. 驾车路线规划悬浮动图与语音广告
    if (options.clean_route_navi) {
      if (isPlainObject(obj?.data?.front_end)) {
        if (deleteKeys(obj.data.front_end, ["assistant", "global_guide_data", "route_search", "start_button_tips"])) {
          touched = true;
        }
        if (filterArray(obj.data.front_end, "download", (i) => !/ads-\d+/.test(String(i?.dynamic_id_s || "")))) {
          touched = true;
        }
      }
      if (filterArray(obj?.data?.tbt, "event", (i) => !/ads-\d+/.test(String(i?.dynamic_id_s || "")))) touched = true;
    }
  } else if (urlLower.includes("/faas/amap-navigation/card-service-plan-home")) {
    // 17. 路线规划页推广子卡
    if (options.clean_route_navi) {
      if (filterArray(obj?.data, "children", (i) => !hasOwn(i, "schema"))) touched = true;
    }
  } else if (urlLower.includes("/faas/amap-navigation/main-page")) {
    // 18. 首页底部卡片精简
    if (options.clean_home_tools) {
      const keepCards = new Set(["ContinueNavigationCard", "FrequentLocation", "LoginCard"]);
      if (filterArray(obj?.data, "cardList", (i) => keepCards.has(i?.dataKey))) touched = true;
      if (filterArray(obj?.data, "mapBizList", (i) => i?.dataKey === "FindCarVirtualCard")) touched = true;
    }
  } else if (urlLower.includes("/c3frontend/af-hotel/page/main")) {
    // 19. 酒店/门票/火车票页推广
    if (isPlainObject(obj?.data?.modules)) {
      if (deleteKeys(obj.data.modules, ["CouponPortalCard", "CouponWidget", "recommended_list"])) touched = true;
      if (isPlainObject(obj.data.modules.user_filter_card?.data)) {
        const ufc = obj.data.modules.user_filter_card.data;
        if (deleteKey(ufc.search_button_data, "rightbgText")) touched = true;
        if (deleteKeys(ufc, ["banner", "bannerList", "service_data", "sug_items_data"])) touched = true;
      }
    }
  } else if (urlLower.includes("/info_bff/tradeunionportal")) {
    // 20. 新版酒店聚合页（from ishowshu-new，改用白名单过滤避免局部刷新注入悬空模块引用）
    if (obj?.data?.template === "hotelUnionPortal") {
      const keepContent = new Set(["user_filter_card", "filter_tab", "hotel_list"]);
      const keepWidget = new Set(["operation_widget", "hotel_booking"]);
      if (filterArray(obj.data.regions, "content", (r) => keepContent.has(r))) touched = true;
      if (clearArray(obj.data.regions, "other")) touched = true;
      if (filterArray(obj.data.regions, "widget", (r) => keepWidget.has(r))) touched = true;
      if (isPlainObject(obj.data.modules?.user_filter_card?.data)) {
        const ufc = obj.data.modules.user_filter_card.data;
        if (deleteKey(ufc, "sug_items_data")) touched = true;
        if (clearToEmptyObject(ufc, "banner")) touched = true;
      }
      if (deleteKey(obj.data.modules, "CouponPopup")) touched = true;
    }
  } else if (urlLower.includes("/c3frontend/af-launch/page/main")) {
    // 21. 步行导航结束推广卡片
    if (options.clean_route_navi) {
      if (clearToEmptyObject(obj?.data?.modules?.C1EndNaviEngine, "data")) touched = true;
    }
  } else if (urlLower.includes("/c3frontend/af-nearby/nearby")) {
    // 22. 附近页横幅与写笔记推广
    if (isPlainObject(obj?.data?.modules)) {
      if (clearToEmptyObject(obj.data.modules, "banner")) touched = true;
      if (clearToEmptyObject(obj.data.modules, "contentPoster")) touched = true;
    }
  } else if (urlLower.includes("/shield/search/nearbyrec_smart")) {
    // 23. 附近页智能推荐精简
    const keepNearby = new Set(["head", "search_hot_words", "feed_rec"]);
    if (filterArray(obj?.data, "modules", (i) => keepNearby.has(i))) touched = true;
  } else if (urlLower.includes("/shield/search_bff/hotword")) {
    // 24. 搜索框热榜 logo
    if (clearArray(obj?.data, "headerHotWord")) touched = true;
  } else if (urlLower.includes("/shield/search_poi/search/sp") || urlLower.includes("/shield/search_poi/mps")) {
    // 25. 搜索结果页（RuCu6 + ishowshu-new 2026 独立结构清理，避免 list_data/district 与 modules 共存时漏清）
    const cleanContentHead = (listHead) => {
      if (!isPlainObject(listHead)) return false;
      let c = false;
      if (deleteKeys(listHead.hookInfo?.data, ["header", "house_info"])) c = true;
      if (deleteKey(listHead.map_bottom_bar, "hotel")) c = true;
      if (deleteKey(listHead.poi?.item_info?.tips_bottombar_button, "hotel")) c = true;
      if (deleteKey(listHead, "tips_operation_info")) c = true;
      if (deleteKey(listHead.bottom?.bottombar_button, "hotel")) c = true;
      return c;
    };

    if (Array.isArray(obj?.data?.list_data?.content) && obj.data.list_data.content.length > 0) {
      const head = obj.data.list_data.content[0];
      if (cleanContentHead(head)) touched = true;
      if (
        (head?.card?.card_id === "SearchCardBrand" && head?.item_type === "brandAdCard") ||
        (head?.card?.card_id === "NearbyGroupBuy" && head?.item_type === "toplist") ||
        (head?.card?.card_id === "ImageBanner" && head?.item_type === "ImageBanner")
      ) {
        if (deleteKey(head, "card")) touched = true;
      }
    }

    if (Array.isArray(obj?.data?.district?.poi_list) && obj.data.district.poi_list.length > 0) {
      if (deleteKeys(obj.data.district.poi_list[0], ["transportation", "feed_rec_tab"])) touched = true;
    }

    if (isPlainObject(obj?.data?.modules)) {
      const notParse = obj.data.modules.not_parse_result?.data?.list_data?.content;
      if (Array.isArray(notParse) && notParse.length > 0) {
        if (cleanContentHead(notParse[0])) touched = true;
      }
      if (
        filterArray(
          obj.data.modules.list_data?.data,
          "content",
          (i) => !["brandAdCard", "toplist_al"].includes(i?.item_type)
        )
      ) {
        touched = true;
      }

      // ishowshu-new 2026: 新版搜索列表广告模块与 listResult 过滤
      const searchAdModules = [
        "BrandBannerCard",
        "CustomerServiceAdEntrances",
        "PrecisionEntrances",
        "CouponBanner",
        "HeaderTipInfo",
        "HeaderTipSection",
      ];
      const searchAdSet = new Set(searchAdModules);
      if (deleteKeys(obj.data.modules, searchAdModules)) touched = true;
      if (filterArray(obj.data.regions, "listManage", (item) => !searchAdSet.has(item))) touched = true;

      const listResult = obj.data.modules.listResult?.data?.list;
      if (Array.isArray(listResult) && listResult.some((i) => i?.card_id === "PoiCardUniversal")) {
        if (filterArray(obj.data.modules.listResult.data, "list", (i) => i?.card_id === "PoiCardUniversal")) {
          touched = true;
        }
      }
    }
  } else if (urlLower.includes("/shield/search_poi/sug")) {
    // 26. 搜索下拉建议广告过滤（RuCu6 经典接口）
    const isAdTip = (tip) =>
      ["12"].includes(tip?.datatype_spec) ||
      ["ad", "poi_ad", "toplist"].includes(tip?.result_type) ||
      ["ad", "exct_query_sug_merge_theme", "query_sug_merge_theme", "sp"].includes(tip?.task_tag);

    if (filterArray(obj, "tip_list", (item) => !isAdTip(item?.tip))) {
      touched = true;
    }
    if (Array.isArray(obj.city_list)) {
      for (const city of obj.city_list) {
        if (
          filterArray(
            city,
            "tip_list",
            (ii) => !["12"].includes(ii?.tip?.datatype_spec) && !["ad", "poi_ad"].includes(ii?.tip?.result_type)
          )
        ) {
          touched = true;
        }
      }
    }
  } else if (urlLower.includes("/shield/search_poi/tips_operation_location")) {
    // 27. 搜索页结果上方窄横幅推广
    if (isPlainObject(obj.data)) {
      if (deleteKey(obj.data, "coupon")) touched = true;
      if (
        deleteKeys(obj.data.modules, [
          "belt",
          "common_float_bar",
          "common_image_banner",
          "coupon_discount_float_bar",
          "coupon_float_bar",
          "discount_coupon",
          "image_cover_bar",
          "mood_coupon_banner",
          "operation_brand",
          "promotion_wrap_card",
          "tips_top_banner",
        ])
      ) {
        touched = true;
      }
    }
  }

  if (!touched) {
    $done({});
    return;
  }

  $done({ body: JSON.stringify(obj) });
})();
