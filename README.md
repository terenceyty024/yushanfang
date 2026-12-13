# 独家御膳房 · 家庭菜谱与今日点菜

一个完全属于你们自己的「家常菜馆」：菜谱和照片存在你自己的 GitHub 仓库里，免费、永久、随时可调；家人打开网页就能像点菜一样挑今天吃什么，点完自动汇总成**买菜清单**发给掌勺人。

---

## 它能做什么

- **菜谱库**：菜名、照片、分类、简介、食材、做法、标签、招牌推荐
- **今日点菜**：分类浏览、搜索、菜品详情、加减数量、备注、用餐人数
- **买菜清单**：按所选菜品自动汇总食材、同名同单位自动合并数量（如两份红烧肉的五花肉合并成 1000g）
- **三种发送方式**：
  1. 一键复制清单文本 → 微信粘贴发给掌勺人
  2. 生成分享链接 → 打开即看（点菜数据编码在链接里，不需要服务器）
  3. 保存成图片 → 长按保存或下载后发送
- **后台管理**：网页上直接增删改菜谱、上传照片，点保存自动提交到 GitHub
- **离线可用**：添加到手机桌面后像 App 一样打开，断网也能看缓存的菜谱

---

## 一、部署到 GitHub（一次性，约 10 分钟）

### 1. 建仓库
1. 打开 <https://github.com/new> 登录（没有账号就先注册）
2. Repository name 填 `yushanfang`（可自定，后面网址会用到）
3. 选 **Public**（免费 Pages 最省事）
4. 不要勾选任何初始化选项，直接 **Create repository**

### 2. 上传文件
把本目录下**所有文件和文件夹**（`index.html`、`admin.html`、`css/`、`js/`、`data/`、`assets/`、`manifest.webmanifest`、`sw.js`、`README.md`）上传到仓库根目录。

可以用网页上传，也可以在电脑上执行：

```bash
cd yushanfang
git init
git add .
git commit -m "init 独家御膳房"
git remote add origin https://github.com/你的用户名/yushanfang.git
git branch -M main
git push -u origin main
```

### 3. 开启 GitHub Pages
1. 进入仓库 → **Settings** → 左侧 **Pages**
2. Build and deployment → Source 选 **Deploy from a branch**
3. Branch 选 `main`，目录选 `/ (root)` → **Save**
4. 等 1–2 分钟，打开：<https://你的用户名.github.io/yushanfang/>

这就是你们永久的网址。

### 4. 添加到手机桌面（像小程序一样用）
- **iPhone**：Safari 打开网址 → 分享 → 添加到主屏幕
- **Android**：Chrome 打开网址 → 菜单 → 添加到主屏幕

---

## 二、配置后台自动保存（掌勺人做一次）

后台地址：<https://你的用户名.github.io/yushanfang/admin.html>

1. 打开 GitHub → 右上角头像 → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens**
2. **Generate new token** → 名字填 `yushanfang` → Repository access 选 **Only select repositories** 并勾选你的菜谱仓库
3. Permissions → **Contents** 设为 **Read and write** → 生成并复制 Token（只显示一次，妥善保存）
4. 在后台页面展开「GitHub 连接设置」，填：
   - owner：你的 GitHub 用户名
   - repo：仓库名（如 `yushanfang`）
   - branch：`main`
   - Token：刚才复制的
5. 点 **测试连接**，显示「连接成功」即可；点 **保存设置**

> Token 只存在这台设备的浏览器里，不会上传到任何第三方。换设备需要重新填一次。

---

## 三、日常怎么用

**你老婆（点菜人）**
1. 打开网址（或桌面图标）→ 按分类/搜索挑菜 → 点「＋」加入
2. 填用餐人数、给掌勺人的备注
3. 点「复制清单 · 发微信」粘贴发你；或点「分享链接」/「存成图片」发你

**你（掌勺人）**
1. 收到清单 → 照着「买菜清单」采购 → 按菜品详情里的做法烹饪
2. 要改菜谱：打开 `admin.html` → 左侧选菜或「新增」→ 编辑 → 上传照片 → 点「保存到 GitHub」

---

## 四、从原「独家御膳房」迁移数据

1. 尽量从原小程序导出文字（Excel/CSV/JSON）和照片
2. 文字整理成 JSON 格式（可参考 `data/recipes.json`），图片放进 `assets/food/`
3. 在后台点「导入」选择 JSON → 核对列表 → 点「保存到 GitHub」
4. 也可以在对话里把文字和照片直接发给 AI 助手，让它帮你整理成上面的格式

字段说明见 `data/recipes.json`。`ingredients` 建议写成数组且每条为「名称 数量」，例如 `"五花肉 500g"`，这样买菜清单才能自动合并同类食材。

---

## 五、数据放在哪里 / 会不会丢

- 菜谱数据：`data/recipes.json`
- 菜品照片：`assets/food/`
- 每次后台保存都会产生一次 Git commit，历史改动可随时回溯
- GitHub 仓库是你们自己的，不依赖任何小程序服务商；只要 GitHub 在，数据就在
- 建议偶尔用后台的「导出」下载一份 JSON 留底

---

## 六、常见问题

**Q：改了菜谱，网页上没变？**
刷新页面即可。若开了离线缓存，多刷一次或关掉重开；数据文件采用网络优先，通常一次刷新就生效。

**Q：照片上传后不显示？**
确认保存菜谱成功，且 `assets/food/` 下确实有对应文件；文件路径是相对于网页根目录的 `assets/food/xxx.jpg`。

**Q：保存时报 403 / 404？**
Token 权限没给 Contents 读写，或没授权这个仓库；重新生成 Token 并在后台「测试连接」确认。

**Q：手机能直接改菜谱吗？**
技术上可以（后台是网页），但建议只在你的设备上改，避免误操作。点菜端没有任何编辑入口。
