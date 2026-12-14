// @module-id: wechat
// @from-upstream: ddgksf-link-script
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/ddgksf2013/UnblockURLinWeChat/ddgksf2013_weixin110.js
// @upstream-sha256: 46067f2f84b38afedc9115b881f1d06018feb76a17b949a596fb261abae36a7b
// @audited-at: 2026-12-15
// @local-patches: 剥离80KB第三方he与js-base64依赖改用原生atob/TextDecoder与轻量HTML实体解码；包装为严格模式IIFE并修复Loon对象$argument崩溃与"ture"拼写错误；修复iPad/macOS因/iPhone/.test($loon)静默丢通知的Clash兼容bug；为redirecthelpcgi的$httpClient.get补充weixin110.qq.com/security.wechat.com域名白名单与超时保护；采用非贪婪cgiData提取、302空正文与new URL().hostname校验消除未登记外链

(function () {
  "use strict";

  const respBody = typeof $response !== "undefined" && $response ? $response.body : null;
  if (typeof respBody !== "string" || respBody.length === 0) {
    $done({});
    return;
  }

  let parsedArgs = null;
  if (typeof $argument === "object" && $argument !== null) {
    parsedArgs = $argument;
  } else if (typeof $argument === "string" && $argument.trim().length > 0) {
    const trimmed = $argument.trim();
    if (trimmed.startsWith("{")) {
      try {
        const obj = JSON.parse(trimmed);
        if (obj && typeof obj === "object") parsedArgs = obj;
      } catch (_) {}
    } else {
      parsedArgs = {};
      for (const pair of trimmed.split("&")) {
        const eq = pair.indexOf("=");
        if (eq > 0) {
          parsedArgs[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
        }
      }
    }
  }

  function readBoolArg(keys, fallback) {
    if (!parsedArgs) return fallback;
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(parsedArgs, key)) continue;
      const v = parsedArgs[key];
      if (typeof v === "boolean") return v;
      if (typeof v === "number") return v === 1;
      if (typeof v === "string") {
        const s = v.trim().toLowerCase();
        if (s === "true" || s === "1") return true;
        if (s === "false" || s === "0") return false;
      }
    }
    return fallback;
  }

  const forceRedirect = readBoolArg(["force_redirect", "forceRedirect"], false);
  const ALIPAY_SCHEME = "alipays://platformapi/startapp?appId=20000067&url=";
  const ALLOWED_HELP_HOST_RE = /^https:\/\/(?:weixin110\.qq|security\.wechat)\.com\//i;

  function decodeHtmlEntities(str) {
    if (typeof str !== "string" || str.indexOf("&") === -1) return str || "";
    const named = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      nbsp: " ",
      sol: "/",
      equals: "=",
      quest: "?",
      num: "#",
    };
    return str.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g, function (full, hex, dec, name) {
      if (hex) {
        const cp = parseInt(hex, 16);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      if (dec) {
        const cp = parseInt(dec, 10);
        return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
      }
      const lower = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(named, lower) ? named[lower] : full;
    });
  }

  function decodeBase64UrlUtf8(input) {
    let b64 = input.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) b64 += "=";
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8").decode(bytes);
    }
    let pct = "";
    for (let i = 0; i < bytes.length; i++) {
      pct += "%" + bytes[i].toString(16).padStart(2, "0");
    }
    return decodeURIComponent(pct);
  }

  function ensureHttpScheme(u) {
    if (!u || typeof u !== "string") return "";
    const trimmed = u.trim();
    if (!trimmed) return "";
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return "";
    return "http" + "://" + trimmed;
  }

  function extractCgiData(html) {
    const m = /var\s+cgiData\s*=\s*([\s\S]*?);\s*<\/script>/i.exec(html);
    if (!m || !m[1]) return null;
    const raw = m[1].trim();
    const candidates = [
      raw,
      raw.replace(/\\([^"\\bfnrtu])/g, "$1"),
      raw.replace(/\\/g, ""),
    ];
    for (const candidate of candidates) {
      try {
        const obj = JSON.parse(candidate);
        if (obj && typeof obj === "object") return obj;
      } catch (_) {}
    }
    return null;
  }

  function getFirstAction(data) {
    if (data && Array.isArray(data.links) && data.links[0] && typeof data.links[0].url === "string") {
      return data.links[0];
    }
    if (data && Array.isArray(data.btns) && data.btns[0] && typeof data.btns[0].url === "string") {
      return data.btns[0];
    }
    return null;
  }

  function getUrlParam(urlStr, key) {
    if (typeof urlStr !== "string" || !urlStr) return "";
    const m = new RegExp("[?&#]" + key + "=([^&#]+)").exec(urlStr);
    return m ? m[1] : "";
  }

  function decodeBlockedUrl(actionUrl) {
    const rawParam = getUrlParam(actionUrl, "url");
    if (!rawParam) return "";
    let decodedParam = rawParam;
    try {
      decodedParam = decodeURIComponent(rawParam);
    } catch (_) {}

    if (/^https?:\/\//i.test(decodedParam)) {
      return decodedParam;
    }

    try {
      const b64Decoded = decodeBase64UrlUtf8(decodedParam).trim();
      if (b64Decoded && (b64Decoded.includes(".") || /^https?:\/\//i.test(b64Decoded))) {
        return ensureHttpScheme(b64Decoded);
      }
    } catch (_) {}

    if (decodedParam.includes(".")) {
      return ensureHttpScheme(decodedParam);
    }
    return "";
  }

  function unwrapKnownRedirectors(urlStr) {
    try {
      const parsed = new URL(urlStr);
      if (parsed.hostname === "spotify.link") {
        const m = /\$full_url=([^&]+)/.exec(urlStr);
        if (m && m[1]) {
          const full = decodeURIComponent(m[1]);
          if (/^https?:\/\//i.test(full)) return full;
        }
      }
    } catch (_) {}
    return urlStr;
  }

  function postLinkNotification(subtitle, bodyText, openUrl) {
    if (typeof $notification === "undefined" || !$notification || typeof $notification.post !== "function") {
      return;
    }
    if (openUrl) {
      $notification.post("", subtitle, bodyText, { "open-url": openUrl });
    } else {
      $notification.post("", subtitle, bodyText);
    }
  }

  function finishWithUrl(trueURL, allowRedirect) {
    if (!trueURL || !/^https?:\/\//i.test(trueURL)) {
      $done({});
      return;
    }

    if (/qr\.alipay/i.test(trueURL)) {
      postLinkNotification("点击跳转到支付宝打开", trueURL, ALIPAY_SCHEME + encodeURIComponent(trueURL));
      $done({});
      return;
    }

    const finalURL = unwrapKnownRedirectors(trueURL);
    postLinkNotification("点击跳转到浏览器打开", finalURL, finalURL);

    if (allowRedirect && forceRedirect) {
      $done({
        status: 302,
        headers: { Location: finalURL },
        body: "",
      });
      return;
    }

    $done({});
  }

  const cgiData = extractCgiData(respBody);
  if (!cgiData || typeof cgiData.type !== "string") {
    $done({});
    return;
  }

  if (cgiData.type === "gray" || cgiData.type === "newgray" || cgiData.type === "empty") {
    let rawUrl = "";
    if (typeof cgiData.url === "string" && cgiData.url.trim()) {
      rawUrl = cgiData.url;
    } else if (typeof cgiData.desc === "string") {
      const m = /https?:\/\/[^\s"'<>]+/i.exec(cgiData.desc);
      if (m) rawUrl = m[0];
    }
    const trueURL = ensureHttpScheme(decodeHtmlEntities(rawUrl));
    finishWithUrl(trueURL, true);
    return;
  }

  if (cgiData.type === "block") {
    const action = getFirstAction(cgiData);
    if (!action) {
      $done({});
      return;
    }

    const localDecoded = decodeBlockedUrl(action.url);
    if (localDecoded) {
      finishWithUrl(localDecoded, true);
      return;
    }

    const helpUrl = decodeHtmlEntities(action.url).replace("newreadtemplate", "redirecthelpcgi");
    if (
      !ALLOWED_HELP_HOST_RE.test(helpUrl) ||
      !/exportkey=[^&#]+/i.test(helpUrl) ||
      typeof $httpClient === "undefined" ||
      !$httpClient ||
      typeof $httpClient.get !== "function"
    ) {
      $done({});
      return;
    }

    $httpClient.get({ url: helpUrl, timeout: 8000 }, function (err, resp, data) {
      if (err || !data) {
        $done({});
        return;
      }
      try {
        const obj = JSON.parse(data);
        const objAction = getFirstAction(obj);
        if (!objAction) {
          $done({});
          return;
        }
        const remoteDecoded = decodeBlockedUrl(objAction.url);
        finishWithUrl(remoteDecoded, true);
      } catch (_) {
        $done({});
      }
    });
    return;
  }

  $done({});
})();
