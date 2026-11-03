# 2026-11-03 当前状态（优先于下方历史记录）

用户要求以鲨鱼记账完整核心体验为目标，集中补齐功能并统一发布，不再逐个入口反复交付。当前源仓库为 `/workspace/shark-local-ledger`，GitHub 为 `Woden1118/shark-local-ledger`。原 Site 仍为 `appgprj_6ac8f09e20c88191b4e63de04b5f6ab3`，当前公开地址为 https://shark-local-ledger.woden1118.chatgpt.site ，沿用原 ID 和访问范围。站点源码副本在 `/workspace/sites/shark-local-ledger`，业务源码位于其 `app-source/`，根目录构建脚本生成 `dist/`。

集中完善内容、能力边界和验证命令详见 `docs/shark-feature-audit.md`。新增能力共用账本上下文：账本/分类预算/定时规则/偏好存于现有 settings；账单与模板增加可兼容的 bookId/tags；SQL schema 4，网页原存储键保持不变。完整备份排除 privacy.* 解锁信息，包含 ledger.* 元数据。

不得把 PWA 关闭后的自动运行、官方云同步或原生小组件说成已实现。应用内定时补记、系统日历提醒导出、本机界面锁和文件备份为当前实际方案。部署应在整套回归通过后一次发布；版本号和部署结果以 Sites 返回为准。原始历史记录保留在下方。

---

# 鲨鱼记账任务续接记录

更新日期：2026-10-09。

## 最新排查：电脑和手机仍无法打开正式地址

本轮已读取归档「鲨鱼记账」（`01a120a3-aefc-7fa3-b092-07c662903f72`）。用户截图为 Edge 访问正式站点的 `ERR_FAILED`；用户确认手机 Safari 能打开 ChatGPT，且已经登录同一账号。

原 Site 仍 active、owner-only（custom，仅 owner），最新 deployment `appgdep_6ac8fb0cf28481919020196450fb009e` 仍 succeeded；最近一小时 worker 错误事件为空。首次 curl 返回 401，随后在同一原始网址复现 TLS 握手失败（curl 35、Node fetch failed），之后连接恢复，连续三次 Node 请求均返回 401。401 的正文是托管平台的 `Continue with ChatGPT` 登录页，并非应用入口 HTML。不能凭未认证请求的 401 将用户的 ERR_FAILED 定性为未登录。

网站自己的登录入口为 `https://shark-local-ledger.tartwood8.chatgpt.site/signin-with-chatgpt`，实测 302 跳转到 `auth.openai.com/oauth/authorize`。普通 CLI 请求认证页返回 Cloudflare 403 challenge，不能据此认定用户浏览器也被拒绝。登录 ChatGPT 和建立此私有 Site 的会话是两个步骤。已请用户在手机 Safari 打开上述登录入口，实机结果待反馈。

电脑启用了 Clash Verge / Meta TUN，系统 DNS 返回 fake-IP（站点 A 为 198.18.0.63、AAAA 为 2001:2::3c）。IPv4、IPv6及显式本地代理均曾出现握手失败；后续连接自行恢复，暂未证实代理是根因。没有改变系统代理、DNS、站点权限或部署。

浏览器自动化工具三次因无法获取 request-header policy 而失败，未能复核完整线上画面；不得称手机或线上已修好。已通过 Lint、typecheck、PWA 离线缓存回归及网页存储回归。README 补齐网站自身登录入口和错误页排查说明。继续保留本地账单，不清理网站数据；若用户选择公开免登录入口，必须先取得明确改变访问范围的授权，再复用现有 Site 更新权限和验证，无需新建站点。

## 最新需求：改为离线网页版 PWA

### 最新修复：线上图标显示方框

