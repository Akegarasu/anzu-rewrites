// @module-id: tieba
// @from-upstream: app2smile-json
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/ZenmoFeiShi/TB/app2smile_tieba-json.js
// @upstream-sha256: 91040c0d5bf906357829d8df344a3bdce00b59e6c24f255e54a2ef7a46d04c69
// @audited-at: 2026-12-12
// @local-patches: 1) 移除全部 8 处 $notification.post 报错弹窗；2) 合并 Kelee 2026 c/s/sync 48项广告键清理、user/profile、sidebar/home、frsBottom、forumGuide 及 ZenmoFeiShi livefeed/ai_chatroom_guide 清理；3) 保留 app2smile 关键防绕过配置（lcs_strategy.conn_conf 关闭长连接 Socket + 8 项广告 SDK 初始化禁用）；4) 全面接入 Loon [Argument] 对象传参开关（clean_tabs/clean_profile/clean_search）。

'use strict';

(function () {
  const url = typeof $request !== 'undefined' && $request && $request.url ? $request.url : '';
  const rawBody = typeof $response !== 'undefined' && $response && typeof $response.body === 'string'
    ? $response.body
    : '';
  if (!url || !rawBody) {
    $done({});
    return;
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch (e) {
    console.log('[tieba-json] JSON parse failed: ' + e.message);
    $done({});
    return;
  }

  if (!body || typeof body !== 'object') {
    $done({});
    return;
  }

  const config = parseConfig();

  const SYNC_DELETE_KEYS = [
    'activity_switch',
    'video_report_config',
    'advertisement_config',
    'next_start',
    'push_strategy_new',
    'live_activity_guide',
    'h5_pop_ups',
    'duxiaoman_url',
    'is_need_remind_live_rooms',
    'floating_icon',
    'ad_stlog_switch',
    'first_time_motivate',
    'windowStrategyList',
    'ad_adsense',
    'ad_config',
    'videoup_guide_pop',
    'ad_origin_config_switch',
    'needNewUserLead',
    'h5_pop_ups_config',
    'alaTabColor',
    'search_guide',
    'ad_sdk_priority',
    'low_version_pop_config',
    'ad_num_competition_frs',
    'live_new_user_guide_day',
    'screen_fill_data_result',
    'yy_live_tab',
    'ad_num_competition_personalize',
    'complete_apk_url',
    'user_activity',
    'homepage_guide',
    'bottom_bubble_config',
    'home_screen_ad',
    'afSearch_tab',
    'recent_client_info',
    'video_activity',
    'namoaixud_url',
    'yy_live_config',
    'user_growth_task_list',
    'cloud_control_data_info',
    'scheme_whitelist',
  ];

  const WL_DELETE_KEYS = [
    'pb_banner_funad_cache_strategy',
    'pb_comment_asyncafd_cache_strategy',
    'download_edge_float',
    'download_pause_retain_dialog_conf',
    'download_mobile_dialog_conf',
    'download_fake_progress_config_a',
    'download_fake_progress_config_b',
  ];

  const AD_SDK_SWITCH_NAMES = new Set([
    'platform_csj_init',
    'platform_ks_init',
    'platform_gdt_init',
    'platform_baidu_bqt_init',
    'platform_jy_init',
    'platform_ubix_init',
    'platform_hw_init',
    'ad_baichuan_open',
  ]);

  const PROFILE_AD_KEYS = [
    'duxiaoman_entry',
    'duxiaoman',
    'namoaixud_entry',
    'ala_live_info',
    'recom_naws_list',
    'vip_banner',
  ];

  const PROFILE_CLUTTER_KEYS = [
    'url_map',
    'user_agent_info',
    'bubble_info',
    'uc_card',
    'finance_tab',
    'banner',
  ];

  const BLOCKED_GRID_TITLES = new Set(['游戏大厅', '预约管理', '领话费', '短故事']);
  const BLOCKED_ZONE_TYPES = new Set(['commerce', 'banner', 'game']);

  const lowerUrl = url.toLowerCase();
  let modified = false;

  if (lowerUrl.includes('c/s/sync')) {
    modified = cleanSync(body);
  } else if (lowerUrl.includes('c/f/ad/getsplashad')) {
    modified = cleanSplashAd(body);
  } else if (lowerUrl.includes('tiebaads/commonbatch')) {
    modified = cleanCommonBatch(body);
  } else if (lowerUrl.includes('c/f/pb/picpage')) {
    modified = cleanPicPage(body);
  } else if (lowerUrl.includes('c/u/user/profile')) {
    modified = cleanUserProfile(body);
  } else if (lowerUrl.includes('c/f/sidebar/home')) {
    modified = cleanSidebarHome(body);
  } else if (lowerUrl.includes('c/f/frs/frsbottom')) {
    modified = cleanFrsBottom(body);
  } else if (lowerUrl.includes('c/f/forum/forumguide')) {
    modified = cleanForumGuide(body);
  } else if (lowerUrl.includes('livefeed/feed')) {
    modified = cleanLiveFeed(body);
  } else if (lowerUrl.includes('c/f/frs/page')) {
    modified = cleanFrsPageJson(body);
  } else if (lowerUrl.includes('c/f/frs/threadlist')) {
    modified = cleanThreadListJson(body);
  } else if (lowerUrl.includes('c/f/pb/page')) {
    modified = cleanPbPageJson(body);
  } else if (lowerUrl.includes('c/f/excellent/personalized')) {
    modified = cleanPersonalizedJson(body);
  } else if (lowerUrl.includes('c/f/frs/generaltablist')) {
    modified = cleanGeneralTabListJson(body);
  }

  $done(modified ? { body: JSON.stringify(body) } : {});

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
      cleanTabs: toBool(raw.clean_tabs, true),
      cleanProfile: toBool(raw.clean_profile, true),
      cleanSearch: toBool(raw.clean_search, true),
    };
  }

  // ==================== 核心同步配置（防绕过 + 去广告 + 导航精简） ====================
  function cleanSync(data) {
    // 1. 禁用贴吧长连接 Socket，避免帖子流绕过 HTTP/HTTPS MITM
    if (data.lcs_strategy && typeof data.lcs_strategy === 'object' && data.lcs_strategy.conn_conf === '0') {
      data.lcs_strategy.conn_conf = '1';
    }

    // 2. 禁止初始化第三方广告 SDK（穿山甲/广点通/快手/百青藤/Ubix/百川开屏等）
    if (data.config && Array.isArray(data.config.switch)) {
      for (const item of data.config.switch) {
        if (item && AD_SDK_SWITCH_NAMES.has(item.name) && item.type !== '0') {
          item.type = '0';
        }
      }
    }

    // 3. 删除广告、弹窗、导流、度小满、开屏填充与实验开关
    for (const k of SYNC_DELETE_KEYS) {
      if (Object.prototype.hasOwnProperty.call(data, k)) delete data[k];
    }

    // 4. 压低信息流与评论区广告密度并移除下载假进度条弹窗
    if (data.wl_config && typeof data.wl_config === 'object') {
      for (const k of WL_DELETE_KEYS) delete data.wl_config[k];
      data.wl_config.home_ad_num = 0;
      data.wl_config.frs_ad_num = 0;
      data.wl_config.pb_comment_ad_num = 0;
      data.wl_config.index_bear_density = 0;
      data.wl_config.frs_bear_density = 0;
      data.wl_config.index_bear_first_floor_max = 999999999;
      data.wl_config.index_bear_first_floor_min = 999999999;
    }

    // 5. 可选精简首页标签与顶部导航
    if (config.cleanTabs) {
      if (Array.isArray(data.index_tab_info)) {
        data.index_tab_info = data.index_tab_info.filter((t) => t && t.tab_name === '推荐');
      }
      if (data.top_level_navi && typeof data.top_level_navi === 'object') {
        const nextNavi = {};
        for (const keep of ['推荐', '侧边栏', '关注']) {
          if (Object.prototype.hasOwnProperty.call(data.top_level_navi, keep)) {
            nextNavi[keep] = data.top_level_navi[keep];
          }
        }
        data.top_level_navi = nextNavi;
      }
    }

    return true;
  }

  // ==================== 开屏 / 看图模式广告 / 看图直播 ====================
  function cleanSplashAd(data) {
    if (String(data.error_code) === '0') {
      data.error_code = typeof data.error_code === 'string' ? '2230209' : 2230209;
      data.data = null;
      return true;
    }
    return false;
  }

  function cleanCommonBatch(data) {
    if (String(data.error_code) === '0' && data.res && Array.isArray(data.res.ad) && data.res.ad.length) {
      data.res.ad = [];
      return true;
    }
    return false;
  }

  function cleanPicPage(data) {
    if (Array.isArray(data.recom_live_list) && data.recom_live_list.length) {
      data.recom_live_list = [];
      return true;
    }
    return false;
  }

  // ==================== 我的页面 / 侧边栏 / 吧底活动 / 直播流 / 搜吧 ====================
  function cleanUserProfile(data) {
    // 广告与摇一摇开关常驻清理
    for (const k of PROFILE_AD_KEYS) delete data[k];
    if (data.user && data.user.shake_ad_switch && typeof data.user.shake_ad_switch === 'object') {
      data.user.shake_ad_switch.is_show = 0;
    }

    if (config.cleanProfile) {
      for (const k of PROFILE_CLUTTER_KEYS) delete data[k];
      if (data.user && typeof data.user === 'object') {
        delete data.user.consume_info;
        delete data.user.user_growth;
      }
      if (Array.isArray(data.custom_grid)) {
        data.custom_grid = data.custom_grid.filter((g) => g && !BLOCKED_GRID_TITLES.has(g.title));
      }
      if (Array.isArray(data.zone_info)) {
        data.zone_info = data.zone_info
          .filter((z) => z && !BLOCKED_ZONE_TYPES.has(z.type))
          .map((z) => {
            if (z.common_func && typeof z.common_func === 'object') {
              for (const field of ['common_func_noraml', 'common_func_normal']) {
                if (Array.isArray(z.common_func[field])) {
                  z.common_func[field] = z.common_func[field].filter((f) => f && f.name !== '创建智能体');
                }
              }
            }
            return z;
          });
      }
    }
    return true;
  }

  function cleanSidebarHome(data) {
    if (!config.cleanProfile) return false;
    for (const k of ['game_center', 'tools', 'task_list', 'vip_banner']) {
      delete data[k];
    }
    return true;
  }

  function cleanFrsBottom(data) {
    let changed = false;
    for (const k of ['card_activity', 'ai_chatroom_guide']) {
      if (Object.prototype.hasOwnProperty.call(data, k)) {
        delete data[k];
        changed = true;
      }
    }
    return changed;
  }

  function cleanForumGuide(data) {
    if (!config.cleanSearch) return false;
    if (Object.prototype.hasOwnProperty.call(data, 'hot_search')) {
      delete data.hot_search;
      return true;
    }
    return false;
  }

  function cleanLiveFeed(data) {
    if (data.data && data.data.banner && Array.isArray(data.data.banner.items) && data.data.banner.items.length) {
      data.data.banner.items = [];
      return true;
    }
    return false;
  }

  // ==================== 非 Protobuf JSON 兜底清理 ====================
  function removeGoodsInfo(app) {
    if (!Array.isArray(app) || !app.length) return;
    for (const item of app) {
      if (item && Array.isArray(item.goods_info) && item.goods_info.length) {
        item.goods_info = [];
      }
    }
  }

  function removeLive(threadList) {
    if (!Array.isArray(threadList) || !threadList.length) return threadList;
    return threadList.filter((item) => item && !item.ala_info);
  }

  function cleanFrsPageJson(data) {
    if (Array.isArray(data.live_fuse_forum) && data.live_fuse_forum.length) data.live_fuse_forum = [];
    if (data.activityhead && data.activityhead.is_ad) data.activityhead = {};
    if (Array.isArray(data.thread_list)) data.thread_list = removeLive(data.thread_list);
    removeGoodsInfo(data.forum && data.forum.banner_list && data.forum.banner_list.app);
    return true;
  }

  function cleanThreadListJson(data) {
    removeGoodsInfo(data.banner_list && data.banner_list.app);
    return true;
  }

  function cleanPbPageJson(data) {
    if (data.recom_ala_info && data.recom_ala_info.live_id) data.recom_ala_info = null;
    if (Array.isArray(data.post_list)) {
      for (const post of data.post_list) {
        if (post && post.outer_item) post.outer_item = null;
      }
    }
    removeGoodsInfo(data.banner_list && data.banner_list.app);
    if (data.banner_list && data.banner_list.pb_banner_ad && Array.isArray(data.banner_list.pb_banner_ad.goods_info)) {
      data.banner_list.pb_banner_ad.goods_info = [];
    }
    return true;
  }

  function cleanPersonalizedJson(data) {
    removeGoodsInfo(data.banner_list && data.banner_list.app);
    if (Array.isArray(data.thread_list)) data.thread_list = removeLive(data.thread_list);
    if (data.live_answer) data.live_answer = null;
    return true;
  }

  function cleanGeneralTabListJson(data) {
    removeGoodsInfo(data.app_list);
    return true;
  }
})();
