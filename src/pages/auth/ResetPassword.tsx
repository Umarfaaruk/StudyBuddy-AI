import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import BrandMark from "@/components/BrandMark";
import PasswordChecklist from "@/components/PasswordChecklist";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { getReadableAuthError } from "@/lib/authErrors";
import { passwordIssue } from "@/lib/passwordRules";
import { finishRecovery, isRecovering } from "@/lib/passwordRecovery";

/** Where the "Forgot password?" email lands: choose a new password. */
const ResetPassword = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [recovering] = useState(isRecovering);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const weak = passwordIssue(password, user?.email ?? "");
    if (weak) return void toast.error(weak);
    if (password !== confirm) return void toast.error("Passwords do not match");

    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setSaving(false);
      toast.error(getReadableAuthError(error, "reset"));
      return;
    }
    finishRecovery();
    // Whoever may have known the old password should not stay signed in.
    await supabase.auth.signOut({ scope: "others" }).catch(() => {});
    toast.success("Your new password is saved.");
    navigate("/dashboard", { replace: true });
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <main className="w-full max-w-md rounded-2xl border border-border bg-card p-8 space-y-6">
        <BrandMark size="md" />
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : !user || !recovering ? (
          <>
            <div className="space-y-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">This reset link does not work</h1>
              <p className="text-sm text-muted-foreground">
                It has expired or was already used. On the login page, enter your email and choose
                &ldquo;Forgot password?&rdquo; to get a new one.
              </p>
            </div>
            <Button asChild className="w-full h-11"><Link to="/login">Go to login</Link></Button>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Choose a new password</h1>
              <p className="text-sm text-muted-foreground">For {user.email}</p>
            </div>
            <form onSubmit={save} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="new-password" className="text-sm font-medium text-foreground">New password</label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    aria-describedby="reset-password-rules"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-11 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    aria-label={show ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <PasswordChecklist id="reset-password-rules" password={password} email={user.email ?? ""} />
              <div className="space-y-2">
                <label htmlFor="confirm-password" className="text-sm font-medium text-foreground">Confirm new password</label>
                <Input
                  id="confirm-password"
                  type={show ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="h-11"
                  required
                />
              </div>
              <Button type="submit" disabled={saving} className="w-full h-11 gap-2">
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save new password
              </Button>
            </form>
          </>
        )}
      </main>
    </div>
  );
};

export default ResetPassword;