用户打开正式地址后发现所有图标变为方框。已在用户线上页面复现，控制台出现字体 NetworkError。只验证本地离线页面未能覆盖这次发布故障。最小线上字体探针证实：经过同站点授权后，原 `/assets/node_modules/@expo/vector-icons/.../Ionicons...ttf` 返回 200、text/html、1689 字节，与真实字体不符；发布归档包含字体，排除本地打包遗漏。

修复在 `scripts/build-pwa.cjs` 中将导出依赖资源扁平化到 `/assets/<原哈希文件名>`，重写资源 URL 并重新生成入口 JS 内容哈希。Service Worker 验证资源状态、拒绝非页面的 HTML 响应，并检查 TTF 二进制头；离线修复也会重下无效资源。`scripts/verify-pwa.cjs` 加入“200 HTML 假字体”回归测试，先失败再通过；`scripts/verify-published-font.cjs` 用隐藏 stdin 接收同站点短期授权，线上只读核对真实字体，不保存或打印凭据。

修复版已在同一个私有地址发布成功。project_id 不变；deployment_id `appgdep_6ac8fb0cf28481919020196450fb009e`，version_id `appgprj_6ac8f09e20c88191b4e63de04b5f6ab3~appgver_0f14d78350848191b334aaee3de2e3d1`，发布源提交 `339c738939e2ea933b5063aa33f996f6f7832148`，缓存版本 `b7406d2a6f835ebc6b75`，入口 `entry-06bcdd0df86052371d8515af45c404dd.js`。线上新字体请求返回 200、application/octet-stream、389724 字节，SHA256 与本地导出完全相同，探针通过。构建、Lint、类型检查、离线回归和重复生成一致性检查通过。

用户原线上标签在验收期间被关闭/移除；自动浏览器重新访问线上地址出现 ERR_FAILED，并且错误页的 data URL 被工具策略禁止访问，没有绕过。线上字体资源已核对，修复后的完整线上画面尚未在自动浏览器复核。不要误称线上截图已验收。现有缓存需联网刷新，再到“我的”点击“更新并重新打开”；不能让用户清理网站数据，否则可能丢账本。原站点权限和用户账单未改变。

同一发布产物在临时本地 8092 地址完成 390×844 手机尺寸验收：鱼形标志、月份箭头、预算、空账本图标与底部五栏均正常，控制台没有字体错误；资源完成二进制校验后显示离线就绪。关闭 8092 服务器后刷新首页，图标仍正常。截图 `.expo/verification-pwa-icons-fixed.jpg` 是本地修复版预览，并非线上截图。8092 预览服务已停止，8090 此前也已停止。

用户没有 Apple Developer 账号，明确接受把当前应用改为离线网页版。主要交付改为 Safari 添加到 iPhone 主屏幕的 PWA，保留 Expo 原生代码，无需再把独立 IPA 或 Expo Go 作为离线交付前提。

已加入 `public/manifest.webmanifest`、本地生成的 192/512/180 像素图标、完整资源预缓存 Service Worker、网页专用 `PwaSupport.web.tsx` 与“我的”离线就绪/安装/更新入口。`app.json` 的 Web 输出为 single。`npm run build:pwa` 导出并生成版本缓存；`preview:pwa` 在 8090 提供正式资源；`verify:pwa` 检查缓存、路由、字体、升级隔离与安装失败。开发模式不注册 Service Worker。

Service Worker 只缓存应用资源，不缓存账本或未知请求；所有资源齐全才报告离线就绪。新版本等待用户点击后激活，避免打断草稿，并保留上一个版本的静态资源给其他打开的窗口。网页账本仍由 localStorage 保存在设备，定期 JSON 备份；原生账本、开发预览、HTTPS 安装地址及 Safari/桌面应用之间不保证共用数据，需导出导入迁移。

