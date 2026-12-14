# 微信小程序去广告调研与审计备忘（暂不建模块）

> 审计日期：`2026-12-15`  
> 审计范围：`loon-index` 中全部微信小程序通用与聚合插件（`Kelee/WexinMiniPrograms_Remove_ads.lpx`、`zirawell/wechatAdBlock.lpx`、`zirawell/wechatAppletGeneral.lpx`、`ddgksf2013/Applet.lpx`、`fmz200/WeChatMiniAds.lpx`、`sooyaaabo/WeChat.lpx`、`mist-whisper/WeChat_Enhance.lpx`、`ZenmoFeiShi/WxPureDominion.lpx`）及全部关联脚本。  
> 结论：本文件留档全部安全审计发现、高危 MITM 红线清单、跨模块冲突规则与推荐架构，供后续需要新增 `wechat-miniprogram` 模块时直接按图落地，无需重复全量审计。

---

## 1. 协议层边界与实际去广机理

1. **官方「流量主」原生广告（Banner / 原生模板 / 插屏 / 格子 / 激励视频控制面）与新版 `fasttmpl` 公众号广告**
   - 走微信自研加密 **MMTLS** 私有协议（`short/long.weixin.qq.com` 及 `dns.weixin.qq.com.cn/mmtls/...`），任何 HTTP MITM 代理（Clash / Loon / Surge）均无法解密或篡改控制面元数据（2026-12-15 实机抓包已证实新版微信 `fasttmpl` 公众号文章正文及文末广告元数据同样不再走 `https://mp.weixin.qq.com/mp/getappmsgad`）。
   - 网络层可彻底拦截其广告素材与 UI CDN（实机抓包确认 2026 年现网主要走 `wxsmw.wxs.qq.com`、`wximg.wxs.qq.com`、`wxa.wxs.qq.com`——已以 `DOMAIN-SUFFIX, wxs.qq.com` + `wxsmsdy.video.qq.com` + `wxsnsad.tc.qq.com` 纳入本仓 `wechat.plugin` 并提供 `REJECT`/`DIRECT` 一键切换，避免锁死激励视频领奖）及 WAP WebView 广告接口（`mp.weixin.qq.com/wapad/{getaddata,reportaddata}` — 亦已纳入 `wechat.plugin`）。
   - **切勿拦截或 MITM**：`servicewechat.com`（小程序运行时 Referer/源）、`wxapp.tc.qq.com`、`mp.weixin.qq.com/wxagame`（小游戏核心）。
   - **谨慎对待广点通/优量汇**（`mi.gdt.qq.com`、`v.gdt.qq.com`、`adsmind.gdtimg.com`）：属于全局跨 App SDK 域名，拦截会同时杀掉其他 App 的激励视频，建议交给用户全局去广规则，若纳入须默认 `DIRECT`。
2. **第三方 SaaS 点单 / 问卷 / 支付后广告（最高性价比、最低误杀）**
   - **企迈点单 SaaS（QMAI）**：`webapi.qmai.cn` / `miniapp.qmai.cn`（覆盖霸王茶姬、挪瓦咖啡、LINLEE、陈香贵等数十家茶饮咖啡小程序）。注意不能用 `Kelee` 的粗暴 `reject_dict` 拦 `/web/catering/advertising/`（易导致等待 `detailInfo` 结构的页面卡空白），应采用加固版 `zirawell_qmai.js` 置 `popDayLimit=0`、`adType=4` 并清空 `adLandingInfoList`。
   - **美团餐饮扫码点餐 SaaS**：`rms.meituan.com`（已统一收口至本仓 `meituan.plugin`）。
   - **二维火扫码点餐 SaaS**：`meal.2dfire.com/shop/dialog/get_dialog_info_list`（原生 `reject_dict(200)`）。
   - **问卷星完成页**：`image.wjx.cn` + `kaoshi.wjx.top`（不要直接用有 bug 的 `zirawell_wjx.js`，改用 Loon 原生 `response.body.replace` 翻转 `isRandShowAward = 0` 并注入 `<style>#divAward,#divPromoteVas{display:none!important}</style>`，既保留 DOCTYPE 又零 JS 崩溃风险）。
   - **收钱吧支付后购物广告**：纯域名规则 `DOMAIN, ads-shopping.shouqianba.com, REJECT`（零 MITM）。
