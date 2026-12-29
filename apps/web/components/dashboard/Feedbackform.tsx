import { MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RefObject, useState } from "react";
import { useToast } from "@/components/ui/use-toast";

export function FeedbackDropdown({
  feedbackOpen,
  setFeedbackOpen,
  feedback,
  setFeedback,
  feedbackInputRef,
  className,
}: {
  feedbackOpen: boolean;
  setFeedbackOpen: (v: boolean) => void;
  feedback: string;
  setFeedback: (v: string) => void;
  feedbackInputRef: RefObject<HTMLTextAreaElement | null>;
  className?: string;
}) {
  const { toast } = useToast();
  const [isSending, setIsSending] = useState(false);

  async function sendFeedback() {
    const text = feedback.trim();
    if (!text || isSending) return;
    setIsSending(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedback: text }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Failed to send feedback");
      }
      toast({
        title: "Thanks for your feedback!",
        description: "Your feedback has been sent to the MailZeno team.",
      });
      setFeedback("");
      setFeedbackOpen(false);
    } catch (error) {
      toast({
        title: "Could not send feedback",
        description:
          error instanceof Error
            ? error.message
            : "Please try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className={`relative ${className ?? ""}`}>
      <div
        onClick={() => setFeedbackOpen(!feedbackOpen)}
        className="flex text-sm p-1 mt-0.5 cursor-pointer rounded-md items-center justify-center hover:bg-muted"
      >
        <MessageCircleQuestion className="h-5 w-5 text-foreground/90" />
      </div>

      {feedbackOpen && (
        <div className="absolute right-0 mt-2 w-80 rounded-lg border bg-card shadow-lg">
          <div className="px-4 py-3 border-b">
            <p className="text-sm font-medium">Send us your feedback</p>
          </div>

          <div className="p-4 space-y-3">
            <textarea
              ref={feedbackInputRef}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Tell us what you think..."
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
              rows={4}
            />

            <div className="flex gap-2 justify-end">
              <Button
                disabled={isSending}
                onClick={() => {
                  setFeedbackOpen(false);
                  setFeedback("");
                }}
                className="px-3 py-1 text-sm bg-accent rounded-md border border-foreground/30 hover:bg-muted hover:shadow-md"
              >
                Cancel
              </Button>

              <Button
                variant="main"
                disabled={isSending || !feedback.trim()}
                onClick={sendFeedback}
                className="px-3 py-1 text-sm rounded-md hover:shadow-md"
              >
                {isSending ? "Sending..." : "Send"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
