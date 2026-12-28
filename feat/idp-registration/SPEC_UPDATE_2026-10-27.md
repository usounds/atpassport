# IdP Registration・HVP 最新仕様とAtPassportの検証方針

記録日: 2026-10-27  
対象: 公開IdP Registration APIドラフト（文書日付2026-10-26）と、それが参照するHandle Verification Protocol（HVP）  
比較対象: `feat/safari` の `bcb906c`

## この文書の位置付け

今回の会話で確認した仕様変更、必須・任意の区分、AtPassportをIdPとして検証し続ける方法を記録する。実装計画の承認や採用決定ではない。ソースの静的照合に基づき、実機での仕様適合性やブラウザの対応状況を確認したものではない。

IdP Registrationは標準化途中のCommunity Groupドラフトであり、atproto全体へ導入が義務付けられたものではない。以下の「必須」は、今回確認した最新ドラフトの登録ハンドル・federation経由の方式を実装する場合を指す。従来の明示的なconfigURLによるFedCMとは区別する。

`feat/safari` 内の `SPEC_GAP_PLAN_2026-10-01.md` は旧時点の比較資料である。特にDNSの `iss=` 委任、config由来の発行元情報、既存assertion endpointを使う説明は、最新版の登録経由の方式にはそのまま適用できない。

## 1. 大きく変わった点

最新版は、ハンドルの発行元解決と証明をHVPへ委ねる構成になっている。

| 項目 | feat/safariの試作 | 最新ドラフトの登録経由の方式 |
| --- | --- | --- |
| 発行元解決 | `_web-identity.<handle>` TXTの `iss=atpassport.net` を確認 | ハンドル→DID→DID文書の `HandleVerification` サービスから発行元を決定 |
| federation宣言 | `/fedcm/config.json` の `federations` | 発行元の `/.well-known/handle-verification` にある `federations` |
| アカウント・ログイン先 | configURLを使う既存経路 | 発行元siteの `/.well-known/web-identity` にある `accounts_endpoint` と `login_url` |
| 選択後の結果 | 既存assertion endpointによる入力補助トークン | HVTと、ブラウザがRP・nonceへ結び付けるKB-JWTを組み合わせたHVT+KB |
| RP側の処理 | 入力補助データを読み、後続OAuthへ進む | HVT+KBを検証し、ハンドルを独立に解決して発行元も確認 |
| 戻り値の `configURL` | DEV configURLを返す | 登録providerでは空文字。発行元は検証したHVTの `iss` から識別 |
| アカウント一覧 | 拡張のPush済み一覧を使用 | 通常のaccounts endpoint取得が基本経路。Account Registry APIとの併用も可能 |

登録providerはconfigURLを持たず、従来の `id_assertion_endpoint` ではなくHVPの `issuance_endpoint` を利用する。既存configのフィールド名を変更するだけでは移行できない。

## 2. 何が必須で、何が任意か

| 機能・仕組み | 区分 | 内容 |
| --- | --- | --- |
| HVPによるハンドル→DID→発行元解決 | 必須 | ハンドルとDIDの対応、および正当な発行元を確認する |
| DID文書の `HandleVerification` サービス | 必須 | 発行元を明示する。PDSの指定だけでは代用できない |
| HVP発行元メタデータ・発行endpoint・署名鍵の公開 | 必須 | `/.well-known/handle-verification` で `federations`、`issuance_endpoint`、`jwks_uri` などを公開する |
| `accounts_endpoint` と `login_url` の宣言 | 必須 | 発行元siteのwell-knownに置く。Push対応だけで宣言を不要にはできない |
| ログイン状態の通知 | 必須のフロー要件 | 登録・候補取得時にログイン状態を利用する。ログアウトとハンドル登録解除は別操作 |
| HVT+KBの生成とRPによる検証 | 必須 | ブラウザが新しい鍵ペアを生成し、RP originとnonceへ結び付ける。RPも検証する |
| Account Registry API（Accounts Push） | 任意の追加機能 | ブラウザへアカウント一覧をPushする。対応する場合に通常取得を補助・置換する |
| IdPからの `register(handle)` 呼び出し | 登録方法の一つ | IdPが利用者の同意を得て登録する経路。利用者がブラウザへハンドルを入力する経路もある |

`register(handle)` を省略しても任意ハンドルが自動的に候補になるわけではない。利用者の手入力など、仕様の登録・選択フローを通る必要がある。手入力UIの提供は仕様上SHOULDであり、すべてのブラウザで常に使えるとは限らない。

Accounts Pushなしでも、ログイン状態を確認したブラウザが `accounts_endpoint` から候補を取得することで方式は成立する。AtPassportのPush限定方針を残す場合、それは拡張固有の対応範囲として整理する。

HVPは本人のハンドル管理を検証する仕組みであり、投稿やデータ取得の権限を与えるものではない。atprotoのAPIへのアクセスが必要なら、引き続きOAuthなどの認可フローが必要になる。

## 3. DID解決と発行元の指定