3. **Clash 运行时关键限制（已核对 `Clash-Client` 源码）**
   - `[MITM] hostname` **不能**随 `[Argument]` `switch` 动态移除；只要模块开启，清单中的全部域名都会进入 MITM。
   - Clash iOS 硬上限为 20,000 条（懒签发叶证书，Aho-Corasick 前置过滤），因此大规模 MITM 列表的主要风险不是性能，而是 **TLS 证书锁定（上限 32 条 bypass 记录）与高敏域安全暴露面**。

---

## 2. 必须硬拒绝的高危 MITM 域名与坏上游

### 2.1 高危敏感域名（严禁加入 MITM）
- **银行 / 支付 / 保险 / 社保**：
  - 交通银行信用卡：`creditcardapp.bankcomm.com`
  - 招商银行 / 掌上生活：`xyk.cmbchina.com`、`weclub.ccc.cmbchina.com`、`mbmodule-openapi.paas.cmbchina.com`
  - 建设银行建融家园：`opss.qiye.ccbhome.cn`
  - 工商银行工银e生活：`elife.icbc.com.cn`
  - 中国人保 PICC：`smsp.epicc.com.cn`
  - 天府通社保/金融：`chl.tf.cn`（`/socso/`）、`wechat.tf.cn`（`/mini-financial/`）
  - 财付通 / 微信乘车码：`ccmsupport-sz.tenpay.com`、`payapp.weixin.qq.com`
  - 汇付天下支付商户：`mcsp.cloudpnr.com`、`saas-ad.cloudpnr.com`
  - 美团支付钱包：`npay.meituan.com`
- **医疗 / 运营商充值 / 实名票务**：`api.jiahui.com`、`chong.qq.com`、`wx.online-cmcc.cn`、`wx.10086.cn`、`m.sh.189.cn`、`wcmp.189.cn`、`mobile.12306.cn`、`pan.baidu.com`。
- **危险通配符 MITM（严禁使用）**：
  - `*.youzan.com`（会解密成千上万有赞商户收银台/支付域）；
  - `*.sh.wxgateway.com`（微信云托管共享网关，会解密无数无关小程序；同程若需启用必须钉死精确子域 `a1d5b283e-wx621112590b635086.sh.wxgateway.com`）；
  - `capis*.didapinche.com`、`tf*.istrongcloud.com`。

