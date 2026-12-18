# Env File Rule

`.env.example` and `.env` are the contract for a repository's environment variables. Each variable must be traceable to the page that issues its value and to the place where it is configured.

- Every variable declaration in `.env.example` or `.env` MUST have a `Source:` URL and a `Destination:` URL in the comment block directly above it.

## Incorrect — Prose Directions Instead of Annotation Labels

```sh
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables

# YouTube Data API v3 (REQUIRED)
# Get API key from: Google Cloud Console -> APIs & Services -> Credentials -> Create API Key
# https://console.cloud.google.com/apis/credentials
# YOUTUBE_API_KEY=your_api_key_here
# YOUTUBE_CHANNEL_ID=your_channel_id_here
```

Why: the destination sits in a separate header and the source is an unlabeled prose link, so `pasika/env-file-documentation` cannot associate either one with `YOUTUBE_API_KEY` or `YOUTUBE_CHANNEL_ID`.

## Correct — Annotated Provider Groups

```sh
# YouTube Data API v3
# Source: https://console.cloud.google.com/apis/credentials
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
# YOUTUBE_API_KEY=your_api_key_here
# YOUTUBE_CHANNEL_ID=your_channel_id_here

# Twitch Helix API
# Source: https://dev.twitch.tv/console/apps
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
# TWITCH_CLIENT_ID=your_client_id_here
# TWITCH_CLIENT_SECRET=your_client_secret_here
# TWITCH_CHANNEL_NAME=your_channel_name_here
```

Why: each group starts with the two labeled links, so every commented-out variable in the group resolves to the page issuing its value and the Vercel settings page where it is configured.

## Incorrect — Blank Line Detaches the Links in .env

```sh
# Source: https://developer.x.com/en/portal/dashboard
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables

ANALYTICS_X_API_KEY=<your X API key>
```

Why: the blank line leaves `ANALYTICS_X_API_KEY` without a directly attached comment block, so the variable is reported even though the links are right above it.

## Correct — Annotated Variables in .env

```sh
# Source: https://developer.x.com/en/portal/dashboard
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
ANALYTICS_X_API_KEY=<your X API key>
ANALYTICS_X_API_SECRET=<your X API secret>
ANALYTICS_X_ACCESS_TOKEN=<your X access token>
ANALYTICS_X_ACCESS_SECRET=<your X access secret>

# Source: https://t.me/BotFather
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
ANALYTICS_TELEGRAM_BOT_TOKEN=<token from @BotFather>
```

Why: local `.env` files repeat the same labeled links as `.env.example`, so the pairing stays valid both for the committed template and for the ignored local file.
