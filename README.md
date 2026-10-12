# 鲨鱼记账（离线 PWA）

基于 Expo SDK 57、React Native 和 Expo Router 的本地记账应用。当前主要交付可安装到 iPhone 桌面的离线网页版（PWA），无需 Apple Developer 账号；原生 Expo 入口也保留。

## iPhone 安装离线网页版

安装地址：[鲨鱼本地记账](https://shark-local-ledger.tartwood8.chatgpt.site)。当前为私有站点，使用创建站点的 ChatGPT 账号登录访问；账单仍仅保存在设备。

1. 首次保持联网，用 **Safari** 打开正式 HTTPS 安装地址，点 **Continue with ChatGPT** 完成网站自己的登录。即使已经登录 ChatGPT，这个私有网站也需要建立单独的登录会话；可以直接打开[网站登录入口](https://shark-local-ledger.tartwood8.chatgpt.site/signin-with-chatgpt)。
2. 点 Safari 的**分享 → 添加到主屏幕**。
3. 从桌面新图标打开应用，进入**我的**，等待显示**已可离线使用**。
4. 开启飞行模式，关闭后重新打开桌面应用，确认能记账和查看图表。

添加到桌面前后的存储可能独立。请从桌面图标进入后再导入原账本、开始正式记账。账单仅保存在当前设备，定期在“我的”导出完整 JSON 备份；换手机、换浏览器或换网站地址时，通过 JSON 导入迁移。清理网站数据可能同时删除账本和离线资源。

首次安装和下载新版本需要网络，离线就绪后日常记账无需电脑运行或网络连接。有新版本时，在“我的”点“更新并重新打开”；更新不清空账本。

如果 Safari 或 Edge 显示“无法打开页面”或 `ERR_FAILED`，先检查网站域名和登录跳转域名 `auth.openai.com` 的网络连通性。浏览器错误页不代表应用已经加载；不要通过清理网站数据排查，以免删除本地账本。看到 **Continue with ChatGPT** 则表示网站入口已连通，下一步是完成网站登录。

## 构建和验证 PWA

```powershell
npm run build:pwa
npm run verify:pwa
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

自定义分类和粘贴导入目前支持 iPhone 与网页，Android 尚未做完整验收。系统预算通知尚未加入。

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

## 独立 iPhone 安装包

项目已经配置 [eas.json](eas.json) 中的 `preview` 构建配置。独立版本需要通过 Apple 签名与设备分发流程；不能仅凭免费个人 Apple ID 把 EAS 生成的内部安装包永久装到任意 iPhone。

准备 Apple Developer 签名凭据后，注册测试 iPhone 并构建：

```powershell
npx eas-cli@latest device:create
npx eas-cli@latest build --platform ios --profile preview
```

内部 iOS 包只能安装到签名配置中登记的设备上。完成独立包安装后，使用账本不再依赖电脑开发服务器。参考 [EAS 内部分发说明](https://docs.expo.dev/build/internal-distribution/)。

当前交付离线 PWA，尚未生成或完成真机验收的独立 `.ipa`；使用 PWA 不需要执行以上原生签名流程。
