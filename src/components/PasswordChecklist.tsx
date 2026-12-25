import { Check, Circle } from "lucide-react";
import { passwordRules } from "@/lib/passwordRules";

/** Live list of the password rules, ticked off as the user types. */
const PasswordChecklist = ({ id, password, email }: { id: string; password: string; email?: string }) => (
  <ul id={id} className="space-y-1 text-xs">
    {passwordRules(password, email).map((r) => (
      <li key={r.id} className={`flex items-center gap-2 ${r.ok ? "text-foreground" : "text-muted-foreground"}`}>
        {r.ok
          ? <Check className="h-3.5 w-3.5 text-success flex-shrink-0" aria-hidden="true" />
          : <Circle className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />}
        {r.label}
        <span className="sr-only">{r.ok ? "(done)" : "(not yet)"}</span>
      </li>
    ))}
  </ul>
);

export default PasswordChecklist;
