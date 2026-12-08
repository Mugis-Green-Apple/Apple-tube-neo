# Appple-Tube Neo

[Appple-Tube](https://github.com/Mugis-Green-Apple/Appple-Tube) のUIを進化させ、複数の取得システムを切り替えられるようにした非公式YouTubeクライアントです。

## 起動

Node.js 20 以上が必要です。

```bash
npm install
npm start        # http://localhost:3000
npm test
```

デプロイは Render(`render.yaml`)か Docker(`Dockerfile`)を使ってください。サーバーが必要なので GitHub Pages では動きません。

## 再生方法

自動 / 直接ストリーミング / 高画質(映像+音声) / HLS / サーバー中継 / ダウンロードして再生 / YouTube埋め込み / Cookieなし埋め込み / Invidious埋め込み

「自動」は順に試し、すべて失敗すると Cookieなし埋め込みになります。

## 取得元

| 取得元 | 検索・情報 | 再生URL |
| --- | --- | --- |
| youtubei.js (YouTube直接) | ○ | ○ |
| Invidious | ○ | ○ |
| Piped | ○ | ○ |
| siatube API | 検索・動画情報のみ | − |
| K-tube API | − | ○ |
| yt-dlp (インストール時のみ) | − | ○ |

画面の「接続経路」で、どの取得元が成功・失敗したか確認できます。

## 環境変数(任意)

`PORT` `PROXY_SECRET` `REGION` `INVIDIOUS_INSTANCES` `PIPED_INSTANCES` `SIATUBE_API` `KTUBE_EXTRACT` `KTUBE_STREAM` `KTUBE_WORKER` `YTDLP_PATH`
(一覧はカンマ区切り。既定値は `src/config.js`)

## 注意

- 公開インスタンスや外部APIは、停止・制限が頻繁に起こります。
- 中継とダウンロード再生はサーバーの通信量を使います。誰でもアクセスできる場所に置く場合は注意してください。
- K-tube の `/api/extract` は暗号化されていない HTTP です。このアプリが送るのは動画のURLだけです。
- 各サービスの利用規約と著作権法を守って使ってください。

## 参考にしたプロジェクト

コードは書き直していますが、取得方式とUIは以下を参考にしています。

- Mugis-Green-Apple/Appple-Tube (協力: Proxoo-team)
- mino-hobby-pro/MIN-Tube-Pro
- toka-kun/wkt-Plus (原作: wakame02)
- kuru-bana/Choco-Tube-Plus
- ajgpw/siatube
- KA1121Studio/K-tube-For-public-release
- senninsugar/sennin-tube-plus
- maransu/ryou
