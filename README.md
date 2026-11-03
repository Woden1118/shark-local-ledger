# 鲨鱼记账（离线 PWA）

基于 Expo SDK 57、React Native 和 Expo Router 的本地记账应用。当前主要交付可安装到 iPhone 桌面的离线网页版（PWA），无需 Apple Developer 账号；原生 Expo 入口也保留。

## iPhone 安装离线网页版

安装地址：[鲨鱼本地记账](https://shark-local-ledger.tartwood8.chatgpt.site)。当前为公开免登录站点；账单仍仅保存在设备，不会随站点公开。

1. 首次保持联网，用 **Safari** 打开正式 HTTPS 安装地址。
2. 点 Safari 的**分享 → 添加到主屏幕**；若有“作为网页 App 打开”开关，请开启，再点“添加”。
3. 从桌面新图标打开应用，进入**我的**，等待显示**已可离线使用**。
4. 开启飞行模式，关闭后重新打开桌面应用，确认能记账和查看图表。

添加到桌面前后的存储可能独立。请从桌面图标进入后再导入原账本、开始正式记账。账单仅保存在当前设备，定期在“我的”导出完整 JSON 备份；换手机、换浏览器或换网站地址时，通过 JSON 导入迁移。清理网站数据可能同时删除账本和离线资源。

首次安装和下载新版本需要网络，离线就绪后日常记账无需电脑运行或网络连接。有新版本时，在“我的”点“更新并重新打开”；更新不清空账本。

如果 Safari 或 Edge 在页面加载前显示“无法打开页面”或 `ERR_FAILED`，请记录具体错误并检查此域名的网络连通性。当前站点已免登录，网络、DNS 或 TLS 问题仍可能阻止浏览器到达站点。若能打开页面但离线组件异常，可联网访问[修复入口](https://shark-local-ledger.tartwood8.chatgpt.site/repair.html)更新组件。不要清理网站数据，以免删除本地账本。

Safari 普通标签页会保留浏览器地址栏；添加到主屏幕后从桌面图标打开，才会以独立应用方式显示。系统状态栏与底部手势区域由 iOS 管理。已启用 iOS standalone 的边缘延伸配置并保留安全区，页面会根据可见视口、安全区域和软键盘调整大小；短屏或横屏时可滚动查看完整内容。首页参考手机记账应用：居中标题、黄色顶部、五个真实快捷入口、白色通栏账单列表与更紧凑的底部导航。账本为空时显示真实空态，不添加示例流水。

主屏幕模式以 CSS 布局高度铺满页面，避免 iOS 少报可见高度而在底部露出空白；仅在文本输入唤起软键盘时缩小到可见区域。保留一次底部手势安全区，输入结束、旋转或重新回到前台时重新校准。模拟回归覆盖 852px 页面被少报为 793px、键盘收起后高度仍未恢复，以及透明/不透明状态栏；用户 iPhone 真机效果尚待核对。

离线组件在恢复联网和重新回到前台时检查资源、修复缺失文件；缓存故障会回退到网络，不阻断正常联网访问。只下载实际使用的 Ionicons 字体。

## 记账时复用内容

- 点击“记一笔”，在面板顶部切换“分类 / 最近 / 常用”。“最近”直接选用已记过的内容，无需先收藏；“常用”显示已保存的模板。
- 选用后带入金额、收支类型、分类和备注，修改后点“完成”才记入账本。新草稿日期默认今天；已经手动选择的日期会保留。
- 备注按收支类型和分类独立复用，只显示当前分类中账单及常用模板的历史备注；未选分类或新分类没有历史备注。切换分类时分别保留本次输入的备注草稿，不改变金额和日期。聚焦后进入紧凑的“填写备注”界面，顶部点“完成”返回；支持清空及最多 120 字。
- 在分类图标末尾点“分类设置”、记账面板左上角点“设置”，或进入“我的 → 分类设置”，可分别新增、修改和删除支出 / 收入分类，支持名称、图标和颜色。默认分类也可管理，同一收支类型不能重名。改名后保留分类 ID 和备注关联，并同步更新账单和模板的分类信息；删除分类保留已有账单及备注，该分类不再出现在新记账的分类、最近和常用列表中。
- 记账时勾选“存为常用”，保存后即可从“常用”再次使用。相同内容不会重复收藏；在“我的”管理已有模板。
- 明细页左滑只显示“删除”，确认后可立即撤销。
- 设计依据与参考产品见 [记账交互调研](docs/entry-experience-research.md)。

## 构建和验证 PWA

记账键盘右上角的“日期”键和金额区的日期按钮都会打开年、月、日三列滑动滚轮，支持手指上下滑动、点选相邻项及键盘调整。选中行居中高亮，保留“今天 / 昨天”快捷入口，点“确定”后应用，取消则保留原日期。切换小月或闰年会自动调整有效天数；支持 1–9999 年，短屏和横屏使用紧凑布局。补记或修改到其他月份后，首页会显示账单对应月份，金额和备注草稿会保留。

```powershell
npm run build:pwa
npm run verify:pwa
node scripts/verify-calendar.cjs
node scripts/verify-entry.cjs
node scripts/verify-mobile-entry.cjs
node scripts/verify-swipe.cjs
node scripts/verify-entry-reuse.cjs
npm run test:categories
node scripts/verify-mobile-viewport.cjs
node scripts/verify-pwa-runtime.cjs
npm run preview:pwa
```

正式文件生成到 `dist/`，电脑预览地址为 [http://localhost:8090](http://localhost:8090)。该地址仅用于电脑测试；iPhone 安装必须使用 HTTPS 网站地址。部署 `dist/` 的全部文件，并将 `/charts`、`/books`、`/settings` 的页面请求回退到 `index.html`。`sw.js` 必须按 JavaScript 返回且不使用长期缓存；项目提供 `_headers` 和 `_redirects` 配置。

构建会生成完整页面、图标、字体及脚本的版本缓存。Expo 导出的依赖资源会转换为 `/assets/` 下的普通文件名，并重新生成脚本内容哈希，避免托管平台过滤 `node_modules` 路径以及浏览器复用旧脚本。离线缓存会检查字体的二进制内容，拒绝把状态码 200 的 HTML 回退页当作资源；所有资源完整且有效才显示离线就绪。开发服务器不注册离线缓存，避免把开发预览误当成正式安装版。

## 启动实验版

在 `D:\Production` 运行：

```powershell
npx expo start --port 8081
```

电脑网页入口：[http://localhost:8081](http://localhost:8081)。终端同时会显示手机使用的 `exp://...` 地址和二维码。

记账应用没有账号登录；通过 Expo Go 运行实验版时，Expo 自身要求 iPhone 和电脑登录同一个 Expo 账号。

## iPhone 怎么打开

1. 在 App Store 搜索并安装 **Expo Go**，更新到支持 SDK 57 的版本。
2. 打开 Expo Go，点右上角账户图标，登录电脑当前使用的 Expo 账号。电脑可以用 `npx expo whoami` 查看账号，用 `npx expo login` 登录。
3. 手机与电脑连接同一个 Wi-Fi，保持开发服务器运行。
4. 回到 iPhone 桌面，打开系统 **相机**，对准电脑上的二维码，点识别出的“在 Expo Go 中打开”。iPhone 使用系统相机扫码，无需在 Expo Go 内寻找扫码按钮。
5. 第一次询问“本地网络”权限时允许访问，等待应用加载。

官方说明：[运行手机应用](https://docs.expo.dev/tutorial/create-your-first-app/)、[iPhone 的 Expo 账号要求](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)。

要把终端地址生成图片，可以运行：

```powershell
node generate_qr.js exp://你的电脑局域网IP:8081
```

图片保存在 `.expo/expo-go-qr.png`。地址以正在运行的终端为准；换网络后需要重新生成。

手机与电脑无法连接同一 Wi-Fi 时，停止原服务后使用：

```powershell
npx expo start --tunnel --port 8081
```

使用新的二维码。隧道需要网络服务可用，加载速度通常比局域网慢。

## 2026-10-27 更新

- 修复确认弹窗被全屏 CSS 撑开的问题；底部导航跟随可见视口，桌面宽度与正文对齐。
- 首页可整体滚动，支持 320px 窄屏及横屏；大金额自适应，保留黄白配色。
- 明细搜索备注、分类、金额和日期，可组合收入/支出、分类、所选月/全部月份，结果显示笔数与收支合计。
- 首页显示预算剩余/超支和剩余天数日均可用金额。
- 统计可前后切换周/月/年并回到今天；年趋势按月聚合，窄屏自动减少横轴标签。
- “我的 → 导入 CSV 账单”支持本地 UTF-8 文件或粘贴，先预览再确认，跳过重复及无效行。CSV 支持“类型/金额/日期”必填列，“分类/备注/ID/创建时间”可选，或英文 type/amount/date/category/remark/id/createdAt。适配本应用导出格式和同表头通用表格；不是支付宝/微信原始账单的自动适配器。
- CSV 复用 PapaParse，许可与参考项目见 THIRD_PARTY_NOTICES.md。导入失败时不保留部分新增记录；现有存储键和旧 JSON 备份兼容。

验证：`npm run typecheck`、`npm run lint`、`npm run test:ledger`、原有存储/键盘/日历/视口/PWA 回归脚本和浏览器预览。真机 Safari 键盘与主屏幕模式仍需设备实测。

## 已实现功能

- 明细、图表、账本、我的四个页面，使用 Expo Router 导航；底部五个等宽位置，记账按钮居中。
- 账本页提供月度收支概览、预算和历史月份明细入口。
- 空白初始账本，不自动生成演示流水。
- 支出与收入、生活分类、备注、今天/昨天快捷日期。
- 金额计算键盘，支持加减；计算结果出来后再次点“完成”保存。
- 流水编辑、删除和立即撤销删除。
- 月度预算、月度汇总和按日分组。
- 周/月/年分类饼图、扇区高亮、走势和排行榜。
- 常用记账模板、自定义分类。
- CSV 导出、JSON 备份、粘贴 JSON 导入；导入按记录 ID 合并。
- iPhone 系统分享；网页版直接下载备份文件。

分类管理使用跨平台界面；粘贴导入目前支持 iPhone 与网页，Android 尚未做完整验收。系统预算通知尚未加入。

## 数据保存

- **原生 iPhone / Expo Go**：账本保存在 `expo-sqlite` 本地数据库中。
- **PWA / 网页**：账本保存在当前浏览器当前网站地址的 `localStorage` 中；安装后的桌面应用可能使用独立存储。
- 金额在存储层使用整数分，显示和导出时转换为元。
- 两端账本独立，不自动同步；换设备使用 JSON 备份和导入。
- 更换浏览器、清理网站数据或卸载手机应用可能删除本地账本，请定期备份。

账本不上传到业务服务器。Expo Go 是开发运行环境，首次加载、刷新代码和连接开发服务器需要网络及电脑服务；它不是独立安装包。

## 校验命令

```powershell
npx expo lint
npx tsc --noEmit
npx expo-doctor
node scripts/verify-web-storage.cjs
npm run build:pwa
npm run verify:pwa
```

存储校验使用隔离的测试数据，不读取或修改真实浏览器账本。覆盖金额精度、重新加载、统计、预算、分类、模板、备份合并、CSV、编辑和删除恢复。

`npm run test:categories` 使用隔离的网页存储和内存 SQLite，覆盖类别增删改、同名校验、失败回滚、改名后的账单与模板、删除全部分类后重开，以及账单保留。此校验需要支持内置 `node:sqlite` 的 Node.js 22.13+。

## 独立 iPhone 安装包

项目已经配置 [eas.json](eas.json) 中的 `preview` 构建配置。独立版本需要通过 Apple 签名与设备分发流程；不能仅凭免费个人 Apple ID 把 EAS 生成的内部安装包永久装到任意 iPhone。

准备 Apple Developer 签名凭据后，注册测试 iPhone 并构建：

```powershell
npx eas-cli@latest device:create
npx eas-cli@latest build --platform ios --profile preview
```

内部 iOS 包只能安装到签名配置中登记的设备上。完成独立包安装后，使用账本不再依赖电脑开发服务器。参考 [EAS 内部分发说明](https://docs.expo.dev/build/internal-distribution/)。

当前交付离线 PWA，尚未生成或完成真机验收的独立 `.ipa`；使用 PWA 不需要执行以上原生签名流程。
