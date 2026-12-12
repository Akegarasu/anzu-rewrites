// @module-id: xiaohongshu
// @from-upstream: mist-whisper-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/mist-whisper/REDnote_remove_ads/resource_REDnote_remove_ads.js
// @upstream-sha256: 331cd2f54b43dc63642304e0bc8385730e8a8f7f93e4ee387924ef2081691910
// @audited-at: 2026-12-12
// @local-patches: 1) 剥离 9.5KB 未调用 Env() 垫片，改用原生 $persistentStore；2) 合并 RuCu6 侧边栏/widgets/v4视频广告/has_related_goods 清理与 meichiny 标题时间风格；3) 吸收 ccyykk666 有界缓存与 TTL 清理；4) 全面接入 Loon [Argument] 对象传参开关（feed_time/block_video/block_hot/emoji_to_pic/image_quality/remove_search_highlight）；5) 修复子评论视频提取、原图 PNG 字段级替换防 JSON 破坏，以及 null 广告字段防误杀。

'use strict';

(function () {
  const url = typeof $request !== 'undefined' && $request && $request.url ? $request.url : '';
  const rawBody = typeof $response !== 'undefined' && $response ? $response.body : '';
  if (!url || !rawBody) {
    $done({});
    return;
  }

  let obj;
  try {
    obj = JSON.parse(rawBody);
  } catch (e) {
    console.log('[xhs] JSON parse failed: ' + e.message);
    $done({});
    return;
  }

  // ==================== 常量与缓存配置 ====================
  const CACHE_KEYS = {
    LIVE_PHOTO: 'anzu.xhs.livePhoto.v1',
    VIDEO_FEED: 'anzu.xhs.videoFeed.v1',
    COMMENT_LIVE_PHOTO: 'anzu.xhs.commentLivePhoto.v1',
    COMMENT_VIDEOS: 'anzu.xhs.commentVideos.v1',
  };

  const MAX_CACHE_ENTRIES = 120;
  const MAX_COMMENT_ENTRIES = 150;
  const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour

  const SPLASH_2090_START = 3818332800; // 2090-12-31 00:00:00 UTC
  const SPLASH_2090_END = 3818419199;   // 2090-12-31 23:59:59 UTC

  const IMAGE_ENHANCE_RE = {
    ORIGINAL: /\?imageView2\/2[^"&\s]*(?:&redImage\/frame\/0)/g,
    WIDTH: /imageView2\/2\/w\/\d+\/format/g,
    HEIGHT: /imageView2\/2\/h\/\d+\/format/g,
  };

  const HOMEFEED_TIME_I18N = {
    'zh-Hans': { justNow: '刚刚', m: '分钟', h: '小时', d: '天' },
    'zh-Hant': { justNow: '剛剛', m: '分鐘', h: '小時', d: '天' },
    en: { justNow: 'Now', m: 'm', h: 'h', d: 'd' },
  };

  const REL_TIME_PREFIX_RE = /^(?:剛剛|刚刚|Now|\d+(?:分鐘|分钟|小時|小时|天|m|h|d)|\d{2}-\d{2}(?:-\d{2})?) · /i;
  const EXACT_TIME_PREFIX_RE = /^\d{2}-\d{2} \d{2}:\d{2}(?:丨.*)?$|^\d{4}-\d{2}-\d{2}(?:丨.*)?$/;
  const SEARCH_HIGHLIGHT_RE = /#([^#\[\]]+)\[搜索高亮\]#/g;

  const config = parseConfig();
  let modified = false;

  // ==================== 路由分发 ====================
  const handlers = [
    ['/system/service/ui/config', cleanUiConfig],
    ['/system_service/config', cleanSystemConfig],
    ['/system_service/splash_config', disableSplashAds],
    ['/note/widgets', cleanNoteWidgets],
    ['/user/followings/followfeed', cleanFollowingsFeed],
    ['/followfeed', cleanFollowFeedV4],
    ['/recommend/user/follow_recommend', cleanUserRecommend],
    ['/homefeed', cleanHomeFeed],
    ['/search/notes', filterSearchNotes],
    ['/note/imagefeed', processImageFeed],
    ['/note/feed', processImageFeed],
    ['/note/live_photo/save', processLivePhotoSave],
    ['/v3/note/videofeed', processVideoFeedV3],
    ['/v4/note/videofeed', processVideoFeedV4],
    ['/v10/note/video/save', processVideoSave],
    ['/v5/note/comment/list', processComments],
    ['/v3/note/comment/sub_comments', processComments],
    ['/v1/interaction/comment/video/download', processCommentVideoDownload],
  ];

  for (const [pattern, handler] of handlers) {
    if (url.includes(pattern)) {
      try {
        if (handler(obj) !== false) {
          modified = true;
        }
      } catch (e) {
        console.log('[xhs] handler error (' + pattern + '): ' + e.message);
      }
      break;
    }
  }

  $done(modified ? { body: JSON.stringify(obj) } : {});

  // ==================== 参数解析 ====================
  function parseConfig() {
    let raw = {};
    if (typeof $argument === 'object' && $argument !== null) {
      raw = $argument;
    } else if (typeof $argument === 'string' && $argument.trim()) {
      const text = $argument.trim();
      if (text.startsWith('{')) {
        raw = safeJsonParse(text, {});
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

    const parseFeedTime = (val) => {
      if (val === false || val === 'false') return 'off';
      const s = typeof val === 'string' ? val.trim() : '';
      if (s === '关闭' || s.toLowerCase() === 'off') return 'off';
      if (s === '标题前精确时间' || s.toLowerCase() === 'title') return 'title';
      return 'nickname';
    };

    const parseImageQuality = (val) => {
      const s = typeof val === 'string' ? val.trim() : '';
      if (s === '原图PNG' || s.toLowerCase() === 'original') return 'original';
      if (s === '默认不增强' || s.toLowerCase() === 'default') return 'default';
      return 'high';
    };

    return {
      feedTime: parseFeedTime(raw.feed_time),
      blockVideo: toBool(raw.block_video, false),
      blockHot: toBool(raw.block_hot, false),
      emojiToPic: toBool(raw.emoji_to_pic, true),
      imageQuality: parseImageQuality(raw.image_quality),
      removeSearchHighlight: toBool(raw.remove_search_highlight, false),
    };
  }

  // ==================== 原生持久化缓存（有界 + TTL） ====================
  function safeJsonParse(str, fallback) {
    if (!str || typeof str !== 'string') return fallback;
    try {
      return JSON.parse(str);
    } catch (_) {
      return fallback;
    }
  }

  function readStore(key, fallback) {
    try {
      const val = $persistentStore.read(key);
      return val ? safeJsonParse(val, fallback) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      $persistentStore.write(JSON.stringify(value), key);
    } catch (e) {
      console.log('[xhs] store write failed (' + key + '): ' + e.message);
    }
  }

  function readTimedList(key) {
    const now = Date.now();
    const list = readStore(key, []);
    if (!Array.isArray(list)) return [];
    return list
      .filter((item) => item && typeof item === 'object' && Number.isFinite(item.time) && item.time <= now + 5 * 60 * 1000 && now - item.time < CACHE_TTL_MS)
      .slice(-MAX_CACHE_ENTRIES);
  }

  function mergeTimedList(key, additions, idFn) {
    if (!additions.length) return;
    let list = readTimedList(key);
    for (const entry of additions) {
      const id = idFn(entry);
      list = list.filter((old) => idFn(old) !== id);
      list.push(entry);
    }
    writeStore(key, list.slice(-MAX_CACHE_ENTRIES));
  }

  // ==================== 工具函数 ====================
  function isUrlExpired(targetUrl) {
    if (typeof targetUrl !== 'string' || !targetUrl) return true;
    const match = targetUrl.match(/[?&]x-expires?=(\d+)/i);
    if (!match) return false;
    const expireTs = parseInt(match[1], 10);
    const nowTs = Math.floor(Date.now() / 1000);
    return nowTs >= expireTs - 30;
  }

  function selectBestStream(h265List, h264List) {
    const sortStream = (a, b) => {
      const resA = (a.width || 0) * (a.height || 0);
      const resB = (b.width || 0) * (b.height || 0);
      if (resB !== resA) return resB - resA;
      return (b.avg_bitrate || b.video_bitrate || 0) - (a.avg_bitrate || a.video_bitrate || 0);
    };
    const pick = (list) => {
      if (!Array.isArray(list) || !list.length) return null;
      const valid = list.filter((v) => v && typeof v.master_url === 'string' && v.master_url.length > 0);
      if (!valid.length) return null;
      valid.sort(sortStream);
      return valid[0];
    };
    return pick(h265List) || pick(h264List);
  }

  function unlockMediaSave(item) {
    if (!item || !item.media_save_config) return;
    item.media_save_config.disable_save = false;
    item.media_save_config.disable_watermark = true;
    item.media_save_config.disable_weibo_cover = true;
  }

  function enableFunctionSwitch(item, types) {
    if (!Array.isArray(item && item.function_switch)) return;
    for (const sw of item.function_switch) {
      if (sw && types.includes(sw.type)) {
        sw.enable = true;
        if (sw.reason !== undefined) delete sw.reason;
      }
    }
  }

  function ensureDownloadEntry(item) {
    const entries = item && item.share_info && item.share_info.function_entries;
    if (!Array.isArray(entries) || !entries.length) return;
    const idx = entries.findIndex((e) => e && e.type === 'video_download');
    if (idx === -1) {
      entries.unshift({ type: 'video_download' });
    } else if (idx > 0) {
      const entry = entries.splice(idx, 1)[0];
      entries.unshift(entry);
    }
  }

  function addCopyPermission(item) {
    const options = item && item.note_text_press_options;
    if (!Array.isArray(options)) return;
    if (!options.some((opt) => opt && opt.key === 'copy')) {
      options.push({ key: 'copy', extra: '' });
    }
  }

  function removeRedId(node) {
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) removeRedId(node[i]);
    } else if (node && typeof node === 'object') {
      if (Object.prototype.hasOwnProperty.call(node, 'red_id')) {
        delete node.red_id;
      }
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        removeRedId(node[keys[i]]);
      }
    }
  }

  function enhanceImageUrl(str) {
    if (typeof str !== 'string' || !str.includes('imageView2/2')) return str;
    if (config.imageQuality === 'original') {
      return str.replace(IMAGE_ENHANCE_RE.ORIGINAL, '?imageView2/0/format/png&redImage/frame/0');
    }
    return str
      .replace(IMAGE_ENHANCE_RE.WIDTH, 'imageView2/2/w/2160/format')
      .replace(IMAGE_ENHANCE_RE.HEIGHT, 'imageView2/2/h/2160/format');
  }

  function enhanceImagesNode(node) {
    if (typeof node === 'string') return enhanceImageUrl(node);
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        node[i] = enhanceImagesNode(node[i]);
      }
      return node;
    }
    if (node && typeof node === 'object') {
      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        node[k] = enhanceImagesNode(node[k]);
      }
    }
    return node;
  }

  function enhanceImagesList(imagesList) {
    if (!Array.isArray(imagesList) || config.imageQuality === 'default') return imagesList;
    return enhanceImagesNode(imagesList);
  }

  // ==================== 界面配置 / 开屏 / 小部件 ====================
  function cleanUiConfig(dataObj) {
    let changed = false;
    const d = dataObj && dataObj.data;
    if (d && d.sideConfigHomepage && d.sideConfigHomepage.componentConfig && d.sideConfigHomepage.componentConfig.sidebar_config_cny_2025) {
      d.sideConfigHomepage.componentConfig.sidebar_config_cny_2025 = {};
      changed = true;
    }
    if (d && d.sideConfigPersonalPage && d.sideConfigPersonalPage.componentConfig && d.sideConfigPersonalPage.componentConfig.sidebar_config_cny_2025) {
      d.sideConfigPersonalPage.componentConfig.sidebar_config_cny_2025 = {};
      changed = true;
    }
    return changed;
  }

  function cleanSystemConfig(dataObj) {
    if (!dataObj || !dataObj.data) return false;
    const keys = ['app_theme', 'loading_img', 'splash', 'store'];
    for (const k of keys) delete dataObj.data[k];
    return true;
  }

  function disableSplashAds(dataObj) {
    const groups = dataObj && dataObj.data && dataObj.data.ads_groups;
    if (!Array.isArray(groups) || !groups.length) return false;
    for (const group of groups) {
      group.start_time = SPLASH_2090_START;
      group.end_time = SPLASH_2090_END;
      if (Array.isArray(group.ads)) {
        for (const ad of group.ads) {
          ad.start_time = SPLASH_2090_START;
          ad.end_time = SPLASH_2090_END;
        }
      }
    }
    return true;
  }

  function cleanNoteWidgets(dataObj) {
    const d = dataObj && dataObj.data;
    if (!d) return false;
    const keys = ['cooperate_binds', 'generic', 'note_next_step', 'widget_list', 'widgets_nbb', 'widgets_ncb', 'widgets_ndb'];
    for (const k of keys) delete d[k];
    if (Array.isArray(d.image_stickers)) {
      for (const item of d.image_stickers) {
        const floating = item && item.stickers && item.stickers.floating;
        if (Array.isArray(floating)) {
          item.stickers.floating = floating.filter((s) => s && s.type !== 'aitext');
        }
      }
    }
    return true;
  }

  // ==================== 关注页与推荐用户 ====================
  function cleanFollowingsFeed(dataObj) {
    const items = dataObj && dataObj.data && dataObj.data.items;
    if (!Array.isArray(items) || !items.length) return false;
    dataObj.data.items = items.filter((i) => i && i.recommend_reason === 'friend_post');
    return true;
  }

  function cleanFollowFeedV4(dataObj) {
    const items = dataObj && dataObj.data && dataObj.data.items;
    if (!Array.isArray(items) || !items.length) return false;
    dataObj.data.items = items.filter((i) => !i || i.recommend_reason !== 'recommend_user');
    return true;
  }

  function cleanUserRecommend(dataObj) {
    const d = dataObj && dataObj.data;
    if (d && d.title === '你可能感兴趣的人' && Array.isArray(d.rec_users) && d.rec_users.length > 0) {
      dataObj.data = {};
      return true;
    }
    return false;
  }

  // ==================== 首页信息流净化 + 发布时间 ====================
  function detectHomefeedLang() {
    let acceptLang = '';
    if (typeof $request !== 'undefined' && $request && $request.headers) {
      acceptLang = ($request.headers['Accept-Language'] || $request.headers['accept-language'] || '').toLowerCase();
    }
    const zhIdx = acceptLang.search(/\bzh\b/);
    const enIdx = acceptLang.search(/\ben\b/);
    if (enIdx !== -1 && (zhIdx === -1 || enIdx < zhIdx)) return 'en';
    const firstZh = acceptLang.match(/\bzh(-[a-z]+)*\b/);
    if (firstZh && firstZh[0].includes('hant')) return 'zh-Hant';
    return 'zh-Hans';
  }

  function decodeNoteTimestamp(noteId) {
    return new Date(parseInt(noteId.slice(0, 8), 16) * 1000);
  }

  function formatRelativeTime(d, now, lang) {
    const diffMins = Math.floor((now - d) / 60000);
    if (diffMins < 5) return lang.justNow;
    if (diffMins < 60) return diffMins + lang.m;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return diffHours + lang.h;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return diffDays + lang.d;

    const pad = (n) => String(n).padStart(2, '0');
    const monthDay = pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    if (d.getFullYear() !== now.getFullYear()) {
      return String(d.getFullYear()).slice(-2) + '-' + monthDay;
    }
    return monthDay;
  }

  function formatExactTime(d, thisYear) {
    const pad = (n) => String(n).padStart(2, '0');
    if (d.getFullYear() === thisYear) {
      return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function applyHomefeedTime(item, now, lang) {
    if (!item || item.model_type !== 'note') return;
    if (!item.id || !/^[a-f0-9]{24}$/i.test(item.id)) return;
    const d = decodeNoteTimestamp(item.id);
    if (isNaN(d.getTime())) return;

    if (config.feedTime === 'nickname') {
      if (item.user && typeof item.user.nickname === 'string' && item.user.nickname && !REL_TIME_PREFIX_RE.test(item.user.nickname)) {
        item.user.nickname = formatRelativeTime(d, now, lang) + ' · ' + item.user.nickname;
      }
    } else if (config.feedTime === 'title') {
      const exact = formatExactTime(d, now.getFullYear());
      for (const field of ['display_title', 'title', 'name']) {
        if (item[field] === undefined || item[field] === null) continue;
        const title = String(item[field]).trim();
        if (EXACT_TIME_PREFIX_RE.test(title)) continue;
        item[field] = title ? exact + '丨' + title : exact;
      }
    }
  }

  function isHotRecommend(item) {
    const rec = (item && item.recommend) || {};
    if (rec.type === 'hot_reason') return true;
    if (rec.desc === '热点') return true;
    if (typeof rec.track_id === 'string' && /(?:^|_)hotspot/i.test(rec.track_id)) return true;
    if (typeof rec.icon === 'string' && rec.icon !== '') return true;
    if (item && item.rec_extra_info) {
      const extra = typeof item.rec_extra_info === 'string'
        ? safeJsonParse(item.rec_extra_info, {})
        : item.rec_extra_info;
      if (extra && extra.hotEventId) return true;
    }
    return false;
  }

  function cleanHomeFeed(dataObj) {
    if (!dataObj || !Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    const now = new Date();
    const lang = HOMEFEED_TIME_I18N[detectHomefeedLang()];
    const newItems = [];

    for (const item of dataObj.data) {
      if (!item) continue;
      if (item.model_type === 'live_v2') continue;
      if (item.ads_info) continue;
      if (item.ad && item.ad.track_id) continue;
      if (item.card_icon) continue;
      if (Array.isArray(item.note_attributes) && item.note_attributes.includes('goods')) continue;
      if (item.has_related_goods === true) continue;
      if (config.blockVideo && item.type !== 'normal') continue;
      if (config.blockHot && isHotRecommend(item)) continue;

      if (item.related_ques) delete item.related_ques;
      if (config.feedTime !== 'off') applyHomefeedTime(item, now, lang);
      newItems.push(item);
    }

    dataObj.data = newItems;
    return true;
  }

  function filterSearchNotes(dataObj) {
    const items = dataObj && dataObj.data && dataObj.data.items;
    if (!Array.isArray(items) || !items.length) return false;
    dataObj.data.items = items.filter((i) => i && i.model_type === 'note');
    return true;
  }

  // ==================== 图文 / Live Photo / 视频去水印与增强 ====================
  function processImageFeed(dataObj) {
    if (!dataObj || !Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    const now = Date.now();
    const liveAdditions = [];

    for (const group of dataObj.data) {
      if (!group || !Array.isArray(group.note_list)) continue;
      for (let i = 0; i < group.note_list.length; i++) {
        const item = group.note_list[i];
        if (!item) continue;
        unlockMediaSave(item);
        ensureDownloadEntry(item);
        enableFunctionSwitch(item, ['image_download', 'video_download']);
        addCopyPermission(item);
        if (Array.isArray(item.hash_tag)) {
          item.hash_tag = item.hash_tag.filter((tag) => tag && tag.type !== 'interact_vote');
        }

        if (Array.isArray(item.images_list)) {
          for (const pic of item.images_list) {
            if (!pic || !pic.live_photo_file_id) continue;
            const media = pic.live_photo && pic.live_photo.media;
            const stream = media && media.stream;
            const best = selectBestStream(stream && stream.h265, stream && stream.h264);
            if (best && best.master_url) {
              liveAdditions.push({
                noteId: item.id || '',
                fileId: pic.live_photo_file_id,
                videoId: (media && media.video_id) || '',
                url: best.master_url,
                time: now,
              });
            }
          }
          if (config.imageQuality !== 'default') {
            item.images_list = enhanceImagesList(item.images_list);
          }
        }
      }
    }

    if (liveAdditions.length) {
      mergeTimedList(CACHE_KEYS.LIVE_PHOTO, liveAdditions, (x) => x.fileId + '|' + x.videoId);
    }
    return true;
  }

  function processLivePhotoSave(dataObj) {
    const cache = readTimedList(CACHE_KEYS.LIVE_PHOTO);
    const valid = cache.filter((entry) => entry && entry.fileId && !isUrlExpired(entry.url));
    if (!valid.length) return false;

    if (dataObj && dataObj.data && Array.isArray(dataObj.data.datas) && dataObj.data.datas.length > 0) {
      let replaced = false;
      for (const target of dataObj.data.datas) {
        if (!target || !target.file_id) continue;
        const match =
          valid.find((e) => e.fileId === target.file_id && (!target.video_id || e.videoId === target.video_id)) ||
          valid.find((e) => e.fileId === target.file_id);
        if (match && match.url) {
          target.url = match.url;
          replaced = true;
        }
      }
      return replaced;
    }

    const noteIdMatch = url.match(/[?&]note_id=([^&#]+)/i);
    let reqNoteId = '';
    if (noteIdMatch) {
      try {
        reqNoteId = decodeURIComponent(noteIdMatch[1]);
      } catch (_) {
        reqNoteId = noteIdMatch[1];
      }
    }
    const latestNoteId = valid[valid.length - 1].noteId || '';
    const scoped = reqNoteId
      ? valid.filter((e) => e.noteId === reqNoteId)
      : latestNoteId
        ? valid.filter((e) => e.noteId === latestNoteId)
        : valid;
    const fallbackItems = scoped.length ? scoped : valid.slice(-1);

    dataObj.code = 0;
    dataObj.success = true;
    dataObj.msg = '成功';
    dataObj.data = {
      datas: fallbackItems.map((e) => ({ file_id: e.fileId, video_id: e.videoId, url: e.url })),
    };
    return true;
  }

  function processVideoFeedV3(dataObj) {
    if (!dataObj || !Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    for (const item of dataObj.data) {
      unlockMediaSave(item);
      enableFunctionSwitch(item, ['video_download']);
      ensureDownloadEntry(item);
    }
    return true;
  }

  function processVideoFeedV4(dataObj) {
    if (!dataObj || !Array.isArray(dataObj.data) || !dataObj.data.length) return false;
    const now = Date.now();
    const videoAdditions = [];
    const kept = [];

    for (const item of dataObj.data) {
      if (!item) continue;
      // 过滤视频流中混入的广告或非笔记卡片
      if (item.model_type && item.model_type !== 'note') continue;
      if (item.ad) continue;

      unlockMediaSave(item);
      enableFunctionSwitch(item, ['video_download']);
      ensureDownloadEntry(item);

      const stream = item.video_info_v2 && item.video_info_v2.media && item.video_info_v2.media.stream;
      const best = selectBestStream(stream && stream.h265, stream && stream.h264);
      if (item.id && best && best.master_url) {
        videoAdditions.push({ id: item.id, url: best.master_url, time: now });
      }
      kept.push(item);
    }

    dataObj.data = kept;
    if (videoAdditions.length) {
      mergeTimedList(CACHE_KEYS.VIDEO_FEED, videoAdditions, (x) => x.id);
    }
    return true;
  }

  function processVideoSave(dataObj) {
    const d = dataObj && dataObj.data;
    if (!d) return false;
    let changed = false;

    if (d.note_id) {
      const cache = readTimedList(CACHE_KEYS.VIDEO_FEED);
      const match = cache.find((entry) => entry.id === d.note_id && !isUrlExpired(entry.url));
      if (match && match.url) {
        d.download_url = match.url;
        changed = true;
      }
    }

    if (d.disable) {
      delete d.disable;
      delete d.msg;
      d.status = 2;
      changed = true;
    }
    return changed;
  }

  // ==================== 评论区去水印 / 表情包转图 / 视频与实况提取 ====================
  function processSingleComment(comment, livePhotos, commentVideos) {
    if (!comment || typeof comment !== 'object') return;

    if (config.emojiToPic) {
      if (comment.comment_type === 3) comment.comment_type = 2;
      if (comment.media_source_type === 1) comment.media_source_type = 0;
    }

    if (config.removeSearchHighlight) {
      if (comment.hash_tags) delete comment.hash_tags;
      if (typeof comment.content === 'string' && comment.content.includes('[搜索高亮]')) {
        comment.content = comment.content.replace(SEARCH_HIGHLIGHT_RE, '$1');
      }
    }

    if (Array.isArray(comment.pictures)) {
      for (const pic of comment.pictures) {
        if (!pic || !pic.video_id || !pic.video_info) continue;
        const picObj = safeJsonParse(pic.video_info, null);
        const best = selectBestStream(picObj && picObj.stream && picObj.stream.h265, picObj && picObj.stream && picObj.stream.h264);
        if (best && best.master_url) {
          livePhotos.push({ videoId: pic.video_id, videoUrl: best.master_url });
        }
      }
    }

    if (Array.isArray(comment.videos)) {
      for (const video of comment.videos) {
        if (!video || !video.video_id || !video.video_info) continue;
        const videoObj = safeJsonParse(video.video_info, null);
        const best = selectBestStream(videoObj && videoObj.stream && videoObj.stream.h265, videoObj && videoObj.stream && videoObj.stream.h264);
        if (best && best.master_url) {
          commentVideos.push({ videoId: video.video_id, videoUrl: best.master_url });
        }
      }
    }
  }

  function mergeNoteScopedCache(key, noteId, items) {
    if (!items.length) return;
    const prev = readStore(key, null);
    let combined = items;
    if (prev && prev.noteId === noteId && Array.isArray(prev.items)) {
      combined = prev.items.concat(items);
    }
    const map = new Map();
    for (const entry of combined) {
      if (!entry || !entry.videoId) continue;
      if (map.has(entry.videoId)) map.delete(entry.videoId);
      map.set(entry.videoId, entry);
    }
    const deduped = Array.from(map.values()).slice(-MAX_COMMENT_ENTRIES);
    writeStore(key, { noteId: noteId, items: deduped });
  }

  function processComments(dataObj) {
    if (!dataObj || !dataObj.data) return false;
    removeRedId(dataObj.data);

    const comments = dataObj.data.comments;
    if (!Array.isArray(comments) || !comments.length) return true;

    let noteId = comments[0] && comments[0].note_id ? String(comments[0].note_id) : '';
    if (!noteId) {
      const m = url.match(/[?&]note_id=([^&#]+)/i);
      if (m) {
        try {
          noteId = decodeURIComponent(m[1]);
        } catch (_) {
          noteId = m[1];
        }
      }
    }
    const livePhotos = [];
    const commentVideos = [];

    for (const comment of comments) {
      processSingleComment(comment, livePhotos, commentVideos);
      if (Array.isArray(comment && comment.sub_comments)) {
        for (const sub of comment.sub_comments) {
          processSingleComment(sub, livePhotos, commentVideos);
        }
      }
    }

    if (livePhotos.length) mergeNoteScopedCache(CACHE_KEYS.COMMENT_LIVE_PHOTO, noteId, livePhotos);
    if (commentVideos.length) mergeNoteScopedCache(CACHE_KEYS.COMMENT_VIDEOS, noteId, commentVideos);
    return true;
  }

  function processCommentVideoDownload(dataObj) {
    const video = dataObj && dataObj.data && dataObj.data.video;
    if (!video || !video.video_id) return false;
    const targetId = video.video_id;

    for (const key of [CACHE_KEYS.COMMENT_LIVE_PHOTO, CACHE_KEYS.COMMENT_VIDEOS]) {
      const cache = readStore(key, null);
      if (!cache || !Array.isArray(cache.items)) continue;
      const hit = cache.items.find((e) => e && e.videoId === targetId && !isUrlExpired(e.videoUrl));
      if (hit && hit.videoUrl) {
        video.video_url = hit.videoUrl;
        return true;
      }
    }
    return false;
  }
})();