### 2.2 发现的上游安全问题、死链与 Clash 运行期 Bug
1. **`ddgksf2013/Applet.lpx` + `ddgksf2013_applet.js`（阻断拒绝）**：MITM 34 个杂牌个人博客与通配域（`*.tslt.xyz`、`*.smkj33.top`、`*.ddly666.top`）及共享 BaaS `api.bspapp.com`；脚本调用 QX 专属 `$done(e)` 传字符串，在 Clash Loon 模式下 100% 失效且含正则转义错误与破坏 JSON 结构 bug。
2. **`kelee_chayanyuese_remove_ads.js`（第三方资产注入）**：硬编码覆盖 `item.value = "https://kelee.one/Resource/Script/WexinMiniPrograms/chayanyuese/cyys1.jpg"`，违反零第三方运行时依赖红线。
3. **`zirawell_cotti.js`（14.8 KB，Clash 严重断连 Bug）**：内嵌 13.7 KB CryptoJS，但在 `http-request` 阶段对放行分支调用无参 `$done()`（Clash Loon 语义为 `closeConnection` 直接断连！），且用 QX 语法 `{status: "HTTP/1.1 404 Not Found"}`；`sooyaaabo_wx.lpx` 还错把它挂到 `response if` 阶段导致无法读取 `$request.body`。
4. **`zirawell_yunda.js`**：同样使用 QX 专属 `{status: "HTTP/1.1 404 Not Found", headers: ""}`，在 Clash Loon `http-request` 中无法返回本地 404，需改 `{ response: { status: 404, body: "" } }`。
5. **`zirawell_wjx.js`**：正则 `/^isRandShowAward =1;/g` 缺 `/m` 永不命中；`getElementById().parentNode.removeChild()` 无判空崩溃；`documentElement.outerHTML` 丢弃 `<!DOCTYPE html>` 破坏排版。
6. **`fmz200/WeChatMiniAds.lpx`**：所引用的全部 12 个 `Repcz/Tool` 脚本均已 **HTTP 404**。
7. **`zirawell/wechatAdBlock.lpx`**：含 2 处 404（`zirawell_hengdian.json`、`zirawell_mt_aggregate.json`），且后者与 `zirawell_meituanwm.js` 同 URL 冲突；`mist_wx_enh.lpx` 含 `[MITM]` 漏逗号 typo `wx.10086.cnsecurity.wechat.com` 且劫持全微信与 `IP-ASN,132203` 走 `PROXY`。
8. **误标与过宽规则**：`Kelee`/`sooyaaabo`/`mist` 均将拼多多快团团 `api.pinduoduo.com/api/ktt_gateway/...` 误标为「收钱吧」；`applets.jtexpress.com.cn` 直接整域拦截存在误伤极兔风险；`zirawell_wechatApplet.js` 挂到 `lawsonapi.yorentown.com/area/sh-lawson/app/v\d` 过于宽泛，且在 M Stand 删除 `nearbyShopInfo` 可能影响附近门店展示。

---

## 3. 与现有仓库模块的精确边界（防冲突规则）

后续若建设 `wechat-miniprogram.plugin`，**严禁**重复纳入以下已由专用模块接管的域名：
- `api.pinduoduo.com` → 已由 [pinduoduo.plugin](../modules/loon/pinduoduo.plugin) 接管（含 `ktt_gateway`）。
- `api.m.jd.com`、`wqs.jd.com` → 已由 [jd.plugin](../modules/loon/jd.plugin) 接管（`lop-proxy.jd.com` 京东快递不冲突）。
- `m5.amap.com`、`m5-zb.amap.com` → 已由 [amap.plugin](../modules/loon/amap.plugin) 接管。
- `*.meituan.com`（含 `apimobile`/`web`/`cdb`/`rms`/`mall.meituan.com`）→ 已由 [meituan.plugin](../modules/loon/meituan.plugin) 统一接管。
- `mp.weixin.qq.com`（含 `/mp/*` 与 `/wapad/*`）→ 已由 [wechat.plugin](../modules/loon/wechat.plugin) 统一接管。

---

## 4. 精选非金融小程序清单（供未来快速落地）

