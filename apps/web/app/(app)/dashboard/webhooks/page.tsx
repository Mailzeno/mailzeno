"use client";

import { useCallback, useEffect, useState } from "react";
import { BackButton } from "@/components/ui/back-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Check, Copy, Send, Trash2, Webhook } from "lucide-react";

const EVENTS = [
  { value: "email.sent", label: "email.sent", hint: "Email accepted by your SMTP or Gmail account" },
  { value: "email.failed", label: "email.failed", hint: "Email could not be sent" },
  { value: "email.opened", label: "email.opened", hint: "Recipient opened the email (tracking pixel)" },
  { value: "email.clicked", label: "email.clicked", hint: "Recipient clicked a link in the email" },
] as const;

interface WebhookItem {
  id: string;
  url: string;
  events: string[];
  enabled: boolean;
  created_at: string;
}

export default function WebhooksPage() {
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([
    "email.sent",
    "email.failed",
  ]);
  const [creating, setCreating] = useState(false);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/webhooks");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not load webhooks");
      setWebhooks(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load webhooks");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleEvent(value: string, checked: boolean) {
    setSelectedEvents((prev) =>
      checked ? [...new Set([...prev, value])] : prev.filter((e) => e !== value),
    );
  }

  async function createWebhook() {
    setCreating(true);
    setError(null);
    setMessage(null);
    setNewSecret(null);
    try {
      const res = await fetch("/api/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), events: selectedEvents }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not create webhook");
      setNewSecret(json.data.secret);
      setUrl("");
      setMessage("Webhook created. Copy your signing secret now — it will not be shown again.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create webhook");
    } finally {
      setCreating(false);
    }
  }

  async function copySecret() {
    if (!newSecret) return;
    await navigator.clipboard.writeText(newSecret).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function toggleEnabled(webhook: WebhookItem, enabled: boolean) {
    setBusyId(webhook.id);
    setError(null);
    try {
      const res = await fetch(`/api/webhooks/${webhook.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not update webhook");
      setWebhooks((prev) =>
        prev.map((w) => (w.id === webhook.id ? { ...w, enabled } : w)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update webhook");
    } finally {
      setBusyId(null);
    }
  }

  async function sendTest(webhook: WebhookItem) {
    setBusyId(webhook.id);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(`/api/webhooks/${webhook.id}/test`, {
        method: "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Test ping failed");
      const { status, responseStatus, attempts } = json.data;
      setMessage(
        status === "succeeded"
          ? `Test ping delivered to ${webhook.url} (HTTP ${responseStatus}, ${attempts} attempt${attempts === 1 ? "" : "s"}).`
          : `Test ping could not be delivered to ${webhook.url}${responseStatus ? ` (HTTP ${responseStatus})` : ""}. Check that your endpoint is reachable over https.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test ping failed");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteWebhook(webhook: WebhookItem) {
    if (!window.confirm(`Delete the webhook for ${webhook.url}?`)) return;
    setBusyId(webhook.id);
    setError(null);
    try {
      const res = await fetch(`/api/webhooks/${webhook.id}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not delete webhook");
      setWebhooks((prev) => prev.filter((w) => w.id !== webhook.id));
      setMessage("Webhook deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete webhook");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="w-full min-h-screen overflow-x-hidden">
      <div className="sm:px-6 py-6 sm:py-10 max-w-5xl mx-auto">
        <BackButton className="pb-4" />

        <div className="mb-8 sm:mb-10">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
             Webhooks
          </h1>
          <p className="text-muted-foreground text-sm sm:text-base max-w-xl mt-1">
            Get a signed HTTP POST to your server whenever an email is sent or
            fails to send. Delivery, open, click, bounce and complaint events
            are planned for a future release.
          </p>
        </div>

        {error && (
          <div className="mb-6 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-6 rounded-xl border border-border/60 bg-muted/40 px-4 py-3 text-sm">
            {message}
          </div>
        )}

        {newSecret && (
          <Card className="rounded-2xl border border-border/60 mb-6">
            <CardContent className="p-5 sm:p-6 space-y-3">
              <Label>Signing secret</Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <code className="flex-1 break-all rounded-lg bg-muted px-3 py-2 text-xs sm:text-sm">
                  {newSecret}
                </code>
                <Button type="button" variant="outline" onClick={copySecret}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Use this secret to verify the X-MailZeno-Signature header on
                every delivery. It is shown only once.
              </p>
            </CardContent>
          </Card>
        )}

        <Card className="rounded-2xl border border-border/60 mb-6">
          <CardContent className="p-5 sm:p-6 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="webhook-url">Endpoint URL</Label>
              <Input
                id="webhook-url"
                type="url"
                inputMode="url"
                placeholder="https://your-app.com/webhooks/mailzeno"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Must be a public https URL.
              </p>
            </div>

            <div className="space-y-3">
              <Label>Events</Label>
              {EVENTS.map((event) => (
                <label
                  key={event.value}
                  className="flex items-start gap-3 cursor-pointer"
                >
                  <Checkbox
                    checked={selectedEvents.includes(event.value)}
                    onCheckedChange={(checked) =>
                      toggleEvent(event.value, checked === true)
                    }
                  />
                  <span>
                    <span className="block text-sm font-mono">{event.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {event.hint}
                    </span>
                  </span>
                </label>
              ))}
            </div>

            <Button
              type="button"
              onClick={createWebhook}
              disabled={creating || !url.trim() || selectedEvents.length === 0}
            >
              {creating ? "Creating…" : "Add webhook"}
            </Button>
          </CardContent>
        </Card>

        <div className="space-y-4">
          {loading ? (
            <Card className="rounded-2xl border border-border/60">
              <CardContent className="p-5 sm:p-6 space-y-3">
                <Skeleton className="h-5 w-64 max-w-full" />
                <Skeleton className="h-4 w-40" />
              </CardContent>
            </Card>
          ) : webhooks.length === 0 ? (
            <Card className="rounded-2xl border border-border/60">
              <CardContent className="p-5 sm:p-6 text-sm text-muted-foreground">
                No webhooks yet. Add an endpoint above to start receiving
                email events.
              </CardContent>
            </Card>
          ) : (
            webhooks.map((webhook) => (
              <Card key={webhook.id} className="rounded-2xl border border-border/60">
                <CardContent className="p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium break-all">{webhook.url}</p>
                      <p className="text-xs text-muted-foreground mt-1 font-mono">
                        {webhook.events.join(", ")}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Added {new Date(webhook.created_at).toLocaleDateString()}
                        {webhook.enabled ? "" : " · Disabled"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={webhook.enabled}
                        disabled={busyId === webhook.id}
                        onCheckedChange={(enabled) =>
                          toggleEnabled(webhook, enabled)
                        }
                        aria-label={webhook.enabled ? "Disable webhook" : "Enable webhook"}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyId === webhook.id}
                        onClick={() => sendTest(webhook)}
                      >
                        <Send className="h-4 w-4" /> Test
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyId === webhook.id}
                        onClick={() => deleteWebhook(webhook)}
                        aria-label="Delete webhook"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
