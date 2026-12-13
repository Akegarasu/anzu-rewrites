// @module-id: x
// @from-upstream: devchristian1337-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/devchristian1337/X/devchristian1337_x-adblock.js
// @upstream-sha256: dd78f9cdd1d4790f631f2a69408c14295a7edbe33268cabfc5ddcb395078e016
// @audited-at: 2026-12-12
// @local-patches: 1) 以 devchristian1337 零依赖递归 entries 过滤引擎为基座，融合 fmz200 的 TweetDetail 子项 entryId/itemContent 推广检查并扩展至 UserTweets/SearchTimeline 与 TimelineAddToModule(moduleItems)；2) 合并 sooyaaabo/fmz200 的 PinnedTimelines 72 项话题标签定制并剥离 12KB Env() 垫片；3) 修复 resolveTimelineToken 缺失匹配崩溃及美式橄榄球/家居园艺 tab_label 冲突；4) pinned_tags 留空或无有效匹配时原样透传，避免清空用户自固定列表。

'use strict';

(function () {
  const url = typeof $request !== 'undefined' && $request && $request.url ? String($request.url) : '';
  const rawBody = typeof $response !== 'undefined' && $response ? $response.body : null;
  if (!url || rawBody == null) {
    $done({});
    return;
  }

  const text = typeof rawBody === 'string'
    ? rawBody
    : (typeof TextDecoder === 'function' ? new TextDecoder('utf-8').decode(rawBody) : '');
  if (!text) {
    $done({});
    return;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    console.log('[x] JSON parse failed: ' + e.message);
    $done({});
    return;
  }

  if (!data || typeof data !== 'object') {
    $done({});
    return;
  }

  const config = parseConfig();

  if (/\/PinnedTimelines(?:\?|$)/i.test(url)) {
    const customResp = buildPinnedTimelinesResponse(config.pinnedTags);
    $done(customResp ? { body: JSON.stringify(customResp) } : {});
    return;
  }

  const stats = { removed: 0, changed: 0 };
  walkEntries(data, config, stats, 0);

  if (stats.removed === 0 && stats.changed === 0) {
    $done({});
    return;
  }
  $done({ body: JSON.stringify(data) });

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
      removePromoted: toBool(raw.remove_promoted, true),
      removeAdCarousels: toBool(raw.remove_ad_carousels, true),
      removeWhoToFollow: toBool(raw.remove_who_to_follow, false),
      removeMessagePrompt: toBool(raw.remove_message_prompt, false),
      pinnedTags: typeof raw.pinned_tags === 'string' ? raw.pinned_tags.trim() : '',
    };
  }

  // ==================== GraphQL 时间线广告过滤 ====================
  function hasPromotedMetadata(itemContent) {
    return Boolean(
      itemContent &&
      typeof itemContent === 'object' &&
      Object.prototype.hasOwnProperty.call(itemContent, 'promotedMetadata')
    );
  }

  function filterModuleItems(items) {
    const kept = [];
    let removedCount = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || typeof item !== 'object') {
        kept.push(item);
        continue;
      }
      const itemId = String(item.entryId || '').toLowerCase();
      if (itemId.startsWith('cursor-')) {
        kept.push(item);
        continue;
      }
      const inner = (item.item && item.item.itemContent) || item.itemContent;
      if (itemId.includes('promoted') || hasPromotedMetadata(inner)) {
        removedCount += 1;
        continue;
      }
      kept.push(item);
    }
    return { kept, removedCount };
  }

  function processEntry(entry, cfg) {
    if (!entry || typeof entry !== 'object') return 'keep';
    const id = String(entry.entryId || '').toLowerCase();
    const content = entry.content && typeof entry.content === 'object' ? entry.content : {};

    // 严格保护分页游标
    if (id.startsWith('cursor-')) return 'keep';

    if (cfg.removePromoted) {
      if (id.startsWith('promoted') || id.includes('promoted-tweet')) return 'drop';
      if (hasPromotedMetadata(content.itemContent)) return 'drop';
    }

    if (cfg.removeAdCarousels && content.displayType === 'Carousel') {
      return 'drop';
    }

    if (cfg.removeWhoToFollow && (id.startsWith('who-to-follow') || id.startsWith('whotofollow'))) {
      return 'drop';
    }

    if (
      cfg.removeMessagePrompt &&
      (id.startsWith('messageprompt') || id.startsWith('message-prompt') || id.startsWith('messages-'))
    ) {
      return 'drop';
    }

    // 过滤对话/推荐模块内部嵌套的推广条目（兼容 HomeTimeline 与 TweetDetail 结构）
    if (cfg.removePromoted && Array.isArray(content.items)) {
      const { kept, removedCount } = filterModuleItems(content.items);
      if (removedCount > 0) {
        if (kept.length === 0) return 'drop';
        content.items = kept;
        return 'filtered';
      }
    }

    return 'keep';
  }

  function walkEntries(node, cfg, st, depth) {
    if (!node || typeof node !== 'object' || depth > 12) return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        walkEntries(node[i], cfg, st, depth + 1);
      }
      return;
    }
    const keys = Object.keys(node);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const value = node[key];
      if (key === 'entries' && Array.isArray(value)) {
        const kept = [];
        for (let j = 0; j < value.length; j++) {
          const verdict = processEntry(value[j], cfg);
          if (verdict === 'drop') {
            st.removed += 1;
          } else {
            if (verdict === 'filtered') st.changed += 1;
            kept.push(value[j]);
          }
        }
        node[key] = kept;
      } else if (key === 'moduleItems' && Array.isArray(value) && cfg.removePromoted) {
        const { kept, removedCount } = filterModuleItems(value);
        if (removedCount > 0) {
          st.removed += removedCount;
          node[key] = kept;
        }
      } else if (key !== 'entry') {
        walkEntries(value, cfg, st, depth + 1);
      }
    }
  }

  // ==================== PinnedTimelines 自定义首页顶部标签 ====================
  function buildPinnedTimelinesResponse(selectionInput) {
    if (!selectionInput) return null;

    const tokens = selectionInput
      .split(/[\n,，|]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!tokens.length) return null;

    const allTimelines = getAllTopicTimelines();
    const index = buildTimelineIndex(allTimelines);

    const pinned = [];
    const seenTags = new Set();
    for (const token of tokens) {
      const timeline = resolveTimelineToken(token, index);
      if (!timeline || seenTags.has(timeline.tag)) continue;
      seenTags.add(timeline.tag);
      pinned.push(timeline);
    }

    // 无任何有效匹配时原样透传，绝不误清空用户原有固定标签
    if (!pinned.length) return null;

    return {
      data: {
        pinned_timelines: {
          pinned_timelines: pinned,
        },
      },
    };
  }

  function buildTimelineIndex(list) {
    const idx = {
      tab_label: Object.create(null),
      name: Object.create(null),
      tag: Object.create(null),
      scribe: Object.create(null),
    };
    const add = (bucket, key, item) => {
      const norm = String(key || '').trim().toLowerCase();
      if (!norm) return;
      if (!bucket[norm]) bucket[norm] = [];
      bucket[norm].push(item);
    };
    for (const item of list) {
      add(idx.tab_label, item.tab_label, item);
      add(idx.name, item.name, item);
      add(idx.tag, item.tag, item);
      add(idx.scribe, item.scribe, item);
    }
    return idx;
  }

  function resolveTimelineToken(token, idx) {
    const norm = String(token || '').trim().toLowerCase();
    if (!norm) return null;
    const buckets = [idx.tab_label[norm], idx.name[norm], idx.tag[norm], idx.scribe[norm]];
    for (const matches of buckets) {
      if (Array.isArray(matches) && matches.length > 0) {
        return matches[0];
      }
    }
    return null;
  }

  function getAllTopicTimelines() {
    // [tag, icon_name, name, tab_label, description?]
    const raw = [
      ['1925952771733262336', 'topic_politics', '政治', '政治', 'Politics, Government, Elections, Policy, Congress'],
      ['1925952876284727296', 'topic_business', '股票与经济', '股票', 'Interest Rates, Federal Reserve, Bonds, Options, Futures, Employment, Energy, Oil, Stocks, Macroeconomics, Economy'],
      ['1925949659857530880', 'topic_business', '商业与金融', '商业', 'Business & Finance, Economy, Markets, Investing, Corporate'],
      ['1925949744683114496', 'topic_science', '科学', '科学', 'Science, Research, Discovery, Biology, Physics'],
      ['1925953013547450368', 'topic_ai', '人工智能', 'AI', 'Artificial Intelligence, AI, Machine Learning, ChatGPT, LLM'],
      ['1925949693290295298', 'topic_crypto', '加密货币', '加密', 'Cryptocurrency, Crypto, Bitcoin, Ethereum, Blockchain'],
      ['1925949634972626944', 'topic_news', '新闻', '新闻', 'News, Breaking News, Headlines, Journalism, Current Events'],
      ['1925952988486447104', 'topic_biz_finance', '个人理财', '金融', 'Personal Finance, Budgeting, Saving, Money, Investing'],
      ['1925953040130953216', 'topic_software', '软件开发', '软件', 'Software Development, Programming, Coding, Developer, Open Source'],
      ['1925949452197478400', 'topic_sports', '体育', '体育'],
      ['1925949722688126976', 'topic_technology', '科技', '科技'],
      ['1925949898106540032', 'topic_art', '艺术', '艺术'],
      ['1925949788068909057', 'topic_movies_tv', '电影与电视', '电影与电视'],
      ['1925949766673797120', 'topic_gaming', '游戏', '游戏'],
      ['1925950554133446656', 'topic_football', '美式橄榄球', '美式橄榄球'],
      ['1925949503837798401', 'topic_anime', '动漫', '动漫'],
      ['1925949812844769280', 'topic_travel', '旅行', '旅行'],
      ['1925949835649126400', 'topic_food', '美食与饮品', '美食'],
      ['1925950576740675584', 'topic_baseball', '棒球', '棒球'],
      ['1925950530842464256', 'topic_basketball', '篮球', '篮球'],
      ['1925950199861538818', 'topic_beauty', '美妆', '美妆'],
      ['1925950713982537888', 'topic_boxing', '拳击', '拳击'],
      ['1925950498420469760', 'topic_soccer', '足球', '足球'],
      ['1925950361245786112', 'topic_education', '职业', '职业'],
      ['1925950007624028160', 'topic_racing_car', '汽车', '汽车'],
      ['1925950249245282304', 'topic_pets', '宠物', '宠物'],
      ['1925949555071176704', 'topic_celebrity', '名人', '名人'],
      ['1925949604224196608', 'topic_music', '音乐', '音乐'],
      ['1925952353485602816', 'topic_music', '乡村音乐', '乡村音乐'],
      ['1925950383899267072', 'topic_dance', '舞蹈', '舞蹈'],
      ['1925950276835454977', 'topic_relationship', '恋爱与交友', '恋爱'],
      ['1925954681496322048', 'topic_design', '设计', '设计'],
      ['1925950405709631490', 'topic_education', '教育', '教育'],
      ['1925952257893257217', 'topic_music', '电子音乐', '电音'],
      ['1925952916411564032', 'topic_business', '创业公司', '创业公司'],
      ['1925950783448576000', 'topic_gaming', '电子竞技', '电子竞技'],
      ['1925954059338493952', 'topic_family', '婚姻与家庭', '家庭'],
      ['1925949932181082112', 'topic_fashion_beauty', '时尚', '时尚'],
      ['1925952179791151105', 'topic_music', '流行音乐', '流行音乐'],
      ['1925950690574180352', 'topic_golf', '高尔夫', '高尔夫'],
      ['1925952056088530944', 'topic_music', '韩流音乐', '韩流音乐'],
      ['1925949876694556672', 'topic_memes', '表情包', '表情包'],
      ['1925949856834588672', 'topic_health', '健康与健身', '健康'],
      ['1925950600140718080', 'topic_boxing', '综合格斗与摔跤', '摔跤'],
      ['1943810034309246976', 'topic_racing_car', '赛车与汽车运动', '赛车'],
      ['1925950100397793280', 'topic_racing_bike', '摩托车', '摩托车'],
      ['1925950228047216640', 'topic_nature', '自然与户外', '自然'],
      ['1925950813043662848', 'topic_hockey', '冰球', '曲棍球'],
      ['1943811470724153345', 'topic_sports', '奥运会', '奥运会'],
      ['1925954143472017408', 'topic_photography', '摄影', '照片'],
      ['1925950433807175680', 'topic_podcasts', '播客', '播客'],
      ['1925952947197784064', 'topic_realestate', '房地产', '房地产'],
      ['1925953169307189248', 'topic_technology', '机器人', '机器人'],
      ['1925952228818354177', 'topic_music', '摇滚', '摇滚'],
      ['1925950895595876352', 'topic_football', '橄榄球', '橄榄球'],
      ['1925949979966701568', 'topic_shopping', '购物', '购物'],
      ['1925950954962096130', 'topic_skiing', '冰雪运动', '冰雪运动'],
      ['1925953141452718081', 'topic_space', '太空', '太空'],
      ['1925950625835008001', 'topic_sports', '网球', '网球'],
      ['1925950341452845057', 'topic_home', '家居园艺', '家居'],
      ['1925950653035151360', 'topic_cricket', '板球', '板球'],
      ['1925950746756800513', 'topic_racing_car', '一级方程式', 'F1'],
      ['1925950926910582786', 'topic_cycling', '骑行', '骑行'],
      ['1925952123960709120', 'topic_music', 'J-Pop', 'J-Pop'],
      ['1925952145615974400', 'topic_music', '音乐会', '音乐会'],
      ['1925952203962896384', 'topic_music', '嘻哈', '嘻哈'],
      ['1925952300213768192', 'topic_music', '爵士乐', '爵士乐'],
      ['1925952744239620096', 'topic_news', '犯罪', '犯罪'],
      ['1925952820714332161', 'topic_politics', '选举', '选举'],
      ['1925953107038519296', 'topic_science', '生物技术', '生物技术'],
      ['1925953421338726400', 'topic_health', '心理健康', '心理健康'],
      ['1925954197326831616', 'topic_art', '数字艺术', '数字艺术'],
    ];
    return raw.map(([tag, icon_name, name, tab_label, description]) => {
      const obj = {
        __typename: 'TagPinnedTimeline',
        icon_name,
        name,
        scribe: tag,
        tab_label,
        tag,
      };
      if (description) obj.description = description;
      return obj;
    });
  }
})();
