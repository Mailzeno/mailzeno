export type Integration = {
  id: string
  label: string
  type: "sdk" | "serverless"
  install?: string
  code: {
    default?: string
    environments?: {
      id: string
      label: string
      snippet: string
    }[]
  }
}

export const integrations: Integration[] = [
  {
    id: "node",
    label: "Node.js",
    type: "sdk",
    install: "npm install @mailzeno/client",
    code: {
      default: `// npm install @mailzeno/client
import MailZeno from "@mailzeno/client";

const mz = new MailZeno("mz_api_xxxxxxxx");

await mz.emails.send({
  from: "hello@yourapp.com",
  to: "user@example.com",
  subject: "Welcome 👋",
  html: "<strong>Hello world</strong>"
});`,
    },
  },

  {
    id: "python",
    label: "Python",
    type: "sdk",
    install: "pip install mailzeno",
    code: {
      default: `# pip install mailzeno
from mailzeno import MailZeno

client = MailZeno(api_key="mz_api_xxxxxxxx")

result = client.emails.send(
    from_="hello@yourapp.com",
    to="user@example.com",
    subject="Welcome 👋",
    html="<strong>Hello world</strong>",
)

print(result.message_id)`,
    },
  },
  json={
    "from": "hello@yourapp.com",
    "to": "user@example.com",
    "subject": "Welcome 👋",
    "html": "<strong>Hello world</strong>"
  }
)

print(response.json())`,
    },
  },

  {
    id: "go",
    label: "Go",
    type: "sdk",
    install: "go get github.com/Mailzeno/sdks/go",
    code: {
      default: `// go get github.com/Mailzeno/sdks/go
package main

import (
  "context"
  "fmt"
  "log"

  "github.com/Mailzeno/sdks/go"
)

func main() {
  client, err := mailzeno.NewClient("mz_api_xxxxxxxx")
  if err != nil {
    log.Fatal(err)
  }

  result, err := client.Emails.Send(context.Background(), mailzeno.SendEmailRequest{
    From:    "hello@yourapp.com",
    To:      []string{"user@example.com"},
    Subject: "Welcome 👋",
    HTML:    "<strong>Hello world</strong>",
  })
  if err != nil {
    log.Fatal(err)
  }
  fmt.Println(result.MessageID)
}`,
    },
  },

  {
    id: "php",
    label: "PHP",
    type: "sdk",
    install: "composer require mailzeno/mailzeno",
    code: {
      default: `<?php
// composer require mailzeno/mailzeno

use MailZeno\MailZeno;
use MailZeno\SendEmailRequest;

$client = new MailZeno('mz_api_xxxxxxxx');

$result = $client->emails->send(new SendEmailRequest(
    from: 'hello@yourapp.com',
    to: 'user@example.com',
    subject: 'Welcome 👋',
    html: '<strong>Hello world</strong>',
));

echo $result->messageId;`,
    },
  },

  {
    id: "java",
    label: "Java",
    type: "sdk",
    install: "dev.mailzeno:mailzeno-java:0.1.0",
    code: {
      default: `// Maven: dev.mailzeno:mailzeno-java:0.1.0
import dev.mailzeno.MailZeno;
import dev.mailzeno.SendEmailRequest;
import dev.mailzeno.SendEmailResult;

MailZeno client = MailZeno.builder()
        .apiKey("mz_api_xxxxxxxx")
        .build();

SendEmailResult result = client.emails().send(SendEmailRequest.builder()
        .from("hello@yourapp.com")
        .to("user@example.com")
        .subject("Welcome 👋")
        .html("<strong>Hello world</strong>")
        .build());

System.out.println(result.messageId());`,
    },
  },

  {
    id: "serverless",
    label: "Serverless",
    type: "serverless",
    code: {
      environments: [
        {
          id: "vercel",
          label: "Vercel",
          snippet: `// app/api/send/route.ts
import MailZeno from "@mailzeno/client";

export async function POST() {
  const mz = new MailZeno(process.env.MZ_API_KEY!);

  await mz.emails.send({
    from: "hello@yourapp.com",
    to: "user@example.com",
    subject: "Vercel Email",
    html: "<strong>Works on Vercel</strong>"
  });

  return Response.json({ success: true });
}`,
        },
        {
          id: "aws",
          label: "AWS Lambda",
          snippet: `import MailZeno from "@mailzeno/client";

export const handler = async () => {
  const mz = new MailZeno(process.env.MZ_API_KEY);

  await mz.emails.send({
    from: "hello@yourapp.com",
    to: "user@example.com",
    subject: "Lambda Email",
    html: "<strong>Works on Lambda</strong>"
  });

  return {
    statusCode: 200,
    body: JSON.stringify({ success: true }),
  };
};`,
        },
        {
          id: "cloudflare",
          label: "Cloudflare Workers",
          snippet: `export default {
  async fetch(request, env) {
    await fetch("https://api.mailzeno.dev/v1/emails", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + env.MZ_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: "hello@yourapp.com",
        to: "user@example.com",
        subject: "Cloudflare Email",
        html: "<strong>Edge delivery</strong>"
      })
    });

    return new Response("Email sent!");
  }
};`,
        },
      ],
    },
  },
]