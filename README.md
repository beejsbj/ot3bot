# OT3Bot

[![CI](https://github.com/beejsbj/ot3bot/actions/workflows/ci.yml/badge.svg)](https://github.com/beejsbj/ot3bot/actions/workflows/ci.yml)

A "Frankenstein" Android app: **OpenBot's mobile shell** on top, **Threebot's back end** underneath.

> **Noncommercial use only.** OT3Bot contains code from OpenBot, which is licensed under the
> PolyForm Noncommercial License 1.0.0. You may use, change and share OT3Bot for noncommercial
> purposes only. See [Licenses](#licenses).

Download the APK from [Releases](https://github.com/beejsbj/ot3bot/releases).

- **From OpenBot** (`openbot-hub/openbot`, `apps/mobile`): the Expo + React Native stack and its exact
  library versions and patches, the native-token theme (`src/brand/tokens-native.css`, `global.css`),
  Inter, the icon set, HeroUI Native + Uniwind, the big-header system (`large-title`, Android header
  blur, glass capsule, Android header buttons), chat text styles, the word-by-word streaming fade,
  the "thinking" shine, and the motion curves (240 ms user-message rise, 220 ms reply fade, 22 pt
  circular bubbles). Everything OpenBot-specific is gone: accounts, servers/WebRTC, agents runtime,
  marketplace, email, voice, widgets, car, watch, analytics, onboarding.
- **From Threebot** (`swk-tools/threebot`): the model of a Bot. A Bot is a T3 Code project with one
  main thread, kept by the Threebot gateway. OT3Bot signs in to the gateway with its password,
  lists Bots from `GET /api/bots`, and talks to the Bot's T3 thread over T3's WebSocket RPC through
  the gateway's `/t3/ws` proxy (`orchestration.subscribeShell`, `orchestration.subscribeThread`,
  `message.dispatch`, `run.interrupt`, `runtime-request.respond`). "Make a Bot" turns a T3 project
  into a Bot through `POST /api/bots/adopt`, or creates a fresh one through `POST /api/bots`.

## What you need

A running Threebot gateway (`threebot up`, default port 3780) in front of T3 Code, reachable from the
phone: Tailscale (`https://<host>.<tailnet>.ts.net`) is the easy one; a plain `http://` LAN address
also works. Cloudflare Access sign-in isn't supported yet.

## Build

Needs Bun 1.4, Node 22, JDK 17 and 21, and the Android SDK (platform 37, build tools 37.0.0,
NDK 27.1.12297006, CMake 3.22.1).

```sh
bun install           # applies patches/ (from OpenBot) via patchedDependencies
bun run typecheck
bun run prebuild      # generates android/ (not committed)
bun run android:apk   # release build with the JS bundled in, signed with the debug key
```

The APK is `android/app/build/outputs/apk/release/app-release.apk` (arm64-v8a only).

## CI and releases

- **CI** (`.github/workflows/ci.yml`) runs on every push to `main` and every pull request: install,
  typecheck, version check, JS bundle, then the Android build. The APK is kept as a workflow artifact.
- **Release** (`.github/workflows/release.yml`) runs on a `v*` tag. Bump `version` in both
  `package.json` and `app.json` (and `android.versionCode` in `app.json`), commit, then
  `git tag v0.1.2 && git push --tags`. The workflow builds the APK and attaches it, with its SHA-256,
  to a GitHub Release.
- **Signing.** Without secrets, releases are signed with the Android debug key. To sign with your own
  key, add these repository secrets: `ANDROID_KEYSTORE_BASE64` (the `.jks` file, base64-encoded),
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Android won't install
  an APK signed with a different key over an existing install, so switching keys means uninstalling
  once. Never commit a keystore.

## Layout

- `src/app/` – screens (Expo Router): Home (Bots), chat, connect, make-bot, settings
- `src/features/gateway/` – Threebot gateway HTTP client, T3 RPC client, store
- `src/features/chat/` – transcript model, bubbles, cards, composer, Markdown
- `src/features/bots/` – Bot avatar and Home row
- `src/shared/`, `src/brand/` – OpenBot's shell pieces, lightly trimmed

## Licenses

- OpenBot is under the **PolyForm Noncommercial License 1.0.0** (`third_party/OPENBOT-LICENSE.md`,
  notice in `third_party/OPENBOT-NOTICE.txt`). The files copied from it, and so OT3Bot as a whole,
  may be used for noncommercial purposes only, and any copy you pass on must carry that license and
  its two "Required Notice:" lines (copyright Synthetify Labs; commercial licenses from licenses@openbot.run).
- Threebot is **MIT** (`third_party/THREEBOT-LICENSE.txt`); keep its copyright notice with the code
  ported from it (`src/features/gateway/t3-rpc.ts`, `src/features/chat/model/transcript.ts`).
- The app icon is original. No OpenBot or Threebot logos are used.
