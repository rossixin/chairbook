# Syncthing 三端同步配置指南（电脑 ↔ 手机 ↔ 常在线小主机/NAS）

> **English summary:** This guide shows how to keep a chairbook workspace (plain Markdown boards, handoffs and memory files) in sync across your main computer, phone, and an always-on hub (a mini-PC, NAS or home server running Syncthing in Docker) — free, peer-to-peer, no cloud account required. All paths below are generic placeholders; replace them with your own.

目标：把 chairbook 工作手册所在的 Obsidian vault（或纯 Markdown 文件夹）在**电脑、手机、常在线枢纽设备**三端自动双向同步。不依赖第三方付费云，所有数据只在你自己的设备之间点对点传输。

## 拓扑

```text
           常在线枢纽（小主机 / NAS / 服务器：7×24 在线，Docker 跑 Syncthing，兼每日快照）
                    ╱                                      ╲
        电脑（Obsidian vault 或 Markdown 文件夹）             手机（Obsidian App + Syncthing 客户端）
                         三端均为 Send & Receive 双向同步
```

电脑和手机各自与「常在线枢纽」同步，不要求电脑和手机同时在线——枢纽一直在，谁改了都会经它同步到另一端。

## 落地步骤

> 下面示例里的 `/srv/chairbook-vault`、`/path/to/your-vault` 和 `你的用户名` 都是占位符，请换成你自己的实际路径和用户名。

1. **在常在线枢纽上启动 Syncthing 容器**（把枢纽上的 vault 目录映射进容器 `/data/chairbook-vault`）：
   ```bash
   mkdir -p /srv/chairbook-vault
   docker run -d --name syncthing \
     --restart=unless-stopped \
     -p 8384:8384 -p 22000:22000/tcp -p 22000:22000/udp \
     -v /srv/chairbook-vault:/data/chairbook-vault \
     syncthing/syncthing
   ```
   打开 Syncthing 网页管理界面（默认 `http://<枢纽IP>:8384`），添加一个共享文件夹，**路径填容器内路径 `/data/chairbook-vault`**（不是宿主机路径）。注意 `/srv/chairbook-vault` 现在专门存放 vault 文件，Syncthing 自身配置仍保存在容器默认配置目录中，不会和笔记混在一起。

2. **电脑装 Syncthing**（Windows / macOS / Linux 均有免费客户端），把你现有的 Obsidian vault 目录（例如 `/path/to/your-vault`）设为同步文件夹，与枢纽配对。

3. **手机装 Syncthing 客户端**（Android 推荐 Syncthing-Fork；iOS 可用 Möbius Sync 或同类客户端），新建一个本地文件夹与枢纽配对，再让 Obsidian App 打开这个文件夹作为库。

4. **`.stignore`（放在同步文件夹根目录，避免界面状态和临时缓存跨设备打架）**：
   ```text
   /.obsidian/workspace.json
   /.obsidian/workspace-mobile.json
   /.obsidian/cache
   /.trash/
   /.chairbook/vectors.json
   .git/
   *.tmp
   *.temp
   .DS_Store
   Thumbs.db
   ```
   - `/.chairbook/vectors.json` 是可选语义检索生成的本地向量缓存，可以随时重建。不同电脑各自生成，不同步它能减少没必要的同步冲突。
   - **不要整个排除 `.obsidian/`**——那样 Obsidian 插件、主题和快捷键就不会同步到手机，手机端会变成没有插件的「毛坯房」。

5. **枢纽每日快照（防误删的最后一道保险）**：
   Obsidian 里删除文件默认不进系统回收站，而 Syncthing 会把这个删除操作忠实同步到所有设备。建议用系统定时任务（cron）每天保留一份快照：
   ```bash
   # 先手动建快照目录
   sudo mkdir -p /srv/vault-snapshots
   # crontab -e 添加下面一行（把 <你的用户名> 换成有权限读取该目录的用户，或写在 root 的 crontab 里）
   # 每天 22:00 执行快照
   0 22 * * * rsync -a --delete /srv/chairbook-vault/ /srv/vault-snapshots/latest/
   ```
   上面示例用 `latest/` 保存最新一份镜像；如果你需要按日期保留多天历史快照，建议配合 `rsync --link-dest`（硬链接去重，节省磁盘）或按你自己的备份习惯定期归档并清理旧快照。

6. **验收**：
   - 电脑改一个文件，1–2 分钟内在手机能看到；
   - 手机改一个文件，电脑上也能看到；
   - 把手机断网改一个文件再恢复网络，能正确合并同步、不出现 `.sync-conflict-*` 冲突文件（前提是没有两端同一时刻改同一行）。

## 已知边界（诚实说明）

- **Syncthing 不做文本自动合并**：如果两台设备在离线时同时修改了**同一个文件的同一行**，可能产生 `.sync-conflict-*` 文件。Chairbook 的项目进度（`Where things stand` / `Next`）通常由 AI 在 `board close` 时写入，而你的个人想法写在独立的 `Owner's word` 区块，日常错开使用冲突概率较低，但**尽量避免人和 AI 在两端同时改同一行**。
- 为了避免 AI 覆盖另一个 AI 刚写的内容，Chairbook 在 `handoff update` 和 `board close --expect` 里提供了修改时间（mtime）检查；文件通过 Syncthing 刚同步到另一端的几秒钟内，最好不要让两台机器同时开工同一个任务。
- 枢纽不在线时，电脑和手机各自离线正常工作；等枢纽重新上线后，改动会自动补齐同步，不会丢数据。
