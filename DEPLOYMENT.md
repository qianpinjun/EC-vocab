# Cloudflare Pages 部署

- 正式地址：https://ec.checkriver.com/
- Pages 地址：https://ec-vocab.pages.dev/
- Cloudflare Pages 项目：`ec-vocab`
- 发布目录：`docs/`（纯静态，无需构建，也无需部署 Flask 后端）
- 生产分支标记：`main`
- 首次部署日期：2026-11-17
- 首次部署源码提交：`e608848ead61729c571fe01fa8a2e503a6b35043`
- 首次部署预览：https://379f5a44.ec-vocab.pages.dev/

## 最近一次部署

- 日期：2026-11-30
- 源码提交：`afed29d8b5848fa65b226f23fc0a45c3024da053`（与远端 `main` 一致）
- 部署预览：https://62c3d08d.ec-vocab.pages.dev/
- 发布结果：Cloudflare Pages 生产环境部署成功，正式域名已更新。
- 验证：14 个 JavaScript 文件语法及页面资源引用检查通过；正式域名上的首页、样式、全部页面脚本和词库 JSON 共 17 个文件，内容哈希均与本地一致；词库 JSON 包含 10 个单元、310 条词汇记录。
- 验证范围：未使用学生或管理员账号执行登录后的操作。
- 登录接口检查：Supabase 的 OPTIONS 预检及空登录请求均正确返回 `Access-Control-Allow-Origin: https://ec.checkriver.com`；空请求按预期返回 HTTP 400 和“请输入用户名和密码”。此前的域名跨域配置问题已修复，此次未修改 Supabase。

## 更新网站

当前使用 Direct Upload 手动发布，尚未配置 GitHub 自动部署。一键发布命令：

```bash
bash /Users/qian/LocalDocuments/git/pj/EC-vocab/deploy-cloudflare.sh
```

脚本自动获取 GitHub `origin/main` 最新提交，在临时目录提取该提交的 `docs/`，
检查 JavaScript 语法、页面资源引用和 JSON，再发布到生产环境。
工作区及当前分支不会被切换或合并，未提交或未推送到 `main` 的代码不会发布。
脚本仅更新 Cloudflare 静态站，Supabase Edge Function 代码仍需单独发布。

首次使用或登录过期时，先运行一次：

```bash
npx --yes wrangler@4.159.0 login
```

只检查最新版本、不发布：

```bash
bash /Users/qian/LocalDocuments/git/pj/EC-vocab/deploy-cloudflare.sh --dry-run
```

`ec.checkriver.com` 已绑定到该 Pages 项目，DNS 使用 CNAME 指向
`ec-vocab.pages.dev`，后续发布无需重复绑定域名。

## 数据行为

当前前端通过 `docs/js/cloud_config.js` 接入已有的 Supabase Edge Function，
用于账号、管理、排行榜及学习数据同步。本次发布范围为 `docs/` 下的静态资源，
Supabase 后端使用现有服务。浏览器本地数据按域名隔离。

## 首次上线验证

- JavaScript 语法与页面本地资源引用检查通过。
- 已发布词库与仓库 JSON 一致：9 个单元、270 条词汇记录。
- 正式域名 HTTPS 访问成功。
- 浏览器验证词库加载、单元切换、开始训练和正确答案反馈正常。
