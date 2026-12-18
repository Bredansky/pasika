# Env File Rule

`.env.example` and `.env` are the contract for a repository's environment variables. Each variable must be traceable to the page that issues its value and to the place where it is configured.

- Every variable declaration in `.env.example` or `.env` MUST have a `Source:` URL and a `Destination:` URL in the comment block directly above it.

## Incorrect — Variables Without Source and Destination Links

```sh
# YouTube Data API v3
YOUTUBE_API_KEY=your_api_key_here
YOUTUBE_CHANNEL_ID=your_channel_id_here
```

Why: a contributor sees the variable names but cannot tell where to obtain the values or where to configure them.

## Correct — Variables Grouped Under Source and Destination Links

```sh
# YouTube Data API v3
# Source: https://console.cloud.google.com/apis/credentials
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
YOUTUBE_API_KEY=your_api_key_here
YOUTUBE_CHANNEL_ID=your_channel_id_here
```

Why: the comment block directly above the variables names both the issuing page and the destination settings page, so the variable can be configured without guessing.

## Incorrect — Blank Line Breaks the Comment Association

```sh
# Source: https://console.cloud.google.com/apis/credentials
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables

YOUTUBE_API_KEY=your_api_key_here
```

Why: the annotation block is detached from the variable, so the variable is undocumented.

## Correct — Annotated Variables Separated by Blank Lines

```sh
# Source: https://console.cloud.google.com/apis/credentials
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
YOUTUBE_API_KEY=your_api_key_here

# Source: https://dev.twitch.tv/console/apps
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
TWITCH_CLIENT_ID=your_client_id_here
```

Why: each block carries both links for the variable directly below it.
