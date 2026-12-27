# @mailzeno/mcp

Official [Model Context Protocol](https://modelcontextprotocol.io) server for
[MailZeno](https://mailzeno.dev). Connect any MCP-compatible agent — Muse,
Cursor, Claude Desktop, Claude Code, and others — to your MailZeno account and
send email through your own SMTP or Gmail-connected sender.

## Tools

| Tool | Description |
| --- | --- |
| `send_email` | Send an email with subject, HTML/text body and optional base64 attachments (max 5 files, 3 MB total). |
| `send_template_email` | Send an email from a template saved in the MailZeno dashboard, filling its `{{placeholders}}` with variables. |
| `check_health` | Verify the MailZeno API is reachable. Sends nothing. |

## Setup

1. Create an API key in the [MailZeno dashboard](https://mailzeno.dev/dashboard).
2. Add the server to your agent's MCP configuration:

```json
{
  "mcpServers": {
    "mailzeno": {
      "command": "npx",
      "args": ["-y", "@mailzeno/mcp"],
      "env": {
        "MAILZENO_API_KEY": "your-mailzeno-api-key"
      }
    }
  }
}
```

### Muse

Add the JSON above to your Muse MCP settings, then ask Muse to send an email.

### Cursor

Add the JSON above to `.cursor/mcp.json` in your project (or Cursor Settings → MCP).

### Claude Desktop / Claude Code

Add the JSON above to your Claude MCP configuration
(`claude_desktop_config.json`, or `claude mcp add mailzeno -- npx -y @mailzeno/mcp`
with `MAILZENO_API_KEY` set in the environment).

## Configuration

| Environment variable | Required | Default | Description |
| --- | --- | --- | --- |
| `MAILZENO_API_KEY` | Yes | — | Your MailZeno API key. |
| `MAILZENO_BASE_URL` | No | `https://api.mailzeno.dev` | MailZeno API base URL, e.g. for a self-hosted deployment. |

## Requirements

- Node.js 18 or newer.
- A MailZeno account with a connected SMTP or Gmail sender.

Full documentation: https://docs.mailzeno.dev/mcp

## License

MIT
