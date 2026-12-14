// @module-id: zhihu
// @from-upstream: rucu6-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/rucu6/zhihu/rucu6_zhihu.js
// @upstream-sha256: f35efe4a539e1c69709ceffdcd220afc7563faa943b369ebd52238cb387f29e2
// @audited-at: 2026-12-14
// @local-patches: 1) 合并 Kelee 2026 新版逻辑（HTTPDNS/QUIC 键清理、ComponentCard 与 common_card 双版本兼容、回答内嵌推广卡片/ring_info/float_search_word 清理）；2) 结合 11.19.0 实测抓包补齐 tarsMixAb/tars_conf/tars_mqtt/net_delay_config、appcloud2 的 ZHSwitchHTTPDNSFunction_switchHTTPDNSNew/cronet 与推荐流 SDUI dataV1 feed_advert 过滤；3) 修复 next-render?type=answer 返回 {} 导致无法下翻下一回答与整删 third_business 误伤预览评论的 bug；4) 修复上游多处运行期 bug 并新增 link.zhihu.com 外链安全解码直跳；5) 全面接入 Loon [Argument] 对象传参开关（含 clean_search）。

'use strict';

(function () {
  const url = typeof $request !== 'undefined' && $request && $request.url ? $request.url : '';
  if (!url) {
    $done({});
    return;
  }

  const config = parseConfig();

  // ==================== 请求阶段：外链安全直跳 ====================
  if (typeof $response === 'undefined') {
    handleRequest(url);
    return;
  }

  // ==================== 响应阶段：JSON 净化与配置清理 ====================
  const rawBody = $response && typeof $response.body === 'string' ? $response.body : '';
  if (!rawBody) {
    $done({});
    return;
  }

  let obj;
  try {
    obj = JSON.parse(rawBody);
  } catch (e) {
    console.log('[zhihu] JSON parse failed: ' + e.message);
    $done({});
    return;
  }

  if (!obj || typeof obj !== 'object') {
    $done({});
    return;
  }

  const TIME_2090_START_NUM = 3818332800; // 2090-12-31 00:00:00 UTC
  const TIME_2090_END_NUM = 3818419199;   // 2090-12-31 23:59:59 UTC
  const TIME_2090_START_STR = '3818332800';
  const TIME_2090_END_STR = '3818419199';

  const HTTPDNS_QUIC_DROP_KEYS = new Set([
    'km_httpdns_new_config_tars',
    'preFetchHttpDns',
    'httpdns_detector_use_concurrent',
    'httpdns_use_memory_cache',
    'httpdns_new_config_tars',
    'coreNetworkConf_useTars',
    'km_coreNetworkConf_useTars',
    'sugarQuicConfig',
    'quic_dns_detect_enable',
    'quicMixAB',
    'quic_downgrade_enable',
    'quic_priority_strategy',
    'quic_check_health_enable',
    'tquic_configuration',
    'networkExprimentList',
    'tars_ab_list',
    'zaSetExtraRequestHeader',
    'tarsMixAb',
    'tars_conf',
    'tars_mqtt',
    'tars_cloud_async',
    'tars_new_url',
    'net_tars_config',
    'net_delay_config',
  ]);

  let result = false;

  if (url.includes('/api/cloud/zhihu/config/all') || url.includes('/api/cloud/config/all')) {
    result = cleanCloudConfigAll(obj);
  } else if (url.includes('appcloud2.zhihu.com/v') && url.includes('/config')) {
    result = cleanAppCloudConfig(obj);
  } else if (url.includes('/root/tab')) {
    result = cleanRootTab(obj);
  } else if (url.includes('/feed/render/tab/config')) {
    result = cleanFeedRenderTabConfig(obj);
  } else if (url.includes('/topstory/recommend')) {
    result = cleanTopstoryRecommend(obj, rawBody);
  } else if (url.includes('/topstory/hot-lists/everyone-seeing')) {
    result = cleanHotEveryoneSeeing(obj);
  } else if (url.includes('/topstory/hot-lists/total')) {
    result = cleanHotTotal(obj);
  } else if (url.includes('/moments_v3')) {
    result = cleanMomentsV3(obj);
  } else if (url.includes('/questions/')) {
    result = cleanQuestions(obj);
  } else if (url.includes('/next-bff')) {
    result = cleanNextBff(obj);
  } else if (url.includes('/next-data')) {
    result = cleanNextData(obj);
  } else if (url.includes('/next-render')) {
    result = cleanNextRender(obj);
  } else if (/\/(?:answers|articles|pins)\/v\d+\/\d+/i.test(url)) {
    result = cleanDetailContent(obj);
  } else if (/\/api\/v\d+\/(?:answers|articles)\/\d+\/recommendations?/i.test(url)) {
    result = cleanWebRecommendations(obj, url);
  }

  if (result === false) {
    $done({});
  } else if (result && typeof result === 'object') {
    $done({ body: JSON.stringify(result) });
  } else {
    $done({ body: JSON.stringify(obj) });
  }

  // ==================== 参数解析 ====================
  function parseConfig() {
    let raw = {};
    if (typeof $argument === 'object' && $argument !== null) {
      raw = $argument;
    } else if (typeof $argument === 'string' && $argument.trim().startsWith('{')) {
      try {
        raw = JSON.parse($argument.trim());
      } catch (_) {
        raw = {};
      }
    }

    const toBool = (val, fallback) => {
      if (typeof val === 'boolean') return val;
      if (typeof val === 'string') {
        const low = val.trim().toLowerCase();
        if (low === 'true' || low === '1' || low === 'yes') return true;
        if (low === 'false' || low === '0' || low === 'no') return false;
      }
      return fallback;
    };

    return {
      blockPaid: toBool(raw.block_paid, true),
      cleanRing: toBool(raw.clean_ring, true),
      cleanRelated: toBool(raw.clean_related, true),
      cleanSearch: toBool(raw.clean_search, true),
      directLink: toBool(raw.direct_link, true),
    };
  }

  // ==================== 请求处理：外链安全直跳 ====================
  function handleRequest(reqUrl) {
    if (!config.directLink || !/^https:\/\/link\.zhihu\.com\/\?/i.test(reqUrl)) {
      $done({});
      return;
    }
    const match = reqUrl.match(/[?&]target=([^&#]+)/i);
    if (!match || !match[1]) {
      $done({});
      return;
    }
    let target;
    try {
      target = decodeURIComponent(match[1]).trim();
    } catch (_) {
      $done({});
      return;
    }
    if (!target || /[\r\n\x00-\x1f\x7f]/.test(target) || !/^https?:\/\/[^/\s]+/i.test(target)) {
      $done({});
      return;
    }
    if (/^https?:\/\/link\.zhihu\.com(?:[/?#:]|$)/i.test(target)) {
      $done({});
      return;
    }
    $done({
      response: {
        status: 302,
        headers: { Location: target },
        body: '',
      },
    });
  }

  // ==================== 云端配置：HTTPDNS / QUIC / 灰度与背景图 ====================
  function pushTo2090(cfgVal) {
    if (!cfgVal || typeof cfgVal !== 'object') return;
    const isStr = typeof cfgVal.start_time === 'string';
    cfgVal.start_time = isStr ? TIME_2090_START_STR : TIME_2090_START_NUM;
    cfgVal.end_time = isStr ? TIME_2090_END_STR : TIME_2090_END_NUM;
  }

  function cleanCloudConfigAll(dataObj) {
    const configs = dataObj && dataObj.data && dataObj.data.configs;
    if (!Array.isArray(configs) || !configs.length) return false;

    const kept = [];
    for (const item of configs) {
      if (!item || typeof item !== 'object') continue;
      if (HTTPDNS_QUIC_DROP_KEYS.has(item.configKey)) continue;

      if (item.configValue && typeof item.configValue === 'object') {
        delete item.configValue.delayHttpdns;
        delete item.configValue.dnsParser;
        delete item.configValue.HTTPDNS;
      }

      if (item.configKey === 'feed_gray_theme' || item.configKey === 'feed_top_res') {
        pushTo2090(item.configValue);
        item.status = false;
      } else if (config.cleanSearch && (item.configKey === 'search_preset_word_add_carousel' || item.configKey === 'search_bar_config')) {
        continue;
      }
      kept.push(item);
    }

    dataObj.data.configs = kept;
    return true;
  }

  function cleanAppCloudConfig(dataObj) {
    const cfg = dataObj && dataObj.config;
    if (!cfg || typeof cfg !== 'object') return false;

    if (cfg.hp_channel_tab !== undefined) delete cfg.hp_channel_tab;

    if (cfg.homepage_feed_tab && Array.isArray(cfg.homepage_feed_tab.tab_infos)) {
      cfg.homepage_feed_tab.tab_infos = cfg.homepage_feed_tab.tab_infos.filter((tab) => {
        if (tab && tab.tab_type === 'activity_tab') {
          tab.start_time = TIME_2090_START_STR;
          tab.end_time = TIME_2090_END_STR;
          return true;
        }
        return false;
      });
    }

    if (cfg.zombie_conf && typeof cfg.zombie_conf === 'object') {
      cfg.zombie_conf.zombieEnable = false;
    }

    if (cfg.gray_mode && typeof cfg.gray_mode === 'object') {
      cfg.gray_mode.enable = false;
      cfg.gray_mode.start_time = TIME_2090_START_STR;
      cfg.gray_mode.end_time = TIME_2090_END_STR;
    }

    if (cfg.zhcnh_thread_sync && typeof cfg.zhcnh_thread_sync === 'object') {
      cfg.zhcnh_thread_sync.LocalDNSSetHostWhiteList = [];
      cfg.zhcnh_thread_sync.isOpenLocalDNS = '0';
      cfg.zhcnh_thread_sync.ZHBackUpIP_Switch_Open = '0';
      cfg.zhcnh_thread_sync.ZHSwitchHTTPDNSFunction_switchHTTPDNS = '0';
      cfg.zhcnh_thread_sync.ZHHttpDnsStartupItem_PreResolveHostsSample = '0';
      cfg.zhcnh_thread_sync.ZHHTTPDNSIPDetector_startDetect_detectorqueue = '0';
      cfg.zhcnh_thread_sync.dns_ip_detector_operation_lock = '1';
      cfg.zhcnh_thread_sync.ZHHTTPSessionManager_setupZHHTTPHeaderField = '1';
      delete cfg.zhcnh_thread_sync.ZHSwitchHTTPDNSFunction_switchHTTPDNSNew;
      delete cfg.zhcnh_thread_sync.ZHHTTPDNSFetcher_Get_IP_URL;
    }

    delete cfg.cronet;
    cfg.HTTPDNS_SWITCH = 0;
    cfg.HTTP_DNS_HOSTS = [];
    cfg.launchad = 0;
    cfg.adpreloa = 0;

    if (config.cleanSearch) {
      cfg.isHomeShowSearchQuery = false;
      cfg.search_is_forbid_request_hot_search = true;
    }

    cfg.zvideo_max_number = 1;
    cfg.is_show_followguide_alert = false;
    return true;
  }

  // ==================== 首页标签与二级频道 ====================
  function cleanRootTab(dataObj) {
    if (!Array.isArray(dataObj.tab_list) || !dataObj.tab_list.length) return false;
    const allowed = config.cleanRing ? ['follow', 'recommend', 'hot'] : ['follow', 'recommend', 'hot', 'ring_tab'];
    dataObj.tab_list = dataObj.tab_list.filter((i) => i && allowed.includes(i.tab_type));
    return true;
  }

  function cleanFeedRenderTabConfig(dataObj) {
    if (!Array.isArray(dataObj.selected_sections) || !dataObj.selected_sections.length) return false;
    dataObj.selected_sections = dataObj.selected_sections.filter((i) => i && (i.tab_type === 'recommend' || i.tab_type === 'section'));
    return true;
  }

  // ==================== 首页推荐流（兼容 2026 ComponentCard 与经典 common_card） ====================
  function getQueryParam(targetUrl, key) {
    if (typeof targetUrl !== 'string') return '';
    const qIdx = targetUrl.indexOf('?');
    if (qIdx === -1) return '';
    const pairs = targetUrl.slice(qIdx + 1).split('&');
    for (const pair of pairs) {
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      if (pair.slice(0, eq) === key) {
        try {
          return decodeURIComponent(pair.slice(eq + 1));
        } catch (_) {
          return pair.slice(eq + 1);
        }
      }
    }
    return '';
  }

  function buildLargeIntIdMap(bodyText) {
    const map = new Map();
    const re = /(?:^|[,{\s])"id"\s*:\s*(\d{16,})(?=\s*[,}])/g;
    let m;
    while ((m = re.exec(bodyText)) !== null) {
      const exact = m[1];
      const approx = Number(exact);
      if (!Number.isFinite(approx) || Number.isSafeInteger(approx)) continue;
      let bucket = map.get(approx);
      if (!bucket) {
        bucket = [];
        map.set(approx, bucket);
      }
      if (!bucket.includes(exact)) bucket.push(exact);
    }
    return map;
  }

  function cleanTopstoryDataV1(dataObj) {
    if (!Array.isArray(dataObj.dataV1) || !dataObj.dataV1.length) return false;
    dataObj.dataV1 = dataObj.dataV1.filter((item) => {
      if (!item || typeof item !== 'object') return false;
      if (item.type === 'feed_advert' || item.adjson || item.ad) return false;
      if (isAdType(item.type)) return false;
      if (typeof item.type === 'string' && item.type.includes('aggregation_card')) return false;
      const uc = item.unify_content;
      if (uc && typeof uc === 'object') {
        if (uc.ad_info || uc.adjson || uc.promotion_extra) return false;
        if (config.blockPaid) {
          const badge = uc.author && uc.author.badge_text;
          const label = uc.label_text || uc.source_text;
          if ((typeof badge === 'string' && badge.includes('盐选')) || (typeof label === 'string' && label.includes('盐选'))) {
            return false;
          }
          if (isPaidType(uc.business_type) || isPaidType(uc.content_type)) return false;
        }
      }
      return true;
    });
    return true;
  }

  function cleanTopstoryRecommend(dataObj, bodyText) {
    const cleanedV1 = cleanTopstoryDataV1(dataObj);
    if (!Array.isArray(dataObj.data) || !dataObj.data.length) return cleanedV1;

    const isComponentCardMode = dataObj.data.some((i) => i && i.type === 'ComponentCard');
    if (isComponentCardMode) {
      const kept = [];
      for (const item of dataObj.data) {
        if (!item || item.type !== 'ComponentCard') continue;
        if (config.cleanRing && Array.isArray(item.children)) {
          item.children = item.children.filter((c) => !c || c.id !== 'ring');
        }
        kept.push(item);
      }
      dataObj.data = kept;
      return true;
    }

    const largeIdMap = buildLargeIntIdMap(bodyText);

    dataObj.data = dataObj.data.filter((item) => {
      if (!item || typeof item !== 'object') return false;

      if (item.type === 'feed_advert') return false;
      if (typeof item.type === 'string' && item.type.includes('aggregation_card')) return false;

      if (item.type === 'market_card' && item.fields && item.fields.header && item.fields.header.url && item.fields.body && item.fields.body.video && item.fields.body.video.id) {
        const videoId = getQueryParam(item.fields.header.url, 'videoID');
        if (videoId) item.fields.body.video.id = videoId;
        return true;
      }

      if (item.type === 'common_card') {
        if (item.extra && item.extra.type === 'drama') return false;
        if (item.promotion_extra) return false;

        const cc = item.common_card;
        const footText = cc && cc.footline && cc.footline.elements && cc.footline.elements[0] && cc.footline.elements[0].text && cc.footline.elements[0].text.panel_text;
        if (typeof footText === 'string' && footText.includes('广告')) return false;

        if (config.blockPaid) {
          const sourceText = cc && cc.feed_content && cc.feed_content.source_line && cc.feed_content.source_line.elements && cc.feed_content.source_line.elements[1] && cc.feed_content.source_line.elements[1].text && cc.feed_content.source_line.elements[1].text.panel_text;
          if (typeof sourceText === 'string' && sourceText.includes('盐选')) return false;
        }

        if (item.extra && item.extra.type === 'zvideo') {
          const video = cc && cc.feed_content && cc.feed_content.video;
          if (video && video.customized_page_url) {
            const videoId = getQueryParam(video.customized_page_url, 'videoID');
            if (videoId) video.id = videoId;
          }
        } else if (cc && cc.feed_content && cc.feed_content.video && typeof cc.feed_content.video.id === 'number' && !Number.isSafeInteger(cc.feed_content.video.id)) {
          const candidates = largeIdMap.get(cc.feed_content.video.id);
          if (candidates && candidates.length) {
            cc.feed_content.video.id = candidates[0];
          }
        }
        return true;
      }

      return true;
    });

    for (let idx = 0; idx < dataObj.data.length; idx++) {
      dataObj.data[idx].offset = idx + 1;
    }
    return true;
  }

  // ==================== 热榜与关注流 ====================
  function cleanHotEveryoneSeeing(dataObj) {
    const items = dataObj && dataObj.data && dataObj.data.data;
    if (!Array.isArray(items) || !items.length) return false;
    dataObj.data.data = items.filter((i) => !(i && i.target && i.target.metrics_area && typeof i.target.metrics_area.text === 'string' && i.target.metrics_area.text.includes('合作推广')));
    return true;
  }

  function cleanHotTotal(dataObj) {
    if (!Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    dataObj.data = dataObj.data.filter((i) => i && !i.ad);
    return true;
  }

  function cleanMomentsV3(dataObj) {
    if (!Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    dataObj.data = dataObj.data.filter((i) => !(i && typeof i.title === 'string' && i.title.includes('为您推荐')));
    return true;
  }

  // ==================== 问题列表、下一个回答与详情页 ====================
  function isPaidType(val) {
    return typeof val === 'string' && val.toLowerCase().includes('paid');
  }

  function isAdType(val) {
    return typeof val === 'string' && /(?:^|[_-])(?:ads?|adverts?|advertisement|adcard|adjson)(?:$|[_-]|\d)/i.test(val);
  }

  function cleanQuestions(dataObj) {
    delete dataObj.ad_info;
    delete dataObj.query_info;
    if (dataObj.data && !Array.isArray(dataObj.data) && typeof dataObj.data === 'object') {
      delete dataObj.data.ad_info;
    }
    if (config.blockPaid && Array.isArray(dataObj.data) && dataObj.data.length) {
      dataObj.data = dataObj.data.filter((i) => !(i && i.target && isPaidType(i.target.answer_type)));
    }
    return true;
  }

  function cleanNextBff(dataObj) {
    if (!Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    dataObj.data = dataObj.data.filter((i) => {
      const origin = i && i.origin_data;
      if (!origin) return true;
      if (isAdType(origin.type)) return false;
      if (isAdType(origin.resource_type)) return false;
      if (config.cleanRelated && origin.next_guide && typeof origin.next_guide.title === 'string' && origin.next_guide.title.includes('推荐')) {
        return false;
      }
      return true;
    });
    return true;
  }

  function cleanNextData(dataObj) {
    const list = dataObj && dataObj.data && dataObj.data.data;
    if (!Array.isArray(list) || !list.length) return false;
    dataObj.data.data = list.filter((i) => {
      if (!i) return false;
      if (isAdType(i.type)) return false;
      if (config.blockPaid && i.data && isPaidType(i.data.answer_type)) return false;
      return true;
    });
    return true;
  }

  function cleanNextRender(dataObj) {
    if (!Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    dataObj.data = dataObj.data.filter((i) => {
      if (!i) return false;
      if (i.adjson || i.section_info || i.tips) return false;
      if (isAdType(i.type)) return false;
      if (config.blockPaid && isPaidType(i.business_type)) return false;
      if (config.cleanRelated && Array.isArray(i.biz_type_list)) {
        if (i.biz_type_list.includes('article') || i.biz_type_list.includes('content')) return false;
      }
      return true;
    });
    return true;
  }

  function isPromoDetailCard(segment) {
    if (!segment || segment.type !== 'card') return false;
    const card = segment.card;
    const cardType = card && typeof card.card_type === 'string' ? card.card_type.toLowerCase() : '';
    if (!cardType) return true;
    return (
      cardType === 'free_column_card' ||
      cardType === 'reward_tail_truncate' ||
      /(?:^|[_-])(?:ad|ads|advert|commercial|mcn|goods|ecom|product|ring|vip|paid|reward|column|recommend|activity)(?:$|[_-])/i.test(cardType)
    );
  }

  function cleanDetailContent(dataObj) {
    delete dataObj.float_search_word;
    delete dataObj.interaction_bar_plugins;

    const tb = dataObj.third_business;
    if (tb && typeof tb === 'object') {
      delete tb.ad;
      delete tb.ad_info;
      delete tb.commercial;
      if (config.cleanRelated) {
        delete tb.related_queries;
        delete tb.topic;
        delete tb.ring;
        delete tb.recommend;
      } else if (config.cleanRing) {
        delete tb.ring;
      }
    }

    if (config.cleanRelated && dataObj.structured_content && Array.isArray(dataObj.structured_content.segments)) {
      dataObj.structured_content.segments = dataObj.structured_content.segments.filter((s) => !isPromoDetailCard(s));
    }

    if (config.cleanRing) {
      delete dataObj.ring_info;
    }
    return true;
  }

  function cleanWebRecommendations(dataObj, reqUrl) {
    delete dataObj.ad_info;
    if (config.cleanRelated) {
      if (reqUrl.includes('/answers/')) {
        delete dataObj.data;
        delete dataObj.paging;
      } else if (reqUrl.includes('/articles/')) {
        delete dataObj.paging;
        delete dataObj.recommend_info;
      }
    }
    return true;
  }
})();