HVPのdomain handle解決では、まず `_handle.<handle>` TXTや `https://<handle>/.well-known/handle` からDIDを探す。新しい記録が存在しないことを規定の条件で確認できた場合、既存の `_atproto` や `/.well-known/atproto-did` へフォールバックする。通信障害を単純に「記録なし」として扱わない。

続いてDID文書の `id` と、`alsoKnownAs` のハンドルへの逆参照を検証し、`HandleVerification` サービスから発行元を取得する。

AtPassportはPDSそのものでなくても発行元になれる。例えばテスト用DID文書のserviceに、次の指定を追加する形になる。

```json
{
  "id": "#handle_verification",
  "type": "HandleVerification",
  "serviceEndpoint": "https://dev.atpassport.net"
}
```

これはサービス項目の例であり、そのままDID文書全体を置き換えるものではない。実際の更新方法・権限・記法はDID methodに従う。既存のPDS指定を変更する必要はない。

重要な制約:

- 最新版では `_web-identity` TXTの `iss=atpassport.net` だけでは発行元指定にならない。
- `#atproto_pds`、PDSの認可サーバー、DID文書の配信元から発行元を推測しない。
- 既存atprotoハンドルからDIDが解決できても、`HandleVerification` がなければHVPの発行元解決は成立しない。
- 発行元として指定するだけでは実装完了にならない。AtPassport側でログイン中アカウントとハンドルの管理関係を確認し、HVPの要件に従ってHVTを発行する必要がある。

## 4. AtPassportを仮のIdPにした検証は続けられるか

続けられる。ただし、何を検証したことになるかを区別する。

| 方法 | 公開DID文書の更新 | 検証できる範囲 |
| --- | --- | --- |
| 現在の試作を継続 | 不要 | Safari UI、Push保存、アカウント選択、既存assertionなど。最新HVP方式への適合は示さない |
| テスト用resolver・fixtureで発行元解決を差し替える | 不要 | HVP発行・鍵結び付け・RP検証などの実装。公開記録を使う一連の解決の確認にはならない |
| 専用のテスト用ハンドル・DIDでAtPassportを指定する | 必要 | 公開記録による発行元解決を含む、最新方式の一連の検証 |

普段使いのDIDを変更せず、専用のテスト用ハンドルと更新可能なDIDを使って進められる。テスト用DID文書にもハンドルとの対応と `HandleVerification` が必要で、AtPassport側にもHVP endpoint等の実装が必要になる。

現在の「AtPassportに任意ハンドルを追加して、AtPassportをその発行元として扱う」経路は、最新版への準拠を目指す場合、そのままでは成立しない。アカウントをPushすることと、公開記録で発行元として認められることは別である。

## 5. atprotoはAccount Registry APIを使う予定か

今回確認した公開情報では、採用予定を確定できない。

Blueskyは分散型サービス向けFedCMの標準化を資金面で支援している。担当のEmelia Smith氏の2026-10-02付進捗報告でも、atproto等を対象としたIdP Registrationとアカウント選択UXの検討が説明されている。ただし、Account Registry APIの採用確約は確認できていない。

次の3点は別の話として扱う。

1. FedCMをatprotoで使いやすくするための標準化活動があること。
2. IdP RegistrationやHVPのドラフトがatprotoの利用を想定していること。
3. Blueskyや各PDSが、特定APIを製品に採用すると決定したこと。

仕様上利用できることを、atproto側の採用予定やPDS実装済みの証拠としない。10月2日の報告は10月26日のドラフトより前であり、最新HVP構成への賛同・採用を示すものでもない。

## 6. 既存実装から活かせるものと今後の候補

活かせる基盤:

- ハンドル登録とPushアカウント保存を分離した構造。
- 登録時の利用者同意と拡張所有の選択画面。
- 表示用 `username` と独立した `handle`、登録ハンドルによる候補の絞り込み。
- 保存期限の処理。
- Safariの表示、アニメーション、ネイティブ通信基盤。

`feat/safari` 内の新しいDEVハンドル登録試作は、確認時点でFirefoxの通常ウィンドウ・既定コンテナ限定であり、Safariの既存経路と同一ではない。

会話で提示した進め方は、既存Safariの明示config方式を維持しつつ、専用テスト用DIDでHVP方式を別経路として設計・検証するもの。これは提案であり、実装・DID更新・配布・デプロイを決定したものではない。

## 一次資料

- [IdP Registration API 公開ドラフト](https://w3c-fedid.github.io/idp-registration/) — 今回確認した文書日付は2026-10-26。
- [Handle Verification Protocol](https://samuelgoto.github.io/handle-verification/draft-goto-handle-verification.html) — 特に§5.2、§6.4、§7〜10。
- [Working to Decentralize FedCM — AT Protocol](https://atproto.com/blog/working-to-decentralize-fedcm) — 2026-03-09の公式発表。
- [Update #1: Getting started and keeping momentum](https://decentralizing-fedcm.leaflet.pub/3mwwdgslgms2c) — Emelia Smith氏の2026-10-02付進捗報告。

各リンクは更新される可能性がある。この文書は今回の調査・会話時点の整理であり、将来の実装時には対象版を再確認する。