已通过 `npx expo lint`、`npx tsc --noEmit`、正式 Web 构建、`npm run verify:pwa` 和 `node scripts/verify-web-storage.cjs`。浏览器完成真实关闭 8090 服务器后的四页刷新冷启动、12.34 元临时流水保存后刷新持久化、统计与账本联动、离线 JSON 下载；测试流水已经删除。390×844 手机尺寸检查通过，截图 `.expo/verification-pwa-offline.jpg`。这是浏览器离线模拟验收，尚未在用户 iPhone 实机验证飞行模式。

HTTPS 托管使用同一新建私有 Site，身份已原子保存到 `.expo/pwa-site/.openai/hosting.json`，project_id 为 `appgprj_6ac8f09e20c88191b4e63de04b5f6ab3`。此独立发布目录仅包含静态产物，不含真实账本；后续复用这个 ID，不可重复注册。

发布成功（Sites 原生部署状态 succeeded）：https://shark-local-ledger.tartwood8.chatgpt.site 。deployment_id 为 `appgdep_6ac8f28d1b8881919940095f0b5fb729`，version_id 为 `appgprj_6ac8f09e20c88191b4e63de04b5f6ab3~appgver_6c09dc1288c881918aeddadff5ac1c08`，静态源提交 `d8f821941f5955e85ea21fba7865005616cbe08e`，缓存版本 `6fb9aa685e8c06c2fc7d`，44 个资源。站点保持默认私有，首次在线访问需同一 ChatGPT 账号登录；没有上传用户账单。仅发布副本提交/推送，原工作区未提交。

最终补齐了缓存资源被清理后的联网修复、Service Worker 代码也参与版本哈希和可重复生成 PWA 元数据。模拟测试覆盖断网修复失败时保留已有缓存、联网修复后恢复就绪；浏览器实测新版本提示、用户点击激活、重新关闭服务器后冷启动成功。Lint、类型检查、正式构建与全部离线测试通过。

后续更新：先在原目录 `npm run build:pwa`，将完整新 `dist/` 同步到 `.expo/pwa-site/dist/`（移除旧哈希脚本，避免残留）。按 Sites hosting 技能打开同一 Site、推送和打包静态副本，再发布同一 project_id。Windows 打包需要进程 PATH 加入 `C:\Program Files\Git\bin` 并设置 `TAR_OPTIONS=--force-local`，防止 GNU tar 将 `D:` 当远程地址；不要持久保存短期 Git 凭据。当前 8090 正式预览服务器为完成离线验收已停止，原 8081 Expo 开发服务保留。

## 恢复的任务

来源是本机归档的用户会话 `01a10ad3-2b95-7c90-9ee1-8c2e8f36e88b`，工作目录为 `D:\Production`。

用户要一个 iPhone 本地运行、接近鲨鱼记账风格的记账实验版，常规选择按推荐执行。最后的要求是修好网页版白屏、自行验收到可交版，并说明 iPhone 如何扫码打开。用户希望完成实际工作后再审查。

归档中断在网页存储适配、Lint 修复及 Expo 补丁依赖升级之后。本次从现有工作区接续，保留之前未提交的修改，没有重置或提交代码。

## 当前实现

- Expo SDK 57（`expo@57.0.27`），Expo Router 路由在 `src/app/`。
- iPhone 使用 SQLite；网页使用 `src/database/db.web.ts` 的 localStorage 适配器。
- 收入/支出、整数分存储、月度预算、流水编辑/删除/撤销、统计图、常用模板、自定义分类、CSV、JSON 备份合并。
- 底部导航为「明细 / 图表 / 记账 / 账本 / 我的」五个等宽位置；新增 `/books` 月度账本页。
- 初始账本为空；网页和手机数据各自保存，不自动同步。

本次补修了：

