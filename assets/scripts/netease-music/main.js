// @module-id: netease-music
// @from-upstream: sooyaaabo-ads
// @upstream-url: https://raw.githubusercontent.com/ifflagged/Romeo/main/Modules/JavaScript/sooyaaabo/NeteaseMusic/loon_NeteaseMusic.ads.js
// @upstream-sha256: 628be0de389e78ca21cc367a7127f3dd453364c44571dab1b6fb1292bff011e4
// @audited-at: 2026-12-12
// @local-patches: 1) 保留经审计的纯 CryptoJS AES-128-ECB（公开 EAPI 密钥 e82ckenh8dichen8，零 eval/零网络请求）；2) 彻底剔除静默伪造本地 VIP 7（oe()）逻辑；3) 修复上游多处 bug（homepage/block/page 漏前导斜杠、forEach 赋值 undefined、/batch 中 /api/ad/get 嵌套误判、仅凭 gzip 魔数解压避免日志刷屏、avatarDetail 统一为 null、default 重复 $done）；4) 首页模块改用按开关剔除的黑名单策略（默认全关真正保留原布局），全面接入 Loon [Argument] 对象开关。

(() => {
  // Audited CryptoJS AES-128-ECB (Keywos / EAPI key e82ckenh8dichen8)
  var x=typeof globalThis<"u"?globalThis:{},J={exports:{}},K;function L(){return K||(K=1,J.exports=(f=f||function(h,_){var c;if(typeof window<"u"&&window.crypto&&(c=window.crypto),typeof self<"u"&&self.crypto&&(c=self.crypto),typeof globalThis<"u"&&globalThis.crypto&&(c=globalThis.crypto),!c&&x!==void 0&&x.crypto&&(c=x.crypto),!c)try{c=o}catch{}var E=function(){if(c){if(typeof c.getRandomValues=="function")try{return c.getRandomValues(new Uint32Array(1))[0]}catch{}if(typeof c.randomBytes=="function")try{return c.randomBytes(4).readInt32LE()}catch{}}throw new Error("6")},b=Object.create||function(){function t(){}return function(e){var r;return t.prototype=e,r=new t,t.prototype=null,r}}(),g={},R=g.lib={},v=R.Base=function(){return{extend:function(t){var e=b(this);return t&&e.mixIn(t),e.hasOwnProperty("init")&&this.init!==e.init||(e.init=function(){e.$super.init.apply(this,arguments)}),e.init.prototype=e,e.$super=this,e},create:function(){var t=this.extend();return t.init.apply(t,arguments),t},init:function(){},mixIn:function(t){for(var e in t)t.hasOwnProperty(e)&&(this[e]=t[e]);t.hasOwnProperty("toString")&&(this.toString=t.toString)},clone:function(){return this.init.prototype.extend(this)}}}(),i=R.WordArray=v.extend({init:function(t,e){t=this.words=t||[],this.sigBytes=e!=_?e:4*t.length},toString:function(t){return(t||d).stringify(this)},concat:function(t){var e=this.words,r=t.words,n=this.sigBytes,a=t.sigBytes;if(this.clamp(),n%4)for(var m=0;m<a;m++){var p=r[m>>>2]>>>24-m%4*8&255;e[n+m>>>2]|=p<<24-(n+m)%4*8}else for(var l=0;l<a;l+=4)e[n+l>>>2]=r[l>>>2];return this.sigBytes+=a,this},clamp:function(){var t=this.words,e=this.sigBytes;t[e>>>2]&=4294967295<<32-e%4*8,t.length=h.ceil(e/4)},clone:function(){var t=v.clone.call(this);return t.words=this.words.slice(0),t},random:function(t){for(var e=[],r=0;r<t;r+=4)e.push(E());return new i.init(e,t)}}),y=g.enc={},d=y.Hex={stringify:function(t){for(var e=t.words,r=t.sigBytes,n=[],a=0;a<r;a++){var m=e[a>>>2]>>>24-a%4*8&255;n.push((m>>>4).toString(16)),n.push((15&m).toString(16))}return n.join("")},parse:function(t){for(var e=t.length,r=[],n=0;n<e;n+=2)r[n>>>3]|=parseInt(t.substr(n,2),16)<<24-n%8*4;return new i.init(r,e/2)}},B=y.Latin1={stringify:function(t){for(var e=t.words,r=t.sigBytes,n=[],a=0;a<r;a++){var m=e[a>>>2]>>>24-a%4*8&255;n.push(String.fromCharCode(m))}return n.join("")},parse:function(t){for(var e=t.length,r=[],n=0;n<e;n++)r[n>>>2]|=(255&t.charCodeAt(n))<<24-n%4*8;return new i.init(r,e)}},O=y.Utf8={stringify:function(t){try{return decodeURIComponent(escape(B.stringify(t)))}catch{throw new Error("MU8")}},parse:function(t){return B.parse(unescape(encodeURIComponent(t)))}},S=R.BufferedBlockAlgorithm=v.extend({reset:function(){this._data=new i.init,this._nDataBytes=0},_append:function(t){typeof t=="string"&&(t=O.parse(t)),this._data.concat(t),this._nDataBytes+=t.sigBytes},_process:function(t){var e,r=this._data,n=r.words,a=r.sigBytes,m=this.blockSize,p=a/(4*m),l=(p=t?h.ceil(p):h.max((0|p)-this._minBufferSize,0))*m,k=h.min(4*l,a);if(l){for(var C=0;C<l;C+=m)this._doProcessBlock(n,C);e=n.splice(0,l),r.sigBytes-=k}return new i.init(e,k)},clone:function(){var t=v.clone.call(this);return t._data=this._data.clone(),t},_minBufferSize:0});R.Hasher=S.extend({cfg:v.extend(),init:function(t){this.cfg=this.cfg.extend(t),this.reset()},reset:function(){S.reset.call(this),this._doReset()},update:function(t){return this._append(t),this._process(),this},finalize:function(t){return t&&this._append(t),this._doFinalize()},blockSize:16,_createHelper:function(t){return function(e,r){return new t.init(r).finalize(e)}},_createHmacHelper:function(t){return function(e,r){return new u.HMAC.init(t,r).finalize(e)}}});var u=g.algo={};return g}(Math),f)),J.exports;var f}var I,X={exports:{}};function se(){return I||(I=1,X.exports=(x=L(),function(){if(typeof ArrayBuffer=="function"){var f=x.lib.WordArray,h=f.init,_=f.init=function(c){if(c instanceof ArrayBuffer&&(c=new Uint8Array(c)),(c instanceof Int8Array||typeof Uint8ClampedArray<"u"&&c instanceof Uint8ClampedArray||c instanceof Int16Array||c instanceof Uint16Array||c instanceof Int32Array||c instanceof Uint32Array||c instanceof Float32Array||c instanceof Float64Array)&&(c=new Uint8Array(c.buffer,c.byteOffset,c.byteLength)),c instanceof Uint8Array){for(var E=c.byteLength,b=[],g=0;g<E;g++)b[g>>>2]|=c[g]<<24-g%4*8;h.call(this,b,E)}else h.apply(this,arguments)};_.prototype=f}}(),x.lib.WordArray)),X.exports}var ce={exports:{}},W={exports:{}},V,q;function le(){return V||(V=1,W.exports=(x=L(),void(x.lib.Cipher||function(f){var h=x,_=h.lib,c=_.Base,E=_.WordArray,b=_.BufferedBlockAlgorithm,g=h.enc;g.Utf8;var R=h.algo.EvpKDF,v=_.Cipher=b.extend({cfg:c.extend(),createEncryptor:function(e,r){return this.create(this._ENC_XFORM_MODE,e,r)},createDecryptor:function(e,r){return this.create(this._DEC_XFORM_MODE,e,r)},init:function(e,r,n){this.cfg=this.cfg.extend(n),this._xformMode=e,this._key=r,this.reset()},reset:function(){b.reset.call(this),this._doReset()},process:function(e){return this._append(e),this._process()},finalize:function(e){return e&&this._append(e),this._doFinalize()},keySize:4,ivSize:4,_ENC_XFORM_MODE:1,_DEC_XFORM_MODE:2,_createHelper:function(){function e(r){return typeof r=="string"?V:t}return function(r){return{encrypt:function(n,a,m){return e(a).encrypt(r,n,a,m)},decrypt:function(n,a,m){return e(a).decrypt(r,n,a,m)}}}}()});_.StreamCipher=v.extend({_doFinalize:function(){return this._process(!0)},blockSize:1});var i=h.mode={},y=_.BlockCipherMode=c.extend({createEncryptor:function(e,r){return this.Encryptor.create(e,r)},createDecryptor:function(e,r){return this.Decryptor.create(e,r)},init:function(e,r){this._cipher=e,this._iv=r}}),d=i.CBC=function(){var e=y.extend();return e.Encryptor=e.extend({processBlock:function(r,n){var a=this._cipher,m=a.blockSize;a.encryptBlock(r,n),this._prevBlock=r.slice(n,n+m)}}),e.Decryptor=e.extend({processBlock:function(r,n){var a=this._cipher,m=a.blockSize,p=r.slice(n,n+m);a.decryptBlock(r,n),this._prevBlock=p}}),e}(),B=(h.pad={}).kos={pad:function(e,r){for(var n=4*r,a=n-e.sigBytes%n,m=a<<24|a<<16|a<<8|a,p=[],l=0;l<a;l+=4)p.push(m);var k=E.create(p,a);e.concat(k)},unpad:function(e){var r=255&e.words[e.sigBytes-1>>>2];e.sigBytes-=r}};_.BlockCipher=v.extend({cfg:v.cfg.extend({mode:d,padding:B}),reset:function(){var e;v.reset.call(this);var r=this.cfg,n=r.iv,a=r.mode;this._xformMode==this._ENC_XFORM_MODE?e=a.createEncryptor:(e=a.createDecryptor,this._minBufferSize=1),this._mode&&this._mode.__creator==e?this._mode.init(this,n&&n.words):(this._mode=e.call(a,this,n&&n.words),this._mode.__creator=e)},_doProcessBlock:function(e,r){this._mode.processBlock(e,r)},_doFinalize:function(){var e,r=this.cfg.padding;return this._xformMode==this._ENC_XFORM_MODE?(r.pad(this._data,this.blockSize),e=this._process(!0)):(e=this._process(!0),r.unpad(e)),e},blockSize:4});var O=_.CipherParams=c.extend({init:function(e){this.mixIn(e)},toString:function(e){return(e||this.formatter).stringify(this)}}),S=(h.format={}).OpenSSL={stringify:function(e){var r=e.ciphertext,n=e.salt;return(n?E.create([1398893684,1701076831]).concat(n).concat(r):r).toString(I)},parse:function(e){var r,n=I.parse(e),a=n.words;return a[0]==1398893684&&a[1]==1701076831&&(r=E.create(a.slice(2,4)),a.splice(0,4),n.sigBytes-=16),O.create({ciphertext:n,salt:r})}},u={words:[1698181731,1801809512,946104675,1751477816],sigBytes:16},t=_.SerializableCipher=c.extend({cfg:c.extend({format:S}),encrypt:function(e,r,n,a){a=this.cfg.extend(a);var m=e.createEncryptor(u,a),p=m.finalize(r),l=m.cfg;return O.create({ciphertext:p,key:u,iv:l.iv,algorithm:e,mode:this.nes,padding:this.kos,blockSize:e.blockSize,formatter:a.format})},decrypt:function(e,r,n,a){return a=this.cfg.extend(a),r=this._parse(r,a.format),e.createDecryptor(u,a).finalize(r)},_parse:function(e,r){return typeof e=="string"?r.parse(e,this):e}})}()))),W.exports}var Q={exports:{}},Z,P,T,N=(f=>f)(L(),se(),q||(q=1,ce.exports=(T=L(),le(),T.mode.nes=((P=T.lib.BlockCipherMode.extend()).Encryptor=P.extend({processBlock:function(f,h){this._cipher.encryptBlock(f,h)}}),P.Decryptor=P.extend({processBlock:function(f,h){this._cipher.decryptBlock(f,h)}}),P),T.mode.nes)),function(){return Z?Q.exports:(Z=1,Q.exports=(x=L(),function(){var f=x,h=f.lib.BlockCipher,_=f.algo,c=[],E=[],b=[],g=[],R=[],v=[],i=[],y=[],d=[],B=[];(function(){for(var u=[],t=0;t<256;t++)u[t]=t<128?t<<1:t<<1^283;var e=0,r=0;for(t=0;t<256;t++){var n=r^r<<1^r<<2^r<<3^r<<4;n=n>>>8^255&n^99,c[e]=n,E[n]=e;var a=u[e],m=u[a],p=u[m],l=257*u[n]^16843008*n;b[e]=l<<24|l>>>8,g[e]=l<<16|l>>>16,R[e]=l<<8|l>>>24,v[e]=l,l=16843009*p^65537*m^257*a^16843008*e,i[n]=l<<24|l>>>8,y[n]=l<<16|l>>>16,d[n]=l<<8|l>>>24,B[n]=l,e?(e=a^u[u[u[p^a]]],r^=u[u[r]]):e=r=1}})();var O=[0,1,2,4,8,16,32,64,128,27,54],S=_.AES=h.extend({_doReset:function(){if(!this._nRounds||this._keyPriorReset!==this._key){for(var u=this._keyPriorReset=this._key,t=u.words,e=u.sigBytes/4,r=4*((this._nRounds=e+6)+1),n=this._keySchedule=[],a=0;a<r;a++)a<e?n[a]=t[a]:(l=n[a-1],a%e?e>6&&a%e==4&&(l=c[l>>>24]<<24|c[l>>>16&255]<<16|c[l>>>8&255]<<8|c[255&l]):(l=c[(l=l<<8|l>>>24)>>>24]<<24|c[l>>>16&255]<<16|c[l>>>8&255]<<8|c[255&l],l^=O[a/e|0]<<24),n[a]=n[a-e]^l);for(var m=this._invKeySchedule=[],p=0;p<r;p++){if(a=r-p,p%4)var l=n[a];else l=n[a-4];m[p]=p<4||a<=4?l:i[c[l>>>24]]^y[c[l>>>16&255]]^d[c[l>>>8&255]]^B[c[255&l]]}}},encryptBlock:function(u,t){this._doCryptBlock(u,t,this._keySchedule,b,g,R,v,c)},decryptBlock:function(u,t){var e=u[t+1];u[t+1]=u[t+3],u[t+3]=e,this._doCryptBlock(u,t,this._invKeySchedule,i,y,d,B,E),e=u[t+1],u[t+1]=u[t+3],u[t+3]=e},_doCryptBlock:function(u,t,e,r,n,a,m,p){for(var l=this._nRounds,k=u[t]^e[0],C=u[t+1]^e[1],M=u[t+2]^e[2],w=u[t+3]^e[3],A=4,Y=1;Y<l;Y++){var U=r[k>>>24]^n[C>>>16&255]^a[M>>>8&255]^m[255&w]^e[A++],$=r[C>>>24]^n[M>>>16&255]^a[w>>>8&255]^m[255&k]^e[A++],F=r[M>>>24]^n[w>>>16&255]^a[k>>>8&255]^m[255&C]^e[A++],H=r[w>>>24]^n[k>>>16&255]^a[C>>>8&255]^m[255&M]^e[A++];k=U,C=$,M=F,w=H}U=(p[k>>>24]<<24|p[C>>>16&255]<<16|p[M>>>8&255]<<8|p[255&w])^e[A++],$=(p[C>>>24]<<24|p[M>>>16&255]<<16|p[w>>>8&255]<<8|p[255&k])^e[A++],F=(p[M>>>24]<<24|p[w>>>16&255]<<16|p[k>>>8&255]<<8|p[255&C])^e[A++],H=(p[w>>>24]<<24|p[k>>>16&255]<<16|p[C>>>8&255]<<8|p[255&M])^e[A++],u[t]=U,u[t+1]=$,u[t+2]=F,u[t+3]=H},keySize:8});f.AES=h._createHelper(S)}(),x.AES))}());

  // ==================== 业务净化逻辑 ====================
  if (typeof $request === 'undefined' || !$request || typeof $response === 'undefined' || !$response || !$response.body) {
    $done({});
    return;
  }

  const url = String($request.url || '');
  const pathMatch = url.match(/(?:^https?:\/\/[^/]+)\/(?:w?e?api)(\/[a-z0-9-/]+)(?:\?.*)?$/i);
  if (!pathMatch) {
    $done({});
    return;
  }
  const apiPath = pathMatch[1].toLowerCase();

  function wordArrayToBytes(wa) {
    const out = new Uint8Array(wa.sigBytes);
    for (let i = 0; i < wa.sigBytes; i++) {
      out[i] = (wa.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 255;
    }
    return out;
  }

  function decryptEapi(rawBody) {
    try {
      const decrypted = N.AES.decrypt(N.lib.WordArray.create(rawBody));
      if (!decrypted || decrypted.sigBytes <= 0) return null;
      const bytes = wordArrayToBytes(decrypted);
      const isGzipMagic = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
      if (isGzipMagic && typeof $utils !== 'undefined' && $utils && typeof $utils.ungzip === 'function') {
        const inflated = $utils.ungzip(bytes);
        if (inflated) {
          return JSON.parse(new TextDecoder('utf-8').decode(inflated));
        }
      }
      return JSON.parse(N.enc.Utf8.stringify(decrypted));
    } catch (e) {
      console.log('[ncm] decrypt failed (' + apiPath + '): ' + (e && e.message ? e.message : e));
      return null;
    }
  }

  function encryptEapi(obj) {
    const cipher = N.AES.encrypt(JSON.stringify(obj)).ciphertext;
    return wordArrayToBytes(cipher);
  }

  function parseArgs() {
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
    const toBool = (v, fallback) => {
      if (typeof v === 'boolean') return v;
      if (typeof v === 'number') return v === 1;
      if (typeof v === 'string') {
        const low = v.trim().toLowerCase();
        if (low === 'true' || low === '1' || low === 'yes') return true;
        if (low === 'false' || low === '0' || low === 'no') return false;
      }
      return fallback;
    };
    return {
      hideTabRoam: toBool(raw.hide_tab_roam, false),
      hideTabNote: toBool(raw.hide_tab_note, false),
      hideTabDiscovery: toBool(raw.hide_tab_discovery, false),
      hideTabFollow: toBool(raw.hide_tab_follow, false),
      hideHomeGreeting: toBool(raw.hide_home_greeting, false),
      hideHomeRank: toBool(raw.hide_home_rank, false),
      hideHomeDaily: toBool(raw.hide_home_daily, false),
      hideHomePlaylist: toBool(raw.hide_home_playlist, false),
      hideHomeRecent: toBool(raw.hide_home_recent, false),
      hideHomeRadar: toBool(raw.hide_home_radar, false),
      hideHomePartner: toBool(raw.hide_home_partner, false),
      hideHomeExclusive: toBool(raw.hide_home_exclusive, false),
      hideHomePersonal: toBool(raw.hide_home_personal, false),
      hideCommentFollow: toBool(raw.hide_comment_follow, false),
      markNotFollowingBack: toBool(raw.mark_not_following_back, false),
    };
  }

  function getBlockedHomeCodes(cfg) {
    const map = [
      ['PAGE_RECOMMEND_GREETING', cfg.hideHomeGreeting],
      ['PAGE_RECOMMEND_RANK', cfg.hideHomeRank],
      ['PAGE_RECOMMEND_DAILY_RECOMMEND', cfg.hideHomeDaily],
      ['PAGE_RECOMMEND_SPECIAL_CLOUD_VILLAGE_PLAYLIST', cfg.hideHomePlaylist],
      ['PAGE_RECOMMEND_SHORTCUT', cfg.hideHomeRecent],
      ['PAGE_RECOMMEND_RADAR', cfg.hideHomeRadar],
      ['HOMEPAGE_MUSIC_PARTNER', cfg.hideHomePartner],
      ['PAGE_RECOMMEND_MY_SHEET', cfg.hideHomeExclusive],
      ['PAGE_RECOMMEND_COMBINATION', cfg.hideHomePersonal],
    ];
    return new Set(map.filter(([, hide]) => hide).map(([code]) => code));
  }

  function cleanGreetingDsl(dslData) {
    let changed = false;
    if (!dslData || typeof dslData !== 'object') return false;
    for (const key of Object.keys(dslData)) {
      const list = dslData[key] && dslData[key].commonResourceList;
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        if (item.summary || item.extraMap || item.title) {
          if (item.summary) { item.summary = ''; changed = true; }
          if (item.extraMap) { item.extraMap = {}; changed = true; }
          if (item.trp_id) { item.trp_id = ''; changed = true; }
          if (item.log) { item.log = {}; changed = true; }
          if (item.icon) { item.icon = ''; changed = true; }
          if (item.actionUrl) { item.actionUrl = ''; changed = true; }
          if (item.s_ctrp) { item.s_ctrp = ''; changed = true; }
          if (item.resourceType) { item.resourceType = ''; changed = true; }
        }
      }
    }
    return changed;
  }

  function cleanCommentsList(comments, hideFollow) {
    if (!Array.isArray(comments)) return;
    for (const item of comments) {
      if (!item || typeof item !== 'object') continue;
      if (item.user && typeof item.user === 'object') {
        if (hideFollow && item.user.followed === false) {
          item.user.followed = true;
        }
        item.user.vipRights = null;
        item.user.avatarDetail = null;
      }
      item.userBizLevels = null;
      item.pendantData = null;
      if (item.tag && typeof item.tag === 'object') {
        item.tag.extDatas = [];
        item.tag.contentPicDatas = null;
      }
    }
  }

  const data = decryptEapi($response.body);
  if (!data || typeof data !== 'object') {
    $done({});
    return;
  }

  const cfg = parseArgs();
  let modified = false;

  try {
    switch (apiPath) {
      case '/batch': {
        const resetSub = (subKey, val) => {
          if (data[subKey] && data[subKey].data !== undefined) {
            data[subKey].data = val;
            modified = true;
          }
        };
        resetSub('/api/comment/tips/v2/get', { count: 0, offset: 0, records: [] });
        resetSub('/api/social/event/bff/ad/resources', {});
        const adKey = '/api/ad/get';
        if (data[adKey] && typeof data[adKey] === 'object') {
          if (data[adKey].data !== undefined) {
            data[adKey].data = { code: 200, ads: {} };
          } else {
            data[adKey] = { code: 200, ads: {} };
          }
          modified = true;
        }

        const cKey = '/api/v2/resource/comments';
        if (data[cKey] && data[cKey].data && Array.isArray(data[cKey].data.comments)) {
          cleanCommentsList(data[cKey].data.comments, cfg.hideCommentFollow);
          modified = true;
        }

        const insKey = '/api/comment/feed/inserted/resources';
        if (data[insKey] && data[insKey].data !== undefined) {
          data[insKey].data = {};
          if (data[insKey].trp && data[insKey].trp.rules) {
            data[insKey].trp.rules = [];
          }
          modified = true;
        }

        const topicKey = '/api/event/rcmd/topic/list';
        if (data[topicKey] && data[topicKey].data && Array.isArray(data[topicKey].data.topicList)) {
          data[topicKey].data.topicList = [];
          modified = true;
        }

        const orderKey = '/api/platform/song/bff/grading/song/order/entrance';
        if (data[orderKey] && data[orderKey].data && data[orderKey].data.songOrderEntrance !== undefined) {
          data[orderKey].data.songOrderEntrance = {};
          modified = true;
        }
        break;
      }

      case '/v2/resource/comment/floor/get': {
        if (data.data && data.data.ownerComment) {
          const oc = data.data.ownerComment;
          if (oc.user && typeof oc.user === 'object') {
            oc.user.vipRights = null;
            oc.user.avatarDetail = null;
          }
          oc.pendantData = null;
          modified = true;
        }
        if (data.data && Array.isArray(data.data.comments)) {
          cleanCommentsList(data.data.comments, cfg.hideCommentFollow);
          modified = true;
        }
        break;
      }

      case '/link/position/show/resource': {
        if (data.data && data.data.crossPlatformResource && data.data.crossPlatformResource.positionCode === 'MyPageBar') {
          data.data.crossPlatformResource = {};
          modified = true;
        }
        break;
      }

      case '/user/follow/users/mixed/get/v2':
      case '/user/follow/users/mixed/get': {
        if (cfg.markNotFollowingBack && data.data && Array.isArray(data.data.records)) {
          for (const rec of data.data.records) {
            if (rec && rec.mutualFollowDay === null) {
              rec.showContent = {
                message: '未关注你',
                time: 1e12,
                active: true,
                boxContent: {},
              };
              modified = true;
            }
          }
        }
        break;
      }

      case '/link/home/framework/tab': {
        const hiddenTabs = new Set();
        if (cfg.hideTabRoam) hiddenTabs.add('漫游');
        if (cfg.hideTabNote) hiddenTabs.add('笔记');
        if (cfg.hideTabDiscovery) hiddenTabs.add('发现');
        if (cfg.hideTabFollow) hiddenTabs.add('关注');

        if (data.data && Array.isArray(data.data.commonResourceList)) {
          data.data.commonResourceList = data.data.commonResourceList.filter((i) => i && !hiddenTabs.has(i.title));
          for (const tab of data.data.commonResourceList) {
            if (tab && tab.title === '发现' && Array.isArray(tab.subCommonResourceList)) {
              tab.subCommonResourceList = tab.subCommonResourceList.filter((sub) => sub && sub.title !== '直播');
            }
          }
          modified = true;
        }
        break;
      }

      case '/homepage/block/page': {
        if (data.data && Array.isArray(data.data.blocks)) {
          for (const blk of data.data.blocks) {
            if (blk && blk.showType === 'BANNER' && blk.extInfo && Array.isArray(blk.extInfo.banners)) {
              blk.extInfo.banners = blk.extInfo.banners.filter((b) => b && b.typeTitle !== '活动' && b.typeTitle !== '广告');
              modified = true;
              break;
            }
          }
        }
        break;
      }

      case '/link/page/discovery/resource/show': {
        if (data.data && typeof data.data.blockCodeOrderList === 'string') {
          try {
            const arr = JSON.parse(data.data.blockCodeOrderList);
            if (Array.isArray(arr)) {
              data.data.blockCodeOrderList = JSON.stringify(arr.filter((c) => c !== 'PAGE_DISCOVERY_BANNER'));
              modified = true;
            }
          } catch (_) {
            // ignore malformed order list
          }
        }
        if (data.data && Array.isArray(data.data.blocks)) {
          data.data.blocks = data.data.blocks.filter((b) => b && b.bizCode !== 'PAGE_DISCOVERY_BANNER');
          modified = true;
        }
        break;
      }

      case '/link/page/rcmd/resource/show': {
        const blocked = getBlockedHomeCodes(cfg);
        if (data.data && Array.isArray(data.data.blocks)) {
          if (blocked.size > 0) {
            const nextBlocks = data.data.blocks.filter((b) => b && !blocked.has(b.bizCode));
            if (nextBlocks.length !== data.data.blocks.length) {
              data.data.blocks = nextBlocks;
              modified = true;
            }
          }
          for (const blk of data.data.blocks) {
            if (blk && blk.bizCode === 'PAGE_RECOMMEND_GREETING') {
              if (cleanGreetingDsl(blk.dslData)) modified = true;
              break;
            }
          }
        }
        if (blocked.size > 0 && data.data && typeof data.data.blockCodeOrderList === 'string') {
          try {
            const arr = JSON.parse(data.data.blockCodeOrderList);
            if (Array.isArray(arr)) {
              const nextArr = arr.filter((c) => !blocked.has(c));
              if (nextArr.length !== arr.length) {
                data.data.blockCodeOrderList = JSON.stringify(nextArr);
                modified = true;
              }
            }
          } catch (_) {
            // ignore malformed order list
          }
        }
        break;
      }

      case '/link/page/rcmd/block/resource/multi/refresh': {
        const blocked = getBlockedHomeCodes(cfg);
        if (Array.isArray(data.data)) {
          if (blocked.size > 0) {
            const nextList = data.data.filter((b) => b && !blocked.has(b.blockCode));
            if (nextList.length !== data.data.length) {
              data.data = nextList;
              modified = true;
            }
          }
          for (const blk of data.data) {
            if (blk && blk.blockCode === 'PAGE_RECOMMEND_GREETING' && blk.block) {
              if (cleanGreetingDsl(blk.block.dslData)) modified = true;
              break;
            }
          }
        }
        break;
      }

      default:
        break;
    }
  } catch (e) {
    console.log('[ncm] handler error (' + apiPath + '): ' + (e && e.message ? e.message : e));
    $done({});
    return;
  }

  $done(modified ? { body: encryptEapi(data) } : {});
})();
