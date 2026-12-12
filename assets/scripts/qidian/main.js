// @module-id: qidian
// @from-upstream: app2smile-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/ddgksf2013/qidian/app2smile_qidian.js
// @upstream-sha256: e599a063040ecb222ad5d4f8666157ef1ee31495aef6d87fb13453dce46f5c19
// @audited-at: 2026-12-12
// @local-patches: 1) 移除全部 8 处 $notification.post 报错弹窗并修复空 body 缺 return 导致的崩溃；2) 合并 Kelee 2026 client/getconf（WolfEye/TeenShowFreq/ActivityPopup/ActivityIcon/LuckBag/ActivityPageBackPushNoticeFrequency）与 zirawell toolbar/getaccountpage 清理；3) 保留 app2smile 禁止冷启动跳转精选页（deeplink/geturl）与搜索用户增强（EnableSearchUser="1"）；4) 接入 Loon [Argument] 开关且默认保留“我的”页面常规按钮。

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
    console.log('[qidian] JSON parse failed: ' + e.message);
    $done({});
    return;
  }

  if (!body || typeof body !== 'object' || !body.Data || typeof body.Data !== 'object') {
    $done({});
    return;
  }

  const config = parseConfig();
  const data = body.Data;
  const lowerUrl = url.toLowerCase();
  let modified = false;

  if (lowerUrl.includes('/client/getconf')) {
    modified = cleanClientConf(data);
  } else if (lowerUrl.includes('/deeplink/geturl')) {
    modified = cleanDeeplink(data);
  } else if (lowerUrl.includes('/dailyrecommend/getdailyrecommend')) {
    modified = cleanDailyRecommend(data);
  } else if (lowerUrl.includes('/bookshelf/gethoveradv')) {
    modified = cleanHoverAdv(data);
  } else if (lowerUrl.includes('/assembly/toolbar')) {
    modified = cleanToolbar(data);
  } else if (lowerUrl.includes('/user/getaccountpage')) {
    modified = cleanAccountPage(data);
  }

  $done(modified ? { body: JSON.stringify(body) } : {});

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
      blockLaunchBookstore: toBool(raw.block_launch_bookstore, true),
      hideDailyRecommend: toBool(raw.hide_daily_recommend, true),
      cleanMine: toBool(raw.clean_mine, true),
    };
  }

  function cleanClientConf(d) {
    // 禁用 WolfEye 私有 TCP 通道，强制走 HTTPS 确保拦截生效（保持原字段类型）
    if (d.WolfEye !== undefined) {
      d.WolfEye = typeof d.WolfEye === 'string' ? '0' : 0;
    }

    // 关闭青少年模式弹窗（保持原字段类型）
    if (d.CloudSetting && typeof d.CloudSetting === 'object' && d.CloudSetting.TeenShowFreq !== undefined) {
      d.CloudSetting.TeenShowFreq = typeof d.CloudSetting.TeenShowFreq === 'string' ? '0' : 0;
    }

    // 清理活动弹窗、书架悬浮活动图标、福袋与推送频控
    delete d.ActivityPageBackPushNoticeFrequency;
    delete d.ActivityPopup;
    delete d.ActivityIcon;
    delete d.LuckBag;

    // 功能增强：允许搜索页搜索用户
    if (d.EnableSearchUser !== '1') {
      d.EnableSearchUser = '1';
    }
    return true;
  }

  function cleanDeeplink(d) {
    if (!config.blockLaunchBookstore) return false;
    if (typeof d.ActionUrl === 'string' && d.ActionUrl.length > 0) {
      d.ActionUrl = '';
      return true;
    }
    return false;
  }

  function cleanDailyRecommend(d) {
    if (!config.hideDailyRecommend) return false;
    if (Array.isArray(d.Items) && d.Items.length > 0) {
      d.Items = [];
      return true;
    }
    return false;
  }

  function cleanHoverAdv(d) {
    if (Array.isArray(d.ItemList) && d.ItemList.length > 0) {
      d.ItemList = [];
      return true;
    }
    return false;
  }

  function cleanToolbar(d) {
    if (d.Toolbar && typeof d.Toolbar === 'object' && d.Toolbar.Adv) {
      d.Toolbar.Adv = {};
      return true;
    }
    return false;
  }

  function cleanAccountPage(d) {
    if (!config.cleanMine) return false;
    let changed = false;
    if (Object.prototype.hasOwnProperty.call(d, 'BenefitButtonList')) {
      delete d.BenefitButtonList;
      changed = true;
    }
    if (d.AccountBalance && Array.isArray(d.AccountBalance.Hints) && d.AccountBalance.Hints.length > 0) {
      d.AccountBalance.Hints = [];
      changed = true;
    }
    return changed;
  }
})();