1. 网页版原生 Alert 空实现导致的无响应操作，加入网页弹窗宿主。
2. 网页导出错误调用手机文件 API，加入浏览器文件下载适配。
3. 删除撤销回调捕获旧状态，改为读取最新删除记录。
4. 单个分类占比 100% 时圆环消失，改用分段圆弧。
5. SVG 原生触摸事件在网页触发 React 错误，加入网页 SVG 扇区组件。
6. 自定义分类入口原本落在设置页滚动内容外，移入预算与设置区域。
7. 二维码脚本使用旧的硬编码输出路径，改为接受实际服务 URL 并写入 `.expo/expo-go-qr.png`。
8. README 补齐 iPhone 系统相机扫码、Expo 同账号要求、网页存储和独立 iOS 包的真实分发条件。

## 已验证的证据

- `npx expo lint`：通过。
- `npx tsc --noEmit`：通过。
- `npx expo-doctor`：21/21 通过。
- `node scripts/verify-web-storage.cjs`：通过；使用隔离存储，覆盖空账本、金额精度、重新加载、统计、预算、分类、模板、备份按 ID 合并、CSV 引号换行、编辑、删除和恢复。
- `npx expo export --platform web --output-dir .expo/verification-web`：通过。
- iOS Expo manifest 与实际 Metro bundle：均返回 HTTP 200；manifest 为 SDK 57，包含当前 Expo 账号，最终 bundle 约 6.94 MB。
- 实际浏览器操作：新增支出/收入、刷新保留、编辑、删除/撤销、模板使用、预算、单分类与多分类圆环、扇区点击、高亮、收入切换、趋势、JSON/CSV 下载、JSON 预览/合并均通过。
- 本次浏览器验收创建的三条临时流水、一个模板和预算已移除，重载后恢复空账本。
- 当前浏览器页面已留作可打开的实验版。

截图：`.expo/verification-home.jpg` 是最终空账本；`.expo/verification-chart.jpg` 展示临时测试流水的统计效果（截图中的测试流水已移除）。

## 本次手机入口

本次服务：`npx expo start --offline --port 8081`，网页 `http://localhost:8081`，手机 `exp://192.168.1.245:8081`。已核对局域网 manifest 中的 Expo 账号为 `woden1118`。

上述地址和进程是本次运行状态，下次继续时应重新确认服务与电脑 IP，不能直接假定仍然运行。需要时参照 README 启动，并用新终端地址重新生成二维码。

iPhone 步骤：安装/更新 Expo Go，右上角账户图标登录 `woden1118`，与电脑连接相同 Wi-Fi，打开 iPhone 系统相机扫描二维码，再点“在 Expo Go 中打开”，允许本地网络访问。记账软件本身没有账号系统。手机扫码说明依据当前 Expo 官方文档。

## 实际限制与后续

### 最新追加：导航对齐与账本页

用户指出原四栏导航不对齐，要求增加一个页面并让记账居中。已新增账本页，提供所选月份收支与结余、预算设置、前六个月的账本明细入口，支持跨年月份切换。五栏导航统一字号和标签基线，普通图标共用固定高度，黄色记账按钮位于第三栏；凸起圆钮完整包含在原生触摸区域内，并处理底部安全区域。

本次 `npx expo lint`、`npx tsc --noEmit` 通过。浏览器核对 320、390、629 像素宽度的居中与标签对齐，验证四页切换、账本刷新直达、预算入口、跨年月份跳转以及新增流水后概览刷新；12.34 元临时测试流水已删除。最终页面截图为 `.expo/verification-books.jpg`，浏览器停留在 `http://localhost:8081/books`。

### 仍待完成的手机交付

- iPhone 实机尚未直接验收；当前证据证明 iOS 代码能够打包、服务和账号信息可用，不等于已在用户手机上运行。
- 当前交付 Expo Go / 网页实验版，独立 `.ipa` 尚未构建。独立包需要 Apple 签名与设备登记，不能按旧 README 的“免费个人 Apple ID 永久安装”表述交付。
- 系统预算通知尚未加入。Android 自定义分类和粘贴导入暂未支持，也未进行完整 Android 验收。
- 后续先完成用户手机上的扫码运行验收；如要脱离电脑使用，再按 EAS 的签名与分发流程构建独立包。
