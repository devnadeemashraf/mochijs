# Security Policy

## Supported Versions

| Version              | Supported |
| :------------------- | :-------- |
| `0.1.x` (MVP / Main) | Yes       |

## Reporting a Vulnerability

Please **do not** open public GitHub issues for security vulnerabilities (including plugin sandbox escapes, XSS in HUD overlays, or path traversal in CLI/typegen tools).

Email security details and reproduction steps to `security@mochijs.dev` (or open a private GitHub Security Advisory). Maintainers acknowledge reports within 48 hours and provide remediation timelines upon triage.

## Plugin Security Model

Mochi plugins declare explicit capabilities in `mochi-plugin.json` (`permissions`). Before installing third-party plugins, review their requested permissions and source repository links via `mochi hub info <plugin-id>`.