| 分类 | 精选小程序与干净域名（零金融/支付/医疗/通配符） | 处理方式建议 |
| :--- | :--- | :--- |
| **纯广告/追踪域（零 MITM）** | 收钱吧 `ads-shopping.shouqianba.com`、猫眼 `ad.maoyan.com`、闪送 `ads.ishansong.com`、丰巢 `dsp.fcbox.com`、小电 `smarket/file.dian.so`、小兔充充 `ad.xiaotucc.com`、永辉 `sauron-report.yonghuivip.com`、云快充 `et.ykccn.com`、速停车 `ad-{api,files}.4pyun.com`、捷停车 `e.jparking.cn`、ALDI `tracker-prd.aldi.com.cn`、朵朵 `ad.duoduo.link` | 直接下沉 `[Rule] DOMAIN, ..., REJECT` |
| **通用 SaaS 引擎** | 企迈点单 `webapi/miniapp.qmai.cn`、二维火 `meal.2dfire.com`、问卷星 `image.wjx.cn` + `kaoshi.wjx.top` | QMAI 用加固单脚本；二维火与问卷星纯原生 Rewrite |
| **快递物流** | 顺丰 `ucmp/shopic/ucmp-static/mcs-mimp-web.sf-express.com`、EMS `ump/ec.ems.com.cn`、丰巢 `webchatapp.fcbox.com`、中通 `hdgateway/fscdn.zto.com`、申通 `customer-app.sto.cn`、圆通 `mec.yto.net.cn`、德邦 `www.deppon.com`、菜鸟 `cn-acs.m.cainiao.com`、闪送 `miniprogram.ishansong.com`、达达 `supplier-api.imdada.cn`、货拉拉 `qapi/appuser-static.huolala.cn` | 仅 EMS 双层 `moduleJson` 需 JS，其余全原生 Rewrite |
| **出行 / 航旅 / 充电宝** | 滴滴青桔 `htwkop.xiaojukeji.com`、滴滴代驾 `daijia.kuaidadi.com` + `as.xiaojukeji.com`、哈啰 `api.hellobike.com`、T3 `passenger.t3go.cn`、曹操 `minicap.caocaokeji.cn`、首汽 `gw-passenger-wap.01zhuanche.com`、享道 `passengerapi.saicmobility.com`、携程 `m.ctrip.com`、同程 `wx.17u.cn` + `a1d5b283e-wx621112590b635086.sh.wxgateway.com`、南航 `wxapi/extra.csair.com`、华住 `api-fouth-mem.huazhu.com`、如家 `wx.bthhotels.com`/`app.homeinns.com`、掌上公交 `wx.mygolbs.com`、怪兽 `aag.enmonster.com`、来电/搜电/街电/小兔充充、云快充 `gw3.ykccn.com`、小桔充电 `energy.xiaojukeji.com` | 全部可转为 Loon 原生 Rewrite（免 10+ 微脚本） |
| **餐饮 / 咖啡 / 茶饮** | 麦当劳 `api.mcd.cn`、肯德基 `res/dynamicad.kfc.com.cn`、必胜客 `res.pizzahut.com.cn`、星巴克 `3pp.starbucks.com.cn`、瑞幸 `capi.lkcoffee.com`、Manner `triangle.wearemanner.com`、M Stand `api.prod.dj.mstand.cn` / `wechat-api-dj.mstand.cn`、茶颜悦色 `miniapp.sexytea2013.com`、CoCo `coco-com.e.verystar.net`、一点点 `cappapi.alittle-tea.com`、古茗 `newton.gumingnc.com`、茶百道 `cbd-gateway-service-applets.hualala.com`、奈雪 `tm-api.pin-dao.cn`、蜜雪冰城 `mxsa.mxbc.net`、老乡鸡 `member.lxjchina.com.cn` | 仅茶颜悦色需简单 JS（剔除 `kelee.one` 图），其余全原生 Rewrite |
| **商超零售 / 影院** | 全家 `minifm.maxxipoint.com`、罗森 `lawsonapi/plt.yorentown.com`、便利蜂 `api.blibee.com`、永辉 `api/activity.yonghuivip.com`、多点 `flow.dmall.com`、沃尔玛 `mapi.ghsmpwalmart.com`、百果园、大众点评 `mapi/m.dianping.com`、饿了么 `waimai-guide.ele.me`、转转 `app.zhuanzhuan.com`、猫眼 `wx/vod-movie/api.maoyan.com`、万达电影 `misc-api-prd-mx.wandafilm.com` | 仅罗森 `/mina/systemSetting` 需 JS，其余全原生 Rewrite |

**推荐精简脚本架构**：未来如需新建 `modules/loon/wechat-miniprogram.plugin`，全量 50+ 高频非金融小程序仅需 **1 个约 120 行的单一自托管脚本**（仅处理企迈 QMAI / EMS / 罗森 / 茶颜悦色 4 处结构化变换），其余全部使用 Clash 原生 `[Rule]` 与 Loon 3.5 条件 `[Rewrite]`，按 `generic_ads` / `delivery` / `travel_power` / `food_drink` / `retail_life` 5 项开关组织。
