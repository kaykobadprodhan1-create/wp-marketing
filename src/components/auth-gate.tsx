"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, User } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, firebaseConfigured } from "@/lib/firebase/client";

type WorkspaceRole = "super_admin" | "admin" | "campaign_manager" | "approver" | "operator" | "viewer";

export function AuthGate({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [role, setRole] = useState<WorkspaceRole>("operator");
  const allowSignup = process.env.NEXT_PUBLIC_ALLOW_SIGNUP === "true";

  useEffect(() => {
    if (!firebaseConfigured) {
      setLoading(false);
      return;
    }
    return onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const profile = await getDoc(doc(db, "users", nextUser.uid));
          if (profile.exists()) setRole((profile.data().role || "operator") as WorkspaceRole);
          else {
            await setDoc(doc(db, "users", nextUser.uid), {
              email: nextUser.email || "",
              role: "operator",
              createdAt: serverTimestamp()
            });
            setRole("operator");
          }
        } catch {
          setError("Signed in, but your workspace profile could not be loaded. Ask an administrator to check Firestore rules.");
        }
      } else {
        setRole("operator");
      }
      setLoading(false);
    });
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!firebaseConfigured) {
      setError("Firebase is not configured. Add the NEXT_PUBLIC_FIREBASE_* web-app settings in Vercel, then redeploy.");
      return;
    }
    try {
      if (mode === "signup" && !allowSignup) {
        setError("New account creation is currently disabled. Ask your workspace administrator for access.");
        return;
      }
      if (mode === "signin") {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
        setMessage("Account created. Your initial role is Operator. Ask a trusted administrator to promote your account if required.");
      }
    } catch (cause) {
      const code = (cause as { code?: string }).code || "";
      const messages: Record<string, string> = {
        "auth/invalid-credential": "Email or password is incorrect.",
        "auth/email-already-in-use": "An account already exists with this email.",
        "auth/weak-password": "Use a stronger password (at least 8 characters).",
        "auth/too-many-requests": "Too many attempts. Please wait and try again.",
        "auth/operation-not-allowed": "Enable Email/Password sign-in in Firebase Authentication."
      };
      setError(messages[code] || (cause instanceof Error ? cause.message : "Authentication failed."));
    }
  }

  if (loading) return <div className="auth-screen"><div className="auth-card">Loading secure workspace…</div></div>;

  if (!user) return <div className="auth-screen"><div className="auth-card">
    <div className="brand-mark">W</div><h1>Campaign Hub</h1><p>Sign in to your internal WhatsApp workspace.</p>
    {!firebaseConfigured && <div className="notice">Firebase is not connected yet. Add your Firebase web-app configuration in Vercel and redeploy.</div>}
    <form onSubmit={submit}>
      <div className="field"><label>Email address</label><input type="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@company.com" /></div>
      <div className="field"><label>Password</label><input type="password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" /></div>
      {error && <div className="notice auth-error">{error}</div>}
      {message && <div className="notice">{message}</div>}
      <button className="btn primary auth-submit" type="submit">{mode === "signin" ? "Sign in" : "Create account"}</button>
    </form>
    {allowSignup && <button className="auth-switch" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(""); setMessage(""); }}>
      {mode === "signin" ? "Need an account? Create one" : "Already registered? Sign in"}
    </button>}
    <small>New accounts receive the Operator role. Account creation is controlled by the NEXT_PUBLIC_ALLOW_SIGNUP setting.</small>
  </div></div>;

  return <div className="auth-workspace">
    <div className="auth-userbar"><span>{user.email} · {role.replace("_", " ")}</span><button className="btn" onClick={() => signOut(auth)}>Sign out</button></div>
    {children}
  </div>;
}
