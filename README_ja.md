# atpassport

atpassportは、atproto エコシステムにおけるユーザーのハンドル管理を支援するハンドルマネージャーです。

*英語版は [README.md](./README.md) を参照してください。*

## 使い方

[ハンドル一覧](https://atpassport.net/ja/handles)に最大15件のハンドルを登録できます。対応アプリで「atpassport でログイン」を選び、使いたいハンドルを選択します。認証はアプリと PDS の間で行われます。

別の端末でも同じ一覧を使うには「デバイス間で共有」を選びます。同期すると共有先の一覧が置き換わります。[使い方](https://atpassport.net/ja/about)もご覧ください。

## 特徴

- **UUID ベースのセッション管理**: ブラウザセッション (UUID) に対して複数の DID を紐付け可能。
- **署名付き Cookie**: 改ざん防止のための署名付きセッション Cookie (`HttpOnly`, `Secure`)。
- **FedCM ハンドル入力アシスト**: 対応クライアントでブラウザ標準のハンドル選択を利用可能。返される値は入力候補であり、認証はatproto OAuthで完了する必要があります。
- **多言語対応 (i18n)**: 英語、日本語、ポルトガル語、ドイツ語、フランス語、スペイン語をサポート。
- **Mantine UI**: ユーザーインターフェースによるハンドル管理。

## ディレクトリ構造

- `/packages/frontend`: Next.js (App Router) による本体アプリケーション。セットアップやビルドの詳細は [packages/frontend/README.md](./packages/frontend/README.md) を参照してください。
- `/packages/atpassport-client`: 外部アプリケーション向けのクライアントライブラリ。
- `/packages/atpassport-extension`: Chrome/Firefox 向けのブラウザ拡張機能。

## 貢献 (Contributing)
開発、バグ報告、翻訳の提供など、あらゆる形での貢献を歓迎します。詳細は [CONTRIBUTING_ja.md](./CONTRIBUTING_ja.md) を参照してください。

## ライセンス

MIT
