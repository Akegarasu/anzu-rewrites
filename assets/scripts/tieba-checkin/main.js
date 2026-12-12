// @module-id: tieba-checkin
// @from-upstream: zirawell-tieba
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/zirawell/tieba/zirawell_tieba.js
// @upstream-sha256: 0c2ab1d3e8c03e88e4af12b3b9cf49d9953c891774e78cd36929ac6ff98060ab
// @audited-at: 2026-12-12
// @local-patches: 1) 剥离 8KB Env() 垫片（移除 boxjs httpapi 与 update-pasteboard 代码），改用原生 $httpClient/$persistentStore/$notification；2) 修复全局 url_fetch_add 竞态、kw 未 encodeURIComponent、重复发包计数卡死超时与异常未调用 $done() 等 5 处上游严重 bug；3) 改用有界并发工作池（并发 4）与瞬时失败单次重试；4) 接入 Loon [Argument] 控制 Cookie 抓取与通知模式，避免重复弹窗。

'use strict';

(async function () {
  const COOKIE_KEY = 'anzu.tieba.cookie.v1';
  const APP_TITLE = '百度贴吧签到';
  const HTTP_TIMEOUT_MS = 10000;
  const CONCURRENCY = 3;
  const RETRY_DELAY_MS = 400;

  const config = parseConfig();

  // ==================== 请求阶段：按需抓取 Cookie ====================
  if (typeof $request !== 'undefined' && $request) {
    try {
      captureCookie();
    } catch (e) {
      console.log('[tieba-checkin] capture error: ' + (e && e.message ? e.message : e));
    } finally {
      $done({});
    }
    return;
  }

  // ==================== 定时阶段：自动签到 ====================
  try {
    await runCheckin();
  } catch (e) {
    const msg = e && e.message ? e.message : String(e);
    console.log('[tieba-checkin] fatal error: ' + msg);
    if (config.notifyMode !== 'silent') {
      notify(APP_TITLE, '签到运行异常', msg);
    }
  } finally {
    $done();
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

    const modeRaw = typeof raw.notify_mode === 'string' ? raw.notify_mode.trim() : '';
    let notifyMode = 'summary';
    if (modeRaw === '仅失败时通知' || modeRaw.toLowerCase() === 'fail_only') {
      notifyMode = 'fail_only';
    } else if (modeRaw === '静默' || modeRaw.toLowerCase() === 'silent') {
      notifyMode = 'silent';
    }

    return { notifyMode };
  }

  // ==================== Cookie 抓取 ====================
  function getHeaderCaseInsensitive(headers, name) {
    if (!headers || typeof headers !== 'object') return '';
    const target = name.toLowerCase();
    for (const k of Object.keys(headers)) {
      if (k.toLowerCase() === target) {
        return typeof headers[k] === 'string' ? headers[k] : '';
      }
    }
    return '';
  }

  function extractAuthCookie(rawCookie) {
    if (typeof rawCookie !== 'string' || !rawCookie) return '';
    const keep = new Map();
    for (const part of rawCookie.split(';')) {
      const eq = part.indexOf('=');
      if (eq === -1) continue;
      const key = part.slice(0, eq).trim();
      const val = part.slice(eq + 1).trim();
      if ((key === 'BDUSS' || key === 'STOKEN') && val) {
        keep.set(key, val);
      }
    }
    if (!keep.has('BDUSS')) return '';
    const pairs = ['BDUSS=' + keep.get('BDUSS')];
    if (keep.has('STOKEN')) pairs.push('STOKEN=' + keep.get('STOKEN'));
    return pairs.join('; ');
  }

  function captureCookie() {
    const rawCookie = getHeaderCaseInsensitive($request.headers, 'cookie').trim();
    const cookie = extractAuthCookie(rawCookie);
    if (!cookie) {
      return;
    }
    const existingRaw = safeReadStore(COOKIE_KEY);
    const existingNorm = extractAuthCookie(existingRaw) || existingRaw;
    if (existingNorm === cookie && existingRaw === cookie) {
      console.log('[tieba-checkin] Cookie unchanged');
      return;
    }
    const ok = safeWriteStore(COOKIE_KEY, cookie);
    if (ok) {
      console.log('[tieba-checkin] Cookie saved');
      if (existingNorm !== cookie) {
        notify(APP_TITLE, existingRaw ? 'Cookie 已更新' : '首次获取 Cookie 成功', '建议回到模块设置关闭「抓取贴吧 Cookie」开关。');
      }
    } else {
      console.log('[tieba-checkin] Cookie write failed');
      notify(APP_TITLE, 'Cookie 保存失败', '无法写入本地持久化存储');
    }
  }

  // ==================== 签到主流程 ====================
  async function runCheckin() {
    const cookie = safeReadStore(COOKIE_KEY);
    if (!cookie) {
      console.log('[tieba-checkin] no saved cookie');
      if (config.notifyMode !== 'silent') {
        notify(APP_TITLE, '签到失败：未获取 Cookie', '请开启「抓取贴吧 Cookie」开关后打开一次贴吧 App。');
      }
      return;
    }

    const listResp = await httpRequest('get', {
      url: 'https://tieba.baidu.com/mo/q/newmoindex',
      timeout: HTTP_TIMEOUT_MS,
      headers: {
        Referer: 'https://tieba.baidu.com/index/tbwise/forum',
        Cookie: cookie,
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      },
    });

    const listData = safeJsonParse(listResp.body);
    if (!listData || listData.no !== 0 || listData.error !== 'success' || !listData.data || !listData.data.tbs) {
      const reason = (listData && listData.error) || '接口返回异常或 Cookie 已失效';
      console.log('[tieba-checkin] failed to fetch forum list: ' + reason);
      if (config.notifyMode !== 'silent') {
        notify(APP_TITLE, '获取贴吧列表失败', reason);
      }
      return;
    }

    const tbs = String(listData.data.tbs);
    const forums = Array.isArray(listData.data.like_forum) ? listData.data.like_forum : [];
    if (!forums.length) {
      console.log('[tieba-checkin] like_forum is empty');
      if (config.notifyMode !== 'silent') {
        notify(APP_TITLE, '无可签到贴吧', '关注列表为空，请确认账号已关注贴吧。');
      }
      return;
    }

    const results = new Array(forums.length);
    let cursor = 0;

    async function worker() {
      while (cursor < forums.length) {
        const idx = cursor++;
        results[idx] = await signForumWithRetry(forums[idx], tbs, cookie);
      }
    }

    const workerCount = Math.min(CONCURRENCY, forums.length);
    const workers = [];
    for (let i = 0; i < workerCount; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    let okCount = 0;
    let alreadyCount = 0;
    const failedList = [];
    const okPreview = [];

    for (const r of results) {
      if (!r) continue;
      if (r.status === 'ok') {
        okCount += 1;
        if (okPreview.length < 10) okPreview.push(r.name + (r.detail ? '（' + r.detail + '）' : ''));
      } else if (r.status === 'already') {
        alreadyCount += 1;
      } else {
        failedList.push(r.name + '：' + r.detail);
      }
    }

    const subtitle = `共 ${forums.length} 吧 | 新签 ${okCount} | 已签 ${alreadyCount} | 失败 ${failedList.length}`;
    console.log('[tieba-checkin] ' + subtitle);
    if (failedList.length) {
      console.log('[tieba-checkin] failed: ' + failedList.join('; '));
    }

    const shouldNotify =
      config.notifyMode === 'summary' ||
      (config.notifyMode === 'fail_only' && failedList.length > 0);

    if (shouldNotify) {
      const lines = [];
      if (failedList.length) {
        lines.push('失败列表：\n' + failedList.slice(0, 12).join('\n'));
      }
      if (okPreview.length) {
        lines.push('本次新签：\n' + okPreview.join('\n') + (okCount > okPreview.length ? `\n…等共 ${okCount} 个` : ''));
      } else if (!failedList.length) {
        lines.push('今日关注的贴吧均已完成签到。');
      }
      notify(APP_TITLE, subtitle, lines.join('\n\n'));
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function signForumWithRetry(bar, tbs, cookie) {
    const name = bar && bar.forum_name ? String(bar.forum_name) : '';
    if (!name) return { name: '(未知)', status: 'failed', detail: '缺少吧名' };
    if (Number(bar.is_sign) === 1) {
      return { name, status: 'already', detail: '' };
    }

    let lastRes = await signForumOnce(name, tbs, cookie);
    if (lastRes.status === 'failed' && lastRes.retryable) {
      await sleep(RETRY_DELAY_MS);
      lastRes = await signForumOnce(name, tbs, cookie);
    }
    return lastRes;
  }

  async function signForumOnce(forumName, tbs, cookie) {
    const body = 'tbs=' + encodeURIComponent(tbs) + '&kw=' + encodeURIComponent(forumName) + '&ie=utf-8';
    try {
      const resp = await httpRequest('post', {
        url: 'https://tieba.baidu.com/sign/add',
        timeout: HTTP_TIMEOUT_MS,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: cookie,
          Referer: 'https://tieba.baidu.com/f?kw=' + encodeURIComponent(forumName),
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
        },
        body,
      });

      const data = safeJsonParse(resp.body);
      if (!data) {
        return { name: forumName, status: 'failed', detail: '响应解析失败', retryable: true };
      }
      if (data.no === 0) {
        const uinfo = data.data && data.data.uinfo;
        const detail = uinfo && uinfo.user_sign_rank
          ? `连签${uinfo.cont_sign_num || 0}天/第${uinfo.user_sign_rank}名`
          : '';
        return { name: forumName, status: 'ok', detail, retryable: false };
      }
      // 1101: 亲，你之前已经签过了
      if (data.no === 1101) {
        return { name: forumName, status: 'already', detail: '', retryable: false };
      }
      return {
        name: forumName,
        status: 'failed',
        detail: data.error ? String(data.error) : 'code=' + data.no,
        retryable: data.no !== 1102 && data.no !== 1990055,
      };
    } catch (e) {
      return {
        name: forumName,
        status: 'failed',
        detail: e && e.message ? e.message : '网络错误',
        retryable: true,
      };
    }
  }

  // ==================== 原生运行时封装 ====================
  function httpRequest(method, options) {
    return new Promise((resolve, reject) => {
      $httpClient[method](options, (error, response, body) => {
        if (error) {
          reject(typeof error === 'string' ? new Error(error) : error);
          return;
        }
        resolve({
          status: response ? (response.status || response.statusCode || 0) : 0,
          headers: response ? (response.headers || {}) : {},
          body: typeof body === 'string' ? body : (response && typeof response.body === 'string' ? response.body : ''),
        });
      });
    });
  }

  function safeReadStore(key) {
    try {
      const val = $persistentStore.read(key);
      return typeof val === 'string' ? val : '';
    } catch (_) {
      return '';
    }
  }

  function safeWriteStore(key, val) {
    try {
      return Boolean($persistentStore.write(String(val), key));
    } catch (_) {
      return false;
    }
  }

  function safeJsonParse(str) {
    if (!str || typeof str !== 'string') return null;
    try {
      return JSON.parse(str);
    } catch (_) {
      return null;
    }
  }

  function notify(title, subtitle, body) {
    try {
      if (typeof $notification !== 'undefined' && $notification && typeof $notification.post === 'function') {
        $notification.post(title, subtitle, body);
      }
    } catch (_) {
      // ignore notification errors
    }
  }
})();
