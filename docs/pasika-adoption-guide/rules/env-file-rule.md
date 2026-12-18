# Env File Rule

`.env.example` and `.env` are the contract for a repository's environment variables. Each variable must be traceable to the page that issues its value and to the place where it is configured.

- Every variable declaration in `.env.example` or `.env` MUST have a `Source:` URL and a `Destination:` URL in the comment block directly above it.

## Incorrect — Variable Without Links

```sh
YOUTUBE_API_KEY=your_api_key_here
```

Why: the variable has no `Source:` or `Destination:` comment above it.

## Correct — Variable With Source and Destination Links

```sh
# Source: https://console.cloud.google.com/apis/credentials
# Destination: https://vercel.com/bredanskys-projects/karaylo/settings/environment-variables
YOUTUBE_API_KEY=your_api_key_here
```

Why: the comment block directly above the variable carries both required links.
