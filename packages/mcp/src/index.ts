#!/usr/bin/env node
/**
 * MailZeno MCP server.
 *
 * Lets any MCP-compatible agent (Muse, Cursor, Claude Desktop/Code, ...)
 * send email through a MailZeno account using the public MailZeno API.
 *
 * Configuration (environment variables):
 *   MAILZENO_API_KEY  (required) Your MailZeno API key from the dashboard.
 *   MAILZENO_BASE_URL (optional) API base URL. Defaults to https://mailzeno.dev
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_KEY = process.env.MAILZENO_API_KEY;
const BASE_URL = (process.env.MAILZENO_BASE_URL || "https://mailzeno.dev").replace(/\/+$/, "");

if (!API_KEY) {
  console.error(
    "MAILZENO_API_KEY is not set. Create an API key in the MailZeno dashboard " +
      "(https://mailzeno.dev/dashboard) and pass it as the MAILZENO_API_KEY environment variable.",
  );
  process.exit(1);
}

interface ApiResult {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
}

async function apiRequest(path: string, init: RequestInit): Promise<ApiResult> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
      ...(init.headers ?? {}),
    },
  });
  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  return { ok: response.ok, status: response.status, data };
}

function toolResult(result: ApiResult, successText: string) {
  if (result.ok) {
    return {
      content: [
        {
          type: "text" as const,
          text: `${successText}\n${JSON.stringify(result.data, null, 2)}`,
        },
      ],
    };
  }
  const message =
    typeof result.data.error === "string"
      ? result.data.error
      : "MailZeno API request failed";
  const code = typeof result.data.code === "string" ? ` (${result.data.code})` : "";
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: `MailZeno API error ${result.status}${code}: ${message}`,
      },
    ],
  };
}

const attachmentSchema = z.object({
  filename: z.string().min(1).describe("File name, e.g. invoice.pdf"),
  content: z.string().min(1).describe("Base64-encoded file content"),
  contentType: z
    .string()
    .optional()
    .describe("MIME type, e.g. application/pdf. Optional."),
});

const server = new McpServer({
  name: "mailzeno",
  version: "0.1.0",
});

server.registerTool(
  "send_email",
  {
    title: "Send email",
    description:
      "Send an email through MailZeno using the connected account's own SMTP or Gmail-connected sender. " +
      "Provide from, to, subject and html and/or text content. Attachments are supported as base64 " +
      "(max 5 files, 3 MB total). Optionally pass smtpId to choose a specific sender account from the " +
      "MailZeno dashboard; omit it to use the account default. Returns success and the messageId.",
    inputSchema: {
      from: z
        .string()
        .min(1)
        .describe('Sender address, e.g. "Acme <hello@acme.com>" or "hello@acme.com"'),
      to: z
        .union([z.string().email(), z.array(z.string().email()).min(1)])
        .describe("Recipient email address, or a list of recipient addresses"),
      subject: z.string().min(1).describe("Email subject line"),
      html: z.string().optional().describe("HTML body of the email"),
      text: z.string().optional().describe("Plain-text body of the email"),
      smtpId: z
        .string()
        .optional()
        .describe("Optional sender account ID from the MailZeno dashboard"),
      attachments: z
        .array(attachmentSchema)
        .max(5)
        .optional()
        .describe("Optional attachments, base64-encoded (max 5 files, 3 MB total)"),
    },
  },
  async (args) => {
    if (!args.html && !args.text) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: "Provide html and/or text content, or use send_template_email with a saved template.",
          },
        ],
      };
    }
    const result = await apiRequest("/api/v1/emails", {
      method: "POST",
      body: JSON.stringify(args),
    });
    return toolResult(result, "Email sent successfully.");
  },
);

server.registerTool(
  "send_template_email",
  {
    title: "Send email from a saved template",
    description:
      "Send an email through MailZeno using a template saved in the MailZeno dashboard. Identify the " +
      "template by templateId or templateKey and pass variables to fill its {{placeholders}}. " +
      "Attachments are supported as base64 (max 5 files, 3 MB total). Returns success and the messageId.",
    inputSchema: {
      from: z
        .string()
        .min(1)
        .describe('Sender address, e.g. "Acme <hello@acme.com>" or "hello@acme.com"'),
      to: z
        .union([z.string().email(), z.array(z.string().email()).min(1)])
        .describe("Recipient email address, or a list of recipient addresses"),
      templateId: z
        .string()
        .optional()
        .describe("Saved template ID from the MailZeno dashboard"),
      templateKey: z
        .string()
        .optional()
        .describe("Saved template key/slug from the MailZeno dashboard"),
      variables: z
        .record(z.unknown())
        .optional()
        .describe("Values for the template {{placeholders}}, e.g. {\"name\": \"Asha\"}"),
      subject: z
        .string()
        .optional()
        .describe("Optional subject override; defaults to the template subject"),
      smtpId: z
        .string()
        .optional()
        .describe("Optional sender account ID from the MailZeno dashboard"),
      attachments: z
        .array(attachmentSchema)
        .max(5)
        .optional()
        .describe("Optional attachments, base64-encoded (max 5 files, 3 MB total)"),
    },
  },
  async (args) => {
    if (!args.templateId && !args.templateKey) {
      return {
        isError: true,
        content: [
          {
            type: "text" as const,
            text: "Provide templateId or templateKey of a template saved in the MailZeno dashboard.",
          },
        ],
      };
    }
    const result = await apiRequest("/api/v1/emails", {
      method: "POST",
      body: JSON.stringify(args),
    });
    return toolResult(result, "Template email sent successfully.");
  },
);

server.registerTool(
  "check_health",
  {
    title: "Check MailZeno API health",
    description:
      "Check that the MailZeno API is reachable and healthy. Use this to verify the connection " +
      "before sending. Does not send any email.",
    inputSchema: {},
  },
  async () => {
    const result = await apiRequest("/api/health", { method: "GET" });
    return toolResult(result, "MailZeno API is reachable.");
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
