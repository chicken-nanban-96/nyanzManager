# HTTP接続・実ブラウザ試験（開発者用、架空データのみ）

Node.js 22 でリポジトリ内から `node tests/local-connected-host.mjs` を起動し、同じ端末の http://127.0.0.1:4173/ を開く。架空管理者/架空利用者を明示選択して接続する。終了時にサーバーの全試験データが消える。Google認証・Drive・GAS・本番データへの接続は一切行わない。外部公開、LAN共有、プロキシ公開、ポート転送は禁止。

- HTTP hostはloopbackのみにbindし、Host/Origin/Content-Type/サイズを検証。外部originを拒否、no-store、CSP、非公開パス拒否。利用者は2種の固定fixtureのみ。トークンはランダム生成・サーバー内ハッシュ化、ブラウザメモリ内のみ。実OAuthの代替にはしない。
- `node tests/connected-http-checks.mjs` : Node実HTTPで共有保存・再送・下書き・認証等を検証。
- `node tests/connected-browser-checks.mjs` : 開発端末のChrome（CHROME_BINで実行ファイル指定可）、一時プロファイル、CDPを用いてモバイル幅の実DOMを試験。ヘッドレスChromeのsandbox無効化は隔離CI内に限ること。外部サイトへの遷移を試験しない。
- `node tests/run-synthetic.mjs` : 既存全回帰とHTTP試験。GitHub Actionsは既存生成物一致、全回帰、実Chromeを別ステップで確認。

接続はメモリ保存のサーバー境界まで。ネットワーク越しのGAS、実Googleログイン、永続Drive、Safari/iPhone、負荷・通信断・複数端末は未検証。試験環境のセッション発行は明示的にfixture専用のため、本番に移植しない。公開試験版v0.1.33と既存GASは変更しない。
