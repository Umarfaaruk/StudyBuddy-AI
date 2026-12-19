import { useState } from "react";
import { Loader2, Send, CheckCircle } from "lucide-react";

interface AdminReplyBoxProps {
  /** Sends the reply. Resolve true on success, false on failure. */
  onSend: (text: string) => Promise<boolean>;
  placeholder?: string;
  /** Shown instead of the box when the item has no signed-in user to notify. */
  disabledReason?: string;
}

/**
 * Small reply form used in the admin panel for feedback and issue reports.
 * The reply is delivered as an in-app notification to that one user only.
 */
const AdminReplyBox = ({ onSend, placeholder, disabledReason }: AdminReplyBoxProps) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);

  if (disabledReason) {
    return <p className="text-[11px] text-gray-300 mt-3">{disabledReason}</p>;
  }

  const send = async () => {
    const reply = text.trim();
    if (!reply || sending) return;
    setSending(true);
    const ok = await onSend(reply);
    setSending(false);
    if (ok) {
      setText("");
      setOpen(false);
      setSentCount((n) => n + 1);
    }
  };

  if (!open) {
    return (
      <div className="flex items-center gap-3 mt-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#29ABE2] hover:underline"
        >
          <Send className="h-3.5 w-3.5" />
          {sentCount > 0 ? "Send another reply" : "Reply to user"}
        </button>
        {sentCount > 0 && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
            <CheckCircle className="h-3.5 w-3.5" /> Reply sent
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder ?? "Write a reply. Only this user will see it, in their notifications."}
        rows={3}
        maxLength={1000}
        autoFocus
        className="w-full p-3 text-xs bg-gray-50 border border-gray-200 rounded-xl outline-none focus:border-[#29ABE2] text-gray-800 transition-all resize-none placeholder:text-gray-300"
      />
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => { setOpen(false); setText(""); }}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-500 hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={send}
          disabled={!text.trim() || sending}
          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#29ABE2] hover:bg-[#1E96C8] disabled:opacity-50 inline-flex items-center gap-1.5"
        >
          {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Send reply
        </button>
      </div>
    </div>
  );
};

export default AdminReplyBox;
